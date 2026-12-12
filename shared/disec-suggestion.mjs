/**
 * Sugestões automáticas de nota DISEC (LGPD, art. 20: revisão humana).
 *
 * Uma sugestão vem de uma regra escrita e versionada (ex.: o formulário do Diagnóstico Empresarial) e
 * nunca decide sozinha: a nota fica com `filledBy: 'startup'` e `suggested` até o analista confirmar ou
 * trocar. Confirmar ou trocar passa `filledBy` para `analyst` e mantém `suggested` como histórico.
 *
 * Regras (validadas no servidor ao concluir a N1 e a avaliação):
 *  - UNCONFIRMED_SUGGESTION: critério com `filledBy === 'startup'` e `suggested` presente;
 *  - SUGGESTION_DIVERGENCE: nota final difere da sugerida em mais de 1 ponto sem justificativa própria
 *    (o texto automático da sugestão não conta como justificativa).
 * Avaliações antigas, sem `suggested`, continuam válidas.
 */
export const SUGESTAO_FORMULARIO = Object.freeze({
  rule: "formulario-diagnostico",
  version: "2026.12.1",
  source: "Formulário do Diagnóstico Empresarial (autodeclarado)",
});
/** Prefixo do texto automático gravado junto com a sugestão do formulário. */
export const PREFIXO_JUSTIFICATIVA_AUTOMATICA = "Sugerida pelo formulário";
/** Prefixo do texto automático das sugestões do cadastro CNPJ (ex.: B5 pelo município IBGE). */
export const PREFIXO_JUSTIFICATIVA_CADASTRO = "Sugerida pelo cadastro";
const PREFIXOS_AUTOMATICOS = [PREFIXO_JUSTIFICATIVA_AUTOMATICA, PREFIXO_JUSTIFICATIVA_CADASTRO];
export const DIFERENCA_MAXIMA_SEM_JUSTIFICATIVA = 1;

const texto = (v, max) => typeof v === "string" && v.trim().length > 0 && v.length <= max;
const dataIso = (v) => typeof v === "string" && v.length <= 40 && Number.isFinite(Date.parse(v));

/** Monta o registro `suggested` (origem: regra, versão, fonte e data da fonte). */
export function registroSugestao(value, { rule, version, source }, at = new Date().toISOString()) {
  return { value, rule, version, source, at };
}

/** `suggested` bem formado: nota da escala, regra, versão, fonte e data. */
export function sugestaoValida(sug, method) {
  return (
    sug !== null &&
    typeof sug === "object" &&
    !Array.isArray(sug) &&
    Object.keys(sug).every((k) => ["value", "rule", "version", "source", "at"].includes(k)) &&
    method.scale.some((x) => x.value === sug.value) &&
    texto(sug.rule, 80) &&
    texto(sug.version, 40) &&
    texto(sug.source, 200) &&
    dataIso(sug.at)
  );
}

const codigo = (method, id) => method.criteria.find((c) => c.id === id)?.code ?? id;

/** Critérios com sugestão ainda não confirmada pelo analista. */
export function sugestoesNaoConfirmadas(scores, method) {
  return (scores || [])
    .filter((s) => s?.suggested && s.filledBy === "startup")
    .map((s) => codigo(method, s.id));
}

/** Justificativa escrita pelo analista (o texto automático da sugestão não conta). */
export const temJustificativaPropria = (s) =>
  typeof s?.justification === "string" &&
  s.justification.trim().length > 0 &&
  !PREFIXOS_AUTOMATICOS.some((p) => s.justification.trim().startsWith(p));

/** Notas que se afastaram da sugestão em mais de 1 ponto sem justificativa própria. */
export function divergenciasSemJustificativa(scores, method) {
  return (scores || [])
    .filter(
      (s) =>
        s?.suggested &&
        s.value !== null &&
        s.value !== undefined &&
        Math.abs(s.value - s.suggested.value) > DIFERENCA_MAXIMA_SEM_JUSTIFICATIVA &&
        !temJustificativaPropria(s),
    )
    .map((s) => codigo(method, s.id));
}

/**
 * Problemas que impedem concluir: `{ code, criteria, message }` ou null.
 * Ordem: primeiro o que falta confirmar, depois as divergências sem justificativa.
 */
export function bloqueioSugestoes(scores, method) {
  const pendentes = sugestoesNaoConfirmadas(scores, method);
  if (pendentes.length)
    return {
      code: "UNCONFIRMED_SUGGESTION",
      criteria: pendentes,
      message: `Confirme ou ajuste as notas sugeridas pelo formulário antes de concluir: ${pendentes.join(", ")}.`,
    };
  const divergentes = divergenciasSemJustificativa(scores, method);
  if (divergentes.length)
    return {
      code: "SUGGESTION_DIVERGENCE",
      criteria: divergentes,
      message: `Justifique as notas que mudaram mais de ${DIFERENCA_MAXIMA_SEM_JUSTIFICATIVA} ponto em relação à sugestão: ${divergentes.join(", ")}.`,
    };
  return null;
}
