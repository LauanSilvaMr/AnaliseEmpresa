/** Compatibility consumer of the canonical registry; no second module catalog. */
import { DASHBOARDS, GROUPS, canAccessDashboard } from '../frontend/src/shell/dashboard-registry.js';
export function buildDashboardNavigation({ canOpenPage, session }) {
  return GROUPS.map(group => [group.title, DASHBOARDS.filter(d =>
    d.group === group.id && (d.protected ? canOpenPage(session, d.page) : canAccessDashboard(session, d.id))
  ).map(d => d.id)]).filter(([, ids]) => ids.length);
}
