#!/usr/bin/env python3
"""Serve the original ADTIS diagnostic form and synchronize its durable outbox."""
import hmac
import json
import os
import re
import smtplib
import ssl
import threading
import time
from email.message import EmailMessage
from http.cookies import CookieError, SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

from catalog import contact_email
from pai_client import PaiClient
from store import ChildError, ChildStore, encode

PUBLIC = Path(__file__).with_name("public")
FILES = {"/": ("index.html", "text/html"), "/adtis-sync.js": ("adtis-sync.js", "text/javascript")}
BODY_LIMIT = 128 * 1024


def mailer_from_environment(env):
    host = env.get("FILHO_SMTP_HOST")
    if not host:
        return None
    sender = contact_email(env["FILHO_SMTP_FROM"])
    port = int(env.get("FILHO_SMTP_PORT", "465"))
    username = env["FILHO_SMTP_USER"]
    password = env["FILHO_SMTP_PASSWORD"]

    def send(address, code):
        message = EmailMessage()
        message["From"] = "SICE_WORKSPACE <" + sender + ">"
        message["To"] = address
        message["Subject"] = "Código para o diagnóstico ADTIS"
        message.set_content(
            "O código do seu diagnóstico ADTIS é " + code + ". Ele expira em dez minutos. "
            "Se não solicitou o código, ignore esta mensagem."
        )
        with smtplib.SMTP_SSL(host, port, timeout=10, context=ssl.create_default_context()) as smtp:
            smtp.login(username, password)
            smtp.send_message(message)
    return send


def create_server(host, port, origin, store, mailer=None, admin_token=None, parent=None):
    parsed_origin = urlsplit(origin)
    if (
        not parsed_origin.hostname or parsed_origin.username is not None or parsed_origin.password is not None
        or parsed_origin.path or parsed_origin.query or parsed_origin.fragment
        or (parsed_origin.scheme != "https" and not (
            parsed_origin.scheme == "http" and parsed_origin.hostname in {"127.0.0.1", "::1", "localhost"}
        ))
    ):
        raise ValueError("FILHO_ORIGIN deve ser HTTPS ou loopback e não conter caminho.")
    secure = parsed_origin.scheme == "https"
    cookie_name = "__Host-adtis_filho" if secure else "adtis_filho"
    counters = {}
    limits_lock = threading.Lock()
    requests = threading.BoundedSemaphore(32)

    class WebServer(ThreadingHTTPServer):
        daemon_threads = True

        def process_request(self, request, client_address):
            if not requests.acquire(blocking=False):
                self.shutdown_request(request)
                return
            try:
                super().process_request(request, client_address)
            except BaseException:
                requests.release()
                raise

        def process_request_thread(self, request, client_address):
            try:
                super().process_request_thread(request, client_address)
            finally:
                requests.release()

    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.0"

        def setup(self):
            self.request.settimeout(10)
            super().setup()

        def log_message(self, *_):
            return

        def headers_for(self, status, content_type, length, cookie=None, attachment=False):
            self.send_response(status)
            self.send_header("Content-Type", content_type + "; charset=utf-8")
            self.send_header("Content-Length", str(length))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Referrer-Policy", "no-referrer")
            self.send_header("X-Frame-Options", "DENY")
            self.send_header("Content-Security-Policy",
                             "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
                             "font-src https://fonts.gstatic.com; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'; form-action 'self'")
            if secure:
                self.send_header("Strict-Transport-Security", "max-age=31536000")
            if cookie is not None:
                lifetime = 0 if not cookie else 30 * 86400
                value = f"{cookie_name}={cookie}; Path=/; HttpOnly; SameSite=Strict; Max-Age={lifetime}"
                self.send_header("Set-Cookie", value + ("; Secure" if secure else ""))
            if attachment:
                self.send_header("Content-Disposition", 'attachment; filename="meus-dados-adtis.json"')
            self.end_headers()

        def output(self, data, status=200, cookie=None, attachment=False):
            content = encode(data).encode("utf-8")
            self.headers_for(status, "application/json", len(content), cookie, attachment)
            self.wfile.write(content)

        def token(self):
            cookies = SimpleCookie()
            try:
                cookies.load(self.headers.get("Cookie", ""))
            except CookieError:
                return None
            return cookies[cookie_name].value if cookie_name in cookies else None

        def body(self):
            size_value = self.headers.get("Content-Length", "")
            if not size_value.isascii() or not size_value.isdigit() or len(size_value) > 7:
                raise ChildError(400, "INVALID_BODY", "Tamanho do conteúdo inválido.")
            size = int(size_value)
            if size > BODY_LIMIT:
                raise ChildError(413, "INVALID_BODY", "Conteúdo acima do limite.")
            if (self.headers.get_content_type() != "application/json" or self.headers.get("Transfer-Encoding")):
                raise ChildError(415, "INVALID_BODY", "Envie conteúdo JSON.")
            try:
                data = json.loads(self.rfile.read(size))
                if isinstance(data, dict):
                    return data
            except (ValueError, RecursionError):
                pass
            raise ChildError(400, "INVALID_BODY", "JSON inválido.")

        def rate(self, path):
            email = path == "/api/email/solicitar"
            key = (self.client_address[0], email)
            minute = int(time.time() // 60)
            with limits_lock:
                if len(counters) > 1024:
                    for expired in [k for k, (window, _) in counters.items() if window != minute]:
                        counters.pop(expired, None)
                    if len(counters) > 1024 and key not in counters:
                        raise ChildError(429, "RATE_LIMIT", "Muitas requisições.")
                window, count = counters.get(key, (minute, 0))
                count = count + 1 if window == minute else 1
                counters[key] = (minute, count)
            if count > (10 if email else 180):
                raise ChildError(429, "RATE_LIMIT", "Aguarde antes de tentar novamente.")

        def admin(self):
            candidate = self.headers.get("X-Admin-Token", "")
            if not admin_token or not hmac.compare_digest(candidate.encode(), admin_token.encode()):
                raise ChildError(404, "NOT_FOUND", "Recurso indisponível.")

        def dispatch(self):
            expected = self.server.origin
            if self.headers.get("Host") != urlsplit(expected).netloc:
                raise ChildError(400, "HOST_INVALID", "Endereço inválido.")
            path = self.path
            if self.command == "GET" and path in FILES:
                filename, media = FILES[path]
                content = (PUBLIC / filename).read_bytes()
                self.headers_for(200, media, len(content))
                self.wfile.write(content)
                return
            self.rate(path)
            token = self.token()
            if self.command == "GET" and path == "/api/progresso":
                return self.output(store.state(token))
            if self.command == "GET" and path == "/api/saude":
                self.admin()
                return self.output({"outbox": store.health()})
            if self.command not in ("POST", "PUT") or not path.startswith("/api/"):
                raise ChildError(404, "NOT_FOUND", "Recurso indisponível.")
            if self.headers.get("Origin") != expected:
                raise ChildError(403, "ORIGIN_INVALID", "Origem da requisição não autorizada.")
            data = self.body()
            if self.command == "PUT" and path == "/api/rascunho":
                store.save_draft(token, data)
                return self.output({"ok": True})
            if self.command != "POST":
                raise ChildError(404, "NOT_FOUND", "Recurso indisponível.")

            if path == "/api/visita":
                store.anonymous()
            elif path == "/api/consentimento":
                if data.get("aceite") is not True:
                    raise ChildError(422, "CONSENT_REQUIRED", "Aceite o termo para continuar.")
                return self.output({"ok": True}, cookie=store.consent(token))
            elif path == "/api/consentimento/revogar":
                store.revoke(token, data.get("sessao_id"), data.get("etapa"))
            elif path == "/api/email/solicitar":
                if mailer is None:
                    raise ChildError(503, "EMAIL_UNAVAILABLE", "A verificação de e-mail está indisponível.")
                code = store.request_code(token, data.get("email"))
                if code is not None:
                    try:
                        mailer(contact_email(data["email"]), code)
                    except (OSError, smtplib.SMTPException):
                        raise ChildError(503, "EMAIL_UNAVAILABLE", "A verificação de e-mail está indisponível.") from None
                return self.output({"ok": True}, 202)
            elif path == "/api/email/verificar":
                store.verify_code(token, data.get("email"), data.get("codigo"))
            elif path == "/api/progresso":
                return self.output(store.complete(token, data.get("etapa"), data.get("form_versao"),
                                                   data.get("versao"), data.get("dados")))
            elif path == "/api/retomada/email":
                return self.output(store.recover_by_email(token, data.get("email"), data.get("id")))
            elif path == "/api/retomada/link":
                return self.output({"token": store.issue_resume(token)})
            elif path == "/api/retomada":
                store.resume(token, data.get("token"))
                return self.output(store.state(token))
            elif path == "/api/eventos":
                store.events(token, data.get("sessao_id"), data.get("itens"))
            elif path == "/api/presenca":
                store.presence(token, data.get("sessao_id"), data.get("ticks"), data.get("perguntas"))
            elif path == "/api/lgpd/exportar":
                if data:
                    raise ChildError(422, "INVALID_EXPORT", "A exportação utiliza somente sua sessão atual.")
                return self.output(store.export(token, parent), attachment=True)
            elif path == "/api/lgpd/excluir":
                store.delete(token)
                return self.output({"ok": True}, cookie="")
            else:
                raise ChildError(404, "NOT_FOUND", "Recurso indisponível.")
            return self.output({"ok": True})

        def do_GET(self):
            try:
                self.dispatch()
            except ChildError as error:
                self.output({"codigo": error.code, "erro": str(error)}, error.status)
            except (BrokenPipeError, ConnectionResetError, TimeoutError):
                return
            except Exception:
                self.output({"codigo": "INTERNAL_ERROR", "erro": "A operação não foi concluída."}, 500)

        do_POST = do_GET
        do_PUT = do_GET

    server = WebServer((host, port), Handler)
    server.origin = f"{origin}:{server.server_port}" if port == 0 and not secure and parsed_origin.port is None else origin
    return server


def work(store, client, stopped):
    next_cleanup = 0
    while not stopped.is_set():
        if time.time() >= next_cleanup:
            store.clean()
            next_cleanup = time.time() + 3600
        delivered = client is not None and store.deliver(client)
        stopped.wait(0.55 if delivered else 1.0)


def main():
    os.umask(0o077)
    env = os.environ
    base = env.get("PAI_BASE_URL")
    client = PaiClient(base, env["PAI_INSTANCE"], env["PAI_KEY_ID"], env["PAI_API_KEY"], env["PAI_HMAC_SECRET"]) if base else None
    port = int(env.get("FILHO_PORT", "8000"))
    origin = env.get("FILHO_ORIGIN", f"http://127.0.0.1:{port}" if port else "http://127.0.0.1")
    mailer = mailer_from_environment(env)
    path = Path(env.get("FILHO_DB_PATH", ".local/adtis-child.sqlite"))
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    key = env.get("FILHO_CHALLENGE_KEY", "")
    if re.fullmatch(r"[0-9a-f]{64}", key) is None:
        raise ValueError("Configure FILHO_CHALLENGE_KEY com 64 caracteres hexadecimais.")
    store = ChildStore(path, bytes.fromhex(key))
    stopped = threading.Event()
    server = create_server(env.get("FILHO_HOST", "127.0.0.1"), port, origin, store, mailer, env.get("FILHO_ADMIN_TOKEN"), client)
    worker = threading.Thread(target=work, args=(store, client, stopped), daemon=True)
    worker.start()
    print("FILHO_READY " + server.origin, flush=True)
    try:
        server.serve_forever()
    finally:
        stopped.set()
        worker.join()
        server.server_close()
        store.close()


if __name__ == "__main__":
    main()
