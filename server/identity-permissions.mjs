import { insist } from "./domain.mjs";
export const PERMISSIONS = [
  "accounts.manage",
  "questionnaires.manage",
  "submissions.review",
  "ranking.read",
  "portal.read",
  "portal.write",
  "questionnaires.submit",
];
export const ROLES = [
  "SUPERADMIN",
  "ADMIN",
  "ANALYST",
  "MANAGER",
  "COLLABORATOR",
];
export function hasPermission(actor, action) {
  return (
    !!actor &&
    (actor.accessRole === "SUPERADMIN" || actor.permissions?.includes(action))
  );
}
export function legacyIdentityActor(actor) {
  return actor?.role === "ADMIN"
    ? {
        ...actor,
        accessRole: "SUPERADMIN",
        permissions: ["*"],
        organizationIds: [],
      }
    : null;
}
export function validateDelegation(actor, next, previous = null) {
  insist(
    hasPermission(actor, "accounts.manage"),
    403,
    "FORBIDDEN",
    "Sem permissão para gerir contas.",
  );
  insist(
    ROLES.includes(next.accessRole) &&
      Array.isArray(next.permissions) &&
      next.permissions.every(
        (p) =>
          PERMISSIONS.includes(p) ||
          (p === "*" &&
            next.accessRole === "SUPERADMIN" &&
            actor.accessRole === "SUPERADMIN"),
      ) &&
      Array.isArray(next.organizationIds),
    422,
    "INVALID_ACCOUNT",
    "Perfil ou permissões inválidos.",
  );
  if (actor.accessRole === "SUPERADMIN") return;
  insist(
    previous?.accessRole !== "SUPERADMIN" &&
      next.accessRole !== "SUPERADMIN" &&
      previous?.id !== actor.id,
    403,
    "FORBIDDEN",
    "Conta protegida.",
  );
  insist(
    next.organizationIds.length > 0 &&
      next.permissions.every((p) => hasPermission(actor, p)) &&
      next.organizationIds.every((id) => actor.organizationIds?.includes(id)) &&
      (!previous ||
        previous.organizationIds?.every((id) =>
          actor.organizationIds?.includes(id),
        )),
    403,
    "FORBIDDEN",
    "Permissões ou empresas fora do seu escopo.",
  );
}
