// Canonical action names. SQL and documentation are checked against this file.
import catalog from "./permissions.json" with { type: "json" };
export const permissions = Object.freeze(
  Object.fromEntries(catalog.map((p) => [p.action, Object.freeze(p)])),
);
export const roles = Object.freeze({
  SUPERADMIN: "ADMIN",
  ADMIN_DELEGADO: "USUARIO",
  ANALISTA: "ANALISTA",
  GESTOR_STARTUP: "USUARIO",
  COLABORADOR: "USUARIO",
});
/**
 * Perfis que podem ser concedidos na Gestão de Pessoas: Superadmin (acesso total) e Analista (opera a
 * Central de Análises, triagem, cadastro e liberação de empresas; sem Gestão de Pessoas, Análise de
 * Acessos, aprovação/publicação de notas nem edição da metodologia). ADMIN_DELEGADO, GESTOR_STARTUP e
 * COLABORADOR continuam abaixo apenas para ler concessões históricas.
 */
export const GRANTABLE_ROLES = Object.freeze(["SUPERADMIN", "ANALISTA"]);
export const roleActions = Object.freeze({
  SUPERADMIN: Object.keys(permissions),
  ADMIN_DELEGADO: [],
  // Analista operacional: nenhuma permissão crítica (aprovar/publicar nota, decidir captação, metodologia).
  ANALISTA: [
    "startup.read",
    "startup.create",
    "startup.analysis.create",
    "startup.profile.write",
    "captacao.read",
    "captacao.triage",
    "evaluation.reopen",
    "evaluation.read",
    "evaluation.triage",
    "evaluation.edit",
    "evaluation.flag",
    "evaluation.comment",
    "evaluation.disec.edit",
    "evaluation.submit_review",
    "evaluation.review",
    "evaluation.create",
    "criteria.read",
    "methodology.read",
    "registry.lookup",
    "ranking.read",
    "reports.read",
    "document.read",
    "document.request",
    "document.review",
    "workflow.read",
    "workflow.manage",
    "questionnaire.read",
  ],
  GESTOR_STARTUP: Object.keys(permissions).filter((a) =>
    a.startsWith("enterprise."),
  ),
  COLABORADOR: ["enterprise.workflow.read", "enterprise.workflow.write", "enterprise.fields.read", "enterprise.fields.write"],
});
export function assertAction(action) {
  if (!permissions[action]) throw new Error("UNKNOWN_PERMISSION");
  return permissions[action];
}
export function scopeContains(parent, child) {
  return (
    parent.type === "GLOBAL" ||
    (child.type === "STARTUP" && parent.id === child.id)
  );
}
// Pure subset check; live ancestry, membership, expiry and actor checks also run in SQL.
export function canDelegate(parent, child, now = Date.now()) {
  return !!(
    parent &&
    child &&
    parent.active &&
    parent.expiresAt > now &&
    child.expiresAt > now &&
    child.expiresAt <= parent.expiresAt &&
    parent.depth < 8 &&
    parent.context === child.context &&
    scopeContains(parent.scope, child.scope) &&
    child.actions.every(
      (a) => permissions[a]?.delegable && parent.actions.includes(a),
    ) &&
    child.role !== "SUPERADMIN" &&
    (parent.role !== "GESTOR_STARTUP" || child.role === "COLABORADOR") &&
    parent.role !== "COLABORADOR"
  );
}
export function hasCapability(
  session,
  action,
  startupId,
  context = "INTERNAL",
) {
  return (
    session?.capabilities?.some(
      (c) =>
        c.action === action &&
        c.context === context &&
        (c.scope.type === "GLOBAL" || c.scope.id === startupId),
    ) || false
  );
}
