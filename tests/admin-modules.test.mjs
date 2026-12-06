import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { build } from "esbuild";
import { createRequire } from "node:module";
const entry = "web-analytics/src/modules/admin/index.ts";
const cases = {
  audit: ["Histórico de auditoria"],
  health: ["Saúde operacional", "Motor Go"],
  institution: ["Configuração institucional"],
  approvals: ["Registrar Solicitação", "Fila de Dupla Aprovação"],
  reports: ["Aplicar filtros", "Relatórios DISEC"],
  mailboxes: ["Situação do pedido", "Nenhuma ação cria caixa postal"],
  client_portals: ["Criar Novo Painel", "Criar Painel do Cliente", "PUBLIC"],
  email_center: ["Identidade", "Editor de Templates", "Pré-visualizar"],
  bulk_import: ["Pré-validar linhas", "Importar válidas para Triagem"],
  integrations: ["Senha para alterar integrações"],
  scheduler: ["Executar Todas Agora", "Histórico Auditável"],
  sla_benchmark: ["Gargalos Operacionais", "Benchmarking Agregado"],
  webhooks: ["Cadastrar Webhook", "Últimas Entregas"],
  inspect: ["Metodologias DISEC", "Indicadores de Cadastro"],
};
test("every administrative destination loads and renders its own actions without either legacy dispatcher", async () => {
  assert.ok(existsSync(entry), "independent admin page loader registry exists");
  const result = await build({
    stdin: {
      contents: `import React from 'react'; import {renderToStaticMarkup} from 'react-dom/server'; import {ADMIN_PAGE_LOADERS} from './${entry}'; export async function render(){const out={};for(const [id,loader] of Object.entries(ADMIN_PAGE_LOADERS)){const {default:Page}=await loader();out[id]=renderToStaticMarkup(React.createElement(Page,{session:{activeContext:{type:'INTERNAL'},capabilities:[{action:'superadmin.manage',context:'INTERNAL',scope:{type:'GLOBAL'}}]},reportCompanyId:null}));}return out}`,
      resolveDir: process.cwd(),
    },
    bundle: true,
    platform: "node",
    format: "cjs",
    write: false,
    logLevel: "silent",
  });
  const module = { exports: {} };
  new Function("require", "module", "exports", result.outputFiles[0].text)(
    createRequire(import.meta.url),
    module,
    module.exports,
  );
  const pages = await module.exports.render();
  assert.deepEqual(Object.keys(pages).sort(), Object.keys(cases).sort());
  for (const [id, labels] of Object.entries(cases))
    for (const label of labels)
      assert.ok(pages[id].includes(label), `${id} preserves ${label}`);
  const split = await build({
    entryPoints: [entry],
    bundle: true,
    platform: "browser",
    format: "esm",
    splitting: true,
    outdir: "/tmp/admin-modules-test",
    write: false,
    metafile: true,
    logLevel: "silent",
  });
  const inputs = Object.keys(split.metafile.inputs).join("\n");
  assert.doesNotMatch(
    inputs,
    /AdminGovernanceHub|NativeAdminAreas|UnifiedDashboard16|ChildDiagnosticHub/,
  );
  assert.ok(
    Object.keys(split.metafile.outputs).filter((p) => p.includes("Page-"))
      .length >= 14,
    "fourteen page chunks are independent",
  );
  assert.doesNotMatch(
    pages.webhooks,
    /signing_secret/,
    "a new webhook page never renders the full signing secret",
  );
});

async function loadTypescript(path) {
  const result = await build({
    entryPoints: [path],
    bundle: true,
    platform: "node",
    format: "cjs",
    write: false,
    logLevel: "silent",
  });
  const module = { exports: {} };
  new Function("require", "module", "exports", result.outputFiles[0].text)(
    createRequire(import.meta.url),
    module,
    module.exports,
  );
  return module.exports;
}
test("audit filters preserve original events, apply Fortaleza date boundaries and retain readable technical codes", async () => {
  const { filterAuditEvents, auditEventLabel } = await loadTypescript(
    "web-analytics/src/modules/admin/audit-model.ts",
  );
  const items = [
    {
      id: 1,
      actor_name: "Maria",
      action: "ACCOUNT_EDITED",
      source: "SECURITY",
      created_at: "2026-12-04T02:59:59Z",
    },
    {
      id: 2,
      actor_name: "Maria",
      action: "ACCOUNT_EDITED",
      source: "SECURITY",
      created_at: "2026-12-04T03:00:00Z",
    },
  ];
  const filters = {
    user: "maria",
    event: "ACCOUNT_EDITED",
    source: "SECURITY",
    since: "2026-12-04",
    until: "2026-12-04",
  };
  assert.deepEqual(filterAuditEvents(items, filters), [items[1]]);
  assert.equal(items.length, 2);
  assert.equal(auditEventLabel("LOGIN_SUCCEEDED"), "Autenticação bem-sucedida");
  assert.equal(auditEventLabel("REQUEST_DENIED"), "Requisição negada");
  assert.equal(auditEventLabel("FUTURE_EVENT"), "future event");
});
test("CSV file/paste mappings preserve defaults, quoted fields and reject truncation or invalid quotes", async () => {
  const { parseCsvRows } = await loadTypescript(
    "web-analytics/src/modules/admin/csv.ts",
  );
  const [row] = parseCsvRows(
    '\ufeffNome;Setor;Cidade;TipoDoc;Documento;Responsavel;Email;Estagio\r\n"Empresa; com aspas ""duplas""";Tecnologia;Fortaleza;cnpj;123;Maria;test@example.invalid;Operacao',
  );
  assert.equal(row.name, 'Empresa; com aspas "duplas"');
  assert.equal(row.documentType, "CNPJ");
  assert.equal(row.email, "test@example.invalid");
  assert.equal(parseCsvRows("Empresa")[0].city, "Fortaleza");
  assert.throws(
    () => parseCsvRows(Array(51).fill("Empresa").join("\n")),
    /50 registros/,
  );
  assert.throws(() => parseCsvRows('"Empresa'), /sem fechamento/);
});
test("technical diagnostics omit nested secrets while retaining facts and enforce global action scopes", async () => {
  const { diagnosticJson, canAdminAction } = await loadTypescript(
    "web-analytics/src/modules/admin/shared.tsx",
  );
  assert.deepEqual(
    JSON.parse(
      diagnosticJson({
        safe: 5,
        nested: {
          apiKey: "private",
          accessToken: "private",
          password: "private",
          count: 0,
        },
      }),
    ),
    { safe: 5, nested: { count: 0 } },
  );
  const capability = {
    action: "account.review",
    context: "INTERNAL",
    scope: { type: "GLOBAL" },
  };
  assert.equal(
    canAdminAction(
      { activeContext: { type: "INTERNAL" }, capabilities: [capability] },
      "account.review",
    ),
    true,
  );
  assert.equal(
    canAdminAction(
      { activeContext: { type: "ENTERPRISE" }, capabilities: [capability] },
      "account.review",
    ),
    false,
  );
  assert.equal(
    canAdminAction(
      {
        activeContext: { type: "INTERNAL" },
        capabilities: [{ ...capability, scope: { type: "STARTUP" } }],
      },
      "account.review",
    ),
    false,
  );
});
test("retired standalone administration redirects to canonical routes and preserves only pure helper compatibility", async () => {
  const { legacyAdminDestination } =
    await import("../frontend/src/admin/admin-redirect.js");
  assert.equal(
    legacyAdminDestination(
      "?area=reports&empresa=00000000-0000-4000-8000-000000000001",
    ),
    "/#relatorios-oficiais?empresa=00000000-0000-4000-8000-000000000001",
  );
  assert.equal(
    legacyAdminDestination("?area=filho"),
    "/#diagnostico-empresarial",
  );
  assert.equal(legacyAdminDestination("?area=methods"), "/#metodologia-disec");
  assert.doesNotMatch(
    readFileSync("frontend/pages/administracao-avancada.html", "utf8"),
    /data-tab|id="content"|admin\/admin.js/,
  );
  assert.doesNotMatch(
    readFileSync("frontend/src/admin/admin.js", "utf8"),
    /render|fetch\(|document\./,
  );
  for (const path of [
    "web-analytics/src/components/AdminGovernanceHub.tsx",
    "web-analytics/src/components/NativeAdminAreas.tsx",
  ])
    assert.equal(existsSync(path), false);
});
