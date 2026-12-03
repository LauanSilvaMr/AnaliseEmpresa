export type ShellViewId =
  | 'visao'
  | 'analises'
  | 'pessoas'
  | 'acompanhamento'
  | 'ranking'
  | 'metodologia'
  | 'laboratorio'
  | 'administracao';

export type PagePermissionKey =
  | 'overview'
  | 'ranking'
  | 'startups'
  | 'acompanhamento'
  | 'triage'
  | 'pending'
  | 'analyses'
  | 'documents'
  | 'reports'
  | 'data'
  | 'criteria'
  | 'audit'
  | 'settings'
  | 'people'
  | 'campaigns'
  | 'supervision';

export type AdminAreaId =
  | 'methods'
  | 'audit'
  | 'health'
  | 'integrations'
  | 'mailboxes'
  | 'institution'
  | 'reports'
  | 'child';

export interface NavigationItem {
  readonly view: ShellViewId;
  readonly label: string;
  readonly href: string;
  readonly title: string;
  readonly active: boolean;
  readonly hidden: boolean;
}

export interface SidebarState {
  readonly collapsed: boolean;
  readonly activeView: ShellViewId;
  readonly authorizedViews: readonly ShellViewId[];
}
