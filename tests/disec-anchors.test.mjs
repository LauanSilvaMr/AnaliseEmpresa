import test from "node:test";
import assert from "node:assert/strict";
import { calculateAssessment, calculatePreliminary, defaultMethod, validateMethod } from "../shared/disec-method.mjs";
import { ANCORAS_COMPLETAS, metodoComAncorasCompletas, temAncorasCompletas } from "../shared/disec-anchors.mjs";
import { ativarAncorasCompletas, MOTIVO } from "../scripts/ativar-ancoras-completas.mjs";

const novo = metodoComAncorasCompletas(defaultMethod);
const ids = defaultMethod.criteria.map((c) => c.id);
const byCode = Object.fromEntries(defaultMethod.criteria.map((c) => [c.code, c.id]));
const score = (id, value) => ({ id, value, filledBy: "analyst", justification: "", evidence: value == null ? "" : "https://exemplo.test/evidencia" });
const payload = (values, extra = {}) => ({ scores: ids.map((id) => score(id, values[id] ?? null)), primaryVertical: "V2", secondaryVerticals: [], verticalFit: "direct", verticalReason: "Kits de diagnóstico para a rede pública.", interviewDate: "2026-12-08", participants: "Equipe DISEC", ...extra });
const codes = (o) => Object.fromEntries(Object.entries(o).map(([c, v]) => [byCode[c], v]));

test("nova versão: os 13 critérios têm 5 âncoras não vazias e o método é válido", () => {
  assert.equal(novo.criteria.length, 13);
  assert.equal(temAncorasCompletas(defaultMethod), false, "a versão inicial só descreve 1, 3 e 5");
  assert.equal(temAncorasCompletas(novo), true);
  for (const c of novo.criteria) {
    assert.deepEqual(Object.keys(c.anchors), ["1", "2", "3", "4", "5"], c.code);
    for (const t of Object.values(c.anchors)) assert.ok(t.trim().length > 0 && t.length <= 300, c.code);
  }
  assert.deepEqual(Object.keys(ANCORAS_COMPLETAS).sort(), [...ids].sort());
  assert.doesNotThrow(() => validateMethod(structuredClone(novo)));
  assert.equal(novo.criteria.find((c) => c.code === "A4").anchors["2"], "Exigências mapeadas, sem protocolo");
});

test("só o texto das âncoras muda: pesos, escala, cortes, régua e perguntas iguais", () => {
  const semAncoras = (m) => ({ ...m, name: "", criteria: m.criteria.map(({ anchors, ...c }) => c) });
  assert.deepEqual(semAncoras(novo), semAncoras(defaultMethod));
  assert.equal(defaultMethod.criteria[0].anchors["2"], undefined, "a base não é alterada");
});

test("paridade: as notas do PDF não mudam com a nova versão", () => {
  for (const [v, esperado] of [[{ B1: 5, B3: 4, B5: 3 }, 82], [{ B1: 5, B3: 3, B5: 5 }, 84], [{ B1: 4, B3: 5, B5: 4 }, 83], [{ B1: 4, B3: 3, B5: 4 }, 67], [{ B1: 3, B3: 4, B5: 4 }, 63]]) {
    const p = payload(codes(v), { interviewDate: "", participants: "" });
    assert.equal(Math.round(calculatePreliminary(p, novo).notes.alignment), esperado);
    assert.deepEqual(calculatePreliminary(p, novo), calculatePreliminary(p, defaultMethod));
  }
  const completo = payload({ ...Object.fromEntries(ids.map((id) => [id, 3])), ...codes({ A1: 4, A2: 2, B1: 5 }) });
  assert.deepEqual(calculateAssessment(completo, novo), calculateAssessment(completo, defaultMethod));
});

test("ativação pela rota oficial, a partir da versão ativa, sem repetir", async () => {
  let versoes = [{ version: 3, config: defaultMethod }];
  const posts = [];
  const api = async (path, body) => {
    if (!body) return { status: 200, json: { items: versoes } };
    posts.push(body);
    assert.equal(body.baseVersion, 3);
    assert.equal(body.reason, MOTIVO);
    assert.equal(temAncorasCompletas(body.config), true);
    versoes = [...versoes, { version: 4, config: body.config }];
    return { status: 201, json: { version: 4 } };
  };
  assert.deepEqual(await ativarAncorasCompletas(api), { ativada: true, versao: 4 });
  assert.deepEqual(await ativarAncorasCompletas(api), { ativada: false, versao: 4 });
  assert.equal(posts.length, 1);
  await assert.rejects(ativarAncorasCompletas(async () => ({ status: 200, json: { items: [{ version: 1, config: { name: "antiga" } }] } })), /Meta 4/);
});
