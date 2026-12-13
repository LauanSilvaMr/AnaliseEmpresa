/**
 * GUIA DE LEITURA — shared/disec-metodo-2026-12-2.mjs
 * Função: Monta a versão 2026.12.2 do método DISEC (BLOCO 2 da fase "Melhoria geral") a partir da versão
 *   ativa: uma única nova versão com todas as mudanças de régua, criada pela rota oficial
 *   (POST /api/disec/methods) por scripts/ativar-metodo-2026-12-2.mjs, com justificativa.
 * Regras: pesos, escala 1–5, corte 60 e a regra de evidência acima de 3 não mudam. Avaliações concluídas
 *   continuam com a versão delas; versões anteriores não têm os campos novos e calculam como antes.
 * Itens: 2.1 minCoverage (cobertura mínima por pilar); 2.2 régua do B1 sem buracos (regras confirmadas pelo
 *   responsável em 2026-12-12); 2.3 reviewBand [55, 65] (segundo analista na zona do corte);
 *   2.5 validityMonths 12 (trilha "a reavaliar" depois do prazo); 3.1 e 3.2 pergunta-chave fechada por critério
 *   e perguntas de apoio com o texto final do BLOCO 6 (shared/disec-perguntas-2026-12-2.mjs); 3.5/5.3 roteiro da
 *   N2 em `meetingScript` (shared/n2-roteiro.mjs).
 */
import { PERGUNTAS_APOIO, PERGUNTAS_CHAVE } from "./disec-perguntas-2026-12-2.mjs";
import { ROTEIRO_PADRAO } from "./n2-roteiro.mjs";
import { DOCUMENTOS_PADRAO } from "./fluxo-enxuto.mjs";

export const METODO_VERSAO = "2026.12.2";
export const NOME_METODO_2026_12_2 = "DISEC — metodologia Meta 4 · versão 2026.12.2";
export const MIN_COVERAGE_PADRAO = 0.7;
export const REVIEW_BAND_PADRAO = Object.freeze([55, 65]);
export const VALIDADE_MESES_PADRAO = 12;

export const MOTIVO_2026_12_2 =
  "Versão 2026.12.2: cobertura mínima de 70% do peso por pilar para gerar trilha; régua do B1 sem buracos (V1 direto 5, V1 complementar 4, V2 e V6 complementar 4); zona de revisão 55 a 65 com segundo analista; validade de 12 meses; pergunta-chave fechada por critério, N1 só com pesquisa de mesa e roteiro da N2 em quatro partes. Pesos, escala 1 a 5, corte 60 e evidência acima de 3 não mudam.";

/** 2.2 · Regras que fecham os buracos da régua do B1 (confirmadas pelo responsável em 2026-12-12). */
export const B1_REGRAS_NOVAS = Object.freeze([
  { verticals: ["V1"], fits: ["direct"], score: 5, label: "V1 com encaixe direto" },
  { verticals: ["V1"], fits: ["complementary"], score: 4, label: "V1 com encaixe complementar" },
  { verticals: ["V2", "V6"], fits: ["complementary"], score: 4, label: "V2 ou V6 com encaixe complementar" },
]);
/** Combinações vertical × encaixe em que o analista decide sem sugestão da régua (nenhuma nesta versão). */
export const B1_ANALISTA_DECIDE = Object.freeze([]);
/** Âncoras do B1 coerentes com a régua completa. */
export const B1_ANCORAS_2026_12_2 = Object.freeze({
  1: "Fora das verticais",
  2: "Saúde adjacente ou encaixe só adjacente",
  3: "V4 ou V5 com encaixe claro",
  4: "V3 (dispositivo), V4 com função clínica, ou V1, V2 e V6 com encaixe complementar",
  5: "V1, V2 ou V6 com encaixe direto",
});

/** Indica se a configuração já é a 2026.12.2 (todas as mudanças do BLOCO 2 presentes). */
export function temVersao2026122(config) {
  return (
    config?.release === METODO_VERSAO &&
    config?.minCoverage !== undefined &&
    Array.isArray(config?.reviewBand) &&
    config?.validityMonths !== undefined &&
    Array.isArray(config?.meetingScript) &&
    (config?.criteria || []).every((c) => c.keyQuestion) &&
    B1_REGRAS_NOVAS.every((n) => (config.b1Ruler || []).some((r) => r.label === n.label && r.score === n.score))
  );
}

/** Nova configuração a partir da ativa, sem alterar pesos, escala, cortes nem critérios. */
export function metodoVersao2026122(base) {
  const config = structuredClone(base);
  config.name = NOME_METODO_2026_12_2;
  config.release = METODO_VERSAO;
  config.minCoverage = MIN_COVERAGE_PADRAO;
  config.reviewBand = [...REVIEW_BAND_PADRAO];
  config.validityMonths = VALIDADE_MESES_PADRAO;
  config.meetingScript = structuredClone(ROTEIRO_PADRAO);
  config.documentList = structuredClone(DOCUMENTOS_PADRAO);
  const existentes = new Set((config.b1Ruler || []).map((r) => r.label));
  config.b1Ruler = [...(config.b1Ruler || []), ...B1_REGRAS_NOVAS.filter((r) => !existentes.has(r.label)).map((r) => structuredClone(r))];
  for (const c of config.criteria) {
    if (PERGUNTAS_CHAVE[c.id]) c.keyQuestion = structuredClone(PERGUNTAS_CHAVE[c.id]);
    if (PERGUNTAS_APOIO[c.id]) c.questions = structuredClone(PERGUNTAS_APOIO[c.id]);
  }
  const b1 = config.criteria.find((c) => c.id === "vertical");
  if (b1) b1.anchors = { ...B1_ANCORAS_2026_12_2 };
  return config;
}
