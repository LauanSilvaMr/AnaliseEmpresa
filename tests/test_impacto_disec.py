import csv
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "scripts" / "impacto-disec.py"
HEADERS = ["Startup", "Versão", "Estado", "Trilha", "Avaliação", "Maturidade", "Alinhamento", "Prontidão"]


class ImpactoDisecTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        # Usa uma configuração gerada pelo mecanismo DISEC do ADTIS para testar a paridade.
        cls.fixture = json.loads(subprocess.check_output(["node", "--input-type=module", "-e", """
          import { defaultMethod, classify } from './shared/disec-method.mjs';
          const config = structuredClone(defaultMethod);
          config.thresholds = { maturity: 70, alignment: 65 };
          const pairs = [[65, 80], [70, 65], [69.99999999999999, 65], [70, 64.99999999999999], [55, 62]];
          console.log(JSON.stringify({
            proposal: { baseVersion: 3, baseline: defaultMethod, config, justification: 'Revisão de corte em teste.' },
            cases: pairs.map(([m,a])=>[m,a,classify(m,a,defaultMethod.thresholds),classify(m,a,config.thresholds)])
          }));
        """], cwd=ROOT, text=True))

    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        directory = Path(self.temp.name)
        self.json = directory / "proposal.json"
        self.csv = directory / "portfolio.csv"
        self.details = directory / "detalhes.csv"
        self.proposal = json.loads(json.dumps(self.fixture["proposal"]))
        self.write_proposal()

    def write_proposal(self):
        self.json.write_text(json.dumps(self.proposal), encoding="utf-8")

    def write_rows(self, rows):
        with self.csv.open("w", encoding="utf-8-sig", newline="") as file:
            writer = csv.writer(file, delimiter=";")
            writer.writerow(HEADERS)
            writer.writerows(rows)

    def simulate(self, *args):
        return subprocess.run([sys.executable, str(SCRIPT), str(self.json), str(self.csv), *map(str, args)],
                              capture_output=True, text=True, check=False)

    def test_csv_parity_and_detail_export_at_exact_cutoffs(self):
        cases = self.fixture["cases"]
        self.write_rows(("Startup; publicada", 3, "PUBLISHED", current, f"id-{i}",
                         maturity, alignment, 75)
                        for i, (maturity, alignment, current, _) in enumerate(cases))
        result = self.simulate("--detalhes", self.details)
        self.assertEqual(result.returncode, 0, result.stderr)
        report = json.loads(result.stdout)
        changed = sum(current != future for _, _, current, future in cases)
        self.assertEqual(report["avaliacoes_comparaveis"], len(cases))
        self.assertEqual(report["avaliacoes_com_mudanca_de_trilha"], changed)
        with self.details.open(encoding="utf-8-sig", newline="") as file:
            rows = {row["Avaliacao"]: row for row in csv.DictReader(file, delimiter=";")}
        for i, (_, _, current, future) in enumerate(cases):
            if future != current:
                self.assertEqual(rows[f"id-{i}"]["Trilha simulada"], future)
            else:
                self.assertNotIn(f"id-{i}", rows)
        self.assertNotIn("Startup; publicada", result.stdout + self.details.read_text())

    def test_preserves_publication_and_version_boundaries(self):
        row = ["Empresa", 3, "PUBLISHED", "Converter", "E1", 65, 80, 70]
        self.write_rows([
            row, row,
            ["Empresa", 4, "PUBLISHED", "Converter", "E2", 65, 80, 70],
            ["Empresa", 3, "IN_REVIEW", "Converter", "E3", 65, 80, 70],
            ["Empresa", 3, "PUBLISHED", "Converter", "E4", "", 80, 70],
            ["Empresa", 3, "PUBLISHED", "Nutrir", "E5", 65, 80, 70],
        ])
        result = self.simulate()
        self.assertEqual(result.returncode, 0, result.stderr)
        report = json.loads(result.stdout)
        self.assertEqual(report["avaliacoes_comparaveis"], 1)
        self.assertEqual(report["registros_excluidos"], {
            "avaliacao_repetida": 1, "outra_versao": 1, "sem_publicacao": 1,
            "nota_incompleta_ou_invalida": 1, "trilha_incompativel_com_referencia": 1,
        })

    def test_mixed_proposal_requires_an_explicit_partial_simulation(self):
        first = self.proposal["config"]["criteria"][0]
        first["required"] = not first["required"]
        self.write_proposal()
        self.write_rows([])
        refused = self.simulate()
        self.assertEqual(refused.returncode, 2)
        self.assertIn("--somente-cortes", refused.stderr)
        accepted = self.simulate("--somente-cortes")
        self.assertEqual(accepted.returncode, 0, accepted.stderr)
        self.assertTrue(json.loads(accepted.stdout)["ha_mudancas_de_calculo_fora_da_simulacao"])

    def test_does_not_overwrite_detail_files_and_prevents_formula_evaluation(self):
        self.write_rows([["Empresa", 3, "PUBLISHED", "Converter", "=1+1", 65, 80, 70]])
        self.assertEqual(self.simulate("--detalhes", self.details).returncode, 0)
        original = self.details.read_bytes()
        self.assertIn(b"'=1+1", original)
        self.assertEqual(self.simulate("--detalhes", self.details).returncode, 2)
        self.assertEqual(self.details.read_bytes(), original)

    def simulate_service(self, source):
        return subprocess.run(
            [sys.executable, "-B", str(SCRIPT), "--servico"], input=json.dumps(source),
            capture_output=True, text=True, check=False,
        )

    def test_service_aggregates_published_cutoffs_and_keeps_version_boundaries(self):
        matches = self.fixture["cases"]
        rows = [{
            "id": "evaluation-" + str(i), "version": 3, "status": current, "sector": "Sintético",
            "vertical": "V1", "notes": {"maturity": maturity, "alignment": alignment, "readiness": 70},
        } for i, (maturity, alignment, current, simulated) in enumerate(matches)]
        rows += [dict(rows[0], id="other-method", version=4)]
        result = self.simulate_service({"proposal": self.proposal, "rows": rows})
        self.assertEqual(result.returncode, 0, result.stderr)
        report = json.loads(result.stdout)
        self.assertEqual(report["avaliacoes_comparaveis"], len(matches))
        self.assertEqual(report["registros_excluidos"], {"outra_versao": 1})
        self.assertEqual(report["grupos"]["setor"][0]["avaliacoes"], len(matches))
        self.assertEqual(report["grupos"]["setor"][0]["variacao_media"], 0)

    def test_service_marks_missing_evidence_and_uses_criterion_results_when_available(self):
        config = self.proposal["config"]
        config["criteria"][0]["required"] = not config["criteria"][0]["required"]
        baseline = self.proposal["baseline"]
        scale = baseline["scale"][-1]["value"]
        marks = [{"id": c["id"], "value": scale, "evidence": True} for c in baseline["criteria"]]
        all_filled = {
            "id": "complete", "version": 3, "status": "Converter",
            "notes": dict.fromkeys(["maturity", "alignment", "readiness"], 100), "criteria": marks,
        }
        result = self.simulate_service({
            "proposal": self.proposal,
            "rows": [all_filled, dict(all_filled, id="missing", criteria=marks[1:])],
        })
        self.assertEqual(result.returncode, 0, result.stderr)
        report = json.loads(result.stdout)
        self.assertEqual(report["avaliacoes_comparaveis"], 1)
        self.assertEqual(report["registros_excluidos"], {"criterios_sem_evidencia_comparavel": 1})
        self.assertEqual(report["modo"], "SIMULACAO_COM_RECALCULO")

    def test_service_keeps_node_scoring_at_exact_weighted_cutoff(self):
        config = self.proposal["config"]
        weights = [5, 0.2, 19.9, 5.8, 2.3, 66.8]
        # Meta 4: nota 3 em 1..5 normaliza para 0,5 → pilar exatamente 50 com pesos fracionários.
        config["thresholds"]["maturity"] = 50
        config["criteria"] = [c for c in config["criteria"] if c["pillar"] != "maturity"] + [
            {"id": "weighted-" + str(i), "code": "M" + str(i), "pillar": "maturity", "required": True, "weight": w}
            for i, w in enumerate(weights)
        ]
        self.proposal["baseline"] = json.loads(json.dumps(config))
        self.proposal["baseline"]["thresholds"] = {"maturity": 50, "alignment": 60}
        config["thresholds"]["alignment"] = 65
        scale = config["scale"]
        high = scale[-1]["value"]
        result = self.simulate_service({
            "proposal": self.proposal,
            "rows": [{"id": "boundary", "version": 3, "status": "Converter",
                      "notes": {"maturity": 50, "alignment": 100, "readiness": 100},
                      "criteria": [{"id": c["id"], "value": 3 if c["pillar"] == "maturity" else high, "evidence": True}
                                   for c in config["criteria"]]}],
        })
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(json.loads(result.stdout)["matriz_trilha_atual_para_simulada"]["Converter"]["Converter"], 1)

    def test_rejects_preview_payload_without_an_official_version(self):
        self.proposal["baseVersion"] = 0
        self.write_proposal()
        self.write_rows([])
        result = self.simulate()
        self.assertEqual(result.returncode, 2)
        self.assertIn("versão ativa", result.stderr)


if __name__ == "__main__":
    unittest.main()
