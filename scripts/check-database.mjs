/**
 * GUIA DE LEITURA — scripts/check-database.mjs
 * Função: Execução do diagnóstico de segurança e conexão do banco.
 * Efeitos: Consulta o diagnóstico e salva relatório sanitizado em .local.
 * Manutenção: Apresentação operacional. Corrigir a causa dos erros, sem omitir verificações.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { pool } from "../server/repository.mjs";
import { databaseStatus } from "../server/database-status.mjs";
try {
  const report = await databaseStatus(pool, { integrated: true });
  mkdirSync(".local", { recursive: true });
  writeFileSync(
    ".local/database-verification.json",
    JSON.stringify(report, null, 2) + "\n",
    { mode: 0o600 },
  );
  for (const c of report.checks)
    console.log(
      `${c.status === "passed" ? "OK" : "FALHA"} · ${c.label} · ${c.detail}`,
    );
  console.log(
    "Diagnóstico sanitizado salvo em .local/database-verification.json",
  );
  if (report.status !== "healthy") process.exitCode = 1;
} finally {
  await pool.end();
}
