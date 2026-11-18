import { isHosted } from "./config.mjs";

export function sessionDurationSeconds({ demonstration = false } = {}) {
  // Exceção exclusiva do ambiente ADTIS-TESTES / production na Railway.
  // Os identificadores são metadados públicos da plataforma, não credenciais.
  if (
    process.env.VERCEL !== "1" &&
    process.env.RAILWAY_PROJECT_ID === "4c107902-1857-48f7-bb97-25c42002f594" &&
    process.env.RAILWAY_ENVIRONMENT_ID === "ab65d7c0-263c-437e-b189-73d581f06698"
  )
    return 8 * 60 * 60;
  if (isHosted()) return 15 * 60;
  if (demonstration || process.env.ADTIS_V2_ENABLED === "true")
    return 8 * 60 * 60;
  return 15 * 60;
}
