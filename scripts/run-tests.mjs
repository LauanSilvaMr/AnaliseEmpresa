#!/usr/bin/env node
/**
 * Executor do `npm test`: descobre todos os tests/*.test.mjs, sem lista manual.
 *
 * Testes que abrem navegador (playwright) ou criam/derrubam banco próprio são
 * separados automaticamente pelo conteúdo e só rodam com `--externos`
 * (`npm run test:externos`), porque exigem Chromium e PostgreSQL locais.
 * Testes novos de unidade entram no `npm test` sem editar este arquivo.
 *
 *   node scripts/run-tests.mjs             # unidade (padrão do npm test)
 *   node scripts/run-tests.mjs --externos  # navegador e banco
 *   node scripts/run-tests.mjs --listar    # só mostra a classificação
 */
import { readdirSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join, relative } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dir = join(root, "tests");
const EXTERNO = /from\s+["']playwright["']|\b(CREATE|DROP)\s+DATABASE\b/;

const arquivos = readdirSync(dir)
  .filter((f) => f.endsWith(".test.mjs"))
  .sort()
  .map((f) => join(dir, f));
const externos = arquivos.filter((f) => EXTERNO.test(readFileSync(f, "utf8")));
const unidade = arquivos.filter((f) => !externos.includes(f));

const args = process.argv.slice(2);
const rel = (fs) => fs.map((f) => relative(root, f));
if (args.includes("--listar")) {
  console.log(`unidade (${unidade.length}):\n  ${rel(unidade).join("\n  ")}`);
  console.log(`externos (${externos.length}):\n  ${rel(externos).join("\n  ")}`);
  process.exit(0);
}
const alvo = args.includes("--externos") ? externos : unidade;
const extra = args.filter((a) => a.startsWith("--") && !["--externos", "--listar"].includes(a));
const r = spawnSync(process.execPath, ["--test", ...extra, ...rel(alvo)], {
  cwd: root,
  stdio: "inherit",
});
process.exit(r.status ?? 1);
