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

export function isHosted() {
  return (
    process.env.NODE_ENV === "production" ||
    process.env.VERCEL === "1" ||
    Boolean(
      process.env.RAILWAY_ENVIRONMENT_ID || process.env.RAILWAY_PROJECT_ID,
    )
  );
}

const databasePort = () => Number(process.env.DB_PORT || 55432);

export function connection(admin = false) {
  const hosted = isHosted();

  if (hosted && !process.env.DB_HOST) {
    throw new Error("DB_HOST não configurado no ambiente hospedado.");
  }

  if (hosted && !process.env.DB_APP_PASSWORD) {
    throw new Error("DB_APP_PASSWORD não configurada no ambiente hospedado.");
  }

  return {
    host: process.env.DB_HOST || "localhost",
    port: databasePort(),
    database: process.env.DB_NAME || "adtis",

    user: admin ? process.env.DB_ADMIN_USER : "app_api",

    password: admin
      ? process.env.DB_ADMIN_PASSWORD
      : process.env.DB_APP_PASSWORD,

    ssl: tlsConfig(),

    max: 8,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
    statement_timeout: 5000,
    idle_in_transaction_session_timeout: 10000,
  };
}

// Separate identity; never reuse the migration owner or the business API role.
export function authConnection() {
  if (!process.env.DB_AUTH_PASSWORD)
    throw Error("DB_AUTH_PASSWORD não configurada.");
  return {
    ...connection(),
    user: "app_auth",
    password: process.env.DB_AUTH_PASSWORD,
    max: 4,
  };
}

// Background processes never reuse API or migration credentials and have no implicit target.
export function workerConnection() {
  if (
    !process.env.DB_HOST ||
    !process.env.DB_NAME ||
    !process.env.DB_WORKER_PASSWORD
  )
    throw Error(
      "Configure DB_HOST, DB_NAME e DB_WORKER_PASSWORD explicitamente para o worker.",
    );
  return {
    host: process.env.DB_HOST,
    port: databasePort(),
    database: process.env.DB_NAME,
    user: "app_worker",
    password: process.env.DB_WORKER_PASSWORD,
    ssl: tlsConfig(),
    max: 2,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
    statement_timeout: 5000,
    idle_in_transaction_session_timeout: 10000,
  };
}
