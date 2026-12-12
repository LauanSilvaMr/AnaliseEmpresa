import {
  dashboardHash,
  resolveDashboardRoute,
} from "../shell/dashboard-registry.js";
export function legacyAdminDestination(search = "") {
  const route = resolveDashboardRoute(
    "/pages/administracao-avancada.html" + search,
  );
  return route ? "/" + dashboardHash(route.id, route) : "/";
}
if (typeof window !== "undefined") {
  const destination = legacyAdminDestination(window.location.search);
  // Old embedded links and direct bookmarks converge on the same authorized host.
  try {
    window.top.location.replace(destination);
  } catch {
    window.location.replace(destination);
  }
}
