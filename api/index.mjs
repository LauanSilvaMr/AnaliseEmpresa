import { createApp } from "../server/app.mjs";
import { pool } from "../server/repository.mjs";
import { requireIsolatedDatabase } from "../server/database-status.mjs";

let app;
let initialization;

async function initialize() {
  await requireIsolatedDatabase(pool);
  return createApp();
}

export default async function handler(req, res) {
  try {
    if (!initialization) {
      initialization = initialize();
    }

    app = await initialization;
    app.emit("request", req, res);
  } catch (error) {
    initialization = null;

    console.error("API_INITIALIZATION_FAILED", {
      code: error.code || "INITIALIZATION_ERROR",
    });

    if (!res.headersSent) {
      res.writeHead(503, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      });

      res.end(
        JSON.stringify({
          code: "API_UNAVAILABLE",
          detail: "A API não está disponível neste momento.",
        }),
      );
    }
  }
}
