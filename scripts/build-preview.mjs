// Build-time fixtures only; never exports the development database.
import { initialStartups } from "../src/data.js";
import { mkdirSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
function scope(items) {
  const pub = items.filter((s) => s.state === "PUBLICADA");
  return {
    items,
    metrics: {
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
