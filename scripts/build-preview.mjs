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
      average: Math.round(pub.reduce((n, s) => n + s.index, 0) / pub.length),
      flags: pub.reduce((n, s) => n + s.flags, 0),
      flagged: pub.filter((s) => s.flags > 0).length,
      bands: ["Madura", "Estruturada", "Em desenvolvimento", "Inicial"].map(
        (name) => ({
          name,
          count: pub.filter((s) => s.maturity === name).length,
          percent: Math.round(
            (pub.filter((s) => s.maturity === name).length / pub.length) * 100,
          ),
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
writeFileSync(
  "dist/demo-data.json",
  JSON.stringify({
    internal: scope(initialStartups),
    viewer: scope(initialStartups.filter((s) => s.state === "PUBLICADA")),
  }),
);
