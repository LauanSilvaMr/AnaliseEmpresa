import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { DomainError } from "./domain.mjs";
const run = promisify(execFile);
export function createClamScanner({
  binary = process.env.ADTIS_SCANNER_PATH || "clamscan",
  database = process.env.ADTIS_SCANNER_DATABASE,
  env = process.env,
  timeout = 15000,
} = {}) {
  return async (path) => {
    try {
      const r = await run(
        binary,
        ["--no-summary", ...(database ? ["--database=" + database] : []), path],
        { timeout, maxBuffer: 16384, env },
      );
      return /: OK\s*$/.test(r.stdout) ? "CLEAN" : "REJECTED";
    } catch (e) {
      if (e.code === 1) return "REJECTED";
      throw new DomainError(
        503,
        "SCANNER_UNAVAILABLE",
        "Inspeção de arquivo indisponível. Tente novamente.",
      );
    }
  };
}
