export type AdtisViewId =
  | 'visao'
  | 'analises'
  | 'pessoas'
  | 'ranking'
  | 'acompanhamento'
  | 'diagnostico'
  | 'analytics'
  | 'administracao';

export type AnalyticsSubTabId =
  | 'global_analytics'
  | 'child_diagnostics'
  | 'people_governance'
  | 'admin_disec';

export interface NavigationRouteContract {
  id: AdtisViewId;
  title: string;
  hash: string;
  section: 'PRINCIPAL' | 'INTELIGENCIA' | 'ADMINISTRACAO';
  module:
    | 'overview'
    | 'analyses'
    | 'people'
    | 'ranking'
    | 'acompanhamento'
    | 'diagnostico'
    | 'analytics'
    | 'administracao';
  order: number;
  context: 'INTERNAL';
  requiredCapability: string | null;
}

export interface HorizontalTabContract {
  id: AnalyticsSubTabId;
  parentView: AdtisViewId;
  title: string;
  order: number;
  requiredCapability: string;
}

/**
 * Fonte única da verdade para a sidebar institucional do ADTIS.
 * Todos os módulos internos compartilham estas 8 rotas agrupadas em seções não-colapsáveis;
 * sub-visões internas dos módulos utilizam abas horizontais.
 */
export const INSTITUTIONAL_SIDEBAR_ROUTES: NavigationRouteContract[] = [
  {
    id: 'visao',
    title: 'Visão Geral',
    hash: '#visao-geral',
    section: 'PRINCIPAL',
    module: 'overview',
    order: 1,
    context: 'INTERNAL',
    requiredCapability: null,
  },
  {
    id: 'analises',
    title: 'Central de Análise',
    hash: '#central-analise',
    section: 'PRINCIPAL',
    module: 'analyses',
    order: 2,
    context: 'INTERNAL',
    requiredCapability: 'evaluation.read',
  },
  {
    id: 'pessoas',
    title: 'Gestão de Pessoas',
    hash: '#gestao-de-pessoas',
    section: 'PRINCIPAL',
    module: 'people',
    order: 3,
    context: 'INTERNAL',
    requiredCapability: 'identity.manage',
  },
  {
    id: 'ranking',
    title: 'Ranking Geral',
    hash: '#ranking-geral',
    section: 'PRINCIPAL',
    module: 'ranking',
    order: 4,
    context: 'INTERNAL',
    requiredCapability: 'ranking.read',
  },
  {
    id: 'acompanhamento',
    title: 'Acompanhamento 360°',
    hash: '#acompanhamento-empresarial',
    section: 'PRINCIPAL',
    module: 'acompanhamento',
    order: 5,
    context: 'INTERNAL',
    requiredCapability: 'startup.read',
  },
  {
    id: 'diagnostico',
    title: 'Diagnóstico & Oportunidades',
    hash: '#diagnostico-empresarial',
    section: 'PRINCIPAL',
    module: 'diagnostico',
    order: 6,
    context: 'INTERNAL',
    requiredCapability: 'captacao.read',
  },
  {
    id: 'analytics',
    title: 'Web Analytics · ADTIS V4',
    hash: '#web-analytics',
    section: 'INTELIGENCIA',
    module: 'analytics',
    order: 7,
    context: 'INTERNAL',
    requiredCapability: 'superadmin.manage',
  },
  {
    id: 'administracao',
    title: 'Administração & DISEC',
    hash: '#administracao-disec',
    section: 'ADMINISTRACAO',
    module: 'administracao',
    order: 8,
    context: 'INTERNAL',
    requiredCapability: 'superadmin.manage',
  },
];

export const ANALYTICS_HORIZONTAL_TABS: HorizontalTabContract[] = [
  {
    id: 'global_analytics',
    parentView: 'analytics',
    title: 'Web Analytics Global',
    order: 1,
    requiredCapability: 'superadmin.manage',
  },
  {
    id: 'child_diagnostics',
    parentView: 'analytics',
    title: 'Diagnóstico Empresarial (Sistema Filho)',
    order: 2,
    requiredCapability: 'captacao.read',
  },
  {
    id: 'people_governance',
    parentView: 'analytics',
    title: 'Gestão de Pessoas & Convites',
    order: 3,
    requiredCapability: 'superadmin.manage',
  },
  {
    id: 'admin_disec',
    parentView: 'analytics',
    title: 'Administração & DISEC',
    order: 4,
    requiredCapability: 'superadmin.manage',
  },
];
