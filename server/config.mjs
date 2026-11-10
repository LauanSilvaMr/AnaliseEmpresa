/**
 * GUIA DE LEITURA — server/config.mjs
 * Função: Carregamento da configuração local e construção da conexão PostgreSQL com TLS.
 * Efeitos: Lê .env.local quando existe; fornece conexões da API ou do administrador de migração.
 * Manutenção: Host, porta, banco e certificados por variáveis de ambiente. Nunca colocar senhas neste
 *   arquivo nem desativar a verificação TLS.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
const envFile = resolve(import.meta.dirname, "../.env.local");
if (existsSync(envFile)) process.loadEnvFile(envFile);
export function connection(admin = false) {
  return {
    host: process.env.DB_HOST || "localhost",
    port: Number(process.env.DB_PORT || 55432),
    database: process.env.DB_NAME || "adtis",
    user: admin ? process.env.DB_ADMIN_USER : "app_api",
    password: admin
      ? process.env.DB_ADMIN_PASSWORD
      : process.env.DB_APP_PASSWORD,

    ssl: {
      ca: process.env.DB_CA_CERT
        ? process.env.DB_CA_CERT.replace(/\\n/g, "\n")
        : readFileSync(
            resolve(process.env.DB_CA_PATH || ".local/certs/server.crt"),
            "utf8",
          ),
      rejectUnauthorized: true,
    },

    max: 8,
    connectionTimeoutMillis: 5000,
    statement_timeout: 5000,
    idle_in_transaction_session_timeout: 10000,
  };
}
