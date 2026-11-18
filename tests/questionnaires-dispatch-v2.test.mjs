import test from "node:test";
import assert from "node:assert/strict";
import {
  createQuestionnaireService,
  validateDocument,
} from "../server/questionnaires.mjs";
const raw = "a".repeat(43);
test("required uploads require a linked company and route respondents to the authenticated portal", async () => {
  const id = "12345678-1234-4234-8234-123456789012";
  const schema = {
    sections: [
      {
        id: "s",
        title: "S",
        questions: [
          { id: "file", label: "Attachment", type: "upload", required: true },
        ],
      },
    ],
  };
  const dispatch = createQuestionnaireService({
    runTransaction: async (a, fn) =>
      fn({
        query: async (sql) => {
          if (sql.includes("public_form"))
            return { rows: [{ schema, title: "Upload", versionId: id }] };
          if (sql.includes("FROM v2_questionnaire WHERE"))
            return { rows: [{ id, title: "Upload", schema, revision: 1 }] };
          if (sql.includes("SELECT id FROM v2_questionnaire_version"))
            return { rows: [{ id }] };
          return { rows: [] };
        },
      }),
  });
  const args = {
    path: "/api/v2/questionnaires/" + id + "/publish",
    method: "POST",
    actor: { id: "super", permissions: ["*"] },
  };
  await assert.rejects(
    dispatch({ ...args, body: {} }),
    (e) => e.status === 422 && e.code === "PORTAL_REQUIRED",
  );
  const result = await dispatch({ ...args, body: { startupId: id } });
  assert.equal(result.status, 201);
  assert.equal(result.data.url, "/v2");
  await assert.rejects(
    dispatch({ path: "/api/v2/public/forms/" + raw, method: "GET" }),
    (e) => e.status === 403 && e.code === "PORTAL_REQUIRED",
  );
});
test("review submissions belong to questionnaire detail and omit capability hashes", async () => {
  const qid = "12345678-1234-4234-8234-123456789012";
  let params;
  const dispatch = createQuestionnaireService({
    runTransaction: async (a, fn) =>
      fn({
        query: async (sql, p) => {
          if (sql.includes("FROM v2_submission")) {
            params = p;
            return {
              rows: [
                {
                  id: "s",
                  state: "FINAL",
                  answers: { q: "A" },
                  draft_token_hash: "secret",
                },
              ],
            };
          }
          if (sql.includes("FROM v2_questionnaire WHERE"))
            return { rows: [{ id: qid, title: "Q" }] };
          return { rows: [] };
        },
      }),
  });
  const r = await dispatch({
    path: "/api/v2/questionnaires/" + qid,
    method: "GET",
    actor: {
      id: "reviewer",
      permissions: ["questionnaires.manage", "submissions.review"],
    },
  });
  assert.equal(r.data.submissions.length, 1);
  assert.deepEqual(params, [qid]);
  assert.equal(r.data.submissions[0].draft_token_hash, undefined);
  const collection = await dispatch({
    path: "/api/v2/questionnaires",
    method: "GET",
    actor: {
      id: "reviewer",
      permissions: ["questionnaires.manage", "submissions.review"],
    },
  });
  assert.equal(collection.data.submissions, undefined);
});
const form = {
  versionId: "12345678-1234-4234-8234-123456789012",
  title: "Synthetic",
  schema: {
    sections: [
      {
        id: "s",
        title: "S",
        questions: [{ id: "q", label: "Q", type: "texto", required: true }],
      },
    ],
  },
};
test("anonymous public reads run with empty actor; actor in body is ignored", async () => {
  let actor;
  const dispatch = createQuestionnaireService({
    runTransaction: async (a, fn) => {
      actor = a;
      return fn({ query: async () => ({ rows: [form] }) });
    },
  });
  const result = await dispatch({
    path: "/api/v2/public/forms/" + raw,
    method: "GET",
    body: { actor: { id: "lsnADMIN" } },
    actor: { id: "lsnADMIN" },
  });
  assert.deepEqual(actor, { id: "" });
  assert.deepEqual(result, { status: 200, data: form });
});
test("public drafts hash capabilities; final requires draft; malformed answers rejected before save", async () => {
  const queries = [];
  const dispatch = createQuestionnaireService({
    runTransaction: async (a, fn) =>
      fn({
        query: async (sql, params) => {
          queries.push([sql, params]);
          return sql.includes("public_form")
            ? { rows: [form] }
            : { rows: [{ data: { id: "draft", state: "DRAFT" } }] };
        },
      }),
  });
  const r = await dispatch({
    path: "/api/v2/public/forms/" + raw + "/draft",
    method: "POST",
    body: { answers: { q: "answer" } },
  });
  assert.match(r.data.draftToken, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(queries[1][1][0].length, 64);
  assert.notEqual(queries[1][1][1], r.data.draftToken);
  await assert.rejects(
    dispatch({
      path: "/api/v2/public/forms/" + raw + "/submit",
      method: "POST",
      body: { answers: { q: "a" } },
    }),
    (e) => e.code === "DRAFT_TOKEN_REQUIRED",
  );
  const before = queries.filter((q) => q[0].includes("public_save")).length;
  await assert.rejects(
    dispatch({
      path: "/api/v2/public/forms/" + raw + "/draft",
      method: "POST",
      body: { answers: { q: 42 } },
    }),
    /q/,
  );
  assert.equal(
    queries.filter((q) => q[0].includes("public_save")).length,
    before,
  );
});
test("portal denies absent identity and unrelated company before querying private rows", async () => {
  const queries = [];
  const dispatch = createQuestionnaireService({
    runTransaction: async (a, fn) =>
      fn({
        query: async (sql) => {
          queries.push(sql);
          return { rows: [{ allowed: false }] };
        },
      }),
  });
  await assert.rejects(
    dispatch({ path: "/api/v2/portal/companies", method: "GET" }),
    (e) => e.status === 401,
  );
  await assert.rejects(
    dispatch({
      path: "/api/v2/portal/companies/12345678-1234-4234-8234-123456789012/documents",
      method: "GET",
      actor: { id: "synthetic", permissions: ["portal.read"] },
    }),
    (e) => e.status === 404,
  );
  assert.equal(queries.length, 1);
  assert.match(queries[0], /v2_can_access_startup/);
});
test("documents validate path, MIME signatures, strict base64 and size", () => {
  const data = {
    name: "synthetic.txt",
    mimeType: "text/plain",
    contentBase64: Buffer.from("hello").toString("base64"),
  };
  assert.equal(validateDocument(data).toString(), "hello");
  for (const patch of [
    { name: "../x" },
    { mimeType: "image/png" },
    { contentBase64: "***" },
    { mimeType: "text/html" },
    { contentBase64: Buffer.alloc(5242881, 65).toString("base64") },
  ])
    assert.throws(() => validateDocument({ ...data, ...patch }));
});
