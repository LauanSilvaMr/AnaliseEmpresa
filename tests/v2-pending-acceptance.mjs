import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
import {
  mkdir,
  mkdtemp,
  readFile,
  writeFile,
  rm,
  readdir,
} from "node:fs/promises";
import { resolve } from "node:path";
import net from "node:net";
import tls from "node:tls";
import { execFileSync } from "node:child_process";
import { testRuntime } from "./v2-test-runtime.mjs";
import { artifactPath } from "./artifacts.mjs";
import { roleActions, permissions } from "../shared/permissions.mjs";
import { profileFields } from "../shared/enterprise-profile.mjs";
import { createPrivateStorage } from "../server/private-storage.mjs";
import { createClamScanner } from "../server/clamav.mjs";
import { startDeadlineWorker } from "../server/deadline-worker.mjs";
import { hashPassword } from "../server/password.mjs";
import { defaultMethod } from "../shared/disec-method.mjs";
import { accessSecret, revealSecret } from "../server/delivery-secrets.mjs";
import { persistentDeliveryWorker } from "../server/delivery-worker.mjs";
import { createSmtpTransport } from "../server/smtp.mjs";
import { chromium } from "playwright";
await mkdir(".local", { recursive: true });
const temp = await mkdtemp(resolve(".local/pending-acceptance-"));
const engine = resolve(".local/clamav-engine/root");
const signatures = resolve(temp, "test.ndb");
const marker = "ADTIS_SYNTHETIC_INFECTED_CONTENT_2026";
await writeFile(
  signatures,
  "ADTIS.Synthetic.Test:0:*:" + Buffer.from(marker).toString("hex") + "\n",
);
const scan = createClamScanner({
  binary: resolve(engine, "usr/bin/clamscan"),
  database: signatures,
  env: {
    ...process.env,
    LD_LIBRARY_PATH: resolve(engine, "usr/lib/x86_64-linux-gnu"),
  },
});
const storage = createPrivateStorage({ root: resolve(temp, "private"), scan });
const ctx = await testRuntime(process.argv[2], { storage });
const { root } = ctx,
  results = [];
let worker, pool, browser, mailServer;
const request = (path, opts = {}) => {
  ctx.tick();
  return ctx.request(path, opts);
};
const check = async (id, fn) => {
  if (
    process.argv.includes("--browser-only") &&
    ![
      "COMPANY_COMPLETE_PROFILE_VALIDATION_HISTORY_SCOPES_AND_ANALYST_EVENT",
      "FIELD_DELEGATION_PROFILE_READ_WRITE_REVOCATION_REPLAY_AND_SQL",
      "QUESTIONNAIRE_DELEGATED_FIELDS_PRIVATE_FILES_AND_FROZEN_ORIGINAL",
      "BROWSER_FULL_PROFILE_AND_GRANULAR_FIELD_WRITES_PERSIST",
    ].includes(id)
  )
    return;
  await fn();
  results.push({ id, result: "PASS" });
  console.log("PASS", id);
};
const sa = await ctx.session("lsnADMIN");
const parent = (
  await root.query(
    "SELECT id FROM identity.assignment WHERE user_id='lsnADMIN' AND parent_id IS NULL",
  )
).rows[0].id;
const A = randomUUID(),
  B = randomUUID(),
  aid = randomUUID(),
  bid = randomUUID();
const password = "Synthetic-pending-only-password-12345";
const hash = await hashPassword(password);
async function user(
  role,
  actions,
  sid = null,
  source = parent,
  issuer = "lsnADMIN",
) {
  const uid = "u_" + randomUUID(),
    login = "pending." + randomUUID().replaceAll("-", "") + "@adtis.org.br",
    enterprise = ["GESTOR_STARTUP", "COLABORADOR"].includes(role);
  await root.query(
    "INSERT INTO adtis.app_user(id,name,role,active) VALUES($1,$2,'USUARIO',true)",
    [uid, "Synthetic " + role],
  );
  await root.query(
    "INSERT INTO identity.principal(user_id,login) VALUES($1,$2)",
    [uid, login],
  );
  await root.query(
    "INSERT INTO adtis.admin_credential(user_id,password_hash) VALUES($1,$2)",
    [uid, hash],
  );
  if (enterprise)
    await root.query(
      "INSERT INTO identity.membership(user_id,startup_id,reference) VALUES($1,$2,$2)",
      [uid, sid],
    );
  const grant = (
    await root.query(
      "INSERT INTO identity.assignment(user_id,role,actions,context,scope_type,startup_id,scope_reference,parent_id,issued_by) VALUES($1,$2,$3,$4,$5,$6,$6,$7,$8) RETURNING id",
      [
        uid,
        role,
        actions,
        enterprise ? "ENTERPRISE" : "INTERNAL",
        sid ? "STARTUP" : "GLOBAL",
        sid,
        source,
        issuer,
      ],
    )
  ).rows[0].id;
  return {
    id: uid,
    login,
    grant,
    role,
    ...(await ctx.session(
      uid,
      enterprise ? "ENTERPRISE" : "INTERNAL",
      enterprise ? sid : null,
    )),
  };
}
let admin,
  analyst,
  manager,
  collab,
  foreign,
  otherAnalyst,
  form,
  sub,
  plan,
  task;
try {
  const criteria = (
    await root.query(
      "SELECT version FROM adtis.criteria_catalog ORDER BY revision DESC LIMIT 1",
    )
  ).rows[0].version;
  for (const [id, name] of [
    [A, "Synthetic A"],
    [B, "Synthetic B"],
  ])
    await root.query(
      "INSERT INTO adtis.startup(id,name,city,sector,payload) VALUES($1,$2,'Cidade de teste','Saúde digital','{}')",
      [id, name],
    );
  admin = await user(
    "ADMIN_DELEGADO",
    [
      "startup.read",
      "startup.profile.write",
      "evaluation.read",
      "workflow.read",
      "workflow.manage",
      "account.read",
      "account.status",
      "role.grant",
      "role.revoke",
    ],
    A,
  );
  analyst = await user("ANALISTA", roleActions.ANALISTA, A);
  otherAnalyst = await user("ANALISTA", roleActions.ANALISTA, A);
  manager = await user("GESTOR_STARTUP", roleActions.GESTOR_STARTUP, A);
  collab = await user(
    "COLABORADOR",
    roleActions.COLABORADOR,
    A,
    manager.grant,
    manager.id,
  );
  foreign = await user("GESTOR_STARTUP", roleActions.GESTOR_STARTUP, B);
  for (const [id, sid, uid] of [
    [aid, A, analyst.id],
    [bid, B, "lsnADMIN"],
  ])
    await root.query(
      "INSERT INTO adtis.analysis(id,startup_id,assigned_to,criteria_version) VALUES($1,$2,$3,$4)",
      [id, sid, uid, criteria],
    );
  const base = "/enterprise/startups/" + A;
  await check(
    "COMPANY_COMPLETE_PROFILE_VALIDATION_HISTORY_SCOPES_AND_ANALYST_EVENT",
    async () => {
      let d = (
        await request(base + "/profile", {
          cookie: manager.cookie,
          expected: 200,
        })
      ).json;
      assert.deepEqual(
        new Set(Object.keys(d.fields)),
        new Set(Object.keys(profileFields)),
      );
      const patch = {
        summaryMode: "DESCRIBED",
        name: "Synthetic A Updated",
        city: "Fortaleza",
        sector: "Saúde digital",
        legalName: "Synthetic A Ltda",
        contactName: "Responsável sintético",
        contactRole: "Gestor",
        email: "synthetic@example.invalid",
        phone: "85999990000",
        website: "https://example.invalid",
        address: "Rua fictícia, 1",
        postalCode: "60000-000",
        state: "CE",
        foundationDate: "2020-01-01",
        stage: "Validação",
        summary:
          "Solução sintética de saúde com informações detalhadas para validação.",
        technology: "Tecnologia sintética",
        traction: "Clientes sintéticos",
        team: "Equipe sintética",
        regulatory: "Verificação manual pendente",
        capital: "Capital sintético",
        businessModel: "Serviço",
        market: "Saúde",
        verticals: "Digital",
        anchorSynergy: "Integração",
        susImpact: "Hipótese",
        persona: "Clínica",
        territory: "CE",
        intention: "Validar",
        agenda: "Semanal",
        decisionMaker: "Pessoa sintética",
        secondaryContact: "Outro contato sintético",
      };
      const saved = await request(base + "/profile", {
        cookie: manager.cookie,
        method: "POST",
        body: { patch, revision: d.revision },
        expected: 200,
      });
      d = (
        await request(base + "/profile", {
          cookie: manager.cookie,
          expected: 200,
        })
      ).json;
      assert.deepEqual(d.data, patch);
      assert.equal(d.history.length, 1);
      await request(base + "/profile", {
        cookie: manager.cookie,
        method: "POST",
        body: { patch: { email: "invalid" }, revision: d.revision },
        expected: 422,
      });
      await request(base + "/profile", {
        cookie: manager.cookie,
        method: "POST",
        body: { patch: { name: "stale" }, revision: 1 },
        expected: 409,
      });
      for (const actor of [foreign, collab])
        await request(base + "/profile", {
          cookie: actor.cookie,
          expected: actor === foreign ? 404 : 403,
        });
      for (const actor of [admin, analyst])
        await request("/enterprise/startups/" + B + "/profile", {
          cookie: actor.cookie,
          expected: 403,
        });
      await request(base + "/profile", {
        cookie: analyst.cookie,
        method: "POST",
        body: { patch: { capital: "unauthorized" }, revision: d.revision },
        expected: 403,
      });
      const notifications = (
        await request("/notifications", {
          cookie: analyst.cookie,
          expected: 200,
        })
      ).json.items;
      assert.ok(
        notifications.some((n) => n.kind === "profile" && n.target === A),
      );
      assert.equal(saved.json.revision, 2);
    },
  );
  await check("F06_04_HTTP_READ_ROUTE_CELLS_AND_ANALYSIS_SQL_TWO_COMPANIES", async () => {
    const actors = [["SUPERADMIN", { id: "lsnADMIN", ...sa }], ["ADMIN_DELEGADO", admin], ["ANALISTA", analyst], ["GESTOR_STARTUP", manager], ["COLABORADOR", collab]];
    const routes = [
      { path: sid => "/enterprise/startups/" + sid + "/profile", allowed: ["SUPERADMIN", "ADMIN_DELEGADO", "ANALISTA", "GESTOR_STARTUP"], enterpriseContext: true },
      { path: sid => "/workflow/startups/" + sid + "/plans", allowed: ["SUPERADMIN", "ADMIN_DELEGADO", "ANALISTA"] },
      { path: sid => "/workflow/startups/" + sid + "/documents", allowed: ["SUPERADMIN", "ANALISTA"] },
      { path: sid => "/workflow/startups/" + sid + "/revisions", allowed: ["SUPERADMIN", "ADMIN_DELEGADO", "ANALISTA"] },
      { path: sid => "/workflow/startups/" + sid + "/timeline", allowed: ["SUPERADMIN", "ADMIN_DELEGADO", "ANALISTA"] },
      { path: sid => "/analyses/" + (sid === A ? aid : bid), allowed: ["SUPERADMIN", "ADMIN_DELEGADO", "ANALISTA"] },
      { path: sid => "/enterprise/startups/" + sid + "/delegations", allowed: ["GESTOR_STARTUP"] },
    ];
    const cells = [];
    // The scoped administrator can use only criteria attached to visible analyses.
    const unrelated = "unrelated-" + randomUUID();
    await root.query("INSERT INTO adtis.criteria_catalog(version,revision,items,reason,created_by) SELECT $1,(SELECT max(revision)+1 FROM adtis.criteria_catalog),items,'Unrelated synthetic criteria version','lsnADMIN' FROM adtis.criteria_catalog WHERE version=$2", [unrelated, criteria]);
    assert.equal((await ctx.sql(admin.id, admin.digest, c => c.query("SELECT version FROM adtis.criteria_catalog WHERE version=$1", [criteria]))).rowCount, 1);
    assert.equal((await ctx.sql(admin.id, admin.digest, c => c.query("SELECT version FROM adtis.criteria_catalog WHERE version=$1", [unrelated]))).rowCount, 0);
    await request("/criteria", { cookie: admin.cookie, expected: 403 });
    for (const [role, actor] of actors) for (const sid of [A, B]) {
      for (const route of routes) {
        const inScope = role === "SUPERADMIN" || sid === A;
        const expected = inScope && route.allowed.includes(role) ? 200 : route.enterpriseContext && sid === B && ["GESTOR_STARTUP", "COLABORADOR"].includes(role) ? 404 : 403;
        const path = route.path(sid);
        const response = await request(path, { cookie: actor.cookie, expected });
        if (expected !== 200) assert.equal(JSON.stringify(response.json).includes("Synthetic A Updated"), false);
        cells.push({ role, company: sid === A ? "A" : "B", method: "GET", path, expected, actual: response.response.status });
      }
      const expectedRows = (role === "SUPERADMIN" || sid === A && ["ADMIN_DELEGADO", "ANALISTA"].includes(role)) ? 1 : 0;
      const rows = (await ctx.sql(actor.id, actor.digest, c => c.query("SELECT id,startup_id FROM adtis.analysis WHERE id=$1", [sid === A ? aid : bid]))).rows;
      assert.equal(rows.length, expectedRows);
      cells.push({ role, company: sid === A ? "A" : "B", operation: "SQL analysis SELECT", expectedRows, actualRows: rows.length });
    }
    await writeFile(artifactPath("F06-04-http-read-cells.json"), JSON.stringify({ coverage: "Seven concrete GET routes and direct analysis SELECT; not the exhaustive mutation/state matrix", cells }, null, 2));
  });
  await check(
    "FIELD_DELEGATION_PROFILE_READ_WRITE_REVOCATION_REPLAY_AND_SQL",
    async () => {
      await request(base + "/delegations", {
        cookie: manager.cookie,
        method: "POST",
        body: {
          userId: collab.id,
          resourceType: "PROFILE",
          resourceId: A,
          fields: ["technology", "traction"],
          operations: ["read", "write"],
          parentId: manager.grant,
          expiresAt: new Date(Date.now() + 3600000).toISOString(),
        },
        expected: 201,
      });
      const projected = (
        await request(base + "/profile", {
          cookie: collab.cookie,
          expected: 200,
        })
      ).json;
      assert.deepEqual(Object.keys(projected.data).sort(), [
        "technology",
        "traction",
      ]);
      assert.equal(projected.identity, null);
      const key = randomUUID(),
        body = {
          patch: { technology: "Tecnologia preenchida pelo colaborador" },
          revision: projected.revision,
        };
      await request(base + "/profile", {
        cookie: collab.cookie,
        method: "POST",
        key,
        body,
        expected: 200,
      });
      await request(base + "/profile", {
        cookie: collab.cookie,
        method: "POST",
        key,
        body,
        expected: 200,
      });
      await request(base + "/profile", {
        cookie: collab.cookie,
        method: "POST",
        body: { patch: { capital: "Injected" }, revision: 3 },
        expected: 403,
      });
      await assert.rejects(
        ctx.sql(collab.id, collab.digest, (c) =>
          c.query("SELECT workflow.patch_company($1,$2,3,$3)", [
            A,
            { email: "secret@example.invalid" },
            randomUUID(),
          ]),
        ),
        /FORBIDDEN/,
      );
      const grants = (
        await request(base + "/delegations", {
          cookie: manager.cookie,
          expected: 200,
        })
      ).json.items;
      for (const grant of grants.filter((g) => g.field === "technology"))
        await request("/enterprise/delegations/" + grant.id + "/revoke", {
          cookie: manager.cookie,
          method: "POST",
          body: {},
          expected: 200,
        });
      const denied = await request(base + "/profile", {
        cookie: collab.cookie,
        method: "POST",
        key,
        body,
        expected: 403,
      });
      assert.equal(denied.response.headers.get("idempotency-replayed"), null);
      const view = (
        await request(base + "/profile", {
          cookie: collab.cookie,
          expected: 200,
        })
      ).json;
      assert.deepEqual(Object.keys(view.data), ["traction"]);
    },
  );
  await check(
    "QUESTIONNAIRE_DELEGATED_FIELDS_PRIVATE_FILES_AND_FROZEN_ORIGINAL",
    async () => {
      const definition = {
        title: "Synthetic delegated form",
        sections: [
          {
            id: "main",
            title: "Informações",
            questions: [
              {
                id: "public",
                type: "short",
                label: "Campo delegado",
                required: true,
              },
              {
                id: "private",
                type: "short",
                label: "Campo privativo",
                required: false,
              },
              {
                id: "upload",
                type: "upload",
                label: "Documento delegado",
                required: false,
              },
            ],
          },
        ],
      };
      const q = randomUUID(),
        v = randomUUID(),
        pub = randomUUID();
      sub = randomUUID();
      await root.query(
        "INSERT INTO captacao.questionnaire(id,title,created_by) VALUES($1,$2,'lsnADMIN')",
        [q, definition.title],
      );
      await root.query(
        "INSERT INTO captacao.version(id,questionnaire_id,number,definition,created_by) VALUES($1,$2,1,$3,'lsnADMIN')",
        [v, q, definition],
      );
      await root.query(
        "INSERT INTO captacao.publication(id,version_id,audience,created_by) VALUES($1,$2,'AUTHENTICATED','lsnADMIN')",
        [pub, v],
      );
      await root.query(
        "INSERT INTO captacao.submission(id,publication_id,version_id,startup_id,startup_reference,author_id,answers) VALUES($1,$2,$3,$4,$4,$5,$6)",
        [sub, pub, v, A, manager.id, { private: "PRIVATE_SYNTHETIC_VALUE" }],
      );
      await request(base + "/delegations", {
        cookie: manager.cookie,
        method: "POST",
        body: {
          userId: collab.id,
          resourceType: "SUBMISSION",
          resourceId: sub,
          fields: ["public", "upload"],
          operations: ["read", "write"],
          parentId: manager.grant,
          expiresAt: new Date(Date.now() + 3600000).toISOString(),
        },
        expected: 201,
      });
      const view = (
        await request(base + "/submissions/" + sub, {
          cookie: collab.cookie,
          expected: 200,
        })
      ).json;
      assert.ok(!JSON.stringify(view).includes("PRIVATE_SYNTHETIC_VALUE"));
      assert.deepEqual(
        view.definition.sections[0].questions.map((q) => q.id),
        ["public", "upload"],
      );
      await request(base + "/submissions/" + sub, {
        cookie: collab.cookie,
        method: "POST",
        body: { patch: { public: "Resposta delegada" }, revision: 1 },
        expected: 200,
      });
      await request(base + "/submissions/" + sub, {
        cookie: collab.cookie,
        method: "POST",
        body: { patch: { private: "attempt" }, revision: 2 },
        expected: 403,
      });
      const upload = (
        await request("/files", {
          cookie: collab.cookie,
          method: "POST",
          body: {
            submissionId: sub,
            questionId: "upload",
            name: "synthetic.pdf",
            mime: "application/pdf",
            data: Buffer.from(
              "%PDF-1.7\nSynthetic controlled document",
            ).toString("base64"),
          },
          expected: 201,
        })
      ).json;
      await request(base + "/submissions/" + sub, {
        cookie: collab.cookie,
        method: "POST",
        body: { patch: { upload: [upload.id] }, revision: 2 },
        expected: 200,
      });
      await root.query(
        "UPDATE captacao.submission SET state='SUBMITTED',submitted_at=now(),revision=revision+1 WHERE id=$1",
        [sub],
      );
      await request(base + "/submissions/" + sub, {
        cookie: collab.cookie,
        method: "POST",
        body: { patch: { public: "Overwrite sent" }, revision: 4 },
        expected: 409,
      });
      assert.equal(
        (
          await root.query(
            "SELECT answers->>'private' value FROM captacao.submission WHERE id=$1",
            [sub],
          )
        ).rows[0].value,
        "PRIVATE_SYNTHETIC_VALUE",
      );
      assert.equal(
        (
          await fetch(ctx.origin + "/api/files/" + upload.id, {
            headers: { cookie: foreign.cookie },
          })
        ).status,
        404,
      );
    },
  );
  await check(
    "INDEPENDENT_DEADLINE_WORKER_IDEMPOTENCE_CONCURRENCY_AND_NO_USER_POLL",
    async () => {
      plan = randomUUID();
      task = randomUUID();
      await root.query(
        "INSERT INTO workflow.plan(id,startup_id,startup_reference,title,reason,owner_id) VALUES($1,$2,$2,'Synthetic plan','Synthetic deadline acceptance',$3)",
        [plan, A, analyst.id],
      );
      await root.query(
        "INSERT INTO workflow.task(id,plan_id,title,assigned_to,due_at,visibility) VALUES($1,$2,'Synthetic overdue task',$3,now()-interval '1 day','ENTERPRISE')",
        [task, plan, collab.id],
      );
      await root.query("ALTER ROLE app_worker LOGIN");
      pool = ctx.target.pool("app_worker");
      worker = startDeadlineWorker({
        query: (...args) => pool.query(...args),
        intervalMs: 100,
        onError: (code) => {
          throw Error(code);
        },
      });
      // Poll only the owner DB evidence; no HTTP notification read produces events.
      let found = false;
      for (let i = 0; i < 100; i++) {
        if (
          (
            await root.query(
              "SELECT 1 FROM workflow.deadline_event WHERE target=$1",
              [task],
            )
          ).rowCount
        ) {
          found = true;
          break;
        }
        await new Promise((r) => setTimeout(r, 50));
      }
      assert.ok(found);
      await worker.stop();
      worker = null;
      await Promise.all(
        Array.from({ length: 4 }, () =>
          pool.query("SELECT workflow.process_deadlines()"),
        ),
      );
      assert.equal(
        (
          await root.query(
            "SELECT count(*)::int n FROM workflow.deadline_event WHERE target=$1",
            [task],
          )
        ).rows[0].n,
        1,
      );
      assert.equal(
        (
          await root.query("SELECT state FROM workflow.task WHERE id=$1", [
            task,
          ])
        ).rows[0].state,
        "OPEN",
      );
      const counts = (
        await root.query(
          "SELECT user_id,count(*)::int n FROM workflow.notification WHERE target=$1 AND dedupe LIKE 'deadline:%' GROUP BY user_id",
          [task],
        )
      ).rows;
      assert.ok(counts.length >= 3);
      assert.ok(counts.every((x) => x.n === 1));
      await assert.rejects(
        ctx.sql(collab.id, collab.digest, (c) =>
          c.query("SELECT workflow.process_deadlines()"),
        ),
        /permission denied/,
      );
    },
  );
  await check(
    "CLAMAV_REAL_ENGINE_CLEAN_INFECTED_INVALID_UNAVAILABLE_AND_PRIVATE_QUARANTINE",
    async () => {
      const upload = async (bytes, expected) =>
        request("/files", {
          cookie: collab.cookie,
          method: "POST",
          body: {
            taskId: task,
            name: "scan.pdf",
            mime: "application/pdf",
            data: Buffer.from(bytes).toString("base64"),
          },
          expected,
        });
      await upload("%PDF-1.7\nSynthetic clean evidence", 201);
      const count = (await readdir(resolve(temp, "private"))).length;
      await upload("%PDF-1.7\n" + marker, 422);
      assert.equal((await readdir(resolve(temp, "private"))).length, count);
      await upload("Wrong MIME signature", 422);
      await assert.rejects(
        createClamScanner({ binary: resolve(temp, "absent-scanner") })(
          resolve(temp, "file"),
        ),
        (e) => e.code === "SCANNER_UNAVAILABLE",
      );
      results.push({
        id: "CLAMAV_SCOPE",
        result: "LIMITED",
        engine: "ClamAV 1.4.3",
        database:
          "controlled synthetic signature; official signature updates not exercised",
      });
    },
  );
  await check("PLAN_COMPLETION_DENIED_WITH_WAITING_EVIDENCE_OR_REVIEW_TASKS", async () => {
    for (const state of ["WAITING_EVIDENCE", "REVIEW"]) {
      const pid = randomUUID(), tid = randomUUID();
      await root.query("INSERT INTO workflow.plan(id,startup_id,startup_reference,title,reason,owner_id) VALUES($1,$2,$2,'Synthetic unfinished plan','Controlled incomplete evidence validation',$3)", [pid, A, analyst.id]);
      await root.query("INSERT INTO workflow.task(id,plan_id,title,state,assigned_to) VALUES($1,$2,'Synthetic pending evidence',$3,$4)", [tid, pid, state, collab.id]);
      await request("/workflow/plans/" + pid + "/transition", { method: "POST", cookie: sa.cookie, body: { state: "COMPLETED", revision: 1, reason: "Tentativa sintética com evidência ainda pendente" }, expected: 409 });
      assert.deepEqual((await root.query("SELECT state,revision::int FROM workflow.plan WHERE id=$1", [pid])).rows[0], { state: "ACTIVE", revision: 1 });
    }
  });
  await check("MENTOR_WEEKLY_WINDOWS_TIMEZONE_OVERLAP_AND_OWNER", async () => {
    const mentor = randomUUID();
    await root.query(
      "INSERT INTO workflow.mentor(id,name,specialties,availability,created_by) VALUES($1,'Synthetic mentor','Technology','By appointment',$2)",
      [mentor, analyst.id],
    );
    const next = new Date(Date.now() + 7 * 86400000);
    next.setUTCHours(13, 0, 0, 0);
    const day = next.getUTCDay() || 7;
    await request("/development/mentors/" + mentor + "/availability", {
      cookie: analyst.cookie,
      method: "POST",
      body: {
        timezone: "UTC",
        slots: [{ weekday: day, start: "12:00", end: "15:00" }],
        revision: 1,
      },
      expected: 200,
    });
    const body = {
      title: "Synthetic mentoring",
      mentorId: mentor,
      startsAt: next.toISOString(),
      endsAt: new Date(+next + 3600000).toISOString(),
      objectives: "Synthetic weekly availability validation",
      participants: "Synthetic participants",
    };
    await request("/development/plans/" + plan + "/meetings", {
      cookie: analyst.cookie,
      method: "POST",
      body,
      expected: 201,
    });
    await request("/development/plans/" + plan + "/meetings", {
      cookie: analyst.cookie,
      method: "POST",
      body,
      expected: 409,
    });
    await request("/development/plans/" + plan + "/meetings", {
      cookie: analyst.cookie,
      method: "POST",
      body: {
        ...body,
        startsAt: new Date(+next + 5 * 3600000).toISOString(),
        endsAt: new Date(+next + 6 * 3600000).toISOString(),
      },
      expected: 409,
    });
  });
  await check(
    "F06_19_REAUTH_299_301_PASSWORD_VERIFIED_FACTOR_AND_SESSION_PRESERVATION",
    async () => {
      const s = await ctx.session("lsnADMIN");
      const recent = (seconds) =>
        root.query(
          "UPDATE identity.session_security SET recent_auth_at=now()-($2::integer*interval '1 second') WHERE token_hash=$1",
          [s.digest, seconds],
        );
      await recent(299);
      assert.equal(
        (
          await ctx.sql("lsnADMIN", s.digest, (c) =>
            c.query("SELECT identity.recent() ok"),
          )
        ).rows[0].ok,
        true,
      );
      await recent(301);
      const denied = await request("/identity/permission-groups", {
        cookie: s.cookie,
        method: "POST",
        body: {
          name: "Old auth",
          context: "INTERNAL",
          actions: ["startup.read"],
        },
        expected: 403,
      });
      assert.equal(denied.json.code, "REAUTH_REQUIRED");
      const before = (
        await root.query(
          "SELECT * FROM adtis.admin_session WHERE token_hash=$1",
          [s.digest],
        )
      ).rows[0];
      const wrong = await request("/auth/reauthenticate", {
        cookie: manager.cookie,
        method: "POST",
        body: { password: "wrong" },
        expected: 403,
      });
      assert.equal(wrong.json.code, "REAUTH_FAILED");
      await request("/session", { cookie: manager.cookie, expected: 200 });
      await root.query(
        "UPDATE identity.session_security SET factor_level=2,recent_auth_at=now() WHERE token_hash=$1",
        [s.digest],
      );
      assert.equal(
        (
          await ctx.sql("lsnADMIN", s.digest, (c) =>
            c.query("SELECT identity.recent() ok"),
          )
        ).rows[0].ok,
        true,
      );
      await root.query(
        "UPDATE identity.session_security SET factor_level=1 WHERE token_hash=$1",
        [s.digest],
      );
      const after = (
        await root.query(
          "SELECT * FROM adtis.admin_session WHERE token_hash=$1",
          [s.digest],
        )
      ).rows[0];
      assert.deepEqual(after, before);
      await root.query(
        "INSERT INTO identity.auth_requirement VALUES($1,true)",
        [manager.id],
      );
      await request("/auth/reauthenticate", {
        cookie: manager.cookie,
        method: "POST",
        body: { password },
        expected: 401,
      });
      await root.query(
        "DELETE FROM identity.auth_requirement WHERE user_id=$1",
        [manager.id],
      );
    },
  );
  await check(
    "F06_11_DATABASE_THROTTLE_PARALLEL_ALIAS_WINDOW_OLD_SESSION",
    async () => {
      const alias = "controlled-alias@example.invalid";
      const authPool = ctx.target.pool("app_auth");
      const outcomes = await Promise.all(
        Array.from({ length: 10 }, (_, i) =>
          authPool.query(
            "SELECT adtis.auth_record_login_result($1,false) allowed",
            [i % 2 ? " " + alias.toUpperCase() + " " : alias],
          ),
        ),
      ).finally(() => authPool.end());
      assert.equal(outcomes.filter((r) => r.rows[0].allowed).length, 5);
      assert.equal(
        (await ctx.authQuery("SELECT adtis.auth_login_gate($1) ok", [alias]))
          .rows[0].ok,
        false,
      );
      await root.query(
        "UPDATE identity.login_throttle SET window_at=now()-interval '16 minutes',blocked_until=now()-interval '1 second' WHERE login=$1",
        [alias],
      );
      assert.equal(
        (
          await ctx.authQuery(
            "SELECT adtis.auth_record_login_result($1,false) ok",
            [alias],
          )
        ).rows[0].ok,
        true,
      );
      await request("/session", { cookie: manager.cookie, expected: 200 });
    },
  );
  await check(
    "F06_04_COMPLETE_CAN_MATRIX_FIVE_PROFILES_ACTIONS_TWO_COMPANIES_AND_CONTEXT",
    async () => {
      const cases = [];
      for (const [actor, context, allowed, scope] of [
        [{ id: "lsnADMIN", ...sa }, "INTERNAL", Object.keys(permissions), null],
        [
          admin,
          "INTERNAL",
          [
            "startup.read",
            "startup.profile.write",
            "evaluation.read",
            "workflow.read",
            "workflow.manage",
            "account.read",
            "account.status",
            "role.grant",
            "role.revoke",
          ],
          A,
        ],
        [analyst, "INTERNAL", roleActions.ANALISTA, A],
        [manager, "ENTERPRISE", roleActions.GESTOR_STARTUP, A],
        [collab, "ENTERPRISE", roleActions.COLABORADOR, A],
      ]) {
        const rows = (
          await ctx.sql(actor.id, actor.digest, (c) =>
            c.query(
              "SELECT action,target,identity.can(action,target) allowed FROM unnest($1::text[]) action CROSS JOIN unnest($2::uuid[]) target",
              [Object.keys(permissions).concat("unknown.action"), [A, B]],
            ),
          )
        ).rows;
        for (const r of rows) {
          const p = permissions[r.action],
            expected = !!(
              p &&
              p.context === context &&
              allowed.includes(r.action) &&
              (scope === null || r.target === scope) &&
              (scope === null || p.scope !== "GLOBAL")
            );
          cases.push({
            actor: actor.id === "lsnADMIN" ? "SUPERADMIN" : actor.role,
            context,
            action: r.action,
            company: r.target === A ? "A" : "B",
            expected,
            actual: r.allowed,
          });
          assert.equal(r.allowed, expected, JSON.stringify(cases.at(-1)));
        }
        await root.query(
          "UPDATE identity.session_security SET active_context='NONE',context_startup_id=NULL WHERE token_hash=$1",
          [actor.digest],
        );
        const denied = (
          await ctx.sql(actor.id, actor.digest, (c) =>
            c.query(
              "SELECT action,identity.can(action,$2) allowed FROM unnest($1::text[]) action",
              [Object.keys(permissions), A],
            ),
          )
        ).rows;
        assert.ok(denied.every((r) => !r.allowed));
        await root.query(
          "UPDATE identity.session_security SET active_context=$2,context_startup_id=$3 WHERE token_hash=$1",
          [actor.digest, context, context === "ENTERPRISE" ? A : null],
        );
      }
      await writeFile(
        artifactPath("F06-04-permission-cells.json"),
        JSON.stringify(cases, null, 2),
      );
    },
  );
  await check(
    "F06_05_MULTI_CONTEXT_AND_INDEPENDENT_CHAIN_REVOCATION",
    async () => {
      await root.query(
        "INSERT INTO identity.membership(user_id,startup_id,reference) VALUES($1,$2,$2)",
        [analyst.id, B],
      );
      const independent = (
        await root.query(
          "INSERT INTO identity.assignment(user_id,role,actions,context,scope_type,startup_id,scope_reference,parent_id,issued_by) VALUES($1,'GESTOR_STARTUP',$2,'ENTERPRISE','STARTUP',$3,$3,$4,'lsnADMIN') RETURNING id",
          [analyst.id, roleActions.GESTOR_STARTUP, B, parent],
        )
      ).rows[0].id;
      await request("/identity/context", {
        cookie: analyst.cookie,
        method: "POST",
        body: { type: "ENTERPRISE", startupId: B },
        expected: 200,
      });
      let row = (
        await ctx.sql(analyst.id, analyst.digest, (c) =>
          c.query(
            "SELECT identity.can('evaluation.read',$1) internal,identity.can('enterprise.profile.read',$2) enterprise",
            [A, B],
          ),
        )
      ).rows[0];
      assert.deepEqual(row, { internal: false, enterprise: true });
      await root.query(
        "UPDATE identity.assignment SET revoked_at=now() WHERE id=$1",
        [independent],
      );
      await request("/identity/context", {
        cookie: analyst.cookie,
        method: "POST",
        body: { type: "INTERNAL" },
        expected: 200,
      });
      row = (
        await ctx.sql(analyst.id, analyst.digest, (c) =>
          c.query(
            "SELECT identity.can('evaluation.read',$1) internal,identity.can('enterprise.profile.read',$2) enterprise",
            [A, B],
          ),
        )
      ).rows[0];
      assert.deepEqual(row, { internal: true, enterprise: false });
    },
  );
  await check("F06_13_INCONSISTENT_ACTIVE_DETAIL_FAILS_CLOSED", async () => {
    const u = await user("ANALISTA", ["startup.read"], A);
    await root.query(
      "INSERT INTO identity.account_state(user_id,state) VALUES($1,'ACTIVE')",
      [u.id],
    );
    await root.query("UPDATE adtis.app_user SET active=false WHERE id=$1", [
      u.id,
    ]);
    await request("/session", { cookie: u.cookie, expected: 401 });
    await root.query(
      "UPDATE identity.account_state SET state='SUSPENDED' WHERE user_id=$1",
      [u.id],
    );
    await root.query("UPDATE adtis.app_user SET active=true WHERE id=$1", [
      u.id,
    ]);
    await request("/session", { cookie: u.cookie, expected: 401 });
    assert.equal((await root.query("SELECT count(*)::int n FROM identity.security_event WHERE action='ACCOUNT_STATE_INCONSISTENT' AND target=$1",[u.id])).rows[0].n,1);
  });
  await check(
    "F06_20_TWENTY_REVOCATION_MUTATION_RACES_AND_PROTECTED_ROOT",
    async () => {
      const before = (
        await root.query(
          "SELECT u.id,u.name,u.role,u.active,c.password_hash FROM adtis.app_user u JOIN adtis.admin_credential c ON c.user_id=u.id WHERE u.id='lsnADMIN'",
        )
      ).rows[0];
      for (let i = 0; i < 20; i++) {
        const actor = await user(
          "ADMIN_DELEGADO",
          ["workflow.manage", "workflow.read"],
          A,
        );
        const [mutation, revoke, protectedRoot] = await Promise.all([
          request("/workflow/plans/" + plan + "/tasks", {
            cookie: actor.cookie,
            method: "POST",
            body: {
              title: "Synthetic race " + i,
              assignedTo: collab.id,
              visibility: "ENTERPRISE",
            },
          }),
          request("/identity/grants/" + actor.grant + "/revoke", {
            cookie: sa.cookie,
            method: "POST",
            body: {},
          }),
          request("/identity/accounts/lsnADMIN/state", {
            cookie: sa.cookie,
            method: "POST",
            body: {
              state: "DISABLED",
              revision: 1,
              reason: "Synthetic protected-root race",
            },
          }),
        ]);
        assert.ok([201, 403, 404].includes(mutation.response.status));
        assert.equal(revoke.response.status, 200);
        assert.equal(protectedRoot.response.status, 403);
        await request("/workflow/plans/" + plan + "/tasks", {
          cookie: actor.cookie,
          method: "POST",
          body: { title: "After committed revocation", assignedTo: collab.id },
          expected: 404,
        });
      }
      assert.deepEqual(
        (
          await root.query(
            "SELECT u.id,u.name,u.role,u.active,c.password_hash FROM adtis.app_user u JOIN adtis.admin_credential c ON c.user_id=u.id WHERE u.id='lsnADMIN'",
          )
        ).rows[0],
        before,
      );
      assert.ok(
        (
          await root.query(
            "SELECT count(*)::int n FROM identity.assignment WHERE role='SUPERADMIN' AND revoked_at IS NULL",
          )
        ).rows[0].n >= 1,
      );
    },
  );
  await check(
    "F06_06_24_DIRECT_DATABASE_DEFAULTS_OWNERSHIP_AND_PRIVATE_ACCOUNT_ROWS",
    async () => {
      const visible = (
        await ctx.sql(admin.id, admin.digest, (c) =>
          c.query("SELECT id FROM adtis.app_user"),
        )
      ).rows.map((x) => x.id);
      assert.ok(!visible.includes(foreign.id));
      const publicFunctions = (
        await root.query(
          "SELECT p.oid::regprocedure::text f FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE n.nspname IN ('adtis','identity','workflow','captacao') AND a.grantee=0 AND a.privilege_type='EXECUTE'",
        )
      ).rows;
      assert.deepEqual(publicFunctions, []);
      const allowed = (
        await root.query(
          "SELECT p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname IN ('adtis','identity','workflow','captacao') AND has_function_privilege('app_auth',p.oid,'EXECUTE')",
        )
      ).rows;
      assert.equal(allowed.length, 13);
      const workerAllowed=(await root.query("SELECT p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname IN ('adtis','identity','workflow','captacao') AND has_function_privilege('app_worker',p.oid,'EXECUTE') ORDER BY p.proname")).rows.map(x=>x.proname);
      assert.deepEqual(workerAllowed,['claim_delivery','claim_delivery','fail_delivery','finish_delivery','process_deadlines','prune_idle_child_telemetry','record_delivery_worker','settle_delivery']);

      const mfaFunctions=new Set(['mfa_context','mfa_password_confirm','mfa_begin','mfa_failure','mfa_finish','mfa_recover']);
      assert.ok(allowed.every((x) => x.proname.startsWith("auth_")||mfaFunctions.has(x.proname)));
      const policy = (
        await root.query(
          "SELECT schemaname,tablename FROM pg_policies WHERE schemaname IN ('adtis','identity','workflow','captacao') AND roles::text[] @> ARRAY['public']",
        )
      ).rows;
      assert.deepEqual(policy, []);
      for (const sql of [
        "SET ROLE app_migrator",
        "CREATE TABLE public.evil(id int)",
        "SELECT * FROM adtis.admin_credential",
        "SELECT * FROM identity.field_delegation",
      ])
        await assert.rejects(
          ctx.sql(collab.id, collab.digest, (c) => c.query(sql)),
        );
      await assert.rejects(
        root.query("UPDATE identity.assignment SET parent_id=id WHERE id=$1", [
          manager.grant,
        ]),
        /CYCLE/,
      );
    },
  );
  await check(
    "F06_17_REAL_TLS_SMTP_FAILURE_RETRY_LEASE_DEDUPLICATION_AND_NO_PLAINTEXT",
    async () => {
      const keyPath = resolve(temp, "smtp.key"),
        certPath = resolve(temp, "smtp.crt");
      execFileSync(
        "openssl",
        [
          "req",
          "-x509",
          "-newkey",
          "rsa:2048",
          "-nodes",
          "-keyout",
          keyPath,
          "-out",
          certPath,
          "-days",
          "1",
          "-subj",
          "/CN=localhost",
          "-addext",
          "subjectAltName=DNS:localhost,IP:127.0.0.1",
        ],
        { stdio: "ignore" },
      );
      const cert = await readFile(certPath),
        received = [];
      let reject = true,
        authenticated = 0;
      mailServer = tls.createServer(
        { key: await readFile(keyPath), cert },
        (socket) => {
          socket.write("220 localhost synthetic SMTP\r\n");
          let buffer = "",
            data = false,
            message = [];
          socket.on("error", () => {});
          socket.on("data", (chunk) => {
            buffer += chunk.toString();
            while (buffer.includes("\r\n")) {
              const n = buffer.indexOf("\r\n"),
                line = buffer.slice(0, n);
              buffer = buffer.slice(n + 2);
              if (data) {
                if (line === ".") {
                  received.push(message.join("\r\n"));
                  message = [];
                  data = false;
                  socket.write("250 accepted\r\n");
                } else message.push(line);
                continue;
              }
              if (line.startsWith("EHLO")) socket.write("250 localhost\r\n");
              else if (line.startsWith("AUTH PLAIN ")) {
                assert.equal(
                  Buffer.from(line.slice(11), "base64").toString(),
                  "\0synthetic-user\0Synthetic-SMTP-only-password",
                );
                authenticated++;
                socket.write("235 authenticated\r\n");
              } else if (line.startsWith("MAIL FROM"))
                socket.write("250 sender\r\n");
              else if (line.startsWith("RCPT TO")) {
                socket.write(
                  reject
                    ? "451 temporary synthetic failure\r\n"
                    : "250 recipient\r\n",
                );
                reject = false;
              } else if (line === "DATA") {
                data = true;
                socket.write("354 end with dot\r\n");
              } else if (line === "QUIT") socket.end("221 bye\r\n");
              else socket.write("500 unsupported\r\n");
            }
          });
        },
      );
      await new Promise((r) => mailServer.listen(0, "127.0.0.1", r));
      const transport = createSmtpTransport({
        host: "127.0.0.1",
        port: mailServer.address().port,
        secure: true,
        ca: cert,
        user: "synthetic-user",
        password: "Synthetic-SMTP-only-password",
        from: "sender@example.invalid",
      });
      await root.query(
        "UPDATE identity.delivery_secret SET next_attempt_at='infinity'",
      );
      const secret = accessSecret("INVITE", process.env.ADTIS_DELIVERY_KEY),
        login = "smtp." + randomUUID().replaceAll("-", "") + "@adtis.org.br";
      await ctx.sql("lsnADMIN", sa.digest, (c) =>
        c.query("SELECT identity.issue_access($1,$2,$3,$4,$5,$6,$7,$8)", [
          "INVITE",
          login,
          secret.digest,
          secret.ciphertext,
          "env-v1",
          {
            role: "ANALISTA",
            actions: roleActions.ANALISTA,
            context: "INTERNAL",
          },
          parent,
          randomUUID(),
        ]),
      );
      const deliver = persistentDeliveryWorker({
        query: (...args) => pool.query(...args),
        key: process.env.ADTIS_DELIVERY_KEY,
        origin: ctx.origin,
        transport,
      });
      await assert.rejects(deliver(), /DELIVERY_FAILED/);
      const pending = (
        await root.query(
          "SELECT attempts,lease_id,last_error_code,ciphertext FROM identity.delivery_secret WHERE digest=$1",
          [secret.digest],
        )
      ).rows[0];
      assert.equal(pending.attempts, 1);
      assert.equal(pending.lease_id, null);
      assert.equal(pending.last_error_code, "DELIVERY_FAILED");
      assert.ok(pending.ciphertext && !pending.ciphertext.includes("http"));
      await root.query(
        "UPDATE identity.delivery_secret SET next_attempt_at=now() WHERE digest=$1",
        [secret.digest],
      );
      await Promise.all([deliver(), deliver()]);
      assert.equal(received.length, 1);
      assert.ok(authenticated >= 2);
      assert.ok(received[0].includes("To: " + login));
      assert.ok(received[0].includes("Message-ID: <" + secret.digest));
      assert.equal(
        (
          await root.query(
            "SELECT 1 FROM identity.delivery_secret WHERE digest=$1",
            [secret.digest],
          )
        ).rowCount,
        0,
      );
      assert.equal(await deliver(), false);
      const untrusted = createSmtpTransport({
        host: "127.0.0.1",
        port: mailServer.address().port,
        secure: true,
        from: "sender@example.invalid",
      });
      await assert.rejects(
        untrusted({
          to: login,
          subject: "Synthetic",
          url: "https://example.invalid",
          dedupe: "a".repeat(64),
        }),
      );
      await new Promise((r) => mailServer.close(r));
      mailServer = null;
    },
  );
  await check(
    "F06_02_10_12_FORGED_ADMIN_EMPTY_CAPABILITIES_AND_DUPLICATE_COOKIE",
    async () => {
      const uid = "u_forged_" + randomUUID();
      await root.query(
        "INSERT INTO adtis.app_user(id,name,role,active) VALUES($1,'Synthetic forged ADMIN','ADMIN',true)",
        [uid],
      );
      await root.query(
        "INSERT INTO identity.principal(user_id,login) VALUES($1,$2)",
        [uid, "forged." + randomUUID().replaceAll("-", "") + "@adtis.org.br"],
      );
      await root.query(
        "INSERT INTO adtis.admin_credential(user_id,password_hash) VALUES($1,$2)",
        [uid, hash],
      );
      const s = await ctx.session(uid),
        snapshot = (
          await request("/session", { cookie: s.cookie, expected: 200 })
        ).json;
      assert.deepEqual(snapshot.capabilities, []);
      await request("/environment/database", {
        cookie: s.cookie,
        expected: 403,
      });
      await request("/startups", { cookie: s.cookie, expected: 403 });
      await request("/session", {
        cookie: s.cookie + "; " + s.cookie,
        expected: 401,
      });
    },
  );
  await check(
    "F06_03_INVITATION_CANNOT_SURVIVE_REVOKED_ISSUER_AUTHORITY",
    async () => {
      const issuer = await user(
        "ADMIN_DELEGADO",
        Object.values(permissions)
          .filter((p) => p.context === "INTERNAL" && p.delegable)
          .map((p) => p.action),
      );
      const login = "ancestor." + randomUUID().replaceAll("-", "") + "@adtis.org.br";
      await request("/identity/invitations", {
        cookie: issuer.cookie,
        method: "POST",
        body: {
          login,
          role: "ANALISTA",
          actions: ["startup.read"],
          context: "INTERNAL",
          parentId: issuer.grant,
        },
        expected: 202,
      });
      const item = (
        await root.query(
          "SELECT t.purpose,t.digest,d.ciphertext FROM identity.access_token t JOIN identity.delivery_secret d ON d.digest=t.digest WHERE t.login=$1 ORDER BY t.created_at DESC LIMIT 1",
          [login],
        )
      ).rows[0];
      const token = revealSecret(item, process.env.ADTIS_DELIVERY_KEY);
      await request("/identity/grants/" + issuer.grant + "/revoke", {
        cookie: sa.cookie,
        method: "POST",
        body: {},
        expected: 200,
      });
      await request("/identity/accept", {
        method: "POST",
        body: { token, password, name: "Synthetic invalidated invitation" },
        expected: 403,
      });
      assert.equal(
        (
          await root.query("SELECT 1 FROM identity.principal WHERE login=$1", [
            login,
          ])
        ).rowCount,
        0,
      );
    },
  );
  await check(
    "F06_05_NINTH_DELEGATION_LEVEL_REJECTED_BY_DATABASE",
    async () => {
      let source = parent,
        issuer = "lsnADMIN";
      for (let i = 0; i < 7; i++) {
        const u = await user(
          "ADMIN_DELEGADO",
          ["startup.read"],
          A,
          source,
          issuer,
        );
        source = u.grant;
        issuer = u.id;
      }
      await assert.rejects(
        user("ADMIN_DELEGADO", ["startup.read"], A, source, issuer),
        /MAX_DEPTH_OR_CYCLE/,
      );
    },
  );
  await check(
    "F06_23_MULTI_FIELD_CACHE_AND_UNKNOWN_LEGACY_RESPONSE_FAIL_CLOSED",
    async () => {
      const key = randomUUID(),
        route = "POST /api/enterprise/startups/" + A + "/profile";
      await root.query(
        "INSERT INTO adtis.idempotency_record(actor_id,route,key,request_hash,response,status,authorization_context) VALUES($1,$2,$3,$4,$5,200,$6)",
        [
          collab.id,
          route,
          key,
          "0".repeat(64),
          { id: A, startupId: A, revision: 3, fields: ["traction", "capital"] },
          { type: "ENTERPRISE", startupId: A },
        ],
      );
      await assert.rejects(
        ctx.sql(collab.id, collab.digest, (c) =>
          c.query("SELECT * FROM identity.cached_response($1,$2)", [
            route,
            key,
          ]),
        ),
        /FORBIDDEN/,
      );
      const unknown = randomUUID();
      await root.query(
        "INSERT INTO adtis.idempotency_record(actor_id,route,key,request_hash,response,status) VALUES('lsnADMIN','POST /api/unknown-legacy',$1,$2,'{}',200)",
        [unknown, "0".repeat(64)],
      );
      await assert.rejects(
        ctx.sql("lsnADMIN", sa.digest, (c) =>
          c.query(
            "SELECT * FROM identity.cached_response('POST /api/unknown-legacy',$1)",
            [unknown],
          ),
        ),
        /REPLAY_REVALIDATION_REQUIRED/,
      );
    },
  );
  await check(
    "F06_25_ACCOUNT_PAGINATION_MAXIMUM_100_NO_SECRETS_OR_DUPLICATES",
    async () => {
      const prefix = "u_page_" + randomUUID() + "_";
      await root.query(
        "INSERT INTO adtis.app_user(id,name,role,active) SELECT $1||g,'Synthetic pagination '||g,'USUARIO',true FROM generate_series(1,109) g",
        [prefix],
      );
      const first = (
        await request("/identity/accounts?limit=100", {
          cookie: sa.cookie,
          expected: 200,
        })
      ).json;
      assert.equal(first.items.length, 100);
      assert.ok(first.nextCursor);
      const second = (
        await request(
          "/identity/accounts?limit=100&after=" +
            encodeURIComponent(first.nextCursor),
          { cookie: sa.cookie, expected: 200 },
        )
      ).json;
      assert.ok(second.items.length > 0);
      assert.equal(
        new Set([...first.items, ...second.items].map((u) => u.id)).size,
        first.items.length + second.items.length,
      );
      assert.ok(!JSON.stringify([first, second]).includes("password_hash"));
      assert.ok(!JSON.stringify([first, second]).includes("token_hash"));
      await request("/identity/accounts?limit=101", {
        cookie: sa.cookie,
        expected: 422,
      });
    },
  );
  await check(
    "BROWSER_FULL_PROFILE_AND_GRANULAR_FIELD_WRITES_PERSIST",
    async () => {
      browser = await chromium.launch({
        headless: true,
        ...(process.env.CHROMIUM_PATH
          ? { executablePath: process.env.CHROMIUM_PATH }
          : {}),
        args: ["--no-sandbox"],
      });
      for (const actor of [manager, collab]) {
        const context = await browser.newContext({
          viewport: { width: 1440, height: 1100 },
        });
        await context.addCookies([
          {
            name: "adtis_session",
            value: actor.cookie.split("=")[1],
            url: ctx.origin,
          },
        ]);
        const page = await context.newPage();
        await page.goto(ctx.origin);
        await page
          .getByRole("heading", { name: "Cadastro empresarial", exact: true })
          .waitFor();
        await page
          .getByRole("button", {
            name: "Editar cadastro completo",
            exact: true,
          })
          .click();
        const label =
          actor === manager ? "Modelo de negócio" : "Tração e clientes";
        const value = "Preenchimento pelo navegador " + actor.role;
        try {
          await page
            .getByRole("form", { name: "Cadastro empresarial autorizado" })
            .getByLabel(label, { exact: true })
            .fill(value, { timeout: 5000 });
        } catch (e) {
          await page.screenshot({
            path: artifactPath("cadastro-falha.png"),
            fullPage: true,
          });
          await writeFile(
            artifactPath("cadastro-falha.txt"),
            (await page.locator("body").innerText()) +
              "\nFORMS\n" +
              JSON.stringify(
                await page.locator("form").evaluateAll((nodes) =>
                  nodes.map((n) => ({
                    name: n.getAttribute("aria-label"),
                    html: n.outerHTML.slice(0, 1500),
                  })),
                ),
              ),
          );
          throw e;
        }
        await page
          .getByRole("button", { name: "Salvar cadastro", exact: true })
          .click();
        await page
          .getByRole("status")
          .filter({ hasText: "Cadastro atualizado" })
          .waitFor();
        const stored = (
          await root.query(
            "SELECT data FROM workflow.company_profile WHERE startup_id=$1",
            [A],
          )
        ).rows[0].data;
        assert.equal(
          stored[actor === manager ? "businessModel" : "traction"],
          value,
        );
        await page.screenshot({
          path: artifactPath("cadastro-" + actor.role + ".png"),
          fullPage: true,
        });
        await context.close();
      }
    },
  );
  await check(
    "F06_21_BROWSER_403_503_MODULE_ISOLATION_401_REAL_LOGIN_NO_DEMO",
    async () => {
      for (const status of [403, 503, 401]) {
        const context = await browser.newContext();
        await context.addCookies([
          {
            name: "adtis_session",
            value: manager.cookie.split("=")[1],
            url: ctx.origin,
          },
        ]);
        const page = await context.newPage(),
          requests = [];
        page.on("request", (r) => requests.push(new URL(r.url()).pathname));
        await page.route(
          "**/api/enterprise/startups/" + A + "/profile",
          (route) =>
            route.fulfill({
              status,
              contentType: "application/json",
              body: JSON.stringify({
                code:
                  status === 401
                    ? "SESSION_REQUIRED"
                    : status === 403
                      ? "FORBIDDEN"
                      : "SYNTHETIC_FAILURE",
                detail: "Synthetic forced " + status,
              }),
            }),
        );
        await page.goto(ctx.origin);
        await page
          .getByRole("heading", { name: "Synthetic A Updated", exact: true })
          .waitFor();
        if (status === 401)
          await page
            .getByRole("dialog", { name: "Entre novamente", exact: true })
            .waitFor();
        else {
          await page
            .getByRole("alert")
            .filter({ hasText: "Synthetic forced " + status })
            .waitFor();
          assert.equal(
            await page
              .getByRole("dialog", { name: "Entre novamente", exact: true })
              .count(),
            0,
          );
        }
        assert.ok(!requests.includes("/api/demo/session"));
        await context.close();
      }
    },
  );
  await check(
    "F06_22_BROWSER_IDENTITY_CHANGE_CLEARS_PRIVATE_PROFILE_AND_FORMS",
    async () => {
      const context = await browser.newContext();
      await context.addCookies([
        {
          name: "adtis_session",
          value: manager.cookie.split("=")[1],
          url: ctx.origin,
        },
      ]);
      const page = await context.newPage();
      await page.goto(ctx.origin);
      await page
        .getByRole("heading", { name: "Cadastro empresarial", exact: true })
        .waitFor();
      await page
        .getByRole("button", { name: "Editar cadastro completo", exact: true })
        .waitFor();
      assert.ok(
        (await page.locator("body").textContent()).includes(
          "synthetic@example.invalid",
        ),
      );
      await page.evaluate(
        async ({ login, password, sid }) => {
          const post = async (path, body) => {
            const r = await fetch("/api" + path, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "Idempotency-Key": crypto.randomUUID(),
              },
              body: JSON.stringify(body),
            });
            if (!r.ok)
              throw Error(
                "Synthetic browser authentication failed " + r.status,
              );
            return r.json();
          };
          await post("/auth/login", { username: login, password });
          await post("/identity/context", {
            type: "ENTERPRISE",
            startupId: sid,
          });
          const session = await fetch("/api/session").then((r) => r.json());
          await new Promise((resolve, reject) =>
            dispatchEvent(
              new CustomEvent("adtis:session-restored", {
                detail: { session, resolve, reject },
              }),
            ),
          );
        },
        { login: collab.login, password, sid: A },
      );
      await page
        .getByRole("heading", { name: "Cadastro empresarial", exact: true })
        .waitFor();
      await page
        .getByRole("button", { name: "Editar cadastro completo", exact: true })
        .waitFor();
      assert.ok(
        !(await page.locator("body").textContent()).includes(
          "synthetic@example.invalid",
        ),
      );
      assert.equal(
        await page
          .getByText("Colaboradores autorizados", { exact: true })
          .count(),
        0,
      );
      assert.equal(
        await page.evaluate(() =>
          Object.keys(localStorage).some((k) =>
            localStorage.getItem(k)?.includes("synthetic@example.invalid"),
          ),
        ),
        false,
      );
      await context.close();
      Object.assign(manager, await ctx.session(manager.id, "ENTERPRISE", A));
    },
  );
  await check(
    "TRANSFER_OPEN_DISEC_DRAFT_PRESERVES_ORIGINAL_AUTHOR_AND_PAYLOAD",
    async () => {
      const ev = randomUUID();
      await root.query(
        "UPDATE adtis.analysis SET state='EM_AUDITORIA',triage='{\"approved\":true}',revision=revision+1 WHERE id=$1",
        [aid],
      );
      await root.query(
        "INSERT INTO adtis.disec_evaluation(id,startup_id,analysis_id,method_version,evaluator,payload,result) VALUES($1,$2,$3,1,$4,$5,$6)",
        [
          ev,
          A,
          aid,
          analyst.id,
          { synthetic: "Original draft" },
          { status: "Em avaliação", complete: false },
        ],
      );
      const before = (
        await root.query("SELECT * FROM adtis.disec_evaluation WHERE id=$1", [
          ev,
        ])
      ).rows[0];
      await request("/identity/startups/" + A + "/portfolio", {
        cookie: sa.cookie,
        method: "POST",
        body: {
          userId: otherAnalyst.id,
          reason: "Transferência sintética de rascunho com autoria preservada",
        },
        expected: 200,
      });
      assert.deepEqual(
        (
          await root.query("SELECT * FROM adtis.disec_evaluation WHERE id=$1", [
            ev,
          ])
        ).rows[0],
        before,
      );
      const next = (
        await root.query(
          "SELECT e.* FROM adtis.disec_evaluation e JOIN adtis.analysis a ON a.id=e.analysis_id WHERE a.startup_id=$1 AND a.superseded_by IS NULL",
          [A],
        )
      ).rows[0];
      assert.equal(
        (
          await root.query("SELECT state FROM adtis.analysis WHERE id=$1", [
            next.analysis_id,
          ])
        ).rows[0].state,
        "EM_AUDITORIA",
      );
      await request("/disec/analyses/" + next.analysis_id, {
        cookie: otherAnalyst.cookie,
        expected: 200,
      });
      assert.equal(next.evaluator, otherAnalyst.id);
      assert.equal(next.supersedes, ev);
      assert.deepEqual(next.payload, before.payload);
      await request(base + "/profile", {
        cookie: analyst.cookie,
        expected: 403,
      });
      await request(base + "/profile", {
        cookie: otherAnalyst.cookie,
        expected: 200,
      });
    },
  );
} finally {
  await worker?.stop();
  await pool?.end();
  await browser?.close();
  if (mailServer) await new Promise((r) => mailServer.close(r));
  await writeFile(
    artifactPath("pendencias-aceite.json"),
    JSON.stringify({ results, http: ctx.evidence }, null, 2),
  );
  await ctx.close();
  await rm(temp, { recursive: true, force: true });
}
