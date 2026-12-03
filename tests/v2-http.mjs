import {artifactPath} from './artifacts.mjs';
import assert from "node:assert/strict";
import { randomBytes, randomUUID, createHash } from "node:crypto";
import { resolve } from "node:path";
import { writeFile } from "node:fs/promises";
import { disposableTarget } from "./disposable-target.mjs";
const target = disposableTarget(process.argv[2]);
target.inspect();
process.env.NODE_ENV = "test";
process.env.AUTH_MODE = "admin";
process.env.ADTIS_V2_ENABLED = "true";
// Exercise the retained capture builder only in the explicit test environment.
process.env.ADTIS_TEST_LEGACY_NAVIGATION = "true";
process.env.DB_HOST = "never-connect.invalid";
process.env.DB_NAME = "never_connect";
process.env.DB_APP_PASSWORD = randomBytes(32).toString("hex");
process.env.DB_AUTH_PASSWORD = randomBytes(32).toString("hex");
process.env.APP_ORIGIN = "http://127.0.0.1";
process.env.ADTIS_DELIVERY_KEY = randomBytes(32).toString("hex");
const { useDisposableDatabaseForTests } =
  await import("../server/repository.mjs");
const { createApp } = await import("../server/app.mjs");
const { hashPassword } = await import("../server/password.mjs");
const {
  accessSecret,
  emailVerificationCode,
  emailVerificationVerifier,
  sealVerificationCode,
} = await import("../server/delivery-secrets.mjs");
const runtime = target.pool();
useDisposableDatabaseForTests(runtime);
const auth = await target.client("app_auth"),
  root = await target.client();
let authQueue = Promise.resolve();
const authQuery = (...args) => {
  const result = authQueue.then(() => auth.query(...args));
  authQueue = result.catch(() => {});
  return result;
};
const unexpectedErrors=[];
const server = createApp({ authQuery, frontendDirectory: resolve("dist"), services:{onError:error=>{
  if(!error.status&&!error.code){const diagnostic={name:error.name,message:error.message.replace(/[a-f0-9]{32,}/gi,"<redacted>"),locations:error.stack?.split("\n").filter(l=>l.includes(".mjs:")).slice(0,3)};unexpectedErrors.push(diagnostic);console.log("UNEXPECTED_HTTP_DIAGNOSTIC",JSON.stringify(diagnostic));}
}} });
// A browser can abort its socket while the async handler still awaits SQL.
// Drain those handlers before closing the dedicated auth client.
const pendingRequests=new Set();
const handleRequest=server.listeners("request")[0];
server.removeListener("request",handleRequest);
server.on("request",(req,res)=>{
 const task=handleRequest(req,res);pendingRequests.add(task);
 task.then(()=>pendingRequests.delete(task),()=>pendingRequests.delete(task));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const origin = "http://127.0.0.1:" + server.address().port;
process.env.APP_ORIGIN = origin;
let cookie = "",
  browser;
const results = [];
async function req(path, method = "GET", body, key = randomUUID()) {
  const r = await fetch(origin + "/api" + path, {
    method,
    headers: {
      origin,
      cookie,
      ...(body
        ? { "Content-Type": "application/json", "Idempotency-Key": key }
        : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const json = await r.json();
  return { r, json };
}
async function check(id, fn) {
  await fn();
  results.push({ id, result: "PASS" });
  console.log("PASS", id);
}
try {
  await root.query("UPDATE adtis.startup SET payload=$1 WHERE payload='{}'", [
    {
      date: "2026-11-11",
      index: null,
      dimensions: [],
      flags: 0,
      initials: "SY",
      color: "blue",
    },
  ]);
  let token = randomBytes(32).toString("hex");
  const digest = createHash("sha256").update(token).digest("hex");
  await root.query(
    "INSERT INTO adtis.admin_session(token_hash,user_id,expires_at) VALUES($1,'lsnADMIN',now()+interval '15 minutes')",
    [digest],
  );
  // This direct session is an authenticated authorization fixture, matching
  // testRuntime's MFA-aware session helper rather than bypassing the v2 policy.
  await root.query(
    "INSERT INTO identity.session_security(token_hash,active_context,recent_auth_at,password_verified_at,factor_level,mfa_verified_at) VALUES($1,'INTERNAL',now(),now(),CASE WHEN identity.mfa_needed('lsnADMIN') THEN 2 ELSE 1 END,CASE WHEN identity.mfa_needed('lsnADMIN') THEN now() END)",
    [digest],
  );
  cookie = "adtis_session=" + token;
  await check("SESSION_HTTP", async () => {
    const { r, json } = await req("/session");
    assert.equal(r.status, 200);
    assert.equal(json.actor.id, "lsnADMIN");
    assert.ok(json.capabilities.length > 10);
    assert.ok(!JSON.stringify(json).includes(digest));
  });
  await check("V2_ORIGIN_BEFORE_MUTATION", async () => {
    const r = await fetch(origin + "/api/captacao/questionnaires", {
      method: "POST",
      headers: {
        origin: "https://foreign.invalid",
        cookie,
        "Content-Type": "application/json",
        "Idempotency-Key": randomUUID(),
      },
      body: JSON.stringify({ definition: {} }),
    });
    assert.equal(r.status, 403);
  });
  const form = {
    title: "HTTP synthetic intake",
    sections: [
      {
        id: "intro",
        title: "Solução",
        questions: [
          {
            id: "summary",
            label: "Descrição da solução",
            type: "long",
            required: true,
          },
        ],
      },
    ],
  };
  let questionnaire, versionId, publication;
  await check("BUILDER_HTTP_AND_IDEMPOTENCY", async () => {
    const key = randomUUID();
    const first = await req(
      "/captacao/questionnaires",
      "POST",
      { definition: form },
      key,
    );
    assert.equal(first.r.status, 201, JSON.stringify(first.json));
    questionnaire = first.json.id;
    versionId = first.json.versionId;
    const replay = await req(
      "/captacao/questionnaires",
      "POST",
      { definition: form },
      key,
    );
    assert.equal(replay.r.status, 201, JSON.stringify(replay.json));
    assert.deepEqual(replay.json, first.json);
    assert.equal(replay.r.headers.get("Idempotency-Replayed"), "true");
  });
  await check("REVIEW_PUBLISH_IMMUTABLE_HTTP", async () => {
    const review = await req(
      "/captacao/versions/" + versionId + "/review",
      "POST",
      { revision: 1 },
    );
    assert.equal(review.r.status, 200, JSON.stringify(review.json));
    const publish = await req(
      "/captacao/versions/" + versionId + "/publish",
      "POST",
      { revision: 2 },
    );
    assert.equal(publish.r.status, 201, JSON.stringify(publish.json));
    publication = publish.json.id;
    const edit = await req(
      "/captacao/versions/" + versionId + "/save",
      "POST",
      { revision: 3, definition: { ...form, title: "must fail" } },
    );
    assert.equal(edit.r.status, 409, JSON.stringify(edit.json));
    const duplicate = await req(
      "/captacao/versions/" + versionId + "/duplicate",
      "POST",
      {},
    );
    assert.equal(duplicate.r.status, 201, JSON.stringify(duplicate.json));
    assert.equal(duplicate.json.number, 2);
  });
  await check("INVITATION_AND_REAL_UNIFIED_LOGIN", async () => {
    const sa = (
      await root.query(
        "SELECT id FROM identity.assignment WHERE user_id='lsnADMIN' AND parent_id IS NULL LIMIT 1",
      )
    ).rows[0].id;
    const secret = accessSecret("INVITE", process.env.ADTIS_DELIVERY_KEY),
      code = emailVerificationCode(),
      login = "synthetic." + randomUUID().replaceAll("-", "") + "@adtis.org.br";
    const company = (
      await root.query(
        "SELECT id FROM adtis.startup WHERE archived_at IS NULL LIMIT 1",
      )
    ).rows[0].id;
    await root.query("BEGIN");
    await root.query(
      "SELECT set_config('adtis.actor_id','lsnADMIN',true),set_config('adtis.session_hash',$1,true)",
      [digest],
    );
    await root.query("SELECT identity.issue_access($1,$2,$3,$4,$5,$6,$7,$8)", [
      "INVITE",
      login,
      secret.digest,
      secret.ciphertext,
      "test",
      {
        role: "GESTOR_STARTUP",
        context: "ENTERPRISE",
        startupId: company,
        actions: [
          "enterprise.profile.read",
          "enterprise.submission.read",
          "enterprise.submission.write",
        ],
      },
      sa,
      randomUUID(),
    ]);
    await root.query(
      "SELECT identity.attach_email_verification($1,$2,$3,$4,$5,$6,$7,$8)",
      [
        secret.digest,
        login,
        emailVerificationVerifier(
          { code, digest: secret.digest, login },
          process.env.ADTIS_DELIVERY_KEY,
        ),
        sealVerificationCode(code, secret.digest, process.env.ADTIS_DELIVERY_KEY),
        randomBytes(32).toString("hex"),
        10,
        0,
        randomUUID(),
      ],
    );
    await root.query("COMMIT");
    const password = "Synthetic-only-password-98765";
    const verified = await req("/identity/verify-email", "POST", {
      token: secret.token,
      email: login,
      code,
    });
    assert.equal(verified.r.status, 200, JSON.stringify(verified.json));
    const accept = await req("/identity/accept", "POST", {
      token: secret.token,
      password,
      passwordConfirmation: password,
      name: "Synthetic Manager",
    });
    assert.equal(accept.r.status, 201, JSON.stringify(accept.json));
    assert.equal(
      (
        await req("/identity/accept", "POST", {
          token: secret.token,
          password,
          name: "Synthetic Manager",
        })
      ).r.status,
      409,
    );
    const loginResult = await req("/auth/login", "POST", {
      username: login,
      password,
    });
    assert.equal(loginResult.r.status, 200, JSON.stringify(loginResult.json));
    cookie = loginResult.r.headers.get("set-cookie").split(";")[0];
    const empty = await req("/session");
    assert.deepEqual(empty.json.capabilities, []);
    assert.equal(
      (
        await req("/identity/context", "POST", {
          type: "ENTERPRISE",
          startupId: company,
        })
      ).r.status,
      200,
    );
    const portal = await req("/portal");
    assert.equal(portal.r.status, 200, JSON.stringify(portal.json));
    assert.deepEqual(Object.keys(portal.json.company).sort(), [
      "city",
      "id",
      "name",
      "sector",
    ]);
    const draft = await req("/captacao/submissions", "POST", {
      publicationId: publication,
      startupId: company,
    });
    assert.equal(draft.r.status, 201, JSON.stringify(draft.json));
    const id = draft.json.id;
    const invalid = await req(
      "/captacao/submissions/" + id + "/submit",
      "POST",
      { revision: 1, answers: {} },
    );
    assert.equal(invalid.r.status, 422, JSON.stringify(invalid.json));
    const saveKey = randomUUID();
    const save = await req(
      "/captacao/submissions/" + id + "/save",
      "POST",
      { revision: 1, answers: { summary: "Synthetic answer" } },
      saveKey,
    );
    assert.equal(save.r.status, 200, JSON.stringify(save.json));
    await check("T05_HTTP_REVOKED_REPLAY", async () => {
      await root.query(
        "UPDATE identity.assignment SET actions=array_remove(actions,'enterprise.submission.write') WHERE user_id=$1",
        [accept.json.id],
      );
      const replay = await req(
        "/captacao/submissions/" + id + "/save",
        "POST",
        { revision: 1, answers: { summary: "Synthetic answer" } },
        saveKey,
      );
      assert.equal(replay.r.status, 403);
      assert.equal(replay.r.headers.get("Idempotency-Replayed"), null);
      assert.equal(replay.json.id, undefined);
      assert.equal(
        (
          await root.query(
            "SELECT revision FROM captacao.submission WHERE id=$1",
            [id],
          )
        ).rows[0].revision,
        2,
      );
      await root.query(
        "UPDATE identity.assignment SET actions=array_append(actions,'enterprise.submission.write') WHERE user_id=$1",
        [accept.json.id],
      );
    });
    await check("T06_HTTP_FOREIGN_STARTUP", async () => {
      const other = (
        await root.query(
          "SELECT id FROM adtis.startup WHERE id<>$1 AND archived_at IS NULL LIMIT 1",
          [company],
        )
      ).rows[0].id;
      const deny = await req("/captacao/submissions", "POST", {
        publicationId: publication,
        startupId: other,
      });
      assert.equal(deny.r.status, 404);
    });
    const send = await req("/captacao/submissions/" + id + "/submit", "POST", {
      revision: 2,
      answers: { summary: "Synthetic answer" },
    });
    assert.equal(send.r.status, 200, JSON.stringify(send.json));
    const frozen = await req("/captacao/submissions/" + id + "/save", "POST", {
      revision: 3,
      answers: { summary: "Changed" },
    });
    assert.equal(frozen.r.status, 409, JSON.stringify(frozen.json));
    assert.equal((await req("/identity/accounts")).r.status, 403);
    assert.ok(
      (
        await root.query(
          "SELECT 1 FROM identity.security_event WHERE actor_id=$1 AND action='REQUEST_DENIED'",
          [accept.json.id],
        )
      ).rowCount,
    );
    cookie = "adtis_session=" + token;
  });
  await check("LSN_REAL_LOGIN_HTTP", async () => {
    const login = await req("/auth/login", "POST", {
      username: "lsnADMIN",
      password: "Synthetic-only-password-12345",
    });
    assert.equal(login.r.status, 200, JSON.stringify(login.json));
    cookie = login.r.headers.get("set-cookie").split(";")[0];
    token = cookie.split("=")[1];
  });
  await check("T02_ORIGINAL_ADMIN_LIFECYCLE_HTTP", async () => {
    let cpf = String(Math.floor(Math.random() * 900000000) + 100000000);
    for (const weight of [10, 11]) {
      let sum = 0;
      for (let i = 0; i < cpf.length; i++) sum += Number(cpf[i]) * (weight - i);
      let digit = (sum * 10) % 11;
      cpf += digit === 10 ? 0 : digit;
    }
    const name = "Synthetic original lifecycle";
    const created = await req("/startups", "POST", {
      name,
      sector: "Biotecnologia",
      city: "Test",
      documentType: "CPF",
      document: cpf,
    });
    assert.equal(created.r.status, 201, JSON.stringify(created.json));
    const id = created.json.id,
      analysis = created.json.analysisId;
    for (const path of [
      "/startups",
      "/analyses",
      "/analyses/" + analysis,
      "/criteria",
      "/metrics",
      "/audit-events",
      "/disec/methods",
    ]) {
      const read = await req(path);
      assert.equal(read.r.status, 200, path + ":" + JSON.stringify(read.json));
    }
    let revision = 0;
    for (const action of [
      "archive",
      "restore",
      "delete",
      "restore-trash",
      "delete",
    ]) {
      const change = await req("/startups/" + id + "/" + action, "POST", {
        confirmation: name,
        reason: "Synthetic retention operation",
        revision,
      });
      assert.equal(
        change.r.status,
        200,
        action + ":" + JSON.stringify(change.json),
      );
      revision = change.json.archiveRevision;
    }
    const purged = await req("/startups/" + id + "/permanent-delete", "POST", {
      confirmation: name,
      permanentConfirmation: "EXCLUIR DEFINITIVAMENTE",
      reason: "Synthetic retention operation",
      revision,
    });
    assert.equal(purged.r.status, 200, JSON.stringify(purged.json));
    assert.equal(purged.json.purged, true);
    assert.equal(
      (await root.query("SELECT id FROM adtis.startup WHERE id=$1", [id]))
        .rowCount,
      0,
    );
  });
  if (process.argv.includes("--browser")) {
    const { chromium } = await import("playwright");
    browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
    });
    await context.addCookies([
      { name: "adtis_session", value: token, url: origin },
    ]);
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("response", (r) => {
      if (r.url().includes("/api/") && r.status() >= 400)
        console.log("BROWSER_API_ERROR", new URL(r.url()).pathname, r.status());
    });
    await check("BROWSER_UNIFIED_SUPERADMIN_AND_QUESTIONNAIRE_CATALOG", async () => {
      await page.goto(origin);
      await page
        .getByRole("link", { name: "Captação e Questionários", exact: true })
        .click({ timeout: 10000 })
        .catch(async (e) => {
          await page.screenshot({
            path: artifactPath('ADTIS-2.0-NAVEGADOR-PENDENTE.png'),
            fullPage: true,
          });
          console.log(
            "BROWSER_STATE",
            (await page.locator("body").innerText()).slice(0, 900),
            errors,
          );
          throw e;
        });
      const catalog = page.getByRole("dialog", {
        name: "Captação e Questionários", exact: true,
      });
      await catalog.getByLabel("Área", { exact: true }).selectOption("questionnaires");
      await catalog.getByRole("status").filter({ hasText: "registro(s) visível(is)" }).waitFor();
      // The approved shell exposes the catalog; builder mutation and versioning
      // are exercised above through the real HTTP API, not a removed editor.
      await catalog.getByText(form.title, { exact: true }).waitFor();
      assert.deepEqual(errors, []);
      assert.ok((await catalog.boundingBox()).width > 900);
      for (const [width, height] of [
        [320, 568],
        [390, 844],
        [768, 1024],
        [1366, 768],
        [1440, 900],
        [1920, 1080],
        [2560, 1440],
        [3440, 1440],
      ]) {
        await page.setViewportSize({ width, height });
        // Sidebar width animates over 0.25s; wait for transitions and layout to settle.
        await page
          .waitForFunction(
            (expectedWidth) =>
              window.innerWidth === expectedWidth &&
              document.documentElement.scrollWidth <= window.innerWidth,
            width,
            { timeout: 3000 },
          )
          .catch(() => {});
        const layout = await page.evaluate(() => ({
          viewport: innerWidth,
          height: innerHeight,
          width: document.documentElement.scrollWidth,
          overflow: [...document.querySelectorAll("body *")]
            .map((el) => ({
              id: el.id,
              tag: el.tagName,
              class: el.className?.toString().slice(0, 100),
              left: el.getBoundingClientRect().left,
              right: el.getBoundingClientRect().right,
            }))
            .filter((el) => el.right > innerWidth + 1 && el.right > el.left)
            .slice(0, 15),
        }));
        if (layout.width > layout.viewport) {
          console.log("BROWSER_VIEWPORT_OVERFLOW", JSON.stringify(layout));
        }
        if (width === 390) {
          await page.screenshot({
            path: artifactPath("ADTIS-2.0-CATALOGO-MOBILE.png"),
            fullPage: true,
          });
        }
        assert.ok(
          layout.width <= layout.viewport,
          `Horizontal overflow at ${width}x${height}: scrollWidth=${layout.width} > innerWidth=${layout.viewport}`,
        );
      }
      await page.setViewportSize({ width: 1440, height: 1000 });
      await page.waitForFunction(
        () =>
          window.innerWidth === 1440 &&
          document.documentElement.scrollWidth <= window.innerWidth,
        null,
        { timeout: 3000 },
      );
      await page.screenshot({
        path: artifactPath('ADTIS-2.0-CATALOGO-QUESTIONARIOS.png'),
        fullPage: true,
      });
    });
    // The browser check above has already awaited the real catalog and its layout.
    // SSE/telemetry may keep the connection active indefinitely. Close the context
    // and let the existing server cleanup drain pending HTTP handlers.
    assert.deepEqual(errors, []);
    await context.close();
  }
} finally {
  await browser?.close();
  await new Promise((r) => server.close(r));
  await Promise.allSettled([...pendingRequests]);
  await authQueue;
  await Promise.all([runtime.end(), auth.end(), root.end()]);
  await writeFile(
    artifactPath('ADTIS-2.0-HTTP-TESTES.json'),
    JSON.stringify({ proof: target.inspect(), results, unexpectedErrors }, null, 2) + "\n",
  );
  assert.deepEqual(unexpectedErrors,[],"HTTP handlers must finish before database clients close");
}
