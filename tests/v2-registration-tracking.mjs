import assert from "node:assert/strict";
import { randomBytes, createHash } from "node:crypto";
import { chromium } from "playwright";
import { artifactPath } from "./artifacts.mjs";
import { testRuntime } from "./v2-test-runtime.mjs";
import { revealVerificationCode } from "../server/delivery-secrets.mjs";
const ctx = await testRuntime(process.argv[2]);
let browser;
const profile = {
  name: "Pessoa sintética",
  phone: "85999990000",
  organization: "Instituição sintética",
  purpose: "Acompanhar solicitação institucional",
};
const password = "Synthetic-tracking-password-12345";
const request = (path, options = {}) => {
  ctx.tick();
  return ctx.request(path, options);
};
const post = (path, body, expected = 200) =>
  request(path, { method: "POST", body, expected });
const status = (token, expected = 200) =>
  post("/identity/registration/status", { token }, expected);
const digest = (token) => createHash("sha256").update(token).digest("hex");
async function begin() {
  const email = "tracking." + randomBytes(8).toString("hex") + "@adtis.org.br";
  const token = (
    await post("/identity/registration/start", { ...profile, email }, 202)
  ).json.continuationToken;
  const row = (
    await ctx.root.query(
      "SELECT s.* FROM identity.delivery_secret s WHERE digest=$1",
      [digest(token)],
    )
  ).rows[0];
  const code = revealVerificationCode(
    { digest: row.digest, verificationCiphertext: row.verification_ciphertext },
    process.env.ADTIS_DELIVERY_KEY,
  );
  return { email, token, code };
}
const verify = (item) =>
  post("/identity/verify-email", {
    token: item.token,
    email: item.email,
    code: item.code,
  });
const complete = (item) =>
  post(
    "/identity/accept",
    {
      token: item.token,
      name: profile.name,
      password,
      passwordConfirmation: password,
      termsAccepted: true,
      privacyAcknowledged: true,
    },
    201,
  );
try {
  const own = await begin();
  await verify(own);
  const accepted = await complete(own);
  const initial = (await status(own.token)).json;
  assert.match(
    (await status(own.token)).response.headers.get("cache-control"),
    /no-store/,
  );
  assert.equal(
    (
      await fetch(ctx.origin + "/api/identity/registration/status", {
        method: "POST",
        headers: {
          origin: "https://foreign.invalid",
          "content-type": "application/json",
        },
        body: JSON.stringify({ token: own.token }),
      })
    ).status,
    403,
  );
  await assert.rejects(
    ctx.api.query("SELECT * FROM identity.registration"),
    /permission denied/,
  );
  await assert.rejects(
    ctx.auth.query("SELECT identity.own_registration_status($1)", [
      digest(own.token),
    ]),
    /permission denied/,
  );
  assert.equal(
    (
      await ctx.root.query(
        "SELECT has_function_privilege('app_worker','identity.own_registration_status(text)','EXECUTE') allowed",
      )
    ).rows[0].allowed,
    false,
  );
  assert.equal(
    (
      await ctx.root.query(
        "SELECT EXISTS(SELECT 1 FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE p.oid='identity.own_registration_status(text)'::regprocedure AND a.grantee=0 AND a.privilege_type='EXECUTE') allowed",
      )
    ).rows[0].allowed,
    false,
  );
  assert.equal(initial.protocol, accepted.json.protocol);
  assert.equal(initial.state, "PENDING_REVIEW");
  assert.deepEqual(Object.keys(initial).sort(), [
    "expiresAt",
    "protocol",
    "requestedAt",
    "reviewedAt",
    "state",
    "verifiedAt",
  ]);
  assert.equal(initial.reviewedAt, null);
  assert.ok(Date.parse(initial.expiresAt) > Date.now());
  assert.doesNotMatch(
    JSON.stringify(initial),
    /Pessoa|adtis\.org|phone|reason|password|digest|ciphertext|verifier|capabilities|u_/,
  );
  const pending = await begin();
  await status(pending.token, 422);
  await verify(pending);
  await status(pending.token, 422);
  const other = await complete(pending);
  assert.notEqual(
    (await status(pending.token)).json.protocol,
    initial.protocol,
  );
  await post(
    "/identity/registration/status",
    { token: own.token, registrationId: other.json.id },
    422,
  );
  const unknown = (await status(randomBytes(32).toString("hex"), 422)).json;
  const decoy = await post(
    "/identity/registration/start",
    { ...profile, email: own.email },
    202,
  );
  assert.equal(
    (await status(decoy.json.continuationToken, 422)).json.code,
    unknown.code,
  );
  for (const token of ["", null, "x".repeat(64), "a".repeat(63)])
    assert.equal((await status(token, 422)).json.code, unknown.code);
  const snapshots = (
    await ctx.root.query(
      "SELECT to_jsonb(r) data FROM identity.registration r WHERE user_id=$1",
      [accepted.json.id],
    )
  ).rows[0].data;
  await status(own.token);
  assert.deepEqual(
    (
      await ctx.root.query(
        "SELECT to_jsonb(r) data FROM identity.registration r WHERE user_id=$1",
        [accepted.json.id],
      )
    ).rows[0].data,
    snapshots,
  );
  // Consumed proof is historical: its short OTP lifetime need not still be current.
  await ctx.root.query(
    "UPDATE identity.email_verification SET created_at=created_at-interval '1 day',verified_at=verified_at-interval '1 day',used_at=used_at-interval '1 day',expires_at=expires_at-interval '1 day' WHERE access_digest=$1",
    [digest(own.token)],
  );
  assert.equal((await status(own.token)).json.state, "PENDING_REVIEW");
  const original = (
    await ctx.root.query(
      "SELECT to_jsonb(a) a,to_jsonb(v) v FROM identity.access_token a JOIN identity.email_verification v ON v.access_digest=a.digest WHERE a.digest=$1",
      [digest(own.token)],
    )
  ).rows[0];
  for (const sql of [
    "UPDATE identity.access_token SET revoked_at=now() WHERE digest=$1",
    "UPDATE identity.access_token SET expires_at=now()-interval '1 second' WHERE digest=$1",
    "UPDATE identity.email_verification SET used_at=NULL WHERE access_digest=$1",
    "UPDATE identity.email_verification SET verified_at=NULL WHERE access_digest=$1",
    "UPDATE identity.email_verification SET revoked_at=now() WHERE access_digest=$1",
    "UPDATE identity.email_verification SET recipient='other@adtis.org.br' WHERE access_digest=$1",
    "UPDATE identity.email_verification SET used_at=expires_at+interval '1 second' WHERE access_digest=$1",
    "UPDATE identity.access_token SET purpose='RECOVERY' WHERE digest=$1",
    "UPDATE identity.access_token SET template=template||'{\"registrationDecoy\":true}'::jsonb WHERE digest=$1",
    "UPDATE identity.access_token SET template=template||'{\"selfRegistration\":false}'::jsonb WHERE digest=$1",
    "UPDATE identity.registration SET consent_at=NULL WHERE access_id=(SELECT id FROM identity.access_token WHERE digest=$1)",
    "UPDATE identity.registration SET user_id=NULL WHERE access_id=(SELECT id FROM identity.access_token WHERE digest=$1)",
    "UPDATE identity.registration SET source='INVITATION' WHERE access_id=(SELECT id FROM identity.access_token WHERE digest=$1)",
    "UPDATE identity.principal SET login='mismatched@adtis.org.br' WHERE user_id=(SELECT user_id FROM identity.access_token WHERE digest=$1)",
  ]) {
    await ctx.root.query("BEGIN");
    try {
      await ctx.root.query(sql, [digest(own.token)]);
      assert.equal(
        (
          await ctx.root.query(
            "SELECT identity.own_registration_status($1) data",
            [digest(own.token)],
          )
        ).rows[0].data,
        null,
      );
    } finally {
      await ctx.root.query("ROLLBACK");
    }
  }
  assert.ok(original.a.consumed_at && original.v.used_at);
  await ctx.root.query(
    "UPDATE identity.access_token SET revoked_at=now() WHERE digest=$1",
    [digest(own.token)],
  );
  await status(own.token, 422);
  await ctx.root.query(
    "UPDATE identity.access_token SET revoked_at=NULL WHERE digest=$1",
    [digest(own.token)],
  );
  await ctx.root.query(
    "UPDATE identity.access_token SET expires_at=now()-interval '1 second' WHERE digest=$1",
    [digest(own.token)],
  );
  await status(own.token, 422);
  await ctx.root.query(
    "UPDATE identity.access_token SET expires_at=$2 WHERE digest=$1",
    [digest(own.token), original.a.expires_at],
  );
  const sa = await ctx.session("lsnADMIN");
  for (const [item, decision] of [
    [own, "APPROVED"],
    [pending, "REJECTED"],
  ]) {
    const r = (
      await ctx.root.query(
        "SELECT id,revision FROM identity.registration WHERE login=$1",
        [item.email],
      )
    ).rows[0];
    await request("/identity/registrations/" + r.id + "/review", {
      method: "POST",
      cookie: sa.cookie,
      body: {
        decision,
        revision: Number(r.revision),
        reason: "Justificativa interna privada e sintética",
      },
      expected: 200,
    });
    const data = (await status(item.token)).json;
    assert.equal(data.state, decision);
    assert.ok(data.reviewedAt);
    assert.doesNotMatch(
      JSON.stringify(data),
      /Justificativa|reason|reviewedBy|reviewed_by/,
    );
  }
  console.log(
    "PASS REGISTRATION_TRACKING_HTTP_SQL: consumed proof, own-only minimal response, consent, expiry, decoy, historical OTP, review states and no mutation",
  );
  browser = await chromium.launch({ headless: true });
  async function fillRegistration(page) {
    const email =
      "tracking.browser." + randomBytes(6).toString("hex") + "@adtis.org.br";
    await page.getByLabel("Nome completo", { exact: true }).fill(profile.name);
    await page
      .getByLabel("Identidade institucional", { exact: true })
      .fill(email);
    await page.getByLabel("Telefone", { exact: true }).fill(profile.phone);
    await page
      .getByLabel("Instituição ou organização", { exact: true })
      .fill(profile.organization);
    await page
      .getByLabel("Finalidade da solicitação", { exact: true })
      .fill(profile.purpose);
    return email;
  }
  async function verifyBrowser(page, email) {
    const row = (
      await ctx.root.query(
        "SELECT a.digest,s.verification_ciphertext FROM identity.access_token a JOIN identity.delivery_secret s ON s.digest=a.digest WHERE a.login=$1 AND a.revoked_at IS NULL",
        [email],
      )
    ).rows[0];
    await page
      .getByLabel("Código de verificação", { exact: true })
      .fill(
        revealVerificationCode(
          {
            digest: row.digest,
            verificationCiphertext: row.verification_ciphertext,
          },
          process.env.ADTIS_DELIVERY_KEY,
        ),
      );
    await page
      .getByRole("button", { name: "Verificar código", exact: true })
      .click();
    await page.getByLabel("Nova senha", { exact: true }).fill(password);
    await page
      .getByLabel("Confirme a nova senha", { exact: true })
      .fill(password);
    await page.getByLabel("Aceito os termos de uso", { exact: true }).check();
    await page
      .getByLabel("Li a política de privacidade", { exact: true })
      .check();
  }
  let resumeLink;
  for (const width of [1440, 390]) {
    ctx.tick();
    const context = await browser.newContext({
        viewport: { width, height: 900 },
      }),
      page = await context.newPage();
    await page.goto(ctx.origin);
    await page
      .getByRole("link", { name: "Acompanhar solicitação", exact: true })
      .waitFor({ timeout: 5000 });
    await page.goto(ctx.origin + "/pages/acesso.html?mode=register");
    const email = await fillRegistration(page);
    await page
      .getByRole("button", { name: "Continuar para verificação", exact: true })
      .click();
    await page.getByLabel("Código de verificação", { exact: true }).waitFor();
    await verifyBrowser(page, email);
    await page
      .getByRole("button", { name: "Confirmar senha", exact: true })
      .click();
    await page
      .getByRole("heading", { name: "Solicitação concluída", exact: true })
      .waitFor();
    resumeLink = await page
      .getByRole("link", { name: "Link de acompanhamento", exact: true })
      .getAttribute("href");
    assert.match(resumeLink, /#solicitacao\/[a-f0-9]{64}$/);
    await page
      .getByRole("button", { name: "Acompanhar solicitação", exact: true })
      .click();
    await page
      .getByRole("heading", { name: "Acompanhe sua solicitação", exact: true })
      .waitFor();
    assert.equal(
      await page.locator("#tracking-state").getAttribute("data-state"),
      "PENDING_REVIEW",
    );
    await page.goto(ctx.origin + resumeLink);
    await page
      .getByRole("heading", { name: "Acompanhe sua solicitação", exact: true })
      .waitFor();
    assert.equal(new URL(page.url()).hash, "");
    const registration = (
      await ctx.root.query(
        "SELECT id,revision FROM identity.registration WHERE login=$1",
        [email],
      )
    ).rows[0];
    await request("/identity/registrations/" + registration.id + "/review", {
      method: "POST",
      cookie: sa.cookie,
      body: {
        decision: "APPROVED",
        revision: Number(registration.revision),
        reason: "Justificativa interna que não deve aparecer ao solicitante",
      },
      expected: 200,
    });
    await page
      .getByRole("button", { name: "Atualizar situação", exact: true })
      .click();
    await page.waitForFunction(
      () =>
        document.querySelector("#tracking-state")?.dataset.state === "APPROVED",
    );
    assert.doesNotMatch(
      await page.locator("body").innerText(),
      /Justificativa interna/,
    );
    await page.goto(ctx.origin + "/pages/acesso.html?mode=status");
    await page
      .getByLabel("Link ou código de acompanhamento", { exact: true })
      .fill(resumeLink);
    await page
      .getByRole("button", { name: "Consultar solicitação", exact: true })
      .click();
    await page.waitForFunction(
      () =>
        document.querySelector("#tracking-state")?.dataset.state === "APPROVED",
    );
    assert.equal(
      await page.evaluate(
        (secret) =>
          [localStorage, sessionStorage].some((storage) =>
            Array.from({ length: storage.length }, (_, i) =>
              storage.getItem(storage.key(i)),
            ).some((value) => value.includes(secret)),
          ),
        resumeLink.split("/").at(-1),
      ),
      false,
    );
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
      false,
    );
    await page.screenshot({
      path: artifactPath("registration-tracking-" + width + ".png"),
      fullPage: true,
    });
    await page.evaluate(() =>
      dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true })),
    );
    assert.equal(
      await page
        .locator(
          '#content input,#content textarea,#content a[href*="#solicitacao/"]',
        )
        .count(),
      0,
    );
    assert.equal(
      await page.locator("body").getAttribute("data-access-stage"),
      "closed",
    );
    await context.close();
  }
  console.log(
    "PASS REGISTRATION_TRACKING_BROWSER: real completion and resume, 1440/390, private fragment removed, no storage or overflow",
  );
  for (const stage of ["tracking", "start", "refresh", "accept", "resend"]) {
    ctx.tick();
    const context = await browser.newContext(),
      page = await context.newPage(),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    let endpoint, trigger;
    if (stage === "tracking") {
      endpoint = "/api/identity/registration/status";
      trigger = () => page.goto(ctx.origin + resumeLink);
    } else if (stage === "refresh") {
      const item = await begin();
      endpoint = "/api/identity/access-info";
      trigger = () =>
        page.goto(
          ctx.origin + "/pages/acesso.html#acesso/invite/" + item.token,
        );
    } else {
      await page.goto(ctx.origin + "/pages/acesso.html?mode=register");
      const email = await fillRegistration(page);
      if (stage === "accept" || stage === "resend") {
        await page
          .getByRole("button", {
            name: "Continuar para verificação",
            exact: true,
          })
          .click();
        await page
          .getByLabel("Código de verificação", { exact: true })
          .waitFor();
      }
      if (stage === "accept") await verifyBrowser(page, email);
      if (stage === "resend") {
        await ctx.root.query(
          "UPDATE identity.access_token SET created_at=created_at-interval '2 minutes' WHERE login=$1",
          [email],
        );
        await page.clock.install();
        await page.clock.fastForward(61000);
      }
      endpoint =
        stage === "start"
          ? "/api/identity/registration/start"
          : stage === "resend"
            ? "/api/identity/registration/resend"
            : "/api/identity/accept";
      trigger = () =>
        page
          .getByRole("button", {
            name:
              stage === "start"
                ? "Continuar para verificação"
                : stage === "resend"
                  ? "Reenviar código"
                  : "Confirmar senha",
            exact: true,
          })
          .click();
    }
    let started, release;
    const pending = new Promise((resolve) => {
        started = resolve;
      }),
      gate = new Promise((resolve) => {
        release = resolve;
      });
    await page.route("**" + endpoint, async (route) => {
      const response = await route.fetch();
      assert.ok(response.ok());
      started();
      await gate;
      await route.fulfill({ response });
    });
    await trigger();
    await pending;
    await page.evaluate(() =>
      dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true })),
    );
    const done = page.waitForResponse(
      (response) => new URL(response.url()).pathname === endpoint,
    );
    release();
    await done;
    if (stage === "resend") await page.clock.resume();
    await page
      .locator("body")
      .evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(resolve)),
          ),
      );
    assert.equal(
      await page.locator("body").getAttribute("data-access-stage"),
      "closed",
    );
    assert.equal(
      await page
        .locator(
          '#content input,#content textarea,#content a[href*="#solicitacao/"]',
        )
        .count(),
      0,
    );
    assert.deepEqual(errors, []);
    await context.close();
  }
  console.log(
    "PASS REGISTRATION_TRACKING_PAGEHIDE: late tracking/start/access-info/accept/resend cannot restore private state",
  );
} finally {
  await browser?.close();
  await ctx.close();
}
