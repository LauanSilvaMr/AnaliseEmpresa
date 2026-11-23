/**
 * Import the user's approved, source-only frontend ZIP without changing its
 * HTML/CSS/JS. Deliberately excludes generated dist/ files.
 *
 * Usage: npm run frontend:import -- "/path/to/ADTIS2_codigo_fonte_corrigido(1).zip"
 */
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { cp, mkdir, mkdtemp, readdir, readFile, rename, rm, stat } from "node:fs/promises";
import { resolve, join, sep } from "node:path";
import { createHash, randomUUID } from "node:crypto";

const repo = resolve(import.meta.dirname, "..");
const archive = process.argv[2] && resolve(process.argv[2]);
if (!archive || !existsSync(archive)) {
  console.error('Informe o caminho do ZIP: npm run frontend:import -- "/caminho/ADTIS2_codigo_fonte_corrigido(1).zip"');
  process.exit(2);
}
const target = join(repo, "frontend");
const scratch = join(repo, ".local");
await mkdir(scratch, { recursive: true });
const temp = await mkdtemp(join(scratch, "approved-frontend-"));
const rootPrefix = "ADTIS2_codigo_fonte/";
let backup = null;
try {
  const names = execFileSync("unzip", ["-Z", "-1", archive], { encoding: "utf8", maxBuffer: 1024 * 1024 }).split(/\r?\n/).filter(Boolean);
  if (names.length < 20 || names.length > 1000 ||
      names.some(name => !name.startsWith(rootPrefix) ||
        name.startsWith("/") || name.includes("\\") ||
        name.split("/").some(part => part === ".." || part === ".")) ||
      !names.includes(rootPrefix + "index.html"))
    throw Error("Arquivo ZIP não corresponde ao pacote ADTIS 2.0 aprovado.");
  const checksum = createHash("sha256").update(await readFile(archive)).digest("hex");
  if (checksum !== "600a41ef680c89497f05753fb1b05ec247e39160b144cce55f5634c4665a5629")
    throw Error("O ZIP enviado difere da versão corrigida que foi aprovada neste chat.");
  const zipStats = await stat(archive);
  if (zipStats.size > 20 * 1024 * 1024)
    throw Error("Arquivo ZIP acima do limite de 20 MB.");
  execFileSync("unzip", ["-q", "-o", archive, "-d", join(temp, "extracted")], { stdio: "pipe" });
  const source = join(temp, "extracted", "ADTIS2_codigo_fonte");
  const expected = ["index.html", "pages", "src", "vendor", "tools", "package.json", "README.md"];
  for (const name of expected) {
    if (!existsSync(join(source, name))) throw Error("Arquivo obrigatório ausente: " + name);
  }
  // The ZIP's verification script validates 5 HTML pages and their local references.
  execFileSync(process.execPath, ["tools/verify.mjs"], { cwd: source, stdio: "inherit" });
  const stage = join(temp, "new-frontend");
  await mkdir(stage);
  for (const name of expected) await cp(join(source, name), join(stage, name), { recursive: true });
  // Prevent symlinks or extra files escaping review boundaries.
  async function verifyNoSymlinks(dir) {
    for (const item of await readdir(dir, { withFileTypes: true })) {
      if (item.isSymbolicLink()) throw Error("Link simbólico não permitido no frontend.");
      if (item.isDirectory()) await verifyNoSymlinks(join(dir, item.name));
    }
  }
  await verifyNoSymlinks(stage);
  if (existsSync(target)) {
    backup = join(scratch, "frontend-backup-" + randomUUID());
    await rename(target, backup);
  }
  try {
    await rename(stage, target);
  } catch (error) {
    if (backup) await rename(backup, target);
    throw error;
  }
  console.log("Frontend aprovado instalado em frontend/. Layout e scripts preservados.");
  console.log("Visualização independente: npm run frontend:review");
  console.log("O ZIP contém dados demonstrativos. A integração às APIs reais ainda deve ser homologada.");
} finally {
  await rm(temp, { recursive: true, force: true });
  if (backup) console.log("Cópia anterior preservada em " + backup.replace(repo + sep, ""));
}
