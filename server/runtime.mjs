import { closeAuthPool, validateAuthConfig } from "./auth.mjs";
/**
 * GUIA DE LEITURA — server/runtime.mjs
 * Função: Inicialização comum do servidor e encerramento controlado.
 * Efeitos: Verifica o banco, abre a porta HTTP e encerra conexões ao receber sinais do sistema.
 * Manutenção: Host e porta pelas opções ou ambiente. Novos serviços precisam também de encerramento
 *   controlado.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import { createApp } from "./app.mjs";
import { pool } from "./repository.mjs";
import { requireIsolatedDatabase } from "./database-status.mjs";

export async function requireSchedulerSchema(pool) {
  try {
    await pool.query("SELECT job_key FROM analytics.scheduled_jobs LIMIT 0");
    await pool.query("SELECT job_key FROM analytics.job_runs LIMIT 0");
  } catch (error) {
    if (!["42P01", "3F000"].includes(error.code)) throw error;
    throw Object.assign(new Error(
      "Catálogo do Web Analytics incompleto. Confira o banco de destino e execute npm run db:migrate:analytics.",
      { cause: error },
    ), { code: "ADTIS_ANALYTICS_MIGRATIONS_PENDING" });
  }
}

export async function startApplication(options = {}) {
  let server;
  try {
    validateAuthConfig();
    await requireIsolatedDatabase(pool);
    if (options.frontendDirectory) await requireSchedulerSchema(pool);
    server = createApp({ frontendDirectory: options.frontendDirectory });
    server.keepAliveTimeout = 65_000;
    server.headersTimeout = 66_000;
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(
        options.port ?? Number(process.env.API_PORT || 3001),
        options.host || "127.0.0.1",
        resolve,
      );
    });
  } catch (error) {
    await Promise.all([pool.end(), closeAuthPool()]);
    throw error;
  }
  console.log(
    options.frontendDirectory
      ? `Sistema e API integrados na porta ${server.address().port}. Origem: ${process.env.APP_ORIGIN}`
      : `API ADTIS (frontend removido) em 127.0.0.1:${server.address().port}`,
  );
  for (const signal of ["SIGINT", "SIGTERM"])
    process.once(signal, () => {
      server.close(async () => {
        await Promise.allSettled([pool.end(), closeAuthPool(), options.stopServices?.()]);
        process.exit(0);
      });
      server.closeIdleConnections();
    });
  return server;
}
