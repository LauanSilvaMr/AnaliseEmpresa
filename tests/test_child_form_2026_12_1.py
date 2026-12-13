"""Formulário 2026.12.1 no Sistema Filho: bloco DISEC gravado em etapas[1].disec, Gestão pontuando igual."""
import json
import os
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CHILD = ROOT / "integrations" / "adtis-child"

SCRIPT = r'''
import json, sys, tempfile
from pathlib import Path
sys.path.insert(0, sys.argv[1])
from catalog import FORM_VERSION, DISEC, QUESTIONS, normalize_disec
from store import ChildError, ChildStore
ancoras = [q["id"] for q in DISEC if q["tipo"] == "ancora"]
out = {"versao": FORM_VERSION, "gestao": len(QUESTIONS), "disec": len(DISEC)}
def erro(valor):
    try:
        normalize_disec(valor)
        return None
    except ValueError as e:
        return str(e)
out["falta_a1"] = erro([{"id": i, "valores": ["ns"]} for i in ancoras if i != "A1"])
out["pula_a4"] = erro([{"id": i, "valores": ["3"]} for i in ancoras] + [{"id": "A4_anvisa", "valores": ["nao"]}])
out["fora"] = erro([{"id": i, "valores": ["9"]} for i in ancoras])
with tempfile.TemporaryDirectory() as d:
    store = ChildStore(Path(d) / "t.sqlite", bytes(32))
    token = store.consent(None)
    perfil = {"organizacao": "Organização sintética", "responsavel": "Pessoa sintética", "tipo": "Startup", "setor": "Saúde",
              "aceite_termo": True, "declaracao_veracidade": True,
              "disec": [{"id": i, "valores": ["4"]} for i in ancoras] + [{"id": "B1_vertical", "valores": ["V2"]}]}
    try:
        store.complete(token, 1, FORM_VERSION, 0, {k: v for k, v in perfil.items() if k != "disec"})
        out["sem_bloco"] = None
    except ChildError as e:
        out["sem_bloco"] = e.code
    store.complete(token, 1, FORM_VERSION, 0, perfil)
    row = store.db.execute("SELECT snapshot FROM diagnostics").fetchone()[0]
    snap = json.loads(row) if isinstance(row, str) else json.loads(row.decode())
    out["gravado"] = snap["etapas"]["1"]["disec"][0]
    out["perfil_sem_disec"] = "disec" not in snap["etapas"]["1"]["dados"]
    store.close()
print(json.dumps(out))
'''


class ChildForm2026121Test(unittest.TestCase):
    def run_version(self, version):
        env = {**os.environ, "ADTIS_CHILD_FORM_VERSION": version}
        r = subprocess.run([sys.executable, "-B", "-c", SCRIPT, str(CHILD)], env=env, capture_output=True, text=True, check=False)
        self.assertEqual(r.returncode, 0, r.stderr)
        return json.loads(r.stdout.strip().splitlines()[-1])

    def test_bloco_disec_gravado_e_validado(self):
        out = self.run_version("2026.12.1")
        self.assertEqual(out["versao"], "2026.12.1")
        self.assertEqual(out["gestao"], 16)
        self.assertEqual(out["disec"], 26)
        self.assertIn("A1", out["falta_a1"])
        self.assertIn("pulada", out["pula_a4"])
        self.assertIsNotNone(out["fora"])
        self.assertEqual(out["sem_bloco"], "INVALID_STAGE")
        self.assertEqual(out["gravado"], {"id": "B1_vertical", "valores": ["V2"]})
        self.assertTrue(out["perfil_sem_disec"])

    def test_gestao_igual_nas_tres_versoes(self):
        textos = {}
        for v in ("2026.11.1", "2026.11.2", "2026.12.1"):
            q = json.loads((CHILD / f"catalogo-{v}.json").read_text(encoding="utf-8"))["perguntas"]
            textos[v] = [(x["indice"], x["etapa"], x["dimensao"], x["tipo"]) for x in q if x.get("pontua", True)]
        self.assertEqual(textos["2026.11.1"], textos["2026.11.2"])
        self.assertEqual(textos["2026.11.1"], textos["2026.12.1"])


if __name__ == "__main__":
    unittest.main()
