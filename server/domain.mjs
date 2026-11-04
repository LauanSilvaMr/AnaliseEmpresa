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
export function calculate(scores, flags = []) {
  insist(
    scores.length === 33 &&
      new Set(scores.map((s) => s.criterion)).size === 33 &&
      scores.every(
        (s) =>
          Number.isInteger(s.criterion) &&
          s.criterion >= 1 &&
          s.criterion <= 33,
      ),
    422,
    "INCOMPLETE_CRITERIA",
    "A avaliação precisa conter os 33 critérios, sem duplicação.",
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
  const total = normalized.reduce((n, s) => n + s.value, 0);
  const index = Math.floor((total * 40 + 33) / (2 * 33));
  const band =
    index >= 80
      ? "Madura"
      : index >= 60
        ? "Estruturada"
        : index >= 40
          ? "Em desenvolvimento"
          : "Inicial";
  const dimensions = [
    [1, 8],
    [9, 16],
    [17, 25],
    [26, 33],
  ].map(([from, to]) => {
    const values = normalized.filter(
      (s) => s.criterion >= from && s.criterion <= to,
    );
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
    mean: total / 33,
    total,
    denominator: 33,
    maturity: band,
    dimensions,
    warnings,
    normalized,
    criticalOpen: flags.some((f) => f.severity === "CRITICO" && !f.resolved),
    recommendation: null,
    recommendationStatus: "REGRA_PENDENTE_DE_APROVACAO",
    rules: DEMO_RULES,
  };
}
export function assertTransition(from, to) {
  insist(
    transitions[from]?.includes(to),
    409,
    "INVALID_TRANSITION",
    "Transição de estado não permitida.",
  );
}
