/**
 * GUIA DE LEITURA — shared/disec-method.mjs
 * Função: Fonte comum da metodologia DISEC: critérios, pesos, notas, trilhas e desempates.
 * Efeitos: Funções puras: recebem dados e devolvem configuração validada ou resultados; não gravam no
 *   banco.
 * Manutenção: Administrador altera metodologia pelo sistema; defaultMethod é a base inicial, não
 *   substitui versões já salvas. Sem IA ou execução de fórmulas livres.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
export const pillars = [
  ["maturity", "Maturidade"],
  ["alignment", "Alinhamento ao DISEC"],
  ["readiness", "Prontidão"],
];
export const verticals = [
  [
    "V1",
    "IFA — Insumos Farmacêuticos Ativos",
    "Pesquisa, desenvolvimento e produção de princípios ativos.",
    "Estratégica · soberania",
  ],
  [
    "V2",
    "Reativos de Diagnóstico",
    "Kits, reagentes e insumos de diagnóstico in vitro (IVD).",
    "Máxima · prioritária",
  ],
  [
    "V3",
    "Insumos Médico-Hospitalares",
    "Dispositivos, equipamentos e materiais para prevenção, diagnóstico e cuidado.",
    "Alta · alta complexidade",
  ],
  [
    "V4",
    "Soluções Digitais",
    "Telessaúde, IA, plataformas, prontuários e gestão em saúde.",
    "Média-alta",
  ],
  [
    "V5",
    "Inovação Social",
    "Saúde do território, Atenção Primária, acesso e comunidades.",
    "Média · social e territorial",
  ],
  [
    "V6",
    "Ciência de Fronteira",
    "Tecnologias emergentes e terapias avançadas, como CAR-T.",
    "Fronteira · longo prazo",
  ],
];
const criterion = (id, pillar, name, weight, guidance) => ({
  id,
  pillar,
  name,
  weight,
  guidance,
  required: true,
});
// Base de primeira configuração: alterações posteriores são versões no banco, ativadas pelo editor administrativo.
export const defaultMethod = {
  name: "DISEC — metodologia inicial",
  scale: [
    { value: 0, label: "Condição inexistente, conforme informação confirmada" },
    { value: 1, label: "Estágio inicial, com pouca estruturação" },
    { value: 2, label: "Desenvolvimento parcial, com limitações relevantes" },
    { value: 3, label: "Condição estruturada, com evidências iniciais" },
    { value: 4, label: "Condição avançada, com evidências consistentes" },
    { value: 5, label: "Condição consolidada e comprovada" },
  ],
  weights: { maturity: 40, alignment: 40, readiness: 20 },
  aggregation: {
    maturity: "weighted",
    alignment: "weighted",
    readiness: "weighted",
  },
  thresholds: { maturity: 60, alignment: 60 },
  decimals: 2,
  order: [
    { field: "readiness", direction: "desc" },
    { field: "final", direction: "desc" },
    { field: "completedAt", direction: "asc" },
  ],
  routes: {
    Converter:
      "Negociação direta: MOU, LOI ou pré-contrato; candidata a piloto.",
    Desenvolver:
      "Mentoria e pitch; reavaliar a evolução das limitações identificadas.",
    Conectar: "Parceria, fornecedor ou ponte, fora da carteira principal.",
    Nutrir: "Contato leve no MVP, sem acompanhamento individual dedicado.",
  },
  criteria: [
    criterion(
      "technology",
      "maturity",
      "Tecnologia e produto",
      30,
      "Desenvolvimento, funcionamento, validação e aplicação real. TRL pode apoiar. Considere o ciclo do setor.",
    ),
    criterion(
      "traction",
      "maturity",
      "Tração e mercado",
      20,
      "Demanda, usuários, clientes, receita, recorrência e resultados, considerando estágio e setor.",
    ),
    criterion(
      "team",
      "maturity",
      "Equipe e execução",
      20,
      "Competências técnicas e de gestão, dedicação e capacidade de entrega.",
    ),
    criterion(
      "regulatory",
      "maturity",
      "Regulatório e propriedade intelectual",
      15,
      "Exigências aplicáveis e direitos sobre a solução. Não exigir patente quando não pertinente.",
    ),
    criterion(
      "capital",
      "maturity",
      "Capital e sustentabilidade financeira",
      15,
      "Recursos, planejamento financeiro e sustentação das próximas etapas.",
    ),
    criterion(
      "vertical",
      "alignment",
      "Aderência às verticais",
      30,
      "Enquadramento demonstrado em V1 a V6. A orientação estratégica não concede bônus automático.",
    ),
    criterion(
      "anchor",
      "alignment",
      "Sinergia com a instituição âncora",
      25,
      "Cooperação, pesquisa, desenvolvimento, produção ou aplicação conjunta.",
    ),
    criterion(
      "sus",
      "alignment",
      "Impacto no SUS",
      20,
      "Melhoria de acesso, qualidade, eficiência ou capacidade de atendimento.",
    ),
    criterion(
      "persona",
      "alignment",
      "Adequação à persona",
      15,
      "Correspondência entre usuários, beneficiários e decisores e o público prioritário do DISEC.",
    ),
    criterion(
      "territory",
      "alignment",
      "Contribuição territorial",
      10,
      "Necessidades do território e fortalecimento do ecossistema local.",
    ),
    criterion(
      "intention",
      "readiness",
      "Intenção declarada",
      40,
      "Interesse concreto em avançar com o DISEC e oportunidade buscada, registrado em entrevista.",
    ),
    criterion(
      "availability",
      "readiness",
      "Disponibilidade de agenda",
      30,
      "Disponibilidade para reuniões, informações e próximos passos, registrada em entrevista.",
    ),
    criterion(
      "decision",
      "readiness",
      "Envolvimento do decisor",
      30,
      "Participação ou acesso a quem pode assumir compromissos, registrado em entrevista.",
    ),
  ],
};
function requireThat(ok, message) {
  if (!ok) throw Error(message);
}
const bounded = (v, min, max) =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
const short = (v, max) =>
  typeof v === "string" && v.trim().length > 0 && v.length <= max;
const sum100 = (values) =>
  Math.abs(values.reduce((a, b) => a + b, 0) - 100) < 1e-8;
// Valida estrutura, escala crescente, critérios, pesos somando 100, médias, cortes e desempates.
// Configuração declarativa, sem código executável.
export function validateMethod(input) {
  requireThat(input && typeof input === "object", "Informe a metodologia.");
  const m = structuredClone(input);
  requireThat(short(m.name, 120), "Informe o nome da metodologia.");
  requireThat(
    Array.isArray(m.scale) && m.scale.length >= 2 && m.scale.length <= 21,
    "Escala deve ter entre 2 e 21 opções.",
  );
  requireThat(
    m.scale.every(
      (s, i) =>
        bounded(s.value, 0, 100) &&
        short(s.label, 250) &&
        (i === 0 ? s.value === 0 : s.value > m.scale[i - 1].value),
    ),
    "Escala deve iniciar em zero, ser crescente e ter descrições.",
  );
  requireThat(
    pillars.every(([p]) => bounded(m.weights?.[p], 0, 100)) &&
      sum100(pillars.map(([p]) => m.weights[p])),
    "Pesos dos pilares devem somar 100%.",
  );
  requireThat(
    pillars.every(([p]) => ["weighted", "simple"].includes(m.aggregation?.[p])),
    "Escolha média simples ou ponderada para cada pilar.",
  );
  requireThat(
    ["maturity", "alignment"].every((p) => bounded(m.thresholds?.[p], 0, 100)),
    "Cortes devem estar entre 0 e 100.",
  );
  requireThat(
    Number.isInteger(m.decimals) && m.decimals >= 0 && m.decimals <= 4,
    "Use de 0 a 4 casas decimais.",
  );
  requireThat(
    Array.isArray(m.criteria) &&
      m.criteria.length >= 3 &&
      m.criteria.length <= 100,
    "Informe de 3 a 100 critérios.",
  );
  const ids = new Set();
  for (const c of m.criteria) {
    requireThat(
      short(c.id, 60) && /^[a-z][a-z0-9_-]*$/.test(c.id) && !ids.has(c.id),
      "Identificador de critério inválido ou repetido.",
    );
    ids.add(c.id);
    validateManualQuestions(c.questions);
    requireThat(
      pillars.some(([p]) => p === c.pillar) &&
        short(c.name, 120) &&
        typeof c.guidance === "string" &&
        c.guidance.length <= 2000 &&
        typeof c.required === "boolean" &&
        bounded(c.weight, 0.01, 100),
      "Revise nome, pilar, orientação, obrigatoriedade e peso dos critérios.",
    );
  }
  for (const [p] of pillars) {
    const cs = m.criteria.filter((c) => c.pillar === p);
    requireThat(
      cs.length > 0 && sum100(cs.map((c) => c.weight)),
      `Pesos internos de ${p} devem somar 100%, com pelo menos um critério.`,
    );
  }
  requireThat(
    Object.keys(defaultMethod.routes).every((k) => short(m.routes?.[k], 1000)),
    "Informe os quatro encaminhamentos.",
  );
  requireThat(
    Array.isArray(m.order) &&
      m.order.length === 3 &&
      new Set(m.order.map((x) => x.field)).size === 3 &&
      m.order.every(
        (x) =>
          ["readiness", "final", "completedAt"].includes(x.field) &&
          ["asc", "desc"].includes(x.direction),
      ),
    "Ordenação deve conter prontidão, nota final e data, sem repetição.",
  );
  return m;
}
export function validateManualQuestions(questions) {
  if (questions === undefined) return;
  requireThat(Array.isArray(questions) && questions.length <= 20, 'Use até 20 perguntas por critério.');
  const ids = new Set();
  for (const q of questions) {
    requireThat(q && typeof q === 'object' && !Array.isArray(q) && Object.keys(q).length === 3 && short(q.id,60) && /^[a-z][a-z0-9_-]*$/.test(q.id) && !ids.has(q.id) && short(q.text,500) && typeof q.required === 'boolean', 'Pergunta manual inválida ou repetida.');
    ids.add(q.id);
  }
}
// Decide a trilha pelos valores não arredondados de maturidade e alinhamento. Prontidão não participa
// desta decisão.
export function classify(
  maturity,
  alignment,
  thresholds = defaultMethod.thresholds,
) {
  const mature = maturity >= thresholds.maturity,
    aligned = alignment >= thresholds.alignment;
  return aligned
    ? mature
      ? "Converter"
      : "Desenvolver"
    : mature
      ? "Conectar"
      : "Nutrir";
}
// Recebe os três pilares em 0–100. Contribuição = nota × peso / 100; a nota final é a soma das
// contribuições.
export function calculatePillars(notes, method = defaultMethod) {
  requireThat(
    pillars.every(([p]) => bounded(notes[p], 0, 100)),
    "Notas dos pilares devem estar entre 0 e 100.",
  );
  const contributions = Object.fromEntries(
    pillars.map(([p]) => [p, (notes[p] * method.weights[p]) / 100]),
  );
  const status = classify(notes.maturity, notes.alignment, method.thresholds);
  return {
    notes,
    contributions,
    final: Object.values(contributions).reduce((a, b) => a + b, 0),
    status,
    route: method.routes[status],
    explanation: `${status}: maturidade ${notes.maturity} (corte ${method.thresholds.maturity}) e alinhamento ${notes.alignment} (corte ${method.thresholds.alignment}). A prontidão não altera a trilha.`,
  };
}
// Converte os critérios na escala da metodologia em pilares 0–100. Pendências obrigatórias bloqueiam
// conclusão; opcionais ausentes são excluídos com renormalização explícita.
export function calculateAssessment(input, method) {
  const m = validateMethod(method);
  requireThat(
    input &&
      Array.isArray(input.scores) &&
      input.scores.length <= m.criteria.length,
    "Informe os critérios.",
  );
  const ids = new Set(),
    scores = input.scores;
  for (const s of scores) {
    requireThat(
      m.criteria.some((c) => c.id === s.id) && !ids.has(s.id),
      "Critério desconhecido ou repetido.",
    );
    ids.add(s.id);
    const questions = m.criteria.find(c=>c.id===s.id).questions || [];
    const answers = s.answers === undefined ? [] : s.answers;
    requireThat(Array.isArray(answers) && answers.length <= questions.length, 'Respostas manuais inválidas.');
    const answerIds = new Set();
    for (const a of answers) {
      requireThat(a && Object.keys(a).length===2 && questions.some(q=>q.id===a.id) && !answerIds.has(a.id) && typeof a.text==='string' && a.text.length<=1000, 'Resposta manual desconhecida, repetida ou inválida.');
      answerIds.add(a.id);
    }
    requireThat(
      s.value === null || m.scale.some((x) => x.value === s.value),
      "Pontuação fora da escala.",
    );
    requireThat(
      typeof s.justification === "string" &&
        s.justification.length <= 2000 &&
        typeof s.evidence === "string" &&
        s.evidence.length <= 4000,
      "Justificativa ou evidência inválida.",
    );
  }
  const pending = m.criteria
    .filter((c) => {
      const s = scores.find((s) => s.id === c.id);
      return (
        (input.evidenceValidations || []).some(v=>v.criterionId===c.id && v.state==='CONTESTED') || !s || s.value === null || !s.justification.trim() || !s.evidence.trim() || (c.questions || []).some(q=>q.required && !(s.answers || []).some(a=>a.id===q.id && a.text.trim()))
      );
    })
    .map((c) => c.id);
  const max = m.scale.at(-1).value;
  const notes = Object.fromEntries(
    pillars.map(([p]) => {
      const cs = m.criteria.filter((c) => c.pillar === p);
      // Optional omissions follow the explicit normalization rule shown in settings.
      if (cs.some((c) => c.required && pending.includes(c.id)))
        return [p, null];
      const available = cs.filter((c) => !pending.includes(c.id));
      if (!available.length) return [p, null];
      const simple = m.aggregation[p] === "simple";
      const denominator = simple
        ? available.length
        : available.reduce((sum, c) => sum + c.weight, 0);
      const numerator = available.reduce(
        (sum, c) =>
          sum +
          scores.find((s) => s.id === c.id).value * (simple ? 1 : c.weight),
        0,
      );
      return [p, (numerator * 100) / (max * denominator)];
    }),
  );
  requireThat(
    typeof input.primaryVertical === "string" &&
      (input.primaryVertical === "" ||
        verticals.some(([v]) => v === input.primaryVertical)),
    "Vertical principal inválida.",
  );
  requireThat(
    Array.isArray(input.secondaryVerticals) &&
      new Set(input.secondaryVerticals).size ===
        input.secondaryVerticals.length &&
      input.secondaryVerticals.every(
        (v) =>
          v !== input.primaryVertical && verticals.some(([id]) => id === v),
      ),
    "Verticais secundárias inválidas.",
  );
  requireThat(
    typeof input.verticalReason === "string" &&
      input.verticalReason.length <= 2000 &&
      typeof input.participants === "string" &&
      input.participants.length <= 1000 &&
      typeof input.interviewDate === "string",
    "Revise a entrevista e a justificativa de enquadramento.",
  );
  const date = input.interviewDate;
  requireThat(
    !date ||
      (/^\d{4}-\d{2}-\d{2}$/.test(date) &&
        !Number.isNaN(Date.parse(date)) &&
        new Date(date).toISOString().slice(0, 10) === date),
    "Data da entrevista inválida.",
  );
  const missingContext = [];
  if (!input.primaryVertical || !input.verticalReason.trim())
    missingContext.push("Enquadramento nas verticais");
  if (!date || !input.participants.trim())
    missingContext.push("Data e participantes da entrevista");
  const complete =
    !pending.some((id) => m.criteria.find((c) => c.id === id).required) &&
    missingContext.length === 0 &&
    Object.values(notes).every((n) => n !== null);
  return {
    complete,
    pending,
    missingContext,
    notes,
    ...(complete
      ? calculatePillars(notes, m)
      : {
          final: null,
          status: "Em avaliação",
          contributions: null,
          route: null,
        }),
    requiredPending: pending.filter(
      (id) => m.criteria.find((c) => c.id === id).required,
    ),
  };
}
// Formata a nota truncando nas casas configuradas, para não exibir 59,999 como 60 quando o corte usa o
// valor original.
export function displayScore(value, decimals = 2) {
  if (value === null || value === undefined) return "Pendente";
  // Truncate, rather than round, to avoid displaying 59.999 as 60.
  const n = 10 ** decimals;
  const scaled = value * n;
  const nearest = Math.round(scaled);
  // Corrige somente o erro de representação binária (ex.: 55,599999999999994).
  // Um valor realmente abaixo do corte, como 59,999, continua abaixo de 60.
  const corrected =
    Math.abs(scaled - nearest) <=
    Number.EPSILON * Math.max(1, Math.abs(scaled)) * 2
      ? nearest
      : scaled;
  return (Math.floor(corrected) / n).toLocaleString("pt-BR", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}
// Ordena pelos desempates declarados na metodologia. Os grupos por versão e trilha são preparados pelo
// servidor.
export function approachOrder(items, method) {
  return [...items].sort((a, b) => {
    if (a.result.status !== b.result.status)
      return a.result.status.localeCompare(b.result.status);
    for (const rule of method.order) {
      const av =
        rule.field === "completedAt"
          ? Date.parse(a.completed_at)
          : rule.field === "final"
            ? a.result.final
            : a.result.notes.readiness;
      const bv =
        rule.field === "completedAt"
          ? Date.parse(b.completed_at)
          : rule.field === "final"
            ? b.result.final
            : b.result.notes.readiness;
      if (av !== bv) return (av - bv) * (rule.direction === "asc" ? 1 : -1);
    }
    return a.id.localeCompare(b.id);
  });
}
