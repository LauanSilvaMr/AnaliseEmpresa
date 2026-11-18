import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { chromium } from "playwright";
import { connection } from "../server/config.mjs";
import { connectTestAdmin } from "./helpers/isolated-database.mjs";
import { provisionAdmin } from "../scripts/provision-admin.mjs";
import { totp } from "../server/totp.mjs";

// A temporary database is insufficient: this guard verifies the disposable cluster.
const root = await connectTestAdmin();
const dbName = "adtis_v2_browser_" + randomUUID().replaceAll("-", "");
const files = await mkdtemp(join(tmpdir(), "adtis-v2-browser-"));
const artifacts = "/tmp/adtis-v2-browser-artifacts";
const password = "Synthetic-only-" + randomBytes(18).toString("hex");
let server, browser, db, pool, closeAuthPool;
try {
  await root.query(`CREATE DATABASE "${dbName}"`);
  Object.assign(process.env, {
    DB_NAME: dbName,
    NODE_ENV: "test",
    AUTH_MODE: "demo",
    ADTIS_V2_ENABLED: "true",
    IDENTITY_MFA_KEY: randomBytes(32).toString("hex"),
    ADTIS_MAIL_DIRECTORY: join(files, "mail"),
    ADTIS_PRIVATE_STORAGE: join(files, "documents"),
  });
  for (const script of ["scripts/migrate.mjs", "scripts/seed.mjs"]) {
    execFileSync(process.execPath, [script], {
      env: process.env,
      stdio: "pipe",
    });
  }
  db = new pg.Client(connection(true));
  await db.connect();
  await provisionAdmin(db, password);
  await db.query(`INSERT INTO adtis.v2_account(user_id,access_role,permissions,email)
    SELECT id,'SUPERADMIN','["*"]'::jsonb,id||'@example.test'
    FROM adtis.app_user WHERE id IN ('marina','lsnADMIN')
    ON CONFLICT(user_id) DO UPDATE SET access_role='SUPERADMIN',permissions='["*"]'::jsonb,active=true`);
  const { createApp } = await import("../server/app.mjs");
  ({ pool } = await import("../server/repository.mjs"));
  ({ closeAuthPool } = await import("../server/auth.mjs"));
  server = createApp({
    frontendDirectory:
      process.env.ADTIS_TEST_FRONTEND_DIRECTORY ||
      fileURLToPath(new URL("../dist", import.meta.url)),
    allowTestProfiles: true,
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  process.env.APP_ORIGIN = base;
  browser = await chromium.launch({
    ...(process.env.CHROMIUM_PATH
      ? { executablePath: process.env.CHROMIUM_PATH }
      : {}),
    headless: true,
    args: ["--no-sandbox"],
  });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const errors = [];
  context.on("page", (watched) =>
    watched.on("pageerror", (error) => errors.push(error.message)),
  );
  page.on("pageerror", (error) => errors.push(error.message));
  async function request(path, body, method = "POST", client = page.request) {
    const response = await client.fetch(base + path, {
      method,
      headers: { Origin: base, "Idempotency-Key": randomUUID() },
      ...(body === undefined ? {} : { data: body }),
    });
    const data = await response.json();
    assert.ok(
      response.ok(),
      `${method} ${path}: ${response.status()} ${JSON.stringify(data)}`,
    );
    return data;
  }
  async function mutation(path, action) {
    const response = page.waitForResponse(
      (response) =>
        response.url().includes(path) &&
        ["POST", "PUT", "PATCH"].includes(response.request().method()),
    );
    await action();
    const result = await response;
    const data = await result.json();
    assert.ok(
      result.ok(),
      `${path}: ${result.status()} ${JSON.stringify(data)}`,
    );
    return data;
  }
  await request("/api/demo/session", { profile: "ADMIN" });
  const company = await request("/api/startups", {
    name: "Empresa navegador ADTIS V2",
    city: "Fortaleza",
    sector: "Medtech",
    documentType: "CPF",
    document: "52998224725",
  });
  assert.ok(company.id);
  await page.goto(base + "/v2");
  await page
    .getByRole("heading", { name: "Portal da empresa", exact: true })
    .waitFor();
  const navigation = page.getByRole("navigation", {
    name: "Módulos ADTIS 2.0",
  });

  // The question and section are authored through the visual editor, without JSON.
  await navigation
    .getByRole("button", { name: "Questionários", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Novo questionário", exact: true })
    .click();
  await page
    .getByLabel("Título do questionário", { exact: true })
    .fill("Captação navegador V2");
  await page
    .getByLabel("Título da seção", { exact: true })
    .fill("Identificação empresarial");
  await page
    .getByRole("button", { name: "Adicionar pergunta", exact: true })
    .click();
  await page
    .getByLabel("Pergunta", { exact: true })
    .fill("Nome do responsável");
  await page.getByLabel("Resposta obrigatória", { exact: true }).check();
  await page
    .getByLabel("ID da empresa vinculada (opcional)", { exact: true })
    .fill(company.id);
  const questionnaire = await mutation("/api/v2/questionnaires", () =>
    page.getByRole("button", { name: "Salvar rascunho", exact: true }).click(),
  );
  assert.ok(questionnaire.id);
  const publication = await mutation(
    `/api/v2/questionnaires/${questionnaire.id}/publish`,
    () =>
      page
        .getByRole("button", { name: "Publicar versão", exact: true })
        .click(),
  );
  assert.ok(publication.token);
  await page
    .getByRole("link", { name: "Abrir formulário público", exact: true })
    .waitFor();

  // An independent browser context has no administrator or company cookies.
  const anonymous = await browser.newContext();
  const publicPage = await anonymous.newPage();
  publicPage.on("pageerror", (error) => errors.push(error.message));
  await publicPage.goto(base + "/v2/public/forms/" + publication.token);
  await publicPage
    .getByLabel("Nome do responsável *", { exact: true })
    .fill("Responsável sintético");
  await publicPage
    .getByRole("button", { name: "Salvar rascunho", exact: true })
    .click();
  await publicPage
    .getByText("Rascunho salvo nesta sessão.", { exact: true })
    .waitFor();
  await publicPage
    .getByRole("button", { name: "Enviar respostas", exact: true })
    .click();
  await publicPage
    .getByText("Respostas enviadas. Obrigado pela participação.", {
      exact: true,
    })
    .waitFor();
  assert.equal(
    await publicPage
      .getByRole("button", { name: "Enviar respostas", exact: true })
      .count(),
    0,
  );
  await anonymous.close();

  // Account scope and permissions are entered through user-facing controls.
  await navigation
    .getByRole("button", { name: "Contas e permissões", exact: true })
    .click();
  await page.getByLabel("Nome", { exact: true }).fill("Gestora navegador V2");
  await page.getByLabel("Usuário", { exact: true }).fill("gestora.browser.v2");
  await page
    .getByLabel("E-mail", { exact: true })
    .fill("gestora.browser@example.test");
  await page.getByLabel("Papel", { exact: true }).selectOption("MANAGER");
  await page
    .getByLabel("Empresas vinculadas (IDs separados por vírgula)", {
      exact: true,
    })
    .fill(company.id);
  for (const permission of [
    "portal.read",
    "portal.write",
    "questionnaires.submit",
  ])
    await page.getByLabel(permission, { exact: true }).check();
  await mutation("/api/v2/accounts", () =>
    page.getByRole("button", { name: "Salvar conta", exact: true }).click(),
  );
  await page.getByRole("button", { name: /Gestora navegador V2/ }).click();
  await mutation("/api/v2/invitations", () =>
    page.getByRole("button", { name: "Enviar convite", exact: true }).click(),
  );
  await page
    .getByText("Convite adicionado à fila de e-mail.", { exact: true })
    .waitFor();
  await navigation
    .getByRole("button", { name: "Caixa de e-mails", exact: true })
    .click();
  await page
    .getByRole("heading", { name: "Convite ADTIS", exact: true })
    .waitFor();
  await page
    .getByText("Para: gestora.browser@example.test", { exact: true })
    .waitFor();
  const invitation = (await page.locator(".v2-list").innerText()).match(
    /https?:\/\/\S+\/v2\/accept-invitation\?token=[a-f0-9]+/,
  );
  assert.ok(invitation, "Convite contém URL funcional da aplicação.");

  // Accept the invitation and then authenticate in a company-only session.
  const enterprise = await browser.newContext({
    viewport: { width: 1280, height: 900 },
  });
  const enterprisePage = await enterprise.newPage();
  enterprisePage.on("pageerror", (error) => errors.push(error.message));
  await enterprisePage.goto(invitation[0]);
  await enterprisePage
    .getByLabel("Nova senha (mínimo 12 caracteres)", { exact: true })
    .fill(password);
  await enterprisePage
    .getByRole("button", { name: "Confirmar", exact: true })
    .click();
  await enterprisePage
    .getByText("Senha definida. Entre com sua conta.", { exact: true })
    .waitFor();
  await enterprisePage
    .getByRole("link", { name: "Voltar ao acesso", exact: true })
    .click();
  await enterprisePage
    .getByLabel("Usuário", { exact: true })
    .fill("gestora.browser.v2");
  await enterprisePage.getByLabel("Senha", { exact: true }).fill(password);
  await enterprisePage
    .getByRole("button", { name: "Entrar", exact: true })
    .click();
  await enterprisePage
    .getByRole("heading", { name: "Portal da empresa", exact: true })
    .waitFor();
  assert.equal(
    await enterprisePage
      .getByRole("button", { name: "Contas e permissões", exact: true })
      .count(),
    0,
  );
  assert.equal(
    await enterprisePage
      .getByRole("button", { name: "Ranking interno", exact: true })
      .count(),
    0,
  );
  await enterprisePage
    .getByLabel("Empresa", { exact: true })
    .selectOption(company.id);
  await enterprisePage
    .getByLabel("Site", { exact: true })
    .fill("https://empresa.example.test");
  await enterprisePage
    .getByRole("button", { name: "Salvar perfil", exact: true })
    .click();
  await enterprisePage
    .getByText("Perfil atualizado.", { exact: true })
    .waitFor();
  await enterprisePage
    .getByRole("button", { name: "Formulários", exact: true })
    .click();
  await enterprisePage
    .getByLabel("Formulário disponível", { exact: true })
    .selectOption(publication.versionId);
  await enterprisePage
    .getByLabel("Nome do responsável *", { exact: true })
    .fill("Gestora da empresa");
  await enterprisePage
    .getByRole("button", { name: "Salvar rascunho", exact: true })
    .click();
  await enterprisePage.getByText("Rascunho salvo.", { exact: true }).waitFor();
  await enterprisePage
    .getByRole("button", { name: "Enviar formulário", exact: true })
    .click();
  await enterprisePage
    .getByText("Formulário enviado.", { exact: true })
    .waitFor();
  await enterprisePage
    .getByRole("button", { name: "Documentos", exact: true })
    .click();
  await enterprisePage.locator("input[type=file]").setInputFiles({
    name: "documento-sintetico.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("Documento sintético ADTIS V2\n"),
  });
  await enterprisePage
    .getByRole("button", { name: "Enviar documento", exact: true })
    .click();
  await enterprisePage
    .getByText("Documento enviado.", { exact: true })
    .waitFor();
  await enterprisePage
    .getByRole("cell", { name: "documento-sintetico.txt", exact: true })
    .waitFor();
  const downloaded = enterprisePage.waitForEvent("download");
  await enterprisePage
    .getByRole("button", { name: "Baixar documento", exact: true })
    .click();
  assert.equal(
    (await downloaded).suggestedFilename(),
    "documento-sintetico.txt",
  );
  await enterprisePage
    .getByRole("button", { name: "Solicitações", exact: true })
    .click();
  await enterprisePage
    .getByLabel("Assunto", { exact: true })
    .fill("Revisão do cadastro sintético");
  await enterprisePage
    .getByLabel("Mensagem", { exact: true })
    .fill("Solicito acompanhamento desta avaliação de homologação.");
  await enterprisePage
    .getByRole("button", { name: "Enviar solicitação", exact: true })
    .click();
  await enterprisePage
    .getByText("Solicitação enviada.", { exact: true })
    .waitFor();

  // The internal ranking must retain every startup, including unscored ones.
  await navigation
    .getByRole("button", { name: "Ranking interno", exact: true })
    .click();
  const ranking = await request("/api/v2/ranking", undefined, "GET");
  await page
    .getByText(`${ranking.items.length} de ${ranking.items.length} empresas`, {
      exact: true,
    })
    .waitFor();
  assert.equal(await page.locator("tbody tr").count(), ranking.items.length);
  const fixtureRow = page.getByRole("row").filter({
    has: page.getByRole("cell", {
      name: "Empresa navegador ADTIS V2",
      exact: true,
    }),
  });
  await fixtureRow.waitFor();
  assert.equal((await fixtureRow.locator("td").nth(4).innerText()).trim(), "—");
  await page
    .getByLabel("Buscar empresa", { exact: true })
    .fill("Empresa navegador ADTIS V2");
  assert.equal(await page.locator("tbody tr").count(), 1);
  await page.getByLabel("Buscar empresa", { exact: true }).fill("");
  await mkdir(artifacts, { recursive: true });
  await page.screenshot({
    path: join(artifacts, "ranking-desktop.png"),
    fullPage: true,
  });
  for (const width of [768, 390]) {
    await page.setViewportSize({ width, height: 900 });
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
      false,
      `Ranking sem overflow em ${width}px`,
    );
    await page.screenshot({
      path: join(artifacts, `ranking-${width}.png`),
      fullPage: true,
    });
  }
  await enterprisePage.setViewportSize({ width: 390, height: 844 });
  assert.equal(
    await enterprisePage.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ),
    false,
    "Portal sem overflow móvel",
  );
  await enterprise.close();

  // Configure and confirm MFA through the security screen, retaining recovery codes.
  await navigation
    .getByRole("button", { name: "Segurança", exact: true })
    .click();
  const enrollment = await mutation("/api/v2/auth/mfa/enroll", () =>
    page
      .getByRole("button", { name: "Configurar autenticador", exact: true })
      .click(),
  );
  await page.getByText(enrollment.secret, { exact: true }).waitFor();
  await page
    .getByLabel("Código do autenticador", { exact: true })
    .fill(totp(enrollment.secret));
  await mutation("/api/v2/auth/mfa/confirm", () =>
    page
      .getByRole("button", { name: "Confirmar ativação", exact: true })
      .click(),
  );
  await page
    .getByRole("heading", { name: "Códigos de recuperação", exact: true })
    .waitFor();
  assert.equal(await page.locator("ul.v2-secret li").count(), 10);
  assert.deepEqual(errors, [], "Jornadas sem erros JavaScript");
  console.log(
    "PASS V2 Chromium: editor, publicação, rascunho/final público, conta/convite/e-mail, aceite/login empresarial, perfil, envio versionado, upload/download privado, solicitação, ranking completo/sem nota, MFA e responsividade.",
  );
  console.log(`Capturas: ${artifacts}`);
} finally {
  if (browser) await browser.close();
  if (server) await new Promise((resolve) => server.close(resolve));
  if (pool) await pool.end();
  if (closeAuthPool) await closeAuthPool();
  if (db) await db.end();
  await root.query(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
  await root.end();
  await rm(files, { recursive: true, force: true });
}
