import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import {
  createAnalyticsHandler,
  scoreChildLead,
  simulateDisecEvaluation,
} from "../server/analytics/bundle.mjs";
import { routeContract } from "../server/authorization.mjs";

function makeReq({ method = "GET", url = "/", body = null } = {}) {
  const req = new EventEmitter();
  req.method = method;
  req.url = url;
  req.headers = { "content-type": "application/json" };
  req.socket = { remoteAddress: "127.0.0.1" };
  req.adtisParsedBody = body;
  return req;
}

function makeRes() {
  let statusCode = 200;
  let body = "";
  return {
    writeHead(code) {
      statusCode = code;
    },
    end(chunk = "") {
      body += chunk;
    },
    get statusCode() {
      return statusCode;
    },
    json() {
      return body ? JSON.parse(body) : null;
    },
  };
}

test("Contratos de autorização cobrem workbench DISEC, simulador e conversão 1-clique", () => {
  assert.deepEqual(routeContract("POST /api/filho/convert-to-startup"), {
    action: "startup.analysis.create",
    childConversion: true,
  });
  assert.deepEqual(routeContract("GET /api/analytics/evaluation/workbench"), {
    action: "superadmin.manage",
  });
  assert.deepEqual(routeContract("POST /api/analytics/evaluation/simulate"), {
    action: "superadmin.manage",
  });
});

test("scoreChildLead pontua leads, infere vertical DISEC V1..V6 e projeta trilha", () => {
  const alta = scoreChildLead({
    instance_id: "adtis-filho-web",
    person_id: "a1000000-0000-4000-8000-000000000001",
    organizacao: "BioKit Diagnóstico IVD Ltda",
    setor: "Reativos e Kits de Diagnóstico",
    stage: 5,
    percentual: 90,
    active_seconds: 240,
    requested_contact: true,
  });
  assert.ok(alta.lead_score >= 90);
  assert.equal(alta.priority, "ALTA");
  assert.equal(alta.suggested_vertical, "V2");
  assert.equal(alta.projected_track, "CONVERTER");

  const media = scoreChildLead({
    organizacao: "Instituto Território Social",
    setor: "Inovação Social",
    stage: 3,
    percentual: 52,
    active_seconds: 90,
    email: "contato@social.org.br",
  });
  assert.equal(media.priority, "MEDIA");
  assert.equal(media.suggested_vertical, "V5");
  assert.equal(media.projected_track, "CONECTAR");
});

test("Simulador DISEC calcula pesos 40/40/20, gap para próxima trilha, parecer técnico e plano 30/60/90", async () => {
  const sim = simulateDisecEvaluation({
    companyName: "NanoFarma IFA",
    vertical: "V1",
    maturity: 4.0,
    alignment: 3.5,
    readiness: 3.0,
  });
  // 4.0*0.4 + 3.5*0.4 + 3.0*0.2 = 1.6 + 1.4 + 0.6 = 3.6
  assert.equal(sim.weighted_score, 3.6);
  assert.equal(sim.score_100, 72);
  assert.equal(sim.track, "DESENVOLVER");
  assert.equal(sim.next_track, "CONVERTER");
  assert.equal(sim.gap_to_next_track, 0.4);
  assert.equal(sim.action_plan_30_60_90.length, 3);
  assert.match(sim.executive_opinion, /NanoFarma IFA/);

  const analytics = createAnalyticsHandler({});
  const actor = { id: "lsnADMIN", login: "superadmin@adtis.gov.br", role: "ADMIN" };
  try {
    const res = makeRes();
    await analytics.handleProtectedAnalytics({
      path: "/api/analytics/evaluation/simulate",
      req: makeReq({
        method: "POST",
        url: "/api/analytics/evaluation/simulate",
        body: { companyName: "BioSaúde Digital", vertical: "V4", maturity: 4.5, alignment: 4.2, readiness: 4.0 },
      }),
      res,
      actor,
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().simulation.track, "CONVERTER");
  } finally {
    await analytics.close();
  }
});
