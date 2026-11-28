import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { TextDecoder } from "node:util";
import { childPayload, childUuid, childVersion } from "./child-payload.mjs";
import { DomainError, insist } from "./domain.mjs";
import { createRequestLimiter } from "./request-limits.mjs";

const name = /^[a-z0-9][a-z0-9_-]{0,39}$/;
const hex64 = /^[0-9a-f]{64}$/;
const keyValue = /^[a-zA-Z0-9_-]{43,128}$/;
const idempotency = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/;
const utf8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

function credentialMap(raw) {
  if (!raw) return new Map();
  let entries;
  try { entries = JSON.parse(raw); }
  catch { throw Error("INVALID_CHILD_CREDENTIALS"); }
  if (!Array.isArray(entries) || entries.length < 1 || entries.length > 64) {
    throw Error("INVALID_CHILD_CREDENTIALS");
  }
  const result = new Map();
  const usedApiKeys = new Set();
  const usedSigningKeys = new Set();
  for (const entry of entries) {
    const { instance, keyId, apiKey, secret } = entry ?? {};
    if (typeof instance !== "string" || !name.test(instance) ||
        typeof keyId !== "string" || !name.test(keyId) ||
        typeof apiKey !== "string" || !keyValue.test(apiKey) ||
        typeof secret !== "string" || !hex64.test(secret) ||
        result.has(instance + ":" + keyId) || usedApiKeys.has(apiKey) || usedSigningKeys.has(secret)) {
      throw Error("INVALID_CHILD_CREDENTIALS");
    }
    result.set(instance + ":" + keyId, {
      apiKeyDigest: createHash("sha256").update(apiKey).digest(),
      macKey: Buffer.from(secret, "hex"),
    });
    usedApiKeys.add(apiKey);
    usedSigningKeys.add(secret);
  }
  return result;
}

function route(method, pathname) {
  const [, namespace, resource, id, extra] = pathname.split("/");
  if (namespace !== "v1" || extra !== undefined) return null;
  if (method === "POST" && resource === "titular" && id === "exportar") return { kind: "exportacao", id: null };
  if (resource === "diagnosticos" && childUuid.test(id ?? "")) {
    if (method === "PUT") return { kind: "diagnostico", id };
    if (method === "DELETE") return { kind: "exclusao", id };
  }
  if (method === "PUT" && resource === "formularios" && childVersion.test(id ?? "")) {
    return { kind: "formulario", id };
  }
  if (method === "POST" && id === undefined && ["eventos", "presenca", "sessoes"].includes(resource)) {
    return { kind: resource, id: null };
  }
  return null;
}

export function createChildReceiver({ credentials, clock = Date.now, save }) {
  const keys = credentialMap(credentials);
  const limit = createRequestLimiter({ clock, maxRequests: 120, capacity: keys.size || 1 });
  return async function receive(req, pathname, readBytes) {
    const target = route(req.method, pathname);
    insist(keys.size && target && req.url === pathname, 404, "NOT_FOUND", "Recurso não encontrado.");
    const {
      "x-adtis-protocol": protocol, "x-child-instance": instance, "x-key-id": keyId,
      "x-api-key": apiKey, "x-timestamp": timestamp, "x-request-id": requestId,
      "idempotency-key": idem, "x-signature": signature,
    } = req.headers;
    const valid = (value, pattern) => typeof value === "string" && pattern.test(value);
    const now = clock();
    const delay = now - Number(timestamp) * 1000;
    const unauthorized = () => new DomainError(401, "INVALID_CHILD_AUTH", "Credencial ou assinatura da integração inválida.");
    if (protocol !== "2" || !valid(instance, name) || !valid(keyId, name) ||
        !valid(apiKey, keyValue) || !valid(timestamp, /^\d{10}$/) || delay < -30_000 || delay > 300_000 ||
        !valid(requestId, childUuid) || !valid(idem, idempotency) || !valid(signature, hex64)) {
      throw unauthorized();
    }
    const key = keys.get(instance + ":" + keyId);
    if (!key || !timingSafeEqual(createHash("sha256").update(apiKey).digest(), key.apiKeyDigest)) {
      throw unauthorized();
    }
    const bytes = await readBytes();
    const prefix = ["ADTIS-CHILD-V2", instance, keyId, req.method, pathname, timestamp, requestId, idem, ""].join("\n");
    const expected = createHmac("sha256", key.macKey).update(prefix).update(bytes).digest();
    if (!timingSafeEqual(expected, Buffer.from(signature, "hex"))) throw unauthorized();
    insist(limit.allow(instance), 429, "CHILD_RATE_LIMIT", "Muitas requisições da instância. Tente novamente em um minuto.");

    let input;
    try { input = JSON.parse(utf8.decode(bytes)); }
    catch { throw new DomainError(400, "INVALID_JSON", "JSON inválido."); }
    const payload = childPayload(target.kind, target.id, input, now);
    const payloadHash = createHash("sha256").update(req.method + "\n" + pathname + "\n").update(bytes).digest("hex");
    const result = await save({
      instance, requestId, idem, payloadHash, kind: target.kind, id: target.id, payload,
    });
    if (result.error === "replay" || result.error === "conflict") {
      throw new DomainError(409, result.error === "replay" ? "CHILD_REPLAY" : "CHILD_CONTENT_CONFLICT",
        "A requisição ou versão já foi utilizada.");
    }
    if (result.error === "deleted") {
      throw new DomainError(410, "CHILD_DIAGNOSTIC_DELETED", "O diagnóstico foi excluído.");
    }
    if (result.error === "catalog") {
      throw new DomainError(422, "CHILD_CATALOG_REQUIRED", "Envie o catálogo correspondente antes do diagnóstico.");
    }
    return result;
  };
}
