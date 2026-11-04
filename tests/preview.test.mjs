import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const source = readFileSync(
  new URL("../src/api.js", import.meta.url),
  "utf8",
).replace("import.meta.env.VITE_STATIC_DEMO", '"true"');
const { api, startSession } = await import(
  "data:text/javascript;base64," + Buffer.from(source).toString("base64")
);
const fixture = JSON.parse(
  readFileSync(new URL("../dist/demo-data.json", import.meta.url)),
);
globalThis.fetch = async () => ({ ok: true, json: async () => fixture });
test("prévia usa somente fixtures e bloqueia todas as escritas", async () => {
  await startSession("ADMIN");
  assert.equal((await api("/startups")).items.length, 8);
  assert.equal((await api("/metrics")).published, 5);
  await assert.rejects(
    api("/startups", { method: "POST", body: { name: "Nunca persistir" } }),
    (e) => e.code === "READ_ONLY_PREVIEW",
  );
  await startSession("USUÁRIO");
  assert.ok(
    (await api("/startups")).items.every((s) => s.state === "PUBLICADA"),
  );
  assert.equal((await api("/startups")).items.length, 5);
  await assert.rejects(
    api("/analyses/internal"),
    (e) => e.code === "LOCAL_ONLY",
  );
});
