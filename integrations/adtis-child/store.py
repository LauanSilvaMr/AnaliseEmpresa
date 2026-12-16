"""SQLite storage for the external form and its transactional outbox."""
import hashlib
import http.client
import hmac
import json
import re
import secrets
import sqlite3
import threading
import time
import urllib.error
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone

from catalog import CATALOG, DISEC, FORM_VERSION, TERM_VERSION, calculate, contact_email, normalize_answers, normalize_disec, normalize_profile

DAY = 86400
TOKEN_PATTERN = re.compile(r"[A-Za-z0-9_-]{43}")
UUID_PATTERN = re.compile(r"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}")
EVENTS = {"entrada", "etapa_vista", "etapa_concluida", "voltar", "validacao_falhou", "saida", "retorno", "clique"}
ACTIONS = {"contato_email", "contato_whatsapp", "copiar_resumo", "pdf", "retomada"}


def stamp(at=None):
    return datetime.fromtimestamp(time.time() if at is None else at, timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def encode(data):
    return json.dumps(data, ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False)


def digest(token):
    return hashlib.sha256(token.encode("ascii")).hexdigest()


def new_id():
    return str(uuid.uuid4())


class ChildError(Exception):
    def __init__(self, status, code, message):
        super().__init__(message)
        self.status, self.code = status, code


class ChildStore:
    def __init__(self, file, challenge_key):
        if len(challenge_key) != 32:
            raise ValueError("FILHO_CHALLENGE_KEY deve ter 32 bytes.")
        self._key = challenge_key
        self._lock = threading.RLock()
        self.db = sqlite3.connect(str(file), check_same_thread=False, isolation_level=None)
        self.db.row_factory = sqlite3.Row
        self.db.execute("PRAGMA busy_timeout=5000")
        self.db.executescript("""
          PRAGMA journal_mode=WAL;
          PRAGMA secure_delete=ON;
          CREATE TABLE IF NOT EXISTS browsers (
            token_hash TEXT PRIMARY KEY, visitor_id TEXT UNIQUE NOT NULL, person_id TEXT NOT NULL,
            consented_at TEXT NOT NULL, revoked_at TEXT, expires REAL NOT NULL, draft TEXT
          );
          CREATE INDEX IF NOT EXISTS browsers_person ON browsers(person_id);
          CREATE TABLE IF NOT EXISTS diagnostics (person_id TEXT PRIMARY KEY, snapshot TEXT NOT NULL);
          CREATE TABLE IF NOT EXISTS diagnostic_email (
            person_id TEXT PRIMARY KEY, address_hash TEXT NOT NULL
          );
          CREATE INDEX IF NOT EXISTS diagnostic_email_address ON diagnostic_email(address_hash);
          CREATE TABLE IF NOT EXISTS resume_tokens (
            token_hash TEXT PRIMARY KEY, person_id TEXT NOT NULL, expires REAL NOT NULL
          );
          CREATE INDEX IF NOT EXISTS resume_person ON resume_tokens(person_id);
          CREATE TABLE IF NOT EXISTS verification (
            browser_hash TEXT PRIMARY KEY, email TEXT NOT NULL, verifier TEXT NOT NULL,
            expires REAL NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, verified_at TEXT
          );
          CREATE TABLE IF NOT EXISTS email_throttle (
            address_hash TEXT PRIMARY KEY, hour INTEGER NOT NULL, attempts INTEGER NOT NULL
          );
          CREATE TABLE IF NOT EXISTS sessions (
            session_id TEXT PRIMARY KEY, visitor_id TEXT NOT NULL, summary TEXT NOT NULL, updated REAL NOT NULL
          );
          CREATE INDEX IF NOT EXISTS sessions_visitor ON sessions(visitor_id);
          CREATE TABLE IF NOT EXISTS outbox (
            idempotency_key TEXT PRIMARY KEY, method TEXT NOT NULL, path TEXT NOT NULL,
            body TEXT, person_id TEXT, visitor_id TEXT, kind TEXT NOT NULL,
            created REAL NOT NULL, next_attempt REAL NOT NULL DEFAULT 0,
            attempts INTEGER NOT NULL DEFAULT 0, lease_token TEXT, lease_until REAL,
            state TEXT NOT NULL DEFAULT 'PENDING', status_code INTEGER
          );
          CREATE INDEX IF NOT EXISTS outbox_queue ON outbox(state,next_attempt,created);
          CREATE INDEX IF NOT EXISTS outbox_person ON outbox(person_id);
          CREATE INDEX IF NOT EXISTS outbox_visitor ON outbox(visitor_id);
        """)
        with self.transaction():
            self.enqueue("PUT", "/v1/formularios/" + FORM_VERSION, CATALOG, "catalog", key="catalog-" + FORM_VERSION)

    @contextmanager
    def transaction(self):
        with self._lock:
            self.db.execute("BEGIN IMMEDIATE")
            try:
                yield
                self.db.execute("COMMIT")
            except BaseException:
                self.db.execute("ROLLBACK")
                raise

    def close(self):
        with self._lock:
            self.db.close()

    def one(self, sql, params=()):
        return self.db.execute(sql, params).fetchone()

    def enqueue(self, method, path, body, kind, person=None, visitor=None, key=None):
        self.db.execute("""
          INSERT INTO outbox(idempotency_key,method,path,body,kind,person_id,visitor_id,created)
          VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(idempotency_key) DO NOTHING
        """, (key or new_id(), method, path, encode(body), kind, person, visitor, time.time()))

    def browser(self, token, consent=True, required=True):
        row = None
        if isinstance(token, str) and TOKEN_PATTERN.fullmatch(token):
            row = self.one("SELECT * FROM browsers WHERE token_hash=? AND expires>?", (digest(token), time.time()))
        if row is None or (consent and row["revoked_at"] is not None):
            if required:
                raise ChildError(403, "CONSENT_REQUIRED", "Aceite o termo para continuar.")
            return None
        return row

    def consent(self, token):
        with self.transaction():
            row = self.browser(token, consent=False, required=False)
            if row:
                if row["revoked_at"]:
                    self.db.execute("""
                      UPDATE browsers SET consented_at=?,revoked_at=NULL WHERE token_hash=?
                    """, (stamp(), row["token_hash"]))
                return token
            token = secrets.token_urlsafe(32)
            self.db.execute("""
              INSERT INTO browsers(token_hash,visitor_id,person_id,consented_at,expires)
              VALUES(?,?,?,?,?)
            """, (digest(token), new_id(), new_id(), stamp(), time.time() + 30 * DAY))
            return token

    def snapshot(self, browser):
        row = self.one("SELECT snapshot FROM diagnostics WHERE person_id=?", (browser["person_id"],))
        return json.loads(row["snapshot"]) if row else None

    def state(self, token):
        with self._lock:
            row = self.browser(token, consent=False, required=False)
            if not row or row["revoked_at"]:
                return {"consentimento": False, "etapa_concluida": 0, "versao": 0, "tem_registros": row is not None,
                        "form_versao": FORM_VERSION, "bloco_disec": DISEC or None}
            saved = self.snapshot(row)
            return {
                "consentimento": True,
                "etapa_concluida": saved["etapa_concluida"] if saved else 0,
                "versao": saved["versao"] if saved else 0,
                "etapas": saved["etapas"] if saved else {},
                "resultado": saved["resultado"] if saved else None,
                "rascunho": json.loads(row["draft"]) if row["draft"] else None,
                # Versão do catálogo ativo (a página envia a mesma) e, na 2026.12.1, o bloco DISEC.
                "form_versao": FORM_VERSION,
                "bloco_disec": DISEC or None,
            }

    def save_draft(self, token, draft):
        if not isinstance(draft, dict):
            raise ChildError(422, "INVALID_DRAFT", "Rascunho inválido.")
        raw_profile = draft.get("perfil", {})
        if not isinstance(raw_profile, dict):
            raise ChildError(422, "INVALID_DRAFT", "Rascunho inválido.")
        allowed = ("organizacao", "responsavel", "tipo", "setor", "porte", "tempo", "telefone", "email")
        profile = {k: raw_profile[k][:254] for k in allowed if isinstance(raw_profile.get(k), str)}
        profile["aceite_termo"] = True
        profile["declaracao_veracidade"] = raw_profile.get("declaracao_veracidade") is True
        try:
            answers = normalize_answers(draft.get("respostas", []), None, partial=True)
            # 2026.12.1: respostas do bloco DISEC salvas a cada resposta (parciais).
            disec = normalize_disec(draft.get("disec") or [], partial=True) if DISEC else None
        except ValueError as error:
            raise ChildError(422, "INVALID_DRAFT", str(error)) from None
        saved = {"perfil": profile, "respostas": answers, **({"disec": disec} if disec else {})}
        with self.transaction():
            row = self.browser(token)
            self.db.execute("UPDATE browsers SET draft=? WHERE token_hash=?",
                            (encode(saved), row["token_hash"]))

    def address_hash(self, email):
        return hmac.new(self._key, ("adtis-child-address:" + email).encode("utf-8"), hashlib.sha256).hexdigest()

    def code_verifier(self, browser_hash, email, code):
        material = "\n".join(("adtis-child-email", browser_hash, email, code)).encode("utf-8")
        return hmac.new(self._key, material, hashlib.sha256).hexdigest()

    def request_code(self, token, email):
        try:
            address = contact_email(email)
        except ValueError as error:
            raise ChildError(422, "INVALID_EMAIL", str(error)) from None
        now = time.time()
        with self.transaction():
            row = self.browser(token)
            browser_hash = row["token_hash"]
            latest = self.one("SELECT expires FROM verification WHERE browser_hash=?", (browser_hash,))
            if latest and latest["expires"] > now + 540:
                return None
            subject_hash = self.address_hash(address)
            hour = int(now // 3600)
            limit = self.one("SELECT attempts FROM email_throttle WHERE address_hash=? AND hour=?", (subject_hash, hour))
            if limit and limit["attempts"] >= 5:
                return None
            self.db.execute("""
              INSERT INTO email_throttle(address_hash,hour,attempts) VALUES(?,?,1)
              ON CONFLICT(address_hash) DO UPDATE SET attempts=CASE WHEN hour=excluded.hour THEN attempts+1 ELSE 1 END,
                hour=excluded.hour
            """, (subject_hash, hour))
            code = str(secrets.randbelow(100_000_000)).zfill(8)
            self.db.execute("""
              INSERT INTO verification(browser_hash,email,verifier,expires) VALUES(?,?,?,?)
              ON CONFLICT(browser_hash) DO UPDATE SET email=excluded.email,
                verifier=excluded.verifier,expires=excluded.expires,attempts=0,verified_at=NULL
            """, (browser_hash, address, self.code_verifier(browser_hash, address, code), now + 600))
            return code

    def verify_code(self, token, email, code):
        try:
            address = contact_email(email)
        except ValueError:
            raise ChildError(422, "INVALID_CODE", "Código inválido ou expirado.") from None
        with self.transaction():
            row = self.browser(token)
            challenge = self.one("SELECT * FROM verification WHERE browser_hash=?", (row["token_hash"],))
            eligible = (
                challenge and challenge["email"] == address and challenge["expires"] > time.time()
                and challenge["attempts"] < 5 and challenge["verified_at"] is None
            )
            valid = eligible and isinstance(code, str) and re.fullmatch(r"[0-9]{8}", code) and hmac.compare_digest(
                challenge["verifier"], self.code_verifier(row["token_hash"], address, code)
            )
            if valid:
                self.db.execute("UPDATE verification SET verified_at=?,verifier='' WHERE browser_hash=?",
                                (stamp(), row["token_hash"]))
            elif eligible:
                self.db.execute("UPDATE verification SET attempts=attempts+1 WHERE browser_hash=?", (row["token_hash"],))
        if not valid:
            raise ChildError(422, "INVALID_CODE", "Código inválido ou expirado.")

    def complete(self, token, stage, version, expected, data):
        if version != FORM_VERSION or type(stage) is not int or not 1 <= stage <= 5 or type(expected) is not int:
            raise ChildError(422, "INVALID_STAGE", "Etapa ou versão inválida.")
        try:
            disec = None
            if stage == 1:
                # 2026.12.1: o bloco DISEC chega junto com a organização e fica em etapas[1].disec.
                disec = normalize_disec(data.get("disec") if isinstance(data, dict) else None) if DISEC else None
                data = normalize_profile(data)
            elif stage < 5:
                data = normalize_answers(data, stage)
            elif data is not None:
                raise ValueError("O resultado será calculado pelo servidor.")
        except ValueError as error:
            raise ChildError(422, "INVALID_STAGE", str(error)) from None
        with self.transaction():
            row = self.browser(token)
            saved = self.snapshot(row)
            current = saved["etapa_concluida"] if saved else 0
            revision = saved["versao"] if saved else 0
            if stage > current + 1 or expected != revision:
                raise ChildError(409, "STALE_PROGRESS", "O diagnóstico mudou. Reabra o progresso antes de continuar.")
            stages = saved["etapas"] if saved else {}
            now = stamp()
            initial_consent = saved["consentimento"] if saved else self.consent_tuple(row)
            verified_at = saved["email_verificado_em"] if saved else None
            if stage == 1 and data.get("email"):
                old_email = stages.get("1", {}).get("dados", {}).get("email")
                if not (verified_at and old_email == data["email"]):
                    challenge = self.one("SELECT * FROM verification WHERE browser_hash=? AND email=?",
                                         (row["token_hash"], data["email"]))
                    if not challenge or not challenge["verified_at"]:
                        raise ChildError(422, "EMAIL_REQUIRED", "Verifique o e-mail para continuar.")
                    verified_at = challenge["verified_at"]
            elif stage == 1:
                verified_at = None
            previous = stages.get(str(stage))
            completed_at = previous["concluida_em"] if previous else now
            stages[str(stage)] = {"concluida_em": completed_at, **({"dados": data} if stage < 5 else {})}
            if disec is not None:
                stages["1"]["disec"] = disec
            if stage == 1 and verified_at and verified_at > completed_at:
                # An updated address can be verified after initial completion.
                stages["1"]["email_atualizado_em"] = verified_at
            highest = max(stage, current)
            snapshot = {
                "id_pessoa": row["person_id"], "form_versao": FORM_VERSION, "versao": revision + 1,
                "consentimento": initial_consent, "email_verificado_em": verified_at, "etapas": stages,
                "etapa_concluida": highest, "resultado": calculate(stages) if highest == 5 else None,
                "atualizado_em": now,
            }
            self.db.execute("""
              INSERT INTO diagnostics(person_id,snapshot) VALUES(?,?)
              ON CONFLICT(person_id) DO UPDATE SET snapshot=excluded.snapshot
            """, (row["person_id"], encode(snapshot)))
            if stage == 1:
                if data.get("email"):
                    self.db.execute("""
                      INSERT INTO diagnostic_email(person_id,address_hash) VALUES(?,?)
                      ON CONFLICT(person_id) DO UPDATE SET address_hash=excluded.address_hash
                    """, (row["person_id"], self.address_hash(data["email"])))
                else:
                    self.db.execute("DELETE FROM diagnostic_email WHERE person_id=?", (row["person_id"],))
            self.db.execute("UPDATE browsers SET draft=NULL WHERE token_hash=?", (row["token_hash"],))
            self.enqueue("PUT", "/v1/diagnosticos/" + row["person_id"], snapshot, "progress",
                         person=row["person_id"], key="progress-" + row["person_id"] + "-" + str(revision + 1))
        return self.state(token)

    def issue_resume(self, token):
        with self.transaction():
            row = self.browser(token)
            if not self.snapshot(row):
                raise ChildError(409, "NO_PROGRESS", "Conclua a primeira etapa antes de gerar um link.")
            resume_token = secrets.token_urlsafe(32)
            self.db.execute("DELETE FROM resume_tokens WHERE person_id=?", (row["person_id"],))
            self.db.execute("INSERT INTO resume_tokens VALUES(?,?,?)",
                            (digest(resume_token), row["person_id"], time.time() + DAY))
            return resume_token

    def resume(self, token, resume_token):
        if not isinstance(resume_token, str) or not TOKEN_PATTERN.fullmatch(resume_token):
            raise ChildError(404, "RESUME_INVALID", "Link indisponível.")
        with self.transaction():
            row = self.browser(token)
            resume = self.one("SELECT * FROM resume_tokens WHERE token_hash=? AND expires>?",
                              (digest(resume_token), time.time()))
            if not resume or (row["person_id"] != resume["person_id"] and self.snapshot(row)):
                raise ChildError(404, "RESUME_INVALID", "Link indisponível.")
            self.db.execute("DELETE FROM resume_tokens WHERE token_hash=?", (resume["token_hash"],))
            self.db.execute("UPDATE browsers SET person_id=?,draft=NULL WHERE token_hash=?",
                            (resume["person_id"], row["token_hash"]))

    def recover_by_email(self, token, email, selected=None):
        try:
            email = contact_email(email)
        except ValueError:
            raise ChildError(422, "INVALID_EMAIL", "E-mail inválido.") from None
        with self.transaction():
            row = self.browser(token)
            recent = self.one("""
              SELECT 1 FROM verification WHERE browser_hash=? AND email=? AND verified_at IS NOT NULL AND expires>?
            """, (row["token_hash"], email, time.time()))
            if not recent:
                raise ChildError(403, "EMAIL_REQUIRED", "Verifique o e-mail para retomar seus diagnósticos.")
            available = {}
            for item in self.db.execute("""
              SELECT d.person_id,d.snapshot FROM diagnostics d JOIN diagnostic_email e USING(person_id)
              WHERE e.address_hash=? ORDER BY json_extract(d.snapshot,'$.atualizado_em') DESC LIMIT 100
            """, (self.address_hash(email),)):
                saved = json.loads(item["snapshot"])
                available[item["person_id"]] = {
                    "id": item["person_id"], "atualizado_em": saved["atualizado_em"],
                    "organizacao": saved["etapas"]["1"]["dados"]["organizacao"],
                    "etapa": saved["etapa_concluida"],
                }
            if selected is None:
                return list(available.values())
            if (not isinstance(selected, str) or selected not in available
                    or (row["person_id"] != selected and self.snapshot(row))):
                raise ChildError(404, "RESUME_INVALID", "Diagnóstico indisponível.")
            self.db.execute("UPDATE browsers SET person_id=?,draft=NULL WHERE token_hash=?", (selected, row["token_hash"]))
            self.db.execute("DELETE FROM verification WHERE browser_hash=?", (row["token_hash"],))
        return self.state(token)

    def consent_tuple(self, row):
        return {"versao": TERM_VERSION, "em": row["consented_at"]}

    def membership(self, row, session):
        if not isinstance(session, str) or not UUID_PATTERN.fullmatch(session):
            raise ChildError(422, "INVALID_SESSION", "Identificador de sessão inválido.")
        return {
            "visitante_id": row["visitor_id"], "pessoa_id": row["person_id"] if self.snapshot(row) else None,
            "sessao_id": session, "consentimento": self.consent_tuple(row),
        }

    def anonymous(self):
        with self.transaction():
            item = {"item_id": new_id(), "tipo": "visita_anonima", "ts": time.time(), "etapa": 1}
            self.enqueue("POST", "/v1/eventos", {"origem": "filho", "itens": [item]}, "anonymous")

    def events(self, token, session, events):
        if not isinstance(events, list) or not 1 <= len(events) <= 50:
            raise ChildError(422, "INVALID_EVENTS", "Eventos inválidos.")
        with self.transaction():
            row = self.browser(token)
            identity = self.membership(row, session)
            items = []
            for event in events:
                if not isinstance(event, dict) or not isinstance(event.get("tipo"), str) or event["tipo"] not in EVENTS or type(event.get("etapa")) is not int or not 1 <= event["etapa"] <= 5:
                    raise ChildError(422, "INVALID_EVENTS", "Eventos inválidos.")
                item = {**identity, "item_id": new_id(), "ts": time.time(), "tipo": event["tipo"], "etapa": event["etapa"]}
                if event["tipo"] == "clique" and isinstance(event.get("valor"), str) and event["valor"] in ACTIONS:
                    item["valor"] = event["valor"]
                if event["tipo"] == "entrada" and isinstance(event.get("valor"), dict):
                    meta = event["valor"]
                    item["valor"] = {k: meta[k] for k in ("dispositivo", "origem", "campanha")
                                    if isinstance(meta.get(k), str) and re.fullmatch(r"[A-Za-z0-9_.-]{1,60}", meta[k])}
                items.append(item)
            self.enqueue("POST", "/v1/eventos", {"origem": "filho", "itens": items}, "telemetry", row["person_id"], row["visitor_id"])

    def presence(self, token, session, ticks, questions):
        if (not isinstance(ticks, list) or not 1 <= len(ticks) <= 60
                or any(not isinstance(t, list) or len(t) != 2 or type(t[0]) is not int or not 1 <= t[0] <= 5
                       or type(t[1]) is not int or t[1] not in (0, 1) for t in ticks)
                or not isinstance(questions, dict) or len(questions) > 16
                or any(not re.fullmatch(r"(?:[0-9]|1[0-5])", k) or type(v) is not int or not 0 <= v <= len(ticks)
                       for k, v in questions.items())
                or sum(questions.values()) > sum(t[1] for t in ticks)):
            raise ChildError(422, "INVALID_PRESENCE", "Lote de presença inválido.")
        with self.transaction():
            row = self.browser(token)
            identity = self.membership(row, session)
            previous = self.one("SELECT * FROM sessions WHERE session_id=?", (session,))
            if previous and previous["visitor_id"] != row["visitor_id"]:
                raise ChildError(409, "SESSION_CONFLICT", "Sessão inválida.")
            now = time.time()
            summary = json.loads(previous["summary"]) if previous else {
                "inicio": stamp(now), "revisao": 0, "ativo_seg": 0, "tempos_etapa": {}, "tempos_pergunta": {},
            }
            if summary.get("consentimento") and summary["consentimento"] != identity["consentimento"]:
                raise ChildError(409, "SESSION_CONFLICT", "Abra uma nova sessão após o consentimento.")
            if summary["ativo_seg"] + sum(t[1] for t in ticks) > 604800:
                raise ChildError(409, "SESSION_CONFLICT", "Abra uma nova sessão para continuar.")
            items = []
            for i, (stage, active) in enumerate(ticks):
                ts = max(now - len(ticks) + 1 + i, datetime.fromisoformat(row["consented_at"].replace("Z", "+00:00")).timestamp())
                items.append({**identity, "item_id": new_id(), "ts": ts, "etapa": stage, "ativo": active})
                key = str(stage)
                summary["tempos_etapa"][key] = summary["tempos_etapa"].get(key, 0) + active
                summary["ativo_seg"] += active
            for key, seconds in questions.items():
                summary["tempos_pergunta"][key] = summary["tempos_pergunta"].get(key, 0) + seconds
            summary.update(identity, ultimo_sinal=stamp(now), revisao=summary["revisao"] + 1, etapa_atual=ticks[-1][0])
            self.db.execute("""
              INSERT INTO sessions(session_id,visitor_id,summary,updated) VALUES(?,?,?,?)
              ON CONFLICT(session_id) DO UPDATE SET summary=excluded.summary,updated=excluded.updated
            """, (session, row["visitor_id"], encode(summary), now))
            self.enqueue("POST", "/v1/presenca", {"origem": "filho", "itens": items}, "telemetry", row["person_id"], row["visitor_id"])
            previous_summary = self.one("""
              SELECT idempotency_key FROM outbox
              WHERE visitor_id=? AND kind='summary' AND state='PENDING' AND attempts=0
                AND json_extract(body,'$.itens[0].sessao_id')=?
              ORDER BY created DESC LIMIT 1
            """, (row["visitor_id"], session))
            if previous_summary:
                self.db.execute("UPDATE outbox SET body=? WHERE idempotency_key=?",
                                (encode({"origem": "filho", "itens": [summary]}), previous_summary["idempotency_key"]))
            else:
                self.enqueue("POST", "/v1/sessoes", {"origem": "filho", "itens": [summary]},
                             "summary", row["person_id"], row["visitor_id"])
                self.db.execute("UPDATE outbox SET next_attempt=? WHERE rowid=last_insert_rowid()", (now + 20,))

    def revoke(self, token, session, stage):
        with self.transaction():
            row = self.browser(token)
            identity = self.membership(row, session)
            if type(stage) is not int or not 1 <= stage <= 5:
                raise ChildError(422, "INVALID_STAGE", "Etapa inválida.")
            self.db.execute("UPDATE browsers SET revoked_at=?,draft=NULL WHERE token_hash=?", (stamp(), row["token_hash"]))
            self.db.execute("DELETE FROM verification WHERE browser_hash=?", (row["token_hash"],))
            self.db.execute("DELETE FROM outbox WHERE visitor_id=? AND kind IN ('telemetry','summary') AND state<>'SENT'", (row["visitor_id"],))
            event = {**identity, "item_id": new_id(), "ts": time.time(), "etapa": stage, "tipo": "consentimento_revogado"}
            self.enqueue("POST", "/v1/eventos", {"origem": "filho", "itens": [event]}, "revoke",
                         row["person_id"], row["visitor_id"])

    def export(self, token, parent=None):
        started = stamp()
        with self.transaction():
            row = self.browser(token, consent=False)
            person = row["person_id"]
            proven_visitors = [v["visitor_id"] for v in self.db.execute(
                "SELECT visitor_id FROM browsers WHERE person_id=? ORDER BY visitor_id", (person,))]
            if len(proven_visitors) > 200:
                raise ChildError(413, "EXPORT_TOO_LARGE", "Solicite atendimento para exportar este volume de dados.")
            visitors = self.db.execute("SELECT consented_at,revoked_at,draft FROM browsers WHERE person_id=?", (row["person_id"],))
            result = {
                "formato": "adtis-titular-v1", "inicio_em": started,
                "alcance": "pai_e_filho" if parent is not None else "somente_filho_sem_integracao",
                "diagnostico": self.snapshot(row),
                "navegadores": [
                    {"consentimento_em": v["consented_at"], "revogacao_em": v["revoked_at"],
                     "rascunho": json.loads(v["draft"]) if v["draft"] else None}
                    for v in visitors
                ],
                "sessoes": [json.loads(s["summary"]) for s in self.db.execute("""
                  SELECT s.summary FROM sessions s JOIN browsers b ON b.visitor_id=s.visitor_id WHERE b.person_id=?
                """, (row["person_id"],))],
                "pendencias_sincronizacao": [
                    {"tipo": p["kind"], "estado": p["state"], "dados": json.loads(p["body"])}
                    for p in self.db.execute("""
                      SELECT kind,state,body FROM outbox WHERE body IS NOT NULL AND kind IN ('progress','telemetry','summary','revoke')
                        AND (person_id=? OR visitor_id IN (SELECT visitor_id FROM browsers WHERE person_id=?))
                      ORDER BY created,idempotency_key
                    """, (person, person))
                ],
            }
        if parent is not None:
            try:
                result["pai"] = parent.export_subject(person, proven_visitors)
            except (OSError, ValueError, http.client.HTTPException):
                raise ChildError(503, "EXPORT_UNAVAILABLE", "Não foi possível reunir todos os dados. Tente novamente ou solicite atendimento.") from None
        with self._lock:
            current = self.browser(token, consent=False)
            if current["person_id"] != person:
                raise ChildError(409, "EXPORT_SESSION_CHANGED", "Sua sessão mudou. Solicite a exportação novamente.")
        result["concluido_em"] = stamp()
        if len(encode(result).encode("utf-8")) > 32 * 1024 * 1024:
            raise ChildError(413, "EXPORT_TOO_LARGE", "Solicite atendimento para exportar este volume de dados.")
        return result

    def erase(self, person):
        visitors = [v["visitor_id"] for v in self.db.execute("SELECT visitor_id FROM browsers WHERE person_id=?", (person,))]
        self.db.execute("""
          DELETE FROM outbox WHERE person_id=? OR visitor_id IN (SELECT visitor_id FROM browsers WHERE person_id=?)
        """, (person, person))
        self.db.execute("DELETE FROM verification WHERE browser_hash IN (SELECT token_hash FROM browsers WHERE person_id=?)", (person,))
        self.db.execute("DELETE FROM sessions WHERE visitor_id IN (SELECT visitor_id FROM browsers WHERE person_id=?)", (person,))
        self.db.execute("DELETE FROM browsers WHERE person_id=?", (person,))
        self.db.execute("DELETE FROM diagnostic_email WHERE person_id=?", (person,))
        self.db.execute("DELETE FROM diagnostics WHERE person_id=?", (person,))
        self.db.execute("DELETE FROM resume_tokens WHERE person_id=?", (person,))
        for offset in range(0, max(1, len(visitors)), 200):
            self.enqueue("DELETE", "/v1/diagnosticos/" + person,
                         {"id_pessoa": person, "em": stamp(), "visitantes": visitors[offset:offset + 200]}, "delete", person)

    def delete(self, token):
        with self.transaction():
            row = self.browser(token, consent=False)
            self.erase(row["person_id"])

    def clean(self):
        now = time.time()
        with self.transaction():
            expired = self.db.execute("""
              SELECT d.person_id FROM diagnostics d WHERE NOT EXISTS (
                SELECT 1 FROM diagnostic_email e WHERE e.person_id=d.person_id
              ) AND NOT EXISTS (SELECT 1 FROM browsers b WHERE b.person_id=d.person_id AND b.expires>?)
                AND NOT EXISTS (SELECT 1 FROM resume_tokens t WHERE t.person_id=d.person_id AND t.expires>?)
              LIMIT 100
            """, (now, now)).fetchall()
            for item in expired:
                self.erase(item["person_id"])
            self.db.execute("DELETE FROM verification WHERE expires<? AND verified_at IS NULL", (now,))
            self.db.execute("DELETE FROM verification WHERE browser_hash IN (SELECT token_hash FROM browsers WHERE expires<?)", (now,))
            self.db.execute("UPDATE browsers SET draft=NULL WHERE expires<?", (now,))
            self.db.execute("DELETE FROM resume_tokens WHERE expires<?", (now,))
            self.db.execute("DELETE FROM sessions WHERE updated<?", (now - 30 * DAY,))
            self.db.execute("DELETE FROM email_throttle WHERE hour<?", (int(now // 3600) - 1,))
            self.db.execute("DELETE FROM outbox WHERE created<? AND kind NOT IN ('delete','catalog')", (now - 30 * DAY,))
            self.db.execute("DELETE FROM outbox WHERE created<? AND kind='delete' AND state='SENT'", (now - 31 * DAY,))

    def deliver(self, client):
        with self.transaction():
            now = time.time()
            row = self.one("""
              SELECT * FROM outbox WHERE state='PENDING' AND next_attempt<=?
                AND (lease_until IS NULL OR lease_until<=?)
              ORDER BY CASE kind WHEN 'delete' THEN 0 WHEN 'catalog' THEN 1 WHEN 'revoke' THEN 2 ELSE 3 END,created LIMIT 1
            """, (now, now))
            if not row:
                return False
            lease = secrets.token_hex(16)
            self.db.execute("""
              UPDATE outbox SET lease_token=?,lease_until=?,attempts=attempts+1 WHERE idempotency_key=?
            """, (lease, now + 60, row["idempotency_key"]))
        status = 200
        missing_catalog = False
        try:
            client.send(row["method"], row["path"], json.loads(row["body"]), row["idempotency_key"])
        except urllib.error.HTTPError as error:
            status = error.code
            if status == 422:
                try:
                    missing_catalog = json.loads(error.read(8192)).get("code") == "CHILD_CATALOG_REQUIRED"
                except (ValueError, AttributeError, OSError):
                    pass
            error.close()
        except (OSError, ValueError):
            status = 503
        with self.transaction():
            if status in (200, 410):
                self.db.execute("""
                  UPDATE outbox SET state='SENT',body=NULL,person_id=NULL,visitor_id=NULL,path='',status_code=?,
                    lease_token=NULL,lease_until=NULL WHERE idempotency_key=? AND lease_token=?
                """, (status, row["idempotency_key"], lease))
            else:
                tries = row["attempts"] + 1
                retry = status in (401, 429) or status >= 500 or missing_catalog
                self.db.execute("""
                  UPDATE outbox SET state=?,status_code=?,next_attempt=?,lease_token=NULL,lease_until=NULL
                  WHERE idempotency_key=? AND lease_token=?
                """, ("PENDING" if retry else "FAILED", status,
                      time.time() + min(3600, 5 * 2 ** min(tries, 10)), row["idempotency_key"], lease))
        return True

    def health(self):
        with self._lock:
            return {row["state"]: row["n"] for row in self.db.execute("SELECT state,count(*) n FROM outbox GROUP BY state")}
