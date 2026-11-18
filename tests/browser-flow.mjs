/**
 * GUIA DE LEITURA — tests/browser-flow.mjs
 * Função: Verificações de regressão: jornada legada de avaliação e responsividade.
 * Efeitos: Executa verificações; testes de integração e navegador podem criar bancos e recursos
 *   temporários.
 * Manutenção: Acrescentar cenários de comportamento e falha. Não relaxar expectativas para esconder
 *   regressão; usar ambiente de teste isolado.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
mkdirSync("test-results", { recursive: true });
const base = process.argv[2];
if (!base)
  throw Error("Use npm run test:browser para testar em um banco isolado.");
let activeBrowser;
(async () => {
  const browser = await chromium.launch({
    ...(process.env.CHROMIUM_PATH
      ? { executablePath: process.env.CHROMIUM_PATH }
      : {}),
    headless: true,
    args: ["--no-sandbox"],
  });
  activeBrowser = browser;
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1050 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("dialog", (d) => d.accept());
  async function switchProfile(profile) {
    const response = await page.request.post(base + "/api/demo/session", {
      data: { profile },
      headers: { Origin: base },
    });
    if (!response.ok()) throw Error(await response.text());
    await page.reload();
    await page.getByText("PostgreSQL conectado", { exact: false }).waitFor();
  }
  await page.goto(base);
  await page.getByText("PostgreSQL conectado", { exact: false }).waitFor();
  await page.getByRole("button", { name: "Nova startup" }).click();
  await page
    .getByLabel("Nome da startup")
    .fill("Cadastro persistente fictício");
  await page.getByLabel("Tipo de documento").selectOption("CPF");
  await page
    .getByLabel("CPF do responsável legal", { exact: true })
    .fill("52998224725");
  await page
    .getByRole("combobox", { name: "Setor de atuação", exact: true })
    .fill("Medtech");
  await page.getByRole("option", { name: "Medtech", exact: true }).click();
  await page
    .getByLabel("Em que fase está a startup?")
    .selectOption("Validação");
  await page.getByLabel("Cidade", { exact: true }).fill("Fortaleza");
  await page.getByLabel("UF", { exact: true }).fill("CE");
  await page
    .getByLabel("Qual problema a solução resolve?")
    .fill(
      "Solução inteiramente sintética para validar o cadastro e a triagem no navegador.",
    );
  await page
    .getByRole("group", { name: "Contato responsável" })
    .getByLabel("Nome", { exact: true })
    .fill("Responsável fictício");
  await page
    .getByLabel("E-mail", { exact: true })
    .fill("cadastro.browser@example.test");
  await page
    .getByRole("button", { name: "Cadastrar e gerar pré-triagem" })
    .click();
  await page
    .getByRole("heading", { name: "Cadastro persistente fictício" })
    .waitFor();
  console.log("LEGACY cadastro sintético criado.");
  await page.reload();
  await page.getByText("PostgreSQL conectado", { exact: false }).waitFor();
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Startups", exact: true })
    .click();
  await page
    .getByRole("heading", { name: "Cadastro persistente fictício" })
    .waitFor();
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Ranking", exact: true })
    .click();
  await page.getByRole("textbox", { name: "Buscar startups" }).fill("BioLink");
  if ((await page.locator("tbody tr").count()) !== 0)
    throw Error("Filtro do ranking incorreto");
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Exportar ranking" }).click();
  const download = await downloadPromise;
  if (!download.suggestedFilename().endsWith(".csv"))
    throw Error("Exportação CSV inválida");
  await switchProfile("ANALISTA");
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Análises", exact: false })
    .click();
  await page.getByRole("button", { name: /Nexo Medical Medtech/ }).click();
  await page
    .getByRole("heading", { name: "Nexo Medical", exact: true })
    .waitFor();
  await page
    .getByRole("button", { name: "Avaliação legada", exact: false })
    .click();
  await page
    .getByRole("combobox", { name: "Nota C1", exact: true })
    .selectOption("4");
  await page
    .getByLabel("Referência de evidência obrigatória", { exact: false })
    .first()
    .fill("Relatório inteiramente fictício, página 1.");
  await page
    .getByLabel("Justificativa das alterações")
    .fill("Validação automatizada com referência fictícia.");
  await page.getByRole("button", { name: "Salvar avaliação" }).click();
  await page
    .getByRole("status")
    .filter({ hasText: "Alteração salva no servidor." })
    .waitFor();
  if ((await page.locator(".server-score").innerText()) !== "2/100")
    throw Error("Índice calculado incorreto");
  console.log("LEGACY notas, evidências e índice calculado aprovados.");
  await page.getByRole("button", { name: /Pontos de atenção/ }).click();
  await page.getByRole("button", { name: "Novo alerta" }).click();
  await page
    .getByLabel("Descrição do alerta")
    .fill("Alerta fictício para teste de revisão.");
  await page.getByLabel("Severidade").selectOption("CRITICO");
  await page.getByRole("button", { name: "Confirmar", exact: true }).click();
  await page
    .getByText("AVANÇAR deve permanecer bloqueado.", { exact: false })
    .waitFor();
  await page
    .getByRole("button", { name: "Registrar resolução", exact: false })
    .click();
  await page
    .getByRole("dialog")
    .getByLabel("Justificativa")
    .fill("Pendência fictícia revisada e resolvida.");
  await page.getByRole("button", { name: "Confirmar", exact: true }).click();
  await page.getByText("Resolvido", { exact: true }).waitFor();
  console.log("LEGACY alerta crítico e resolução aprovados.");
  await page.getByRole("button", { name: /Comentários/ }).click();
  await page
    .getByLabel("Novo comentário")
    .fill("Comentário fictício registrado pelo teste.");
  await page.getByRole("button", { name: "Adicionar comentário" }).click();
  await page
    .getByText("Comentário fictício registrado pelo teste.", { exact: true })
    .waitFor();
  await page
    .getByRole("button", { name: "Enviar para revisão", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByLabel("Justificativa")
    .fill("Encaminhamento para revisão independente fictícia.");
  await page.getByRole("button", { name: "Confirmar", exact: true }).click();
  await page
    .getByText("O autor não pode aprovar a própria avaliação.", {
      exact: false,
    })
    .waitFor();
  await switchProfile("REVISOR");
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Análises", exact: false })
    .click();
  await page.getByRole("button", { name: /Nexo Medical Medtech/ }).click();
  await page
    .getByRole("button", { name: "Avaliação legada", exact: false })
    .click();
  await page
    .getByRole("button", { name: "Concluir revisão", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByLabel("Justificativa")
    .fill("Revisão independente dos critérios fictícios concluída.");
  await page.getByRole("button", { name: "Confirmar", exact: true }).click();
  await page
    .getByText("Avaliação concluída e congelada.", { exact: false })
    .waitFor();
  console.log("LEGACY revisão independente e congelamento aprovados.");
  await page.reload();
  await page.getByText("PostgreSQL conectado", { exact: false }).waitFor();
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Análises", exact: false })
    .click();
  await page.getByRole("button", { name: /Nexo Medical Medtech/ }).click();
  await page
    .getByRole("button", { name: "Avaliação legada", exact: false })
    .click();
  await page
    .getByText("Avaliação concluída e congelada.", { exact: false })
    .waitFor();
  await page.screenshot({
    path: "test-results/assessment-desktop.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Voltar às análises" }).click();
  await page.getByRole("button", { name: /Clara Saúde/ }).click();
  await page
    .getByRole("button", { name: "Registrar triagem" })
    .count()
    .then((n) => {
      if (n) throw Error("Admin não alocado não deve ter triagem");
    });
  await page.getByRole("button", { name: "Voltar às análises" }).click();
  await switchProfile("ADMIN");
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Auditoria", exact: true })
    .click();
  await page.getByText("Avaliação salva", { exact: true }).first().waitFor();
  await switchProfile("ANALISTA");
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Análises", exact: false })
    .click();
  await page.getByRole("button", { name: /Clara Saúde/ }).click();
  await page
    .getByRole("button", { name: "Avaliação legada", exact: false })
    .click();
  await page.getByRole("button", { name: "Registrar triagem" }).click();
  await page
    .getByLabel("Situação cadastral", { exact: false })
    .selectOption("ATIVA");
  await page
    .getByLabel("Decisão da triagem", { exact: false })
    .selectOption("EM_AUDITORIA");
  await page.getByLabel("CNAE de referência").fill("6201501");
  await page
    .getByRole("dialog")
    .getByLabel("Justificativa")
    .fill("Dados cadastrais inteiramente fictícios conferidos.");
  await page.getByRole("button", { name: "Confirmar", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  await page
    .getByRole("button", { name: "Avaliação legada", exact: false })
    .click();
  await page.getByRole("button", { name: "Salvar avaliação" }).waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  await page.screenshot({
    path: "test-results/assessment-mobile.png",
    fullPage: true,
  });
  if (
    await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
  )
    throw Error("Overflow mobile no formulário");
  if (errors.length) throw Error(errors.join("\n"));
  console.log(
    "PASS: notas/evidências, índice via API, alerta crítico/resolução, comentário, revisão independente, congelamento, persistência após reload, triagem e responsividade.",
  );
  await browser.close();
})().catch(async (e) => {
  console.error(e);
  if (activeBrowser) {
    const page = activeBrowser.contexts()[0]?.pages()[0];
    if (page)
      await page
        .screenshot({
          path: "test-results/browser-flow-failure.png",
          fullPage: true,
        })
        .catch(() => {});
    await activeBrowser.close();
  }
  process.exitCode = 1;
});
