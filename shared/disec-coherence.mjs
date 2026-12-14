/**
 * Alertas de coerência da avaliação DISEC: regras puras, escritas e versionadas (sem IA).
 *
 * Cada regra devolve `{ code, criterion, level: 'aviso' | 'bloqueio', message }`. Avisos aparecem na N1 e
 * na revisão sem impedir nada; bloqueios impedem concluir (422 COHERENCE_BLOCK no servidor). A regra só
 * aponta: quem decide a nota continua sendo o analista.
 *
 * Contexto opcional: `{ uf, concluindoN1 }` — UF da sede (dos Dados da Central) e se é a conclusão da N1.
 * Formulário 2026.12.1 (4.3): `{ formulario, cnae, anvisaRegistro }` liga os alertas formulário × N1
 * (COH-A1A2, COH-A4-FONTE, COH-B1-CNAE, COH-C1C3; regras em shared/formulario-2026-12-1.mjs).
 */
import { b1FromVertical } from "./disec-method.mjs";
import { divergenciasSemJustificativa, temJustificativaPropria } from "./disec-suggestion.mjs";
import { forcaDaNota } from "./disec-evidence-strength.mjs";
import { alertasFormulario } from "./formulario-2026-12-1.mjs";

export const COERENCIA_VERSAO = "2026.12.1";

const FONTE_REGULATORIA = /anvisa|inpi/i;
const FONTE_CAPITAL = /fomento|edital|finep|funcap|cnpq|centelha|sebrae|bndes|embrapii|rodada|investiment|anjo|aporte|seed|venture/i;
const UF_TERRITORIO = "CE";

const nota = (payload, id) => (payload?.scores || []).find((s) => s?.id === id);
const valor = (s) => (typeof s?.value === "number" ? s.value : null);
const codigo = (method, id) => method.criteria.find((c) => c.id === id)?.code ?? id;
const texto = (s) => [s?.evidence, s?.justification, ...(s?.answers || []).map((a) => a?.text)].filter((t) => typeof t === "string").join(" ");
/** Vínculo territorial descrito: justificativa própria ou resposta das perguntas de apoio. */
const descreveVinculo = (s) => temJustificativaPropria(s) || (s?.answers || []).some((a) => typeof a?.text === "string" && a.text.trim().length > 0);

/** Lista de alertas da avaliação (vazia quando está tudo coerente). */
export function alertasCoerencia(payload, method, ctx = {}) {
  const out = [];
  const add = (code, id, level, message) => out.push({ code, criterion: codigo(method, id), level, message });

  const a4 = nota(payload, "regulatory");
  if (!method.decisionPolicy && valor(a4) >= 4 && !FONTE_REGULATORIA.test(texto(a4)))
    add("COH-A4-EVID", "regulatory", "aviso", "A4 com nota 4 ou 5 sem evidência com fonte ANVISA ou INPI.");

  const a5 = nota(payload, "capital");
  if (!method.decisionPolicy && valor(a5) >= 4 && !FONTE_CAPITAL.test(texto(a5)))
    add("COH-A5-EVID", "capital", "aviso", "A5 com nota 4 ou 5 sem evidência de fomento ou rodada.");

  const b5 = nota(payload, "territory");
  const uf = typeof ctx.uf === "string" ? ctx.uf.trim().toUpperCase() : "";
  if (valor(b5) >= 4 && uf && uf !== UF_TERRITORIO && !descreveVinculo(b5))
    add("COH-B5-UF", "territory", "aviso", `B5 com nota 4 ou 5, sede fora do ${UF_TERRITORIO} (${uf}) e sem vínculo territorial descrito.`);

  const b1 = nota(payload, "vertical");
  const regua = b1FromVertical(payload?.primaryVertical, payload?.verticalFit, method);
  if (regua && valor(b1) !== null && valor(b1) !== regua.score && !temJustificativaPropria(b1))
    add("COH-B1-VERT", "vertical", "bloqueio", `B1 com nota ${valor(b1)}, diferente da régua (${regua.score} · ${regua.label}), sem justificativa.`);

  for (const c of divergenciasSemJustificativa(payload?.scores, method)) {
    const id = method.criteria.find((x) => x.code === c)?.id ?? c;
    add("COH-SUG-DIF", id, "bloqueio", `${c}: nota difere da sugerida em mais de 1 ponto sem justificativa.`);
  }

  // 2.4 · Nota máxima apoiada só no que a startup declarou: aviso (a regra de evidência acima de 3 continua).
  for (const s of payload?.scores || [])
    if (valor(s) === 5 && method.criteria.some((c) => c.id === s.id) && forcaDaNota(s, payload) === "declarada")
      add("COH-FORCA-DECL", s.id, "aviso", `${codigo(method, s.id)} com nota 5 apoiada só em evidência declarada pela startup: confirme com documento ou fonte oficial.`);

  if (ctx.concluindoN1 && (!payload?.primaryVertical || payload.primaryVertical === "VERIFICAR"))
    add("COH-VERIF", "vertical", "bloqueio", "Vertical principal ainda a verificar: escolha a vertical antes de concluir a N1.");

  // 4.3 · Formulário × N1 (só avisos), quando há respostas do bloco DISEC do formulário 2026.12.1.
  if (Array.isArray(ctx.formulario) && ctx.formulario.length)
    out.push(...alertasFormulario(payload, method, { ...ctx, temJustificativaB1: temJustificativaPropria(b1) }));

  return out;
}

export const bloqueiosCoerencia = (alertas) => alertas.filter((a) => a.level === "bloqueio");

/** Mensagem do 422 COHERENCE_BLOCK (ou null se nada bloqueia). */
export function mensagemBloqueio(alertas) {
  const b = bloqueiosCoerencia(alertas);
  return b.length ? `Corrija antes de concluir: ${b.map((a) => `${a.code} (${a.criterion})`).join(", ")}. ${b.map((a) => a.message).join(" ")}` : null;
}
