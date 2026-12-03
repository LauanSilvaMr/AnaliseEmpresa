import { transaction, mutation, shape, text, event } from "./repository.mjs";
import { insist } from "./domain.mjs";
import { internalRanking } from "../shared/ranking.mjs";

export async function handleJourney({
  path,
  req,
  res,
  actor,
  reply,
  bodyOf,
  requestId,
}) {
  if (!actor.v2) return false;
  const read = async (fn) => reply(res, 200, await transaction(actor, fn));
  const write = async (fn) => {
    const body = await bodyOf(req);
    const result = await mutation(
      actor,
      `${req.method} ${path}`,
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
  if((m=path.match(/^\/api\/development\/mentors\/([a-f0-9-]{36})\/availability$/))&&req.method==="POST"){
    await write(async(c,b)=>{shape(b,["timezone","slots","revision"]);await c.query("SELECT workflow.set_mentor_availability($1,$2,$3,$4,$5)",[m[1],b.timezone,JSON.stringify(b.slots),b.revision,requestId]);return {status:200,data:{id:m[1]}};});return true;
  }

  if (
    (m = path.match(
      /^\/api\/identity\/startups\/([a-f0-9-]{36})\/portfolio$/,
    )) &&
    req.method === "POST"
  ) {
    await write(async (c, b) => {
      shape(b, ["userId", "reason"]);
      await c.query("SELECT identity.transfer_portfolio($1,$2,$3,$4)", [
        m[1],
        b.userId,
        b.reason,
        requestId,
      ]);
      return { status: 200, data: { id: m[1] } };
    });
    return true;
  }
  if (
    (m = path.match(/^\/api\/workflow\/startups\/([a-f0-9-]{36})\/people$/)) &&
    req.method === "GET"
  ) {
    await read(async (c) => ({
      items: (await c.query("SELECT identity.company_people($1) data", [m[1]]))
        .rows[0].data,
    }));
    return true;
  }
  if (
    (m = path.match(
      /^\/api\/portal\/startups\/([a-f0-9-]{36})\/reevaluation$/,
    )) &&
    req.method === "POST"
  ) {
    await write(async (c, b) => {
      shape(b, ["reason"]);
      return {
        status: 201,
        data: (
          await c.query("SELECT workflow.request_reevaluation($1,$2,$3) id", [
            m[1],
            b.reason,
            requestId,
          ])
        ).rows[0],
      };
    });
    return true;
  }
  if (path === "/api/identity/permission-groups" && req.method === "GET") {
    await read(async (c) => ({
      items: (await c.query("SELECT identity.permission_groups() data")).rows[0]
        .data,
    }));
    return true;
  }
  if (path === "/api/identity/permission-groups" && req.method === "POST") {
    await write(async (c, b) => {
      shape(b, ["name", "context", "actions"]);
      return {
        status: 201,
        data: (
          await c.query(
            "SELECT identity.save_permission_group($1,$2,$3,$4) id",
            [b.name, b.context, b.actions, requestId],
          )
        ).rows[0],
      };
    });
    return true;
  }
  if (
    (m = path.match(
      /^\/api\/journey\/submissions\/([a-f0-9-]{36})\/status$/,
    )) &&
    req.method === "GET"
  ) {
    await read(
      async (c) =>
        (await c.query("SELECT captacao.prospect_status($1) data", [m[1]]))
          .rows[0].data,
    );
    return true;
  }
  if (
    (m = path.match(/^\/api\/journey\/submissions\/([a-f0-9-]{36})$/)) &&
    req.method === "GET"
  ) {
    await read(async (c) => {
      insist(
        (await c.query("SELECT captacao.can_process($1) allowed", [m[1]]))
          .rows[0].allowed,
        404,
        "NOT_FOUND",
        "Inscrição não encontrada.",
      );
      const query = async (table) =>
        (
          await c.query(
            `SELECT * FROM captacao.${table} WHERE ${table === "process" ? "submission_id" : "submission_id"}=$1 ORDER BY ${table === "process" ? "submission_id" : "created_at"}`,
            [m[1]],
          )
        ).rows;
      const supplements = await query("supplement");
      for (const s of supplements)
        s.evidence = (
          await c.query(
            "SELECT id,name FROM captacao.attachment WHERE supplement_id=$1 AND state='CLEAN'",
            [s.id],
          )
        ).rows;
      return {
        process: (await query("process"))[0],
        interviews: await query("interview"),
        events: await query("process_event"),
        supplements,
      };
    });
    return true;
  }
  if (
    (m = path.match(
      /^\/api\/journey\/submissions\/([a-f0-9-]{36})\/(assign|advance|interviews|decision|supplements)$/,
    )) &&
    req.method === "POST"
  ) {
    await write(async (c, b) => {
      const id = m[1];
      let result = { id };
      if (m[2] === "assign") {
        shape(b, ["userId", "revision", "reason"]);
        await c.query("SELECT captacao.assign_process($1,$2,$3,$4,$5)", [
          id,
          b.userId,
          b.revision,
          b.reason,
          requestId,
        ]);
      }
      if (m[2] === "advance") {
        shape(b, ["stage", "revision", "reason"]);
        await c.query("SELECT captacao.advance_process($1,$2,$3,$4,$5)", [
          id,
          b.stage,
          b.revision,
          b.reason,
          requestId,
        ]);
      }
      if (m[2] === "interviews") {
        if (b.action === undefined) {
          shape(b, ["startsAt", "participants", "agenda", "revision"]);
          result = (await c.query(
            "SELECT captacao.schedule_interview($1,$2,$3,$4,$5,$6) id",
            [id, b.startsAt, b.participants, b.agenda, b.revision, requestId],
          )).rows[0];
        } else {
          shape(b, ["action", "interviewId", "startsAt", "reason", "revision"]);
          insist(["confirm", "reschedule", "cancel", "noShow"].includes(b.action),
            422, "INVALID_INTERVIEW_CHANGE", "Selecione uma alteração de agendamento válida.");
          insist(typeof b.interviewId === "string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(b.interviewId),
            422, "INVALID_INTERVIEW_ID", "Selecione a entrevista.");
          insist(Number.isInteger(b.revision) && b.revision > 0,
            422, "INVALID_REVISION", "Informe a revisão atual da jornada.");
          if (b.action === "reschedule") {
            insist(typeof b.startsAt === "string" && /T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(b.startsAt) &&
              Number.isFinite(Date.parse(b.startsAt)),
            422, "INVALID_INTERVIEW_TIME", "Informe a nova data e hora com fuso horário.");
          } else {
            insist(b.startsAt === undefined, 422, "INVALID_INTERVIEW_TIME", "Informe uma nova data apenas ao reagendar.");
          }
          result = (await c.query(
            "SELECT captacao.change_interview_booking($1,$2,$3,$4,$5,$6,$7) id",
            [id, b.interviewId, b.action, b.startsAt ?? null, text(b.reason, "Justificativa", 2000, 8), b.revision, requestId],
          )).rows[0];
        }
      }
      if (m[2] === "decision") {
        shape(b, ["outcome", "reason", "revision"]);
        await c.query("SELECT captacao.decide($1,$2,$3,$4,$5)", [
          id,
          b.outcome,
          b.reason,
          b.revision,
          requestId,
        ]);
      }
      if (m[2] === "supplements") {
        shape(b, ["body"]);
        result = (
          await c.query("SELECT captacao.add_supplement($1,$2,$3) id", [
            id,
            b.body,
            requestId,
          ])
        ).rows[0];
      }
      return { status: 200, data: result };
    });
    return true;
  }
  if (
    (m = path.match(
      /^\/api\/journey\/interviews\/([a-f0-9-]{36})\/complete$/,
    )) &&
    req.method === "POST"
  ) {
    await write(async (c, b) => {
      shape(b, ["minutes", "survey", "opinion", "evidence", "revision"]);
      await c.query(
        "SELECT captacao.complete_interview($1,$2,$3,$4,$5,$6,$7)",
        [
          m[1],
          b.minutes,
          b.survey,
          b.opinion,
          b.evidence || "",
          b.revision,
          requestId,
        ],
      );
      return { status: 200, data: { id: m[1] } };
    });
    return true;
  }
  if (path === "/api/v2/campaigns" && req.method === "GET") {
    await read(async (c) => {
      await c.query("SELECT identity.require_permission('questionnaire.read')");
      return {
        items: (
          await c.query(`SELECT p.*,c.name,c.objective,c.description,c.criteria,c.responsible_id,v.definition->>'title' title,
        (SELECT count(*)::int FROM captacao.submission s WHERE s.publication_id=p.id) started,
        (SELECT count(*)::int FROM captacao.submission s WHERE s.publication_id=p.id AND s.state='SUBMITTED') submitted
        FROM captacao.publication p JOIN captacao.version v ON v.id=p.version_id LEFT JOIN captacao.campaign c ON c.publication_id=p.id ORDER BY p.created_at DESC LIMIT 100`)
        ).rows,
      };
    });
    return true;
  }
  if (path === "/api/v2/campaigns" && req.method === "POST") {
    await write(async (c, b) => {
      shape(b, [
        "versionId",
        "name",
        "objective",
        "description",
        "audience",
        "criteria",
        "responsibleId",
        "startsAt",
        "endsAt",
        "access",
      ]);
      const data = (
        await c.query("SELECT captacao.create_campaign($1,$2) data", [
          b,
          requestId,
        ])
      ).rows[0].data;
      return { status: 201, data };
    });
    return true;
  }
  if (path === "/api/development/mentors" && req.method === "GET") {
    await read(async (c) => {
      await c.query(
        "SELECT identity.require_any_permission('workflow.manage')",
      );
      return {
        items: (
          await c.query(
            "SELECT m.id,m.name,m.specialties,m.availability,m.active,m.timezone,m.revision,coalesce((SELECT jsonb_agg(jsonb_build_object('weekday',w.weekday,'start',w.starts_at,'end',w.ends_at)) FROM workflow.mentor_window w WHERE w.mentor_id=m.id),'[]'::jsonb) slots FROM workflow.mentor m ORDER BY name LIMIT 100",
          )
        ).rows,
      };
    });
    return true;
  }
  if (path === "/api/development/mentors" && req.method === "POST") {
    await write(async (c, b) => {
      shape(b, ["name", "specialties", "availability"]);
      return {
        status: 201,
        data: (
          await c.query("SELECT workflow.record_mentor($1,$2) id", [
            b,
            requestId,
          ])
        ).rows[0],
      };
    });
    return true;
  }
  if (
    (m = path.match(
      /^\/api\/development\/plans\/([a-f0-9-]{36})\/(goals|meetings|details)$/,
    )) &&
    req.method === "POST"
  ) {
    await write(async (c, b) => {
      if (m[2] === "details") {
        shape(b, ["objectives", "risks", "nextEvaluationAt", "revision"]);
        await c.query("SELECT workflow.update_plan_details($1,$2,$3)", [
          m[1],
          b,
          requestId,
        ]);
        return { status: 200, data: { id: m[1] } };
      }
      shape(
        b,
        m[2] === "goals"
          ? ["title", "indicator", "unit", "baseline", "target", "dueAt"]
          : [
              "mentorId",
              "title",
              "startsAt",
              "endsAt",
              "objectives",
              "participants",
            ],
      );
      const fn = m[2] === "goals" ? "record_goal" : "schedule_meeting";
      return {
        status: 201,
        data: (
          await c.query(`SELECT workflow.${fn}($1,$2,$3) id`, [
            m[1],
            b,
            requestId,
          ])
        ).rows[0],
      };
    });
    return true;
  }
  if (
    (m = path.match(
      /^\/api\/development\/(goals|meetings)\/([a-f0-9-]{36})\/update$/,
    )) &&
    req.method === "POST"
  ) {
    await write(async (c, b) => {
      if (m[1] === "goals") {
        shape(b, ["value", "state", "revision", "reason"]);
        insist(
          typeof b.value === "number" && Number.isFinite(b.value),
          422,
          "INVALID_VALUE",
          "Informe um valor numérico.",
        );
        await c.query("SELECT workflow.update_goal($1,$2,$3,$4,$5,$6)", [
          m[2],
          b.value,
          b.state,
          b.revision,
          b.reason,
          requestId,
        ]);
      } else {
        shape(b, [
          "state",
          "revision",
          "minutes",
          "recommendations",
          "deliverables",
        ]);
        await c.query("SELECT workflow.complete_meeting($1,$2,$3)", [
          m[2],
          b,
          requestId,
        ]);
      }
      return { status: 200, data: { id: m[2] } };
    });
    return true;
  }
  if (
    (m = path.match(/^\/api\/identity\/accounts\/([^/]+)\/edit$/)) &&
    req.method === "POST"
  ) {
    await write(async (c, b) => {
      shape(b, ["name"]);
      await c.query("SELECT identity.edit_account($1,$2,$3)", [
        decodeURIComponent(m[1]),
        text(b.name, "Nome", 100),
        requestId,
      ]);
      return { status: 200, data: { ok: true } };
    });
    return true;
  }
  if (
    (m = path.match(/^\/api\/identity\/accounts\/([^/]+)\/access$/)) &&
    req.method === "POST"
  ) {
    await write(async (c, b) => {
      shape(b, [
        "name",
        "teamId",
        "startsAt",
        "expiresAt",
        "activationPolicy",
        "additionalVerification",
        "administrativeNotes",
        "reason",
        "endNow",
      ]);
      await c.query("SELECT identity.manage_account_access($1,$2,$3)", [
        decodeURIComponent(m[1]),
        b,
        requestId,
      ]);
      return { status: 200, data: { ok: true } };
    });
    return true;
  }
  if (
    (m = path.match(/^\/api\/identity\/accounts\/([^/]+)\/audit$/)) &&
    req.method === "GET"
  ) {
    await read(async (c) => ({
      items: (
        await c.query("SELECT identity.account_audit($1) data", [
          decodeURIComponent(m[1]),
        ])
      ).rows[0].data,
    }));
    return true;
  }
  if (path === "/api/v2/dashboard" && req.method === "GET") {
    const url = new URL(req.url, "http://localhost");
    const since = url.searchParams.get("since") || null,
      until = url.searchParams.get("until") || null;
    await read(async (c) => {
      await c.query("SELECT identity.require_any_permission('reports.read')");
      const r = (
        await c.query(
          `SELECT
        (SELECT count(*)::int FROM adtis.startup WHERE archived_at IS NULL) companies,
        (SELECT count(*)::int FROM captacao.submission WHERE state='SUBMITTED' AND ($1::timestamptz IS NULL OR submitted_at>=$1) AND ($2::timestamptz IS NULL OR submitted_at<$2)) submissions,
        (SELECT count(*)::int FROM captacao.process p JOIN captacao.submission s ON s.id=p.submission_id WHERE p.stage='ADMITTED' AND ($1::timestamptz IS NULL OR s.submitted_at>=$1) AND ($2::timestamptz IS NULL OR s.submitted_at<$2)) admitted,
        (SELECT count(*)::int FROM captacao.process p JOIN captacao.submission s ON s.id=p.submission_id WHERE p.stage='NOT_ADMITTED' AND ($1::timestamptz IS NULL OR s.submitted_at>=$1) AND ($2::timestamptz IS NULL OR s.submitted_at<$2)) rejected,
        (SELECT count(*)::int FROM captacao.process WHERE stage NOT IN ('ADMITTED','NOT_ADMITTED','CLOSED')) pending,
        (SELECT count(*)::int FROM adtis.disec_evaluation) evaluations,
        (SELECT count(*)::int FROM workflow.result_release) published,
        (SELECT count(*)::int FROM workflow.task WHERE state NOT IN ('DONE','CANCELLED') AND due_at<now()) overdue,
        (SELECT count(*)::int FROM workflow.meeting WHERE kind='MENTORING' AND state='COMPLETED') mentorships`,
          [since, until],
        )
      ).rows[0];
      const source = (
        await c.query("SELECT identity.ranking_source('reports.read') items")
      ).rows[0].items;
      const ranking = internalRanking(source);
      const methodMetrics = [
        ...new Set(ranking.map((r) => r.methodVersion)),
      ].map((methodVersion) => {
        const group = ranking.filter(
          (r) => r.methodVersion === methodVersion && r.score !== null,
        );
        const average = (key) => {
          const values = group
            .map((r) => r.pillars?.[key])
            .filter(Number.isFinite);
          return values.length
            ? values.reduce((a, b) => a + b, 0) / values.length
            : null;
        };
        return {
          methodVersion,
          total: group.length,
          maturity: average("maturity"),
          alignment: average("alignment"),
          readiness: average("readiness"),
        };
      });
      const group = async (sql) => (await c.query(sql)).rows;
      return {
        ...r,
        conversionRate: r.submissions
          ? (100 * r.admitted) / r.submissions
          : null,
        sectors: await group(
          "SELECT sector name,count(*)::int total FROM adtis.startup WHERE archived_at IS NULL GROUP BY sector ORDER BY total DESC",
        ),
        routes: await group(
          "SELECT route name,count(*)::int total FROM workflow.plan WHERE state='ACTIVE' GROUP BY route",
        ),
        analysts: await group(
          "SELECT assigned_to name,count(*)::int total FROM adtis.analysis GROUP BY assigned_to",
        ),
        stages: await group(
          "SELECT stage name,count(*)::int total FROM captacao.process GROUP BY stage",
        ),
        administrators: await group(
          "SELECT decided_by name,count(*)::int total FROM captacao.process WHERE decided_by IS NOT NULL GROUP BY decided_by",
        ),
        methodMetrics,
        evolution: source
          .filter((e) => e.approved_at)
          .map((e) => ({
            startupId: e.startup_id,
            name: e.name,
            methodVersion: e.method_version,
            completedAt: e.completed_at,
            score: e.result.final,
            pillars: e.result.notes,
          })),
        generatedAt: new Date().toISOString(),
        since,
        until,
      };
    });
    return true;
  }
  return false;
}
