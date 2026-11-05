import { createApp } from "./app.mjs";
import { pool } from "./repository.mjs";
import { requireIsolatedDatabase } from "./database-status.mjs";

export async function startApplication(options = {}) {
  let server;
  try {
    await requireIsolatedDatabase(pool);
    server = createApp({ frontendDirectory: options.frontendDirectory });
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(
        options.port ?? Number(process.env.API_PORT || 3001),
        options.host || "127.0.0.1",
        resolve,
      );
    });
  } catch (error) {
    await pool.end();
    throw error;
  }
  console.log(
    options.frontendDirectory
      ? `Sistema e API integrados na porta ${server.address().port}. Origem: ${process.env.APP_ORIGIN}`
      : `API demonstrativa ADTIS em 127.0.0.1:${server.address().port}`,
  );
  for (const signal of ["SIGINT", "SIGTERM"])
    process.once(signal, () => {
      server.close(async () => {
        await pool.end();
        process.exit(0);
      });
      server.closeIdleConnections();
    });
  return server;
}
