import assert from "node:assert/strict";
import { randomBytes, randomUUID, createHash } from "node:crypto";
import { resolve } from "node:path";
import { existsSync } from "node:fs";
import { disposableTarget } from "./disposable-target.mjs";
export async function testRuntime(
  id,
  services = {},
  { realtime = false, legacyNavigation = false, registryFetcher } = {},
) {
  const target = disposableTarget(id);
  target.inspect();
  Object.assign(process.env, {
    NODE_ENV: "test",
    AUTH_MODE: "admin",
    ADTIS_V2_ENABLED: "true",
    ADTIS_TEST_LEGACY_NAVIGATION: String(legacyNavigation),
    DB_HOST: "never-connect.invalid",
    DB_NAME: "never_connect",
    DB_APP_PASSWORD: randomBytes(32).toString("hex"),
    DB_AUTH_PASSWORD: randomBytes(32).toString("hex"),
    APP_ORIGIN: "http://127.0.0.1",
    ADTIS_DELIVERY_KEY: randomBytes(32).toString("hex"),
    ADTIS_MFA_KEY: process.env.ADTIS_MFA_KEY || randomBytes(32).toString("hex"),
  });
  const { useDisposableDatabaseForTests } =
    await import("../server/repository.mjs");
  const { createApp } = await import("../server/app.mjs");
  const runtime = target.pool();
  useDisposableDatabaseForTests(runtime);
  const root = await target.client(),
    auth = await target.client("app_auth"),
    api = await target.client("app_api");
  await root.query("SET search_path=adtis,pg_catalog,pg_temp");
  let queue = Promise.resolve(),
    clock = Date.now(),
    realtimeOffset = 0;
  const authQuery = (...args) => {
    const r = queue.then(() => auth.query(...args));
    queue = r.catch(() => {});
    return r;
  };
  let lastError;
  const observedErrors = [];
  const testServices = {
    analyticsPool:runtime,
    ...services,
    onError: (error) => {
      lastError = error;
      observedErrors.push(error);
    },
  };
  const server = createApp({
    authQuery,
    services: testServices,
    // Consulta da Receita simulada (opcional): nenhum teste depende do provedor externo.
    ...(registryFetcher ? { registryFetcher } : {}),
    clock: realtime ? () => Date.now() + realtimeOffset : () => clock,
    frontendDirectory: existsSync(resolve("dist/index.html")) ? resolve("dist") : undefined,
  });
  // An aborted browser connection can finish before its async handler. Drain
  // those handlers before closing database tunnels, without timing sleeps.
  const handler=server.listeners('request')[0],pendingRequests=new Set();
  server.removeListener('request',handler);
  server.on('request',(req,res)=>{
    const task=Promise.resolve(handler(req,res)).catch(error=>{testServices.onError(error);res.destroy();});
    pendingRequests.add(task);task.then(()=>pendingRequests.delete(task));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const origin = "http://127.0.0.1:" + server.address().port;
  process.env.APP_ORIGIN = origin;
  const evidence = [];
  const request = async (
    path,
    { cookie = "", method = "GET", body, key = randomUUID(), expected } = {},
  ) => {
    const response = await fetch(origin + "/api" + path, {
      method,
      headers: {
        origin,
        cookie,
        ...(body !== undefined
          ? { "Content-Type": "application/json", "Idempotency-Key": key }
          : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    const json = await response.json();
    evidence.push({
      method,
      path,
      status: response.status,
      expected: expected ?? null,
    });
    if (expected !== undefined)
      assert.equal(
        response.status,
        expected,
        JSON.stringify(json) + " " + (lastError?.message || ""),
      );
    return { response, json };
  };
  const session = async (uid, context = "INTERNAL", startupId = null) => {
    const raw = randomBytes(32).toString("hex"),
      digest = createHash("sha256").update(raw).digest("hex");
    await root.query(
      "INSERT INTO adtis.admin_session(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '15 minutes')",
      [digest, uid],
    );
    await root.query(
      // This helper injects a fully authenticated synthetic session for authorization
      // tests. Password/MFA contracts are exercised through HTTP in v2-mfa.mjs.
      "INSERT INTO identity.session_security(token_hash,active_context,context_startup_id,factor_level,mfa_verified_at) VALUES($1,$2,$3,CASE WHEN identity.mfa_needed($4) THEN 2 ELSE 1 END,CASE WHEN identity.mfa_needed($4) THEN now() END)",
      [digest, context, startupId, uid],
    );
    return { cookie: "adtis_session=" + raw, digest };
  };
  const sql = async (uid, digest, fn) => {
    await api.query("BEGIN");
    try {
      await api.query(
        "SELECT set_config('adtis.actor_id',$1,true),set_config('adtis.session_hash',$2,true)",
        [uid, digest],
      );
      const r = await fn(api);
      await api.query("COMMIT");
      return r;
    } catch (e) {
      await api.query("ROLLBACK");
      throw e;
    }
  };
  return {
    target,
    root,
    auth,
    api,
    runtime,
    evidence,
    get lastError() { return lastError; },
    get observedErrors() { return [...observedErrors]; },
    server,
    origin,
    authQuery,
    request,
    session,
    sql,
    tick: () => {
      if (realtime) realtimeOffset += 61000;
      else clock += 61000;
    },
    async close() {
      await new Promise((r) => server.close(r));
      await Promise.all([...pendingRequests]);
      await queue;
      await Promise.all([root.end(), auth.end(), api.end(), runtime.end()]);
    },
  };
}
