/**
 * Backend-only startup while the approved replacement frontend is pending.
 * Retains the integrated API origin protections, but serves no user interface.
 */
import "./config.mjs";
const origin = process.env.APP_ORIGIN;
let validOrigin = false;
try {
  const url = new URL(origin);
  validOrigin = ["http:", "https:"].includes(url.protocol) && url.origin === origin;
} catch {}
if (!validOrigin) throw Error("Configure APP_ORIGIN com a origem exata da API, sem barra final.");
const port = Number(process.env.PORT || 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535)
  throw Error("PORT deve ser uma porta entre 1 e 65535.");
const { startApplication } = await import("./runtime.mjs");
await startApplication({ port, host: process.env.HOST || "0.0.0.0" });
