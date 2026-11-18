import {
  randomBytes,
  createHmac,
  createCipheriv,
  createDecipheriv,
  timingSafeEqual,
} from "node:crypto";
const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function generateSecret() {
  let bits = 0,
    value = 0,
    out = "";
  for (const b of randomBytes(20)) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += alphabet[(value >>> (bits -= 5)) & 31];
    }
  }
  return out;
}
function decode(secret) {
  let bits = 0,
    value = 0,
    out = [];
  for (const c of secret) {
    const n = alphabet.indexOf(c);
    if (n < 0) throw Error("Invalid TOTP secret");
    value = (value << 5) | n;
    bits += 5;
    if (bits >= 8) out.push((value >>> (bits -= 8)) & 255);
  }
  return Buffer.from(out);
}
export function totp(secret, now = Date.now()) {
  const step = Math.floor(now / 30000),
    counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const hash = createHmac("sha1", decode(secret)).update(counter).digest(),
    offset = hash.at(-1) & 15;
  return ((hash.readUInt32BE(offset) & 0x7fffffff) % 1000000)
    .toString()
    .padStart(6, "0");
}
export function verifyTotp(
  secret,
  code,
  { now = Date.now(), lastStep = -1 } = {},
) {
  if (!/^\d{6}$/.test(code || "")) return null;
  const step = Math.floor(now / 30000);
  for (const s of [step, step - 1, step + 1])
    if (
      s > lastStep &&
      timingSafeEqual(Buffer.from(totp(secret, s * 30000)), Buffer.from(code))
    )
      return s;
  return null;
}
function keyBuffer(key) {
  if (!/^[a-f0-9]{64}$/i.test(key || ""))
    throw Error("IDENTITY_MFA_KEY deve conter 64 caracteres hexadecimais.");
  return Buffer.from(key, "hex");
}
export function encryptSecret(secret, key = process.env.IDENTITY_MFA_KEY) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", keyBuffer(key), iv);
  const data = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), data]
    .map((b) => b.toString("hex"))
    .join(".");
}
export function decryptSecret(value, key = process.env.IDENTITY_MFA_KEY) {
  const [iv, tag, data] = value.split(".").map((v) => Buffer.from(v, "hex"));
  const cipher = createDecipheriv("aes-256-gcm", keyBuffer(key), iv);
  cipher.setAuthTag(tag);
  return Buffer.concat([cipher.update(data), cipher.final()]).toString("utf8");
}
