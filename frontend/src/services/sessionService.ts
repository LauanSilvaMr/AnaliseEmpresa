import type { PagePermissionKey } from '../types/navigation';
import type { AuthSession } from '../types/session';
import { requestJson } from './apiClient';

/**
 * Presentation-only mapping mirrored from `frontend/src/access/session-ui.js`.
 * Backend authorization remains authoritative for every endpoint and mutation.
 */
const ROLE_LABELS: Readonly<Record<string, string>> = {
  SUPERADMIN: 'Superadmin',
  ADMIN_DELEGADO: 'Administrador',
  ANALISTA: 'Analista',
  GESTOR_STARTUP: 'Gestor empresarial',
  COLABORADOR: 'Colaborador',
};

const LEGACY_ACTOR_ROLE_LABELS: Readonly<Record<string, string>> = {
  ADMIN: 'Administrador',
  ANALISTA: 'Analista',
  REVISOR: 'Analista revisora',
};

export const PAGE_PERMISSIONS: Readonly<Record<PagePermissionKey, readonly string[]>> = {
  overview: ['reports.read'],
  ranking: ['ranking.read'],
  startups: ['startup.read'],
  acompanhamento: ['startup.read'],
  triage: ['evaluation.read', 'captacao.read'],
  pending: ['startup.read', 'evaluation.read', 'workflow.read', 'document.read'],
  analyses: ['evaluation.read'],
  documents: ['document.read'],
  reports: ['reports.read'],
  data: ['retention.read'],
  criteria: ['criteria.manage'],
  audit: ['audit.read'],
  settings: ['environment.read'],
  people: [
    'account.read',
    'invitation.create',
    'team.manage',
    'role.grant',
    'account.sessions.revoke',
  ],
  campaigns: ['questionnaire.manage', 'questionnaire.publish'],
  supervision: [
    'superadmin.manage',
    'role.grant',
    'evaluation.approve',
    'evaluation.publish',
    'captacao.read',
    'captacao.assign',
    'captacao.decide',
    'workflow.read',
  ],
};

/**
 * Checks whether the session holds an internal capability for presentation visibility.
 */
export function hasInternalCapability(
  session: AuthSession | null | undefined,
  action: string,
  requireGlobalScope = false,
): boolean {
  if (!session || session.activeContext?.type !== 'INTERNAL') {
    return false;
  }
  return (session.capabilities ?? []).some(
    (capability) =>
      capability.context === 'INTERNAL' &&
      capability.action === action &&
      (!requireGlobalScope || capability.scope?.type === 'GLOBAL'),
  );
}

/**
 * Presentation-only visibility check matching `frontend/src/access/session-ui.js`.
 */
export function canOpenInternalPage(
  session: AuthSession | null | undefined,
  page: PagePermissionKey,
): boolean {
  if (!session) {
    return false;
  }
  if (!session.capabilities) {
    return true;
  }
  if (session.activeContext?.type !== 'INTERNAL') {
    return false;
  }
  const required = PAGE_PERMISSIONS[page] ?? [];
  return required.some((action) => hasInternalCapability(session, action));
}

/**
 * Formats display role labels for the active session context.
 */
export function getActiveRoleLabels(session: AuthSession | null | undefined): string {
  if (!session) {
    return 'Usuário';
  }
  const context = session.activeContext;
  const labels = new Set<string>();

  for (const assignment of session.assignments ?? []) {
    if (assignment.revokedAt) {
      continue;
    }
    const matchesContext =
      !context ||
      context.type === 'NONE' ||
      (assignment.context === context.type &&
        (context.type !== 'ENTERPRISE' || assignment.startupId === context.startupId));

    if (!matchesContext) {
      continue;
    }
    const label = ROLE_LABELS[assignment.role];
    if (label) {
      labels.add(label);
    }
  }

  if (labels.size > 0) {
    return [...labels].join(' · ');
  }

  const actorRole = session.actor?.role;
  return (actorRole && LEGACY_ACTOR_ROLE_LABELS[actorRole]) || 'Usuário';
}

/**
 * Retrieves the authenticated session directly from `/api/session`.
 */
export async function fetchCurrentSession(signal?: AbortSignal): Promise<AuthSession> {
  return requestJson<AuthSession>('/api/session', signal ? { signal } : {});
}
