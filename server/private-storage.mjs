import { mkdir, open, realpath, lstat, unlink } from "node:fs/promises";
import { constants } from "node:fs";
import { resolve, join } from "node:path";
import { randomBytes, createHash } from "node:crypto";
// Scanner is mandatory; lack of inspection never means clean. No files are written to public/dist.
export function createPrivateStorage({
  root,
  scan,
  maxBytes = 10 * 1024 * 1024,
} = {}) {
  if (
    !root ||
    !resolve(root).startsWith(resolve(process.cwd()) + "/") ||
    /(?:^|\/)(?:public|dist|node_modules)(?:\/|$)/.test(resolve(root))
  )
    throw Error("PRIVATE_STORAGE_ROOT_REQUIRED");
  const objectPath = (key) => {
    if (!/^[a-f0-9]{64}$/.test(key)) throw Error("INVALID_OBJECT_KEY");
    return join(resolve(root), key);
  };
  const verifyRoot = async () => {
    const actual = await realpath(root),
      base = await realpath(process.cwd()),
      stat = await lstat(root);
    if (
      actual !== resolve(root) ||
      !actual.startsWith(base + "/") ||
      !stat.isDirectory() ||
      (stat.mode & 0o077) !== 0
    )
      throw Error("UNSAFE_STORAGE_ROOT");
  };
  return {
    async put(bytes, { name, mime }) {
      if (typeof scan !== "function") throw Error("SCANNER_UNAVAILABLE");
      if (!Buffer.isBuffer(bytes) || !bytes.length || bytes.length > maxBytes)
        throw Error("INVALID_FILE_SIZE");
      const signature = bytes.subarray(0, 8);
      const valid =
        (mime === "application/pdf" &&
          signature.subarray(0, 5).toString() === "%PDF-") ||
        (mime === "image/png" &&
          signature.equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) ||
        (mime === "image/jpeg" &&
          bytes[0] === 255 &&
          bytes[1] === 216 &&
          bytes[2] === 255);
      const extension =
        mime === "application/pdf"
          ? /\.pdf$/i
          : mime === "image/png"
            ? /\.png$/i
            : /\.jpe?g$/i;
      if (
        !valid ||
        typeof name !== "string" ||
        name.length > 200 ||
        /[\\/\u0000-\u001f]/.test(name) ||
        !extension.test(name)
      )
        throw Error("FILE_TYPE_MISMATCH");
      await mkdir(resolve(root), { recursive: true, mode: 0o700 });
      await verifyRoot();
      const key = randomBytes(32).toString("hex"),
        path = objectPath(key);
      const file = await open(path, "wx", 0o600);
      try {
        await file.writeFile(bytes);
        await file.close();
        if ((await scan(path)) !== "CLEAN") throw Error("FILE_REJECTED");
        return {
          key,
          size: bytes.length,
          sha256: createHash("sha256").update(bytes).digest("hex"),
          name,
          mime,
          state: "CLEAN",
        };
      } catch (e) {
        await file.close().catch(() => {});
        await unlink(path).catch(() => {});
        throw e;
      }
    },
    async get(key) {
      const path = objectPath(key);
      await verifyRoot();
      const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
      try {
        return await file.readFile();
      } finally {
        await file.close();
      }
    },
    async discard(key) {
      await unlink(objectPath(key));
    },
  };
}
