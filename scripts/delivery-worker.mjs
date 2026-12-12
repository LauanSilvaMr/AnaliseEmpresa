import { startDeliveryService } from "../server/delivery-service.mjs";

const service = startDeliveryService();
console.log("Worker de entrega iniciado com " + service.provider + ".");

let stopping = false;
const stopGracefully = (exitCode = 0) => {
  if (stopping) return;
  stopping = true;
  if (exitCode !== 0) {
    const forceTimer = setTimeout(() => process.exit(exitCode), 5000);
    forceTimer.unref?.();
    process.exitCode = exitCode;
  }
  service.stop();
};

process.on("unhandledRejection", (reason) => {
  console.error(JSON.stringify({
    level: "error",
    event: "WORKER_UNHANDLED_REJECTION",
    message: String(reason instanceof Error ? reason.message : reason || "unknown").slice(0, 200),
  }));
});
process.once("uncaughtException", (error) => {
  console.error(JSON.stringify({
    level: "fatal",
    event: "WORKER_UNCAUGHT_EXCEPTION",
    message: String(error?.message || error || "unknown").slice(0, 200),
  }));
  stopGracefully(1);
});

for (const signal of ["SIGTERM", "SIGINT"]) {
  process.once(signal, () => stopGracefully(0));
}
await service.done;
