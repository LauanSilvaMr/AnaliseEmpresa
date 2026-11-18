import test from "node:test";
import assert from "node:assert/strict";
import pg from "pg";
import { randomBytes, randomUUID } from "node:crypto";
import { connection } from "../server/config.mjs";
import { connectTestAdmin } from "./helpers/isolated-database.mjs";
import { migrate } from "../scripts/migrate.mjs";
import { createQuestionnaireService } from "../server/questionnaires.mjs";
test("V2 immutable versions, public replay, expiration and company RLS in disposable cluster", async () => {
  const root = await connectTestAdmin();
  const dbName = "adtis_capture_" + randomUUID().replaceAll("-", "");
  let db;
  try {
    await root.query(`CREATE DATABASE "${dbName}"`);
    db = new pg.Client({ ...connection(true), database: dbName });
    await db.connect();
    await migrate(db, {
      appPassword: randomBytes(32).toString("hex"),
      authPassword: randomBytes(32).toString("hex"),
    });
    const sid = randomUUID(),
      other = randomUUID();
    await db.query("SET search_path=adtis,pg_catalog");
    await db.query(
      "INSERT INTO app_user(id,name,role) VALUES('capture_super','Synthetic super','ADMIN'),('capture_manager','Synthetic manager','USUARIO')",
    );
    await db.query(
      "INSERT INTO v2_account(user_id,access_role,permissions) VALUES('capture_super','SUPERADMIN','[\"*\"]'),('capture_manager','MANAGER','[\"portal.read\",\"portal.write\",\"questionnaires.submit\"]')",
    );
    await db.query(
      "INSERT INTO startup(id,name,sector,city) VALUES($1,'Synthetic own','TI','City'),($2,'Synthetic other','TI','City')",
      [sid, other],
    );
    await db.query(
      "INSERT INTO v2_membership VALUES('capture_manager',$1,true)",
      [sid],
    );
    const dispatch = createQuestionnaireService({
      runTransaction: async (actor, fn) => {
        await db.query("BEGIN");
        try {
          await db.query("SET LOCAL ROLE app_api");
          await db.query("SELECT set_config('adtis.actor_id',$1,true)", [
            actor.id,
          ]);
          const r = await fn(db);
          await db.query("COMMIT");
          return r;
        } catch (e) {
          await db.query("ROLLBACK");
          throw e;
        }
      },
    });
    const superactor = { id: "capture_super", permissions: ["*"] },
      manager = {
        id: "capture_manager",
        permissions: ["portal.read", "portal.write", "questionnaires.submit"],
      };
    const call = (path, method = "GET", body = {}, actor = superactor) =>
      dispatch({
        path: "/api/v2" + path,
        method,
        body,
        actor,
        requestId: randomUUID(),
      });
    const schema = {
      sections: [
        {
          id: "s",
          title: "S",
          questions: [{ id: "q", label: "Q", type: "texto", required: true }],
        },
      ],
    };
    const created = await call("/questionnaires", "POST", {
      title: "Capture",
      schema,
    });
    const published = await call(
      "/questionnaires/" + created.data.id + "/publish",
      "POST",
      { startupId: sid },
    );
    await assert.rejects(
      call("/questionnaires/" + created.data.id, "PUT", {
        title: "Stale",
        schema,
        revision: 0,
      }),
      (e) => e.code === "REVISION_CONFLICT",
    );
    await call("/questionnaires/" + created.data.id, "PUT", {
      title: "Changed",
      schema,
      revision: 1,
    });
    assert.equal(
      (await call("/public/forms/" + published.data.token)).data.title,
      "Capture",
    );
    const draft = await call(
      "/public/forms/" + published.data.token + "/draft",
      "POST",
      { answers: { q: "Answer" } },
      null,
    );
    const final = await call(
      "/public/forms/" + published.data.token + "/submit",
      "POST",
      { answers: { q: "Answer" }, draftToken: draft.data.draftToken },
      null,
    );
    const replay = await call(
      "/public/forms/" + published.data.token + "/submit",
      "POST",
      { answers: { q: "Answer" }, draftToken: draft.data.draftToken },
      null,
    );
    assert.equal(final.data.id, replay.data.id);
    await assert.rejects(
      call(
        "/public/forms/" + published.data.token + "/submit",
        "POST",
        { answers: { q: "Changed" }, draftToken: draft.data.draftToken },
        null,
      ),
      (e) => e.code === "23514",
    );
    const companies = await call("/portal/companies", "GET", {}, manager);
    assert.deepEqual(
      companies.data.companies.map((c) => c.id),
      [sid],
    );
    await assert.rejects(
      call("/portal/companies/" + other + "/documents", "GET", {}, manager),
      (e) => e.status === 404,
    );
    const own = "/portal/companies/" + sid;
    await call(
      own + "/profile",
      "PATCH",
      { profile: { description: "Synthetic description" } },
      manager,
    );
    assert.equal(
      (await call(own, "GET", {}, manager)).data.profile.description,
      "Synthetic description",
    );
    assert.deepEqual((await call(own, "GET", {}, manager)).data.results, []);
    const contentBase64 = Buffer.from("Synthetic private document").toString(
      "base64",
    );
    const document = await call(
      own + "/documents",
      "POST",
      { name: "synthetic.txt", mimeType: "text/plain", contentBase64 },
      manager,
    );
    const downloaded = await call(
      own + "/documents/" + document.data.id + "/content",
      "GET",
      {},
      manager,
    );
    assert.equal(downloaded.data.contentBase64, contentBase64);
    assert.equal(downloaded.headers["Cache-Control"], "no-store");
    await assert.rejects(
      call(
        "/portal/companies/" +
          other +
          "/documents/" +
          document.data.id +
          "/content",
        "GET",
        {},
        manager,
      ),
      (e) => e.status === 404,
    );
    assert.equal(
      (await call(own + "/documents", "GET", {}, manager)).data.documents
        .length,
      1,
    );
    const request = await call(
      own + "/requests",
      "POST",
      { subject: "Synthetic request", message: "Synthetic message" },
      manager,
    );
    await assert.rejects(
      call(
        own + "/requests",
        "PATCH",
        { id: request.data.id, status: "RESOLVED" },
        manager,
      ),
      (e) => e.status === 403,
    );
    await call(own + "/requests", "PATCH", {
      id: request.data.id,
      status: "RESOLVED",
      response: "Synthetic response",
    });
    assert.equal(
      (await call(own + "/requests", "GET", {}, manager)).data.requests[0]
        .status,
      "RESOLVED",
    );
    const forms = await call("/portal/forms", "GET", {}, manager);
    assert.equal(forms.data.forms[0].versionId, published.data.versionId);
    const portalDraft = await call(
      own + "/submissions",
      "POST",
      { versionId: published.data.versionId, answers: { q: "Portal answer" } },
      manager,
    );
    const finalized = await call(
      own + "/submissions/" + portalDraft.data.id + "/submit",
      "POST",
      {},
      manager,
    );
    assert.equal(finalized.data.state, "FINAL");
    const portalReplay = await call(
      own + "/submissions/" + portalDraft.data.id + "/submit",
      "POST",
      {},
      manager,
    );
    assert.equal(portalReplay.data.id, finalized.data.id);
    const submitted = (await call(own + "/submissions", "GET", {}, manager))
      .data.submissions;
    assert.equal(submitted.length, 2);
    assert.ok(submitted.every((s) => !Object.hasOwn(s, "draft_token_hash")));
    const uploadSchema = {
      sections: [
        {
          id: "uploads",
          title: "Documents",
          questions: [
            {
              id: "file",
              label: "Private document",
              type: "upload",
              required: true,
            },
          ],
        },
      ],
    };
    const uploadQuestionnaire = await call("/questionnaires", "POST", {
      title: "Private upload",
      schema: uploadSchema,
    });
    const uploadPath =
      "/questionnaires/" + uploadQuestionnaire.data.id + "/publish";
    await assert.rejects(
      call(uploadPath, "POST", {}),
      (e) => e.status === 422 && e.code === "PORTAL_REQUIRED",
    );
    const uploadPublication = await call(uploadPath, "POST", {
      startupId: sid,
    });
    assert.equal(uploadPublication.data.url, "/v2");
    await assert.rejects(
      call("/public/forms/" + uploadPublication.data.token, "GET", {}, null),
      (e) => e.status === 403 && e.code === "PORTAL_REQUIRED",
    );
    const uploadDraft = await call(
      own + "/submissions",
      "POST",
      {
        versionId: uploadPublication.data.versionId,
        answers: { file: document.data.id },
      },
      manager,
    );
    assert.equal(
      (
        await call(
          own + "/submissions/" + uploadDraft.data.id + "/submit",
          "POST",
          {},
          manager,
        )
      ).data.state,
      "FINAL",
    );
    await assert.rejects(
      db.query(
        "UPDATE v2_questionnaire_version SET title='tamper' WHERE id=$1",
        [published.data.versionId],
      ),
      (e) => e.code === "23514",
    );
    await assert.rejects(
      db.query("UPDATE v2_submission SET answers='{}' WHERE id=$1", [
        final.data.id,
      ]),
      (e) => e.code === "23514",
    );
    await call("/questionnaires/" + created.data.id + "/publish", "POST", {
      closePublicationId: published.data.id,
    });
    await assert.rejects(
      call("/public/forms/" + published.data.token),
      (e) => e.status === 404,
    );
  } finally {
    await db?.end();
    await root.query(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
    await root.end();
  }
});
