/**
 * GUIA DE LEITURA — tests/preview.test.mjs
 * Função: Verificações de regressão: prévia admin: remove/restaura exemplos localmente sem recalcular
 *   notas e bloqueia demais escritas.
 * Efeitos: Executa verificações; testes de integração e navegador podem criar bancos e recursos
 *   temporários.
 * Manutenção: Acrescentar cenários de comportamento e falha. Não relaxar expectativas para esconder
 *   regressão; usar ambiente de teste isolado.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const source = readFileSync(new URL("../src/api.js", import.meta.url), "utf8")
  .replace("import.meta.env.VITE_STATIC_DEMO", '"true"')
  .replace(
    "./utils/uuid.js",
    new URL("../src/utils/uuid.js", import.meta.url).href,
  )
  .replace(
    "../shared/criteria.mjs",
    new URL("../shared/criteria.mjs", import.meta.url).href,
  );
const { api, startSession } = await import(
  "data:text/javascript;base64," + Buffer.from(source).toString("base64")
);
const fixture = JSON.parse(
  readFileSync(new URL("../dist/demo-data.json", import.meta.url)),
);
const saved = new Map();
globalThis.localStorage = {
  getItem: (k) => saved.get(k) || null,
  setItem: (k, v) => saved.set(k, v),
};
globalThis.fetch = async (url) => ({
  ok: true,
  json: async () =>
    url === "/database-status.json"
      ? JSON.parse(
          readFileSync(
            new URL("../dist/database-status.json", import.meta.url),
          ),
        )
      : fixture,
});
test("prévia admin: remove/restaura exemplos localmente sem recalcular notas e bloqueia demais escritas", async () => {
  await startSession("ADMIN");
  const database = await api("/environment/database");
  assert.equal(database.source, "static-demo");
  assert.equal(database.production.configured, false);
  assert.equal(database.status, "not_connected");
  assert.ok(database.checks.every((c) => c.status === "pending"));

  for (const role of ["USUÁRIO", "ANALISTA", "REVISOR"])
    await assert.rejects(startSession(role), (e) => e.code === "ADMIN_ONLY");
  assert.equal((await api("/startups")).items.length, 8);
  assert.equal((await api("/metrics")).published, 5);
  const twelveMonths = await api("/metrics?months=12");
  assert.equal(twelveMonths.evaluation.months, 12);
  assert.equal(twelveMonths.evaluation.count, 0);
  assert.equal((await api("/metrics?months=6")).evaluation.months, 6);
  const body = {
    confirmation: "Vitta Health",
    reason: "Remoção de exemplo para teste.",
    revision: 0,
  };
  await assert.rejects(
    api("/startups/s1/archive", {
      method: "POST",
      body: { ...body, confirmation: "errado" },
    }),
    (e) => e.code === "CONFIRMATION_REQUIRED",
  );
  await api("/startups/s1/archive", { method: "POST", body });
  assert.equal((await api("/startups")).items.length, 7);
  assert.equal((await api("/metrics")).published, 4);
  assert.equal((await api("/startups/archived")).items[0].id, "s1");
  assert.ok(saved.get("adtis-archive-demo-v1"));
  assert.ok(!saved.get("adtis-archive-demo-v1").includes(body.reason));
  await assert.rejects(
    api("/startups/s1/restore", { method: "POST", body }),
    (e) => e.code === "STALE_REVISION",
  );
  await api("/startups/s1/restore", {
    method: "POST",
    body: { ...body, revision: 1 },
  });
  assert.equal((await api("/startups")).items.length, 8);
  assert.equal((await api("/metrics")).average, 62);
  await assert.rejects(
    api("/startups", { method: "POST", body: { name: "Não gravar" } }),
    (e) => e.code === "READ_ONLY_PREVIEW",
  );
  for (const s of fixture.internal.items) {
    const current = (await api("/startups")).items.find((x) => x.id === s.id);
    await api(`/startups/${s.id}/archive`, {
      method: "POST",
      body: {
        confirmation: s.name,
        reason: "Teste de conjunto vazio.",
        revision: current.archiveRevision,
      },
    });
  }
  assert.equal((await api("/startups")).items.length, 0);
  assert.equal((await api("/metrics")).average, 0);
  assert.equal((await api("/metrics")).published, 0);
  assert.equal((await api("/audit-events")).items.length, 10);
});

test("prévia: catálogo permite novas versões locais e preserva a anterior", async () => {
  const initial = (await api("/criteria")).versions[0];
  const items = [
    ...initial.items,
    { criterion: 34, dimension: 0, name: "Critério de teste", description: "" },
  ];
  const updated = await api("/criteria", {
    method: "POST",
    body: {
      baseVersion: initial.version,
      items,
      reason: "Inclusão demonstrativa de critério.",
    },
  });
  assert.equal(updated.items.length, 34);
  assert.equal((await api("/criteria")).versions[1].items.length, 33);
  await assert.rejects(
    api("/criteria", {
      method: "POST",
      body: {
        baseVersion: initial.version,
        items,
        reason: "Versão antiga não deve sobrescrever.",
      },
    }),
    (e) => e.code === "STALE_CATALOG",
  );
});

test("prévia: lixeira de 15 dias passa a Baú somente para consulta", async () => {
  const startup = (await api("/startups/archived")).items.find(
    (s) => s.id === "s1",
  );
  await api("/startups/s1/delete", {
    method: "POST",
    body: {
      confirmation: startup.name,
      reason: "Teste de retenção da lixeira.",
      revision: startup.archiveRevision,
    },
  });
  const trashed = (await api("/startups/trash")).items.find(
    (s) => s.id === "s1",
  );
  assert.equal(trashed.storageState, "TRASH");
  const originalNow = Date.now;
  try {
    Date.now = () => new Date(trashed.deletedAt).getTime() + 15 * 86400000;
    assert.ok(!(await api("/startups/trash")).items.some((s) => s.id === "s1"));
    assert.ok(
      (await api("/startups/vault")).items.some(
        (s) => s.id === "s1" && s.vaultOrigin === "DELETED",
      ),
    );
    await assert.rejects(
      api("/startups/s1/restore-vault", {
        method: "POST",
        body: {
          confirmation: trashed.name,
          reason: "Tentativa bloqueada no Baú.",
          revision: trashed.archiveRevision,
        },
      }),
      (e) => e.code === "VAULT_READ_ONLY",
    );
  } finally {
    Date.now = originalNow;
  }
});

test("prévia: exclusão definitiva exige aceite e remove somente o exemplo escolhido", async () => {
  const item = (await api("/startups/archived")).items.find(
    (s) => s.id === "s2",
  );
  await assert.rejects(
    api("/startups/s2/permanent-delete", {
      method: "POST",
      body: {
        confirmation: item.name,
        reason: "Confirmação de teste.",
        revision: item.archiveRevision,
        permanentConfirmation: "EXCLUIR DEFINITIVAMENTE",
      },
    }),
    (e) => e.code === "PURGE_STATE",
  );
  await api("/startups/s2/delete", {
    method: "POST",
    body: {
      confirmation: item.name,
      reason: "Exclusão de teste.",
      revision: item.archiveRevision,
    },
  });
  const trashed = (await api("/startups/trash")).items.find(
    (s) => s.id === "s2",
  );
  await assert.rejects(
    api("/startups/s2/permanent-delete", {
      method: "POST",
      body: {
        confirmation: item.name,
        reason: "Confirmação de teste.",
        revision: trashed.archiveRevision,
      },
    }),
    (e) => e.code === "PERMANENT_CONFIRMATION_REQUIRED",
  );
  await api("/startups/s2/permanent-delete", {
    method: "POST",
    body: {
      confirmation: item.name,
      reason: "Confirmação de teste.",
      revision: trashed.archiveRevision,
      permanentConfirmation: "EXCLUIR DEFINITIVAMENTE",
    },
  });
  assert.equal(
    (await api("/startups/trash")).items.some((s) => s.id === "s2"),
    false,
  );
  assert.ok((await api("/startups/archived")).items.some((s) => s.id === "s3"));
});
