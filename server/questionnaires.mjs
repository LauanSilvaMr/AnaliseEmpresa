import { randomBytes, randomUUID, createHash } from "node:crypto";
import { mkdir, writeFile, readFile, unlink, realpath } from "node:fs/promises";
import { resolve, join, sep } from "node:path";
import { tmpdir } from "node:os";
import { isDeepStrictEqual } from "node:util";
import { transaction } from "./repository.mjs";
import { insist } from "./domain.mjs";
import {
  validateQuestionnaire,
  validateAnswers,
} from "../shared/questionnaire.mjs";
const digest = (s) => createHash("sha256").update(s).digest("hex");
const token = () => randomBytes(32).toString("base64url");
const uuid = (v) =>
  typeof v === "string" &&
  /^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(
    v,
  );
const capability = (v) =>
  typeof v === "string" && /^[A-Za-z0-9_-]{43}$/.test(v);
const requiresPortal = (schema) =>
  schema.sections.some((s) =>
    s.questions.some((q) => q.type === "upload" && q.required),
  );
const notFound = () =>
  insist(false, 404, "NOT_FOUND", "Registro indisponível.");
const permission = (a, p) =>
  insist(
    a?.id && (a.permissions?.includes("*") || a.permissions?.includes(p)),
    403,
    "FORBIDDEN",
    "Permissão insuficiente.",
  );
const text = (v, max = 200) =>
  typeof v === "string" && v.trim().length > 0 && v.length <= max;
const safeSubmission = (s) => ({
  id: s.id,
  version_id: s.version_id,
  startup_id: s.startup_id,
  answers: s.answers,
  state: s.state,
  revision: s.revision,
  submitted_at: s.submitted_at,
  created_at: s.created_at,
});
export function validateDocument(body) {
  insist(
    text(body.name, 180) &&
      !/[\/\\\x00-\x1f]/.test(body.name) &&
      typeof body.contentBase64 === "string" &&
      body.contentBase64.length <= 6990508 &&
      /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(
        body.contentBase64,
      ),
    400,
    "INVALID_DOCUMENT",
    "Documento inválido.",
  );
  const bytes = Buffer.from(body.contentBase64, "base64");
  const valid =
    body.mimeType === "application/pdf"
      ? bytes.subarray(0, 5).toString() === "%PDF-"
      : body.mimeType === "image/png"
        ? bytes
            .subarray(0, 8)
            .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
        : body.mimeType === "image/jpeg"
          ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
          : body.mimeType === "text/plain"
            ? !bytes.includes(0) &&
              Buffer.from(bytes.toString("utf8")).equals(bytes)
            : false;
  insist(
    bytes.length > 0 && bytes.length <= 5242880 && valid,
    400,
    "INVALID_DOCUMENT",
    "Tipo, conteúdo ou tamanho inválido (máximo 5 MB).",
  );
  return bytes;
}
async function storage() {
  const root = resolve(
    process.env.ADTIS_PRIVATE_STORAGE ||
      join(tmpdir(), "adtis-private-storage"),
  );
  const forbidden = [resolve("dist"), resolve("public"), resolve("src")];
  insist(
    !forbidden.some((p) => root === p || root.startsWith(p + sep)),
    500,
    "PRIVATE_STORAGE_REQUIRED",
    "Armazenamento privado inválido.",
  );
  await mkdir(root, { recursive: true, mode: 0o700 });
  const canonical = await realpath(root);
  insist(
    !forbidden.some((p) => canonical === p || canonical.startsWith(p + sep)),
    500,
    "PRIVATE_STORAGE_REQUIRED",
    "Armazenamento privado inválido.",
  );
  return canonical;
}
export function createQuestionnaireService({
  runTransaction = transaction,
} = {}) {
  return async function dispatchQuestionnaires({
    path,
    method,
    body = {},
    actor,
    requestId,
  }) {
    const pub = path.match(
      /^\/api\/v2\/public\/forms\/([^/]+)(?:\/(draft|submit))?$/,
    );
    if (pub) {
      insist(capability(pub[1]), 404, "NOT_FOUND", "Formulário indisponível.");
      insist(
        (!pub[2] && method === "GET") || (pub[2] && method === "POST"),
        405,
        "METHOD_NOT_ALLOWED",
        "Método inválido.",
      );
      return runTransaction({ id: "" }, async (c) => {
        const {
          rows: [form],
        } = await c.query("SELECT * FROM v2_public_form($1)", [digest(pub[1])]);
        if (!form) notFound();
        insist(
          !requiresPortal(form.schema),
          403,
          "PORTAL_REQUIRED",
          "Este formulário exige documentos privados. Responda pelo portal empresarial autenticado em /v2.",
        );
        if (!pub[2]) return { status: 200, data: form };
        const final = pub[2] === "submit";
        insist(
          !final || capability(body.draftToken),
          400,
          "DRAFT_TOKEN_REQUIRED",
          "Salve um rascunho antes de enviar.",
        );
        insist(
          body.draftToken === undefined || capability(body.draftToken),
          400,
          "INVALID_TOKEN",
          "Token inválido.",
        );
        const draftToken = body.draftToken || token();
        const answers = validateAnswers(form.schema, body.answers ?? {}, {
          partial: !final,
        });
        insist(
          !form.schema.sections.some((s) =>
            s.questions.some((q) => q.type === "upload" && answers[q.id]),
          ),
          400,
          "PUBLIC_UPLOAD_UNAVAILABLE",
          "Anexos exigem portal autenticado.",
        );
        const {
          rows: [r],
        } = await c.query("SELECT v2_public_save($1,$2,$3,$4,$5) AS data", [
          digest(pub[1]),
          digest(draftToken),
          randomUUID(),
          answers,
          final,
        ]);
        return { status: 200, data: { ...r.data, draftToken } };
      });
    }
    if (
      !path.startsWith("/api/v2/questionnaires") &&
      !path.startsWith("/api/v2/portal/")
    )
      return null;
    insist(actor?.id, 401, "AUTH_REQUIRED", "Autenticação necessária.");
    const q = path.match(
      /^\/api\/v2\/questionnaires(?:\/([^/]+)(?:\/(publish))?)?$/,
    );
    if (q) {
      permission(actor, "questionnaires.manage");
      if (q[1])
        insist(uuid(q[1]), 400, "INVALID_ID", "Identificador inválido.");
      return runTransaction(actor, async (c) => {
        const audit = async (action, id) =>
          c.query(
            "INSERT INTO v2_capture_audit(actor_id,action,target,request_id) VALUES($1,$2,$3,$4)",
            [actor.id, action, id, requestId],
          );
        if (!q[1] && method === "GET")
          return {
            status: 200,
            data: {
              questionnaires: (
                await c.query(
                  "SELECT * FROM v2_questionnaire ORDER BY created_at DESC",
                )
              ).rows,
            },
          };
        if (!q[1] && method === "POST") {
          insist(text(body.title), 400, "INVALID_TITLE", "Título inválido.");
          validateQuestionnaire(body.schema);
          const id = randomUUID();
          const {
            rows: [data],
          } = await c.query(
            "INSERT INTO v2_questionnaire(id,title,schema,created_by) VALUES($1,$2,$3,$4) RETURNING *",
            [id, body.title, body.schema, actor.id],
          );
          await audit("QUESTIONNAIRE_CREATE", id);
          return { status: 201, data };
        }
        const {
          rows: [existing],
        } = await c.query(
          "SELECT * FROM v2_questionnaire WHERE id=$1 FOR UPDATE",
          [q[1]],
        );
        if (!existing) notFound();
        if (!q[2] && method === "GET")
          return {
            status: 200,
            data: {
              ...existing,
              versions: (
                await c.query(
                  "SELECT id,revision,title,created_at FROM v2_questionnaire_version WHERE questionnaire_id=$1 ORDER BY revision DESC",
                  [q[1]],
                )
              ).rows,
              submissions: actor.permissions?.some(
                (p) => p === "*" || p === "submissions.review",
              )
                ? (
                    await c.query(
                      "SELECT s.* FROM v2_submission s JOIN v2_questionnaire_version v ON v.id=s.version_id WHERE v.questionnaire_id=$1 AND s.state='FINAL' ORDER BY s.submitted_at DESC",
                      [q[1]],
                    )
                  ).rows.map(safeSubmission)
                : [],
            },
          };
        if (!q[2] && method === "PUT") {
          insist(
            Number.isInteger(body.revision) &&
              body.revision === existing.revision,
            409,
            "REVISION_CONFLICT",
            "Atualize o questionário antes de salvar.",
          );
          insist(text(body.title), 400, "INVALID_TITLE", "Título inválido.");
          validateQuestionnaire(body.schema);
          const {
            rows: [data],
          } = await c.query(
            "UPDATE v2_questionnaire SET title=$2,schema=$3,revision=revision+1 WHERE id=$1 RETURNING *",
            [q[1], body.title, body.schema],
          );
          await audit("QUESTIONNAIRE_REVISE", q[1]);
          return { status: 200, data };
        }
        if (q[2] === "publish" && method === "POST") {
          if (body.closePublicationId) {
            insist(
              uuid(body.closePublicationId),
              400,
              "INVALID_ID",
              "Publicação inválida.",
            );
            const {
              rows: [closed],
            } = await c.query(
              "UPDATE v2_publication SET closed_at=now() WHERE id=$1 AND version_id IN (SELECT id FROM v2_questionnaire_version WHERE questionnaire_id=$2) RETURNING id,closed_at",
              [body.closePublicationId, q[1]],
            );
            if (!closed) notFound();
            await audit("PUBLICATION_CLOSE", closed.id);
            return { status: 200, data: closed };
          }
          validateQuestionnaire(existing.schema);
          const portalOnly = requiresPortal(existing.schema);
          insist(
            !portalOnly || body.startupId,
            422,
            "PORTAL_REQUIRED",
            "Formulários com anexos obrigatórios exigem vínculo a uma empresa e resposta pelo portal autenticado.",
          );
          const expiry = body.expiresAt
            ? new Date(body.expiresAt)
            : new Date(Date.now() + 30 * 86400000);
          insist(
            Number.isFinite(+expiry) &&
              +expiry > Date.now() &&
              +expiry <= Date.now() + 366 * 86400000,
            400,
            "INVALID_EXPIRY",
            "Prazo inválido.",
          );
          insist(
            body.startupId === undefined || uuid(body.startupId),
            400,
            "INVALID_ID",
            "Empresa inválida.",
          );
          let {
            rows: [v],
          } = await c.query(
            "SELECT id FROM v2_questionnaire_version WHERE questionnaire_id=$1 AND revision=$2",
            [q[1], existing.revision],
          );
          if (!v) {
            v = { id: randomUUID() };
            await c.query(
              "INSERT INTO v2_questionnaire_version(id,questionnaire_id,revision,title,schema) VALUES($1,$2,$3,$4,$5)",
              [v.id, q[1], existing.revision, existing.title, existing.schema],
            );
          }
          const raw = token(),
            id = randomUUID();
          await c.query(
            "INSERT INTO v2_publication(id,version_id,token_hash,startup_id,expires_at) VALUES($1,$2,$3,$4,$5)",
            [id, v.id, digest(raw), body.startupId ?? null, expiry],
          );
          await audit("QUESTIONNAIRE_PUBLISH", id);
          return {
            status: 201,
            data: {
              id,
              versionId: v.id,
              token: raw,
              url: portalOnly ? "/v2" : "/v2/public/forms/" + raw,
              expiresAt: expiry.toISOString(),
            },
          };
        }
        return { status: 405, data: { error: "METHOD_NOT_ALLOWED" } };
      });
    }
    const company = path.match(
      /^\/api\/v2\/portal\/companies(?:\/([^/]+)(?:\/(profile|submissions|documents|requests)(?:\/([^/]+)(?:\/(submit|content))?)?)?)?$/,
    );
    if (path === "/api/v2/portal/forms" && method === "GET") {
      permission(actor, "questionnaires.submit");
      return runTransaction(actor, async (c) => ({
        status: 200,
        data: {
          forms: (
            await c.query(
              'SELECT DISTINCT v.id,v.id AS "versionId",v.title,v.schema FROM v2_questionnaire_version v JOIN v2_publication p ON p.version_id=v.id WHERE p.closed_at IS NULL AND p.expires_at>now() AND p.startup_id IS NOT NULL AND v2_can_access_startup(p.startup_id)',
            )
          ).rows,
        },
      }));
    }
    if (!company) return { status: 404, data: { error: "NOT_FOUND" } };
    permission(
      actor,
      method === "GET"
        ? "portal.read"
        : company[2] === "submissions"
          ? "questionnaires.submit"
          : company[2] === "requests" && method === "PATCH"
            ? "submissions.review"
            : "portal.write",
    );
    if (company[1])
      insist(uuid(company[1]), 400, "INVALID_ID", "Empresa inválida.");
    if (company[3])
      insist(uuid(company[3]), 400, "INVALID_ID", "Identificador inválido.");
    return runTransaction(actor, async (c) => {
      const sid = company[1],
        section = company[2],
        id = company[3],
        action = company[4];
      const audit = async (event, target) =>
        c.query(
          "INSERT INTO v2_capture_audit(actor_id,action,target,request_id) VALUES($1,$2,$3,$4)",
          [actor.id, event, target, requestId],
        );
      if (!sid && method === "GET")
        return {
          status: 200,
          data: {
            companies: (await c.query("SELECT * FROM v2_portal_companies()"))
              .rows,
          },
        };
      if (!sid) return { status: 405, data: { error: "METHOD_NOT_ALLOWED" } };
      const {
        rows: [access],
      } = await c.query("SELECT v2_can_access_startup($1,$2) AS allowed", [
        sid,
        method !== "GET",
      ]);
      if (!access.allowed) notFound();
      if (!section && method === "GET") {
        const {
          rows: [data],
        } = await c.query("SELECT * FROM v2_portal_companies() WHERE id=$1", [
          sid,
        ]);
        if (!data) notFound();
        const {
          rows: [profile],
        } = await c.query(
          "SELECT profile FROM v2_company_profile WHERE startup_id=$1",
          [sid],
        );
        return {
          status: 200,
          data: {
            ...data,
            profile: profile?.profile ?? {},
            results: (
              await c.query("SELECT * FROM v2_portal_results($1)", [sid])
            ).rows,
          },
        };
      }
      if (section === "profile" && method === "PATCH") {
        const profile = body.profile ?? body;
        insist(
          profile &&
            typeof profile === "object" &&
            !Array.isArray(profile) &&
            JSON.stringify(profile).length <= 20000 &&
            Object.keys(profile).every((k) =>
              [
                "website",
                "description",
                "phone",
                "address",
                "contactName",
                "contactEmail",
              ].includes(k),
            ) &&
            Object.values(profile).every(
              (v) => typeof v === "string" && v.length <= 4000,
            ),
          400,
          "INVALID_PROFILE",
          "Perfil inválido.",
        );
        const {
          rows: [data],
        } = await c.query(
          "INSERT INTO v2_company_profile(startup_id,profile) VALUES($1,$2) ON CONFLICT(startup_id) DO UPDATE SET profile=v2_company_profile.profile||EXCLUDED.profile,updated_at=now() RETURNING profile",
          [sid, profile],
        );
        await audit("PROFILE_UPDATE", sid);
        return { status: 200, data };
      }
      if (section === "submissions") {
        if (!id && method === "GET")
          return {
            status: 200,
            data: {
              submissions: (
                await c.query(
                  "SELECT * FROM v2_submission WHERE startup_id=$1 ORDER BY created_at DESC",
                  [sid],
                )
              ).rows.map(safeSubmission),
            },
          };
        let s;
        if (id) {
          await c.query("SELECT pg_advisory_xact_lock(hashtext($1))", [id]);
          ({
            rows: [s],
          } = await c.query(
            "SELECT * FROM v2_submission WHERE id=$1 AND startup_id=$2",
            [id, sid],
          ));
          if (!s) notFound();
        }
        if (
          (!id && method === "POST") ||
          (id && method === "PUT" && !action) ||
          (id && method === "POST" && action === "submit")
        ) {
          const versionId = s?.version_id ?? body.versionId;
          insist(uuid(versionId), 400, "INVALID_VERSION", "Versão inválida.");
          const {
            rows: [v],
          } = await c.query(
            "SELECT schema FROM v2_questionnaire_version WHERE id=$1",
            [versionId],
          );
          if (!v) notFound();
          const final = action === "submit",
            answers = validateAnswers(
              v.schema,
              body.answers ?? s?.answers ?? {},
              { partial: !final },
            );
          for (const question of v.schema.sections.flatMap(
            (x) => x.questions,
          )) {
            if (question.type === "upload" && answers[question.id]) {
              const doc = await c.query(
                "SELECT id FROM v2_document WHERE id=$1 AND startup_id=$2",
                [answers[question.id], sid],
              );
              insist(
                doc.rowCount,
                400,
                "INVALID_DOCUMENT",
                "Anexo indisponível.",
              );
            }
          }
          if (s?.state === "FINAL") {
            insist(
              final && isDeepStrictEqual(s.answers, answers),
              409,
              "IMMUTABLE",
              "Envio final imutável.",
            );
            return { status: 200, data: safeSubmission(s) };
          }
          let result;
          if (!s)
            result = await c.query(
              "INSERT INTO v2_submission(id,version_id,startup_id,answers,created_by) VALUES($1,$2,$3,$4,$5) RETURNING *",
              [randomUUID(), versionId, sid, answers, actor.id],
            );
          else
            result = await c.query(
              "UPDATE v2_submission SET answers=$3,state=$4,submitted_at=CASE WHEN $4='FINAL' THEN now() ELSE NULL END,revision=revision+1 WHERE id=$1 AND startup_id=$2 RETURNING *",
              [id, sid, answers, final ? "FINAL" : "DRAFT"],
            );
          await audit(
            final ? "PORTAL_SUBMIT" : "PORTAL_DRAFT",
            result.rows[0].id,
          );
          return {
            status: s ? 200 : 201,
            data: safeSubmission(result.rows[0]),
          };
        }
      }
      if (section === "documents") {
        if (!id && method === "GET")
          return {
            status: 200,
            data: {
              documents: (
                await c.query(
                  "SELECT id,name,mime_type,size,sha256,created_at FROM v2_document WHERE startup_id=$1",
                  [sid],
                )
              ).rows,
            },
          };
        if (!id && method === "POST") {
          const bytes = validateDocument(body),
            docId = randomUUID(),
            root = await storage(),
            file = join(root, docId);
          await writeFile(file, bytes, { flag: "wx", mode: 0o600 });
          try {
            const {
              rows: [data],
            } = await c.query(
              "INSERT INTO v2_document(id,startup_id,name,mime_type,size,sha256,created_by) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id,name,mime_type,size,sha256",
              [
                docId,
                sid,
                body.name,
                body.mimeType,
                bytes.length,
                digest(bytes),
                actor.id,
              ],
            );
            await audit("DOCUMENT_CREATE", docId);
            return { status: 201, data };
          } catch (e) {
            await unlink(file).catch(() => {});
            throw e;
          }
        }
        if (id && action === "content" && method === "GET") {
          const {
            rows: [d],
          } = await c.query(
            "SELECT * FROM v2_document WHERE id=$1 AND startup_id=$2",
            [id, sid],
          );
          if (!d) notFound();
          const bytes = await readFile(join(await storage(), id));
          insist(
            digest(bytes) === d.sha256,
            409,
            "DOCUMENT_INTEGRITY",
            "Documento indisponível.",
          );
          return {
            status: 200,
            data: {
              id,
              name: d.name,
              mimeType: d.mime_type,
              contentBase64: bytes.toString("base64"),
            },
            headers: {
              "Cache-Control": "no-store",
              "X-Content-Type-Options": "nosniff",
            },
          };
        }
      }
      if (section === "requests") {
        if (method === "GET" && !id)
          return {
            status: 200,
            data: {
              requests: (
                await c.query(
                  "SELECT id,subject,message,status,response,created_at FROM v2_portal_request WHERE startup_id=$1 ORDER BY created_at DESC",
                  [sid],
                )
              ).rows,
            },
          };
        if (method === "POST" && !id) {
          insist(
            text(body.subject) && text(body.message, 4000),
            400,
            "INVALID_REQUEST",
            "Solicitação inválida.",
          );
          const {
            rows: [data],
          } = await c.query(
            "INSERT INTO v2_portal_request(id,startup_id,subject,message,created_by) VALUES($1,$2,$3,$4,$5) RETURNING *",
            [randomUUID(), sid, body.subject, body.message, actor.id],
          );
          await audit("REQUEST_CREATE", data.id);
          return { status: 201, data };
        }
        if (method === "PATCH") {
          const target = id ?? body.id;
          insist(
            uuid(target) &&
              ["OPEN", "IN_PROGRESS", "RESOLVED"].includes(body.status) &&
              (body.response === undefined || text(body.response, 4000)),
            400,
            "INVALID_REQUEST",
            "Atualização inválida.",
          );
          const {
            rows: [data],
          } = await c.query(
            "UPDATE v2_portal_request SET status=$3,response=coalesce($4,response) WHERE id=$1 AND startup_id=$2 RETURNING *",
            [target, sid, body.status, body.response ?? null],
          );
          if (!data) notFound();
          await audit("REQUEST_UPDATE", target);
          return { status: 200, data };
        }
      }
      return { status: 405, data: { error: "METHOD_NOT_ALLOWED" } };
    });
  };
}
export const dispatchQuestionnaires = createQuestionnaireService();
