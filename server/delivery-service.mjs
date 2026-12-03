import { setTimeout as delay } from "node:timers/promises";
import fs from "node:fs";
import pg from "pg";
import { workerConnection } from "./config.mjs";
import { configuredTransactionalWorker } from "./delivery-worker.mjs";
import { formatDeliveryFailure } from "./delivery-diagnostics.mjs";
import { selectedEmailProvider } from "./integrations/status.mjs";

const heartbeatInterval = 15_000;

function writeWorkerHeartbeatFile(payload) {
  const target = process.env.ADTIS_WORKER_STATUS_FILE;
  if (!target) return;
  try {
    fs.writeFileSync(target+'.tmp', JSON.stringify({pid:process.pid,...payload}) + "\n", {mode:0o600});
    fs.renameSync(target+'.tmp',target);
  } catch {}
}

export function startDeliveryService() {
  const connection = workerConnection();
  const pool = new pg.Pool(connection);
  pool.on('error',()=>console.error('DELIVERY_DATABASE_CONNECTION_LOST'));
  const query = (sql, args) => pool.query(sql, args);
  const deliver = configuredTransactionalWorker(query);
  const provider = selectedEmailProvider(process.env);
  const controller = new AbortController();
  let nextHeartbeat = 0;
  let lastAcceptedAt = null;
  let lastFailureAt = null;

  async function run() {
    console.log(JSON.stringify({ event: "DELIVERY_WORKER_STARTED", provider, heartbeatIntervalMs: heartbeatInterval }));
    try {
      while (!controller.signal.aborted) {
        let outcome;
        try {
          outcome = (await deliver()) ? "accepted" : "idle";
          if (outcome === "accepted") {
            lastAcceptedAt = new Date().toISOString();
            console.log(JSON.stringify({ event: "DELIVERY_WORKER_ACCEPTED", provider, at: lastAcceptedAt }));
          }
        } catch (error) {
          if (error.message === "DELIVERY_FAILED") {
            outcome = "failed";
            lastFailureAt = new Date().toISOString();
          }
          console.error(outcome ? formatDeliveryFailure(error) : "DELIVERY_QUEUE_UNAVAILABLE");
        }

        if (outcome && (outcome !== "idle" || Date.now() >= nextHeartbeat)) {
          nextHeartbeat = Date.now() + heartbeatInterval;
          try {
            await query("SELECT identity.record_delivery_worker($1,$2)", [provider, outcome]);
            writeWorkerHeartbeatFile({
              provider,
              outcome,
              checkedAt: new Date().toISOString(),
              acceptedAt: lastAcceptedAt,
              failedAt: lastFailureAt,
            });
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
      console.log(JSON.stringify({ event: "DELIVERY_WORKER_STOPPING", provider }));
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
