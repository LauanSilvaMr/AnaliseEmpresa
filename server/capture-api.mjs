import { randomUUID } from "node:crypto";
import {
  pool,
  transaction,
  mutation,
  shape,
  event,
  text,
  version,
} from "./repository.mjs";
import { startInstitutionalRegistration } from "./access-api.mjs";
import { accessSecret } from "./delivery-secrets.mjs";
import { validateAnswers } from "../shared/questionnaire.mjs";
import { roleActions } from "../shared/permissions.mjs";
import { insist, DomainError } from "./domain.mjs";
import { createStartup } from "./startup-service.mjs";
const secret = () => {
  insist(
    /^[a-f0-9]{64}$/.test(process.env.ADTIS_DELIVERY_KEY || ""),
    503,
    "DELIVERY_UNAVAILABLE",
    "Entrega transacional não configurada.",
  );
  return accessSecret("INVITE", process.env.ADTIS_DELIVERY_KEY);
};
export async function handlePublicCapture({
  path,
  req,
  res,
  actor,
  reply,
  bodyOf,
  requestId,
}) {
  if (process.env.ADTIS_V2_ENABLED !== "true") return false;
  let m;
  if (
    (m = path.match(/^\/api\/captacao\/forms\/([a-f0-9-]{36})$/)) &&
    req.method === "GET"
  ) {
    const read = async (c) =>
      (await c.query("SELECT captacao.form_view($1) data", [m[1]])).rows[0]
        .data;
    reply(
      res,
      200,
      actor?.v2 ? await transaction(actor, read) : await read(pool),
    );
    return true;
  }
  if (path === "/api/captacao/register" && req.method === "POST") {
    const b = await bodyOf(req);
    shape(b, ["slug", "email", "name", "phone", "organization", "purpose"]);
    insist(typeof b.slug==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(b.slug),422,'INVALID_PUBLICATION','Selecione uma chamada pública válida.');
    reply(res,202,await startInstitutionalRegistration(b,requestId,b.slug));
    return true;
  }
  return false;
}
export async function handleCapture({
  path,
  req,
  res,
  actor,
  reply,
  bodyOf,
  requestId,
}) {
  if (!actor.v2) return false;
  let m;
  if (
    (m = path.match(
      /^\/api\/captacao\/publications\/([a-f0-9-]{36})\/invite$/,
    )) &&
    req.method === "POST"
  ) {
    const b = await bodyOf(req);
    shape(b, ["email"]);
    const s = secret();
    await transaction(
      actor,
      async (c) => {
        const p = (
          await c.query("SELECT slug FROM captacao.publication WHERE id=$1", [
            m[1],
          ])
        ).rows[0];
        insist(p, 404, "NOT_FOUND", "Publicação não encontrada.");
        await c.query(
          "SELECT captacao.register_prospect($1,$2,$3,$4,$5,true,$6)",
          [p.slug, b.email, s.digest, s.ciphertext, "env-v1", requestId],
        );
      },
      { authorizationWrite: true },
    );
    reply(res, 202, { queued: true });
    return true;
  }
  if (path === "/api/captacao/my-submissions" && req.method === "GET") {
    const data = await transaction(actor, async (c) => ({
      items: (
        await c.query(
          "SELECT s.id,s.publication_id,s.version_id,s.state,s.revision,s.answers,s.triage_state,s.submitted_at,p.slug,v.definition FROM captacao.submission s JOIN captacao.publication p ON p.id=s.publication_id JOIN captacao.version v ON v.id=s.version_id WHERE s.author_id=$1 ORDER BY s.created_at DESC LIMIT 100",
          [actor.id],
        )
      ).rows,
    }));
    reply(res, 200, data);
    return true;
  }
  if (
    ((m = path.match(/^\/api\/captacao\/forms\/([a-f0-9-]{36})\/draft$/)) ||
      /^\/api\/captacao\/drafts\/[a-f0-9-]{36}\/(save|submit)$/.test(path)) &&
    req.method === "POST"
  ) {
    const b = await bodyOf(req);
    const r = await mutation(
      actor,
      "POST " + path,
      req.headers["idempotency-key"],
      b,
      requestId,
      async (c) => {
        if (m) {
          shape(b, []);
          return {
            status: 201,
            data: (
              await c.query("SELECT captacao.start_prospect($1,$2) data", [
                m[1],
                requestId,
              ])
            ).rows[0].data,
          };
        }
        shape(b, ["revision", "answers"]);
        const sid = path.split("/")[4],
          final = path.endsWith("/submit");
        const v = (
          await c.query(
            "SELECT v.definition FROM captacao.submission s JOIN captacao.version v ON v.id=s.version_id WHERE s.id=$1 AND captacao.can_respond(s.id,true)",
            [sid],
          )
        ).rows[0];
        insist(v, 404, "NOT_FOUND", "Rascunho não encontrado.");
        const attachments = (
          await c.query(
            "SELECT id,question_id AS \"questionId\",state FROM captacao.attachment WHERE submission_id=$1 AND state='CLEAN'",
            [sid],
          )
        ).rows;
        let answers;
        try {
          answers = validateAnswers(
            v.definition,
            b.answers,
            final,
            attachments,
          );
        } catch (e) {
          throw new DomainError(422, "INVALID_ANSWERS", e.message);
        }
        return {
          status: 200,
          data: (
            await c.query(
              "SELECT captacao.save_prospect($1,$2,$3,$4,$5) data",
              [sid, answers, b.revision, final, requestId],
            )
          ).rows[0].data,
        };
      },
    );
    reply(
      res,
      r.status,
      r.data,
      r.replayed ? { "Idempotency-Replayed": "true" } : {},
    );
    return true;
  }
  if (
    (m = path.match(
      /^\/api\/captacao\/submissions\/([a-f0-9-]{36})\/convert$/,
    )) &&
    req.method === "POST"
  ) {
    const b = await bodyOf(req);
    shape(b, ["revision", "startup", "startupId", "grantManager", "reason"]);
    const r = await mutation(
      actor,
      "POST " + path,
      req.headers["idempotency-key"],
      b,
      requestId,
      async (c) => {
        const s = (
          await c.query(
            "SELECT * FROM captacao.submission WHERE id=$1 FOR UPDATE",
            [m[1]],
          )
        ).rows[0];
        insist(s, 404, "NOT_FOUND", "Submissão não encontrada.");
        version(s, b.revision);
        insist(
          s.state === "SUBMITTED" &&
            (
              await c.query(
                "SELECT 1 FROM captacao.process WHERE submission_id=$1 AND stage='ADMITTED'",
                [s.id],
              )
            ).rowCount,
          409,
          "ADMISSION_REQUIRED",
          "Registre a decisão de admissão antes da conversão.",
        );
        let sid = b.startupId,
          analysisId;
        if (!sid) {
          await c.query(
            "SELECT identity.require_permission('startup.analysis.create')",
          );
          const created = await createStartup(c, actor, b.startup, requestId);
          sid = created.data.id;
          analysisId = created.data.analysisId;
        } else {
          await c.query(
            "SELECT identity.require_permission('startup.read',$1)",
            [sid],
          );
          insist(
            (
              await c.query(
                "SELECT id FROM adtis.startup WHERE id=$1 AND archived_at IS NULL",
                [sid],
              )
            ).rowCount,
            404,
            "NOT_FOUND",
            "Empresa não encontrada.",
          );
        }
        await c.query(
          "SELECT identity.require_permission('captacao.triage',$1)",
          [sid],
        );
        if (b.grantManager === true) {
          await c.query("SELECT identity.change_membership($1,$2,true,$3)", [
            s.author_id,
            sid,
            requestId,
          ]);
          const parent = (
            await c.query("SELECT identity.snapshot() s")
          ).rows[0].s.assignments.find(
            (g) =>
              g.role === "SUPERADMIN" ||
              (g.context === "INTERNAL" && g.actions.includes("role.grant")),
          );
          await c.query(
            "SELECT identity.grant_role($1,'GESTOR_STARTUP',$2,'ENTERPRISE',$3,$4,'infinity',$5)",
            [
              s.author_id,
              roleActions.GESTOR_STARTUP,
              sid,
              parent?.id,
              requestId,
            ],
          );
        }
        await c.query("SELECT captacao.finish_admission($1,$2,$3,$4)", [
          s.id,
          sid,
          analysisId || null,
          requestId,
        ]);
        await c.query(
          "UPDATE captacao.submission SET startup_id=$2,startup_reference=$2,triage_state='LINKED',revision=revision+1 WHERE id=$1",
          [s.id, sid],
        );
        await c.query(
          "INSERT INTO captacao.submission_event(submission_id,actor_id,action,reason) VALUES($1,$2,'CONVERTED',$3)",
          [s.id, actor.id, text(b.reason, "Motivo", 2000, 8)],
        );
        await event(c, actor, "SUBMISSION_CONVERTED", s.id, requestId, null, {
          startupId: sid,
        });
        return {
          status: 201,
          data: {
            id: s.id,
            startupId: sid,
            analysisId,
            revision: s.revision + 1,
          },
        };
      },
    );
    reply(
      res,
      r.status,
      r.data,
      r.replayed ? { "Idempotency-Replayed": "true" } : {},
    );
    return true;
  }
  return false;
}
