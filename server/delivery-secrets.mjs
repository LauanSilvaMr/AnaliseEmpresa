import { emailBrand } from "./integrations/email-message.mjs";
import { deliveryFailure, deliveryDiagnostic } from "./delivery-diagnostics.mjs";
import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
  randomInt,
  createHash,
} from "node:crypto";
const decode = (key) => {
  if (typeof key !== "string" || !/^[a-f0-9]{64}$/.test(key))
    throw Error("DELIVERY_KEY_REQUIRED");
  return Buffer.from(key, "hex");
};
export function accessSecret(purpose, key) {
  return protectAccessToken(purpose, randomBytes(32).toString("hex"), key);
}
export function protectAccessToken(purpose, token, key) {
  if (!["INVITE", "RECOVERY"].includes(purpose) || !/^[a-f0-9]{64}$/.test(token)) throw Error("INVALID_ACCESS_TOKEN");
  const digest = createHash("sha256").update(token).digest("hex");
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", decode(key), iv);
  cipher.setAAD(Buffer.from(purpose + ":" + digest));
  const content = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  return {
    token,
    digest,
    ciphertext: Buffer.concat([iv, cipher.getAuthTag(), content]).toString(
      "base64",
    ),
  };
}
export function revealSecret({ purpose, digest, ciphertext }, key) {
  const data = Buffer.from(ciphertext, "base64");
  if (data.length !== 92) throw Error("INVALID_DELIVERY_SECRET");
  const cipher = createDecipheriv(
    "aes-256-gcm",
    decode(key),
    data.subarray(0, 12),
  );
  cipher.setAuthTag(data.subarray(12, 28));
  cipher.setAAD(Buffer.from(purpose + ":" + digest));
  const token = Buffer.concat([
    cipher.update(data.subarray(28)),
    cipher.final(),
  ]).toString("utf8");
  if (createHash("sha256").update(token).digest("hex") !== digest)
    throw Error("INVALID_DELIVERY_SECRET");
  return token;
}
export function emailVerificationCode() {
  return randomInt(0, 100_000_000).toString().padStart(8, "0");
}
export function emailVerificationVerifier({ code, digest, login }, key) {
  if (!/^\d{8}$/.test(code) || !/^[a-f0-9]{64}$/.test(digest))
    throw Error("INVALID_EMAIL_VERIFICATION");
  return createHmac("sha256", decode(key))
    .update("adtis-email-verification-v1\0")
    .update(digest)
    .update("\0")
    .update(String(login).trim().toLowerCase())
    .update("\0")
    .update(code)
    .digest("hex");
}

export function activationPhraseVerifier({ phrase, digest, login }, key) {
  if (
    typeof phrase !== "string" ||
    typeof login !== "string" ||
    !/^[a-f0-9]{64}$/.test(digest)
  ) {
    throw Error("INVALID_ACTIVATION_PHRASE");
  }

  const normalizedPhrase = phrase.normalize("NFC").trim();

  if (
    normalizedPhrase.length < 16 ||
    normalizedPhrase.length > 256 ||
    Buffer.byteLength(normalizedPhrase, "utf8") > 512
  ) {
    throw Error("INVALID_ACTIVATION_PHRASE");
  }

  return createHmac("sha256", decode(key))
    .update("adtis-activation-phrase-v1\0")
    .update(digest)
    .update("\0")
    .update(login.trim().toLowerCase())
    .update("\0")
    .update(normalizedPhrase, "utf8")
    .digest("hex");
}

export function sealVerificationCode(code, digest, key) {
  if (!/^\d{8}$/.test(code) || !/^[a-f0-9]{64}$/.test(digest))
    throw Error("INVALID_EMAIL_VERIFICATION");
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", decode(key), iv);
  cipher.setAAD(Buffer.from("VERIFY:" + digest));
  const content = Buffer.concat([cipher.update(code, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), content]).toString("base64");
}
export function revealVerificationCode({ digest, verificationCiphertext }, key) {
  const data = Buffer.from(verificationCiphertext, "base64");
  if (data.length !== 36 || !/^[a-f0-9]{64}$/.test(digest))
    throw Error("INVALID_EMAIL_VERIFICATION");
  const cipher = createDecipheriv(
    "aes-256-gcm",
    decode(key),
    data.subarray(0, 12),
  );
  cipher.setAuthTag(data.subarray(12, 28));
  cipher.setAAD(Buffer.from("VERIFY:" + digest));
  const code = Buffer.concat([
    cipher.update(data.subarray(28)),
    cipher.final(),
  ]).toString("utf8");
  if (!/^\d{8}$/.test(code)) throw Error("INVALID_EMAIL_VERIFICATION");
  return code;
}
// Test transport captures only in memory. No token files, logs, URL query strings or admin response.
export function createDeliveryWorker({
  claim,
  markDelivered,
  release,
  transport,
  key,
  origin,
}) {
  validateDeliverySettings(key, origin);
  return async function deliverOne() {
    const item = await claim();
    if (!item) return false;
    let stage = 'decode';
    try {
      const token = revealSecret(item, key);
      const code = item.verificationCiphertext
        ? revealVerificationCode(item, key)
        : undefined;
      stage = 'transport';
      const receipt = await transport({
        to: item.login,
        dedupe: item.deliveryDedupe || item.digest,
        subject:
          (item.purpose === "INVITE" ? "Convite " : "Recuperação ") + emailBrand,
        url: origin + "/#acesso/" + item.purpose.toLowerCase() + "/" + token,
        code,
        ...(item.selfRegistration === true && item.purpose === 'INVITE' ? {selfRegistration: true} : {}),
      });
      stage = "settle";
      return (await markDelivered(item.digest, receipt?.providerMessageId)) !== false;
    } catch (error) {
      const failure=deliveryFailure(error, stage);
      try { await release(item.digest, deliveryDiagnostic(failure)); }
      catch { throw deliveryFailure(null, "release"); }
      throw failure;
    }
  };
}

export function validateDeliverySettings(key, origin) {
  decode(key);
  let location;
  try {
    location = new URL(origin);
  } catch {
    throw Error("INVALID_MAIL_ORIGIN");
  }
  if (location.origin !== origin ||
      (location.protocol !== "https:" && !(location.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(location.hostname))))
    throw Error("INVALID_MAIL_ORIGIN");
}
