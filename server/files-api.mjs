import {createClamScanner} from "./clamav.mjs";
import { resolve } from "node:path";
import { createPrivateStorage } from "./private-storage.mjs";
import { mutation, transaction } from "./repository.mjs";
import { insist, DomainError } from "./domain.mjs";
let configuredStorage;
function runtimeStorage() {
  return (configuredStorage ||= createPrivateStorage({
    root: resolve(
      process.env.ADTIS_PRIVATE_STORAGE || ".local/private-objects",
    ),
    scan: createClamScanner(),
  }));
}
export async function handleFiles({
  path,
  req,
  res,
  actor,
  reply,
  requestId,
  services = {},
}) {
  if (!actor.v2) return false;
  const storage = () => services.storage || runtimeStorage();
  let m;
  if (path === "/api/files" && req.method === "POST") {
    const chunks = [];
    let length = 0;
    for await (const chunk of req) {
      length += chunk.length;
      insist(
        length <= 14 * 1024 * 1024,
        413,
        "FILE_TOO_LARGE",
        "Arquivo de até 10 MB.",
      );
      chunks.push(chunk);
    }
    let b;
    try {
      b = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } catch {
      throw new DomainError(400, "INVALID_JSON", "Conteúdo inválido.");
    }
    insist(
      b &&
        typeof b === "object" &&
        !Array.isArray(b) &&
        Object.keys(b).every((k) =>
          [
            "supplementId",
            "taskId",
            "submissionId",
            "documentId",
            "questionId",
            "name",
            "mime",
            "data",
          ].includes(k),
        ) &&
        [b.supplementId, b.taskId, b.submissionId, b.documentId].filter(Boolean)
          .length === 1,
      422,
      "INVALID_FILE",
      "Arquivo inválido.",
    );
    insist(
      typeof b.data === "string" &&
        /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(
          b.data,
        ),
      422,
      "INVALID_FILE",
      "Codificação inválida.",
    );
    let stored;
    try {
      const result = await mutation(
        actor,
        "POST /api/files",
        req.headers["idempotency-key"],
        b,
        requestId,
        async (c) => {
          if (b.submissionId) {
            await c.query("SELECT captacao.upload_question($1,$2)",[b.submissionId,b.questionId]);
          }
          stored = await storage().put(Buffer.from(b.data, "base64"), {
            name: b.name,
            mime: b.mime,
          });
          const r = b.supplementId
            ? await c.query(
                "SELECT captacao.register_supplement_attachment($1,$2,$3,$4,$5,$6,$7) id",
                [
                  b.supplementId,
                  stored.key,
                  stored.name,
                  stored.size,
                  stored.sha256,
                  stored.mime,
                  requestId,
                ],
              )
            : b.taskId
              ? await c.query(
                  "SELECT captacao.register_task_attachment($1,$2,$3,$4,$5,$6,$7) id",
                  [
                    b.taskId,
                    stored.key,
                    stored.name,
                    stored.size,
                    stored.sha256,
                    stored.mime,
                    requestId,
                  ],
                )
              : await c.query(
                  "SELECT captacao.register_attachment($1,$2,$3,$4,$5,$6,$7,$8,$9) id",
                  [
                    b.submissionId || null,
                    b.documentId || null,
                    b.questionId || "document",
                    stored.key,
                    stored.name,
                    stored.size,
                    stored.sha256,
                    stored.mime,
                    requestId,
                  ],
                );
          return {
            status: 201,
            data: {
              id: r.rows[0].id,
              name: stored.name,
              size: stored.size,
              mime: stored.mime,
            },
          };
        },
      );
      reply(
        res,
        result.status,
        result.data,
        result.replayed ? { "Idempotency-Replayed": "true" } : {},
      );
    } catch (e) {
      if (stored)
        await storage()
          .discard(stored.key)
          .catch(() => {});
      if (
        ["INVALID_FILE_SIZE", "FILE_TYPE_MISMATCH", "FILE_REJECTED"].includes(
          e.message,
        )
      )
        throw new DomainError(
          422,
          e.message,
          "Arquivo inválido ou rejeitado pela inspeção.",
        );
      throw e;
    }
    return true;
  }
  if (
    (m = path.match(/^\/api\/files\/([a-f0-9-]{36})$/)) &&
    req.method === "GET"
  ) {
    const file = await transaction(actor, async (c) => {
      const r = await c.query(
        "SELECT id,object_key,name,mime FROM captacao.attachment WHERE id=$1 AND state='CLEAN'",
        [m[1]],
      );
      insist(r.rowCount, 404, "NOT_FOUND", "Arquivo não encontrado.");
      return { ...r.rows[0], bytes: await storage().get(r.rows[0].object_key) };
    });
    res.writeHead(200, {
      "Content-Type": file.mime,
      "Content-Disposition":
        "attachment; filename*=UTF-8''" + encodeURIComponent(file.name),
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Length": file.bytes.length,
    });
    res.end(file.bytes);
    return true;
  }
  return false;
}
