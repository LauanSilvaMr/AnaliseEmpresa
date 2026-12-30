// 3.1, 3.2 e regras de escrita de 6.1 a 6.3 · pergunta-chave fechada por critério e N1 só com pesquisa de mesa.
import test from "node:test";
import assert from "node:assert/strict";
import { defaultMethod, phaseCriteria, validateMethod } from "../shared/disec-method.mjs";
import { metodoComAncorasCompletas } from "../shared/disec-anchors.mjs";
import { metodoVersao2026122 } from "../shared/disec-metodo-2026-12-2.mjs";
import { FONTE_REUNIAO, NAO_SEI, TERMOS_DE_ENTREVISTA, VERBOS_PESQUISA, opcoesPerguntaChave, palavras } from "../shared/disec-perguntas-2026-12-2.mjs";

const ativa = validateMethod(metodoVersao2026122(metodoComAncorasCompletas(defaultMethod)));

test("3.1 · todo critério tem pergunta-chave com 5 opções iguais às âncoras da versão ativa, mais 'Não sei'", () => {
  for (const c of ativa.criteria) {
    assert.ok(c.keyQuestion?.text, c.code);
    const opcoes = opcoesPerguntaChave(c, ativa);
    assert.equal(opcoes.length, 6, c.code);
    assert.deepEqual(opcoes.slice(0, 5).map((o) => o.label), [1, 2, 3, 4, 5].map((n) => c.anchors[String(n)]), c.code);
    assert.ok(opcoes.slice(0, 5).every((o) => o.label.trim()), `${c.code}: âncora vazia`);
    assert.deepEqual(opcoes[5], { value: null, label: NAO_SEI }, "'Não sei' vira critério em branco, nunca nota 1");
  }
});

test("3.1 · critério de N1 não tem fonte 'reunião' e critério de N2 tem; momento igual à fase", () => {
  for (const c of phaseCriteria(ativa, "desk")) {
    assert.equal(c.keyQuestion.phase, "desk");
    assert.equal(c.keyQuestion.sources.some((f) => /reuni/i.test(f)), false, c.code);
  }
  for (const c of phaseCriteria(ativa, "interview")) {
    assert.equal(c.keyQuestion.phase, "interview");
    assert.ok(c.keyQuestion.sources.includes(FONTE_REUNIAO), c.code);
  }
  assert.throws(() => validateMethod({ ...ativa, criteria: ativa.criteria.map((c) => (c.id === "technology" ? { ...c, keyQuestion: { ...c.keyQuestion, phase: "interview" } } : c)) }), /momento da pergunta-chave/);
});

test("3.2 · N1 sem termos de entrevista; apoio começa com verbo de pesquisa e termina com a fonte", () => {
  for (const c of phaseCriteria(ativa, "desk"))
    for (const q of c.questions) {
      assert.equal(TERMOS_DE_ENTREVISTA.test(q.text), false, `${c.code}: ${q.text}`);
      assert.ok(VERBOS_PESQUISA.some((v) => q.text.startsWith(v + " ")), `${c.code} começa com verbo de pesquisa: ${q.text}`);
      assert.match(q.text, /\([^()]+\)$/, `${c.code} termina com a fonte entre parênteses`);
    }
  // A versão anterior continua com as perguntas antigas (guardadas nas versões antigas).
  assert.ok(defaultMethod.criteria.find((c) => c.id === "capital").questions.some((q) => q.id === "a5-financas"));
});

test("6.1 · pergunta-chave até 15 palavras, apoio até 12 (sem a fonte), no máximo 2 de apoio, motivo em uma linha", () => {
  for (const c of ativa.criteria) {
    assert.ok(palavras(c.keyQuestion.text) <= 15, `${c.code}: ${c.keyQuestion.text}`);
    assert.ok(c.questions.length <= 2, c.code);
    for (const q of c.questions) assert.ok(palavras(q.text) <= 12, `${c.code}: ${q.text} (${palavras(q.text)})`);
    assert.ok(c.keyQuestion.why && !c.keyQuestion.why.includes("\n"), `${c.code}: por que perguntamos`);
  }
});
