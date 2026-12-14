/**
 * GUIA DE LEITURA — shared/disec-method.mjs
 * Função: Fonte única da metodologia DISEC — Meta 4 (Termo Aditivo out/26 a set/27): critérios, pesos,
 *   escala 1 a 5, régua do B1, nota preliminar (triagem de mesa, N1), nota final (entrevista, N2) e trilha.
 * Efeitos: Funções puras: recebem dados e devolvem configuração validada ou resultados; não gravam no
 *   banco.
 * Regras (docs/AVALIACAO-DISEC.md):
 *   - nota de 1 a 5; normalizada = (nota − 1) / 4;
 *   - pilar = Σ(normalizada × peso) / Σ(pesos dos critérios preenchidos) × 100;
 *   - critério em branco não entra no numerador nem no denominador;
 *   - evidência obrigatória só para nota acima de 3; cada resposta guarda quem preencheu;
 *   - trilha pelo quadrante (corte 60 em Maturidade e Alinhamento); a Prontidão só ordena.
 * Só existe o modelo Meta 4: configurações anteriores (escala 0 a 5) são recusadas, para que a métrica
 * antiga não interfira na nova.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import { DECISION_POLICY_VERSION, decisionPending, decisionRequirements, hasDecisionPolicy, validateDecisionDetails } from './disec-decision-policy.mjs';
import { deskResearchValid, isDeferredDeskScore } from './disec-desk-research.mjs';
import { isMetodoCompleto, calcularPesquisa, pendenciasReuniao } from './disec-completo.mjs';

export const METHOD_MODEL = "meta4";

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
/** Opções da vertical principal e das secundárias: V1 a V6, saúde adjacente e fora. */
export const verticalChoices = [
  ...verticals.map(([id, name]) => [id, name]),
  ["ADJ", "Saúde adjacente (gestão de clínica, capacitação, esporte)"],
  ["OUT", "Fora das verticais"],
];
/** Tipo de encaixe na vertical principal, usado pela régua do B1. */
export const verticalFits = [
  ["direct", "Direto"],
  ["complementary", "Complementar"],
  ["adjacent", "Adjacente"],
];
export const fillers = [
  ["analyst", "Analista"],
  ["startup", "Startup"],
];
/** Força da evidência (item 2.4): mesma lista de shared/disec-evidence-strength.mjs. */
export const evidenceStrengths = ["declarada", "documento", "fonte_oficial"];
export const phases = [
  ["desk", "Triagem de mesa (N1)"],
  ["interview", "Entrevista (N2)"],
];
export const priorities = ["A", "B", "C"];

/**
 * Perguntas de apoio por critério (seção 8 do documento Meta 4 + formulário do Diagnóstico Empresarial).
 * N1 (triagem de mesa, só pesquisa): 24 perguntas em B1, B3, B5 e A1–A5.
 * N2 (entrevista de diagnóstico): 20 perguntas em B2, B4, C1, C2 e C3.
 * As respostas ficam registradas na avaliação (scores[].answers) e embasam a nota do critério; a nota
 * continua sendo a do critério (1 a 5 ou em branco). Pergunta sem resposta não vira zero.
 */
const q = (id, text) => ({ id, text, required: false });
export const QUESTION_BANK = {
  // ---- N1 · triagem de mesa ----
  vertical: [
    q("b1-solucao", "Pela descrição pública (site, deck, cadastro), o que a solução faz e para quem?"),
    q("b1-vertical", "Qual vertical (V1 a V6) melhor descreve a solução e por quê? Há verticais secundárias?"),
    q("b1-encaixe", "O encaixe na vertical é direto, complementar ou só adjacente à saúde?"),
  ],
  sus: [
    q("b3-problema", "Qual problema do SUS a solução enfrenta (acesso, fila, custo, qualidade)?"),
    q("b3-nivel", "Em que nível de atenção atua (primária, especializada, hospitalar, vigilância)?"),
    q("b3-evidencia", "Há evidência pública de redução de custo ou ampliação de acesso (estudo, caso, contrato público)?"),
  ],
  territory: [
    q("b5-sede", "Onde ficam a sede e a operação (Fortaleza, Grande Fortaleza, interior do Ceará, outro estado)?"),
    q("b5-vinculo", "Há vínculo com instituição local (universidade, hospital, Fiocruz Ceará, Sesa, incubadora)?"),
    q("b5-zona", "Há atuação ou interesse declarado na Zona de Interesse do Distrito?"),
  ],
  technology: [
    q("a1-estagio", "Em que estágio está a tecnologia: ideia, protótipo, produto inicial ou produto em operação?"),
    q("a1-uso", "O produto já foi usado por pessoas de fora da equipe? (formulário: solução e tecnologia)"),
    q("a1-ferramentas", "Há documentação técnica, testes ou validação em ambiente relevante (TRL)?"),
  ],
  traction: [
    q("a2-clientes", "Há clientes, usuários ativos ou pilotos? Quantos?"),
    q("a2-receita", "Há receita recorrente ou contrato institucional (público ou privado)?"),
    q("a2-alcance", "A organização sabe quantas pessoas atende ou alcança por mês? (formulário: público)"),
  ],
  team: [
    q("a3-fundadores", "Quem são os fundadores e quais as formações e experiências relevantes?"),
    q("a3-competencias", "A equipe cobre as competências críticas (técnica, saúde, regulatório, comercial)?"),
    q("a3-redundancia", "Mais de uma pessoa sabe realizar as tarefas principais? Os processos estão escritos? (formulário: processos)"),
  ],
  regulatory: [
    q("a4-anvisa", "A solução exige registro ou notificação na ANVISA? Em que situação está?"),
    q("a4-pi", "Há pedido ou registro de PI (INPI, patente, software, marca)?"),
    q("a4-dados", "Há adequação à LGPD e cópia de segurança dos dados? (formulário: processos e operação)"),
  ],
  capital: [
    q("a5-fomento", "A empresa recebeu fomento ou subvenção (ex.: Centelha, Finep, Funcap)?"),
    q("a5-rodada", "Houve rodada de investimento ou aporte relevante? Valor aproximado?"),
    q("a5-financas", "As entradas e saídas são registradas todo mês e há reserva para 3 meses? (formulário: finanças)"),
  ],
  // ---- N2 · entrevista de diagnóstico ----
  anchor: [
    q("b2-ancora", "Com qual âncora a solução conversa (Fiocruz, Sesa, laboratórios, hospitais)?"),
    q("b2-aplicacao", "Como a solução seria aplicada na âncora: uso direto, complemento ou fornecimento?"),
    q("b2-contato", "Já houve contato, projeto ou parceria com a âncora ou instituições do Distrito?"),
    q("b2-oportunidade", "Que oportunidade concreta de cooperação a startup enxerga nos próximos 12 meses?"),
  ],
  persona: [
    q("b4-usuario", "Quem usa a solução no dia a dia (paciente, profissional, gestor)?"),
    q("b4-comprador", "Quem decide e paga a compra (gestor público, hospital, operadora, paciente)?"),
    q("b4-conhecimento", "A startup conhece o perfil das pessoas que atende (idade, região, necessidade)? (formulário: público)"),
    q("b4-necessidade", "Qual necessidade da persona prioritária do Distrito a solução resolve, com que evidência?"),
  ],
  intention: [
    q("c1-interesse", "A startup quer entrar no Distrito? O que busca (piloto, parceria, sede, mercado)?"),
    q("c1-prazo", "Há prazo ou plano para essa entrada?"),
    q("c1-recursos", "Que recursos a startup se dispõe a investir (equipe, tempo, capital)?"),
    q("c1-risco", "O que impediria a entrada (prazo, custo, regulatório, outra prioridade)?"),
  ],
  availability: [
    q("c2-agenda", "Há disponibilidade para reuniões e etapas do processo nas próximas semanas?"),
    q("c2-datas", "A startup assume datas para as próximas etapas?"),
    q("c2-restricoes", "Há restrições de prazo, viagem ou equipe que limitem a participação?"),
    q("c2-inicio", "Quando poderia iniciar um piloto ou projeto conjunto?"),
  ],
  decision: [
    q("c3-quem", "Quem tem autoridade para negociar e assinar pela startup?"),
    q("c3-participou", "O decisor participou desta conversa?"),
    q("c3-engajamento", "Como o decisor demonstrou engajamento (compromissos, perguntas, próximos passos)?"),
    q("c3-aprovacoes", "Há aprovações adicionais necessárias (sócios, investidores, conselho)?"),
  ],
};

const criterion = (id, code, pillar, name, weight, required, question, anchors, guidance) => ({
  id,
  code,
  pillar,
  name,
  weight,
  required,
  question,
  anchors,
  guidance,
  questions: QUESTION_BANK[id] ?? [],
});
// Base de primeira configuração (versão "DISEC — metodologia Meta 4"). Alterações posteriores são novas
// versões no banco, criadas pelo editor administrativo.
export const defaultMethod = {
  model: METHOD_MODEL,
  name: "DISEC — metodologia Meta 4",
  scaleMin: 1,
  scaleMax: 5,
  scale: [
    { value: 1, label: "Inexistente ou inicial" },
    { value: 2, label: "Parcial, com limitações relevantes" },
    { value: 3, label: "Estruturado, com evidências iniciais" },
    { value: 4, label: "Avançado, com evidências consistentes" },
    { value: 5, label: "Consolidado e comprovado" },
  ],
  weights: { maturity: 40, alignment: 40, readiness: 20 },
  thresholds: { maturity: 60, alignment: 60 },
  evidenceAboveScore: 3,
  blankPolicy: "exclude",
  decimals: 2,
  // A Prontidão ordena dentro da trilha; depois o Alinhamento; por fim a data de conclusão.
  order: [
    { field: "readiness", direction: "desc" },
    { field: "alignment", direction: "desc" },
    { field: "completedAt", direction: "asc" },
  ],
  routes: {
    Converter:
      "Negociação direta de MOU, LOI ou pré-contrato; candidata a piloto.",
    Desenvolver: "Mentoria e pitch; pode subir para Converter.",
    Conectar: "Parceira, fornecedora ou ponte, fora da carteira principal.",
    Nutrir: "Contato leve no MVP, sem esforço individual da equipe.",
  },
  phases: {
    desk: ["vertical", "sus", "territory", "technology", "traction", "team", "regulatory", "capital"],
    interview: ["anchor", "persona", "intention", "availability", "decision"],
  },
  // Régua do B1: a primeira regra que casa com a vertical principal e o encaixe sugere a nota; o
  // analista confirma ou ajusta. Sem regra (ex.: V1), o analista dá a nota sem sugestão.
  b1Ruler: [
    { verticals: ["OUT"], fits: ["direct", "complementary", "adjacent"], score: 1, label: "Fora das verticais" },
    { verticals: ["ADJ"], fits: ["direct", "complementary", "adjacent"], score: 2, label: "Saúde adjacente" },
    { verticals: ["V1", "V2", "V3", "V4", "V5", "V6"], fits: ["adjacent"], score: 2, label: "Encaixe só adjacente" },
    { verticals: ["V2", "V6"], fits: ["direct"], score: 5, label: "V2 ou V6 com encaixe direto" },
    { verticals: ["V3"], fits: ["direct", "complementary"], score: 4, label: "V3 (dispositivo)" },
    { verticals: ["V4"], fits: ["direct"], score: 4, label: "V4 com função clínica" },
    { verticals: ["V4"], fits: ["complementary"], score: 3, label: "V4 com encaixe claro" },
    { verticals: ["V5"], fits: ["direct", "complementary"], score: 3, label: "V5 com encaixe claro" },
  ],
  criteria: [
    criterion("technology", "A1", "maturity", "Tecnologia e produto", 25, false,
      "Qual o estágio da tecnologia?",
      { 1: "Ideia", 3: "Produto inicial ou protótipo", 5: "Produto validado e em operação" },
      "Protótipo funcional, testes técnicos documentados, validação em ambiente relevante, TRL e evidências."),
    criterion("traction", "A2", "maturity", "Tração e mercado", 25, false,
      "Há tração (clientes, pilotos, receita)?",
      { 1: "Nenhuma", 3: "Pilotos ou primeiros clientes", 5: "Clientes recorrentes ou contrato institucional" },
      "Clientes ativos, receitas ou contratos comprovados, pilotos ou provas de conceito."),
    criterion("team", "A3", "maturity", "Equipe e execução", 17.5, false,
      "A equipe cobre as competências críticas?",
      { 1: "Fundador isolado", 3: "Equipe parcial", 5: "Equipe completa e experiente" },
      "Competências compatíveis, profissionais dedicados e capacidade de execução demonstrada."),
    criterion("regulatory", "A4", "maturity", "Regulatório e PI", 20, false,
      "Qual a situação regulatória e de PI (ANVISA, INPI, patente)?",
      { 1: "Sem regularização", 3: "Em processo", 5: "Registrada ou patenteada" },
      "Exigências aplicáveis, estratégia de regularização e evidências de titularidade."),
    criterion("capital", "A5", "maturity", "Capital e sustentabilidade", 12.5, false,
      "Qual o capital captado ou fomento recebido?",
      { 1: "Nenhum", 3: "Fomento inicial (ex.: Centelha)", 5: "Rodada ou capital relevante" },
      "Recursos para sustentar a operação, planejamento financeiro e capacidade de financiar um piloto."),
    criterion("vertical", "B1", "alignment", "Aderência às verticais", 30, true,
      "Em qual vertical (V1 a V6) a solução se encaixa e com que força?",
      { 1: "Fora das verticais", 3: "V4 ou V5 com encaixe claro", 5: "V2 ou V6 com encaixe direto" },
      "Vertical principal e motivo, verticais secundárias e tipo de encaixe. A nota é sugerida pela régua do B1."),
    criterion("anchor", "B2", "alignment", "Sinergia com a âncora", 25, true,
      "Há sinergia com a âncora (Fiocruz, Sesa, laboratórios)?",
      { 1: "Nenhuma", 3: "Complementar", 5: "Aplicação direta na âncora" },
      "Complementaridade com a instituição âncora, cooperação possível e oportunidades concretas."),
    criterion("sus", "B3", "alignment", "Impacto no SUS", 20, true,
      "A solução reduz custo ou melhora acesso no SUS?",
      { 1: "Sem relação", 3: "Benefício indireto", 5: "Impacto direto e mensurável no SUS (ex.: atenção primária)" },
      "Problema do SUS enfrentado, potencial de ampliar acesso ou reduzir custos e evidências do impacto."),
    criterion("persona", "B4", "alignment", "Adequação à persona", 12.5, true,
      "A startup conhece e atende a persona do Distrito?",
      { 1: "Não conhece", 3: "Conhece em parte", 5: "Atende persona prioritária com clareza" },
      "Quem usa, quem decide a compra e se a necessidade da persona é atendida."),
    criterion("territory", "B5", "alignment", "Contribuição territorial", 12.5, true,
      "A startup tem presença ou vínculo com o território (Ceará, Fortaleza, Zona de Interesse)?",
      { 1: "Sem vínculo", 3: "Vínculo parcial (ex.: Grande Fortaleza ou interior)", 5: "Sede e operação no território, com instituição local (ex.: universidade)" },
      "Onde atua, interesse no território do DISEC e contribuição local demonstrável."),
    criterion("intention", "C1", "readiness", "Intenção declarada", 50, true,
      "Qual a intenção declarada de entrar no Distrito?",
      { 1: "Sem interesse", 3: "Interesse genérico", 5: "Intenção explícita e prazo" },
      "Interesse confirmado em entrevista, interesse em parceria ou piloto e oportunidade buscada."),
    criterion("availability", "C2", "readiness", "Disponibilidade de agenda", 25, true,
      "Há agenda e disponibilidade para o processo?",
      { 1: "Sem disponibilidade", 3: "Disponibilidade limitada", 5: "Agenda aberta e compromisso de datas" },
      "Disponibilidade para reuniões, restrições de prazo e quando pode iniciar."),
    criterion("decision", "C3", "readiness", "Envolvimento do decisor", 25, true,
      "O decisor participa da conversa?",
      { 1: "Decisor ausente", 3: "Decisor indireto", 5: "Decisor presente e engajado" },
      "Quem tem autoridade para negociar, se o decisor participou e se há aprovações adicionais."),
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
const trackNames = ["Converter", "Desenvolver", "Conectar", "Nutrir"];
const verticalIds = verticalChoices.map(([id]) => id);
const fitIds = verticalFits.map(([id]) => id);
const orderFields = ["readiness", "alignment", "final", "completedAt"];

/** Indica se a configuração é do modelo Meta 4 (sem validar o resto). */
export const isMeta4 = (m) => m?.model === METHOD_MODEL;

// Valida a configuração Meta 4: escala inteira de scaleMin a scaleMax, pesos por pilar somando 100,
// cortes, régua do B1 e fases que cobrem todos os critérios. Configuração declarativa, sem código.
export function validateMethod(input) {
  requireThat(input && typeof input === "object", "Informe a metodologia.");
  const m = structuredClone(input);
  requireThat(m.decisionPolicy === undefined || (m.decisionPolicy && Object.keys(m.decisionPolicy).length === 1 && m.decisionPolicy.version === DECISION_POLICY_VERSION), 'Política de decisão desconhecida.');
  requireThat(
    isMeta4(m),
    "Metodologia anterior à Meta 4 (escala 0 a 5) não é mais aceita. Use a metodologia Meta 4.",
  );
  requireThat(short(m.name, 120), "Informe o nome da metodologia.");
  requireThat(
    Number.isInteger(m.scaleMin) && Number.isInteger(m.scaleMax) && m.scaleMin >= 1 && m.scaleMax > m.scaleMin && m.scaleMax <= 10,
    "Escala deve ter mínimo e máximo inteiros, com mínimo a partir de 1.",
  );
  requireThat(
    Array.isArray(m.scale) &&
      m.scale.length === m.scaleMax - m.scaleMin + 1 &&
      m.scale.every((s, i) => s && s.value === m.scaleMin + i && short(s.label, 250)),
    `Escala deve ir de ${m.scaleMin} a ${m.scaleMax}, de um em um, com descrição em cada nível.`,
  );
  requireThat(
    pillars.every(([p]) => bounded(m.weights?.[p], 0, 100)) &&
      sum100(pillars.map(([p]) => m.weights[p])),
    "Pesos dos pilares devem somar 100%.",
  );
  requireThat(
    ["maturity", "alignment"].every((p) => bounded(m.thresholds?.[p], 0, 100)),
    "Cortes devem estar entre 0 e 100.",
  );
  requireThat(
    Number.isInteger(m.evidenceAboveScore) && m.evidenceAboveScore >= m.scaleMin && m.evidenceAboveScore <= m.scaleMax,
    "A nota a partir da qual a evidência é exigida deve estar dentro da escala.",
  );
  requireThat(m.blankPolicy === "exclude", "Critério em branco fica fora da conta (blankPolicy: exclude).");
  requireThat(
    m.minCoverage === undefined || bounded(m.minCoverage, 0.01, 1),
    "Cobertura mínima por pilar (minCoverage) deve ser uma fração entre 0,01 e 1.",
  );
  requireThat(
    m.reviewBand === undefined ||
      (Array.isArray(m.reviewBand) && m.reviewBand.length === 2 && m.reviewBand.every((v) => bounded(v, 0, 100)) && m.reviewBand[0] < m.reviewBand[1]),
    "Zona de revisão (reviewBand) deve ser [mínimo, máximo] entre 0 e 100.",
  );
  requireThat(
    m.validityMonths === undefined || (Number.isInteger(m.validityMonths) && m.validityMonths >= 1 && m.validityMonths <= 60),
    "Validade da avaliação (validityMonths) deve ser um número inteiro de 1 a 60 meses.",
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
  const ids = new Set(), codes = new Set();
  for (const c of m.criteria) {
    requireThat(
      short(c.id, 60) && /^[a-z][a-z0-9_-]*$/.test(c.id) && !ids.has(c.id),
      "Identificador de critério inválido ou repetido.",
    );
    ids.add(c.id);
    requireThat(short(c.code, 8) && !codes.has(c.code), "Código de critério (ex.: A1) inválido ou repetido.");
    codes.add(c.code);
    validateManualQuestions(c.questions);
    requireThat(
      pillars.some(([p]) => p === c.pillar) &&
        short(c.name, 120) &&
        typeof c.guidance === "string" &&
        c.guidance.length <= 2000 &&
        typeof c.question === "string" &&
        c.question.length <= 500 &&
        typeof c.required === "boolean" &&
        bounded(c.weight, 0.01, 100),
      "Revise nome, pilar, pergunta guia, orientação, obrigatoriedade e peso dos critérios.",
    );
    // 3.1 · Pergunta-chave fechada (versão 2026.12.2): texto, momento igual à fase do critério, fontes e motivo.
    requireThat(
      c.keyQuestion === undefined ||
        (c.keyQuestion && typeof c.keyQuestion === "object" && short(c.keyQuestion.text, 200) &&
          phases.some(([p]) => p === c.keyQuestion.phase) &&
          Array.isArray(c.keyQuestion.sources) && c.keyQuestion.sources.length >= 1 && c.keyQuestion.sources.length <= 10 &&
          c.keyQuestion.sources.every((f) => short(f, 120)) &&
          (c.keyQuestion.why === undefined || short(c.keyQuestion.why, 200))),
      `Pergunta-chave de ${c.code ?? c.id} inválida: informe texto, momento (desk ou interview) e fontes.`,
    );
    requireThat(
      c.anchors && typeof c.anchors === "object" && !Array.isArray(c.anchors) &&
        Object.entries(c.anchors).every(([k, v]) => /^\d+$/.test(k) && +k >= m.scaleMin && +k <= m.scaleMax && typeof v === "string" && v.length <= 300),
      "Âncoras da escala devem usar níveis da escala e texto curto.",
    );
  }
  for (const [p] of pillars) {
    const cs = m.criteria.filter((c) => c.pillar === p);
    requireThat(
      cs.length > 0 && sum100(cs.map((c) => c.weight)),
      `Pesos internos de ${p} devem somar 100%, com pelo menos um critério.`,
    );
  }
  requireThat(ids.has("vertical"), "O critério de aderência às verticais (vertical) é obrigatório na Meta 4.");
  if (hasDecisionPolicy(m)) {
    requireThat(['technology','regulatory','capital'].every(id=>ids.has(id)), 'A política de decisão exige A1, A4 e A5.');
    requireThat(m.minCoverage >= .7 && Array.isArray(m.reviewBand) && m.validityMonths >= 1, 'A política de decisão exige cobertura mínima de 70%, zona de revisão e validade.');
    requireThat(m.criteria.every(c=>m.scale.every(s=>short(c.anchors[String(s.value)],300))), 'A política de decisão exige âncoras para todas as notas.');
  }
  const desk = m.phases?.desk, interview = m.phases?.interview;
  requireThat(
    Array.isArray(desk) && Array.isArray(interview) &&
      [...desk, ...interview].every((id) => ids.has(id)) &&
      new Set([...desk, ...interview]).size === ids.size &&
      desk.length + interview.length === ids.size &&
      (isMetodoCompleto(m) ? desk.length === 5 && desk.every(id => m.criteria.find(c=>c.id===id)?.pillar==='maturity') : desk.includes("vertical")),
    "As fases devem dividir todos os critérios; na versão completa, só a Maturidade pertence à N1.",
  );
  requireThat(
    m.criteria.every((c) => !c.keyQuestion || (c.keyQuestion.phase === "desk" ? desk : interview).includes(c.id)),
    "O momento da pergunta-chave precisa ser a fase do critério (mesa ou entrevista).",
  );
  requireThat(
    Array.isArray(m.b1Ruler) && m.b1Ruler.length <= 40 &&
      m.b1Ruler.every((r) =>
        r && Array.isArray(r.verticals) && r.verticals.length && r.verticals.every((v) => verticalIds.includes(v)) &&
        Array.isArray(r.fits) && r.fits.length && r.fits.every((f) => fitIds.includes(f)) &&
        Number.isInteger(r.score) && r.score >= m.scaleMin && r.score <= m.scaleMax && short(r.label, 200)),
    "Régua do B1 inválida: cada regra precisa de verticais, encaixes, nota da escala e descrição.",
  );
  requireThat(
    trackNames.every((k) => short(m.routes?.[k], 1000)),
    "Informe os quatro encaminhamentos.",
  );
  requireThat(
    Array.isArray(m.order) &&
      m.order.length === 3 &&
      new Set(m.order.map((x) => x.field)).size === 3 &&
      m.order[0]?.field === "readiness" &&
      m.order.every(
        (x) =>
          orderFields.includes(x.field) &&
          ["asc", "desc"].includes(x.direction),
      ),
    "A ordenação começa pela prontidão e usa três campos sem repetição.",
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

/** Pontos do critério sobre 100 na nota final (participação no pilar × peso do pilar). */
export const criterionPoints = (m, c) => (c.weight * m.weights[c.pillar]) / 100;
/** Critérios de uma fase ("desk" ou "interview"), na ordem configurada. */
export const phaseCriteria = (m, phase) =>
  (m.phases?.[phase] || []).map((id) => m.criteria.find((c) => c.id === id)).filter(Boolean);
/** Valor normalizado: (nota − mínimo) / (máximo − mínimo). */
export const normalize = (m, value) => (value - m.scaleMin) / (m.scaleMax - m.scaleMin);

/**
 * Régua do B1: sugere a nota pela vertical principal e pelo tipo de encaixe. Devolve
 * { score, label } ou null quando não há regra (o analista dá a nota).
 */
export function b1FromVertical(primaryVertical, verticalFit, method = defaultMethod) {
  if (!primaryVertical) return null;
  const fit = verticalFit || (primaryVertical === "OUT" || primaryVertical === "ADJ" ? "adjacent" : "");
  if (!fit) return null;
  const rule = (method.b1Ruler || []).find((r) => r.verticals.includes(primaryVertical) && r.fits.includes(fit));
  return rule ? { score: rule.score, label: rule.label } : null;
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

/** Nota de cada pilar só com os critérios preenchidos; null quando o pilar não tem nenhum. */
export function pillarNotes(scores, m, onlyIds = null) {
  return Object.fromEntries(
    pillars.map(([p]) => {
      const filled = m.criteria.filter((c) => {
        if (c.pillar !== p || (onlyIds && !onlyIds.includes(c.id))) return false;
        const s = scores.find((x) => x.id === c.id);
        return s && s.value !== null && s.value !== undefined;
      });
      if (!filled.length) return [p, null];
      const denominator = filled.reduce((sum, c) => sum + c.weight, 0);
      const numerator = filled.reduce(
        (sum, c) => sum + normalize(m, scores.find((s) => s.id === c.id).value) * c.weight,
        0,
      );
      return [p, (numerator / denominator) * 100];
    }),
  );
}

/**
 * Cobertura por pilar (item 2.1, versão 2026.12.2): fração do peso do pilar que está respondida, contando só
 * os critérios do escopo (`scopeIds`: os da fase na N1, todos na N2). `answeredIds` limita o que conta como
 * respondido (ex.: evidência contestada não conta). Pilar sem critério no escopo fica fora (null).
 */
export function pillarCoverage(scores, m, scopeIds = null, answeredIds = null) {
  return Object.fromEntries(
    pillars.map(([p]) => {
      const scope = m.criteria.filter((c) => c.pillar === p && (!scopeIds || scopeIds.includes(c.id)));
      if (!scope.length) return [p, null];
      const answered = scope.filter((c) => !blank(scores, c.id) && (!answeredIds || answeredIds.includes(c.id)));
      const total = scope.reduce((sum, c) => sum + c.weight, 0);
      const done = answered.reduce((sum, c) => sum + c.weight, 0);
      return [p, { ratio: done / total, missing: scope.filter((c) => !answered.includes(c)).map((c) => c.id) }];
    }),
  );
}
const pillarLabel = Object.fromEntries(pillars);
/**
 * Pilares abaixo da cobertura mínima do método. Sem `minCoverage` (versões anteriores) nada é incompleto e
 * o cálculo segue como antes. Cada item traz o texto do que falta, mostrado nas telas da N1 e da N2.
 */
export function incompletePillars(scores, m, scopeIds = null, answeredIds = null) {
  if (m.minCoverage === undefined) return [];
  const cov = pillarCoverage(scores, m, scopeIds, answeredIds);
  return pillars
    .filter(([p]) => cov[p] && cov[p].ratio + 1e-9 < m.minCoverage)
    .map(([p]) => {
      const codes = cov[p].missing.map((id) => m.criteria.find((c) => c.id === id)?.code ?? id);
      const text = `${pillarLabel[p]} incompleta: responda ${codes.join(", ")} (respondido ${Math.floor(cov[p].ratio * 100)}% do peso; mínimo ${Math.round(m.minCoverage * 100)}%)`;
      return { pillar: p, ratio: cov[p].ratio, missing: cov[p].missing, text };
    });
}

/**
 * Zona de revisão no corte (item 2.3, versão 2026.12.2): pilares de trilha (Maturidade, Alinhamento) cuja nota
 * cai dentro de `reviewBand` (limites incluídos). Nesses casos a trilha só é publicada depois de um segundo
 * analista confirmar. Sem `reviewBand` (versões anteriores) devolve lista vazia.
 */
export function reviewBandHits(notes, m) {
  if (!m.reviewBand) return [];
  const [min, max] = m.reviewBand;
  return ["maturity", "alignment"].filter((p) => typeof notes?.[p] === "number" && notes[p] >= min && notes[p] <= max);
}

// Valida as respostas (escala, evidência acima do limite, quem preencheu) e o contexto da avaliação.
function readInput(input, m) {
  const decisionError = input && validateDecisionDetails(input, m);
  requireThat(!decisionError, decisionError);
  requireThat(
    input &&
      Array.isArray(input.scores) &&
      input.scores.length <= m.criteria.length,
    "Informe os critérios.",
  );
  const ids = new Set(),
    scores = input.scores;
  for (const s of scores) {
    const c = m.criteria.find((x) => x.id === s?.id);
    requireThat(c && !ids.has(s.id), "Critério desconhecido ou repetido.");
    ids.add(s.id);
    requireThat(deskResearchValid(s.deskResearch), 'Registro da pesquisa N1 inválido: situação conhecida e observação de até 1.000 caracteres.');
    const questions = c.questions || [];
    const answers = s.answers === undefined ? [] : s.answers;
    requireThat(Array.isArray(answers) && answers.length <= questions.length, 'Respostas manuais inválidas.');
    const answerIds = new Set();
    for (const a of answers) {
      requireThat(a && Object.keys(a).length===2 && questions.some(q=>q.id===a.id) && !answerIds.has(a.id) && typeof a.text==='string' && a.text.length<=1000, 'Resposta manual desconhecida, repetida ou inválida.');
      answerIds.add(a.id);
    }
    requireThat(
      s.value === null || m.scale.some((x) => x.value === s.value),
      `Nota de ${c.code} fora da escala de ${m.scaleMin} a ${m.scaleMax}.`,
    );
    requireThat(
      (s.justification === undefined || (typeof s.justification === "string" && s.justification.length <= 2000)) &&
        typeof s.evidence === "string" &&
        s.evidence.length <= 4000,
      "Justificativa ou evidência inválida.",
    );
    requireThat(
      s.value === null || fillers.some(([f]) => f === s.filledBy),
      `Informe quem preencheu ${c.code}: analista ou startup.`,
    );
    requireThat(
      s.filledBy === undefined || s.filledBy === null || fillers.some(([f]) => f === s.filledBy),
      "Origem da resposta inválida.",
    );
    requireThat(
      s.forca === undefined || s.forca === null || evidenceStrengths.includes(s.forca),
      "Força da evidência inválida: use declarada, documento ou fonte_oficial.",
    );
    requireThat(
      s.value === null || s.value <= m.evidenceAboveScore || s.evidence.trim().length > 0,
      `${c.code} (${c.name}): nota acima de ${m.evidenceAboveScore} exige evidência (link ou anotação da entrevista).`,
    );
    if(isMetodoCompleto(m)&&s.value!==null){
      requireThat(s.filledBy==='analyst', `${c.code}: a nota precisa ser confirmada pelo analista.`);
      requireThat(s.value<=3||['documento','fonte_oficial'].includes(s.forca), `${c.code}: declaração não sustenta nota acima de 3; informe documento ou fonte oficial.`);
    }
  }
  requireThat(
    typeof input.primaryVertical === "string" &&
      (input.primaryVertical === "" || verticalIds.includes(input.primaryVertical)),
    "Vertical principal inválida.",
  );
  requireThat(
    Array.isArray(input.secondaryVerticals) &&
      input.secondaryVerticals.length <= 6 &&
      new Set(input.secondaryVerticals).size === input.secondaryVerticals.length &&
      input.secondaryVerticals.every(
        (v) => v !== input.primaryVertical && verticalIds.includes(v),
      ),
    "Verticais secundárias inválidas.",
  );
  requireThat(
    input.verticalFit === undefined || input.verticalFit === "" || fitIds.includes(input.verticalFit),
    "Tipo de encaixe inválido.",
  );
  requireThat(
    input.phase === undefined || phases.some(([p]) => p === input.phase),
    "Fase da avaliação inválida.",
  );
  requireThat(
    input.priority === undefined || input.priority === "" || priorities.includes(input.priority),
    "Prioridade inválida: use A, B ou C.",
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
  return scores;
}

const contested = (input, id) =>
  (input.evidenceValidations || []).some((v) => v.criterionId === id && v.state === "CONTESTED");
const blank = (scores, id) => {
  const s = scores.find((x) => x.id === id);
  return !s || s.value === null || s.value === undefined;
};

/**
 * Nota preliminar da triagem de mesa (N1): Maturidade e Alinhamento só com os critérios de mesa
 * preenchidos, e trilha preliminar. Sempre marcada como preliminar; nunca é a nota final.
 */
export function calculatePreliminary(input, method) {
  const m = validateMethod(method);
  const scores = readInput(input, m);
  if(isMetodoCompleto(m)){
    const r=calcularPesquisa(input,m);
    return {preliminary:true,complete:r.complete,pending:r.pending??[],missingContext:r.missingContext??[],incompletePillars:r.notas.maturity===null?['maturity']:[],notes:r.notas,route:r.preliminar.trilha,b1Suggestion:null,research:r};
  }
  const desk = m.phases.desk;
  const notes = pillarNotes(scores, m, desk);
  const deferred = scores.some(s=>desk.includes(s.id)&&isDeferredDeskScore(s));
  const deskPending = phaseCriteria(m, "desk").filter((c) => c.required && blank(scores, c.id) && (c.id==='vertical'||!isDeferredDeskScore(scores.find(s=>s.id===c.id)))).map((c) => c.id);
  const missingContext = [];
  if (!input.primaryVertical || !input.verticalReason.trim()) missingContext.push("Enquadramento nas verticais");
  if (/^V[1-6]$/.test(input.primaryVertical) && !input.verticalFit) missingContext.push("Tipo de encaixe na vertical");
  const incomplete = incompletePillars(scores, m, desk);
  // Cada lacuna que impede a cobertura deve ser encaminhada; isso conclui só a pesquisa.
  for (const i of incomplete) {
    if (!i.missing.every(id => isDeferredDeskScore(scores.find(s => s.id === id)))) missingContext.push(i.text);
  }
  const ready = !deferred && notes.maturity !== null && notes.alignment !== null && incomplete.length === 0;
  return {
    preliminary: true,
    complete: deskPending.length === 0 && missingContext.length === 0 && notes.alignment !== null,
    pending: deskPending,
    missingContext,
    incompletePillars: incomplete.map((i) => i.pillar),
    notes: { maturity: notes.maturity, alignment: notes.alignment },
    route: ready ? classify(notes.maturity, notes.alignment, m.thresholds) : null,
    b1Suggestion: b1FromVertical(input.primaryVertical, input.verticalFit, m),
  };
}

// Avaliação completa (N2). Critério em branco sai da conta; os critérios marcados como obrigatórios
// precisam estar preenchidos para concluir, junto com o enquadramento e a entrevista. Enquanto não
// conclui, devolve a nota preliminar da mesa em `preliminary` e status "Em avaliação".
export function calculateAssessment(input, method) {
  const m = validateMethod(method);
  const scores = readInput(input, m);
  const pending = m.criteria
    .filter((c) => blank(scores, c.id) || contested(input, c.id))
    .map((c) => c.id);
  const requiredPending = m.criteria
    .filter((c) => (c.required && blank(scores, c.id)) || contested(input, c.id))
    .map((c) => c.id);
  const notes = pillarNotes(
    scores,
    m,
    m.criteria.filter((c) => !contested(input, c.id)).map((c) => c.id),
  );
  const missingContext = [];
  if (!input.primaryVertical || !input.verticalReason.trim())
    missingContext.push("Enquadramento nas verticais");
  if (/^V[1-6]$/.test(input.primaryVertical) && !input.verticalFit)
    missingContext.push("Tipo de encaixe na vertical");
  if (!input.interviewDate || !input.participants.trim())
    missingContext.push("Data e participantes da entrevista");
  const incomplete = incompletePillars(
    scores,
    m,
    null,
    m.criteria.filter((c) => !contested(input, c.id)).map((c) => c.id),
  );
  for (const i of incomplete) missingContext.push(i.text);
  missingContext.push(...decisionPending(input, m));
  if(isMetodoCompleto(m))missingContext.push(...pendenciasReuniao(input,m,{n1:input.pesquisa?.snapshot, catalogs:input.reuniao?.catalogs??[],now:input.reuniao?.endedAt}));
  const complete =
    requiredPending.length === 0 &&
    missingContext.length === 0 &&
    Object.values(notes).every((n) => n !== null);
  const preliminary = calculatePreliminary(input, m);
  return {
    model: METHOD_MODEL,
    complete,
    pending,
    requiredPending,
    missingContext,
    ...(hasDecisionPolicy(m) ? { decisionRequirements: decisionRequirements(input, m), calibrationStatus: m.calibration?.status ?? 'pending' } : {}),
    incompletePillars: incomplete.map((i) => i.pillar),
    reviewBandPillars: complete ? reviewBandHits(notes, m) : [],
    // 2.5 · Validade gravada com o resultado (a trilha passa a "a reavaliar" depois do prazo).
    ...(m.validityMonths !== undefined ? { validityMonths: m.validityMonths } : {}),
    notes,
    preliminary: {
      preliminary: true,
      notes: preliminary.notes,
      route: preliminary.route,
    },
    ...(complete
      ? calculatePillars(notes, m)
      : {
          final: null,
          status: "Em avaliação",
          contributions: null,
          route: null,
        }),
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
// Ordem de abordagem: agrupa pela trilha e, dentro dela, segue os desempates da metodologia (Prontidão
// primeiro). Os grupos por versão são preparados pelo servidor.
export function approachOrder(items, method) {
  const value = (x, field) =>
    field === "completedAt"
      ? Date.parse(x.completed_at)
      : field === "final"
        ? x.result.final
        : x.result.notes[field];
  return [...items].sort((a, b) => {
    if (a.result.status !== b.result.status)
      return trackNames.indexOf(a.result.status) - trackNames.indexOf(b.result.status);
    for (const rule of method.order) {
      const av = value(a, rule.field),
        bv = value(b, rule.field);
      if (av !== bv) return (av - bv) * (rule.direction === "asc" ? 1 : -1);
    }
    return a.id.localeCompare(b.id);
  });
}
