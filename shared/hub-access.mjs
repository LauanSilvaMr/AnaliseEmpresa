// Presentation policy. Server capabilities and PostgreSQL remain authoritative.
export const hubCapabilities = {
  global_analytics: "superadmin.manage",
  child_diagnostics: "captacao.read",
  people_governance: "account.read",
  admin_disec: "superadmin.manage",
};
export function hasInternalCapability(session, action) {
  if (!session?.actor && !session?.capabilities) return false;
  if (Array.isArray(session?.capabilities))
    return (
      session.activeContext?.type === "INTERNAL" &&
      session.capabilities.some(
        (c) =>
          c.context === "INTERNAL" &&
          c.action === action,
      )
    );
  return session?.actor?.role === "ADMIN";
}
export function canOpenHub(session, tab) {
  return Boolean(
    hubCapabilities[tab] &&
    hasInternalCapability(session, hubCapabilities[tab]),
  );
}
