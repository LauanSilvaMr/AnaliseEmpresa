"""ADTIS 2.0 client for the independent diagnostic service. Python 3.9+."""
import hashlib
import hmac
import json
import re
import time
import uuid
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

_NAME = re.compile(r"[a-z0-9][a-z0-9_-]{0,39}")
_KEY = re.compile(r"[a-zA-Z0-9_-]{43,128}")
_SECRET = re.compile(r"[0-9a-f]{64}")
_IDEMPOTENCY = re.compile(r"[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}")
_DIAGNOSTIC = re.compile(r"/v1/diagnosticos/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}")
_FORM = re.compile(r"/v1/formularios/[a-zA-Z0-9][a-zA-Z0-9._-]{0,39}")
_BATCHES = {"/v1/eventos", "/v1/presenca", "/v1/sessoes"}
_MAX_BODY = 128 * 1024


class _NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


class PaiClient:
    def __init__(self, base_url, instance, key_id, api_key, hmac_secret, timeout=8):
        url = urlsplit(base_url)
        loopback = url.hostname in {"localhost", "127.0.0.1", "::1"}
        if (not url.hostname or url.username is not None or url.password is not None
                or url.query or url.fragment or url.path not in {"", "/"}
                or (url.scheme != "https" and not (loopback and url.scheme == "http"))):
            raise ValueError("A origem do Pai deve usar HTTPS, exceto em loopback.")
        if (not _NAME.fullmatch(instance) or not _NAME.fullmatch(key_id)
                or not _KEY.fullmatch(api_key) or not _SECRET.fullmatch(hmac_secret)):
            raise ValueError("Credencial Pai–Filho inválida.")
        self._origin = f"{url.scheme}://{url.netloc}"
        self._instance = instance
        self._key_id = key_id
        self._api_key = api_key
        self._secret = bytes.fromhex(hmac_secret)
        self._timeout = timeout
        self._opener = build_opener(_NoRedirect())

    def send(self, method, path, payload, idempotency_key):
        """Use the same payload and idempotency key when retrying a logical delivery."""
        allowed = (
            (method in {"PUT", "DELETE"} and _DIAGNOSTIC.fullmatch(path))
            or (method == "PUT" and _FORM.fullmatch(path))
            or (method == "POST" and path in _BATCHES)
            or (method == "POST" and path == "/v1/titular/exportar")
        )
        if not allowed or not _IDEMPOTENCY.fullmatch(idempotency_key):
            raise ValueError("Rota ou chave de idempotência inválida.")
        body = json.dumps(payload, ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False).encode("utf-8")
        if len(body) > _MAX_BODY:
            raise ValueError("Pacote Pai–Filho acima do limite de 128 KiB.")
        timestamp = str(int(time.time()))
        request_id = str(uuid.uuid4())
        prefix = "\n".join((
            "ADTIS-CHILD-V2", self._instance, self._key_id, method, path,
            timestamp, request_id, idempotency_key, "",
        )).encode("ascii")
        signature = hmac.new(self._secret, prefix, hashlib.sha256)
        signature.update(body)
        request = Request(self._origin + path, data=body, method=method, headers={
            "Content-Type": "application/json",
            "X-ADTIS-Protocol": "2",
            "X-Child-Instance": self._instance,
            "X-Key-Id": self._key_id,
            "X-Api-Key": self._api_key,
            "X-Timestamp": timestamp,
            "X-Request-Id": request_id,
            "Idempotency-Key": idempotency_key,
            "X-Signature": signature.hexdigest(),
        })
        limit = 8 * 1024 * 1024 if path == "/v1/titular/exportar" else 16 * 1024
        with self._opener.open(request, timeout=self._timeout) as response:
            received = response.read(limit + 1)
        if len(received) > limit:
            raise ValueError("Resposta do Pai acima do limite.")
        return json.loads(received)

    def export_subject(self, person, visitors):
        """Read retained subject data, never return a truncated successful export."""
        result = {section: [] for section in ("diagnostico", "revisoes", "catalogos", "visitantes", "sessoes", "sinais")}
        cursor, size, deadline = "", 0, time.monotonic() + 30
        for _ in range(100):
            if time.monotonic() > deadline:
                raise ValueError("Tempo de exportação excedido.")
            page = self.send("POST", "/v1/titular/exportar",
                             {"id_pessoa": person, "visitantes": visitors, "depois": cursor}, str(uuid.uuid4()))
            if not isinstance(page, dict) or not isinstance(page.get("itens"), list) or len(page["itens"]) > 50:
                raise ValueError("Resposta de exportação inválida.")
            size += len(json.dumps(page, ensure_ascii=False).encode("utf-8"))
            if size > 32 * 1024 * 1024:
                raise ValueError("Exportação acima do limite.")
            previous = cursor
            for item in page["itens"]:
                if (not isinstance(item, dict) or item.get("secao") not in result
                        or not isinstance(item.get("chave"), str) or item["chave"] <= previous
                        or not isinstance(item.get("dados"), dict)):
                    raise ValueError("Página de exportação inválida.")
                previous = item["chave"]
                result[item["secao"]].append(item["dados"])
            following = page.get("proxima")
            if following is None:
                return result
            if not page["itens"] or following != previous or following <= cursor:
                raise ValueError("Cursor de exportação inválido.")
            cursor = following
        raise ValueError("Exportação acima do limite de páginas.")
