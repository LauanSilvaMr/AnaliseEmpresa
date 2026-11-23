/** The 17 visual sections from the approved Acompanhamento Empresarial 360°.
 * Only mark a section operable when it has a corresponding authenticated backend.
 * Backend authorization is still enforced by PostgreSQL and the API.
 */
const sections = [
  ['resumo','Resumo 360°','startup.read','profile'],
  ['inteligencia','Inteligência','evaluation.read','evaluations'],
  ['comparativo','Comparativo DISEC','evaluation.read','evaluations'],
  ['evidencias','Evidências','document.read','documents'],
  ['mensagens','Mensagens','workflow.read','messages'],
  ['gestao','Estados e responsável','startup.read','profile'],
  ['plano','Plano de desenvolvimento','workflow.read','plans'],
  ['historico','Histórico','workflow.read','timeline'],
  ['avaliacoes','Avaliações DISEC','evaluation.read','evaluations'],
  ['jornada','Jornada e atividades','workflow.read','timeline'],
  ['documentos','Documentos','document.read','documents'],
  ['relacionamento','Relacionamento','workflow.read','interactions'],
  ['engajamento','Engajamento','workflow.read','engagement'],
  ['projetos','Oportunidades','workflow.read','opportunities'],
  ['pendencias','Pendências','workflow.read','tasks'],
  ['anotacoes','Anotações','workflow.read','interactions'],
  ['relatorios','Relatórios','reports.read','reports'],
];

export function portfolioTabs(permissions) {
  const rights = permissions instanceof Set ? permissions : new Set(permissions || []);
  return sections.map(([id,label,permission,kind]) => ({
    id,label,permission,kind,
    enabled: Boolean(permission && rights.has(permission)),
  }));
}
