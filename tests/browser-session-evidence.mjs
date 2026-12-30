import { writeFile } from "node:fs/promises";
import { artifactPath } from "./artifacts.mjs";

const routes = new Set([
  "/api/session", "/api/auth/login", "/api/auth/logout", "/api/auth/reauthenticate",
  "/api/identity/context", "/api/identity/accounts", "/api/identity/registrations",
  "/api/environment/integrations", "/api/portal",
]);

export function observeBrowserSession(page, name) {
  const http = [], pageErrors = [], consoleEvents = {};
  page.on("response", response => {
    const url = new URL(response.url());
    const request = response.request();
    const tracked = routes.has(url.pathname);
    const navigation = request.isNavigationRequest() && (url.pathname === "/" || url.pathname.startsWith("/pages/"));
    if (!tracked && !navigation) return;
    http.push({ method: request.method(), path: url.pathname, status: response.status() });
  });
  page.on("pageerror", error => {
    pageErrors.push({
      name: error.name,
      message: error.message.replace(/https?:\/\/\S+|[\w.+-]+@[\w.-]+|[a-f0-9]{32,}/gi, "[omitido]").slice(0, 200),
    });
  });
  page.on("console", message => {
    const type = message.type();
    consoleEvents[type] = (consoleEvents[type] ?? 0) + 1;
  });
  return async (checkpoint) => {
    const filename = checkpoint ? name + "-" + checkpoint : name;
    if (page.isClosed()) return;
    const state = await page.evaluate(async () => {
      const slot = sessionStorage.getItem("adtis-account-tab-v1");
      const response = await fetch("/api/session", {
        cache: "no-store", headers: { "X-ADTIS-Account": slot ?? "legacy" },
      });
      const session = response.ok ? await response.json() : {};
      return {
        path: location.pathname,
        bridge: window.ADTIS_BRIDGE_STATUS ?? null,
        portal: document.body.dataset.portalState ?? null,
        slot: slot === null || slot === "legacy" ? "legacy" : "selected",
        status: response.status,
        workspace: [...document.querySelectorAll('#adtis-menu [data-adtis-view]')].map(link => {
          const target = document.getElementById(link.hash.slice(1));
          return {
            view: link.dataset.adtisView,
            selected: link.getAttribute("aria-current") === "page",
            hidden: link.hidden,
            panelHidden: target?.hidden ?? null,
          };
        }),
        activeContext: session.activeContext?.type ?? null,
        contexts: (session.contexts ?? []).map(context => context.type),
        roles: (session.assignments ?? []).map(assignment => assignment.role),
        actions: [...new Set((session.capabilities ?? []).map(capability => capability.action))].sort(),
      };
    }).catch(() => ({ path: new URL(page.url()).pathname, unavailable: true }));
    await writeFile(artifactPath(filename + ".json"), JSON.stringify({ state, http, pageErrors, consoleEvents }, null, 2));
    const mask = page.frames().map(frame => frame.locator('input[type="password"], input[autocomplete="one-time-code"]'));
    await page.screenshot({ path: artifactPath(filename + ".png"), animations: "disabled", mask })
      .catch(() => {});
  };
}
