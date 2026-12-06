import type { ComponentType } from "react";
import type { AdminPageProps } from "./shared";
export type { AdminPageProps } from "./shared";
export const ADMIN_PAGE_LOADERS = {
  audit: () => import("./AuditSecurityPage"),
  health: () => import("./OperationalHealthPage"),
  institution: () => import("./InstitutionPage"),
  approvals: () => import("./ApprovalsPage"),
  reports: () => import("./OfficialReportsPage"),
  mailboxes: () => import("./InstitutionalMailboxPage"),
  client_portals: () => import("./ClientPortalsPage"),
  email_center: () => import("./EmailDeliveryPage"),
  bulk_import: () => import("./BulkImportPage"),
  integrations: () => import("./IntegrationsPage"),
  scheduler: () => import("./AutomationPage"),
  sla_benchmark: () => import("./SlaBenchmarkPage"),
  webhooks: () => import("./WebhooksPage"),
  inspect: () => import("./ApiInspectionPage"),
} satisfies Record<
  string,
  () => Promise<{ default: ComponentType<AdminPageProps> }>
>;
export type AdminModuleId = keyof typeof ADMIN_PAGE_LOADERS;
