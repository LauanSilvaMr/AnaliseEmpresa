/**
 * GUIA DE LEITURA — shared/disec-metodo-2026-12-2.mjs
 * Função: Monta a versão 2026.12.2 do método DISEC (BLOCO 2 da fase "Melhoria geral") a partir da versão
 *   ativa: uma única nova versão com todas as mudanças de régua, criada pela rota oficial
 *   (POST /api/disec/methods) por scripts/ativar-metodo-2026-12-2.mjs, com justificativa.
 * Regras: pesos, escala 1–5, corte 60 e a regra de evidência acima de 3 não mudam. Avaliações concluídas
 *   continuam com a versão delas; versões anteriores não têm os campos novos e calculam como antes.
 * Itens: 2.1 minCoverage (cobertura mínima por pilar).
 */
export const METODO_VERSAO = "2026.12.2";
export const NOME_METODO_2026_12_2 = "DISEC — metodologia Meta 4 · versão 2026.12.2";
export const MIN_COVERAGE_PADRAO = 0.7;

export const MOTIVO_2026_12_2 =
  "Versão 2026.12.2: cobertura mínima de 70% do peso por pilar para gerar trilha. Pesos, escala 1 a 5, corte 60 e evidência acima de 3 não mudam.";

/** Indica se a configuração já é a 2026.12.2 (todas as mudanças do BLOCO 2 presentes). */
export function temVersao2026122(config) {
  return config?.release === METODO_VERSAO && config?.minCoverage !== undefined;
}

/** Nova configuração a partir da ativa, sem alterar pesos, escala, cortes nem critérios. */
export function metodoVersao2026122(base) {
  const config = structuredClone(base);
  config.name = NOME_METODO_2026_12_2;
  config.release = METODO_VERSAO;
  config.minCoverage = MIN_COVERAGE_PADRAO;
  return config;
}
