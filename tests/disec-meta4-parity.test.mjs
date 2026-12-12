/**
 * Critério de aceite 1 (Meta 4): a mesma entrada dá a mesma trilha no motor (shared/disec-method.mjs),
 * no simulador Python (scripts/impacto-disec.py) e no simulador do lead (evaluationInnovationService).
 */
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { calculatePillars, defaultMethod } from "../shared/disec-method.mjs";
import { simulateDisecEvaluation } from "../server/analytics/bundle.mjs";

const TRACK = { Converter: "CONVERTER", Desenvolver: "DESENVOLVER", Conectar: "CONECTAR", Nutrir: "NUTRIR" };
const pillar100 = (v) => ((v - 1) / 4) * 100;

test("motor, simulador Python e simulador do lead dão a mesma trilha (inclusive no corte 60)", () => {
  const casos = [];
  for (const m of [1, 2, 3, 3.4, 3.5, 4, 5]) for (const a of [1, 3, 3.4, 3.5, 4.2, 5]) casos.push([m, a, 3]);
  const py = JSON.parse(execFileSync("python3", ["-I", "-c", `
import importlib.util, json, sys
spec = importlib.util.spec_from_file_location("impacto", "scripts/impacto-disec.py")
mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)
casos = json.loads(sys.argv[1])
print(json.dumps([mod.classify(m, a, {"maturity": 60, "alignment": 60}) for m, a in casos]))
`, JSON.stringify(casos.map(([m, a]) => [pillar100(m), pillar100(a)]))], { encoding: "utf8" }));
  casos.forEach(([m, a, r], i) => {
    const motor = calculatePillars({ maturity: pillar100(m), alignment: pillar100(a), readiness: pillar100(r) }, defaultMethod);
    const lead = simulateDisecEvaluation({ maturity: m, alignment: a, readiness: r, vertical: "V4" });
    assert.equal(TRACK[motor.status], lead.track, `lead ${m}/${a}`);
    assert.equal(py[i], motor.status, `python ${m}/${a}`);
    assert.equal(Number(lead.weighted_score.toFixed(2)), Number(motor.final.toFixed(2)), `nota ${m}/${a}`);
  });
});
