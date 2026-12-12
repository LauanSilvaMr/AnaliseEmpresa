/**
 * Empacota as telas React/TypeScript do shell ADTIS:
 *  - Visão Geral (src/features/overview)  → src/shell/overview-app.js        (index.html)
 *  - Central de Análises (src/features/analyses) → src/panels/analises/analises-app.js (pages/analises.html)
 *  - Adicionar startup (src/features/startup-registration) → src/shell/cadastro-startup-app.js (index.html)
 * React e ReactDOM vêm dos UMD de /vendor já carregados pela página (window.React / window.ReactDOM),
 * sem uma segunda cópia no pacote.
 */
import { resolve } from "node:path";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";

const root = resolve(import.meta.dirname, "..");

const reactGlobal = {
  name: "react-global",
  setup(build) {
    build.onResolve({ filter: /^react(-dom)?(\/client|\/jsx-runtime)?$/ }, (args) => ({
      path: args.path,
      namespace: "react-global",
    }));
    build.onLoad({ filter: /.*/, namespace: "react-global" }, (args) => {
      if (args.path === "react/jsx-runtime") {
        return {
          contents:
            "const R=window.React;" +
            "const jsx=(t,p,k)=>R.createElement(t,k===undefined?p:{...p,key:k});" +
            "export {jsx,jsx as jsxs};export const Fragment=R.Fragment;",
          loader: "js",
        };
      }
      const name = args.path.startsWith("react-dom") ? "ReactDOM" : "React";
      return { contents: `module.exports=window.${name};`, loader: "js" };
    });
  },
};

const pacotes = [
  { nome: "Metodologia DISEC", entrada: "frontend/src/features/methodology/main.tsx", saida: "frontend/src/features/methodology/dashboard-app.js", origem: "src/features/methodology" },
  { nome: "Visão Geral", entrada: "frontend/src/features/overview/main.tsx", saida: "frontend/src/shell/overview-app.js", origem: "src/features/overview" },
  { nome: "Central de Análises", entrada: "frontend/src/features/analyses/main.tsx", saida: "frontend/src/panels/analises/analises-app.js", origem: "src/features/analyses" },
  { nome: "Adicionar startup", entrada: "frontend/src/features/startup-registration/main.tsx", saida: "frontend/src/shell/cadastro-startup-app.js", origem: "src/features/startup-registration" },
];

export async function buildOverview({ minify = true } = {}) {
  const esbuild = await import("esbuild");
  for (const p of pacotes) {
    await esbuild.build({
      absWorkingDir: root,
      entryPoints: [p.entrada],
      outfile: p.saida,
      bundle: true,
      format: "iife",
      target: "es2020",
      jsx: "automatic",
      minify,
      legalComments: "none",
      banner: { js: `// Gerado por scripts/build-overview.mjs a partir de ${p.origem} — não editar.` },
      plugins: [reactGlobal],
      logLevel: "warning",
    });
  }
  // Cada versão do cadastro usa uma URL própria para invalidar scripts antigos no navegador.
  const cadastro = "frontend/src/shell/cadastro-startup-app.js";
  const version = createHash("sha256").update(await readFile(resolve(root, cadastro))).digest("hex").slice(0, 12);
  const index = resolve(root, "frontend/index.html");
  const html = await readFile(index, "utf8");
  await writeFile(index, html.replace(/src="\/src\/shell\/cadastro-startup-app\.js(?:\?v=[^"]*)?"/, `src="/src/shell/cadastro-startup-app.js?v=${version}"`));
  return pacotes.map((p) => p.saida);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const saida of await buildOverview()) console.log(`Gerado: ${saida}`);
}
