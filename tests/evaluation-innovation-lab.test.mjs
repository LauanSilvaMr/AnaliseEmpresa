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

test("scoreChildLead pontua leads, infere vertical DISEC V1..V6 e não projeta trilha antes da N1", () => {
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
  // Meta 4: a trilha só nasce na triagem de mesa (N1); o lead não recebe trilha projetada.
  assert.equal(alta.projected_track, null);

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
  assert.equal(media.projected_track, null);
  assert.match(alta.recommended_next_step, /triagem \(Dados e N1\)/);
  assert.doesNotMatch(alta.recommended_next_step, /banca/);
});

test("vertical desconhecida vira OUT e saúde sem vertical clara vira VERIFICAR, nunca V4 por omissão", () => {
  const v = (setor, organizacao = "") => scoreChildLead({ setor, organizacao, stage: 1 }).suggested_vertical;
  assert.equal(v("Tecnologia"), "OUT");
  assert.equal(v("Agrotecnologia (agtech)", "Campo Forte"), "OUT");
  assert.equal(v("Energia e tecnologias limpas"), "OUT");
  assert.equal(v(""), "VERIFICAR", "falta de informação não é estar fora");
  assert.equal(v("Outro segmento da saúde"), "VERIFICAR");
  assert.equal(v("Saúde da pessoa idosa e longevidade"), "VERIFICAR");
  assert.equal(v("Vacinas e imunobiológicos"), "VERIFICAR");
  for (const s of ["Telessaúde e telemedicina", "Inteligência artificial em saúde", "Prontuário eletrônico e gestão em saúde", "Plataformas e aplicativos de saúde", "Healthtech e inovação em saúde"]) {
    assert.equal(v(s), "V4", s);
  }
  assert.equal(v("Dispositivos e equipamentos médicos"), "V3");
  assert.equal(v("Diagnóstico laboratorial e kits (IVD)"), "V2");
});

test("2.3: vertical vazia ou ambígua vira VERIFICAR com candidatas e versão da régua", () => {
  const lead = (setor) => scoreChildLead({ setor, organizacao: "", stage: 1 });
  for (const [entrada, vertical, candidatas] of [
    ["", "VERIFICAR", []],
    ["   ", "VERIFICAR", []],
    ["software para hospital", "VERIFICAR", ["V3", "V4"]],
    ["IA para triagem de pacientes", "V4", ["V4"]],
    ["aplicativo de telemedicina", "V4", ["V4"]],
    ["Ambiente de inovação", "OUT", []],
  ]) {
    const r = lead(entrada);
    assert.equal(r.suggested_vertical, vertical, entrada);
    assert.deepEqual(r.vertical_candidates, candidatas, entrada);
    assert.equal(r.vertical_rule_version, "2026.12.1");
  }
  assert.equal(lead("Mídia para pais").suggested_vertical, "OUT", "\\bia\\b não casa dentro de palavra");
});

test("Simulador DISEC Meta 4: escala 1–5 normalizada, trilha pelo quadrante, gap, parecer e plano 30/60/90", async () => {
  const sim = simulateDisecEvaluation({
    companyName: "NanoFarma IFA",
    vertical: "V1",
    maturity: 3.0,
    alignment: 4.0,
    readiness: 3.0,
  });
  // (n−1)/4: M=50, A=75, P=50 → 0,4·50 + 0,4·75 + 0,2·50 = 60; M<60 e A≥60 → Desenvolver.
  assert.equal(sim.weighted_score, 60);
  assert.equal(sim.score_100, 60);
  assert.equal(sim.track, "DESENVOLVER");
  assert.equal(sim.next_track, "CONVERTER");
  assert.equal(sim.gap_to_next_track, 10);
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
