import json
import sys
import threading
import urllib.request
import tempfile
import unittest
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "integrations" / "adtis-child"))
from catalog import FORM_VERSION, QUESTIONS
from store import ChildError, ChildStore
from server import create_server


def profile(email=None):
    return {
        "organizacao": "Organização sintética", "responsavel": "Pessoa sintética",
        "tipo": "Projeto", "setor": "Educação",
        "email": email, "aceite_termo": True, "declaracao_veracidade": True,
    }


class ChildStoreTest(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.store = ChildStore(Path(directory.name) / "test.sqlite", bytes(32))
        self.addCleanup(self.store.close)

    def session(self):
        return self.store.consent(None)

    def test_email_proof_remains_bound_to_the_browser_session(self):
        first = self.session()
        second = self.session()
        email = "formed@example.invalid"
        self.assertIsNotNone(self.store.request_code(first, email))
        proof = self.store.request_code(second, "another@example.invalid")
        self.store.verify_code(second, "another@example.invalid", proof)
        with self.assertRaises(ChildError) as error:
            self.store.complete(second, 1, FORM_VERSION, 0, profile(email))
        self.assertEqual(error.exception.code, "EMAIL_REQUIRED")

    def test_cumulative_progress_score_and_one_time_resume(self):
        first = self.session()
        self.store.save_draft(first, {"perfil": profile(), "respostas": []})
        self.assertEqual(self.store.state(first)["rascunho"]["perfil"]["tipo"], "Projeto")
        state = self.store.complete(first, 1, FORM_VERSION, 0, profile())
        self.assertEqual(state["versao"], 1)
        with self.assertRaises(ChildError):
            self.store.complete(first, 3, FORM_VERSION, 1, [])
        for stage in [2, 3, 4]:
            answers = [
                {"indice": q["indice"], "valores": ["1"] if q["tipo"] == "sn" else ["0", "1", "2", "3"]}
                for q in QUESTIONS if q["etapa"] == stage
            ]
            state = self.store.complete(first, stage, FORM_VERSION, stage - 1, answers)
        state = self.store.complete(first, 5, FORM_VERSION, 4, None)
        self.assertEqual(state["resultado"]["percentual"], 100)
        self.assertEqual(state["etapa_concluida"], 5)
        link = self.store.issue_resume(first)
        second = self.session()
        self.store.resume(second, link)
        self.assertEqual(self.store.state(second)["versao"], 5)
        with self.assertRaises(ChildError):
            self.store.resume(self.session(), link)

    def test_consent_revocation_and_deletion_remove_pending_personal_payload(self):
        cookie = self.session()
        self.store.complete(cookie, 1, FORM_VERSION, 0, profile())
        self.store.events(cookie, str(uuid.uuid4()), [{"tipo": "entrada", "etapa": 1}])
        self.store.revoke(cookie, str(uuid.uuid4()), 1)
        with self.assertRaises(ChildError):
            self.store.events(cookie, str(uuid.uuid4()), [{"tipo": "entrada", "etapa": 1}])
        self.store.delete(cookie)
        self.assertFalse(self.store.state(cookie)["consentimento"])
        queued = self.store.db.execute("SELECT method,body FROM outbox WHERE method='DELETE' OR person_id IS NOT NULL").fetchall()
        self.assertEqual(len(queued), 1)
        self.assertEqual(queued[0]["method"], "DELETE")
        self.assertNotIn("Organização sintética", queued[0]["body"])


    def test_http_verification_delivers_only_to_test_transport_and_never_in_response(self):
        deliveries = []
        server = create_server("127.0.0.1", 0, "http://127.0.0.1", self.store,
                               lambda address, code: deliveries.append((address, code)))
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        self.addCleanup(server.server_close)
        self.addCleanup(thread.join)
        self.addCleanup(server.shutdown)

        def post(path, data, cookie=None):
            headers = {"Origin": server.origin, "Content-Type": "application/json"}
            if cookie:
                headers["Cookie"] = cookie
            request = urllib.request.Request(server.origin + path, json.dumps(data).encode(), headers, method="POST")
            return urllib.request.urlopen(request, timeout=4)

        with post("/api/consentimento", {"aceite": True}) as response:
            cookie = response.headers["Set-Cookie"].split(";", 1)[0]
            self.assertIn("HttpOnly", response.headers["Set-Cookie"])
        email = "verified@example.invalid"
        with post("/api/email/solicitar", {"email": email}, cookie) as response:
            self.assertEqual(response.status, 202)
            self.assertEqual(json.load(response), {"ok": True})
        self.assertEqual(deliveries[0][0], email)
        code = deliveries[0][1]
        self.assertRegex(code, "^[0-9]{8}$")
        with post("/api/email/verificar", {"email": email, "codigo": code}, cookie) as response:
            self.assertEqual(response.status, 200)
        with post("/api/progresso", {"etapa": 1, "form_versao": FORM_VERSION, "versao": 0,
                                    "dados": profile(email)}, cookie) as response:
            self.assertEqual(json.load(response)["etapa_concluida"], 1)

    def test_export_contains_pending_payloads_without_authentication_material(self):
        cookie = self.session()
        other = self.session()
        self.store.complete(cookie, 1, FORM_VERSION, 0, profile())
        self.store.complete(other, 1, FORM_VERSION, 0, {**profile(), "organizacao": "Outro titular"})
        self.store.events(cookie, str(uuid.uuid4()), [{"tipo": "entrada", "etapa": 1}])
        self.store.issue_resume(cookie)
        self.store.request_code(cookie, "private@example.invalid")
        data = self.store.export(cookie)
        self.assertEqual(len(data["pendencias_sincronizacao"]), 2)
        encoded = json.dumps(data)
        self.assertIn('entrada', encoded)
        self.assertNotIn('Outro titular', encoded)
        for secret in ('token_hash', 'verifier', 'private@example.invalid', cookie, 'lease_token'):
            self.assertNotIn(secret, encoded)

    def test_integral_export_uses_owned_subject_and_rejects_parent_failure(self):
        cookie = self.session()
        self.store.complete(cookie, 1, FORM_VERSION, 0, profile())
        class Unavailable:
            def export_subject(self, person, visitors):
                raise OSError("synthetic outage")
        with self.assertRaises(ChildError) as error:
            self.store.export(cookie, Unavailable())
        self.assertEqual(error.exception.code, "EXPORT_UNAVAILABLE")
        self.assertEqual(self.store.state(cookie)["versao"], 1)

    def test_export_revalidates_the_session_after_reading_the_parent(self):
        cookie = self.session()
        self.store.complete(cookie, 1, FORM_VERSION, 0, profile())
        store = self.store
        class SessionExpired:
            def export_subject(self, person, visitors):
                store.db.execute("UPDATE browsers SET expires=0")
                return {"sinais": []}
        with self.assertRaises(ChildError) as error:
            self.store.export(cookie, SessionExpired())
        self.assertEqual(error.exception.status, 403)

    def test_export_from_resumed_browser_excludes_unrelated_draft_and_works_after_revocation(self):
        first, other = self.session(), self.session()
        self.store.complete(first, 1, FORM_VERSION, 0, profile())
        self.store.save_draft(other, {"perfil": {"organizacao": "Rascunho de outro titular"}})
        resumed = self.session()
        self.store.resume(resumed, self.store.issue_resume(first))
        self.store.revoke(resumed, str(uuid.uuid4()), 1)
        data = self.store.export(resumed)
        self.assertEqual(data["diagnostico"]["versao"], 1)
        self.assertEqual(len(data["navegadores"]), 2)
        self.assertNotIn("Rascunho de outro titular", json.dumps(data))
        self.store.delete(first)
        with self.assertRaises(ChildError):
            self.store.export(resumed)

    def test_restart_preserves_progress_and_clears_successful_delivery_bodies(self):
        cookie = self.session()
        self.store.complete(cookie, 1, FORM_VERSION, 0, profile())
        sent = []
        class Provider:
            def send(self, *args):
                sent.append(args)
        self.assertTrue(self.store.deliver(Provider()))
        self.assertTrue(self.store.deliver(Provider()))
        self.assertEqual(len(sent), 2)
        self.assertEqual(self.store.db.execute("SELECT count(*) FROM outbox WHERE body IS NULL").fetchone()[0], 2)
        path = self.store.db.execute("PRAGMA database_list").fetchone()[2]
        reopened = ChildStore(path, bytes(32))
        self.addCleanup(reopened.close)
        self.assertEqual(reopened.state(cookie)["versao"], 1)
        self.assertFalse(reopened.deliver(Provider()))


    def test_recovery_requires_recent_verified_address_and_expires_empty_records(self):
        email = "recovery@example.invalid"
        first = self.session()
        self.store.verify_code(first, email, self.store.request_code(first, email))
        self.store.complete(first, 1, FORM_VERSION, 0, profile(email))
        self.store.db.execute("UPDATE browsers SET expires=0")
        newcomer = self.session()
        with self.assertRaises(ChildError):
            self.store.recover_by_email(newcomer, email)
        self.store.db.execute("DELETE FROM email_throttle")
        self.store.verify_code(newcomer, email, self.store.request_code(newcomer, email))
        records = self.store.recover_by_email(newcomer, email)
        self.assertEqual(len(records), 1)
        self.assertEqual(self.store.recover_by_email(newcomer, email, records[0]["id"])["versao"], 1)
        anonymous = self.session()
        self.store.complete(anonymous, 1, FORM_VERSION, 0, profile())
        self.store.db.execute("UPDATE browsers SET expires=0")
        self.store.clean()
        self.assertEqual(self.store.db.execute("SELECT count(*) FROM diagnostics").fetchone()[0], 1)
        self.assertEqual(self.store.db.execute("SELECT count(*) FROM outbox WHERE method='DELETE'").fetchone()[0], 1)

    def test_transient_outage_stays_recoverable_and_sent_paths_are_anonymized(self):
        cookie = self.session()
        self.store.complete(cookie, 1, FORM_VERSION, 0, profile())
        class Unavailable:
            def send(self, *args):
                raise OSError("simulated transport")
        for _ in range(15):
            self.store.db.execute("UPDATE outbox SET next_attempt=0")
            self.assertTrue(self.store.deliver(Unavailable()))
        self.assertEqual(self.store.health(), {"PENDING": 2})
        sent = []
        class Recovered:
            def send(self, *args):
                sent.append(args)
        self.store.db.execute("UPDATE outbox SET next_attempt=0")
        self.assertTrue(self.store.deliver(Recovered()))
        self.assertTrue(self.store.deliver(Recovered()))
        self.assertEqual(len(sent), 2)
        self.assertEqual(self.store.db.execute("SELECT count(*) FROM outbox WHERE path=''").fetchone()[0], 2)
