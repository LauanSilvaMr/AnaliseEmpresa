import { mkdirSync } from "node:fs";
import { resolve, relative } from "node:path";
const docs = resolve(import.meta.dirname, "../docs");
const directory =
  process.env.ADTIS_TEST_ARTIFACT_DIR ||
  resolve(docs, "testes-isolados/manual-" + Date.now());
if (relative(docs, directory).startsWith(".."))
  throw Error(
    "Test artifacts must remain inside this worktree docs directory.",
  );
mkdirSync(directory, { recursive: true });
export const artifactPath = (name) => {
  if (name === "." || name === ".." || !/^[a-zA-Z0-9._-]+$/.test(name))
    throw Error("Invalid test artifact name.");
  return resolve(directory, name);
};
