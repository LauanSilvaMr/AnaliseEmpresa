import { setTimeout as delay } from "node:timers/promises";
import pg from "pg";
import { workerConnection } from "./config.mjs";
import { configuredTransactionalWorker } from "./delivery-worker.mjs";
import { formatDeliveryFailure } from "./delivery-diagnostics.mjs";
import { selectedEmailProvider } from "./integrations/status.mjs";

const heartbeatInterval = 15_000;

export function startDeliveryService() {
  const connection = workerConnection();
  const pool = new pg.Pool(connection);
  const query = (sql, args) => pool.query(sql, args);
  const deliver = configuredTransactionalWorker(query);
  const provider = selectedEmailProvider(process.env);
  const controller = new AbortController();
  let nextHeartbeat = 0;

  async function run() {
    try {
      while (!controller.signal.aborted) {
        let outcome;
        try {
          outcome = (await deliver()) ? "accepted" : "idle";
        } catch (error) {
          if (error.message === "DELIVERY_FAILED") outcome = "failed";
          console.error(outcome ? formatDeliveryFailure(error) : "DELIVERY_QUEUE_UNAVAILABLE");
        }

        if (outcome && (outcome !== "idle" || Date.now() >= nextHeartbeat)) {
          nextHeartbeat = Date.now() + heartbeatInterval;
          try {
            await query("SELECT identity.record_delivery_worker($1,$2)", [provider, outcome]);
          } catch {
            console.error("DELIVERY_WORKER_STATUS_UNAVAILABLE");
          }
        }
        if (outcome !== "accepted") {
          try {
            await delay(1000, undefined, { signal: controller.signal });
          } catch (error) {
            if (error.name !== "AbortError") throw error;
          }
        }
      }
    } finally {
      await pool.end();
    }
  }

  return {
    provider,
    done: run(),
    stop() {
      controller.abort();
    },
  };
}
