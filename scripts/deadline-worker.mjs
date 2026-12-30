import pg from "pg";
import { workerConnection } from "../server/config.mjs";
import { startDeadlineWorker } from "../server/deadline-worker.mjs";
const pool = new pg.Pool(workerConnection());
const worker = startDeadlineWorker({
  query: (...args) => pool.query(...args),
  pruneTelemetry: () => pool.query("SELECT captacao.prune_idle_child_telemetry()"),
  onError: (code) => console.error(code),
});
for (const signal of ["SIGTERM", "SIGINT"])
  process.once(signal, async () => {
    await worker.stop();
    await pool.end();
  });
