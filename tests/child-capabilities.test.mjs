import test from "node:test";
import assert from "node:assert/strict";
import { routeContract } from "../server/authorization.mjs";
import { canOpenPage } from "../frontend/src/access/session-ui.js";
test("general analyst opens child diagnostics without access to global administration", () => {
  const analyst = {
    activeContext: { type: "INTERNAL" },
    capabilities: [{ context: "INTERNAL", action: "captacao.read" }],
  };
  assert.equal(canOpenPage(analyst, "diagnostico"), true);
  assert.equal(canOpenPage(analyst, "analytics"), false);
  assert.equal(
    canOpenPage(
      { ...analyst, activeContext: { type: "ENTERPRISE" } },
      "diagnostico",
    ),
    false,
  );
  assert.deepEqual(routeContract("GET /api/analytics/child-alerts"), {
    action: "captacao.read",global:true,
  });
  assert.deepEqual(routeContract("POST /api/analytics/child-alerts/a/read"), {
    action: "captacao.triage",
  });
  assert.deepEqual(routeContract("PUT /api/analytics/child-questions/q1"), {
    action: "questionnaire.manage",
  });
  assert.deepEqual(routeContract("GET /api/analytics/email/overview"), {
    action: "superadmin.manage",
  });
});
