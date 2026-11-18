/** Renova a sessão demonstrativa sem recarregar a página ou repetir uma gravação com outra chave. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const source = readFileSync(new URL("../src/api.js", import.meta.url), "utf8")
  .replace("import.meta.env.VITE_STATIC_DEMO", '"false"')
  .replace(
    "./utils/uuid.js",
    new URL("../src/utils/uuid.js", import.meta.url).href,
  )
  .replace(
    "../shared/criteria.mjs",
    new URL("../shared/criteria.mjs", import.meta.url).href,
  );
const { api, startSession, connectSession, loginAdmin, logoutAdmin } =
  await import(
    "data:text/javascript;base64," + Buffer.from(source).toString("base64")
  );
test("primeiro acesso demonstrativo exige modo explícito do servidor", async () => {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(url);
    if (url === "/api/session")
      return response(401, { code: "SESSION_REQUIRED" });
    if (url === "/api/health") return response(200, { mode: "DEMONSTRACAO" });
    if (url === "/api/demo/session")
      return response(200, { actor: { id: "marina" }, mode: "DEMONSTRACAO" });
    throw Error(url);
  };
  try {
    assert.equal((await connectSession("ADMIN")).actor.id, "marina");
    assert.deepEqual(calls, [
      "/api/session",
      "/api/health",
      "/api/demo/session",
    ]);
  } finally {
    globalThis.fetch = original;
  }
});
test("primeiro acesso privado não inicia sessão demonstrativa", async () => {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(url);
    return url === "/api/health"
      ? response(200, { mode: "PRIVATE_TEST" })
      : response(401, { code: "SESSION_REQUIRED" });
  };
  try {
    await assert.rejects(connectSession("ADMIN"), (e) => e.status === 401);
    assert.deepEqual(calls, ["/api/session", "/api/health"]);
  } finally {
    globalThis.fetch = original;
  }
});
const response = (status, value) =>
  new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json" },
  });
test("sessão expirada: renovação única, mesma chave e conteúdo de gravação preservado", async () => {
  const original = globalThis.fetch;
  let sessions = 0,
    expired = false;
  const attempts = [];
  globalThis.fetch = async (url, options) => {
    if (url === "/api/demo/session") {
      sessions++;
      expired = false;
      return response(200, { actor: { id: "marina" } });
    }
    attempts.push({
      key: options.headers["Idempotency-Key"],
      body: options.body,
    });
    if (expired)
      return response(401, {
        code: "SESSION_REQUIRED",
        detail: "Sessão expirada",
      });
    return response(200, { saved: true });
  };
  try {
    await startSession("ADMIN");
    expired = true;
    const values = await Promise.all([
      api("/disec/analyses/a", {
        method: "POST",
        body: { note: "Preenchimento preservado" },
      }),
      api("/disec/analyses/b", {
        method: "POST",
        body: { note: "Outra edição" },
      }),
    ]);
    assert.ok(values.every((x) => x.saved));
    assert.equal(sessions, 2);
    for (const body of ["Preenchimento preservado", "Outra edição"]) {
      const calls = attempts.filter((x) => x.body.includes(body));
      assert.equal(calls.length, 2);
      assert.equal(calls[0].key, calls[1].key);
      assert.equal(calls[0].body, calls[1].body);
    }
  } finally {
    globalThis.fetch = original;
  }
});
test("conta revogada nunca é renovada automaticamente", async () => {
  const original = globalThis.fetch;
  let renewed = false;
  globalThis.fetch = async (url) => {
    if (url === "/api/demo/session") renewed = true;
    return response(401, {
      code: "SESSION_REVOKED",
      detail: "Conta desativada",
    });
  };
  try {
    await assert.rejects(
      api("/analyses/a"),
      (e) => e.code === "SESSION_REVOKED",
    );
    assert.equal(renewed, false);
  } finally {
    globalThis.fetch = original;
  }
});
test("renovação que falha mantém erro e não entra em repetição infinita", async () => {
  const original = globalThis.fetch;
  let renewals = 0;
  globalThis.fetch = async (url) =>
    url === "/api/demo/session"
      ? (renewals++,
        response(503, { code: "SEED_REQUIRED", detail: "Conta indisponível" }))
      : response(401, { code: "SESSION_REQUIRED" });
  try {
    await assert.rejects(api("/analyses/a"), (e) => e.code === "SEED_REQUIRED");
    assert.equal(renewals, 1);
  } finally {
    globalThis.fetch = original;
  }
});

test("admin login never silently renews using demo session and logout clears session", async () => {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(url);
    if (url === "/api/auth/login")
      return response(200, { actor: { id: "lsnADMIN", role: "ADMIN" } });
    if (url === "/api/auth/logout") return response(200, { ok: true });
    return response(401, {
      code: "SESSION_REQUIRED",
      detail: "Entre novamente",
    });
  };
  try {
    await loginAdmin("lsnADMIN", "test-only-input");
    await assert.rejects(api("/startups"), (e) => e.status === 401);
    await logoutAdmin();
    assert.deepEqual(calls, [
      "/api/auth/login",
      "/api/startups",
      "/api/auth/logout",
    ]);
  } finally {
    globalThis.fetch = original;
  }
});
