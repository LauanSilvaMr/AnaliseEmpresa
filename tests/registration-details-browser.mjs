// Regressão: uma atualização autorizada da sessão não cancela a consulta do cadastro aprovado.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright";
import { testRuntime } from "./v2-test-runtime.mjs";
import { sharedPublicationFixture } from "./shared-publication-fixture.mjs";
import { artifactPath } from "./artifacts.mjs";
import { revealVerificationCode } from "../server/delivery-secrets.mjs";
const ctx = await testRuntime(process.argv[2]);
let browser;
try {
  const email = "detail." + randomUUID().replaceAll("-", "") + "@adtis.org.br",
    profile = {
      email,
      name: "Cadastro de regressão",
      phone: "85999990000",
      organization:
        "Instituição de teste <img src=x onerror=window.__registrationXss=1>",
      purpose: "Homologação de cadastro institucional",
    };
  const publication = await sharedPublicationFixture(ctx, {
    title: "Cadastro publicado de regressão",
    sections: [
      {
        id: "main",
        title: "Dados",
        questions: [
          { id: "name", type: "short", label: "Nome", required: true },
        ],
      },
    ],
  });
  const started = (
    await ctx.request("/captacao/register", {
      method: "POST",
      body: { ...profile, slug: publication.slug },
      expected: 202,
    })
  ).json;
  const token = started.continuationToken,
    row = (
      await ctx.root.query(
        "SELECT a.digest,s.verification_ciphertext FROM identity.access_token a JOIN identity.delivery_secret s ON s.digest=a.digest WHERE a.login=$1",
        [email],
      )
    ).rows[0];
  const code = revealVerificationCode(
    { digest: row.digest, verificationCiphertext: row.verification_ciphertext },
    process.env.ADTIS_DELIVERY_KEY,
  );
  await ctx.request("/identity/verify-email", {
    method: "POST",
    body: { token, email, code },
    expected: 200,
  });
  await ctx.request("/identity/accept", {
    method: "POST",
    body: {
      token,
      name: profile.name,
      password: "Synthetic-detail-password-12345",
      passwordConfirmation: "Synthetic-detail-password-12345",
      termsAccepted: true,
      privacyAcknowledged: true,
    },
    expected: 201,
  });
  const admin = await ctx.session("lsnADMIN");
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
  });
  await context.route("https://fonts.googleapis.com/**", (r) => r.abort());
  await context.route("https://fonts.gstatic.com/**", (r) => r.abort());
  await context.addCookies([
    {
      name: "adtis_session",
      value: admin.cookie.split("=")[1],
      url: ctx.origin,
    },
  ]);
  const page = await context.newPage(),
    events = [];
  page.on("pageerror", (e) => events.push({ error: e.message }));
  page.on("response", (r) => {
    if (r.url().includes("/api/identity/registrations"))
      events.push({ path: new URL(r.url()).pathname, status: r.status() });
  });
  await page.goto(ctx.origin);
  await page.waitForFunction(() => window.ADTIS_BRIDGE_STATUS === "ready");
  await page
    .getByRole("link", { name: "Gestão de Pessoas", exact: true })
    .click();
  const people = page.frameLocator("#adtis-superadmin-frame");
  await people.getByRole("tab", { name: /Solicitações/ }).click();
  const item = people
    .locator("#pageRequests .request-person-card")
    .filter({ hasText: email });
  await item.getByRole("button", { name: "Analisar", exact: true }).click();
  const review = people.getByRole("dialog", {
    name: "Aprovar cadastro",
    exact: true,
  });
  await review
    .getByLabel("Justificativa administrativa", { exact: true })
    .fill("Aprovação sintética dos detalhes do cadastro");
  await review
    .getByLabel("Confirme sua senha administrativa", { exact: true })
    .fill("Synthetic-only-password-12345");
  await review
    .getByRole("button", { name: "Aprovar cadastro", exact: true })
    .click();
  await review.waitFor({ state: "hidden" });
  await people.getByRole("button", { name: /^Aprovadas/ }).click();
  await item.getByText("Aprovada", { exact: true }).waitFor();
  for (const width of [1440, 900, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    let release, seen, handled;
    const held = new Promise((r) => (release = r)),
      started = new Promise((r) => (seen = r)),
      completed = new Promise((r) => (handled = r));
    let intercepted = false;
    if (width === 1440)
      await page.route("**/api/identity/registrations", async (route) => {
        if (intercepted) {
          await route.continue();
          return;
        }
        intercepted = true;
        const response = await route.fetch();
        seen();
        await held;
        await route.fulfill({ response });
        handled();
      });
    await item
      .getByRole("button", { name: "Detalhes do cadastro", exact: true })
      .click();
    if (width === 1440) {
      await started;
      try {
        await people.locator("body").evaluate(() => {
          window.__detailSession = window.adtisApiReal.getSession();
          void window.adtisApiReal.refresh();
        });
        await people.locator("body").evaluate(
          () =>
            new Promise((resolve, reject) => {
              const timer = setInterval(() => {
                if (
                  window.ADTIS_BRIDGE_STATUS === "ready" &&
                  window.__detailSession !== window.adtisApiReal.getSession()
                ) {
                  clearInterval(timer);
                  resolve();
                }
              }, 10);
              setTimeout(() => {
                clearInterval(timer);
                reject(Error("session refresh timeout"));
              }, 10000);
            }),
        );
      } finally {
        release();
      }
      await completed;
      await page.unroute("**/api/identity/registrations");
    }

    try {
      await people
        .getByRole("dialog", { name: "Detalhes do cadastro", exact: true })
        .getByText(profile.organization, { exact: true })
        .waitFor({ timeout: 5000 });
    } catch (e) {
      console.log(
        "DIAGNOSTIC",
        JSON.stringify(
          await people
            .locator("body")
            .evaluate(() => ({
              bridge: window.ADTIS_BRIDGE_STATUS,
              title: document.getElementById("editTitle")?.textContent,
              body: document.getElementById("editBody")?.textContent,
              open: document.getElementById("editModal")?.open,
              pageHidden: document.getElementById("pageRequests")?.hidden,
              dialogs: [...document.querySelectorAll("dialog[open]")].map(
                (d) => d.textContent,
              ),
              requests:
                typeof REQUESTS !== "undefined"
                  ? REQUESTS.map((r) => ({
                      id: r.id,
                      status: r.status,
                      real: r._real,
                    }))
                  : null,
            })),
        ),
      );
      console.log("HTTP", JSON.stringify(events));
      throw e;
    }
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    assert.equal(
      await people
        .getByRole("dialog", { name: "Detalhes do cadastro", exact: true })
        .locator('img[src="x"]')
        .count(),
      0,
    );
    await page.screenshot({
      path: artifactPath("registration-details-" + width + ".png"),
      animations: "disabled",
    });
    await people.locator("#closeDialog").click();
  }
  console.log(
    "PASS REGISTRATION_DETAILS_BROWSER: aprovação, atualização concorrente da sessão, dados declarados e três larguras",
  );
} finally {
  await browser?.close();
  await ctx.close();
}
