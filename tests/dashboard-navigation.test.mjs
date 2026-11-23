import test from "node:test";
import assert from "node:assert/strict";
import { buildDashboardNavigation } from "../shared/dashboard-navigation.mjs";

const actions = new Set([
  "reports.read","ranking.read","startup.read","evaluation.read",
  "workflow.read","document.read","account.read","questionnaire.manage",
  "retention.read","criteria.manage","audit.read","environment.read",
  "captacao.read"
]);
const canAction = name => actions.has(name);
const canOpenPage = (_,page) => !["supervision"].includes(page);

test("os cinco dashboards aprovados são as primeiras opções e não apagam módulos existentes", () => {
  const groups = buildDashboardNavigation({
    canAction, canOpenPage, hasCapabilities: true, profile: "ADMIN", session:{}
  });
  assert.deepEqual(groups[0], ["DASHBOARDS", ["overview","analyses","people","acompanhamento","ranking"]]);
  const visible = groups.flatMap(([,pages])=>pages);
  for(const old of ["startups","triage","pending","documents","reports","campaigns","data","criteria","audit","settings"])
    assert.ok(visible.includes(old), "módulo operacional perdido: " + old);
  assert.equal(new Set(visible).size, visible.length);
});

test("rotas sem permissão não aparecem e contexto empresarial não mostra dashboards internos", () => {
  const groups = buildDashboardNavigation({
    canAction: () => false,
    canOpenPage: () => false,
    hasCapabilities: true, profile: "ANALISTA", session:{activeContext:{type:"ENTERPRISE"}}
  });
  assert.deepEqual(groups, []);
});

test("prévia legada continua com navegação existente e sem gestão privilegiada automática", () => {
  const groups = buildDashboardNavigation({
    canAction, canOpenPage, hasCapabilities: false, profile: "ANALISTA", session:{}
  });
  const visible = groups.flatMap(([,pages])=>pages);
  assert.ok(visible.includes("overview"));
  assert.ok(visible.includes("ranking"));
  assert.ok(visible.includes("startups"));
  assert.equal(visible.includes("people"), false);
  assert.equal(visible.includes("campaigns"), false);
});
