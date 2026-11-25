import { routeContract as renewalRouteContract } from "../server/authorization.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm, readdir } from "node:fs/promises";
import { resolve } from "node:path";
import {
  validateQuestionnaire,
  validateAnswers,
} from "../shared/questionnaire.mjs";
import {
  permissions,
  roleActions,
  canDelegate,
} from "../shared/permissions.mjs";
import { internalRanking, captureIndicators } from "../shared/ranking.mjs";
import {
  accessSecret,
  revealSecret,
  emailVerificationCode,
  emailVerificationVerifier,
  sealVerificationCode,
  revealVerificationCode,
  createDeliveryWorker,
} from "../server/delivery-secrets.mjs";
import { createPrivateStorage } from "../server/private-storage.mjs";
const form = {
  title: "Captação",
  sections: [
    {
      id: "s1",
      title: "Solução",
      questions: [
        {
          id: "type",
          label: "Tipo",
          type: "single",
          options: ["Sim", "Não"],
          required: true,
        },
        {
          id: "details",
          label: "Explique",
          type: "long",
          required: true,
          when: { question: "type", op: "equals", value: "Sim" },
        },
      ],
    },
  ],
};
test("conditional required answer is checked on final; hidden data is discarded; cycles and foreign options rejected", () => {
  assert.deepEqual(
    validateAnswers(form, { type: "Não", details: "discard" }, true),
    { type: "Não" },
  );
  assert.throws(() => validateAnswers(form, { type: "Sim" }, true), /REQUIRED/);
  assert.deepEqual(validateAnswers(form, { type: "Sim" }, false), {
    type: "Sim",
  });
  assert.throws(
    () => validateAnswers(form, { type: "bad" }, true),
    /INVALID_OPTION/,
  );
  const cycle = structuredClone(form);
  cycle.sections[0].questions[0].when = {
    question: "type",
    op: "equals",
    value: "Sim",
  };
  assert.throws(() => validateQuestionnaire(cycle), /INVALID_CONDITION/);
  assert.throws(
    () => validateAnswers(form, { type: "Não", unknown: "x" }),
    /UNKNOWN_ANSWER/,
  );
});
test("multiple choice conditions use inclusion and reject mismatched operators", () => {
  const m = structuredClone(form);
  m.sections[0].questions[0].type = "multiple";
  m.sections[0].questions[1].when.op = "includes";
  assert.throws(() => validateAnswers(m, { type: ["Sim"] }, true), /REQUIRED/);
  m.sections[0].questions[1].when.op = "equals";
  assert.throws(() => validateQuestionnaire(m), /INVALID_CONDITION/);
});

test("catalog enumerates every capability once and delegation rejects elevation, context mixing, expiry and depth", () => {
  assert.equal(
    Object.keys(permissions).length,
    new Set(Object.keys(permissions)).size,
  );
  assert.ok(permissions["startup.analysis.create"]);
  assert.deepEqual(roleActions.ADMIN_DELEGADO, []);
  const parent = {
    active: true,
    expiresAt: 2000,
    depth: 2,
    context: "INTERNAL",
    scope: { type: "STARTUP", id: "A" },
    actions: ["evaluation.edit"],
    role: "ADMIN_DELEGADO",
  };
  const child = {
    expiresAt: 1500,
    context: "INTERNAL",
    scope: { type: "STARTUP", id: "A" },
    actions: ["evaluation.edit"],
    role: "ANALISTA",
  };
  assert.equal(canDelegate(parent, child, 1000), true);
  for (const changes of [
    { actions: ["evaluation.approve"] },
    { scope: { type: "STARTUP", id: "B" } },
    { role: "SUPERADMIN" },
    { context: "ENTERPRISE" },
    { expiresAt: 3000 },
  ])
    assert.equal(canDelegate(parent, { ...child, ...changes }, 1000), false);
  assert.equal(canDelegate({ ...parent, depth: 8 }, child, 1000), false);
});
test("ranking separates preliminaries, incomplete and official per method while keeping prior official during revision", () => {
  const base = {
    startup_id: "A",
    name: "Empresa",
    method_version: 1,
    created_at: "2026-01-01",
    evaluation_id: "old",
    approved_at: "2026-01-02",
    result: { complete: true, final: 70, route: "Conectar" },
  };
  const rows = internalRanking([
    base,
    {
      ...base,
      evaluation_id: "new",
      created_at: "2026-02-01",
      approved_at: null,
      result: { complete: false, final: null },
    },
    {
      ...base,
      startup_id: "B",
      evaluation_id: "B",
      approved_at: null,
      result: { complete: true, final: 0 },
    },
    { ...base, method_version: 2, evaluation_id: "v2" },
  ]);
  assert.equal(rows.find((r) => r.evaluationId === "new").position, null);
  assert.equal(rows.find((r) => r.evaluationId === "new").officialScore, 70);
  assert.equal(rows.find((r) => r.evaluationId === "B").position, 1);
  assert.equal(rows.find((r) => r.evaluationId === "B").score, 0);
  assert.equal(rows.find((r) => r.evaluationId === "v2").position, 1);
  assert.ok(rows.every((r) => r.publicationAt === null));
});
test("ranking orders PostgreSQL Date values chronologically across weekdays and months", () => {
  const base = {
    startup_id: "date-startup",
    name: "Datas",
    method_version: 1,
    result: { complete: true, final: 20 },
  };
  const rows = internalRanking([
    {
      ...base,
      evaluation_id: "old",
      created_at: new Date("2026-01-07T12:00:00Z"),
    },
    {
      ...base,
      evaluation_id: "new",
      created_at: new Date("2026-01-13T12:00:00Z"),
      result: { complete: true, final: 80 },
    },
  ]);
  assert.equal(rows[0].evaluationId, "new");
  assert.equal(rows[0].score, 80);
});
test("metrics have explicit denominators; no denominator is null, not fabricated zero rate", () => {
  assert.equal(
    captureIndicators({
      started: 4,
      completed: 2,
      converted: 1,
      pending: 3,
      overdue: 0,
    }).conversionRate,
    0.5,
  );
  assert.equal(
    captureIndicators({
      started: 0,
      completed: 0,
      converted: 0,
      pending: 0,
      overdue: 0,
    }).completionRate,
    null,
  );
  assert.throws(() =>
    captureIndicators({
      started: 1,
      completed: 2,
      converted: 0,
      pending: 0,
      overdue: 0,
    }),
  );
});
test("delivery encryption binds purpose/digest, captures retry in memory without logging or storing plaintext", async () => {
  const key = randomBytes(32).toString("hex"),
    secret = accessSecret("INVITE", key),
    code = emailVerificationCode(),
    verificationCiphertext = sealVerificationCode(code, secret.digest, key),
    deliveryDedupe = randomBytes(32).toString("hex");
  assert.equal(
    revealSecret({ ...secret, purpose: "INVITE" }, key),
    secret.token,
  );
  assert.ok(!secret.ciphertext.includes(secret.token));
  assert.ok(!verificationCiphertext.includes(code));
  assert.match(
    emailVerificationVerifier(
      { code, digest: secret.digest, login: "synthetic@example.invalid" },
      key,
    ),
    /^[a-f0-9]{64}$/,
  );
  assert.throws(() => revealSecret({ ...secret, purpose: "RECOVERY" }, key));
  let delivered = 0,
    released = 0;
  const captured = new Map();
  let fail = true;
  const worker = createDeliveryWorker({
    key,
    origin: "https://adtis.invalid",
    claim: async () => ({
      ...secret,
      verificationCiphertext,
      deliveryDedupe,
      purpose: "INVITE",
      login: "synthetic@example.invalid",
    }),
    markDelivered: async () => delivered++,
    release: async () => released++,
    transport: async (mail) => {
      if (fail) {
        fail = false;
        throw Error();
      }
      captured.set(mail.dedupe, mail);
    },
  });
  await assert.rejects(worker(), /DELIVERY_FAILED/);
  await worker();
  await worker();
  assert.equal(released, 1);
  assert.equal(captured.size, 1);
  assert.equal(delivered, 2);
  assert.ok(
    captured.get(deliveryDedupe).url.endsWith("#acesso/invite/" + secret.token),
  );
  assert.equal(captured.get(deliveryDedupe).code, code);
  assert.equal(captured.get(deliveryDedupe).subject, "Convite SICE_WORKSPACE");
  assert.equal(
    revealVerificationCode(
      { digest: secret.digest, verificationCiphertext },
      key,
    ),
    code,
  );
});
test("private storage refuses missing inspection, traversal and mismatched signature; rejected bytes are removed", async () => {
  const root = await mkdtemp(resolve(".v2-file-test-"));
  try {
    const file = Buffer.from("%PDF-1.7 synthetic");
    await assert.rejects(
      createPrivateStorage({ root }).put(file, {
        name: "a.pdf",
        mime: "application/pdf",
      }),
      /SCANNER_UNAVAILABLE/,
    );
    await assert.rejects(
      createPrivateStorage({ root, scan: async () => "REJECTED" }).put(file, {
        name: "a.pdf",
        mime: "application/pdf",
      }),
      /FILE_REJECTED/,
    );
    assert.deepEqual(await readdir(root), []);
    const storage = createPrivateStorage({ root, scan: async () => "CLEAN" });
    await assert.rejects(
      storage.put(file, { name: "a.png", mime: "image/png" }),
      /FILE_TYPE_MISMATCH/,
    );
    const saved = await storage.put(file, {
      name: "a.pdf",
      mime: "application/pdf",
    });
    assert.deepEqual(await storage.get(saved.key), file);
    await assert.rejects(storage.get("../secret"), /INVALID_OBJECT_KEY/);
  } finally {
    await rm(root, { recursive: true });
  }
});

await test("ranking uses the DISEC classification for route filters, keeping the recommendation separate", () => {
  const row = internalRanking([
    {
      evaluation_id: "r",
      startup_id: "s",
      method_version: 1,
      created_at: "2026-11-12T12:00:00Z",
      result: {
        complete: true,
        final: 60,
        status: "Converter",
        route: "Negociação direta; candidata a piloto.",
      },
    },
  ])[0];
  assert.equal(row.route, "Converter");
  assert.equal(row.recommendation, "Negociação direta; candidata a piloto.");
});

test("enterprise profile accepts a bounded patch and keeps legacy contact formats", async () => {
  const { validateProfilePatch } =
    await import("../shared/enterprise-profile.mjs");
  assert.deepEqual(
    validateProfilePatch({
      city: " Fortaleza ",
      phone: "+55 (85) 99999-0000",
      foundationDate: "2020-02-29",
    }),
    {
      city: "Fortaleza",
      phone: "+55 (85) 99999-0000",
      foundationDate: "2020-02-29",
    },
  );
});
test("enterprise profile rejects forged identity fields, invalid contacts and impossible dates", async () => {
  const { validateProfilePatch } =
    await import("../shared/enterprise-profile.mjs");
  for (const patch of [
    { document: "123456" },
    { registry: {} },
    { phone: "()()()()()()" },
    { email: "invalid" },
    { website: "https://user:password@example.invalid" },
    { foundationDate: "2023-02-29" },
    { foundationDate: "2999-01-01" },
    { summary: " " },
    { stage: "Unknown" },
    { state: "XX" },
  ])
    assert.throws(() => validateProfilePatch(patch));
});

test("document renewal route requires scoped document.request",()=>{const id="11111111-1111-4111-8111-111111111111";assert.deepEqual(renewalRouteContract("POST /api/workflow/documents/"+id+"/renew"),{action:"document.request",resource:{kind:"documents",id}});assert.notEqual(renewalRouteContract("GET /api/workflow/documents/"+id+"/renew")?.action,"document.request");assert.notEqual(renewalRouteContract("POST /api/workflow/plans/"+id+"/renew")?.action,"document.request");});
