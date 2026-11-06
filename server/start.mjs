/**
 * GUIA DE LEITURA — server/start.mjs
 * Função: Inicializador usado por npm start para servir interface e API no mesmo processo.
 * Efeitos: Exige build integrado e APP_ORIGIN válido antes de abrir a porta, normalmente 3000.
 * Manutenção: PORT, HOST e APP_ORIGIN pelo ambiente; não trocar este fluxo pela prévia estática em uma
 *   instalação real.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import "./config.mjs";
import { resolve } from "node:path";
import { requireIntegratedBuild } from "./frontend.mjs";

const frontendDirectory = resolve(import.meta.dirname, "../dist");
await requireIntegratedBuild(frontendDirectory);
const origin = process.env.APP_ORIGIN;
let validOrigin = false;
try {
  const url = new URL(origin);
  validOrigin =
    ["http:", "https:"].includes(url.protocol) && url.origin === origin;
} catch {}
if (!validOrigin)
  throw Error(
    "Configure APP_ORIGIN com o endereço completo do sistema, sem barra final (ex.: https://analise.exemplo.com).",
  );
const port = Number(process.env.PORT || 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535)
  throw Error("PORT deve ser uma porta entre 1 e 65535.");
const { startApplication } = await import("./runtime.mjs");
await startApplication({
  frontendDirectory,
  port,
  host: process.env.HOST || "0.0.0.0",
});
