import test from "node:test";
import assert from "node:assert/strict";
import { ativarMeta4, MOTIVO } from "../scripts/ativar-metodologia-meta4.mjs";
import { defaultMethod } from "../shared/disec-method.mjs";

test("ativação Meta 4 usa a rota oficial com baseVersion e não repete se já estiver ativa", async () => {
  const chamadas = [];
  let versoes = [{ version: 1, config: { name: "DISEC antiga", scale: [{ value: 0 }] } }];
  const api = async (path, body) => {
    chamadas.push([path, body]);
    if (!body) return { status: 200, json: { items: versoes } };
    assert.equal(body.baseVersion, 1);
    assert.equal(body.reason, MOTIVO);
    assert.ok(body.reason.length >= 10);
    assert.equal(body.config.model, "meta4");
    assert.equal(body.config.criteria.reduce((n, c) => n + c.questions.length, 0), 44, "perguntas N1 + N2 vão junto");
    versoes = [...versoes, { version: 2, config: body.config }];
    return { status: 201, json: { version: 2, config: body.config } };
  };
  assert.deepEqual(await ativarMeta4(api), { ativada: true, versao: 2 });
  assert.deepEqual(await ativarMeta4(api), { ativada: false, versao: 2 });
  assert.equal(chamadas.filter(([, b]) => b).length, 1, "um único POST");
  await assert.rejects(ativarMeta4(async () => ({ status: 403, json: { detail: "sem permissão" } })), /HTTP 403/);
  await assert.rejects(ativarMeta4(api, { ...defaultMethod, model: "x" }), /Meta 4|metodologia/i);
});
