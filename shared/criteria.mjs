/**
 * GUIA DE LEITURA — shared/criteria.mjs
 * Função: Catálogo inicial e validação dos critérios da avaliação legada.
 * Efeitos: Fornece nomes, dimensões e estrutura permitida ao servidor e à interface.
 * Manutenção: Catálogo legado deve ser versionado pelo fluxo próprio. Não é o editor da metodologia
 *   DISEC.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
export const dimensionNames = [
  "Técnica",
  "Infraestrutura e produção",
  "Comercial e mercado",
  "Financeira e negócios",
];
export const defaultCriteria = [
  {
    criterion: 1,
    dimension: 0,
    name: "Validação tecnológica",
    description: "",
  },
  {
    criterion: 2,
    dimension: 0,
    name: "Propriedade intelectual",
    description: "",
  },
  {
    criterion: 3,
    dimension: 0,
    name: "Arquitetura da solução",
    description: "",
  },
  { criterion: 4, dimension: 0, name: "Segurança do produto", description: "" },
  { criterion: 5, dimension: 0, name: "Qualidade técnica", description: "" },
  { criterion: 6, dimension: 0, name: "Integrações", description: "" },
  { criterion: 7, dimension: 0, name: "Escalabilidade", description: "" },
  { criterion: 8, dimension: 0, name: "Roadmap tecnológico", description: "" },
  { criterion: 9, dimension: 1, name: "Capacidade produtiva", description: "" },
  {
    criterion: 10,
    dimension: 1,
    name: "Controle de qualidade",
    description: "",
  },
  { criterion: 11, dimension: 1, name: "Rastreabilidade", description: "" },
  {
    criterion: 12,
    dimension: 1,
    name: "Gestão de fornecedores",
    description: "",
  },
  {
    criterion: 13,
    dimension: 1,
    name: "Infraestrutura operacional",
    description: "",
  },
  { criterion: 14, dimension: 1, name: "Continuidade", description: "" },
  {
    criterion: 15,
    dimension: 1,
    name: "Processos documentados",
    description: "",
  },
  {
    criterion: 16,
    dimension: 1,
    name: "Conformidade regulatória",
    description: "",
  },
  {
    criterion: 17,
    dimension: 2,
    name: "Validação de mercado",
    description: "",
  },
  { criterion: 18, dimension: 2, name: "Proposta de valor", description: "" },
  { criterion: 19, dimension: 2, name: "Segmentação", description: "" },
  { criterion: 20, dimension: 2, name: "Concorrência", description: "" },
  { criterion: 21, dimension: 2, name: "Canais comerciais", description: "" },
  {
    criterion: 22,
    dimension: 2,
    name: "Aquisição de clientes",
    description: "",
  },
  { criterion: 23, dimension: 2, name: "Retenção", description: "" },
  { criterion: 24, dimension: 2, name: "Parcerias", description: "" },
  {
    criterion: 25,
    dimension: 2,
    name: "Estratégia de expansão",
    description: "",
  },
  { criterion: 26, dimension: 3, name: "Modelo de receita", description: "" },
  { criterion: 27, dimension: 3, name: "Gestão de caixa", description: "" },
  {
    criterion: 28,
    dimension: 3,
    name: "Projeções financeiras",
    description: "",
  },
  { criterion: 29, dimension: 3, name: "Estrutura de custos", description: "" },
  { criterion: 30, dimension: 3, name: "Governança", description: "" },
  {
    criterion: 31,
    dimension: 3,
    name: "Planejamento estratégico",
    description: "",
  },
  { criterion: 32, dimension: 3, name: "Gestão de riscos", description: "" },
  {
    criterion: 33,
    dimension: 3,
    name: "Sustentabilidade do negócio",
    description: "",
  },
];
export function validateCriteria(items) {
  if (!Array.isArray(items) || items.length < 4 || items.length > 200)
    throw Error(
      "Mantenha entre 4 e 200 critérios, com ao menos um por dimensão.",
    );
  const ids = new Set(),
    names = new Set();
  const clean = items.map((c) => {
    if (
      !c ||
      Object.keys(c).some(
        (k) => !["criterion", "dimension", "name", "description"].includes(k),
      ) ||
      !Number.isInteger(c.criterion) ||
      c.criterion < 1 ||
      c.criterion > 1000 ||
      ids.has(c.criterion) ||
      !Number.isInteger(c.dimension) ||
      c.dimension < 0 ||
      c.dimension > 3 ||
      typeof c.name !== "string" ||
      c.name.trim().length < 3 ||
      c.name.trim().length > 120 ||
      typeof c.description !== "string" ||
      c.description.trim().length > 1000
    )
      throw Error(
        "Revise os critérios: código único, dimensão válida, nome de 3 a 120 caracteres e descrição de até 1000.",
      );
    ids.add(c.criterion);
    const key = c.name.trim().toLocaleLowerCase("pt-BR");
    if (names.has(key))
      throw Error("Os nomes dos critérios não podem se repetir.");
    names.add(key);
    return { ...c, name: c.name.trim(), description: c.description.trim() };
  });
  if (dimensionNames.some((_, i) => !clean.some((c) => c.dimension === i)))
    throw Error("Cada dimensão precisa de pelo menos um critério.");
  return clean;
}
