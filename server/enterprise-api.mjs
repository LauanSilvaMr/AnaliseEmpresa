import { transaction, mutation, shape } from "./repository.mjs";
import { insist, DomainError } from "./domain.mjs";
import { validateProfilePatch } from "../shared/enterprise-profile.mjs";
import { validateAnswers } from "../shared/questionnaire.mjs";
export async function handleEnterprise({
  path,
  req,
  res,
  actor,
  reply,
  bodyOf,
  requestId,
}) {
  if (!actor.v2) return false;
  let m = path.match(
    /^\/api\/enterprise\/startups\/([a-f0-9-]{36})\/(profile|delegations|submissions(?:\/([a-f0-9-]{36}))?)$/,
  );
  if (m && req.method === "GET") {
    const [, sid, kind, rid] = m;
    const data = await transaction(actor, async (c) => {
      if (kind === "profile")
        return (await c.query("SELECT workflow.company_view($1) data", [sid]))
          .rows[0].data;
      if (kind === "delegations")
        return {
          items: (
            await c.query("SELECT identity.field_delegations($1) data", [sid])
          ).rows[0].data,
        };
      if (rid)
        return (
          await c.query("SELECT captacao.field_view($1,$2) data", [sid, rid])
        ).rows[0].data;
      return {
        items: (
          await c.query("SELECT captacao.field_resources($1) data", [sid])
        ).rows[0].data,
      };
    });
    reply(res, 200, data);
    return true;
  }
  if (
    (m && req.method === "POST") ||
    (/^\/api\/enterprise\/delegations\/[a-f0-9-]{36}\/revoke$/.test(path) &&
      req.method === "POST")
  ) {
    const b = await bodyOf(req);
    const r = await mutation(
      actor,
      "POST " + path,
      req.headers["idempotency-key"],
      b,
      requestId,
      async (c) => {
        if (!m) {
          shape(b, []);
          const sid = (
            await c.query("SELECT identity.field_delegation_startup($1) id", [
              path.split("/")[4],
            ])
          ).rows[0].id;
          await c.query("SELECT identity.revoke_field_delegation($1,$2)", [
            path.split("/")[4],
            requestId,
          ]);
          return { status: 200, data: { ok: true, startupId: sid } };
        }
        const [, sid, kind, rid] = m;
        if (kind === "delegations") {
          shape(b, [
            "userId",
            "resourceType",
            "resourceId",
            "fields",
            "operations",
            "parentId",
            "expiresAt",
          ]);
          await c.query(
            "SELECT identity.delegate_fields($1,$2,$3,$4,$5,$6,$7,$8,$9)",
            [
              sid,
              b.userId,
              b.resourceType,
              b.resourceId,
              b.fields,
              b.operations,
              b.parentId,
              b.expiresAt,
              requestId,
            ],
          );
          return { status: 201, data: { ok: true, startupId: sid } };
        }
        shape(b, ["patch", "revision"]);
        let patch = b.patch;
        try {
          if (kind === "profile") patch = validateProfilePatch(patch);
          else {
            insist(rid, 404, "NOT_FOUND", "Recurso não encontrado.");
            const view = (
              await c.query("SELECT captacao.field_view($1,$2) data", [
                sid,
                rid,
              ])
            ).rows[0].data;
            const attachments = (
              await c.query(
                "SELECT id,question_id AS \"questionId\",state FROM captacao.attachment WHERE submission_id=$1 AND state='CLEAN'",
                [rid],
              )
            ).rows;
            // Validate submitted keys only; unrelated conditional/required fields remain the author's responsibility.
            const definition = {
              ...view.definition,
              sections: view.definition.sections.map((s) => ({
                ...s,
                questions: s.questions.filter((q) =>
                  Object.hasOwn(patch || {}, q.id),
                ),
              })),
            };
            const cleaned = validateAnswers(
              definition,
              patch,
              false,
              attachments,
            );
            patch = Object.fromEntries(
              Object.keys(patch).map((k) => [k, cleaned[k] ?? null]),
            );
          }
        } catch (e) {
          if (e instanceof DomainError) throw e;
          throw new DomainError(422, "INVALID_FIELDS", e.message);
        }
        const rev = (
          await c.query(
            kind === "profile"
              ? "SELECT workflow.patch_company($1,$2,$3,$4) revision"
              : "SELECT captacao.patch_fields($1,$2,$3,$4,$5) revision",
            kind === "profile"
              ? [sid, patch, b.revision, requestId]
              : [sid, rid, patch, b.revision, requestId],
          )
        ).rows[0].revision;
        return {
          status: 200,
          data: {
            id: rid || sid,
            startupId: sid,
            revision: rev,
            fields: Object.keys(patch),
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
