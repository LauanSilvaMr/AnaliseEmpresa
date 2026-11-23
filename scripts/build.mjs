/**
 * The React/Vite frontend has been intentionally deleted.
 * The Node.js ESM backend runs without compilation. This command now validates
 * server and shared syntax instead of creating a placeholder or demo frontend.
 */
import { readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { resolve, join } from "node:path";
import { execFileSync } from "node:child_process";
process.chdir(resolve(import.meta.dirname, ".."));
async function collect(dir) {
  const files = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...await collect(path));
    else if (entry.isFile() && path.endsWith(".mjs")) files.push(path);
  }
  return files;
}
const files = [...await collect("server"), ...await collect("shared")];
for (const file of files) execFileSync(process.execPath, ["--check", file], { stdio: "pipe" });
console.log("Backend: " + files.length + " arquivos verificados.");
if (existsSync("frontend/index.html")) {
  execFileSync(process.execPath, ["tools/verify.mjs"], { cwd: "frontend", stdio: "inherit" });
  execFileSync(process.execPath, ["tools/build.mjs"], { cwd: "frontend", stdio: "inherit" });
  console.log("Layout ZIP aprovado compilado em frontend/dist/. Este build é visual/demonstrativo.");
} else {
  console.log("Frontend não importado. Execute npm run frontend:import -- <arquivo.zip>.");
}
