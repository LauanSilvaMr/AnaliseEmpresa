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
(async () => {
  const browser = await chromium.launch({
    ...(process.env.CHROMIUM_PATH
      ? { executablePath: process.env.CHROMIUM_PATH }
      : { executablePath: "/usr/bin/chromium" }),
    headless: true,
    args: ["--no-sandbox"],
  });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1050 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("dialog", (d) => d.accept());
  await page.goto(base);
  await page.getByText("PostgreSQL conectado", { exact: false }).waitFor();
  await page.getByRole("button", { name: "Nova startup" }).click();
  await page
    .getByLabel("Nome da startup")
    .fill("Cadastro persistente fictício");
  await page.getByLabel("Cidade e estado").fill("Fortaleza, CE");
  await page.getByRole("button", { name: "Cadastrar startup" }).click();
  await page
    .getByRole("heading", { name: "Cadastro persistente fictício" })
    .waitFor();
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
  if ((await page.locator("tbody tr").count()) !== 1)
    throw Error("Filtro do ranking incorreto");
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Exportar ranking" }).click();
  const download = await downloadPromise;
  if (!download.suggestedFilename().endsWith(".csv"))
    throw Error("Exportação CSV inválida");
  await page
    .getByRole("combobox", { name: "Visualizar perfil demonstrativo" })
    .selectOption("ANALISTA");
  await page
    .getByText("Sessão demonstrativa: Rafael Almeida", { exact: false })
    .waitFor();
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Análises", exact: false })
    .click();
  await page.getByRole("button", { name: /Nexo Medical Medtech/ }).click();
  await page
    .getByRole("heading", { name: "Nexo Medical", exact: true })
    .waitFor();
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
  await page
    .getByRole("combobox", { name: "Visualizar perfil demonstrativo" })
    .selectOption("REVISOR");
  await page
    .getByText("Sessão demonstrativa: Beatriz Santos", { exact: false })
    .waitFor();
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Análises", exact: false })
    .click();
  await page.getByRole("button", { name: /Nexo Medical Medtech/ }).click();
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
  await page.reload();
  await page.getByText("PostgreSQL conectado", { exact: false }).waitFor();
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Análises", exact: false })
    .click();
  await page.getByRole("button", { name: /Nexo Medical Medtech/ }).click();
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
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Auditoria", exact: true })
    .click();
  await page.getByText("Avaliação salva", { exact: true }).first().waitFor();
  await page
    .getByRole("combobox", { name: "Visualizar perfil demonstrativo" })
    .selectOption("ANALISTA");
  await page
    .getByText("Sessão demonstrativa: Rafael Almeida", { exact: false })
    .waitFor();
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Análises", exact: false })
    .click();
  await page.getByRole("button", { name: /Clara Saúde/ }).click();
  await page.getByRole("button", { name: "Registrar triagem" }).click();
  await page.getByLabel("CNAE de referência").fill("Código fictício 00.00-0");
  await page
    .getByRole("dialog")
    .getByLabel("Justificativa")
    .fill("Dados cadastrais inteiramente fictícios conferidos.");
  await page.getByRole("button", { name: "Confirmar", exact: true }).click();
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
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
