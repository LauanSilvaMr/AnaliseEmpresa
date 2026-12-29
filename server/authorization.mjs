import { insist } from "./domain.mjs";
import { FLOW_ACTIONS } from "../shared/analysis-flow.mjs";
// Closed route inventory; permissions are exact keys from shared/permissions.json.
export function routeContract(route, body = {}) {
  const [method, path] = route.split(" ");
  let m;
  if (route === "POST /api/filho/convert-to-startup") return {action:"startup.analysis.create",childConversion:true};
  if (route === "POST /api/filho/delete-lead") return {action:"superadmin.manage",global:true};
  if (path==='/api/analytics/child-alerts'&&method==='GET') return {action:'captacao.read',global:true};
  if (path==='/api/analytics/child-alerts/sync'&&method==='POST') return {action:'captacao.triage'};
  if (/^\/api\/analytics\/child-alerts\/[^/]+\/(?:read|status)$/.test(path)&&method==='POST') return {action:'captacao.triage'};
  if (/^\/api\/analytics\/child-questions(?:\/[^/]+)?$/.test(path)) return {action:method==='GET'?'questionnaire.read':'questionnaire.manage'};
  if(path==='/api/analytics/child-questions/versions'&&method==='GET')return {action:'questionnaire.read',global:true};
  if(path==='/api/analytics/child-questions/reset'&&method==='POST')return {action:'questionnaire.manage',global:true};
  if (path === "/api/analytics/exit-reasons" && method === "GET") return { action: "reports.read", any: true };
  if (path === "/api/analytics/meta4-targets" && method === "GET") return { action: "reports.read", any: true };
  if (path === "/api/analytics/meta4-forecast" && method === "GET") return { action: "reports.read", any: true };
  if (path === "/api/analytics/disec-agreement" && method === "GET") return { action: "superadmin.manage", global: true };
  if (path === "/api/analytics/disec-outcomes" && method === "GET") return { action: "reports.read", any: true };
  if (path === "/api/analytics/flow-health" && method === "GET") return { action: "reports.read", any: true };
  if ((m = path.match(/^\/api\/startups\/([a-f0-9-]{36})\/milestones$/)) && method === "GET") return { action: "evaluation.read", startupId: m[1] };
  if ((m = path.match(/^\/api\/startups\/([a-f0-9-]{36})\/milestones$/)) && method === "POST") return { action: "evaluation.triage", startupId: m[1] };
  if (path === "/api/analytics/disec-agreement/sample" && method === "POST") return { action: "superadmin.manage", global: true };
  if (path === "/api/analytics/disec-agreement/mine" && method === "GET") return { action: "evaluation.read", any: true };
  if (/^\/api\/analytics\/disec-agreement\/[a-f0-9-]{36}$/.test(path) && method === "POST") return { action: "evaluation.read", any: true };
  if (path === "/api/analytics/meta4-targets" && (method === "PUT" || method === "POST")) return { action: "superadmin.manage", global: true };
  if (path === "/api/analysis-flow/sla-config" && method === "GET") return { action: "evaluation.read", any: true };
  if (path === "/api/analysis-flow/sla-config" && (method === "PUT" || method === "POST")) return { action: "superadmin.manage", global: true };
  if ((m = path.match(/^\/api\/startups\/([a-f0-9-]{36})\/public-evidences$/)) && method === "GET") return { action: "evaluation.read", startupId: m[1] };
  if ((m = path.match(/^\/api\/public-evidences\/([a-f0-9-]{36})\/decide$/)) && method === "POST") return { action: "evaluation.triage", any: true };
  if ((m = path.match(/^\/api\/analyses\/([a-f0-9-]{36})\/devolutiva$/)) && method === "GET") return { action: "evaluation.read", analysisId: m[1] };
  if ((m = path.match(/^\/api\/analyses\/([a-f0-9-]{36})\/devolutiva$/)) && method === "POST") return { action: "evaluation.disec.edit", alternatives: ["evaluation.approve", "superadmin.manage"], analysisId: m[1] };
  if ((m = path.match(/^\/api\/analyses\/([a-f0-9-]{36})\/devolutiva\/approve$/)) && method === "POST") return { action: "evaluation.approve", alternatives: ["superadmin.manage"], analysisId: m[1] };
  // Global dashboard access never grants account administration or infrastructure operations.
  if ((method==='GET' && /^\/api\/analytics\/(?:overview|stream|ws|realtime-status|metrics-definitions|views|config|incidents|alerts|reports(?:\/[^/]+\/download)?)$/.test(path)) ||
      (['POST','PUT','PATCH','DELETE'].includes(method) && /^\/api\/analytics\/(?:views|config|incidents\/[^/]+(?:\/status)?|alerts\/[^/]+(?:\/mute)?|reports(?:\/schedule(?:\/[^/]+)?)?)$/.test(path))) {
    return {action:'analytics.access',global:true};
  }
  if (path.startsWith("/api/analytics/") && !(method === "POST" && path === "/api/analytics/events")) {
    return { action: "superadmin.manage" };
  }
  if (
    route === "POST /api/filho/public-diagnostic" ||
    route === "GET /api/filho/questions" ||
    route === "GET /api/public/institution" ||
    (method === "GET" && /^\/api\/public\/client-portal\/[a-z0-9-]+$/.test(path)) ||
    (method === "POST" && /^\/api\/public\/client-portal\/[a-z0-9-]+\/unlock$/.test(path))
  ) {
    return null;
  }
  if(/^\/api\/identity\/mailbox-requests(?:\/[a-f0-9-]{36})?$/.test(path)&&method==='GET')return {action:'account.read'};
  if(/^\/api\/identity\/mailbox-requests\/[a-f0-9-]{36}\/action$/.test(path)&&method==='POST')return {action:'account.review'};
  if(["GET /api/communication/preferences","POST /api/communication/preferences","GET /api/communication/catalog","GET /api/identity/me/sessions","POST /api/identity/me/sessions/revoke-others","POST /api/identity/me/password","GET /api/portal/client-panel"].includes(route))return {self:true};
  if(route==="GET /api/communication/operations")return {action:"environment.read"};
  // E-mail global: somente o Superadmin (o banco reconfere superadmin.manage e a senha recente no envio).
  if(/^\/api\/communication\/broadcasts(?:\/audience)?$/.test(path)&&(method==='GET'||(method==='POST'&&path==='/api/communication/broadcasts')))return {action:'superadmin.manage',global:true};
  if(path==='/api/communication/broadcast-templates'&&(method==='GET'||method==='POST'))return {action:'superadmin.manage',global:true};
  if(/^\/api\/communication\/broadcast-templates\/[a-f0-9-]{36}$/.test(path)&&(method==='PUT'||method==='DELETE'))return {action:'superadmin.manage',global:true};
  if (method === "GET" && /^\/api\/filho\/(?:empresas|responsaveis)$/.test(path)) return { action:"captacao.read" };
  if (/^\/api\/filho\/oportunidades\/[^/]+\/[^/]+$/.test(path) && ["GET","POST"].includes(method))
    return { action: method==="GET" ? "captacao.read" : "captacao.assign" };
  if (method === "GET" && (path === "/api/filho/analitica" ||
      /^\/api\/filho\/diagnosticos\/[^/]+\/[^/]+$/.test(path))) return { action: "captacao.read" };
  if((m=path.match(/^\/api\/workflow\/startups\/([a-f0-9-]{36})\/intelligence-owners$/))&&method==='GET')return {action:'workflow.manage',startupId:m[1]};
  if(path==='/api/workflow/intelligence-export'&&method==='GET')return {action:'workflow.read',any:true};
  if((m=path.match(/^\/api\/workflow\/startups\/([a-f0-9-]{36})\/intelligence-export$/))&&method==='GET')return {action:'workflow.read',startupId:m[1]};
  if(path==='/api/workflow/partners'&&method==='GET')return {action:'workflow.read',any:true};
  if(/^\/api\/workflow\/partners(?:\/[a-f0-9-]{36})?$/.test(path)&&method==='POST')return {action:'workflow.manage',any:true};
  if((m=path.match(/^\/api\/workflow\/startups\/([a-f0-9-]{36})\/insights$/))&&method==='GET')return {action:'workflow.read',startupId:m[1]};
  if((m=path.match(/^\/api\/workflow\/startups\/([a-f0-9-]{36})\/intelligence\/[a-f0-9-]{36}\/partner$/))&&method==='POST')return {action:'workflow.manage',startupId:m[1]};
  if((m=path.match(/^\/api\/workflow\/startups\/([a-f0-9-]{36})\/opportunities\/[a-f0-9-]{36}\/references$/))&&['GET','POST'].includes(method))return {action:method==='POST'?'workflow.manage':'workflow.read',startupId:m[1]};
  if(path==='/api/workflow/intelligence'&&method==='GET')return {action:'workflow.read',any:true};
  if((m=path.match(/^\/api\/workflow\/startups\/([a-f0-9-]{36})\/(?:intelligence(?:\/[a-f0-9-]{36})?|opportunities\/[a-f0-9-]{36}\/details)$/)))return {action:method==='POST'?'workflow.manage':'workflow.read',startupId:m[1]};
  // Authenticated per-company communications and commercial opportunities.
  if ((m = path.match(/^\/api\/workflow\/startups\/([a-f0-9-]{36})\/(messages|engagement|opportunities)(?:\/([a-f0-9-]{36})\/state)?$/))) {
    const write = method === 'POST';
    return {
      action: m[2] === 'messages' && write ? 'workflow.manage'
        : (m[2] === 'opportunities' && write ? 'workflow.manage' : 'workflow.read'),
      alternatives: m[2] === 'messages' ? [write ? 'enterprise.workflow.write' : 'enterprise.workflow.read'] : [],
      startupId: m[1],
    };
  }
  if (path === "/api/identity/registrations") return { action: "account.read" };
  if(method==='GET'&&path==='/api/identity/registration-metrics')return {action:'environment.read'};
  if (/^\/api\/identity\/registrations\/[a-f0-9-]{36}\/(?:review|complements(?:\/cancel)?)$/.test(path)) return { action: "account.review" };
  if (/^\/api\/identity\/accounts\/[^/]+\/recovery$/.test(path)) return { action: "account.recovery.request" };
  if (method==='POST' && /^\/api\/identity\/accounts\/[^/]+\/mfa-reset$/.test(path)) return {action:'account.recovery.request'};
  if (method === "GET" && /^\/api\/identity\/accounts\/[^/]+\/sessions$/.test(path)) return { action: "account.read" };
  // Fluxo da Central de Análises (db/095): leitura exige avaliação; cada ação exige a permissão da etapa.
  if(method==='GET'&&path==='/api/analysis-flow')return {action:'evaluation.read',any:true};
  // Metodologia completa: termos de fase (a API confere quem opera a fase), aceite da data pela empresa e acompanhamento.
  if((m=path.match(/^\/api\/analysis-flow\/([a-f0-9-]{36})\/terms(?:\/(?:reopen|[a-f0-9-]{36}\.pdf))?$/))&&['GET','POST'].includes(method))
    return {action:'evaluation.read',analysisId:m[1]};
  if((m=path.match(/^\/api\/startups\/([a-f0-9-]{36})\/disec-schedule-acceptances$/))&&['GET','POST'].includes(method))
    return {action:method==='POST'?'enterprise.workflow.write':'evaluation.read',alternatives:method==='POST'?[]:['enterprise.workflow.read'],startupId:m[1]};
  if((m=path.match(/^\/api\/startups\/([a-f0-9-]{36})\/disec-followup$/))&&['GET','POST'].includes(method))
    return {action:method==='POST'?'evaluation.triage':'evaluation.read',alternatives:method==='POST'?['enterprise.workflow.write']:['enterprise.workflow.read'],startupId:m[1]};
  if(method==='GET'&&(m=path.match(/^\/api\/analysis-flow\/([a-f0-9-]{36})$/)))
    return {action:'evaluation.read',analysisId:m[1]};
  if(method==='POST'&&(m=path.match(/^\/api\/analysis-flow\/([a-f0-9-]{36})$/)))
    return {action:Object.hasOwn(FLOW_ACTIONS,body?.action)?FLOW_ACTIONS[body.action]:'role.grant',analysisId:m[1]};
  // Protocolos do Dash Geral: entrar na triagem exige quem tria; acompanhamento, quem gere o acompanhamento.
  if((m=path.match(/^\/api\/startups\/([a-f0-9-]{36})\/stage-entries$/))&&['GET','POST'].includes(method))
    return {action:method==='GET'?'startup.read':body?.stage==='ACOMPANHAMENTO'?'workflow.manage':'evaluation.triage',startupId:m[1]};
  if((m=path.match(/^\/api\/startups\/([a-f0-9-]{36})\/protocols$/))&&['GET','POST'].includes(method))
    return {action:method==='GET'?'startup.read':'evaluation.triage',startupId:m[1]};
  if(/^\/api\/development\/mentors\/[a-f0-9-]{36}\/availability$/.test(path))return {action:"workflow.manage",any:true};
  if ((m=path.match(/^\/api\/enterprise\/startups\/([a-f0-9-]{36})\/(profile|submissions\/([a-f0-9-]{36}))$/))) return {granular:true,startupId:m[1],resourceType:m[2]==="profile"?"PROFILE":"SUBMISSION",resourceId:m[3]||m[1]};
  if ((m=path.match(/^\/api\/enterprise\/startups\/([a-f0-9-]{36})\/delegations$/))) return {action:"enterprise.collaborator.manage",startupId:m[1]};
  if ((m=path.match(/^\/api\/enterprise\/delegations\/([a-f0-9-]{36})\/revoke$/))) return {delegationId:m[1]};
  if (
    (m = path.match(/^\/api\/identity\/startups\/([a-f0-9-]{36})\/portfolio$/))
  )
    return { action: "role.grant", startupId: m[1] };
  if (
    (m = path.match(/^\/api\/portal\/startups\/([a-f0-9-]{36})\/reevaluation$/))
  )
    return { action: "enterprise.evaluation.request", startupId: m[1] };
  if (path === "/api/identity/permission-groups")
    return { action: method === "GET" ? "account.read" : "role.grant" };
  if (
    (m = path.match(
      /^\/api\/journey\/submissions\/([a-f0-9-]{36})\/(assign|advance|interviews|decision|supplements)$/,
    ))
  )
    return m[2] === "supplements"
      ? { prospectId: m[1] }
      : {
          processId: m[1],
          action:
            { assign: "captacao.assign", decision: "captacao.decide" }[m[2]] ||
            "captacao.triage",
        };
  if (
    (m = path.match(/^\/api\/journey\/interviews\/([a-f0-9-]{36})\/complete$/))
  )
    return { interviewId: m[1], action: "captacao.triage" };
  if (path === "/api/development/mentors")
    return { action: "workflow.manage", any: true };
  if (
    (m = path.match(
      /^\/api\/development\/plans\/([a-f0-9-]{36})\/(goals|meetings|details)$/,
    ))
  )
    return {
      action: "workflow.manage",
      planId: m[1],
      alternatives: m[2] === "meetings" ? ["enterprise.meeting.schedule"] : [],
    };
  if (
    (m = path.match(
      /^\/api\/development\/(goals|meetings)\/([a-f0-9-]{36})\/update$/,
    ))
  )
    return { action: "workflow.manage", resource: { kind: m[1], id: m[2] } };
  if ((m = path.match(/^\/api\/identity\/accounts\/([^/]+)\/(edit|access|audit)$/)))
    return { action: m[2] === "audit" ? "audit.read" : "account.status" };
  if (
    /^\/api\/identity\/invitations\/[a-f0-9-]{36}\/(expiration|phrase(?:\/revoke)?)$/.test(
      path,
    )
  )
    return { action: "invitation.resend" };
  const fixed = {
    "GET /api/startups": "startup.read",
    "POST /api/startups": "startup.analysis.create",
    "POST /api/startups/bulk-validate": "startup.analysis.create",
    "POST /api/startups/bulk-import": "startup.analysis.create",
    "POST /api/filho/convert-to-startup": "startup.analysis.create",
    "GET /api/search": "startup.read",
    "GET /api/analyses": "evaluation.read",
    "GET /api/criteria": "criteria.read",
    "POST /api/criteria": "criteria.manage",
    "GET /api/metrics": "reports.read",
    "GET /api/audit-events": "audit.read",
    "GET /api/environment/database": "environment.read",
    "GET /api/environment/integrations": "environment.read",
    "GET /api/environment/operations": "environment.read",
    "POST /api/environment/integrations": "superadmin.manage",
    "POST /api/registry/cnpj": "registry.lookup",
    "POST /api/registry/cep": "registry.lookup",
    "POST /api/registry/search": "registry.lookup",
    "GET /api/disec/methods": "methodology.read",
    "GET /api/disec/catalogs": "methodology.read",
    "POST /api/disec/catalogs": "methodology.manage",
    "POST /api/disec/methods": "methodology.manage",
    "POST /api/disec/simulate": "methodology.simulate",
    "POST /api/disec/simulate-portfolio": "methodology.simulate",
    "GET /api/disec/approach": "ranking.read",
    "GET /api/v2/ranking": "ranking.read",
    "GET /api/v2/ranking/history": "ranking.read",
    "GET /api/v2/institution": "environment.read",
    "POST /api/v2/institution": "superadmin.manage",
    "GET /api/v2/metrics": "captacao.metrics",
    "GET /api/identity/accounts": "account.read",
    "POST /api/identity/grants": "role.grant",
    "POST /api/identity/teams": "team.manage",
    "GET /api/identity/teams": "team.manage",
    "POST /api/identity/memberships": "membership.manage",
    "GET /api/captacao/submissions": "captacao.read",
    "POST /api/captacao/submissions": "enterprise.submission.write",
  };
  if (route === "POST /api/registry/cnpj" && body.analysisId)
    return { action: "registry.lookup", analysisId: body.analysisId };
  if (fixed[route])
    return { action: fixed[route], startupId: body.startupId || null };
  if (
    /^POST \/api\/captacao\/(forms\/[a-f0-9-]{36}\/draft|drafts\/[a-f0-9-]{36}\/(save|submit))$/.test(
      route,
    )
  )
    return { self: true };
  if (
    (m = path.match(
      /^\/api\/portal\/startups\/([a-f0-9-]{36})\/collaborators\/[^/]+\/revoke$/,
    ))
  )
    return { action: "enterprise.collaborator.manage", startupId: m[1] };
  if ((m = path.match(/^\/api\/portal\/startups\/([a-f0-9-]{36})\/profile$/)))
    return { action: "enterprise.profile.write", startupId: m[1] };
  if ((m = path.match(/^\/api\/disec\/evaluations\/([a-f0-9-]{36})\/publish$/)))
    return { action: "evaluation.publish", evaluationId: m[1] };
  if (
    (m = path.match(
      /^\/api\/identity\/analyses\/([a-f0-9-]{36})\/(assign|reviewer)$/,
    ))
  )
    return { action: "role.grant", analysisId: m[1] };
  if (/^POST \/api\/notifications\/[a-f0-9-]{36}\/read$/.test(route))
    return { self: true };
  if (/^POST \/api\/identity\/teams\/[a-f0-9-]{36}\/members$/.test(route))
    return { action: "team.manage" };
  if (method === "POST" && (m = path.match(/^\/api\/workflow\/documents\/([a-f0-9-]{36})\/renew$/)))
    return { action: "document.request", resource: { kind: "documents", id: m[1] } };
  if (route === "POST /api/files")
    return {
      action: body.taskId
        ? "enterprise.workflow.write"
        : body.documentId
          ? "enterprise.document.write"
          : "enterprise.submission.write",
      documentId: body.documentId,
      submissionId: body.submissionId,
      taskId: body.taskId,
      supplementId: body.supplementId,
    };
  if (
    (m = path.match(
      /^\/api\/workflow\/(documents|revisions|plans|tasks)\/([a-f0-9-]{36})\/(transition|route)$/,
    ))
  )
    return {
      action:
        m[1] === "documents"
          ? body.state === "SENT"
            ? "enterprise.document.write"
            : "document.review"
          : m[1] === "revisions"
            ? "evaluation.approve"
            : "workflow.manage",
      alternatives: m[1] === "tasks" ? ["enterprise.workflow.write"] : [],
      resource: { kind: m[1], id: m[2] },
    };
  if (/^GET \/api\/startups\/(archived|vault|trash)$/.test(route))
    return { action: "retention.read" };
  if (
    (m = path.match(
      /^\/api\/startups\/([a-f0-9-]{36})\/(identity|archive|delete|restore|restore-trash|restore-vault|permanent-delete)$/,
    ))
  )
    return {
      action:
        {
          identity: "evaluation.triage",
          archive: "retention.archive",
          delete: "retention.delete",
          "permanent-delete": "retention.purge",
        }[m[2]] || "retention.restore",
      startupId: m[1],
    };
  if (
    (m = path.match(/^\/api\/(disec\/)?analyses\/([a-f0-9-]{36})(?:\/(.*))?$/))
  )
    return {
      action:
        method === "GET"
          ? "evaluation.read"
          : m[1]
            ? "evaluation.disec.edit"
            : {
                "triage-refresh": "evaluation.triage",
                "triage-save": "evaluation.triage",
                "triage-evidence": "evaluation.triage",
                scores: "evaluation.edit",
                flags: "evaluation.flag",
                comments: "evaluation.comment",
                transition:
                  body.state === "EM_REVISAO"
                    ? "evaluation.submit_review"
                    : body.state === "CONCLUIDA"
                      ? "evaluation.review"
                      : "evaluation.triage",
              }[m[3]?.split("/")[0]] || "evaluation.flag",
      analysisId: m[2],
    };
  if ((m = path.match(/^\/api\/disec\/evaluations\/([a-f0-9-]{36})\/approve$/)))
    return { action: "evaluation.approve", evaluationId: m[1] };
  if (
    (m = path.match(
      /^\/api\/identity\/accounts\/([^/]+)\/(state|sessions|principal|access|audit)$/,
    ))
  )
    return {
      action:
        m[2] === "state" || m[2] === "access"
          ? "account.status"
          : m[2] === "audit"
            ? "audit.read"
          : m[2] === "principal"
            ? "principal.manage"
            : "account.sessions.revoke",
    };
  if (/^\/api\/identity\/grants\/[a-f0-9-]{36}\/revoke$/.test(path))
    return { action: "role.revoke", grantId: path.split("/")[4] };
  if (
    /^\/api\/workflow\/startups\/[a-f0-9-]{36}\/(plans|documents|revisions)$/.test(
      path,
    )
  )
    return {
      action: path.endsWith("plans")
        ? method === "GET"
          ? "workflow.read"
          : "workflow.manage"
        : path.endsWith("documents")
          ? method === "GET"
            ? "document.read"
            : "document.request"
          : method === "GET"
            ? "evaluation.read"
            : "evaluation.reopen",
      startupId: path.split("/")[4],
    };
  if (
    (m = path.match(
      /^\/api\/captacao\/submissions\/([a-f0-9-]{36})\/(save|submit|triage|link|convert)$/,
    ))
  )
    return {
      action: ["triage", "link", "convert"].includes(m[2])
        ? "captacao.triage"
        : "enterprise.submission.write",
      submissionId: m[1],
    };
  if (
    (m = path.match(
      /^\/api\/workflow\/plans\/([a-f0-9-]{36})\/(tasks|interactions)$/,
    ))
  )
    return { action: "workflow.manage", planId: m[1] };
  return null;
}
export async function authorizeRoute(c, route, body = {}, cached) {
  const contract = routeContract(route, body);
  insist(
    contract,
    409,
    "REPLAY_REVALIDATION_REQUIRED",
    "Operação sem contrato de autorização.",
  );
  if (contract.self) return;
  if(contract.childConversion){for(const action of ["captacao.read","captacao.assign","captacao.decide"]) await c.query("SELECT identity.require_permission($1)",[action]);}
  if(contract.global){await c.query("SELECT identity.require_permission($1)",[contract.action]);return;}
  if(contract.any){await c.query("SELECT identity.require_any_permission($1)",[contract.action]);return;}
  if(contract.granular){
    await c.query("SELECT workflow.require_field_context($1)",[contract.startupId]);
    const keys=Object.keys(body.patch||{});
    insist(keys.length>0,422,"INVALID_FIELDS","Informe os campos a atualizar.");
    for(const field of keys) insist((await c.query("SELECT identity.field_allowed($1,$2,$3,$4,'write') AND identity.field_allowed($1,$2,$3,$4,'read') allowed",[contract.startupId,contract.resourceType,contract.resourceId,field])).rows[0].allowed,403,"FORBIDDEN","Campo não autorizado.");
    return;
  }
  if(contract.delegationId){await c.query("SELECT identity.check_field_revocation($1)",[contract.delegationId]);return;}

  if (contract.supplementId) {
    const supplement = (
      await c.query(
        "SELECT submission_id FROM captacao.supplement WHERE id=$1 AND created_by=$2",
        [
          contract.supplementId,
          (await c.query("SELECT identity.actor() id")).rows[0].id,
        ],
      )
    ).rows[0];
    insist(supplement, 404, "NOT_FOUND", "Complementação não encontrada.");
    await c.query("SELECT captacao.prospect_status($1)", [
      supplement.submission_id,
    ]);
    return;
  }
  const accountPath = route.match(
    /^(?:POST|GET) \/api\/identity\/accounts\/([^/]+)\/(state|sessions|edit|principal|access|audit)$/,
  );
  if (accountPath)
    insist(
      (
        await c.query("SELECT identity.manages_account($1) allowed", [
          decodeURIComponent(accountPath[1]),
        ])
      ).rows[0].allowed,
      403,
      "FORBIDDEN",
      "Conta fora da sua autoridade.",
    );
  if (contract.prospectId) {
    await c.query("SELECT captacao.prospect_status($1)", [contract.prospectId]);
    return;
  }
  if (contract.processId || contract.interviewId) {
    const sid =
      contract.processId ||
      (
        await c.query(
          "SELECT submission_id FROM captacao.interview WHERE id=$1",
          [contract.interviewId],
        )
      ).rows[0]?.submission_id;
    insist(
      sid &&
        (
          await c.query("SELECT captacao.can_process($1,$2) allowed", [
            sid,
            contract.action,
          ])
        ).rows[0].allowed,
      403,
      "FORBIDDEN",
      "Sem acesso a esta inscrição.",
    );
    return;
  }
  if (contract.taskId) {
    insist(
      (
        await c.query("SELECT workflow.can_task($1,true) allowed", [
          contract.taskId,
        ])
      ).rows[0].allowed,
      403,
      "FORBIDDEN",
      "Sem acesso à tarefa.",
    );
    return;
  }
  if (contract.any) {
    await c.query("SELECT identity.require_any_permission($1)", [
      contract.action,
    ]);
    return;
  }
  if (route === "POST /api/registry/cnpj" && !body.analysisId)
    await c.query("SELECT identity.require_permission('startup.create')");
  if(route === "POST /api/files" && body.submissionId){await c.query("SELECT captacao.upload_question($1,$2)",[body.submissionId,body.questionId]);if(cached)insist((await c.query("SELECT captacao.can_attachment($1) allowed",[cached.id])).rows[0].allowed,403,"FORBIDDEN","Arquivo não autorizado.");return;}
  let {
    action,
    startupId = null,
    analysisId,
    evaluationId,
    grantId,
    submissionId,
    planId,
  } = contract;
  if (contract.documentId || contract.resource) {
    const resource = contract.resource || {
      kind: "documents",
      id: contract.documentId,
    };
    const table = {
      documents: "workflow.document_request",
      revisions: "workflow.evaluation_revision",
      plans: "workflow.plan",
    }[resource.kind];
    const sql = ["tasks", "goals", "meetings"].includes(resource.kind)
      ? `SELECT p.startup_id FROM workflow.${{ tasks: "task", goals: "goal", meetings: "meeting" }[resource.kind]} t JOIN workflow.plan p ON p.id=t.plan_id WHERE t.id=$1`
      : `SELECT startup_id FROM ${table} WHERE id=$1`;
    const found = (await c.query(sql, [resource.id])).rows[0];
    insist(found, 404, "NOT_FOUND", "Registro não encontrado.");
    startupId = found.startup_id;
  }
  if (analysisId) {
    const a = (
      await c.query("SELECT startup_id FROM adtis.analysis WHERE id=$1", [
        analysisId,
      ])
    ).rows[0];
    insist(a, 403, "FORBIDDEN", "Sem acesso à avaliação.");
    startupId = a.startup_id;
  }
  if (evaluationId) {
    const e = (
      await c.query(
        "SELECT startup_id FROM adtis.disec_evaluation WHERE id=$1",
        [evaluationId],
      )
    ).rows[0];
    insist(e, 403, "FORBIDDEN", "Sem acesso à avaliação.");
    startupId = e.startup_id;
  }
  if (submissionId) {
    const s = (
      await c.query("SELECT startup_id FROM captacao.submission WHERE id=$1", [
        submissionId,
      ])
    ).rows[0];
    insist(s, 404, "NOT_FOUND", "Submissão não encontrada.");
    startupId = s.startup_id;
  }
  if (planId) {
    const p = (
      await c.query("SELECT startup_id FROM workflow.plan WHERE id=$1", [
        planId,
      ])
    ).rows[0];
    insist(p, 404, "NOT_FOUND", "Plano não encontrado.");
    startupId = p.startup_id;
  }
  if (grantId) {
    const snapshot = (await c.query("SELECT identity.snapshot() s")).rows[0].s;
    insist(
      snapshot.capabilities.some(
        (x) => x.action === action && x.scope.type === "GLOBAL",
      ),
      403,
      "FORBIDDEN",
      "Sem acesso à concessão.",
    );
  }
  if (contract.alternatives?.length) {
    for (const candidate of [action, ...contract.alternatives]) {
      if (
        (
          await c.query("SELECT identity.can($1,$2) allowed", [
            candidate,
            startupId,
          ])
        ).rows[0].allowed
      ) {
        action = candidate;
        break;
      }
    }
  }
  if (action.startsWith("enterprise.") && startupId) {
    const s = (await c.query("SELECT identity.snapshot() s")).rows[0].s;
    insist(
      s.activeContext.type === "ENTERPRISE" &&
        s.activeContext.startupId === startupId &&
        s.membershipActive !== false,
      404,
      "NOT_FOUND",
      "Empresa não encontrada.",
    );
  }
  if (
    route.startsWith("GET ") &&
    !startupId &&
    !analysisId &&
    !evaluationId &&
    !planId &&
    !submissionId
  )
    await c.query("SELECT identity.require_any_permission($1)", [action]);
  else
    await c.query("SELECT identity.require_permission($1,$2)", [
      action,
      startupId,
    ]);
  if (action === "startup.analysis.create") {
    const r = await c.query("SELECT identity.integrated_create() allowed");
    insist(
      r.rows[0].allowed,
      403,
      "FORBIDDEN",
      "O cadastro integrado exige permissão para todos os efeitos.",
    );
  }
  if (cached) {
    if (route === "POST /api/startups" && cached.id && cached.analysisId) {
      await c.query(
        "SELECT identity.require_permission('startup.read',$1),identity.require_permission('evaluation.read',$1)",
        [cached.id],
      );
      insist(
        (
          await c.query(
            "SELECT id FROM adtis.analysis WHERE id=$1 AND startup_id=$2",
            [cached.analysisId, cached.id],
          )
        ).rowCount,
        404,
        "NOT_FOUND",
        "Registro indisponível.",
      );
    } else if (action === "enterprise.evaluation.request") {
      await c.query(
        "SELECT identity.require_permission('enterprise.results.read',$1)",
        [startupId],
      );
    } else if (action.startsWith("questionnaire.")) {
      await c.query("SELECT identity.require_permission('questionnaire.read')");
    } else if (submissionId) {
      await c.query("SELECT identity.require_permission($1,$2)", [
        action.startsWith("enterprise.")
          ? "enterprise.submission.read"
          : "captacao.read",
        startupId,
      ]);
    } else if (planId) {
      await c.query("SELECT identity.require_permission($1,$2)", [
        action.startsWith("enterprise.")
          ? "enterprise.workflow.read"
          : "workflow.read",
        startupId,
      ]);
    } else if (action === "enterprise.submission.write") {
      await c.query(
        "SELECT identity.require_permission('enterprise.submission.read',$1)",
        [startupId],
      );
    } else if (
      action === "enterprise.profile.write" ||
      action === "enterprise.document.write"
    ) {
      await c.query("SELECT identity.require_permission($1,$2)", [
        action.replace(".write", ".read"),
        startupId,
      ]);
    } else if (action === "enterprise.collaborator.manage") {
      await c.query("SELECT identity.require_permission($1,$2)", [
        action,
        startupId,
      ]);
    } else if (action === "enterprise.workflow.write") {
      await c.query("SELECT identity.require_permission('enterprise.workflow.read',$1)", [startupId]);
    } else if (
      action.startsWith("workflow.") ||
      action.startsWith("document.") ||
      action.startsWith("retention.")
    ) {
      const readAction = action.split(".")[0] + ".read";
      await c.query("SELECT identity.require_permission($1,$2)", [
        readAction,
        startupId,
      ]);
    } else if (analysisId || evaluationId || startupId) {
      await c.query(
        "SELECT identity.require_permission('evaluation.read',$1)",
        [startupId],
      );
    } else if (
      route.startsWith("POST /api/disec/methods") ||
      route === "POST /api/criteria"
    )
      await c.query("SELECT identity.require_permission($1)", [
        route.includes("disec") ? "methodology.read" : "criteria.read",
      ]);
  }
}
