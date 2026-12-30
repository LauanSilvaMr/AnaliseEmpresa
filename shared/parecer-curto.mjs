/**
 * GUIA DE LEITURA — shared/parecer-curto.mjs
 * Função: primeira entrega da proposta revisada de metodologia (docs/PROPOSTA-METODOLOGIA-AMPLIADA-REVISADA-
 *   2026-12-13.md). Campos opcionais, sem mudança de régua (pesos, escala 1–5 e corte 60 iguais):
 *   - finalidade declarada da avaliação: desenvolvimento, piloto ou parceria;
 *   - incerteza por critério ("o que falta saber e como verificar"), esperada quando a nota está apoiada só
 *     em declaração, quando o critério está em branco ou quando o pilar está na zona de revisão;
 *   - "não se aplica" com justificativa: só em critério não obrigatório, fica fora da conta como o "em branco"
 *     e nunca sobe a nota;
 *   - parecer curto de uma página, montado em grande parte a partir do que já está registrado, com plano de
 *     até 5 ações verificáveis (responsável é função, nunca nome de pessoa).
 * Regras puras e versionadas (sem IA). A nota continua sendo do analista (LGPD art. 20).
 */
import { forcaDaNota } from "./disec-evidence-strength.mjs";
import { decisionRequirements } from './disec-decision-policy.mjs';

export const PARECER_VERSAO = "2026.12.3-proposta";
export const FINALIDADES = Object.freeze({ desenvolvimento: "Desenvolvimento da empresa", piloto: "Seleção para piloto", parceria: "Avanço de parceria" });
export const MAX_INCERTEZA = 300;
export const MIN_JUSTIFICATIVA = 20;
export const MAX_ACOES = 5;
export const MAX_INCERTEZAS_PARECER = 3;

const texto = (t, min, max) => typeof t === "string" && t.trim().length >= min && t.length <= max;
/** Respostas que registram lacuna, não evidência: não valem como incerteza descrita. */
const LACUNA_GENERICA = /^\s*(n[ãa]o foi poss[ií]vel (confirmar|verificar)|n[ãa]o sei|sem informa[çc][ãa]o)\.?\s*$/i;

export const finalidadeValida = (f) => f === undefined || f === null || f === "" || Object.hasOwn(FINALIDADES, f);

/** Valida os campos novos de um critério: incerteza (até 300) e "não se aplica" com justificativa. */
export function camposCriterioValidos(s, method) {
  if (s?.incerteza !== undefined && !(typeof s.incerteza === "string" && s.incerteza.length <= MAX_INCERTEZA)) return "Incerteza deve ter até 300 caracteres.";
  if (s?.naoAplica !== undefined) {
    const c = method?.criteria?.find((x) => x.id === s.id);
    if (!s.naoAplica || typeof s.naoAplica !== "object" || Object.keys(s.naoAplica).some((k) => k !== "justificativa") || !texto(s.naoAplica.justificativa, MIN_JUSTIFICATIVA, 1000))
      return `"Não se aplica" exige justificativa de pelo menos ${MIN_JUSTIFICATIVA} caracteres.`;
    if (c?.required) return `${c.code} é obrigatório: não pode ser marcado como "não se aplica".`;
    if (s.value !== null && s.value !== undefined) return `"Não se aplica" deixa o critério sem nota.`;
  }
  return null;
}

/** Plano: até 5 ações, cada uma com ação, entrega, evidência de conclusão, responsável (função) e prazo. */
export function planoValido(plano) {
  if (plano === undefined) return true;
  return Array.isArray(plano) && plano.length <= MAX_ACOES && plano.every((a) =>
    a && typeof a === "object" && Object.keys(a).every((k) => ["acao", "entrega", "evidencia", "responsavel", "prazo"].includes(k)) &&
    texto(a.acao, 5, 300) && texto(a.entrega, 3, 300) && texto(a.evidencia, 3, 300) && texto(a.responsavel, 2, 80) &&
    typeof a.prazo === "string" && /^\d{4}-\d{2}-\d{2}$/.test(a.prazo));
}

/**
 * Critérios em que a incerteza é esperada e ainda não foi descrita: nota só declarada, critério em branco
 * (sem "não se aplica") ou pilar na zona de revisão.
 * @returns {Array<{ id: string, code: string, motivo: string }>}
 */
export function incertezasFaltando(payload, method, { notas = {}, fase } = {}) {
  const out = [];
  const banda = Array.isArray(method?.reviewBand) ? method.reviewBand : null;
  const pilaresBorda = new Set(banda ? ["maturity", "alignment"].filter((p) => typeof notas[p] === "number" && notas[p] >= banda[0] && notas[p] <= banda[1]) : []);
  const ids = fase ? new Set(method?.phases?.[fase] || []) : null;
  for (const c of method?.criteria || []) {
    if (ids && !ids.has(c.id)) continue;
    const s = (payload?.scores || []).find((x) => x?.id === c.id);
    if (s?.naoAplica) continue;
    if (typeof s?.incerteza === "string" && s.incerteza.trim() && !LACUNA_GENERICA.test(s.incerteza)) continue;
    const motivo = s?.value == null ? "critério em branco" : forcaDaNota(s, payload) === "declarada" ? "nota apoiada só em declaração" : pilaresBorda.has(c.pillar) ? "pilar na zona de revisão" : null;
    if (motivo) out.push({ id: c.id, code: c.code, motivo });
  }
  return out;
}

/**
 * Parecer curto (uma página). `requisitos` fica vazio até a lista de requisitos críticos ser calibrada.
 * @param {{ payload: object, result: object, method: object, plano?: Array<object> }} e
 */
export function montarParecer({ payload, result, method, requisitos = decisionRequirements(payload || {}, method) }) {
  const codigo = (id) => method?.criteria?.find((c) => c.id === id)?.code ?? id;
  const incertezas = (payload?.scores || [])
    .filter((s) => typeof s?.incerteza === "string" && s.incerteza.trim() && !LACUNA_GENERICA.test(s.incerteza))
    .slice(0, MAX_INCERTEZAS_PARECER)
    .map((s) => ({ criterio: codigo(s.id), texto: s.incerteza.trim() }));
  return {
    versao: PARECER_VERSAO,
    finalidade: payload?.finalidade ? FINALIDADES[payload.finalidade] : "Não declarada",
    trilha: result?.status ?? null,
    notas: result?.notes ?? null,
    final: typeof result?.final === "number" ? result.final : null,
    cobertura: { incompletos: result?.incompletePillars ?? [], zonaRevisao: result?.reviewBandPillars ?? [] },
    naoAplica: (payload?.scores || []).filter((s) => s?.naoAplica).map((s) => ({ criterio: codigo(s.id), justificativa: s.naoAplica.justificativa })),
    requisitos,
    incertezas,
    plano: Array.isArray(payload?.plano) ? payload.plano.slice(0, MAX_ACOES) : [],
  };
}
