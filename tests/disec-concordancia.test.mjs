// 2.6 · Cálculo da concordância entre analistas com um conjunto fixo; sorteio reproduzível; sem mudar notas.
import test from "node:test";
import assert from "node:assert/strict";
import { defaultMethod } from "../shared/disec-method.mjs";
import { distribuirRevisores, relatorioConcordancia, sortearAmostra, trimestreDe } from "../shared/disec-concordancia.mjs";

test("relatório por critério com conjunto fixo: diferença média, concordância exata e mais divergentes", () => {
  const pares = [
    { primeira: { technology: 4, traction: 3, team: 2, vertical: 5 }, segunda: { technology: 4, traction: 1, team: 3, vertical: 5 } },
    { primeira: { technology: 3, traction: 4, team: 2, vertical: 4 }, segunda: { technology: 5, traction: 2, team: 2, vertical: null } },
    { primeira: { technology: 5, traction: 5, team: 4 }, segunda: { technology: 5, traction: 4, team: 4 } },
  ];
  const r = relatorioConcordancia(pares, defaultMethod);
  const por = Object.fromEntries(r.criterios.map((c) => [c.code, c]));
  assert.equal(r.pares, 3);
  assert.deepEqual([por.A1.n, por.A1.diferencaMedia, por.A1.concordanciaExata, por.A1.maiorDiferenca], [3, 0.67, 0.67, 2]);
  assert.deepEqual([por.A2.n, por.A2.diferencaMedia, por.A2.concordanciaExata], [3, 1.67, 0]);
  assert.deepEqual([por.A3.n, por.A3.diferencaMedia, por.A3.concordanciaExata], [3, 0.33, 0.67]);
  assert.deepEqual([por.B1.n, por.B1.diferencaMedia, por.B1.concordanciaExata], [1, 0, 1], "em branco em um dos dois fica fora do par");
  assert.equal(por.C1.n, 0);
  assert.equal(por.C1.diferencaMedia, null);
  assert.deepEqual(r.maisDivergentes, ["A2", "A1", "A3"]);
  assert.equal(r.diferencaMediaGeral, 0.8, "(2 + 5 + 1 + 0) / 10");
});

test("sorteio reproduzível pela semente, sem repetição e com teto; trimestre civil", () => {
  const ids = Array.from({ length: 30 }, (_, i) => `e${String(i).padStart(2, "0")}`);
  const a = sortearAmostra(ids, 5, "2026-T4"), b = sortearAmostra([...ids].reverse(), 5, "2026-T4");
  assert.deepEqual(a, b, "mesma semente, mesma amostra (ordem de entrada não importa)");
  assert.equal(new Set(a).size, 5);
  assert.notDeepEqual(sortearAmostra(ids, 5, "2027-T1"), a);
  assert.equal(sortearAmostra(ids, 500, "x").length, 30);
  assert.equal(trimestreDe("2026-12-12T00:00:00Z"), "2026-T4");
  assert.equal(trimestreDe("2027-01-01T00:00:00Z"), "2027-T1");
});

test("ninguém recebe a própria avaliação para a revisão às cegas", () => {
  const d = distribuirRevisores([{ evaluationId: "e1", evaluator: "a1" }, { evaluationId: "e2", evaluator: "a2" }, { evaluationId: "e3", evaluator: "a1" }], ["a1", "a2"]);
  assert.deepEqual(d, [{ evaluationId: "e1", reviewer: "a2" }, { evaluationId: "e2", reviewer: "a1" }, { evaluationId: "e3", reviewer: "a2" }]);
  assert.deepEqual(distribuirRevisores([{ evaluationId: "e1", evaluator: "a1" }], ["a1"]), [], "sem revisor possível fica fora");
});
