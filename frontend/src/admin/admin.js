// Compatibility exports used by existing consumers; operational pages live in
// the independently routed React modules and the protected methodology page.
export { prepareMethod } from "./methodology-model.js";
export function hasGlobal(session, action) {
  return (
    session?.activeContext?.type === "INTERNAL" &&
    Array.isArray(session.capabilities) &&
    session.capabilities.some(
      (capability) =>
        capability.action === action &&
        capability.context === "INTERNAL" &&
        capability.scope?.type === "GLOBAL",
    )
  );
}
export function reportCompany(search) {
  const values = new URLSearchParams(search).getAll("empresa");
  return values.length === 1 &&
    /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(
      values[0],
    )
    ? values[0].toLowerCase()
    : null;
}
