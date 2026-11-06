/**
 * GUIA DE LEITURA — scripts/package-postgres.mjs
 * Função: Empacotamento dos arquivos de instalação PostgreSQL.
 * Efeitos: Copia db para uma área temporária, calcula hashes e gera ZIP em work.
 * Manutenção: Arquivos distribuídos e documentação; ao mudar SQL, reconstruir o pacote conforme o fluxo
 *   de distribuição.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
  readdirSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { resolve, join, relative } from "node:path";
import { execFileSync } from "node:child_process";
mkdirSync("work", { recursive: true });
const stage = mkdtempSync(resolve("work/analiseempresa-postgres-"));
cpSync("db", join(stage, "db"), { recursive: true });
cpSync("db/self-hosted/README.md", join(stage, "README.md"));
function files(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)],
  );
}
const paths = files(stage).sort();
writeFileSync(
  join(stage, "SHA256SUMS"),
  paths
    .map(
      (p) =>
        createHash("sha256").update(readFileSync(p)).digest("hex") +
        "  " +
        relative(stage, p),
    )
    .join("\n") + "\n",
);
const archive = resolve("work/analiseempresa-postgresql.zip");
execFileSync("python", [
  "-c",
  "import pathlib,sys,zipfile; root=pathlib.Path(sys.argv[1]); archive=zipfile.ZipFile(sys.argv[2],'w',zipfile.ZIP_DEFLATED); [archive.write(p,p.relative_to(root)) for p in sorted(root.rglob('*')) if p.is_file()]; archive.close()",
  stage,
  archive,
]);
console.log("Pacote PostgreSQL gerado: " + archive);
