import { transaction, mutation, shape, text } from "./repository.mjs";
import { issueInvitation } from "./access-api.mjs";
import { insist } from "./domain.mjs";
import { accessSecret, activationPhraseVerifier } from "./delivery-secrets.mjs";

export function documentPage(url){
 const raw=new URL(url,'http://localhost').searchParams.get('documentOffset')??'0';
 insist(/^\d{1,7}$/.test(raw)&&Number(raw)<=1000000&&Number(raw)%100===0,400,'INVALID_PAGE','Página documental inválida.');
 return Number(raw);
}

export function documentFilters(url){
 const p=new URL(url,'http://localhost').searchParams;
 const cursor=p.get('documentCursor'),state=p.get('documentState')||'all',q=(p.get('documentQuery')||'').trim(),offset=documentPage(url);
 insist(cursor===null||(/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(cursor)&&offset===0),400,'INVALID_PAGE','Cursor documental inválido.');
 insist(['all','REQUESTED','SENT','REVIEWING','APPROVED','REJECTED','CORRECTION','UNLINKED'].includes(state)&&q.length<=200,400,'INVALID_FILTER','Filtro documental inválido.');
 return {offset,cursor,state:state==='all'?null:state,q};
}
// A removed or foreign anchor is indistinguishable: neither may reveal information.
export async function requireDocumentCursor(c,companyId,cursor){
 if(cursor===null)return;
 const result=await c.query('SELECT 1 FROM workflow.document_request WHERE startup_id=$1 AND id=$2',[companyId,cursor]);
 insist(result.rowCount===1,400,'INVALID_DOCUMENT_CURSOR','Página desatualizada. Retorne ao início da consulta.');
}
// Aliases are fixed by the callers, never derived from request input.
export function documentWhere(alias){
 if(!['document_request','d'].includes(alias))throw Error('INVALID_DOCUMENT_ALIAS');
 return ` AND ($3::uuid IS NULL OR ROW(${alias}.created_at,${alias}.id)<(SELECT anchor.created_at,anchor.id FROM workflow.document_request anchor WHERE anchor.id=$3::uuid AND anchor.startup_id=$1)) AND ($4::text IS NULL OR ${alias}.state=$4) AND ($5::text='' OR strpos(lower(concat_ws(' ',${alias}.title,${alias}.reason)),lower($5))>0 OR EXISTS(SELECT 1 FROM captacao.attachment f WHERE f.document_request_id=${alias}.id AND f.state='CLEAN' AND strpos(lower(f.name),lower($5))>0))`;
}

// Notification pages retain the active-first order and use a stable UUID tiebreak.
export function notificationCursor(params){
 const values=params.getAll('cursor');
 insist(values.length<=1&&(values.length===0||/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(values[0])),400,'INVALID_NOTIFICATION_CURSOR','Página de notificações inválida.');
 return values[0]??null;
}
export async function notificationPage(c,cursor){
 const context=(await c.query("SELECT identity.context() AS context,CASE WHEN identity.context()='ENTERPRISE' THEN identity.snapshot() #>> '{activeContext,startupId}' END AS company")).rows[0];
 insist(context?.context!=='ENTERPRISE'||Boolean(context.company),403,'FORBIDDEN','Selecione um contexto empresarial autorizado.');
 const company=context?.company??null;
 if(cursor!==null){
  const anchor=await c.query('SELECT 1 FROM workflow.notification WHERE id=$1 AND ($2::uuid IS NULL OR startup_reference IS NULL OR startup_reference=$2)',[cursor,company]);
  insist(anchor.rowCount===1,400,'INVALID_NOTIFICATION_CURSOR','Página desatualizada. Retorne ao início das notificações.');
 }
 const {rows}=await c.query("SELECT n.id,n.kind,identity.communication_title(n.kind) AS communication_title,n.target,n.priority,n.read_at,n.created_at,n.startup_reference,COALESCE(n.strategic_event,CASE WHEN n.dedupe LIKE 'document-validity:UPCOMING:%' THEN 'DOCUMENT_EXPIRING' WHEN n.dedupe LIKE 'document-validity:OVERDUE:%' THEN 'DOCUMENT_EXPIRED' END) AS event_type,n.strategic_due,n.resolved_at FROM workflow.notification n WHERE ($2::uuid IS NULL OR n.startup_reference IS NULL OR n.startup_reference=$2) AND ($1::uuid IS NULL OR ROW(n.resolved_at IS NULL,n.created_at,n.id)<(SELECT a.resolved_at IS NULL,a.created_at,a.id FROM workflow.notification a WHERE a.id=$1 AND ($2::uuid IS NULL OR a.startup_reference IS NULL OR a.startup_reference=$2))) ORDER BY (n.resolved_at IS NULL) DESC,n.created_at DESC,n.id DESC LIMIT 101",[cursor,company]);
 return {items:rows.slice(0,100),nextCursor:rows.length>100?rows[99].id:null};
}

// Internal search returns only minimal projections of RLS-visible, active records.
const searchKinds=['all','company','analysis','protocol','document','plan','task','goal','meeting','opportunity'];
export function internalSearchFilters(params){
 const query=(params.get('q')||'').trim(),kind=params.get('kind')||'all',raw=params.get('offset')??'0';
 const terms=query.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().split(/\s+/).filter(Boolean);
 insist(query.length>=2&&query.length<=120&&terms.length<=8&&terms.length>0&&!/[\x00-\x1f\x7f]/.test(query),400,'INVALID_SEARCH','Informe de 2 a 120 caracteres e até 8 termos.');
 insist(searchKinds.includes(kind)&&/^\d{1,5}$/.test(raw)&&Number(raw)<=10000&&Number(raw)%50===0,400,'INVALID_SEARCH','Filtro ou página inválida.');
 return {terms,kind,offset:Number(raw)};
}
export async function internalSearchPage(c,filters){
 const context=(await c.query('SELECT identity.context() context')).rows[0]?.context;
 insist(context==='INTERNAL',403,'FORBIDDEN','Busca disponível apenas no ambiente interno.');
 const {terms,kind,offset}=filters;
 // RLS protects the base relations. Opportunities use their scoped search projection.
 const result=await c.query(`
 WITH companies AS (
  SELECT id,name,sector,city FROM adtis.startup WHERE archived_at IS NULL AND deleted_at IS NULL
 ), records AS (
  SELECT 'company' kind,s.id,s.id startup_id,s.name title,s.name company_name,concat_ws(' ',s.name,s.sector,s.city,s.id::text) searchable FROM companies s
  UNION ALL SELECT 'analysis',a.id,s.id,'Análise · '||a.state,s.name,concat_ws(' ',a.id::text,a.state) FROM adtis.analysis a JOIN companies s ON s.id=a.startup_id WHERE a.state NOT IN ('SUBSTITUIDA','REPROVADA_TRIAGEM')
  UNION ALL SELECT 'protocol',e.id,s.id,e.protocol||' · '||e.stage,s.name,concat_ws(' ',e.protocol,e.stage,e.reason,s.name) FROM adtis.startup_stage_entry e JOIN companies s ON s.id=e.startup_id
  UNION ALL SELECT 'protocol',pp.id,s.id,pp.protocol||' · '||pp.phase,s.name,concat_ws(' ',pp.protocol,pp.phase,pp.summary,pp.metadata->>'reference',s.name) FROM adtis.startup_phase_protocol pp JOIN companies s ON s.id=pp.startup_id
  UNION ALL SELECT 'document',d.id,s.id,d.title,s.name,concat_ws(' ',d.title,d.id::text) FROM workflow.document_request d JOIN companies s ON s.id=d.startup_id
  UNION ALL SELECT 'plan',p.id,s.id,p.title,s.name,concat_ws(' ',p.title,p.id::text) FROM workflow.plan p JOIN companies s ON s.id=p.startup_id
  UNION ALL SELECT 'task',t.id,s.id,t.title,s.name,concat_ws(' ',t.title,t.id::text) FROM workflow.task t JOIN workflow.plan p ON p.id=t.plan_id JOIN companies s ON s.id=p.startup_id
  UNION ALL SELECT 'goal',g.id,s.id,g.title,s.name,concat_ws(' ',g.title,g.id::text) FROM workflow.goal g JOIN workflow.plan p ON p.id=g.plan_id JOIN companies s ON s.id=p.startup_id
  UNION ALL SELECT 'meeting',m.id,s.id,m.title,s.name,concat_ws(' ',m.title,m.id::text) FROM workflow.meeting m JOIN workflow.plan p ON p.id=m.plan_id JOIN companies s ON s.id=p.startup_id
  UNION ALL SELECT 'opportunity',o.id,s.id,o.title,s.name,NULL
  FROM workflow.search_opportunities($1::text[],$3::integer+51) o JOIN companies s ON s.id=o.startup_id
  WHERE $2::text IN ('all','opportunity')
 )
 SELECT kind,id,startup_id,title,company_name FROM records r
 WHERE ($2::text='all' OR kind=$2) AND (kind='opportunity' OR NOT EXISTS (
  SELECT 1 FROM unnest($1::text[]) AS terms(term)
  WHERE strpos(translate(lower(r.searchable),'áàâãäéèêëíìîïóòôõöúùûüçñ','aaaaaeeeeiiiiooooouuuucn'),terms.term)=0
 ))
 ORDER BY kind,lower(title),id LIMIT 51 OFFSET $3`,[terms,kind,offset]);
 return {items:result.rows.slice(0,50),nextOffset:result.rows.length>50&&offset<10000?offset+50:null};
}

const phraseKey = () => {
  const value = process.env.ADTIS_DELIVERY_KEY;
  insist(/^[a-f0-9]{64}$/.test(value || ""), 503, "DELIVERY_UNAVAILABLE", "Verificação adicional não configurada.");
  return value;
};
const normalizedPhrase = (body) => {
  const phrase = typeof body.phrase === "string" ? body.phrase.normalize("NFC").trim() : "";
  insist(
    phrase.length >= 16 && phrase.length <= 256 && Buffer.byteLength(phrase, "utf8") <= 512 && body.phrase === body.confirmation,
    422,
    "INVALID_ACTIVATION_PHRASE",
    "Confira a palavra-chave e a confirmação.",
  );
  return phrase;
};

export async function handleOperations({
  path,
  req,
  res,
  actor,
  reply,
  bodyOf,
  requestId,
}) {
  if (!actor.v2) return false;
  const get = async (fn) => reply(res, 200, await transaction(actor, fn));
  const mutate = async (fn) => {
    const body = await bodyOf(req);
    const result = await mutation(
      actor,
      req.method + " " + path,
      req.headers["idempotency-key"],
      body,
      requestId,
      (c) => fn(c, body),
    );
    reply(
      res,
      result.status,
      result.data,
      result.replayed ? { "Idempotency-Replayed": "true" } : {},
    );
  };
  let m;
  if(path === "/api/search" && req.method === "GET"){
    const filters=internalSearchFilters(new URL(req.url,"http://localhost").searchParams);
    await get(c=>internalSearchPage(c,filters));
    return true;
  }
  if (path === "/api/identity/registrations" && req.method === "GET") {
    const state = new URL(req.url, "http://localhost").searchParams.get("state");
    await get(async c => ({ items: (await c.query("SELECT identity.registrations(100,$1) data", [state])).rows[0].data }));
    return true;
  }
  if ((m = path.match(/^\/api\/identity\/registrations\/([a-f0-9-]{36})\/complements(\/cancel)?$/)) && req.method === "POST") {
    await mutate(async (c,b) => {
      const cancel=Boolean(m[2]);
      shape(b,cancel?["revision","reason"]:["revision","message"]);
      insist(Number.isSafeInteger(b.revision)&&b.revision>0,422,"INVALID_REVISION","Atualize a solicitação antes de continuar.");
      const text=cancel?b.reason:b.message,max=cancel?500:2000;
      insist(typeof text==="string"&&text.trim().length>=12&&text.trim().length<=max,422,"INVALID_COMPLEMENT","Confira o texto e tente novamente.");
      await c.query(cancel?"SELECT identity.cancel_registration_complement($1,$2,$3,$4)":"SELECT identity.request_registration_complement($1,$2,$3,$4)",[m[1],b.revision,text.trim(),requestId]);
      return {status:200,data:{ok:true}};
    });
    return true;
  }
  if ((m = path.match(/^\/api\/identity\/registrations\/([a-f0-9-]{36})\/review$/)) && req.method === "POST") {
    await mutate(async (c,b) => {
      shape(b,["decision","revision","reason"]);
      await c.query("SELECT identity.review_registration($1,$2,$3,$4,$5)",[m[1],b.decision,b.revision,b.reason,requestId]);
      return {status:200,data:{ok:true}};
    });
    return true;
  }
  if ((m = path.match(/^\/api\/identity\/accounts\/([^/]+)\/sessions$/)) && req.method === "GET") {
    await get(async c => ({ items: (await c.query("SELECT identity.account_sessions($1) data",[decodeURIComponent(m[1])])).rows[0].data }));
    return true;
  }
  if ((m = path.match(/^\/api\/identity\/accounts\/([^/]+)\/mfa-reset$/)) && req.method === "POST") {
    await mutate(async (c,b) => {
      shape(b,["reason"]);
      await c.query('SELECT identity.reset_mfa($1,$2,$3)',[decodeURIComponent(m[1]),b.reason,requestId]);
      return {status:200,data:{ok:true}};
    });
    return true;
  }
  if ((m = path.match(/^\/api\/identity\/accounts\/([^/]+)\/recovery$/)) && req.method === "POST") {
    const secret = accessSecret("RECOVERY", phraseKey());
    await mutate(async (c,b) => {
      shape(b,["reason"]);
      await c.query("SELECT identity.assist_recovery($1,$2,$3,$4,$5,$6)",[decodeURIComponent(m[1]),secret.digest,secret.ciphertext,"env-v1",b.reason,requestId]);
      return {status:202,data:{queued:true}};
    });
    return true;
  }
  if (
    (m = path.match(
      /^\/api\/portal\/startups\/([a-f0-9-]{36})\/collaborators\/([^/]+)\/revoke$/,
    )) &&
    req.method === "POST"
  ) {
    await mutate(async (c, b) => {
      shape(b, []);
      await c.query("SELECT identity.revoke_collaborator($1,$2,$3)", [
        decodeURIComponent(m[2]),
        m[1],
        requestId,
      ]);
      return { status: 200, data: { ok: true } };
    });
    return true;
  }
  if (path === "/api/identity/memberships" && req.method === "GET") {
    const id = new URL(req.url, "http://localhost").searchParams.get(
      "startupId",
    );
    await get(async (c) => ({
      items: (await c.query("SELECT identity.company_members($1) data", [id]))
        .rows[0].data,
    }));
    return true;
  }
  if (
    (m = path.match(
      /^\/api\/identity\/analyses\/([a-f0-9-]{36})\/(assign|reviewer)$/,
    )) &&
    req.method === "POST"
  ) {
    await mutate(async (c, b) => {
      shape(b, m[2] === "assign" ? ["userId", "reason", "revision"] : ["userId", "reason"]);
      if (m[2] === "assign") {
        insist(Number.isSafeInteger(b.revision)&&b.revision>0,422,"INVALID_REVISION","Atualize a análise antes de atribuir o responsável.");
        await c.query("SELECT identity.assign_evaluator($1,$2,$3,$4,$5)", [
          m[1],
          b.userId,
          b.reason,
          requestId,
          b.revision,
        ]);
      } else
        await c.query("SELECT identity.assign_reviewer($1,$2,$3)", [
          m[1],
          b.userId,
          requestId,
        ]);
      return { status: 200, data: { id: m[1] } };
    });
    return true;
  }
  if (
    (m = path.match(/^\/api\/portal\/startups\/([a-f0-9-]{36})\/profile$/)) &&
    req.method === "POST"
  ) {
    await mutate(async (c, b) => {
      shape(b, ["name", "city", "sector", "revision"]);
      await c.query("SELECT workflow.update_company($1,$2,$3,$4,$5,$6)", [
        m[1],
        b.name,
        b.city,
        b.sector,
        requestId,
        b.revision,
      ]);
      return { status: 200, data: { id: m[1] } };
    });
    return true;
  }
  if (
    (m = path.match(/^\/api\/disec\/evaluations\/([a-f0-9-]{36})\/publish$/)) &&
    req.method === "POST"
  ) {
    await mutate(async (c, b) => {
      shape(b, []);
      const governed = await c.query(`SELECT 1 FROM adtis.disec_evaluation e
        JOIN adtis.disec_method m ON m.version=e.method_version
        LEFT JOIN adtis.analysis_flow f ON f.analysis_id=e.analysis_id
        WHERE e.id=$1 AND (m.config #>> '{workflowPolicy,version}'='2026.12.4' OR f.data->>'workflow'='2026.12.4')`,[m[1]]);
      insist(!governed.rowCount,409,'FLOW_CONFIRMATION_REQUIRED','Publique pela Confirmação da Central de Análises.');
      return {
        status: 201,
        data: (
          await c.query("SELECT workflow.publish_result($1,$2) id", [
            m[1],
            requestId,
          ])
        ).rows[0],
      };
    });
    return true;
  }
  if (path === "/api/identity/teams" && req.method === "GET") {
    await get(async (c) => ({
      items: (await c.query("SELECT identity.team_list() data")).rows[0].data,
    }));
    return true;
  }
  if (path === "/api/identity/invitations" && req.method === "GET") {
    await get(async (c) => ({
      items: (await c.query("SELECT identity.invitation_list() data")).rows[0]
        .data,
    }));
    return true;
  }
  if (
    (m = path.match(
      /^\/api\/identity\/invitations\/([a-f0-9-]{36})\/(revoke|resend)$/,
    )) &&
    req.method === "POST"
  ) {
    const b = await bodyOf(req);
    shape(b, ["phrase", "confirmation", "phraseExpiresAt"]);
    const result = await transaction(
      actor,
      async (c) =>
        (
          await c.query("SELECT identity.invitation_operation($1,$2,$3) data", [
            m[1],
            m[2],
            requestId,
          ])
        ).rows[0].data,
      { authorizationWrite: true },
    );
    if (m[2] === "resend") {
      const phraseRequired = result.template.requiresActivationPhrase === true;
      if (phraseRequired) {
        normalizedPhrase(b);
        insist(
          Number.isFinite(new Date(b.phraseExpiresAt).getTime()),
          422,
          "INVALID_ACTIVATION_PHRASE",
          "Informe a validade da nova palavra-chave.",
        );
      }
      await issueInvitation(
        actor,
        {
          login: result.login,
          ...result.template,
          parentId: result.parentId,
          ...(phraseRequired
            ? {
                activationPhrase: b.phrase,
                activationPhraseConfirmation: b.confirmation,
                activationPhraseExpiresAt: b.phraseExpiresAt,
              }
            : {}),
        },
        requestId,
      );
    }
    reply(res, 202, { queued: m[2] === "resend", revoked: m[2] === "revoke" });
    return true;
  }
  if (
    (m = path.match(/^\/api\/identity\/invitations\/([a-f0-9-]{36})\/expiration$/)) &&
    req.method === "POST"
  ) {
    await mutate(async (c, b) => {
      shape(b, ["expiresAt"]);
      const expiration = new Date(b.expiresAt);
      insist(Number.isFinite(expiration.getTime()), 422, "INVALID_INVITATION_EXPIRATION", "Informe uma validade válida.");
      const context = (await c.query("SELECT identity.invitation_admin_context($1,'expiration') data", [m[1]])).rows[0].data;
      await c.query("SELECT identity.set_invitation_expiration($1,$2,$3)", [context.digest, expiration.toISOString(), requestId]);
      return { status: 200, data: { updated: true, expiresAt: expiration.toISOString() } };
    });
    return true;
  }
  if (
    (m = path.match(/^\/api\/identity\/invitations\/([a-f0-9-]{36})\/phrase$/)) &&
    req.method === "POST"
  ) {
    await mutate(async (c, b) => {
      shape(b, ["phrase", "confirmation", "expiresAt"]);
      const phrase = normalizedPhrase(b);
      const expiration = new Date(b.expiresAt);
      insist(Number.isFinite(expiration.getTime()), 422, "INVALID_ACTIVATION_PHRASE", "Informe a validade da palavra-chave.");
      const context = (await c.query("SELECT identity.invitation_admin_context($1,'phrase.replace') data", [m[1]])).rows[0].data;
      const verifier = activationPhraseVerifier({ phrase, digest: context.digest, login: context.login }, phraseKey());
      await c.query("SELECT identity.replace_activation_phrase($1,$2,$3,$4)", [m[1], verifier, expiration.toISOString(), requestId]);
      return { status: 200, data: { configured: true, expiresAt: expiration.toISOString() } };
    });
    return true;
  }
  if (
    (m = path.match(/^\/api\/identity\/invitations\/([a-f0-9-]{36})\/phrase\/revoke$/)) &&
    req.method === "POST"
  ) {
    await mutate(async (c, b) => {
      shape(b, []);
      await c.query("SELECT identity.revoke_activation_phrase($1,$2)", [m[1], requestId]);
      return { status: 200, data: { revoked: true } };
    });
    return true;
  }
  if (
    (path === "/api/identity/teams" ||
      /^\/api\/identity\/teams\/[a-f0-9-]{36}\/members$/.test(path)) &&
    req.method === "POST"
  ) {
    await mutate(async (c, b) => {
      shape(b, ["name", "userId", "active"]);
      const id = path.split("/")[4] || null;
      const r = await c.query(
        "SELECT identity.manage_team($1,$2,$3,$4,$5) id",
        [
          id,
          b.name ? text(b.name, "Nome", 100) : null,
          b.userId || null,
          b.active !== false,
          requestId,
        ],
      );
      return { status: 201, data: r.rows[0] };
    });
    return true;
  }
  if (path === "/api/identity/memberships" && req.method === "POST") {
    await mutate(async (c, b) => {
      shape(b, ["userId", "startupId", "active"]);
      await c.query("SELECT identity.change_membership($1,$2,$3,$4)", [
        b.userId,
        b.startupId,
        b.active !== false,
        requestId,
      ]);
      return { status: 200, data: { startupId: b.startupId } };
    });
    return true;
  }
  if (
    (m = path.match(
      /^\/api\/identity\/accounts\/([^/]+)\/(sessions|principal)$/,
    )) &&
    req.method === "POST"
  ) {
    await mutate(async (c, b) => {
      const uid = decodeURIComponent(m[1]);
      if (m[2] === "sessions") {
        shape(b, []);
        await c.query("SELECT identity.revoke_sessions($1,$2)", [
          uid,
          requestId,
        ]);
      } else {
        shape(b, ["email", "reason", "confirmation"]);
        insist(
          b.confirmation === uid,
          422,
          "CONFIRMATION_REQUIRED",
          "Confirme o ID da identidade.",
        );
        await c.query("SELECT identity.bind_principal($1,$2,$3,$4)", [
          uid,
          b.email,
          b.reason,
          requestId,
        ]);
      }
      return { status: 200, data: { ok: true } };
    });
    return true;
  }
  if (path === "/api/notifications" && req.method === "GET") {
    const cursor=notificationCursor(new URL(req.url,"http://localhost").searchParams);
    await get(c=>notificationPage(c,cursor));
    return true;
  }
  if (
    (m = path.match(/^\/api\/notifications\/([a-f0-9-]{36})\/read$/)) &&
    req.method === "POST"
  ) {
    await mutate(async (c, b) => {
      shape(b, []);
      await c.query("SELECT workflow.mark_notification($1)", [m[1]]);
      return { status: 200, data: { ok: true } };
    });
    return true;
  }
  if (
    (m = path.match(
      /^\/api\/workflow\/startups\/([a-f0-9-]{36})\/(plans|documents|revisions|timeline)$/,
    )) &&
    req.method === "GET"
  ) {
    await get(async (c) => {
      const action = {
        plans: "workflow.read",
        documents: "document.read",
        revisions: "evaluation.read",
        timeline: "workflow.read",
      }[m[2]];
      await c.query("SELECT identity.require_permission($1,$2)", [
        action,
        m[1],
      ]);
      const table = {
        plans: "plan",
        documents: "document_request",
        revisions: "evaluation_revision",
        timeline: "state_event",
      }[m[2]];
      const filters=m[2]==='documents'?documentFilters(req.url):null;
      const offset=filters?.offset||0;
      if(filters)await requireDocumentCursor(c,m[1],filters.cursor);
      const items = (
        await c.query(
          `SELECT *${m[2] === 'documents' ? ",to_char(valid_until,'YYYY-MM-DD') validity_date,CASE WHEN valid_until IS NULL THEN 'UNKNOWN' WHEN valid_until < (now() AT TIME ZONE 'America/Fortaleza')::date THEN 'EXPIRED' WHEN valid_until <= (now() AT TIME ZONE 'America/Fortaleza')::date + 30 THEN 'EXPIRING' ELSE 'VALID' END validity_status,EXISTS(SELECT 1 FROM workflow.document_request successor WHERE successor.previous_document_id=document_request.id) has_successor,EXISTS(SELECT 1 FROM workflow.document_request successor WHERE successor.previous_document_id=document_request.id AND successor.state='APPROVED') superseded" : ''} FROM workflow.${table} WHERE startup_id=$1${filters?documentWhere('document_request'):''} ORDER BY created_at DESC${m[2]==='documents'?',id DESC LIMIT 101 OFFSET $2':' LIMIT 100'}`,
          filters?[m[1],offset,filters.cursor,filters.state,filters.q]:[m[1]],
        )
      ).rows;
      const nextOffset=filters&&!filters.cursor&&items.length>100&&offset<=999900?offset+100:null;
      const nextCursor=filters&&items.length>100?items[99].id:null;
      if(m[2]==='documents'&&items.length>100)items.pop();
      if (m[2] === "plans")
        for (const plan of items) {
          plan.tasks = (
            await c.query(
              "SELECT t.*,due_at<now() AND state NOT IN ('DONE','CANCELLED') overdue,coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'name',a.name)) FROM captacao.attachment a WHERE a.task_id=t.id AND a.state='CLEAN'),'[]'::jsonb) evidence FROM workflow.task t WHERE plan_id=$1 ORDER BY id",
              [plan.id],
            )
          ).rows;
          plan.interactions = (
            await c.query(
              "SELECT id,kind,body,actor_id,created_at,visibility FROM workflow.interaction WHERE plan_id=$1 ORDER BY created_at",
              [plan.id],
            )
          ).rows;
          plan.goals = (
            await c.query(
              "SELECT * FROM workflow.goal WHERE plan_id=$1 ORDER BY created_at",
              [plan.id],
            )
          ).rows;
          plan.meetings = (
            await c.query(
              "SELECT m.*,x.name mentor_name FROM workflow.meeting m LEFT JOIN workflow.mentor x ON x.id=m.mentor_id WHERE plan_id=$1 ORDER BY starts_at",
              [plan.id],
            )
          ).rows;
        }
      if (m[2] === "documents" && items.length) {
        const grouped=new Map(items.map(d=>[d.id,[]]));
        const evidence=(await c.query("SELECT a.document_request_id,a.id,a.name,a.mime,a.size,a.sha256,a.created_at FROM captacao.attachment a WHERE a.document_request_id=ANY($1::uuid[]) AND a.state='CLEAN' ORDER BY a.created_at DESC,a.id",[items.map(d=>d.id)])).rows;
        for(const {document_request_id,...file} of evidence)grouped.get(document_request_id)?.push(file);
        for(const doc of items)doc.evidence=grouped.get(doc.id);
      }
      return m[2]==='documents'?{items,nextOffset,nextCursor,offset}:{items};
    });
    return true;
  }
  if (
    (m = path.match(
      /^\/api\/workflow\/(documents|revisions|plans|tasks)\/([a-f0-9-]{36})\/(transition|route|renew)$/,
    )) &&
    req.method === "POST"
  ) {
    await mutate(async (c, b) => {
      if (m[3] === "renew") {
        insist(m[1] === "documents",404,"NOT_FOUND","Operação não encontrada.");
        shape(b,["revision","reason","dueAt"]);
        const id=(await c.query("SELECT workflow.renew_document($1,$2,$3,$4,$5) id",[m[2],b.revision,b.reason,b.dueAt||null,requestId])).rows[0].id;
        return {status:201,data:{id}};
      }
      if (m[3] === "route") {
        insist(m[1] === "plans", 404, "NOT_FOUND", "Operação não encontrada.");
        shape(b, ["route", "revision", "reason"]);
        await c.query("SELECT workflow.change_route($1,$2,$3,$4,$5)", [
          m[2],
          b.route,
          b.revision,
          b.reason,
          requestId,
        ]);
        return { status: 200, data: { id: m[2], revision: b.revision + 1 } };
      }
      shape(b, ["state", "revision", "reason", "validUntil"]);
      if (Object.hasOwn(b, "validUntil")) {
        insist(m[1] === "documents" && b.state === "APPROVED", 400, "INVALID_VALIDITY", "Validade disponível somente na aprovação documental.");
        insist(b.validUntil === null || (typeof b.validUntil === "string" && /^\d{4}-\d{2}-\d{2}$/.test(b.validUntil)), 400, "INVALID_VALIDITY", "Data de validade inválida.");
        const data = (await c.query("SELECT workflow.approve_document_validity($1,$2,$3,$4::date,$5) data", [m[2],b.revision,b.reason,b.validUntil,requestId])).rows[0].data;
        return { status: 200, data };
      }
      const kind = {
        documents: "document",
        revisions: "revision",
        plans: "plan",
        tasks: "task",
      }[m[1]];
      const data = (
        await c.query("SELECT workflow.transition($1,$2,$3,$4,$5,$6) data", [
          kind,
          m[2],
          b.state,
          b.revision,
          b.reason,
          requestId,
        ])
      ).rows[0].data;
      return { status: 200, data };
    });
    return true;
  }
  return false;
}
