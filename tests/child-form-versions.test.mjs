/**
 * Formulário pontuado 2026.11.1 e 2026.11.2: as duas versões passam pelo validador do servidor com a
 * mesma pontuação; a 2026.11.2 aceita a vertical declarada (índice 16), que não pontua; versão
 * desconhecida continua rejeitada. Também cobre o catálogo, a regra das perguntas ativas e o plano de ação.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { childPayload, childScoredFormVersions, matchesScoredQuestions } from "../server/child-payload.mjs";
import { FORM_VERSOES_PONTUADAS, planoDeAcao, versaoComPlano } from "../shared/diagnostico-plano.mjs";

const now = Date.parse("2026-12-11T12:00:00Z");
const at = (min) => new Date(now - (60 - min) * 60_000).toISOString();
const id = "a1000000-0000-4000-8000-000000000042";
const multiple = new Set([1, 4, 7, 12, 14]);
const stageOf = (i) => (i < 5 ? 2 : i < 11 ? 3 : 4);
const answer = (i) => ({ indice: i, valores: multiple.has(i) ? ["0", "2"] : [i % 2 ? "0" : "1"] });

function diagnostic(versao, extraStage4 = []) {
  const etapas = { 1: { concluida_em: at(1), dados: { aceite_termo: true, declaracao_veracidade: true, organizacao: "Org Sintética", responsavel: "Pessoa Sintética", tipo: "Startup", setor: "Saúde" } } };
  for (const n of [2, 3, 4]) {
    const dados = Array.from({ length: 16 }, (_, i) => i).filter((i) => stageOf(i) === n).map(answer);
    etapas[n] = { concluida_em: at(n), dados: n === 4 ? [...dados, ...extraStage4] : dados };
  }
  etapas[5] = { concluida_em: at(5) };
  return { id_pessoa: id, form_versao: versao, etapa_concluida: 5, versao: 1, consentimento: { versao: "2026.11.1", em: at(0) }, etapas, atualizado_em: at(6) };
}

test("as duas versões pontuadas são aceitas com a mesma pontuação", () => {
  assert.deepEqual([...childScoredFormVersions], ["2026.11.1", "2026.11.2", "2026.12.1"]);
  assert.equal(childScoredFormVersions, FORM_VERSOES_PONTUADAS, "fonte única em shared/diagnostico-plano.mjs");
  const v1 = childPayload("diagnostico", id, diagnostic("2026.11.1"), now);
  const v2 = childPayload("diagnostico", id, diagnostic("2026.11.2", [{ indice: 16, valores: ["V3"] }]), now);
  assert.equal(v1.form_versao, "2026.11.1");
  assert.equal(v2.form_versao, "2026.11.2");
  assert.deepEqual(v2.resultado, v1.resultado, "a vertical declarada não pontua");
  assert.deepEqual(v2.etapas[4].dados.at(-1), { indice: 16, valores: ["V3"] });
  assert.equal(childPayload("diagnostico", id, diagnostic("2026.11.2"), now).resultado.percentual, v1.resultado.percentual, "vertical é opcional");
});

test("vertical declarada: só na 2026.11.2, uma opção válida, sem repetir", () => {
  assert.throws(() => childPayload("diagnostico", id, diagnostic("2026.11.1", [{ indice: 16, valores: ["V3"] }]), now), /INVALID_CHILD_PAYLOAD|Pergunta/);
  for (const valores of [["V9"], ["V1", "V2"], [], ["1"]]) {
    assert.throws(() => childPayload("diagnostico", id, diagnostic("2026.11.2", [{ indice: 16, valores }]), now), /Resposta/);
  }
  assert.throws(() => childPayload("diagnostico", id, diagnostic("2026.11.2", [{ indice: 16, valores: ["V1"] }, { indice: 16, valores: ["V2"] }]), now));
});

test("versão desconhecida continua rejeitada", () => {
  for (const versao of ["2026.11.3", "2026.10.9", ""]) {
    assert.throws(() => childPayload("diagnostico", id, diagnostic(versao), now), /Diagnóstico incompleto ou versão inválida/);
  }
});

test("catálogo 2026.11.2 real é aceito e a pergunta de vertical precisa das oito opções", () => {
  const catalogo = JSON.parse(readFileSync(new URL("../integrations/adtis-child/catalogo-2026.11.2.json", import.meta.url), "utf8"));
  const normal = childPayload("formulario", "2026.11.2", catalogo, now);
  assert.equal(normal.perguntas.length, 17);
  assert.deepEqual(normal.perguntas[16].opcoes.map(([c]) => c), ["V1", "V2", "V3", "V4", "V5", "V6", "ADJ", "OUT"]);
  const antigo = JSON.parse(readFileSync(new URL("../integrations/adtis-child/catalogo-2026.11.1.json", import.meta.url), "utf8"));
  assert.equal(childPayload("formulario", "2026.11.1", antigo, now).perguntas.length, 16);
  assert.throws(() => childPayload("formulario", "2026.11.1", { ...catalogo, form_versao: "2026.11.1" }, now), /Pergunta inválida/);
  const semVertical = { ...catalogo, perguntas: catalogo.perguntas.slice(0, 16) };
  assert.throws(() => childPayload("formulario", "2026.11.2", semVertical, now), /incompatível/);
  const opcaoErrada = structuredClone(catalogo); opcaoErrada.perguntas[16].opcoes.pop();
  assert.throws(() => childPayload("formulario", "2026.11.2", opcaoErrada, now), /vertical/);
});

test("perguntas ativas valem pelo catálogo pontuado, não pela contagem de 16", () => {
  const padrao = Array.from({ length: 16 }, (_, i) => ({ stage: stageOf(i), dimension_index: [0, 0, 0, 1, 1, 1, 2, 2, 2, 1, 3, 3, 3, 4, 4, 4][i], kind: multiple.has(i) ? "ck" : "sn" }));
  assert.equal(matchesScoredQuestions(padrao), true);
  const trocada = padrao.map((q, i) => (i === 3 ? { ...q, kind: "ck" } : q));
  assert.equal(matchesScoredQuestions(trocada), false, "16 perguntas com tipo diferente não são o formulário padrão");
  assert.equal(matchesScoredQuestions(padrao.slice(0, 15)), false);
  assert.equal(matchesScoredQuestions([...padrao, padrao[0]]), false);
});

test("plano de ação vale para as duas versões e ignora a vertical declarada", () => {
  assert.equal(versaoComPlano("2026.11.1"), true);
  assert.equal(versaoComPlano("2026.11.2"), true);
  assert.equal(versaoComPlano("2026.11.c0123456789ab"), false);
  const respostas = Array.from({ length: 16 }, (_, i) => answer(i));
  assert.deepEqual(planoDeAcao([...respostas, { indice: 16, valores: ["V3"] }]), planoDeAcao(respostas));
});

// BLOCO 4 · 2026.12.1: as 16 perguntas de Gestão pontuam igual; o bloco DISEC vai em etapas[1].disec.
import { PERGUNTAS_DISEC } from "../shared/formulario-2026-12-1.mjs";
const disecOk = PERGUNTAS_DISEC.filter((q) => q.tipo === "ancora").map((q) => ({ id: q.id, valores: ["4"] }));
const com = (versao, disec) => { const d = diagnostic(versao); if (disec !== undefined) d.etapas[1].disec = disec; return d; };

test("três versões do formulário: as antigas continuam pontuando igual e a 2026.12.1 grava o bloco DISEC", () => {
  const v1 = childPayload("diagnostico", id, diagnostic("2026.11.1"), now);
  const v2 = childPayload("diagnostico", id, diagnostic("2026.11.2"), now);
  const v3 = childPayload("diagnostico", id, com("2026.12.1", disecOk), now);
  assert.deepEqual(v2.resultado, v1.resultado);
  assert.deepEqual(v3.resultado, v1.resultado, "o bloco DISEC não entra na pontuação do formulário");
  assert.equal(v3.etapas[1].disec.length, disecOk.length);
  assert.ok(versaoComPlano("2026.12.1"));
  assert.throws(() => childPayload("diagnostico", id, com("2026.12.1"), now), /bloco DISEC/, "2026.12.1 exige o bloco");
  assert.throws(() => childPayload("diagnostico", id, com("2026.12.1", [{ id: "A1", valores: ["9"] }]), now));
  assert.throws(() => childPayload("diagnostico", id, com("2026.11.2", disecOk), now), /não tem o bloco DISEC/);
});

test("catálogo 2026.12.1 real é aceito; bloco DISEC alterado é recusado", () => {
  const catalogo = JSON.parse(readFileSync(new URL("../integrations/adtis-child/catalogo-2026.12.1.json", import.meta.url), "utf8"));
  const normal = childPayload("formulario", "2026.12.1", catalogo, now);
  assert.equal(normal.perguntas.length, 16);
  assert.equal(normal.disec.length, PERGUNTAS_DISEC.length);
  assert.deepEqual(catalogo.disec.map((q) => q.id), PERGUNTAS_DISEC.map((q) => q.id), "JSON gerado do módulo compartilhado");
  const mexido = structuredClone(catalogo);
  mexido.disec[2].opcoes[0][0] = "9";
  assert.throws(() => childPayload("formulario", "2026.12.1", mexido, now), /Bloco DISEC/);
});
