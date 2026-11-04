import { createApp } from "./app.mjs";
import { pool } from "./repository.mjs";
const server = createApp();
await pool.query("SELECT 1");
server.listen(Number(process.env.API_PORT || 3001), "127.0.0.1", () =>
  console.log(
    "API demonstrativa ADTIS em 127.0.0.1:" + (process.env.API_PORT || 3001),
  ),
);
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () =>
    server.close(async () => {
      await pool.end();
      process.exit(0);
    }),
  );
