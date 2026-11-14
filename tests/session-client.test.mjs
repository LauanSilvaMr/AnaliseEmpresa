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
const { api, startSession, loginAdmin, logoutAdmin, registerRecentConfirmation, currentAccount, selectAccount, accountURL } = await import(
  "data:text/javascript;base64," + Buffer.from(source).toString("base64")
);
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

test("late responses after logout are discarded without opening another login dialog", async () => {
 const original=globalThis.fetch,dispatch=globalThis.dispatchEvent;const events=[];let release;
 globalThis.dispatchEvent=event=>{events.push(event.type);return true;};
 globalThis.fetch=async url=>url==="/api/auth/logout"?response(200,{ok:true}):new Promise(resolve=>{release=resolve;});
 try {
  const request=api("/startups"),rejected=assert.rejects(request,e=>e.code==="SESSION_CHANGED");
  await logoutAdmin();release(response(401,{code:"SESSION_REQUIRED"}));await rejected;assert.deepEqual(events,[]);
 } finally {globalThis.fetch=original;globalThis.dispatchEvent=dispatch;}
});
test("reauthentication never replays an old mutation under a different account", async () => {
 const original=globalThis.fetch;let unlock,started;let writes=0;
 const confirmation=new Promise(resolve=>{started=resolve;});
 const cleanup=registerRecentConfirmation(()=>{started();return new Promise(resolve=>{unlock=resolve;});});
 globalThis.fetch=async url=>url==="/api/auth/login"?response(200,{actor:{id:"synthetic-other"}}):(writes++,response(403,{code:"REAUTH_REQUIRED"}));
 try {
  const request=api("/identity/grants",{method:"POST",body:{synthetic:true}}),rejected=assert.rejects(request,e=>e.code==="SESSION_CHANGED");
  await confirmation;await loginAdmin("synthetic@example.invalid","synthetic-only-password");unlock();await rejected;assert.equal(writes,1);
 } finally {cleanup();globalThis.fetch=original;}
});

test("tab account selector changes per login and storage never contains a credential",async()=>{
 const original=globalThis.fetch,storage=globalThis.sessionStorage;const saved=new Map(),headers=[];
 globalThis.sessionStorage={getItem:key=>saved.get(key),setItem:(key,value)=>saved.set(key,value)};
 globalThis.fetch=async(url,options)=>{headers.push(options.headers["X-ADTIS-Account"]);return response(200,{actor:{id:"synthetic"}});};
 try{
  await loginAdmin("synthetic-first@example.invalid","Synthetic-password-first");const first=currentAccount();
  await loginAdmin("synthetic-second@example.invalid","Synthetic-password-second");const second=currentAccount();
  assert.notEqual(first,second);assert.match(first,/^[a-f0-9]{32}$/);assert.deepEqual(headers,[first,second]);
  assert.deepEqual([...saved.values()],[second]);assert.equal(JSON.stringify([...saved]).includes("password"),false);
  assert.equal(new URL(accountURL("/api/files/synthetic"),"http://localhost").searchParams.get("account"),second);
  selectAccount(first);assert.equal(currentAccount(),first);
 }finally{selectAccount("legacy");globalThis.fetch=original;globalThis.sessionStorage=storage;}
});
