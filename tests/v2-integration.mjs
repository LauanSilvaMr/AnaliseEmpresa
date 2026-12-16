import {artifactPath} from './artifacts.mjs';
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { disposableTarget } from "./disposable-target.mjs";
import { migrate } from "../scripts/migrate.mjs";
import { defaultMethod } from "../shared/disec-method.mjs";
import { hashPassword } from "../server/password.mjs";
const target = disposableTarget(process.argv[2]);
const proof = target.inspect();
console.log("ISOLATION", JSON.stringify(proof));
const root = await target.client();
const appPassword = randomBytes(32).toString("hex"),
  authPassword = randomBytes(32).toString("hex");
const results = [];
const check = async (id, fn) => {
  try {
    await fn();
    results.push({ id, result: "PASS" });
    console.log("PASS", id);
  } catch (e) {
    results.push({ id, result: "FAIL", code: e.code, message: e.message });
    throw e;
  }
};
let api, auth;
try {
  const exists = (
    await root.query("SELECT to_regclass('adtis.schema_migration') t")
  ).rows[0].t;
  if (!exists) {
    await migrate(root, { appPassword, authPassword, through: 13 });
    const hash = await hashPassword("Synthetic-only-password-12345");
    await root.query(
      "INSERT INTO adtis.app_user(id,name,role,active) VALUES('lsnADMIN','Synthetic Superadmin','ADMIN',true)",
    );
    await root.query(
      "INSERT INTO adtis.admin_credential(user_id,password_hash) VALUES($1,$2)",
      ["lsnADMIN", hash],
    );
    for (const d of ["a".repeat(64), "b".repeat(64)])
      await root.query(
        "INSERT INTO adtis.admin_session(token_hash,user_id,expires_at) VALUES($1,'lsnADMIN',now()+interval '15 minutes')",
        [d],
      );
  }
  const before = (
    await root.query(
      "SELECT row_to_json(c) c FROM adtis.admin_credential c WHERE user_id='lsnADMIN'",
    )
  ).rows;
  const sessions = (
    await root.query(
      "SELECT row_to_json(s) s FROM adtis.admin_session s WHERE user_id='lsnADMIN' ORDER BY token_hash",
    )
  ).rows;
  await check("MIGRATIONS", () => migrate(root, { appPassword, authPassword }));
  await check("T02_AUTH_PRESERVATION", async () => {
    assert.deepEqual(
      (
        await root.query(
          "SELECT row_to_json(c) c FROM adtis.admin_credential c WHERE user_id='lsnADMIN'",
        )
      ).rows,
      before,
    );
    assert.deepEqual(
      (
        await root.query(
          "SELECT row_to_json(s) s FROM adtis.admin_session s WHERE user_id='lsnADMIN' ORDER BY token_hash",
        )
      ).rows,
      sessions,
    );
  });
  const roleHashes = (
    await root.query(
      "SELECT rolname,rolpassword FROM pg_authid WHERE rolname IN ('app_api','app_auth') ORDER BY rolname",
    )
  ).rows;
  await migrate(root, {
    appPassword: randomBytes(32).toString("hex"),
    authPassword: randomBytes(32).toString("hex"),
  });
  await check("F06-24_NO_PASSWORD_ROTATION", async () =>
    assert.deepEqual(
      (
        await root.query(
          "SELECT rolname,rolpassword FROM pg_authid WHERE rolname IN ('app_api','app_auth') ORDER BY rolname",
        )
      ).rows,
      roleHashes,
    ),
  );
  api = await target.client("app_api");
  auth = await target.client("app_auth");
  await root.query("UPDATE identity.authorization_mode SET mode='ENFORCED_V2'");
  await root.query(
    "INSERT INTO adtis.admin_session(token_hash,user_id,expires_at) VALUES($1,'lsnADMIN',now()+interval '15 minutes') ON CONFLICT(token_hash) DO UPDATE SET expires_at=excluded.expires_at",
    ["d".repeat(64)],
  );
  await root.query(
    "INSERT INTO identity.session_security(token_hash,active_context,recent_auth_at,password_verified_at,factor_level,mfa_verified_at) VALUES($1,'INTERNAL',now(),now(),CASE WHEN identity.mfa_needed('lsnADMIN') THEN 2 ELSE 1 END,CASE WHEN identity.mfa_needed('lsnADMIN') THEN now() END) ON CONFLICT(token_hash) DO UPDATE SET recent_auth_at=excluded.recent_auth_at,password_verified_at=excluded.password_verified_at,factor_level=excluded.factor_level,mfa_verified_at=excluded.mfa_verified_at",
    ["d".repeat(64)],
  );

  // Authorization fixtures represent completed authentication. Real password/TOTP
  // admission remains exercised by the dedicated HTTP/MFA scenarios.
  const syntheticSecurity = async (digest, uid, context = "INTERNAL", startupId = null) => root.query(
    "INSERT INTO identity.session_security(token_hash,active_context,context_startup_id,recent_auth_at,password_verified_at,factor_level,mfa_verified_at) VALUES($1,$2,$3,now(),now(),CASE WHEN identity.mfa_needed($4) THEN 2 ELSE 1 END,CASE WHEN identity.mfa_needed($4) THEN now() END) ON CONFLICT(token_hash) DO UPDATE SET active_context=excluded.active_context,context_startup_id=excluded.context_startup_id,recent_auth_at=excluded.recent_auth_at,password_verified_at=excluded.password_verified_at,factor_level=excluded.factor_level,mfa_verified_at=excluded.mfa_verified_at",
    [digest,context,startupId,uid],
  );
  const begin = async (c, uid = "lsnADMIN", digest = "d".repeat(64)) => {
    await c.query("BEGIN");
    await c.query(
      "SELECT set_config('adtis.actor_id',$1,true),set_config('adtis.session_hash',$2,true)",
      [uid, digest],
    );
  };
  await check("CATALOG_CONSISTENCY", async () => {
    const { default: catalog } = await import("../shared/permissions.json", {
      with: { type: "json" },
    });
    assert.deepEqual(
      (
        await root.query(
          "SELECT action FROM identity.permission ORDER BY action",
        )
      ).rows.map((x) => x.action),
      catalog.map((x) => x.action).sort(),
    );
  });
  await check("T02_REAL_CREDENTIAL_LOOKUP", async () => {
    const r = await auth.query("SELECT id FROM adtis.auth_credential($1)", [
      "lsnADMIN",
    ]);
    assert.deepEqual(r.rows, [{ id: "lsnADMIN" }]);
    assert.equal(
      (
        await auth.query("SELECT id FROM adtis.auth_credential($1)", [
          "absent@example.invalid",
        ])
      ).rowCount,
      0,
    );
  });
  await check("F06-24_AUTH_GRANTS", async () => {
    assert.equal(
      (
        await root.query(
          "SELECT count(*)::int n FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname IN ('adtis','identity','captacao','workflow') AND has_function_privilege('app_auth',p.oid,'EXECUTE')",
        )
      ).rows[0].n,
      13,
    );
    await assert.rejects(auth.query("SELECT * FROM adtis.startup"), {
      code: "42501",
    });
    await assert.rejects(api.query("SELECT * FROM adtis.admin_credential"), {
      code: "42501",
    });
  });
  await check("F06-06_SPOOFED_ACTOR", async () => {
    await begin(api, "other");
    assert.equal(
      (await api.query("SELECT identity.can('startup.read') allowed")).rows[0]
        .allowed,
      false,
    );
    await api.query("ROLLBACK");
  });
  await check("T01_INTEGRATED_CREATE_DENIED", async () => {
    await root.query(
      "INSERT INTO adtis.app_user(id,name,role,active) VALUES('limited','Limited','ADMIN',true) ON CONFLICT DO NOTHING",
    );
    const parent = (
      await root.query(
        "SELECT id FROM identity.assignment WHERE user_id='lsnADMIN' AND parent_id IS NULL",
      )
    ).rows[0].id;
    await root.query(
      "INSERT INTO identity.assignment(user_id,role,actions,context,scope_type,parent_id,issued_by) VALUES('limited','ADMIN_DELEGADO',ARRAY['startup.create'],'INTERNAL','GLOBAL',$1,'lsnADMIN')",
      [parent],
    );
    await root.query(
      "INSERT INTO adtis.admin_session(token_hash,user_id,expires_at) VALUES($1,'limited',now()+interval '15 minutes') ON CONFLICT DO NOTHING",
      ["c".repeat(64)],
    );
    await syntheticSecurity("c".repeat(64), "limited");
    const n = (await root.query("SELECT count(*) n FROM adtis.startup")).rows[0]
      .n;
    await begin(api, "limited", "c".repeat(64));
    assert.equal(
      (await api.query("SELECT identity.can('startup.create') allowed")).rows[0]
        .allowed,
      true,
    );
    await assert.rejects(
      api.query(
        "INSERT INTO adtis.startup(id,name,sector,city) VALUES($1,'Denied','Synthetic','Test')",
        [randomUUID()],
      ),
      { code: "42501" },
    );
    await api.query("ROLLBACK");
    assert.equal(
      (await root.query("SELECT count(*) n FROM adtis.startup")).rows[0].n,
      n,
    );
  });
  await check("F06-12_SESSION_SNAPSHOT", async () => {
    await begin(api);
    const s = (await api.query("SELECT identity.snapshot() s")).rows[0].s;
    assert.ok(
      s.capabilities.some((x) => x.action === "startup.analysis.create"),
    );
    await api.query("ROLLBACK");
  });

  await root.query("SET search_path=adtis,pg_catalog");
  const sa = (
    await root.query(
      "SELECT id FROM identity.assignment WHERE user_id='lsnADMIN' AND parent_id IS NULL LIMIT 1",
    )
  ).rows[0].id;
  await check("T07_DELEGATION_ELEVATION_DENIED", async () => {
    await begin(api, "limited", "c".repeat(64));
    await assert.rejects(
      api.query(
        "SELECT identity.grant_role('limited','SUPERADMIN',ARRAY['superadmin.manage'],'INTERNAL',NULL,NULL,now()+interval '1 day',$1)",
        [randomUUID()],
      ),
      { code: "42501" },
    );
    await api.query("ROLLBACK");
  });
  const company = async (index, trash = false) => {
    const id = randomUUID(),
      analysis = randomUUID();
    let prefix = String(index).padStart(9, "0");
    const digit = (n) => {
      const sum = prefix
          .split("")
          .reduce((s, d, i) => s + Number(d) * (n + 1 - i), 0),
        v = (sum * 10) % 11;
      return v === 10 ? 0 : v;
    };
    prefix += digit(9);
    prefix += digit(10);
    await root.query("BEGIN");
    try {
      await root.query(
        "INSERT INTO adtis.startup(id,name,sector,city,payload,archived_at,deleted_at) VALUES($1,$2,'Synthetic','Test',$3,NULL,NULL)",
        [
          id,
          "Synthetic " + index,
          {
            date: "2026-11-11",
            index: null,
            dimensions: [],
            flags: 0,
            initials: "SY",
            color: "blue",
          },
        ],
      );
      await root.query(
        "INSERT INTO adtis.startup_legal_identity(startup_id,document_type,document_value,created_by) VALUES($1,'CPF',$2,'lsnADMIN')",
        [id, prefix],
      );
      await root.query(
        "INSERT INTO adtis.analysis(id,startup_id,assigned_to) VALUES($1,$2,'lsnADMIN')",
        [analysis, id],
      );
      if (trash)
        await root.query(
          "UPDATE adtis.startup SET archived_at=now(),deleted_at=now(),archive_revision=1 WHERE id=$1",
          [id],
        );
      await root.query("COMMIT");
      return { id, analysis, name: "Synthetic " + index };
    } catch (e) {
      await root.query("ROLLBACK");
      throw e;
    }
  };
  const a = await company(Math.floor(Math.random() * 90000000) + 10000000),
    b = await company(Math.floor(Math.random() * 90000000) + 10000000);
  await root.query(
    "INSERT INTO adtis.app_user(id,name,role,active) VALUES('enterprise','Enterprise','USUARIO',true) ON CONFLICT DO NOTHING",
  );
  await root.query(
    "INSERT INTO identity.membership(user_id,startup_id,reference) VALUES('enterprise',$1,$1)",
    [a.id],
  );
  await root.query(
    "INSERT INTO identity.assignment(user_id,role,actions,context,scope_type,startup_id,scope_reference,parent_id,issued_by) VALUES('enterprise','GESTOR_STARTUP',ARRAY['enterprise.profile.read','enterprise.submission.read','enterprise.submission.write'],'ENTERPRISE','STARTUP',$1,$1,$2,'lsnADMIN')",
    [a.id, sa],
  );
  await root.query(
    "INSERT INTO adtis.admin_session(token_hash,user_id,expires_at) VALUES($1,'enterprise',now()+interval '15 minutes') ON CONFLICT DO NOTHING",
    ["e".repeat(64)],
  );
  await syntheticSecurity("e".repeat(64), "enterprise", "ENTERPRISE", a.id);
  await check("T06_ENTERPRISE_RLS_ISOLATION", async () => {
    await begin(api, "enterprise", "e".repeat(64));
    assert.deepEqual(
      (await api.query("SELECT id FROM adtis.startup ORDER BY id")).rows,
      [{ id: a.id }],
    );
    assert.equal((await api.query("SELECT * FROM adtis.analysis")).rowCount, 0);
    await api.query("ROLLBACK");
  });
  await check("T05_REPLAY_PERMISSION_REVALIDATION", async () => {
    await root.query(
      "UPDATE identity.assignment SET actions=ARRAY['startup.create','startup.analysis.create','evaluation.create','startup.read','evaluation.read'] WHERE user_id='limited'",
    );
    const { authorizeRoute } = await import("../server/authorization.mjs");
    await begin(api, "limited", "c".repeat(64));
    await authorizeRoute(
      api,
      "POST /api/startups",
      {},
      { id: a.id, analysisId: a.analysis },
    );
    await api.query("COMMIT");
    await root.query(
      "UPDATE identity.assignment SET actions=ARRAY['startup.read','evaluation.read'] WHERE user_id='limited'",
    );
    await begin(api, "limited", "c".repeat(64));
    await assert.rejects(
      authorizeRoute(
        api,
        "POST /api/startups",
        {},
        { id: a.id, analysisId: a.analysis },
      ),
      { code: "42501" },
    );
    await api.query("ROLLBACK");
  });
  await check("T08_CONCURRENT_ROOT_PROTECTION", async () => {
    const c1 = await target.client("app_api"),
      c2 = await target.client("app_api");
    try {
      for (let i = 0; i < 20; i++)
        await Promise.all(
          [c1, c2].map(async (c) => {
            await begin(c);
            await assert.rejects(
              c.query("SELECT identity.revoke_assignment($1,$2)", [
                sa,
                randomUUID(),
              ]),
              { code: "42501" },
            );
            await c.query("ROLLBACK");
          }),
        );
      assert.equal(
        (
          await root.query(
            "SELECT count(*)::int n FROM identity.assignment WHERE user_id='lsnADMIN' AND revoked_at IS NULL AND role='SUPERADMIN'",
          )
        ).rows[0].n,
        1,
      );
    } finally {
      await c1.end();
      await c2.end();
    }
  });
  const retained = await company(
    Math.floor(Math.random() * 90000000) + 10000000,
    true,
  );
  const q = randomUUID(),
    v = randomUUID(),
    pub = randomUUID(),
    submission = randomUUID(),
    plan = randomUUID(),
    document = randomUUID();
  await root.query(
    "INSERT INTO captacao.questionnaire(id,title,created_by) VALUES($1,'Synthetic intake','lsnADMIN')",
    [q],
  );
  await root.query(
    "INSERT INTO captacao.version(id,questionnaire_id,number,definition,state,published_at,created_by) VALUES($1,$2,1,$3,'PUBLISHED',now(),'lsnADMIN')",
    [
      v,
      q,
      {
        title: "Synthetic",
        sections: [{ id: "s1", title: "S1", questions: [] }],
      },
    ],
  );
  await root.query(
    "INSERT INTO captacao.publication(id,version_id,created_by) VALUES($1,$2,'lsnADMIN')",
    [pub, v],
  );
  await root.query(
    "INSERT INTO captacao.submission(id,publication_id,version_id,author_id,startup_id,startup_reference,state,answers) VALUES($1,$2,$3,'enterprise',$4,$4,'SUBMITTED',$5)",
    [submission, pub, v, retained.id, { original: "keep" }],
  );
  await root.query(
    "INSERT INTO workflow.plan(id,startup_id,startup_reference,title,route,reason,owner_id) VALUES($1,$2,$2,'Synthetic plan','Nutrir','Synthetic reason','lsnADMIN')",
    [plan, retained.id],
  );
  await root.query(
    "INSERT INTO workflow.document_request(id,startup_id,startup_reference,analysis_id,analysis_reference,title,reason,requested_by) VALUES($1,$2,$2,$3,$3,'Document','Synthetic reason','lsnADMIN')",
    [document, retained.id, retained.analysis],
  );
  await root.query(
    "INSERT INTO workflow.legal_hold(startup_id,startup_reference,reason_code,created_by) VALUES($1,$1,'LEGAL_ORDER','lsnADMIN')",
    [retained.id],
  );
  const snapshot = async () =>
    JSON.stringify(
      (
        await root.query(
          "SELECT jsonb_build_object('startup',(SELECT to_jsonb(s) FROM adtis.startup s WHERE id=$1),'analysis',(SELECT to_jsonb(a) FROM adtis.analysis a WHERE id=$2),'submission',(SELECT to_jsonb(s) FROM captacao.submission s WHERE id=$3),'plan',(SELECT to_jsonb(p) FROM workflow.plan p WHERE id=$4),'document',(SELECT to_jsonb(d) FROM workflow.document_request d WHERE id=$5)) s",
          [retained.id, retained.analysis, submission, plan, document],
        )
      ).rows[0].s,
    );
  await check("T04_LEGAL_HOLD_ATOMICITY", async () => {
    const before = await snapshot();
    await begin(api);
    await assert.rejects(
      api.query("SELECT adtis.permanently_delete_startup($1,$2,1,$3)", [
        retained.id,
        retained.name,
        randomUUID(),
      ]),
      { code: "23514", message: "LEGAL_HOLD" },
    );
    await api.query("ROLLBACK");
    assert.equal(await snapshot(), before);
  });
  await root.query(
    "UPDATE workflow.legal_hold SET active=false,released_at=now() WHERE startup_id=$1",
    [retained.id],
  );
  await check("T03_PURGE_PRESERVES_NEW_HISTORY", async () => {
    await begin(api);
    await api.query("SELECT adtis.permanently_delete_startup($1,$2,1,$3)", [
      retained.id,
      retained.name,
      randomUUID(),
    ]);
    await api.query("COMMIT");
    assert.equal(
      (
        await root.query("SELECT 1 FROM adtis.startup WHERE id=$1", [
          retained.id,
        ])
      ).rowCount,
      0,
    );
    const s = (
      await root.query("SELECT * FROM captacao.submission WHERE id=$1", [
        submission,
      ])
    ).rows[0];
    assert.equal(s.startup_id, null);
    assert.deepEqual(s.answers, { original: "keep" });
    assert.equal(s.triage_state, "UNLINKED");
    const d = (
      await root.query("SELECT * FROM workflow.document_request WHERE id=$1", [
        document,
      ])
    ).rows[0];
    assert.equal(d.startup_id, null);
    assert.equal(d.analysis_id, null);
    assert.equal(
      (await root.query("SELECT state FROM workflow.plan WHERE id=$1", [plan]))
        .rows[0].state,
      "UNLINKED",
    );
  });
  await check("SQL_EXACT_RETENTION_ACTION", async () => {
    await root.query(
      "UPDATE identity.assignment SET actions=ARRAY['startup.read','retention.read','retention.archive'] WHERE user_id='limited'",
    );
    await begin(api, "limited", "c".repeat(64));
    await assert.rejects(
      api.query(
        "UPDATE adtis.startup SET archived_at=now(),deleted_at=now(),archive_revision=archive_revision+1 WHERE id=$1",
        [a.id],
      ),
      { code: "42501" },
    );
    await api.query("ROLLBACK");
    await begin(api, "limited", "c".repeat(64));
    assert.equal(
      (
        await api.query(
          "UPDATE adtis.startup SET archived_at=now(),archive_revision=archive_revision+1 WHERE id=$1",
          [a.id],
        )
      ).rowCount,
      1,
    );
    await api.query("ROLLBACK");
  });
  await check("ANALYST_ASSIGNMENT_RLS", async () => {
    const uid = "analyst_" + randomUUID();
    await root.query(
      "INSERT INTO adtis.app_user(id,name,role,active) VALUES($1,'Synthetic Analyst','ANALISTA',true)",
      [uid],
    );
    await root.query(
      "INSERT INTO identity.assignment(user_id,role,actions,context,scope_type,parent_id,issued_by) VALUES($1,'ANALISTA',ARRAY['startup.read','evaluation.read'],'INTERNAL','GLOBAL',$2,'lsnADMIN')",
      [uid, sa],
    );
    await root.query(
      "INSERT INTO adtis.admin_session(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '15 minutes')",
      ["f".repeat(64), uid],
    );
    await syntheticSecurity("f".repeat(64), uid);
    await begin(api, uid, "f".repeat(64));
    assert.equal((await api.query("SELECT id FROM adtis.startup")).rowCount, 0);
    await api.query("ROLLBACK");
    await root.query("UPDATE adtis.analysis SET assigned_to=$1 WHERE id=$2", [
      uid,
      a.analysis,
    ]);
    await begin(api, uid, "f".repeat(64));
    assert.deepEqual((await api.query("SELECT id FROM adtis.startup")).rows, [
      { id: a.id },
    ]);
    assert.equal(
      (
        await api.query("SELECT id FROM adtis.analysis WHERE startup_id=$1", [
          b.id,
        ])
      ).rowCount,
      0,
    );
    await api.query("ROLLBACK");
    await root.query(
      "UPDATE adtis.analysis SET assigned_to='lsnADMIN' WHERE id=$1",
      [a.analysis],
    );
  });
} finally {
  await Promise.all([api?.end(), auth?.end(), root.end()]);
  await writeFile(
    artifactPath('ADTIS-2.0-TESTES.json'),
    JSON.stringify({ proof, results }, null, 2) + "\n",
  );
}
