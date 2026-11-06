/**
 * GUIA DE LEITURA — scripts/build-preview.mjs
 * Função: Compilação da demonstração estática com exemplos fictícios.
 * Efeitos: Recria dist e escreve fixtures demonstrativas; não exporta o banco de desenvolvimento.
 * Manutenção: Exemplos de demonstração. Não usar esta saída como instalação integrada com persistência.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
// Build-time fixtures only; never exports the development database.
import { summarizeEvaluations } from "../server/evaluation-metrics.mjs";
import { initialStartups } from "../src/data.js";
import { mkdirSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
function scope(items) {
  const pub = items.filter((s) => s.state === "PUBLICADA");
  return {
    items,
    metrics: {
      evaluation: summarizeEvaluations([]),
      startups: items.length,
      published: pub.length,
      inProgress: items.filter((s) =>
        ["EM_TRIAGEM", "EM_AUDITORIA", "EM_REVISAO"].includes(s.state),
      ).length,
      inReview: items.filter((s) => s.state === "EM_REVISAO").length,
      average: pub.length
        ? Math.round(pub.reduce((n, s) => n + s.index, 0) / pub.length)
        : 0,
      flags: pub.reduce((n, s) => n + s.flags, 0),
      flagged: pub.filter((s) => s.flags > 0).length,
      bands: ["Madura", "Estruturada", "Em desenvolvimento", "Inicial"].map(
        (name) => ({
          name,
          count: pub.filter((s) => s.maturity === name).length,
          percent: pub.length
            ? Math.round(
                (pub.filter((s) => s.maturity === name).length / pub.length) *
                  100,
              )
            : 0,
        }),
      ),
    },
  };
}
execFileSync(process.execPath, ["node_modules/vite/bin/vite.js", "build"], {
  env: { ...process.env, VITE_STATIC_DEMO: "true" },
  stdio: "inherit",
});
mkdirSync("dist", { recursive: true });
// Server-side build calculates each possible fictional subset. The browser only selects it.
if (initialStartups.length > 12)
  throw Error(
    "Rever pré-cálculo de métricas para uma fixture maior que 12 startups.",
  );
const metricScopes = {};
for (let mask = 0; mask < 2 ** initialStartups.length; mask++) {
  const items = initialStartups.filter((_, i) => mask & (1 << i));
  metricScopes[
    items
      .map((s) => s.id)
      .sort()
      .join(",")
  ] = scope(items).metrics;
}
writeFileSync(
  "dist/demo-data.json",
  JSON.stringify({
    metricScopes,
    internal: scope(initialStartups),
    viewer: scope(initialStartups.filter((s) => s.state === "PUBLICADA")),
  }),
);

// This is a development evidence snapshot, never a claim of a live production connection.
let developmentEvidence = null;
if (existsSync(".local/database-verification.json")) {
  const report = JSON.parse(
    readFileSync(".local/database-verification.json", "utf8"),
  );
  developmentEvidence = {
    checkedAt: report.checkedAt,
    checks: report.checks.map(({ id, label, status, detail }) => ({
      id,
      label,
      status,
      detail,
    })),
  };
}
writeFileSync(
  "dist/database-status.json",
  JSON.stringify({
    source: "static-demo",
    environment: "production",
    status: "not_connected",
    production: { configured: false },
    checks: [
      {
        id: "provider",
        label: "Provedor de banco",
        status: "pending",
        detail:
          "Supabase ainda precisa ser adicionado e conectado nesta conversa.",
      },
      {
        id: "connection",
        label: "Conexão do site ao PostgreSQL",
        status: "pending",
        detail: "Nenhuma conexão de produção foi estabelecida ou validada.",
      },
      {
        id: "runtime-isolation",
        label: "Isolamento em produção",
        status: "pending",
        detail: "A validar no projeto de produção após aplicar as migrações.",
      },
      {
        id: "admin-auth",
        label: "Autenticação real do administrador",
        status: "pending",
        detail: "O login demonstrativo não deve liberar gravações de produção.",
      },
    ],
    developmentEvidence,
  }),
);
