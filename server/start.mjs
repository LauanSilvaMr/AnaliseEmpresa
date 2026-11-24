/** ADTIS 2.0: serve the approved ZIP UI and authenticated API on one origin. */
import "./config.mjs";
import { resolve } from "node:path";
import { requireIntegratedBuild } from "./frontend.mjs";
import { configureIntegratedMode } from "./integrated-mode.mjs";
// Apply after .env.local is loaded and before importing the database/auth runtime.
configureIntegratedMode();
const origin=process.env.APP_ORIGIN;
let validOrigin=false;
try {
  const url=new URL(origin);
  validOrigin=["http:","https:"].includes(url.protocol)&&url.origin===origin;
} catch {}
if(!validOrigin)throw Error("Configure APP_ORIGIN com a origem exata da aplicação, sem barra final.");
const port=Number(process.env.PORT||3000);
if(!Number.isInteger(port)||port<1||port>65535)throw Error("PORT inválida.");
const frontendDirectory=resolve(import.meta.dirname,"../dist");
await requireIntegratedBuild(frontendDirectory);
const {startApplication}=await import("./runtime.mjs");
await startApplication({port,host:process.env.HOST||"0.0.0.0",frontendDirectory});
