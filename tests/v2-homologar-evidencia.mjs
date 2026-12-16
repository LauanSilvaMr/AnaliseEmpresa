// 1.3 · Homologação com fetch INTERCEPTADO (fixtures de tests/fixtures/): o script produz o relatório e grava
// só no banco descartável. Isto não homologa as APIs reais da ANVISA e do PNCP.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { testRuntime } from "./v2-test-runtime.mjs";
import { formatarRelatorio, homologar } from "../scripts/homologar-evidencia-publica.mjs";

const pass = (m) => console.log("PASS", m);
const csv = readFileSync(new URL("./fixtures/anvisa-produtos-saude.csv", import.meta.url), "utf8");
const pncp = readFileSync(new URL("./fixtures/pncp-contratos-fornecedor.json", import.meta.url), "utf8");
const urls = [];
const fetcher = async (url) => {
  urls.push(String(url));
  if (String(url).startsWith("https://dados.anvisa.gov.br/")) return { ok: true, status: 200, text: async () => csv };
  if (String(url).startsWith("https://pncp.gov.br/")) return { ok: true, status: 200, text: async () => pncp };
  throw Error("rede real bloqueada no teste: " + url);
};
const redeOriginal = globalThis.fetch;
// Só o servidor local do teste passa pelo fetch global; qualquer outra rede falha.
globalThis.fetch = (url, o) =>
  String(url).startsWith("http://127.0.0.1:") ? redeOriginal(url, o) : Promise.reject(Error("rede externa bloqueada: " + url));
const ctx = await testRuntime(process.argv[2]);
try {
  assert.equal(process.env.EVIDENCIA_PUBLICA_ATIVA, undefined, "flag desligada no ambiente antes");
  let t = 0;
  const { relatorio, empresas } = await homologar({
    ctx, cnpjs: ["11222333000181", "11444777000161"], fetcher,
    dormir: async (ms) => { t += ms; }, relogio: () => t, agora: new Date("2026-12-12T10:00:00Z"),
  });
  assert.equal(process.env.EVIDENCIA_PUBLICA_ATIVA, undefined, "flag continua desligada no ambiente depois");
  assert.ok(urls.every((u) => /^https:\/\/(dados\.anvisa|pncp)\.gov\.br\//.test(u)), "só as fontes oficiais");
  assert.deepEqual(relatorio.porFonte, { ANVISA: 2, PNCP: 1 });
  assert.equal(relatorio.evidencias, 3);
  assert.equal(relatorio.gravadas, 3);
  assert.deepEqual(relatorio.erros, []);
  assert.equal(typeof relatorio.tempoMs, "number");
  console.log(formatarRelatorio(relatorio));
  const linhas = (await ctx.root.query(
    "SELECT source, state FROM adtis.public_evidence WHERE startup_id = ANY($1::uuid[]) ORDER BY source",
    [[...empresas.values()]],
  )).rows;
  assert.deepEqual(linhas.map((l) => l.source), ["ANVISA", "ANVISA", "PNCP"]);
  assert.ok(linhas.every((l) => l.state === "SUGERIDA"), "não altera nota: só sugestão");
  pass("HOMOLOGACAO_RELATORIO_E_GRAVACAO_DESCARTAVEL");

  // Segunda rodada com falha de uma fonte: relatório lista o erro e não duplica.
  urls.length = 0;
  const falhando = async (url) => (String(url).includes("anvisa") ? { ok: false, status: 503, text: async () => "" } : fetcher(url));
  const r2 = (await homologar({ ctx, cnpjs: ["11222333000181"], fetcher: falhando, dormir: async (ms) => { t += ms; }, relogio: () => t })).relatorio;
  assert.equal(r2.erros.length, 1);
  assert.equal(r2.erros[0].fonte, "ANVISA");
  assert.equal(r2.porFonte.PNCP, 1);
  assert.equal(r2.gravadas, 0, "rodar de novo não duplica");
  pass("HOMOLOGACAO_ERRO_DE_FONTE_NO_RELATORIO");
} finally {
  globalThis.fetch = redeOriginal;
  await ctx.close();
}
