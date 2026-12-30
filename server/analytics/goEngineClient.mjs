import crypto from "node:crypto";

const DEFAULT_TIMEOUT_MS = 1200;
const MIN_SECRET_LENGTH = 32;
const EMPTY_BODY_SHA256 =
  "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

const FORBIDDEN_DEFAULT_SECRETS = new Set([
  "adtis-go-internal-dev-secret",
  "dev-secret",
  "changeme",
  "secret",
]);

export function validateSecretEntropy(secret) {
  const s = String(secret || "").trim();
  if (s.length < MIN_SECRET_LENGTH) return false;
  if (FORBIDDEN_DEFAULT_SECRETS.has(s.toLowerCase())) return false;
  const distinct = new Set(s).size;
  return distinct >= 8;
}

export function normalizeQuery(rawQuery = "") {
  const clean = String(rawQuery || "").replace(/^\?/, "").trim();
  if (!clean) return "";
  const params = new URLSearchParams(clean);
  const grouped = new Map();
  for (const [k, v] of params.entries()) {
    if (!grouped.has(k)) grouped.set(k, []);
    grouped.get(k).push(v);
  }
  const keys = [...grouped.keys()].sort();
  const ordered = new URLSearchParams();
  for (const k of keys) {
    const vals = grouped.get(k).slice().sort();
    for (const v of vals) ordered.append(k, v);
  }
  return ordered.toString();
}

export function normalizeCaps(caps = "") {
  const raw = Array.isArray(caps)
    ? caps
    : String(caps || "")
        .split(",")
        .map((c) => c.trim())
        .filter(Boolean);
  return [...new Set(raw)].sort().join(",");
}

export function bodySha256Hex(bodyString = "") {
  if (!bodyString) return EMPTY_BODY_SHA256;
  return crypto.createHash("sha256").update(bodyString, "utf8").digest("hex");
}

export function canonicalV2String({
  method,
  path,
  rawQuery = "",
  timestampSec,
  serviceId = "adtis-node-core",
  requestId,
  actorId,
  context = "INTERNAL",
  caps = "",
  bodySha256 = EMPTY_BODY_SHA256,
}) {
  const normQuery = normalizeQuery(rawQuery);
  const sortedCaps = normalizeCaps(caps);
  return [
    "v2",
    String(method || "GET").toUpperCase().trim(),
    String(path || "/"),
    normQuery,
    String(timestampSec),
    String(serviceId).trim(),
    String(requestId).trim(),
    String(actorId).trim(),
    String(context).trim(),
    sortedCaps,
    String(bodySha256).toLowerCase().trim(),
  ].join("\n");
}

export function signInternalHeaders({
  secret,
  keyId = "default",
  serviceId = "adtis-node-core",
  method,
  path,
  rawQuery = "",
  actorId = "adtis-node-bridge",
  context = "INTERNAL",
  caps = "superadmin.manage",
  bodyString = "",
  requestId = crypto.randomUUID(),
  timestampSec = Math.floor(Date.now() / 1000),
}) {
  if (!validateSecretEntropy(secret)) {
    throw new Error("STRONG_HMAC_SECRET_REQUIRED");
  }
  let urlPath = String(path || "/");
  let q = String(rawQuery || "");
  if (urlPath.includes("?")) {
    const idx = urlPath.indexOf("?");
    if (!q) q = urlPath.slice(idx + 1);
    urlPath = urlPath.slice(0, idx);
  }
  const ts = String(timestampSec);
  const sortedCaps = normalizeCaps(caps);
  const bodySha = bodySha256Hex(bodyString);
  const canonical = canonicalV2String({
    method,
    path: urlPath,
    rawQuery: q,
    timestampSec: ts,
    serviceId,
    requestId,
    actorId,
    context,
    caps: sortedCaps,
    bodySha256: bodySha,
  });
  const sig = crypto
    .createHmac("sha256", String(secret).trim())
    .update(canonical, "utf8")
    .digest("hex");
  return {
    "X-ADTIS-Auth-Version": "v2",
    "X-ADTIS-Key-Id": String(keyId || "default"),
    "X-ADTIS-Service": String(serviceId),
    "X-ADTIS-Request-Id": String(requestId),
    "X-ADTIS-Internal-Ts": ts,
    "X-ADTIS-Body-Sha256": bodySha,
    "X-ADTIS-Actor": String(actorId),
    "X-ADTIS-Context": String(context),
    "X-ADTIS-Caps": sortedCaps,
    "X-ADTIS-Internal-Sig": sig,
  };
}

export function createGoEngineClient(options = {}) {
  const baseUrl = String(
    options.baseUrl ?? process.env.ANALYTICS_GO_URL ?? "",
  ).replace(/\/+$/, "");
  const secret = String(
    options.secret ?? process.env.ANALYTICS_GO_SECRET ?? "",
  ).trim();
  const keyId = String(
    options.keyId ?? process.env.ANALYTICS_GO_KEY_ID ?? "default",
  ).trim();
  const serviceId = String(
    options.serviceId ?? process.env.ANALYTICS_GO_SERVICE_ID ?? "adtis-node-core",
  ).trim();
  const timeoutMs = Number(options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  const secretValid = validateSecretEntropy(secret);

  async function requestJson(
    method,
    pathWithQuery,
    { actorId, context, caps, body } = {},
  ) {
    if (!baseUrl) {
      return { ok: false, status: 503, error: "GO_URL_UNCONFIGURED" };
    }
    if (!secretValid) {
      return { ok: false, status: 503, error: "STRONG_HMAC_SECRET_REQUIRED" };
    }

    const bodyString = body !== undefined ? JSON.stringify(body) : "";
    const headers = signInternalHeaders({
      secret,
      keyId,
      serviceId,
      method,
      path: pathWithQuery,
      actorId: actorId || "adtis-node-bridge",
      context: context || "INTERNAL",
      caps: caps || "superadmin.manage",
      bodyString,
    });
    if (body !== undefined) {
      headers["Content-Type"] = "application/json";
    }
    try {
      const res = await fetch(`${baseUrl}${pathWithQuery}`, {
        method,
        headers,
        body: body !== undefined ? bodyString : undefined,
        signal: AbortSignal.timeout(timeoutMs),
      });
      const text = await res.text();
      let data = null;
      try {
        data = text ? JSON.parse(text) : null;
      } catch {
        data = { raw: text };
      }
      return { ok: res.ok, status: res.status, data };
    } catch (err) {
      return {
        ok: false,
        status: 503,
        error: err?.name === "TimeoutError" ? "GO_TIMEOUT" : "GO_UNREACHABLE",
      };
    }
  }

  return {
    baseUrl,
    hasValidSecret: secretValid,
    async checkHealth() {
      if (!baseUrl) return { available: false, reason: "GO_URL_UNCONFIGURED" };
      if (!secretValid) {
        return { available: false, reason: "STRONG_HMAC_SECRET_REQUIRED" };
      }
      try {
        const res = await fetch(`${baseUrl}/v1/ready`, {
          signal: AbortSignal.timeout(800),
        });
        if (!res.ok) {
          const fallbackRes = await fetch(`${baseUrl}/v1/health`, {
            signal: AbortSignal.timeout(800),
          });
          if (!fallbackRes.ok) {
            return { available: false, status: fallbackRes.status };
          }
          return { available: false, degraded: true, reason: "GO_NOT_READY", status: res.status };
        }
        return { available: true, ...(await res.json()) };
      } catch {
        return { available: false };
      }
    },

    async ingestEvents(events, actorId = "adtis-node-bridge") {
      if (!Array.isArray(events) || events.length === 0) {
        return { ok: true, skipped: true };
      }
      return requestJson("POST", "/v1/events/ingest", {
        actorId,
        context: "INTERNAL",
        caps: "superadmin.manage",
        body: { events },
      });
    },

    async revokeActor(actorId, ttlSeconds = 900) {
      if (!actorId) return { ok: false };
      return requestJson("POST", "/v1/auth/revoke", {
        actorId: "adtis-node-bridge",
        context: "INTERNAL",
        caps: "superadmin.manage",
        body: { actor_id: String(actorId), ttl_seconds: ttlSeconds },
      });
    },

    async getRuntimeSnapshot(actorId = "superadmin") {
      if (!baseUrl || !secretValid) {
        return {
          available: false,
          mode: "node-fallback",
          reason: !baseUrl ? "GO_URL_UNCONFIGURED" : "STRONG_HMAC_SECRET_REQUIRED",
          url: baseUrl || null,
          checked_at: new Date().toISOString(),
        };
      }
      const health = await this.checkHealth();
      if (!health.available) {
        return {
          available: false,
          mode: "node-fallback",
          reason: health.reason || "GO_UNREACHABLE",
          url: baseUrl,
          checked_at: new Date().toISOString(),
        };
      }
      const [metricsRes, indicatorsRes, workersRes] = await Promise.all([
        requestJson("GET", "/v1/metrics", { actorId }),
        requestJson("GET", "/v1/indicators?limit=12", { actorId }),
        requestJson("GET", "/v1/workers/status", { actorId }),
      ]);
      return {
        available: true,
        mode: "go-engine",
        url: baseUrl,
        checked_at: new Date().toISOString(),
        health,
        metrics: metricsRes.ok ? metricsRes.data : null,
        indicators: indicatorsRes.ok ? indicatorsRes.data : null,
        workers: workersRes.ok ? workersRes.data : null,
      };
    },
  };
}
