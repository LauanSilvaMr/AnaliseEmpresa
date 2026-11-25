import { startDeliveryService } from "../server/delivery-service.mjs";

const service = startDeliveryService();
console.log("Worker de entrega iniciado com " + service.provider + ".");
for (const signal of ["SIGTERM", "SIGINT"]) {
  process.once(signal, () => service.stop());
}
await service.done;
