// BLOCO 4 · Formulário 2026.12.1: validação, mapeamento resposta → sugestão e alertas formulário × N1.
import test from "node:test";
import assert from "node:assert/strict";
import { defaultMethod } from "../shared/disec-method.mjs";
import { sugestaoValida } from "../shared/disec-suggestion.mjs";
import {
  PERGUNTAS_DISEC, TETO_AUTODECLARADO, alertasFormulario, sugestoesFormulario, validarRespostasDisec, verticalIncompativelComCnae,
} from "../shared/formulario-2026-12-1.mjs";

const ANCORAS = PERGUNTAS_DISEC.filter((q) => q.tipo === "ancora").map((q) => q.id);
const todas = (v) => ANCORAS.map((id) => ({ id, valores: [v] }));
const r = (o) => Object.entries(o).map(([id, v]) => ({ id, valores: Array.isArray(v) ? v : [v] }));

test("catálogo: fechado, LGPD (sem dado pessoal), faixas e até 6 opções nas de marcar", () => {
  assert.deepEqual(ANCORAS, ["A1", "B3", "B4", "A2", "A4", "A5", "A3", "B5", "C1", "C2", "C3"]);
  for (const q of PERGUNTAS_DISEC) {
    assert.ok(q.texto.split(/\s+/).length <= 15, q.id);
    if (q.tipo === "ancora") assert.equal(q.opcoes.length, 6, `${q.id}: 5 âncoras + Não sei`);
    if (q.tipo === "marcar") assert.ok(q.opcoes.length <= 6, q.id);
    assert.ok(!/nome|cpf|e-mail|telefone|paciente.*nome/i.test(q.texto), q.id);
  }
  assert.ok(PERGUNTAS_DISEC.filter((q) => q.tipo === "faixa").every((q) => q.opcoes.every(([, t]) => !/^\d+$/.test(t))));
});

test("validação: âncoras obrigatórias (Não sei vale), ANVISA 'não' pula a situação, valores fora da lista recusados", () => {
  assert.ok(validarRespostasDisec(todas("ns")).ok);
  assert.ok(!validarRespostasDisec(todas("ns").slice(1)).ok, "falta A1");
  const semAnvisa = [...todas("3").filter((x) => x.id !== "A4"), ...r({ A4_anvisa: "nao" })];
  assert.ok(validarRespostasDisec(semAnvisa).ok);
  assert.match(validarRespostasDisec([...todas("3"), ...r({ A4_anvisa: "nao" })]).erro, /pulada/);
  assert.ok(!validarRespostasDisec([...todas("3"), ...r({ A1: "6" })]).ok);
  assert.ok(!validarRespostasDisec([...todas("9")]).ok);
  assert.ok(!validarRespostasDisec([...todas("3"), ...r({ A3_equipe: ["tecnica", "tecnica"] })]).ok);
  assert.ok(validarRespostasDisec([...todas("3"), ...r({ A3_equipe: ["tecnica", "saude"], C2_inicio: "ate_3m" })]).ok);
  assert.ok(!validarRespostasDisec([{ id: "A1", valores: ["3"], nome: "x" }]).ok, "campos extras recusados");
});

test("mapeamento resposta → sugestão para cada critério, com teto de 3 sem evidência oficial", () => {
  const at = "2026-12-13T12:00:00.000Z";
  const { notas } = sugestoesFormulario(todas("5"), defaultMethod, { at });
  const porCodigo = Object.fromEntries(notas.map((n) => [defaultMethod.criteria.find((c) => c.id === n.id).code, n]));
  assert.deepEqual(Object.keys(porCodigo).sort(), ["A1", "A2", "A3", "A4", "A5", "B3", "B4", "B5", "C1", "C2", "C3"]);
  for (const n of notas) {
    assert.equal(n.value, TETO_AUTODECLARADO);
    assert.equal(n.filledBy, "startup");
    assert.ok(sugestaoValida(n.suggested, defaultMethod), n.id);
    assert.match(n.suggested.rule, /^formulario-disec-2026\.12\.1:/);
    assert.match(n.justification, /Limitada a 3/);
  }
  // Cada opção corresponde, na ordem, às notas 1 a 5.
  for (const v of ["1", "2", "3"]) assert.ok(sugestoesFormulario(todas(v), defaultMethod).notas.every((n) => n.value === Number(v)));
  // Com evidência conferida em fonte oficial na N1, o teto sai só naquele critério.
  const com = sugestoesFormulario(todas("5"), defaultMethod, { oficiais: ["regulatory"] }).notas;
  assert.equal(com.find((n) => n.id === "regulatory").value, 5);
  assert.equal(com.find((n) => n.id === "capital").value, 3);
  // "Não sei" deixa em branco; fases limita (N1 = mesa).
  assert.deepEqual(sugestoesFormulario(todas("ns"), defaultMethod).notas, []);
  const mesa = sugestoesFormulario(todas("4"), defaultMethod, { fases: ["desk"] }).notas.map((n) => n.id);
  assert.ok(!mesa.includes("persona") && mesa.includes("technology"));
  // Vertical e encaixe viram o enquadramento sugerido.
  assert.deepEqual(sugestoesFormulario(r({ B1_vertical: "V2", B1_encaixe: "direct" }), defaultMethod).enquadramento, { primaryVertical: "V2", verticalFit: "direct" });
  assert.deepEqual(sugestoesFormulario(r({ B1_vertical: "ADJ" }), defaultMethod).enquadramento, { primaryVertical: "ADJ", verticalFit: "adjacent" });
});

const payload = (valores = {}, extra = {}) => ({ scores: defaultMethod.criteria.map((c) => ({ id: c.id, value: valores[c.id] ?? null })), primaryVertical: "V2", ...extra });
const codigos = (alertas) => alertas.map((a) => a.code);

test("COH-A1A2: operação contínua sem cliente informado nem encontrado", () => {
  const f = r({ A1: "5", A2: "1" });
  assert.deepEqual(codigos(alertasFormulario(payload(), defaultMethod, { formulario: f })), ["COH-A1A2"]);
  assert.deepEqual(alertasFormulario(payload({ traction: 3 }), defaultMethod, { formulario: f }), [], "N1 encontrou clientes");
  assert.deepEqual(alertasFormulario(payload(), defaultMethod, { formulario: r({ A1: "5", A2: "4" }) }), []);
});

test("COH-A4-FONTE: formulário diz registrado e a ANVISA não tem registro para o CNPJ", () => {
  const f = r({ A4_anvisa: "sim", A4: "5" });
  assert.deepEqual(codigos(alertasFormulario(payload(), defaultMethod, { formulario: f, anvisaRegistro: false })), ["COH-A4-FONTE"]);
  assert.deepEqual(alertasFormulario(payload(), defaultMethod, { formulario: f, anvisaRegistro: true }), []);
  assert.deepEqual(alertasFormulario(payload(), defaultMethod, { formulario: f }), [], "sem consulta, sem alerta");
});

test("COH-B1-CNAE: vertical incompatível com o CNAE, sem justificativa", () => {
  const f = r({ B1_vertical: "V2" });
  assert.deepEqual(codigos(alertasFormulario(payload(), defaultMethod, { formulario: f, cnae: "5611201" })), ["COH-B1-CNAE"]);
  assert.deepEqual(alertasFormulario(payload(), defaultMethod, { formulario: f, cnae: "5611201", temJustificativaB1: true }), []);
  assert.deepEqual(alertasFormulario(payload(), defaultMethod, { formulario: f, cnae: "2063100" }), []);
  assert.equal(verticalIncompativelComCnae("V4", "4644301"), null, "comércio é neutro");
});

test("COH-C1C3: quer começar em até 3 meses e não informou quem decide", () => {
  assert.deepEqual(codigos(alertasFormulario(payload(), defaultMethod, { formulario: r({ C2_inicio: "ate_1m", C3: "1" }) })), ["COH-C1C3"]);
  assert.deepEqual(alertasFormulario(payload(), defaultMethod, { formulario: r({ C2_inicio: "ate_1m", C3: "1", C3_cargo: "fundador" }) }), []);
  assert.deepEqual(alertasFormulario(payload(), defaultMethod, { formulario: r({ C2_inicio: "mais_6m" }) }), []);
});

// 4.3 · Os alertas do formulário entram em alertasCoerencia e na conclusão da N1 (pontos a confirmar).
import { alertasCoerencia } from "../shared/disec-coherence.mjs";
import { applyFlowAction } from "../server/analysis-flow-api.mjs";
import { perguntasAprofundamento } from "../shared/disec-aprofundamento.mjs";

test("alertasCoerencia inclui os alertas formulário × N1 só quando há respostas do bloco DISEC", () => {
  const p = payload({}, { primaryVertical: "V2", verticalFit: "direct" });
  const f = r({ A1: "5", A2: "1", C2_inicio: "ate_1m", C3: "1" });
  const com = codigos(alertasCoerencia(p, defaultMethod, { formulario: f, cnae: "5611201" }));
  for (const c of ["COH-A1A2", "COH-B1-CNAE", "COH-C1C3"]) assert.ok(com.includes(c), c);
  assert.ok(alertasCoerencia(p, defaultMethod, { formulario: f }).every((a) => a.level === "aviso"));
  assert.ok(!codigos(alertasCoerencia(p, defaultMethod, {})).some((c) => /COH-(A1A2|B1-CNAE|C1C3|A4-FONTE)/.test(c)));
  // Justificativa própria no B1 cala o COH-B1-CNAE; a justificativa automática do formulário não.
  const justificado = { ...p, scores: p.scores.map((s) => (s.id === "vertical" ? { ...s, justification: "Kits vendidos por restaurante-escola parceiro." } : s)) };
  assert.ok(!codigos(alertasCoerencia(justificado, defaultMethod, { formulario: f, cnae: "5611201" })).includes("COH-B1-CNAE"));
});

test("conclusão da N1: alertas do formulário entram na lista de pontos a confirmar", () => {
  const pessoas = [{ id: "a1", role: "ANALISTA" }];
  const mesa = {
    id: "ev", completed_at: null, method: defaultMethod,
    payload: { scores: defaultMethod.criteria.map((c) => ({ id: c.id, value: ({ B1: 5, B3: 4, B5: 3 })[c.code] ?? null, filledBy: ["B1", "B3", "B5"].includes(c.code) ? "analyst" : null, justification: "", evidence: ["B1", "B3"].includes(c.code) ? "Site" : "" })),
      primaryVertical: "V2", secondaryVerticals: [], verticalFit: "direct", verticalReason: "Kits", interviewDate: "", participants: "", phase: "desk" },
  };
  const ctx = { people: pessoas, analysis: { state: "EM_AUDITORIA" }, evaluation: mesa, actorId: "a1", now: Date.parse("2026-12-07T12:00:00Z"),
    formulario: { formulario: r({ A4_anvisa: "sim", A4: "5" }), cnae: "2063100", anvisaRegistro: false } };
  const f = applyFlowAction({ stage: 2, analysts: ["a1"], data: {}, stageLog: {} }, ctx, { action: "n1", revision: 1, perguntas: Object.fromEntries(defaultMethod.criteria.flatMap((c) => { const q = perguntasAprofundamento(c.id, "desk"); return q.length ? [[c.id, q.map(() => "Conclusão sintética com fonte ou limitação.")]] : []; })) });
  assert.ok(f.data.n1.pontos.some((p) => p.id === "coerencia:COH-A4-FONTE:A4"));
});

// BLOCO 6 · aceite: linguagem da startup, sem jargão do método.
import { readFileSync } from "node:fs";
test("6.4/6.5 · nenhum texto do formulário usa âncora, persona, vertical nem códigos de critério", () => {
  const catalogo = JSON.parse(readFileSync(new URL("../integrations/adtis-child/catalogo-2026.12.1.json", import.meta.url), "utf8"));
  const textos = [
    ...PERGUNTAS_DISEC.flatMap((q) => [q.texto, q.bloco, ...q.opcoes.map(([, t]) => t)]),
    ...catalogo.perguntas.flatMap((q) => [q.texto, q.dimensao, q.nota, q.bloco].filter(Boolean)),
    ...catalogo.disec.flatMap((q) => [q.texto, q.bloco, ...q.opcoes.map(([, t]) => t)]),
  ];
  const proibido = /âncora|ancora|persona|vertical|\b[AB][1-5]\b|\bC[1-3]\b/i;
  for (const t of textos) assert.ok(!proibido.test(t), t);
  // 6.5 · Gestão no fim, marcada como plano de ação, textos até 15 palavras e até 6 opções nas de marcar.
  for (const q of catalogo.perguntas) {
    assert.match(q.nota, /plano de ação/);
    assert.ok(q.texto.split(/\s+/).length <= 15, q.texto);
  }
  // Toda pergunta-chave do formulário: 5 opções mais "Não sei", e "Não sei" deixa o critério em branco.
  for (const q of PERGUNTAS_DISEC.filter((x) => x.tipo === "ancora")) {
    assert.deepEqual(q.opcoes.map(([c]) => c), ["1", "2", "3", "4", "5", "ns"]);
    assert.equal(q.opcoes[5][1], "Não sei");
    assert.deepEqual(sugestoesFormulario([{ id: q.id, valores: ["ns"] }], defaultMethod).notas, [], q.id);
  }
});
