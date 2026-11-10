import { createApp } from "../server/app.mjs";

let app;

export default function handler(req, res) {
  if (!app) {
    app = createApp();
  }

  app.emit("request", req, res);
}
