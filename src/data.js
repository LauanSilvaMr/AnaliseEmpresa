/**
 * GUIA DE LEITURA — src/data.js
 * Função: Exemplos fictícios e rótulos usados na demonstração e na apresentação.
 * Efeitos: Exporta dados estáticos; não é o banco real nem a fonte das avaliações persistidas.
 * Manutenção: Exemplos e rótulos. Alterar exemplos não altera empresas já cadastradas no PostgreSQL.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
export const initialStartups = [
  {
    id: "s1",
    name: "Vitta Health",
    initials: "VH",
    sector: "Saúde digital",
    city: "São Paulo, SP",
    color: "teal",
    index: 86,
    maturity: "Madura",
    dimensions: [92, 82, 88, 82],
    flags: 0,
    state: "PUBLICADA",
    date: "2026-10-28",
    summary:
      "Plataforma de cuidado integrado que conecta empresas a uma rede de profissionais de saúde. Operação estruturada e indicadores consistentes de expansão.",
    strengths: [
      "Tecnologia validada em ambiente real",
      "Modelo comercial recorrente",
      "Governança financeira estruturada",
    ],
  },
  {
    id: "s2",
    name: "NeuroSync",
    initials: "NS",
    sector: "Medtech",
    city: "Belo Horizonte, MG",
    color: "purple",
    index: 78,
    maturity: "Estruturada",
    dimensions: [88, 74, 76, 74],
    flags: 1,
    state: "PUBLICADA",
    date: "2026-10-27",
    summary:
      "Soluções de apoio à avaliação neurológica. Boa maturidade técnica e oportunidade de evolução nos processos de produção.",
    strengths: [
      "Propriedade intelectual documentada",
      "Equipe técnica especializada",
    ],
  },
  {
    id: "s3",
    name: "BioLink",
    initials: "BL",
    sector: "Biotecnologia",
    city: "Florianópolis, SC",
    color: "blue",
    index: 67,
    maturity: "Estruturada",
    dimensions: [80, 64, 60, 64],
    flags: 1,
    state: "PUBLICADA",
    date: "2026-10-25",
    summary:
      "Biotecnologia aplicada à inovação em saúde, com provas de conceito e uma estratégia comercial em desenvolvimento.",
    strengths: [
      "Parcerias com instituições de pesquisa",
      "Prova de conceito validada",
    ],
  },
  {
    id: "s4",
    name: "Cuidar.me",
    initials: "CM",
    sector: "Saúde digital",
    city: "Recife, PE",
    color: "orange",
    index: 46,
    maturity: "Em desenvolvimento",
    dimensions: [56, 40, 48, 40],
    flags: 2,
    state: "PUBLICADA",
    date: "2026-10-23",
    summary:
      "Solução digital para coordenação do cuidado. Precisa amadurecer a infraestrutura e a previsibilidade financeira.",
    strengths: ["Conhecimento do mercado", "Produto com usuários ativos"],
  },
  {
    id: "s5",
    name: "Genova Labs",
    initials: "GL",
    sector: "Biotecnologia",
    city: "Curitiba, PR",
    color: "rose",
    index: 32,
    maturity: "Inicial",
    dimensions: [44, 28, 24, 32],
    flags: 2,
    state: "PUBLICADA",
    date: "2026-10-21",
    summary:
      "Projeto em fase inicial de desenvolvimento, com foco em pesquisa e estruturação do modelo de negócios.",
    strengths: ["Equipe com experiência científica"],
  },
  {
    id: "s6",
    name: "Pulse AI",
    initials: "PA",
    sector: "Inteligência artificial",
    city: "São Paulo, SP",
    color: "purple",
    index: null,
    dimensions: [],
    flags: 0,
    state: "EM_REVISAO",
    date: "2026-11-02",
  },
  {
    id: "s7",
    name: "Nexo Medical",
    initials: "NM",
    sector: "Medtech",
    city: "Fortaleza, CE",
    color: "teal",
    index: null,
    dimensions: [],
    flags: 0,
    state: "EM_AUDITORIA",
    date: "2026-11-01",
  },
  {
    id: "s8",
    name: "Clara Saúde",
    initials: "CS",
    sector: "Saúde digital",
    city: "Porto Alegre, RS",
    color: "blue",
    index: null,
    dimensions: [],
    flags: 0,
    state: "EM_TRIAGEM",
    date: "2026-11-03",
  },
];
export const dimensionNames = [
  "Técnica",
  "Infraestrutura e produção",
  "Comercial e mercado",
  "Financeira e negócios",
];
export const stateNames = {
  PUBLICADA: "Publicada",
  EM_REVISAO: "Em revisão",
  EM_AUDITORIA: "Em auditoria",
  EM_TRIAGEM: "Em triagem",
  CONCLUIDA: "Concluída",
  SUBSTITUIDA: "Substituída",
  REPROVADA_TRIAGEM: "Reprovada na triagem",
};

export function published(items) {
  return items.filter((startup) => {
    const approval = startup.disecPublished || startup.disecApproved;

    return (
      approval != null &&
      approval.evaluationId != null &&
      approval.publishedAt != null &&
      Number.isFinite(new Date(approval.publishedAt).getTime()) &&
      approval.result?.complete === true &&
      typeof approval.result?.final === "number" &&
      Number.isFinite(approval.result.final) && approval.result.final >= 0 && approval.result.final <= 100
    );
  });
}

export function filterStartups(
  items,
  query = "",
  sector = "Todos os setores",
  range = "Todas as faixas",
) {
  const q = query.toLocaleLowerCase("pt-BR");
  return items.filter(
    (s) =>
      (s.name + " " + s.sector + " " + s.city)
        .toLocaleLowerCase("pt-BR")
        .includes(q) &&
      (sector === "Todos os setores" || s.sector === sector) &&
      (range === "Todas as faixas" ||
        (s.index !== null && s.maturity === range)),
  );
}
export function dateBR(date) {
  if (!date || !["string", "object"].includes(typeof date)) return "—";
  const calendar = typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date);
  const value = new Date(calendar ? date + "T12:00:00" : date);
  if (!Number.isFinite(value.getTime())) return "—";
  if (calendar && (value.getFullYear() !== Number(date.slice(0,4)) || value.getMonth()+1 !== Number(date.slice(5,7)) || value.getDate() !== Number(date.slice(8,10)))) return "—";
  return value.toLocaleDateString("pt-BR");
}
export const criteria = [
  [
    "Técnica",
    "Validação tecnológica",
    "Propriedade intelectual",
    "Arquitetura da solução",
    "Segurança do produto",
    "Qualidade técnica",
    "Integrações",
    "Escalabilidade",
    "Roadmap tecnológico",
  ],
  [
    "Infraestrutura e produção",
    "Capacidade produtiva",
    "Controle de qualidade",
    "Rastreabilidade",
    "Gestão de fornecedores",
    "Infraestrutura operacional",
    "Continuidade",
    "Processos documentados",
    "Conformidade regulatória",
  ],
  [
    "Comercial e mercado",
    "Validação de mercado",
    "Proposta de valor",
    "Segmentação",
    "Concorrência",
    "Canais comerciais",
    "Aquisição de clientes",
    "Retenção",
    "Parcerias",
    "Estratégia de expansão",
  ],
  [
    "Financeira e negócios",
    "Modelo de receita",
    "Gestão de caixa",
    "Projeções financeiras",
    "Estrutura de custos",
    "Governança",
    "Planejamento estratégico",
    "Gestão de riscos",
    "Sustentabilidade do negócio",
  ],
];

// Faixas e índices de fixtures são recebidos do servidor; não recalcular na interface.
