/**
 * Integrates the ADTIS V3 frontend & PostgreSQL-backed API with ADTIS V4 Web Analytics.
 * Bundles the TypeScript analytics handler, verifies & builds the main shell, and builds web-analytics/.
 */
import { readdir, cp, rm, writeFile, readFile, stat } from "node:fs/promises";
import { resolve, join } from "node:path";
import { execFileSync } from "node:child_process";
import { buildOverview } from "./build-overview.mjs";

process.chdir(resolve(import.meta.dirname, ".."));

const esbuild = await import("esbuild");
await esbuild.build({
  entryPoints: ["server/analytics/analyticsHandler.ts"],
  bundle: true,
  platform: "node",
  format: "esm",
  outfile: "server/analytics/bundle.mjs",
});

async function files(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...await files(path));
    else if (entry.isFile() && path.endsWith(".mjs")) out.push(path);
  }
  return out;
}

for (const f of [...await files("server"), ...await files("shared")]) {
  execFileSync(process.execPath, ["--check", f], { stdio: "inherit" });
}
for (const f of [...await files("frontend/tools")]) {
  execFileSync(process.execPath, ["--check", f], { stdio: "inherit" });
}

await writeFile(
  "frontend/src/child/contact-rules.js",
  "// Generated from shared/contact-rules.mjs by npm run build.\n" +
    await readFile("shared/contact-rules.mjs", "utf8"),
);
await writeFile(
  "frontend/src/access/identity-policy.js",
  "// Generated from shared/institutional-identity.mjs by npm run build.\n" +
    await readFile("shared/institutional-identity.mjs", "utf8"),
);
// Telas React/TypeScript (Visão Geral e Central de Análises); React vem dos UMD de /vendor.
await buildOverview();
await import("./render-dashboard-navigation.mjs");
await stat("frontend/index.html");
execFileSync(process.execPath, ["tools/verify.mjs"], { cwd: "frontend", stdio: "inherit" });
execFileSync(process.execPath, ["tools/build.mjs"], { cwd: "frontend", stdio: "inherit" });

await rm("dist", { recursive: true, force: true });
await cp("frontend/dist", "dist", { recursive: true });
// A página de homologação mantém o comparativo dos indicadores com a interface principal.
await esbuild.build({entryPoints:["frontend/src/app/homologation-main.tsx"],bundle:true,format:"esm",jsx:"automatic",outfile:"dist/v3/assets/homologation.js",minify:true});
const homologationHtml = (await readFile("frontend/v3-homologacao.html","utf8"))
  .replace('/src/app/homologation-main.tsx','/v3/assets/homologation.js')
  .replace('/src/styles/homologation.css','/v3/assets/homologation.css');
await writeFile("dist/v3/v3-homologacao.html",homologationHtml);
// Preserve the existing opt-in React portfolio flow and its regression contract.
await esbuild.build({entryPoints:["frontend/src/app/portfolio-360-main.tsx"],bundle:true,format:"esm",splitting:true,jsx:"automatic",outdir:"dist/v3/assets",entryNames:"portfolio360",minify:true,define:{"process.env.NODE_ENV":'"production"'}});
const portfolioHtml=(await readFile("frontend/v3-acompanhamento-360.html","utf8"))
 .replace('/src/app/portfolio-360-main.tsx','/v3/assets/portfolio360.js')
 .replace('</head>','<link rel="stylesheet" href="/v3/assets/portfolio360.css"></head>');
await writeFile("dist/v3/v3-acompanhamento-360.html",portfolioHtml);

execFileSync(
  process.execPath,
  ["node_modules/vite/bin/vite.js", "build", "--config", "web-analytics/vite.config.ts"],
  { stdio: "inherit" },
);

await writeFile(
  "dist/.adtis-build.json",
  JSON.stringify({ mode: "integrated", source: "adtis-v4-unified", api: "same-origin" }),
);
console.log("ADTIS V4 unificado: painel principal + Web Analytics + API autenticada (dist/).");
