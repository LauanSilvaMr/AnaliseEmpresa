
import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCallback);

const KEY_LENGTH = 64;
const PARAMETERS = {
  N: 16384,
  r: 8,
  p: 1,
  maxmem: 64 * 1024 * 1024,
};

export async function hashPassword(password) {
  if (
    typeof password !== "string" ||
    password.length < 12 ||
    Buffer.byteLength(password, "utf8") > 1024
  ) {
    throw new Error("A senha deve ter pelo menos 12 caracteres e no máximo 1024 bytes.");
  }

  const salt = randomBytes(32);
  const derived = await scrypt(password, salt, KEY_LENGTH, PARAMETERS);

  return [
    "scrypt",
    PARAMETERS.N,
    PARAMETERS.r,
    PARAMETERS.p,
    salt.toString("hex"),
    derived.toString("hex"),
  ].join("$");
}

export async function verifyPassword(password, storedHash) {
  if (typeof password !== "string" || typeof storedHash !== "string") {
    return false;
  }

  const parts = storedHash.split("$");

  if (parts.length !== 6 || parts[0] !== "scrypt") {
    return false;
  }

  const [_, n, r, p, saltHex, hashHex] = parts;

  if (
    Number(n) !== PARAMETERS.N ||
    Number(r) !== PARAMETERS.r ||
    Number(p) !== PARAMETERS.p ||
    !/^[a-f0-9]{64}$/.test(saltHex) ||
    !/^[a-f0-9]{128}$/.test(hashHex)
  ) {
    return false;
  }

  if (Buffer.byteLength(password, "utf8") > 1024) {
    return false;
  }

  const salt = Buffer.from(saltHex, "hex");
  const expected = Buffer.from(hashHex, "hex");

  const actual = await scrypt(password, salt, KEY_LENGTH, PARAMETERS);

  return timingSafeEqual(actual, expected);
}
