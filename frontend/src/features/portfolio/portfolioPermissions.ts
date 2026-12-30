import type { AuthSession } from '../../types/session';
import type { PortfolioTabDescriptor, PortfolioTabGroupName, PortfolioTabId } from './types';

interface TabDefinition {
  readonly id: PortfolioTabId;
  readonly label: string;
  readonly group: PortfolioTabGroupName;
  readonly permission: string;
}

const TAB_DEFINITIONS: readonly TabDefinition[] = [
  { id: 'resumo', label: 'Resumo 360°', group: 'Visão 360°', permission: 'startup.read' },
  { id: 'inteligencia', label: 'Inteligência & TRL', group: 'Visão 360°', permission: 'evaluation.read' },
  { id: 'avaliacoes', label: 'Avaliações DISEC', group: 'Diagnóstico', permission: 'evaluation.read' },
  { id: 'comparativo', label: 'Comparativo DISEC', group: 'Diagnóstico', permission: 'evaluation.read' },
  { id: 'plano', label: 'Plano individual', group: 'Execução', permission: 'workflow.read' },
  { id: 'jornada', label: 'Atividades & Metas', group: 'Execução', permission: 'workflow.read' },
  { id: 'projetos', label: 'Oportunidades & Parcerias', group: 'Execução', permission: 'workflow.read' },
  { id: 'documentos', label: 'Documentos', group: 'Execução', permission: 'document.read' },
  { id: 'evidencias', label: 'Evidências', group: 'Execução', permission: 'document.read' },
  { id: 'mensagens', label: 'Mensagens', group: 'Relacionamento', permission: 'workflow.read' },
  { id: 'relacionamento', label: 'Reuniões & Mentorias', group: 'Relacionamento', permission: 'workflow.read' },
  { id: 'engajamento', label: 'Engajamento', group: 'Relacionamento', permission: 'workflow.read' },
  { id: 'anotacoes', label: 'Anotações internas', group: 'Relacionamento', permission: 'workflow.read' },
  { id: 'gestao', label: 'Contexto & Responsável', group: 'Governança', permission: 'startup.read' },
  { id: 'pendencias', label: 'Pendências & Alertas', group: 'Governança', permission: 'workflow.read' },
  { id: 'historico', label: 'Linha do tempo', group: 'Governança', permission: 'workflow.read' },
  { id: 'relatorios', label: 'Relatórios', group: 'Governança', permission: 'reports.read' },
];

export const PORTFOLIO_TAB_GROUPS: readonly PortfolioTabGroupName[] = [
  'Visão 360°',
  'Diagnóstico',
  'Execução',
  'Relacionamento',
  'Governança',
];

/**
 * Presentation-only check for startup-scoped internal capabilities.
 * Mirrors backend PostgreSQL RLS scope rules without replacing server enforcement.
 */
export function canCompanyAction(
  session: AuthSession | null | undefined,
  action: string,
  startupId?: string | null,
): boolean {
  if (!session || session.activeContext?.type !== 'INTERNAL') {
    return false;
  }
  const caps = session.capabilities ?? [];
  return caps.some(
    (c) =>
      c.context === 'INTERNAL' &&
      c.action === action &&
      (c.scope?.type === 'GLOBAL' || (startupId ? c.scope?.id === startupId : true)),
  );
}

export function buildCompanyTabs(
  session: AuthSession | null | undefined,
  startupId?: string | null,
): readonly PortfolioTabDescriptor[] {
  return TAB_DEFINITIONS.map((tab) => ({
    ...tab,
    enabled:
      tab.id === 'inteligencia'
        ? canCompanyAction(session, 'workflow.read', startupId) ||
          canCompanyAction(session, 'evaluation.read', startupId)
        : canCompanyAction(session, tab.permission, startupId),
  }));
}

export function groupForPortfolioTab(tabId: PortfolioTabId): PortfolioTabGroupName {
  return TAB_DEFINITIONS.find((t) => t.id === tabId)?.group ?? 'Visão 360°';
}
