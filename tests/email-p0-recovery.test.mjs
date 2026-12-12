import test from "node:test";
import assert from "node:assert/strict";
import { createHash, createHmac, randomBytes } from "node:crypto";
import fs from "node:fs";
import { configuredDeliveryWorker, configuredEmailTransport, allowedResendDomains, persistentDeliveryWorker } from "../server/delivery-worker.mjs";
import { createResendTransport } from "../server/integrations/resend.mjs";
import { createResendWebhook } from "../server/integrations/resend-webhook.mjs";
import { emailBrand, verificationMessage } from "../server/integrations/email-message.mjs";
import { inspectEmailConfiguration, inspectWorkerContract } from "../server/integrations/email-preflight.mjs";
import { deliveryDiagnostic, deliveryFailure, providerHttpError, providerNetworkError } from "../server/delivery-diagnostics.mjs";
import { accessSecret, createDeliveryWorker, emailVerificationCode, protectAccessToken, revealSecret, revealVerificationCode, sealVerificationCode, validateDeliverySettings } from "../server/delivery-secrets.mjs";
import { EmailCenterService } from "../server/analytics/bundle.mjs";

const VALID_KEY = "a".repeat(64);
const VALID_RESEND_KEY = "re_" + "x".repeat(32);

test("P0 Identidade e Domínio: marca oficial ADTIS e domínio adtis.app.br em produção", () => {
  assert.equal(emailBrand, "ADTIS");
  assert.deepEqual(allowedResendDomains({}), ["adtis.app.br"]);

  // Em produção, rejeita remetente fora de adtis.app.br e aceita token@adtis.app.br
  assert.throws(
    () =>
      configuredEmailTransport({
        NODE_ENV: "production",
        EMAIL_PROVIDER: "resend",
        RESEND_API_KEY: VALID_RESEND_KEY,
        RESEND_FROM: "ADTIS <acesso@adtis.com.br>",
      }),
    /RESEND_INSTITUTIONAL_FROM_REQUIRED/,
  );

  const okProd = configuredEmailTransport({
    NODE_ENV: "production",
    EMAIL_PROVIDER: "resend",
    RESEND_API_KEY: VALID_RESEND_KEY,
    RESEND_FROM: "ADTIS <token@adtis.app.br>",
  });
  assert.equal(okProd.provider, "resend");

  const preflightBadDomain = inspectEmailConfiguration({
    NODE_ENV: "production",
    EMAIL_PROVIDER: "resend",
    RESEND_API_KEY: VALID_RESEND_KEY,
    RESEND_FROM: "ADTIS <acesso@adtis.com.br>",
    APP_ORIGIN: "https://adtis.app.br",
    ADTIS_DELIVERY_KEY: VALID_KEY,
    DB_HOST: "db",
    DB_NAME: "adtis",
    DB_WORKER_PASSWORD: "secret",
  });
  assert.equal(preflightBadDomain.transport.status, "CONFIG_INVALID");
  assert.ok(preflightBadDomain.transport.invalid.includes("RESEND_FROM"));
});

test("P0 Origem HTTP não-local rejeitada e scripts operacionais de worker/reload configurados", () => {
  assert.throws(() => validateDeliverySettings(VALID_KEY, "http://10.0.0.63:3000"), /INVALID_MAIL_ORIGIN/);
  assert.doesNotThrow(() => validateDeliverySettings(VALID_KEY, "http://localhost:3000"));
  assert.doesNotThrow(() => validateDeliverySettings(VALID_KEY, "https://adtis.app.br"));

  const startSrc = fs.readFileSync(new URL("../server/start.mjs", import.meta.url), "utf8");
  const reloadSrc = fs.readFileSync(new URL("../scripts/reload.mjs", import.meta.url), "utf8");
  const composeSrc = fs.readFileSync(new URL("../compose.yaml", import.meta.url), "utf8");

  assert.match(startSrc, /ADTIS_EMBEDDED_EMAIL_WORKER/);
  assert.match(reloadSrc, /delivery-worker\.mjs/);
  assert.match(composeSrc, /delivery-worker:/);
  assert.doesNotMatch(composeSrc, /10\.0\.0\.63/);
});

test("P0 Template Resend configurável e fallback controlado para HTML institucional ADTIS", async () => {
  const bodies = [];
  const tplTransport = createResendTransport({
    apiKey: VALID_RESEND_KEY,
    from: "ADTIS <token@adtis.app.br>",
    templateId: "adtis-validacao-custom",
    useInlineHtml: false,
    fetchImpl: async (_url, opts) => {
      bodies.push(JSON.parse(opts.body));
      return { ok: true, status: 200, json: async () => ({ id: "4d38c01b-1111-4111-8111-bdd21ad25e3f" }) };
    },
  });
  await tplTransport({
    to: "empresa@example.org",
    subject: "Convite ADTIS",
    url: "https://adtis.app.br/#acesso/invite/abc",
    dedupe: "b".repeat(64),
    code: "12345678",
    selfRegistration: true,
  });
  assert.deepEqual(bodies[0].template, { id: "adtis-validacao-custom", variables: { CODE: "12345678" } });

  const inlineTransport = createResendTransport({
    apiKey: VALID_RESEND_KEY,
    from: "ADTIS <token@adtis.app.br>",
    useInlineHtml: true,
    fetchImpl: async (_url, opts) => {
      bodies.push(JSON.parse(opts.body));
      return { ok: true, status: 200, json: async () => ({ id: "4d38c01b-1111-4111-8111-bdd21ad25e40" }) };
    },
  });
  await inlineTransport({
    to: "empresa@example.org",
    subject: "Convite ADTIS",
    url: "https://adtis.app.br/#acesso/invite/abc",
    dedupe: "c".repeat(64),
    code: "87654321",
    selfRegistration: true,
  });
  assert.equal(bodies[1].template, undefined);
  assert.match(bodies[1].html, /87654321/);
  assert.match(bodies[1].html, /ADTIS/);
});

test("P0 Categorização exata de falhas Resend: 400, 401, 403, 422, 429, 500, Timeout, TLS, DNS e PG indisponível", async () => {
  const cases = [
    { status: 400, expectedCat: "HTTP_400", retryable: false, uncertain: false },
    { status: 401, expectedCat: "HTTP_401", retryable: false, uncertain: false },
    { status: 403, expectedCat: "HTTP_403", retryable: false, uncertain: false },
    { status: 422, expectedCat: "HTTP_422", retryable: false, uncertain: false },
    { status: 429, retryable: true, uncertain: false, expectedCat: "HTTP_429", retryAfter: "120" },
    { status: 500, expectedCat: "HTTP_500", retryable: true, uncertain: true },
  ];

  for (const c of cases) {
    const err = providerHttpError("RESEND_DELIVERY_REJECTED", c.status, c.retryAfter);
    const wrapped = deliveryFailure(err, "transport");
    const diag = deliveryDiagnostic(wrapped);
    assert.equal(diag.category, c.expectedCat);
    assert.equal(diag.retryable, c.retryable);
    assert.equal(diag.acceptanceUncertain, c.uncertain);
    if (c.retryAfter) assert.equal(diag.retryAfterSeconds, 120);
  }

  const dnsErr = deliveryDiagnostic(deliveryFailure(providerNetworkError("RESEND_NETWORK_FAILURE", { code: "ENOTFOUND" }), "transport"));
  assert.equal(dnsErr.category, "DNS");
  assert.equal(dnsErr.acceptanceUncertain, true);

  const tlsErr = deliveryDiagnostic(deliveryFailure(providerNetworkError("RESEND_NETWORK_FAILURE", { code: "CERT_HAS_EXPIRED" }), "transport"));
  assert.equal(tlsErr.category, "TLS");
  assert.equal(tlsErr.retryable, true);

  const timeoutErr = deliveryDiagnostic(deliveryFailure(providerNetworkError("RESEND_NETWORK_FAILURE", { name: "TimeoutError" }), "transport"));
  assert.equal(timeoutErr.category, "TIMEOUT");
  assert.equal(timeoutErr.acceptanceUncertain, true);

  const pgUnavailable = await inspectWorkerContract(async () => {
    throw Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" });
  });
  assert.equal(pgUnavailable.status, "DATABASE_UNAVAILABLE");
});

test("P0 Worker preserva código/dedupe em retentativa, respeita lease e registra aceite incerto sem duplicar", async () => {
  const secret = accessSecret("INVITE", VALID_KEY);
  const code = emailVerificationCode();
  const verificationCiphertext = sealVerificationCode(code, secret.digest, VALID_KEY);
  const leaseId = "00000000-0000-4000-8000-0000000000aa";
  const settledCalls = [];
  const failedCalls = [];
  let attempt = 0;

  const deliver = persistentDeliveryWorker({
    key: VALID_KEY,
    origin: "https://adtis.app.br",
    provider: "resend",
    query: async (sql, args) => {
      if (sql.includes("claim_delivery")) {
        attempt++;
        return {
          rows: [
            {
              item: {
                purpose: "INVITE",
                login: "analista@adtis.org.br",
                digest: secret.digest,
                ciphertext: secret.ciphertext,
                verificationCiphertext,
                deliveryDedupe: "d".repeat(64),
                leaseId,
              },
            },
          ],
        };
      }
      if (sql.includes("settle_delivery")) {
        settledCalls.push(args);
        return { rows: [{ settled: true }] };
      }
      if (sql.includes("fail_delivery")) {
        failedCalls.push(args);
        return { rows: [] };
      }
      return { rows: [] };
    },
    transport: async (mail) => {
      assert.equal(mail.dedupe, "d".repeat(64));
      assert.equal(mail.code, code);
      if (attempt === 1) {
        throw providerNetworkError("RESEND_NETWORK_FAILURE", { name: "TimeoutError" });
      }
      return { accepted: true, providerMessageId: "4d38c01b-2222-4222-8222-bdd21ad25e3f" };
    },
  });

  await assert.rejects(deliver(), /DELIVERY_FAILED/);
  assert.equal(failedCalls.length, 1);
  assert.deepEqual(failedCalls[0], [secret.digest, leaseId, "TIMEOUT", true, true, 0]);

  assert.equal(await deliver(), true);
  assert.deepEqual(settledCalls[0], [secret.digest, leaseId, "4d38c01b-2222-4222-8222-bdd21ad25e3f"]);
});

test("P0 Webhooks Resend: aceita tags em array e objeto, todos os 7 eventos e rejeita assinatura/duplicidade inválida", async () => {
  const secretBytes = randomBytes(32);
  const receipts = [];
  const seenEvents = new Map();

  const webhook = createResendWebhook({
    secret: "whsec_" + secretBytes.toString("base64"),
    clock: () => 1796200000_000,
    record: async (rec) => {
      const prev = seenEvents.get(rec.eventId);
      if (prev) {
        if (prev.payloadHash !== rec.payloadHash) throw Error("WEBHOOK_EVENT_CONFLICT");
        return true;
      }
      seenEvents.set(rec.eventId, rec);
      receipts.push(rec);
      return true;
    },
  });

  const sign = (id, ts, rawBuf) =>
    "v1," + createHmac("sha256", secretBytes).update(`${id}.${ts}.`).update(rawBuf).digest("base64");

  const ts = "1796200000";
  const baseEmailId = "4d38c01b-3333-4333-8333-bdd21ad25e3f";
  const createdAt = new Date(1796199990_000).toISOString();

  // Tags no formato array (contrato API POST /emails Resend) + duplicado idempotente
  const arrPayload = Buffer.from(
    JSON.stringify({
      type: "email.delivered",
      created_at: createdAt,
      data: { email_id: baseEmailId, tags: [{ name: "adtis_transactional", value: "1" }] },
    }),
  );
  await webhook(
    { "svix-id": "evt_arr_1", "svix-timestamp": ts, "svix-signature": sign("evt_arr_1", ts, arrPayload) },
    async () => arrPayload,
  );
  await webhook(
    { "svix-id": "evt_arr_1", "svix-timestamp": ts, "svix-signature": sign("evt_arr_1", ts, arrPayload) },
    async () => arrPayload,
  );
  assert.equal(receipts.length, 1);
  assert.equal(receipts[0].state, "DELIVERED");

  // Outros eventos oficiais com tags objeto
  const types = [
    ["email.sent", "ACCEPTED"],
    ["email.delivery_delayed", "DEFERRED"],
    ["email.bounced", "BOUNCED"],
    ["email.failed", "FAILED"],
    ["email.complained", "COMPLAINED"],
    ["email.suppressed", "SUPPRESSED"],
  ];
  for (const [type, expectedState] of types) {
    const id = `evt_${expectedState.toLowerCase()}`;
    const buf = Buffer.from(
      JSON.stringify({
        type,
        created_at: createdAt,
        data: { email_id: baseEmailId, tags: { adtis_transactional: "1" } },
      }),
    );
    await webhook(
      { "svix-id": id, "svix-timestamp": ts, "svix-signature": sign(id, ts, buf) },
      async () => buf,
    );
    assert.equal(receipts.at(-1).state, expectedState);
  }

  // Assinatura inválida rejeitada
  await assert.rejects(
    webhook(
      { "svix-id": "evt_bad", "svix-timestamp": ts, "svix-signature": "v1," + "A".repeat(43) + "=" },
      async () => arrPayload,
    ),
    /Assinatura do webhook inválida/,
  );
});

test("P0 Fluxos transacionais (Cadastro, Reenvio OTP, Admin, Analista, Empresa, Recuperação) e EmailCenterService honesto", async () => {
  // Todos os fluxos de verificação geram HTML/texto ADTIS válidos
  for (const label of [
    "Confirme seu e-mail · ADTIS",
    "Novo código de verificação · ADTIS",
    "Convite Administrador · ADTIS",
    "Convite Analista · ADTIS",
    "Convite Empresa · ADTIS",
    "Recuperação ADTIS",
  ]) {
    const rendered = verificationMessage({
      to: "usuario@adtis.org.br",
      subject: label,
      url: "https://adtis.app.br/#acesso/invite/" + "e".repeat(64),
      dedupe: "f".repeat(64),
      code: "12345678",
    });
    assert.match(rendered.html, /ADTIS/);
    assert.match(rendered.html, /12345678/);
    assert.doesNotMatch(rendered.html, /SICE_WORKSPACE/);
  }

  // EmailCenterService nunca fabrica SENT quando sem transporte real
  const center = new EmailCenterService(undefined);
  await center.updateSettings({ provider_mode: "resend" }, "superadmin@adtis.org.br");
  await center.recordTestLog({
    recipientEmail: "falha@adtis.org.br",
    templateKey: "WELCOME",
    subject: "Teste ADTIS",
    provider: "resend",
    status: "FAILED",
    errorMessage: "HTTP_422",
    actorId: "superadmin@adtis.org.br",
  });
  const noTransportRetry = await center.retryFailedLogs("superadmin@adtis.org.br");
  assert.equal(noTransportRetry.succeeded, 0);
  assert.equal(noTransportRetry.items[0].status, "FAILED");

  // Com callback real retorna SENT + detalhe ACCEPTED_BY_PROVIDER com UUID
  const withTransportRetry = await center.retryFailedLogs("superadmin@adtis.org.br", async () => ({
    accepted: true,
    provider: "resend",
    providerMessageId: "4d38c01b-5555-4555-8555-bdd21ad25e3f",
  }));
  assert.equal(withTransportRetry.retried, 2);
  assert.equal(withTransportRetry.succeeded, 2);
  assert.equal(withTransportRetry.items[0].status, "SENT");
  assert.match(withTransportRetry.items[0].error_message || "", /ACCEPTED_BY_PROVIDER.*4d38c01b-5555-4555-8555-bdd21ad25e3f/);

  // Selo e abertura de segredo de convite preserva integridade AES-GCM
  const tok = protectAccessToken("RECOVERY", "9".repeat(64), VALID_KEY);
  assert.equal(revealSecret({ purpose: "RECOVERY", digest: tok.digest, ciphertext: tok.ciphertext }, VALID_KEY), "9".repeat(64));
  const sealedCode = sealVerificationCode("98765432", tok.digest, VALID_KEY);
  assert.equal(revealVerificationCode({ digest: tok.digest, verificationCiphertext: sealedCode }, VALID_KEY), "98765432");
});
