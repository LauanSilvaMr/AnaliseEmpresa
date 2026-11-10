/**
 * Configuração PostgreSQL da ADTIS.
 * Compatível com desenvolvimento local, Docker e hospedagem.
 */

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const envFile = resolve(import.meta.dirname, "../.env.local");

if (existsSync(envFile)) {
  process.loadEnvFile(envFile);
}

function tlsConfig() {
  const servername = process.env.DB_TLS_SERVERNAME || undefined;
  const cert = process.env.DB_CA_CERT;

  if (cert) {
    return {
      ca: cert.replace(/\\n/g, "\n"),
      rejectUnauthorized: true,
      servername,
    };
  }

  const certPath = process.env.DB_CA_PATH
    ? resolve(process.env.DB_CA_PATH)
    : resolve(".local/certs/server.crt");

  if (existsSync(certPath)) {
    return {
      ca: readFileSync(certPath, "utf8"),
      rejectUnauthorized: true,
      servername,
    };
  }

  return {
    rejectUnauthorized: true,
    servername,
  };
}

export function connection(admin = false) {
  const hosted = process.env.VERCEL === "1";

  if (hosted && !process.env.DB_HOST) {
    throw new Error("DB_HOST não configurado no ambiente hospedado.");
  }

  if (hosted && !process.env.DB_APP_PASSWORD) {
    throw new Error("DB_APP_PASSWORD não configurada no ambiente hospedado.");
  }

  return {
    host: process.env.DB_HOST || "localhost",
    port: Number(process.env.DB_PORT || 55432),
    database: process.env.DB_NAME || "adtis",

    user: admin ? process.env.DB_ADMIN_USER : "app_api",

    password: admin
      ? process.env.DB_ADMIN_PASSWORD
      : process.env.DB_APP_PASSWORD,

    ssl: tlsConfig(),

    max: 8,
    connectionTimeoutMillis: 5000,
    statement_timeout: 5000,
    idle_in_transaction_session_timeout: 10000,
  };
}
