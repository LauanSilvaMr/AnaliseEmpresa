import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { DomainError, insist } from "../domain.mjs";

const states = new Map([
  ["email.sent", "ACCEPTED"],
  ["email.delivery_delayed", "DEFERRED"],
  ["email.delivered", "DELIVERED"],
  ["email.bounced", "BOUNCED"],
  ["email.complained", "COMPLAINED"],
  ["email.failed", "FAILED"],
  ["email.suppressed", "SUPPRESSED"],
]);
function hasTransactionalTag(tags) {
  if (!tags) return false;
  if (Array.isArray(tags)) {
    return tags.some(
      (tag) => tag && typeof tag === "object" && tag.name === "adtis_transactional" && String(tag.value) === "1",
    );
  }
  return typeof tags === "object" && String(tags.adtis_transactional) === "1";
}
const messageIdPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const timestampPattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?Z$/;

export function createResendWebhook({ secret, clock, record }) {
  if (!secret) return null;
  if (!/^whsec_[A-Za-z0-9+/]+={0,2}$/.test(secret)) throw Error("RESEND_WEBHOOK_SECRET_INVALID");
  const key = Buffer.from(secret.slice(6), "base64");
  if (key.length < 16 || key.length > 128) throw Error("RESEND_WEBHOOK_SECRET_INVALID");

  return async function handleResendWebhook(headers, readBytes) {
    const id = headers["svix-id"];
    const timestamp = headers["svix-timestamp"];
    const signature = headers["svix-signature"];
    const now = clock();
    const fail = () => new DomainError(401, "INVALID_WEBHOOK_SIGNATURE", "Assinatura do webhook inválida.");
    if (
      typeof id !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(id) ||
      typeof timestamp !== "string" || !/^\d{10}$/.test(timestamp) ||
      Math.abs(now - Number(timestamp) * 1000) > 300_000 ||
      typeof signature !== "string" || signature.length > 1024
    ) throw fail();

    const bytes = await readBytes();
    const digest = createHmac("sha256", key).update(id + "." + timestamp + ".").update(bytes).digest();
    const valid = signature.split(" ").some((part) =>
      /^v1,[A-Za-z0-9+/]{43}=$/.test(part) &&
      timingSafeEqual(digest, Buffer.from(part.slice(3), "base64"))
    );
    if (!valid) throw fail();

    let event;
    try { event = JSON.parse(bytes.toString("utf8")); }
    catch { throw new DomainError(400, "INVALID_WEBHOOK_PAYLOAD", "Evento do webhook inválido."); }
    const state = states.get(event?.type);
    if (!state || !hasTransactionalTag(event?.data?.tags)) return;
    const { email_id: emailId } = event.data;
    const { created_at: createdAt } = event;
    const eventTime = Date.parse(createdAt);
    insist(
      typeof emailId === "string" && messageIdPattern.test(emailId) &&
      typeof createdAt === "string" && timestampPattern.test(createdAt) &&
      Number.isFinite(eventTime) && eventTime <= now + 300_000,
      400, "INVALID_WEBHOOK_PAYLOAD", "Evento do webhook inválido.",
    );
    if (eventTime < now - 30 * 86400_000) return;
    const found = await record({ eventId:id, payloadHash:createHash('sha256').update(bytes).digest('hex'), emailId, state, createdAt });
    insist(found, 503, "DELIVERY_RECEIPT_PENDING", "Não foi possível persistir o recibo de entrega.");
  };
}
