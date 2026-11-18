import { mkdir, writeFile, readFile, readdir, rename } from "node:fs/promises";
import { join, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import net from "node:net";
import { insist } from "./domain.mjs";
// Deliberately restricted to a synthetic SMTP receiver. External SMTP requires a
// separately reviewed transport; no environment variable silently enables it.
export async function sendLocalSmtp(
  message,
  { host = "127.0.0.1", port = 2525 } = {},
) {
  insist(
    ["127.0.0.1", "::1"].includes(host),
    422,
    "SMTP_LOCAL_ONLY",
    "SMTP permitido somente em loopback.",
  );
  const socket = net.createConnection({ host, port });
  socket.setTimeout(5000);
  let buffer = "",
    pending = [],
    responses = [],
    failed;
  const fail = (e) => {
    failed = e;
    for (const p of pending) p.reject(e);
    pending = [];
  };
  socket.on("error", fail);
  socket.on("timeout", () => socket.destroy(Error("SMTP timeout")));
  socket.on("close", () => fail(Error("SMTP connection closed")));
  socket.on("data", (chunk) => {
    buffer += chunk;
    let index;
    while ((index = buffer.indexOf("\r\n")) >= 0) {
      const line = buffer.slice(0, index);
      buffer = buffer.slice(index + 2);
      if (/^\d{3} /.test(line)) {
        const p = pending.shift();
        if (p) p.resolve(line);
        else responses.push(line);
      }
    }
  });
  const response = () =>
    failed
      ? Promise.reject(failed)
      : responses.length
        ? Promise.resolve(responses.shift())
        : new Promise((resolve, reject) => pending.push({ resolve, reject }));
  async function expect(code, command) {
    if (command) socket.write(command + "\r\n");
    const reply = await response();
    if (!reply.startsWith(String(code))) throw Error("SMTP rejected command");
  }
  try {
    await expect(220);
    await expect(250, "EHLO adtis.local");
    await expect(250, "MAIL FROM:<no-reply@adtis.test>");
    await expect(250, `RCPT TO:<${message.to}>`);
    await expect(354, "DATA");
    const content = `From: no-reply@adtis.test\r\nTo: ${message.to}\r\nSubject: =?UTF-8?B?${Buffer.from(message.subject).toString("base64")}?=\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n${message.text.replace(/\r?\n/g, "\r\n").replace(/^\./gm, "..")}\r\n.`;
    await expect(250, content);
    await expect(221, "QUIT");
  } finally {
    socket.destroy();
  }
}
export function createMailService({
  directory = process.env.ADTIS_MAIL_DIRECTORY,
  smtp = {
    host: process.env.ADTIS_SMTP_HOST || "127.0.0.1",
    port: Number(process.env.ADTIS_SMTP_PORT || 2525),
  },
} = {}) {
  const base = () => {
    const value = directory && resolve(directory),
      publicDirectory = resolve("dist");
    insist(
      value &&
        value !== publicDirectory &&
        !value.startsWith(publicDirectory + "/"),
      503,
      "MAIL_NOT_CONFIGURED",
      "Configure ADTIS_MAIL_DIRECTORY fora de dist.",
    );
    return value;
  };
  const file = (id) => {
    insist(
      /^[a-f0-9-]{36}$/.test(id || ""),
      422,
      "INVALID_MESSAGE",
      "Mensagem inválida.",
    );
    return join(base(), id + ".json");
  };
  return {
    async queue({ to, subject, text }) {
      insist(
        typeof to === "string" &&
          /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(to) &&
          to.length < 255 &&
          typeof subject === "string" &&
          !/[\r\n]/.test(subject) &&
          subject.length < 200 &&
          typeof text === "string" &&
          text.length < 20000,
        422,
        "INVALID_MAIL",
        "E-mail inválido.",
      );
      await mkdir(base(), { recursive: true, mode: 0o700 });
      const message = {
        id: randomUUID(),
        to,
        subject,
        text,
        createdAt: new Date().toISOString(),
        delivered: false,
      };
      await writeFile(file(message.id), JSON.stringify(message), {
        mode: 0o600,
        flag: "wx",
      });
      return message;
    },
    async list() {
      await mkdir(base(), { recursive: true, mode: 0o700 });
      const names = (await readdir(base())).filter((n) =>
        /^[a-f0-9-]{36}\.json$/.test(n),
      );
      return Promise.all(
        names
          .sort()
          .map(async (n) =>
            JSON.parse(await readFile(join(base(), n), "utf8")),
          ),
      );
    },
    async deliver(id) {
      const path = file(id),
        message = JSON.parse(await readFile(path, "utf8"));
      insist(
        !message.delivered,
        409,
        "ALREADY_DELIVERED",
        "Mensagem já entregue.",
      );
      await sendLocalSmtp(message, smtp);
      message.delivered = true;
      message.deliveredAt = new Date().toISOString();
      const temp = path + "." + randomUUID();
      await writeFile(temp, JSON.stringify(message), {
        mode: 0o600,
        flag: "wx",
      });
      await rename(temp, path);
      return { id, delivered: true };
    },
  };
}
