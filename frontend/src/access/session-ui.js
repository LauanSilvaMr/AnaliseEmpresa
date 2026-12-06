import {profileAllowsDashboard} from './profiles.js';
export {canAccessDashboard, getDashboard} from '../shell/dashboard-registry.js';
// Presentation policy only. API/database authorization remains authoritative.
const roleNames = {
  SUPERADMIN: "Superadmin", ADMIN_DELEGADO: "Administrador", ANALISTA: "Analista",
  GESTOR_STARTUP: "Gestor empresarial", COLABORADOR: "Colaborador",
};
export function accountRoleLabel(session) {
  if (!session) return "Usuário";
  const context = session.activeContext;
  const roles = [...new Set((session.assignments || [])
    .filter(a => !a.revokedAt && (!context || context.type === "NONE" ||
      (a.context === context.type && (context.type !== 'ENTERPRISE' || a.startupId === context.startupId))))
    .map(a => roleNames[a.role]).filter(Boolean))];
  return roles.join(" · ") || ({ ADMIN: "Administrador", ANALISTA: "Analista", REVISOR: "Analista revisora" }[session.actor?.role]) || "Usuário";
}
export function contextLabel(context) {
  return context?.type === "INTERNAL" ? "Área interna" : context?.type === "ENTERPRISE"
    ? "Área empresarial" + (context.startupId ? " · " + context.startupId : "") : "Escolha sua área de trabalho";
}
export const pagePermissions = {
  overview: ["reports.read"], ranking: ["ranking.read"], startups: ["startup.read"], acompanhamento: ["startup.read"],
  triage: ["evaluation.read", "captacao.read"], pending: ["startup.read", "evaluation.read", "workflow.read", "document.read"],
  analyses: ["evaluation.read"], documents: ["document.read"], reports: ["reports.read"],
  data: ["retention.read"], criteria: ["criteria.manage"], audit: ["audit.read"], settings: ["environment.read"],
  people: ["account.read", "invitation.create", "team.manage", "role.grant", "account.sessions.revoke"],
  metodologia: ["methodology.read", "methodology.manage", "criteria.manage"],
  analytics: ["analytics.access", "superadmin.manage"],
  diagnostico: ["captacao.read"],
  supervision: ["superadmin.manage", "role.grant", "evaluation.approve", "evaluation.publish", "captacao.read", "captacao.assign", "captacao.decide", "workflow.read"],
};
export function canOpenPage(session, page) {
  if (!session?.capabilities) return true;
  const dashboard={overview:'visao',analyses:'analises',people:'pessoas',ranking:'ranking',acompanhamento:'acompanhamento',metodologia:'metodologia',analytics:'analytics',diagnostico:'diagnostico'}[page];
  if(dashboard&&!profileAllowsDashboard(session,dashboard))return false;
  if (session.activeContext?.type !== "INTERNAL" || !pagePermissions[page]) return false;
  // Administrative management does not grant unrelated data-reading permissions.
  return pagePermissions[page].some(action =>
    session.capabilities.some(c => c.action === action && c.context === "INTERNAL"));
}
export function firstAvailablePage(session) {
  return ["overview", "analyses", "people", "ranking", "diagnostico", "analytics", "startups", "acompanhamento", "supervision", "documents", "reports", "triage", "pending", "data", "criteria", "audit", "settings"]
    .find(page => canOpenPage(session, page)) || "";
}
export function loginGuidance(code) {
  if (code === "LOGIN_THROTTLED" || code === "RATE_LIMITED") return "Aguarde antes de tentar novamente. Tentativas repetidas podem prolongar o bloqueio temporário.";
  if (code === "INVALID_CREDENTIALS") return "Use o e-mail do convite e a senha própria da ativação. Código de e-mail e palavra-chave temporária não são senhas de entrada. Se ainda não entrar, confirme com o administrador a ativação, a aprovação e a vigência do acesso nesta mesma instância.";
  return "";
}

export function internalDestination(session) {
  const type = session?.activeContext?.type;
  return type === "ENTERPRISE" || type === "NONE" ? "/pages/portal-empresa.html" : null;
}

export function accessChanged(previous, next) {
  if (!previous) return false;
  const context = session => [session.activeContext?.type, session.activeContext?.startupId].join(":");
  if (previous.actor?.id !== next.actor?.id || context(previous) !== context(next)) return true;
  const signature = session => JSON.stringify([
    (session.contexts ?? []).map(context => [context.type, context.startupId].join(":")).sort(),
    (session.assignments ?? []).map(grant => grant.id).sort(),
    (session.capabilities ?? []).map(capability => [
      capability.context, capability.action, capability.scope?.type, capability.scope?.id,
    ].join(":")).sort(),
  ]);
  return signature(previous) !== signature(next);
}
