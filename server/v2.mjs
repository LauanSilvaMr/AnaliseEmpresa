import {handleMailboxRequestAdmin} from './mailbox-request-admin-api.mjs';
import {handleCommunications} from './communications-api.mjs';
import { handleEnterprise } from "./enterprise-api.mjs";
import { handleRanking } from "./ranking-api.mjs";
import { handleJourney } from "./journey-api.mjs";
import { handleOperations, documentFilters, documentWhere, requireDocumentCursor } from "./operations-api.mjs";
import { handleCompanyRelationships } from "./company-relationship-api.mjs";
import { handleFiles } from "./files-api.mjs";
import { handleChildOpportunity } from "./child-opportunity-api.mjs";
import { handleChildAnalytics } from "./child-analytics-api.mjs";
import { handleCapture } from "./capture-api.mjs";
import { issueInvitation } from "./access-api.mjs";
import { randomUUID } from "node:crypto";
import {
  transaction,
  mutation,
  event,
  shape,
  text,
  version,
} from "./repository.mjs";
import { insist, DomainError } from "./domain.mjs";
import {
  validateQuestionnaire,
  validateAnswers,
} from "../shared/questionnaire.mjs";
import { captureIndicators, internalRanking } from "../shared/ranking.mjs";
const uuid = /^[a-f0-9-]{36}$/i;
const routeId = (path, index) => {
  const id = path.split("/")[index];
  insist(uuid.test(id || ""), 422, "INVALID_ID", "Identificador inválido.");
  return id;
};
const parseForm = (input) => {
  try {
    return validateQuestionnaire(input);
  } catch (e) {
    throw new DomainError(422, "INVALID_QUESTIONNAIRE", e.message);
  }
};
async function permission(c, action, id = null) {
  await c.query("SELECT identity.require_permission($1,$2)", [action, id]);
}
async function row(c, sql, args) {
  const r = await c.query(sql, args);
  insist(r.rowCount, 404, "NOT_FOUND", "Registro não encontrado.");
  return r.rows[0];
}
export async function sessionSnapshot(actor) {
  return transaction(
    actor,
    async (c) =>
      (await c.query("SELECT identity.snapshot() data")).rows[0].data,
  );
}
// Independent modules use the same real actor, authorization lock and transactional audit as legacy.
export async function handleV2({
  path,
  req,
  res,
  actor,
  requestId,
  reply,
  bodyOf,
  auth,
  services,
}) {
  if (!actor.v2) return false;
  if(await handleMailboxRequestAdmin({path,req,res,actor,requestId,reply,bodyOf}))return true;
  if(await handleCommunications({path,req,res,actor,requestId,reply,bodyOf}))return true;
  if (await handleChildOpportunity({ path,req,res,actor,requestId,reply,bodyOf })) return true;
  if (await handleChildAnalytics({ path, req, res, actor, requestId, reply })) return true;
  if(await handleCompanyRelationships({path,req,res,actor,requestId,reply,bodyOf}))return true;
  if(await handleEnterprise({path,req,res,actor,requestId,reply,bodyOf}))return true;
  if(await handleJourney({path,req,res,actor,requestId,reply,bodyOf}))return true;
  if(await handleRanking({path,req,res,actor,reply}))return true;
  if (await handleCapture({path,req,res,actor,requestId,reply,bodyOf})) return true;
  if (await handleFiles({path,req,res,actor,requestId,reply,services})) return true;
  if (await handleOperations({path,req,res,actor,requestId,reply,bodyOf})) return true;
  const read = (fn) => transaction(actor, fn);
  if(path==='/api/identity/registration-metrics'&&req.method==='GET'){
    const query=new URL(req.url,'http://localhost').searchParams;
    const days=Number(query.get('days')??30);
    insist([...query.keys()].every(key=>key==='days')&&query.getAll('days').length<=1&&[7,30,90].includes(days),422,'INVALID_PERIOD','Selecione um período de 7, 30 ou 90 dias.');
    reply(res,200,await read(async c=>(await c.query('SELECT identity.registration_metrics($1) data',[days])).rows[0].data));
    return true;
  }
  if(path==='/api/v2/institution'&&req.method==='GET'){
    reply(res,200,await read(async c=>(await c.query('SELECT workflow.institution_settings_view(NULL) data')).rows[0].data));
    return true;
  }
  if(path==='/api/v2/institution'&&req.method==='POST'){
    const body=await bodyOf(req);
    shape(body,['revision','name','supportEmail']);
    insist(Number.isInteger(body.revision)&&body.revision>=0,422,'INVALID_REVISION','Atualize a configuração institucional.');
    const name=text(body.name,'Nome da instituição',120,2);
    const email=body.supportEmail===null||body.supportEmail===''?null:text(body.supportEmail,'E-mail de atendimento',120);
    insist(email===null||/^[a-z0-9._+%-]+@[a-z0-9.-]+\.[a-z0-9-]+$/i.test(email),422,'INVALID_EMAIL','Informe um e-mail de atendimento válido.');
    const data=await read(async c=>(await c.query('SELECT workflow.save_institution_settings($1,$2,$3,$4) data',[body.revision,name,email,requestId])).rows[0].data);
    reply(res,200,data);
    return true;
  }
  if (path === "/api/auth/reauthenticate" && req.method === "POST") {
    const b = await bodyOf(req);
    shape(b, ["password"]);
    const s = await sessionSnapshot(actor);
    reply(res, 200, await auth.reauthenticate(actor, s.login, b.password));
    return true;
  }
  if (path === "/api/session" || path === "/api/identity/me") {
    const snapshot = await sessionSnapshot(actor);
    const synthetic = process.env.NODE_ENV === "test" && process.env.ADTIS_SYNTHETIC_SESSION === "true";
    const mailbox = synthetic && snapshot.capabilities.some(c => c.action === "superadmin.manage")
      ? services.syntheticMailboxUrl?.() : null;
    reply(res, 200, {
      actor,
      mode: "PRIVATE_TEST",
      synthetic,
      // Only isolated regression suites can exercise retired navigation; never an account privilege.
      ...(process.env.NODE_ENV === "test" && process.env.ADTIS_TEST_LEGACY_NAVIGATION === "true" ? { testLegacyNavigation: true } : {}),
      ...(mailbox ? { syntheticMailboxUrl: mailbox } : {}),
      ...snapshot,
    });
    return true;
  }
  if (path === "/api/identity/context" && req.method === "POST") {
    const b = await bodyOf(req);
    shape(b, ["type", "startupId"]);
    reply(
      res,
      200,
      await transaction(
        actor,
        async (c) =>
          (
            await c.query("SELECT identity.select_context($1,$2,$3) data", [
              b.type,
              b.startupId || null,
              requestId,
            ])
          ).rows[0].data,
        { authorizationWrite: true },
      ),
    );
    return true;
  }
  if (path === "/api/identity/invitations" && req.method === "POST") {
    reply(res, 202, await issueInvitation(actor, await bodyOf(req), requestId));
    return true;
  }
  if (path === "/api/identity/accounts" && req.method === "GET") {
    const url = new URL(req.url, "http://localhost");
    const limit = Number(url.searchParams.get("limit") || 100);
    insist(
      Number.isInteger(limit) && limit >= 1 && limit <= 100,
      422,
      "INVALID_LIMIT",
      "Limite entre 1 e 100.",
    );
    const after = url.searchParams.get("after"), search = url.searchParams.get("q") || "";
    reply(res, 200, await read(async c => (await c.query("SELECT identity.account_page($1,$2,$3) data",[limit,after,search])).rows[0].data));
    return true;
  }
  if (
    req.method === "POST" &&
    /^\/api\/identity\/(accounts\/[^/]+\/state|grants(?:\/[a-f0-9-]{36}\/revoke)?)$/.test(
      path,
    )
  ) {
    const b = await bodyOf(req);
    const response = await mutation(
      actor,
      "POST " + path,
      req.headers["idempotency-key"],
      b,
      requestId,
      async (c) => {
        if (path.includes("/accounts/")) {
          shape(b, ["state", "revision", "reason"]);
          await c.query("SELECT identity.set_state($1,$2,$3,$4,$5)", [
            decodeURIComponent(path.split("/")[4]),
            b.state,
            b.revision,
            b.reason,
            requestId,
          ]);
          return { status: 200, data: { ok: true } };
        }
        if (path.endsWith("/revoke")) {
          shape(b, []);
          await c.query("SELECT identity.revoke_assignment($1,$2)", [
            routeId(path, 4),
            requestId,
          ]);
          return { status: 200, data: { ok: true } };
        }
        shape(b, [
          "userId",
          "role",
          "actions",
          "context",
          "startupId",
          "parentId",
          "expiresAt",
          "name",
          "teamId",
          "startsAt",
          "activationPolicy",
          "additionalVerification",
          "administrativeNotes",
          "reason",
          "endNow",
        ]);
        const r = await c.query(
          "SELECT identity.grant_role($1,$2,$3,$4,$5,$6,$7,$8) id",
          [
            b.userId,
            b.role,
            b.actions,
            b.context,
            b.startupId || null,
            b.parentId || null,
            b.expiresAt,
            requestId,
          ],
        );
        if (b.name)
          await c.query("SELECT identity.manage_account_access($1,$2,$3)", [
            b.userId,
            {
              name: b.name,
              teamId: b.teamId || null,
              startsAt: b.startsAt || null,
              expiresAt: b.expiresAt,
              activationPolicy: b.activationPolicy || "SELF_SERVICE",
              additionalVerification: b.additionalVerification === true,
              administrativeNotes: b.administrativeNotes || "",
              reason: b.reason,
            },
            requestId,
          ]);
        return { status: 201, data: { id: r.rows[0].id } };
      },
    );
    reply(
      res,
      response.status,
      response.data,
      response.replayed ? { "Idempotency-Replayed": "true" } : {},
    );
    return true;
  }
  if (path === "/api/captacao/questionnaires" && req.method === "GET") {
    reply(
      res,
      200,
      await read(async (c) => {
        await permission(c, "questionnaire.read");
        return {
          items: (
            await c.query(
              "SELECT q.*,coalesce((SELECT max(number) FROM captacao.version v WHERE v.questionnaire_id=q.id),0) latest_version FROM captacao.questionnaire q ORDER BY created_at DESC LIMIT 100",
            )
          ).rows,
        };
      }),
    );
    return true;
  }
  if (
    /^\/api\/captacao\/questionnaires\/[a-f0-9-]{36}\/versions$/.test(path) &&
    req.method === "GET"
  ) {
    reply(
      res,
      200,
      await read(async (c) => {
        await permission(c, "questionnaire.read");
        return {
          items: (
            await c.query(
              "SELECT * FROM captacao.version WHERE questionnaire_id=$1 ORDER BY number DESC LIMIT 100",
              [routeId(path, 4)],
            )
          ).rows,
        };
      }),
    );
    return true;
  }
  if (path === "/api/captacao/library" && req.method === "GET") {
    reply(
      res,
      200,
      await read(async (c) => {
        await permission(c, "questionnaire.read");
        return {
          items: (
            await c.query(
              "SELECT * FROM captacao.library ORDER BY created_at DESC LIMIT 100",
            )
          ).rows,
        };
      }),
    );
    return true;
  }
  if (path === "/api/captacao/submissions" && req.method === "GET") {
    reply(
      res,
      200,
      await read(async (c) => {
        await c.query("SELECT identity.require_any_permission('captacao.read')");
        return {
          items: (
            await c.query(
              "SELECT s.*,v.definition FROM captacao.submission s JOIN captacao.version v ON v.id=s.version_id ORDER BY s.created_at DESC LIMIT 100",
            )
          ).rows,
        };
      }),
    );
    return true;
  }
  if (path === "/api/v2/metrics" && req.method === "GET") {
    reply(
      res,
      200,
      await read(async (c) => {
        await permission(c, "captacao.metrics");
        return captureIndicators(
          (
            await c.query(
              `SELECT (SELECT count(*)::int FROM captacao.submission) started,(SELECT count(*)::int FROM captacao.submission WHERE state='SUBMITTED') completed,(SELECT count(*)::int FROM captacao.submission WHERE startup_id IS NOT NULL AND triage_state='LINKED') converted,(SELECT count(*)::int FROM workflow.document_request WHERE state NOT IN ('APPROVED','UNLINKED')) pending,(SELECT count(*)::int FROM workflow.task WHERE due_at<now() AND state IN ('OPEN','DOING')) overdue`,
            )
          ).rows[0],
        );
      }),
    );
    return true;
  }
  if (path === "/api/portal" && req.method === "GET") {
    reply(
      res,
      200,
      await read(async (c) => {
        const snapshot = (await c.query("SELECT identity.snapshot() data"))
          .rows[0].data;
        const id = snapshot.activeContext.startupId;
        insist(id, 403, "CONTEXT_REQUIRED", "Selecione uma empresa.");
        insist(snapshot.membershipActive!==false,404,"NOT_FOUND","Empresa não encontrada.");
        const can = a => snapshot.capabilities.some(x=>x.action===a && x.scope.id===id);
        const company = can("enterprise.profile.read") ? await row(c,"SELECT id,name,sector,city FROM adtis.startup WHERE id=$1",[id]) : {id};
        const filters=documentFilters(req.url),offset=filters.offset;
        if(filters.cursor){insist(can('enterprise.document.read'),403,'FORBIDDEN','Acesso documental não autorizado.');await requireDocumentCursor(c,id,filters.cursor);}
        const documentRows=can("enterprise.document.read")?(await c.query("SELECT d.id,d.title,d.reason,d.state,d.due_at,d.revision,d.document_version,d.previous_document_id,EXISTS(SELECT 1 FROM workflow.document_request successor WHERE successor.previous_document_id=d.id AND successor.state='APPROVED') superseded,to_char(d.valid_until,'YYYY-MM-DD') validity_date,CASE WHEN d.valid_until IS NULL THEN 'UNKNOWN' WHEN d.valid_until < (now() AT TIME ZONE 'America/Fortaleza')::date THEN 'EXPIRED' WHEN d.valid_until <= (now() AT TIME ZONE 'America/Fortaleza')::date + 30 THEN 'EXPIRING' ELSE 'VALID' END validity_status,coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'name',a.name,'size',a.size,'created_at',a.created_at) ORDER BY a.created_at DESC,a.id) FROM captacao.attachment a WHERE a.document_request_id=d.id AND a.state='CLEAN'),'[]'::jsonb) evidence FROM workflow.document_request d WHERE d.startup_id=$1"+documentWhere('d')+" ORDER BY d.created_at DESC,d.id DESC LIMIT 101 OFFSET $2",[id,offset,filters.cursor,filters.state,filters.q])).rows:[];
        const returned = documentRows.slice(0,100).filter(doc=>['CORRECTION','REJECTED'].includes(doc.state));
        if(returned.length){
          const decisions=(await c.query(`SELECT DISTINCT ON (target) target,next_state,reason
            FROM workflow.state_event WHERE startup_id=$1 AND kind='document' AND target=ANY($2::uuid[])
            ORDER BY target,id DESC`,[id,returned.map(doc=>doc.id)])).rows;
          const latest=new Map(decisions.map(decision=>[decision.target,decision]));
          for(const doc of returned){
            const decision=latest.get(doc.id);
            if(decision?.next_state===doc.state)doc.reviewFeedback=decision.reason;
          }
        }
        return {
          company,
          profileRevision: can("enterprise.profile.read") ? (await c.query("SELECT profile_revision FROM adtis.startup WHERE id=$1",[id])).rows[0]?.profile_revision : null,
          publications: can("enterprise.submission.write")
            ? (
                await c.query(
                  "SELECT p.id,p.slug,p.version_id,v.definition FROM captacao.publication p JOIN captacao.version v ON v.id=p.version_id WHERE p.state='OPEN' AND p.audience IN ('AUTHENTICATED','PUBLIC','INVITED') AND p.starts_at<=now() AND (p.ends_at IS NULL OR p.ends_at>now()) ORDER BY p.created_at DESC LIMIT 100",
                )
              ).rows
            : [],
          submissions: can("enterprise.submission.read")
            ? (
                await c.query(
                  "SELECT id,publication_id,version_id,state,triage_state,revision,answers,submitted_at FROM captacao.submission WHERE startup_id=$1 AND author_id=$2 ORDER BY created_at DESC LIMIT 100",
                  [id, actor.id],
                )
              ).rows
            : [],
          evaluationStage: can("enterprise.results.read")
            ? (await c.query("SELECT workflow.enterprise_evaluation_stage($1) stage",[id])).rows[0].stage
            : null,
          institution: (await c.query("SELECT workflow.institution_settings_view($1) data",[id])).rows[0].data,
          results: can("enterprise.results.read") ? (await c.query("SELECT id,snapshot,published_at FROM workflow.result_release WHERE startup_id=$1 ORDER BY published_at DESC,id DESC",[id])).rows : [],
          members: can("enterprise.collaborator.manage") ? (await c.query("SELECT identity.company_members($1) data",[id])).rows[0].data : [],
          documents: documentRows.slice(0,100),
          documentOffset: offset,
          documentNextOffset: !filters.cursor&&documentRows.length>100&&offset<=999900?offset+100:null,
          documentNextCursor: documentRows.length>100?documentRows[99].id:null,
          documentCount: can('enterprise.document.read')?(await c.query('SELECT count(*)::int n FROM workflow.document_request WHERE startup_id=$1',[id])).rows[0].n:0,
          plans: can("enterprise.workflow.read")
            ? (
                await c.query(
                  "SELECT p.id,p.title,p.route,p.state,p.revision,coalesce((SELECT jsonb_agg(jsonb_build_object('id',t.id,'title',t.title,'state',t.state,'revision',t.revision,'assigned_to',t.assigned_to,'due_at',t.due_at,'requires_evidence',t.requires_evidence,'description',t.description,'overdue',t.due_at<now() AND t.state NOT IN ('DONE','CANCELLED'),'evidence',coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'name',a.name)) FROM captacao.attachment a WHERE a.task_id=t.id AND a.state='CLEAN'),'[]'::jsonb))) FROM workflow.task t WHERE t.plan_id=p.id AND (t.visibility='ENTERPRISE' OR t.assigned_to=adtis.actor_id())),'[]'::jsonb) tasks,coalesce((SELECT jsonb_agg(jsonb_build_object('id',i.id,'kind',i.kind,'body',i.body,'created_at',i.created_at)) FROM workflow.interaction i WHERE i.plan_id=p.id AND i.visibility='ENTERPRISE'),'[]'::jsonb) interactions,coalesce((SELECT jsonb_agg(to_jsonb(g)) FROM workflow.goal g WHERE g.plan_id=p.id),'[]'::jsonb) goals,coalesce((SELECT jsonb_agg(jsonb_build_object('id',m.id,'title',m.title,'kind',m.kind,'starts_at',m.starts_at,'ends_at',m.ends_at,'objectives',m.objectives,'state',m.state,'recommendations',m.recommendations,'deliverables',m.deliverables)) FROM workflow.meeting m WHERE m.plan_id=p.id),'[]'::jsonb) meetings,CASE WHEN workflow.company_manager(p.id) THEN p.objectives END objectives,CASE WHEN workflow.company_manager(p.id) THEN p.next_evaluation_at END next_evaluation_at FROM workflow.plan p WHERE p.startup_id=$1 ORDER BY p.created_at DESC LIMIT 100",
                  [id],
                )
              ).rows
            : [],
        };
      }),
    );
    return true;
  }
  if (
    req.method === "POST" &&
    (/^\/api\/captacao\/submissions(?:\/[a-f0-9-]{36}\/(save|submit|triage|link))?$/.test(
      path,
    ) ||
      /^\/api\/workflow\/plans\/[a-f0-9-]{36}\/(tasks|interactions)$/.test(
        path,
      ))
  ) {
    const b = await bodyOf(req);
    const response = await mutation(
      actor,
      "POST " + path,
      req.headers["idempotency-key"],
      b,
      requestId,
      async (c) => {
        if (path === "/api/captacao/submissions") {
          shape(b, ["publicationId", "startupId"]);
          await permission(c, "enterprise.submission.write", b.startupId);
          await c.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
            "publication:" + b.publicationId,
          ]);
          const p = await row(
            c,
            "SELECT id,version_id FROM captacao.publication WHERE id=$1 AND audience IN ('AUTHENTICATED','PUBLIC','INVITED') AND state='OPEN' AND starts_at<=now() AND (ends_at IS NULL OR ends_at>now())",
            [b.publicationId],
          );
          const r = await c.query(
            "INSERT INTO captacao.submission(publication_id,version_id,author_id,startup_id,startup_reference) VALUES($1,$2,$3,$4,$4) RETURNING id,revision",
            [p.id, p.version_id, actor.id, b.startupId],
          );
          await event(c, actor, "SUBMISSION_STARTED", r.rows[0].id, requestId);
          return { status: 201, data: r.rows[0] };
        }
        if (path.includes("/submissions/")) {
          const id = routeId(path, 4),
            action = path.split("/")[5];
          const s = await row(
            c,
            "SELECT * FROM captacao.submission WHERE id=$1 FOR UPDATE",
            [id],
          );
          version(s, b.revision);
          if (["save", "submit"].includes(action)) {
            shape(b, ["revision", "answers"]);
            insist(
              s.author_id === actor.id && s.state === "DRAFT",
              409,
              "SUBMISSION_FROZEN",
              "Esta submissão não está editável.",
            );
            await c.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
              "publication:" + s.publication_id,
            ]);
            await row(
              c,
              "SELECT id FROM captacao.publication WHERE id=$1 AND state='OPEN' AND starts_at<=now() AND (ends_at IS NULL OR ends_at>now())",
              [s.publication_id],
            );
            const v = await row(
              c,
              "SELECT definition FROM captacao.version WHERE id=$1",
              [s.version_id],
            );
            const attachments = (
              await c.query(
                'SELECT id,question_id AS "questionId",state FROM captacao.attachment WHERE submission_id=$1',
                [id],
              )
            ).rows;
            let answers;
            try {
              answers = validateAnswers(
                v.definition,
                b.answers,
                action === "submit",
                attachments,
              );
            } catch (e) {
              throw new DomainError(422, "INVALID_ANSWERS", e.message);
            }
            await c.query(
              "UPDATE captacao.submission SET answers=$2,state=$3,submitted_at=CASE WHEN $3='SUBMITTED' THEN now() ELSE NULL END,revision=revision+1,updated_at=now() WHERE id=$1",
              [id, answers, action === "submit" ? "SUBMITTED" : "DRAFT"],
            );
          } else {
            shape(
              b,
              action === "link"
                ? ["revision", "startupId", "reason"]
                : ["revision", "state", "reason"],
            );
            insist(
              s.state === "SUBMITTED",
              409,
              "SUBMISSION_NOT_SENT",
              "A submissão ainda não foi enviada.",
            );
            const reason = text(b.reason, "Motivo", 2000, 8);
            if (action === "link") {
              await permission(c, "startup.read", b.startupId);
              insist(
                s.triage_state === "VALIDATED",
                409,
                "TRIAGE_REQUIRED",
                "Valide a inscrição antes de vincular.",
              );
              await row(
                c,
                "SELECT id FROM adtis.startup WHERE id=$1 AND archived_at IS NULL",
                [b.startupId],
              );
              // Explicit association only. Creation remains the canonical integrated endpoint with legal identity validation.
              await c.query(
                "UPDATE captacao.submission SET startup_id=$2,startup_reference=$2,triage_state='LINKED',revision=revision+1 WHERE id=$1",
                [id, b.startupId],
              );
            } else {
              insist(
                [
                  "INCOMPLETE",
                  "DOCUMENTS",
                  "VERIFYING",
                  "VALIDATED",
                  "INELIGIBLE",
                  "ARCHIVED",
                ].includes(b.state),
                422,
                "INVALID_STATE",
                "Estado de triagem inválido.",
              );
              await c.query(
                "UPDATE captacao.submission SET triage_state=$2,revision=revision+1 WHERE id=$1",
                [id, b.state],
              );
            }
            await c.query(
              "INSERT INTO captacao.submission_event(submission_id,actor_id,action,reason) VALUES($1,$2,$3,$4)",
              [id, actor.id, action.toUpperCase(), reason],
            );
          }
          await event(
            c,
            actor,
            "SUBMISSION_" + action.toUpperCase(),
            id,
            requestId,
          );
          return { status: 200, data: { id, revision: s.revision + 1 } };
        }
        const planId = routeId(path, 4),
          kind = path.split("/")[5];
        const p = await row(
          c,
          "SELECT * FROM workflow.plan WHERE id=$1 AND state='ACTIVE'",
          [planId],
        );
        await permission(c, "workflow.manage", p.startup_id);
        if (kind === "tasks") {
          shape(b, ["title", "assignedTo", "dueAt", "visibility", "description", "requiresEvidence"]);
          const assignee = b.assignedTo || actor.id;
          insist(
            (await c.query("SELECT workflow.assignee_allowed($1,$2) allowed",[planId,assignee])).rows[0].allowed,
            422,
            "ASSIGNEE_REQUIRES_VALIDATION",
            "Selecione uma pessoa vinculada à empresa ou à avaliação.",
          );
          const r = await c.query(
            "INSERT INTO workflow.task(plan_id,title,assigned_to,due_at,visibility,description,requires_evidence) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id",
            [planId, text(b.title, "Tarefa", 200), assignee, b.dueAt || null, b.visibility || "INTERNAL", b.description || '', b.requiresEvidence===true],
          );
          await event(
            c,
            actor,
            "FOLLOWUP_TASK_CREATED",
            r.rows[0].id,
            requestId,
          );
          return { status: 201, data: r.rows[0] };
        }
        shape(b, ["kind", "body", "visibility"]);
        insist(
          ["MEETING", "REFERRAL", "NOTE", "RECOMMENDATION"].includes(b.kind),
          422,
          "INVALID_KIND",
          "Tipo inválido.",
        );
        const r = await c.query(
          "INSERT INTO workflow.interaction(plan_id,kind,body,actor_id,visibility) VALUES($1,$2,$3,$4,$5) RETURNING id",
          [planId, b.kind, text(b.body, "Registro", 2000), actor.id, b.visibility || "INTERNAL"],
        );
        await event(
          c,
          actor,
          "FOLLOWUP_INTERACTION_CREATED",
          r.rows[0].id,
          requestId,
        );
        return { status: 201, data: r.rows[0] };
      },
    );
    reply(
      res,
      response.status,
      response.data,
      response.replayed ? { "Idempotency-Replayed": "true" } : {},
    );
    return true;
  }
  if (
    req.method === "POST" &&
    (/^\/api\/captacao\/(questionnaires|library|versions|publications)/.test(
      path,
    ) ||
      /^\/api\/workflow\/startups\//.test(path))
  ) {
    const b = await bodyOf(req);
    const response = await mutation(
      actor,
      "POST " + path,
      req.headers["idempotency-key"],
      b,
      requestId,
      async (c) => {
        if (path === "/api/captacao/questionnaires") {
          shape(b, ["definition"]);
          const definition = parseForm(b.definition);
          const id = randomUUID(),
            versionId = randomUUID();
          await c.query(
            "INSERT INTO captacao.questionnaire(id,title,created_by) VALUES($1,$2,$3)",
            [id, definition.title, actor.id],
          );
          await c.query(
            "INSERT INTO captacao.version(id,questionnaire_id,number,definition,created_by) VALUES($1,$2,1,$3,$4)",
            [versionId, id, definition, actor.id],
          );
          await event(c, actor, "QUESTIONNAIRE_CREATED", id, requestId, null, {
            versionId,
          });
          return { status: 201, data: { id, versionId } };
        }
        if (path === "/api/captacao/library") {
          shape(b, ["question","supersedes"]);
          parseForm({
            title: "Library",
            sections: [
              { id: "library", title: "Biblioteca", questions: [b.question] },
            ],
          });
          let familyId=randomUUID(),number=1;
          if(b.supersedes){
            const source=await row(c,'SELECT family_id FROM captacao.library WHERE id=$1',[b.supersedes]);familyId=source.family_id;
            await c.query('SELECT pg_advisory_xact_lock(hashtext($1))',['library:'+familyId]);
            number=(await c.query('SELECT max(version)+1 n FROM captacao.library WHERE family_id=$1',[familyId])).rows[0].n;
          }
          const r = await c.query(
            "INSERT INTO captacao.library(label,definition,created_by,family_id,version,supersedes) VALUES($1,$2,$3,$4,$5,$6) RETURNING id",
            [b.question.label, b.question, actor.id,familyId,number,b.supersedes||null],
          );
          await event(
            c,
            actor,
            "QUESTION_LIBRARY_CREATED",
            r.rows[0].id,
            requestId,
          );
          return { status: 201, data: r.rows[0] };
        }
        if (
          /^\/api\/captacao\/versions\/[a-f0-9-]{36}\/(save|review|publish|duplicate)$/.test(
            path,
          )
        ) {
          const id = routeId(path, 4),
            action = path.split("/")[5];
          const v = await row(
            c,
            "SELECT * FROM captacao.version WHERE id=$1 FOR UPDATE",
            [id],
          );
          if (action === "duplicate") {
            shape(b, []);
            await c.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
              "questionnaire:" + v.questionnaire_id,
            ]);
            const n = (
              await c.query(
                "SELECT max(number)+1 n FROM captacao.version WHERE questionnaire_id=$1",
                [v.questionnaire_id],
              )
            ).rows[0].n;
            const newId = randomUUID();
            await c.query(
              "INSERT INTO captacao.version(id,questionnaire_id,number,definition,created_by) VALUES($1,$2,$3,$4,$5)",
              [newId, v.questionnaire_id, n, v.definition, actor.id],
            );
            await event(
              c,
              actor,
              "QUESTIONNAIRE_VERSION_CREATED",
              newId,
              requestId,
              null,
              { originalId: id },
            );
            return { status: 201, data: { id: newId, number: n } };
          }
          shape(
            b,
            action === "save"
              ? ["revision", "definition"]
              : action === "publish"
                ? ["revision", "startsAt", "endsAt", "audience"]
                : ["revision"],
          );
          version(v, b.revision);
          insist(
            v.state !== "PUBLISHED",
            409,
            "IMMUTABLE_VERSION",
            "Crie uma nova versão para editar.",
          );
          if (action === "save") {
            const definition = parseForm(b.definition);
            await c.query(
              "UPDATE captacao.version SET definition=$2,state='DRAFT',revision=revision+1 WHERE id=$1",
              [id, definition],
            );
          }
          if (action === "review") {
            parseForm(v.definition);
            await c.query(
              "UPDATE captacao.version SET state='REVIEW',revision=revision+1 WHERE id=$1",
              [id],
            );
          }
          if (action === "publish") {
            insist(
              v.state === "REVIEW",
              409,
              "REVIEW_REQUIRED",
              "Envie a versão à revisão antes de publicar.",
            );
            parseForm(v.definition);
            await c.query(
              "UPDATE captacao.version SET state='PUBLISHED',published_at=now(),revision=revision+1 WHERE id=$1",
              [id],
            );
            const pub = (
              await c.query(
                "INSERT INTO captacao.publication(version_id,starts_at,ends_at,audience,created_by) VALUES($1,coalesce($2::timestamptz,now()),$3,$4,$5) RETURNING id,slug",
                [id, b.startsAt || null, b.endsAt || null, b.audience || 'AUTHENTICATED', actor.id],
              )
            ).rows[0];
            await event(
              c,
              actor,
              "QUESTIONNAIRE_PUBLISHED",
              id,
              requestId,
              null,
              { publicationId: pub.id },
            );
            return {
              status: 201,
              data: { ...pub, link: "#captacao/" + pub.slug },
            };
          }
          await event(
            c,
            actor,
            "QUESTIONNAIRE_" + action.toUpperCase(),
            id,
            requestId,
          );
          return { status: 200, data: { id, revision: v.revision + 1 } };
        }
        if (
          /^\/api\/captacao\/publications\/[a-f0-9-]{36}\/(suspend|close|archive)$/.test(
            path,
          )
        ) {
          shape(b, []);
          const id = routeId(path, 4),
            state = {
              suspend: "SUSPENDED",
              close: "CLOSED",
              archive: "ARCHIVED",
            }[path.split("/")[5]];
          await c.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
            "publication:" + id,
          ]);
          insist(
            (
              await c.query(
                "UPDATE captacao.publication SET state=$2 WHERE id=$1 RETURNING id",
                [id, state],
              )
            ).rowCount,
            404,
            "NOT_FOUND",
            "Publicação não encontrada.",
          );
          await event(c, actor, "PUBLICATION_" + state, id, requestId);
          return { status: 200, data: { id, state } };
        }
        const startupId = routeId(path, 4),
          kind = path.split("/")[5];
        insist(
          (
            await c.query(
              "SELECT id FROM adtis.startup WHERE id=$1 AND archived_at IS NULL",
              [startupId],
            )
          ).rowCount,
          404,
          "NOT_FOUND",
          "Empresa não encontrada ou arquivada.",
        );
        if (kind === "plans") {
          shape(b, ["title", "route", "reason"]);
          const r = await c.query(
            "INSERT INTO workflow.plan(startup_id,startup_reference,title,route,reason,owner_id) VALUES($1,$1,$2,$3,$4,$5) RETURNING id",
            [
              startupId,
              text(b.title, "Título", 200),
              b.route,
              text(b.reason, "Motivo", 2000, 8),
              actor.id,
            ],
          );
          await event(
            c,
            actor,
            "FOLLOWUP_PLAN_CREATED",
            r.rows[0].id,
            requestId,
          );
          return { status: 201, data: r.rows[0] };
        }
        if (kind === "documents") {
          shape(b, ["title", "reason", "dueAt", "analysisId"]);
          if (b.analysisId)
            insist(
              (
                await c.query(
                  "SELECT id FROM adtis.analysis WHERE id=$1 AND startup_id=$2",
                  [b.analysisId, startupId],
                )
              ).rowCount,
              404,
              "NOT_FOUND",
              "Análise não encontrada.",
            );
          const r = await c.query(
            "INSERT INTO workflow.document_request(startup_id,startup_reference,analysis_id,analysis_reference,title,reason,due_at,requested_by) VALUES($1,$1,$2,$2,$3,$4,$5,$6) RETURNING id",
            [
              startupId,
              b.analysisId || null,
              text(b.title, "Título", 200),
              text(b.reason, "Motivo", 2000, 8),
              b.dueAt || null,
              actor.id,
            ],
          );
          await event(c, actor, "DOCUMENT_REQUESTED", r.rows[0].id, requestId);
          return { status: 201, data: r.rows[0] };
        }
        if (kind === "revisions") {
          shape(b, ["originalId", "reason"]);
          const original = await row(
            c,
            "SELECT id FROM adtis.disec_evaluation WHERE id=$1 AND startup_id=$2 AND completed_at IS NOT NULL",
            [b.originalId, startupId],
          );
          const r = await c.query(
            "INSERT INTO workflow.evaluation_revision(startup_id,startup_reference,original_id,original_reference,reason,requested_by) VALUES($1,$1,$2,$2,$3,$4) RETURNING id",
            [
              startupId,
              original.id,
              text(b.reason, "Justificativa", 2000, 10),
              actor.id,
            ],
          );
          await event(
            c,
            actor,
            "EVALUATION_REOPEN_REQUESTED",
            r.rows[0].id,
            requestId,
          );
          return { status: 201, data: r.rows[0] };
        }
        throw new DomainError(404, "NOT_FOUND", "Operação não encontrada.");
      },
    );
    reply(
      res,
      response.status,
      response.data,
      response.replayed ? { "Idempotency-Replayed": "true" } : {},
    );
    return true;
  }
  return false;
}
