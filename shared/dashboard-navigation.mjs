/**
 * Navigation layout only. Backend and pagePermissions remain authoritative.
 * No dashboard is removed: the approved five pages come first, with existing
 * operational and administrative actions retained in secondary groups.
 */
export function buildDashboardNavigation({ canAction, canOpenPage, session, hasCapabilities, profile }) {
  const allowed = page => canOpenPage(session, page);
  const group = (label, pages) => [label, pages.filter(allowed)];

  const dashboards = [
    ...(canAction("reports.read") ? ["overview"] : []),
    "analyses",
    ...(hasCapabilities ? ["people", "acompanhamento"] : []),
    ...(canAction("ranking.read") ? ["ranking"] : []),
  ];
  const operations = [
    ...(canAction("startup.read") ? ["startups"] : []),
    "triage", "pending", "documents",
    ...(canAction("reports.read") ? ["reports"] : []),
    ...(hasCapabilities && (canAction("questionnaire.manage") || canAction("questionnaire.publish")) ? ["campaigns"] : []),
    ...(hasCapabilities ? ["supervision"] : []),
  ];
  const administration = [
    ...(canAction("retention.read") ? ["data"] : []),
    ...(canAction("criteria.manage") ? ["criteria"] : []),
    ...(canAction("audit.read") ? ["audit"] : []),
    ...(canAction("environment.read") ? ["settings"] : []),
  ];

  return [
    group("DASHBOARDS", dashboards),
    group("OPERAÇÃO", operations),
    ...(profile === "ADMIN" || hasCapabilities ? [group("ADMINISTRAÇÃO", administration)] : []),
  ].filter(([, pages]) => pages.length);
}
