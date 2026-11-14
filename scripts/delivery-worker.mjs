// Explicit operator command. Application build/start never sends mail or changes credentials.
import pg from "pg";
import { workerConnection } from "../server/config.mjs";
const pool = new pg.Pool(workerConnection());
import { configuredDeliveryWorker } from "../server/delivery-worker.mjs";
const deliver = configuredDeliveryWorker((...args) => pool.query(...args));
let stopped = false;
for (const signal of ["SIGTERM", "SIGINT"])
  process.once(signal, () => {
    stopped = true;
  });
try {
  while (!stopped) {
    try {
      if (await deliver()) continue;
    } catch {
      console.error("DELIVERY_FAILED");
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
} finally {
  await pool.end();
}
