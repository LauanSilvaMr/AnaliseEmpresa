/**
 * GUIA DE LEITURA — server/domain.mjs
 * Função: Regras da avaliação legada, erros de domínio e transições permitidas de análise.
 * Efeitos: Calcula resultados legados e rejeita operações inválidas; não acessa o banco diretamente.
 * Manutenção: Somente a metodologia legada. Não confundir a evidência ausente deste motor com pendência
 *   nula da avaliação DISEC.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import { defaultCriteria } from "../shared/criteria.mjs";
export const transitions = {
  EM_TRIAGEM: ["REPROVADA_TRIAGEM", "EM_AUDITORIA"],
  EM_AUDITORIA: ["EM_REVISAO"],
  EM_REVISAO: ["EM_AUDITORIA", "CONCLUIDA"],
  CONCLUIDA: ["PUBLICADA"],
  PUBLICADA: ["SUBSTITUIDA"],
  SUBSTITUIDA: [],
  REPROVADA_TRIAGEM: [],
};
export class DomainError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
export function insist(condition, status, code, message) {
  if (!condition) throw new DomainError(status, code, message);
}
export const DEMO_RULES = {
  criteriaVersion: "demo-1.0",
  engineVersion: "rules-1.0.0",
  bandVersion: "demo-1.0",
  rounding: "HALF_UP",
  weights: "UNIFORM_CRITERIA",
  approved: false,
};
// Motor legado: usa o catálogo recebido e trata falta de evidência conforme suas regras próprias. Não é
// o cálculo DISEC de 40/40/20.
export function calculate(
  scores,
  flags = [],
  catalog = defaultCriteria,
  criteriaVersion = "demo-1.0",
) {
  insist(
    scores.length === catalog.length &&
      new Set(scores.map((s) => s.criterion)).size === catalog.length &&
      scores.every((s) => catalog.some((c) => c.criterion === s.criterion)),
    422,
    "INCOMPLETE_CRITERIA",
    `A avaliação precisa conter os ${catalog.length} critérios desta versão, sem duplicação.`,
  );
  const warnings = [];
  const normalized = scores
    .map((s) => {
      insist(
        Number.isInteger(s.value) && s.value >= 0 && s.value <= 5,
        422,
        "INVALID_SCORE",
        "Cada nota deve ser inteira de 0 a 5.",
      );
      const valid =
        typeof s.evidence === "string" && s.evidence.trim().length > 0;
      if (s.value > 0 && !valid)
        warnings.push(
          `C${s.criterion}: nota zerada por ausência de evidência.`,
        );
      return { ...s, value: s.value > 0 && !valid ? 0 : s.value };
    })
    .sort((a, b) => a.criterion - b.criterion);
  const count = catalog.length;
  const total = normalized.reduce((n, s) => n + s.value, 0);
  const index = Math.floor((total * 40 + count) / (2 * count));
  const band =
    index >= 80
      ? "Madura"
      : index >= 60
        ? "Estruturada"
        : index >= 40
          ? "Em desenvolvimento"
          : "Inicial";
  const dimensions = [0, 1, 2, 3].map((dimension) => {
    const ids = catalog
      .filter((c) => c.dimension === dimension)
      .map((c) => c.criterion);
    const values = normalized.filter((s) => ids.includes(s.criterion));
    const sum = values.reduce((n, s) => n + s.value, 0);
    return {
      mean: sum / values.length,
      index: Math.floor((sum * 40 + values.length) / (2 * values.length)),
      sum,
      count: values.length,
    };
  });
  return {
    index,
    mean: total / count,
    total,
    denominator: count,
    maturity: band,
    dimensions,
    warnings,
    normalized,
    criticalOpen: flags.some((f) => f.severity === "CRITICO" && !f.resolved),
    recommendation: null,
    recommendationStatus: "REGRA_PENDENTE_DE_APROVACAO",
    rules: { ...DEMO_RULES, criteriaVersion },
  };
}
// Verifica se a passagem entre estados está na lista permitida; o PostgreSQL também protege as
// transições.
export function assertTransition(from, to) {
  insist(
    transitions[from]?.includes(to),
    409,
    "INVALID_TRANSITION",
    "Transição de estado não permitida.",
  );
}
