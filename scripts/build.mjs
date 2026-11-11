/**
 * GUIA DE LEITURA — scripts/build.mjs
 * Função: Compilação da aplicação integrada usada na instalação real.
 * Efeitos: Recria dist e registra o modo integrado, forçando o uso da API real.
 * Manutenção: Opções de build com compatibilidade de hospedagem; não remover o marcador nem habilitar
 *   dados estáticos por engano.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import { build } from "vite";
import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";

process.chdir(resolve(import.meta.dirname, ".."));
// Always use the real API, even after a build of the static demonstration.
process.env.VITE_STATIC_DEMO = "false";
await build({ build: { emptyOutDir: false } });
await writeFile(
  "dist/.adtis-build.json",
  JSON.stringify({ mode: "integrated" }),
);
