// Item 4.1: conferência de evidências públicas (ANVISA e PNCP) só com fixtures gravadas; sem rede.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { conferirEvidencias, contratosPncp, criarBuscador, mesclarSugestoes, registrosAnvisa } from "../server/evidencia-publica.mjs";

const csv = readFileSync(new URL("./fixtures/anvisa-produtos-saude.csv", import.meta.url), "utf8");
const pncp = readFileSync(new URL("./fixtures/pncp-contratos-fornecedor.json", import.meta.url), "utf8");
const CNPJ = "11222333000181";
const ATIVA = { EVIDENCIA_PUBLICA_ATIVA: "true" };
// Busca interceptada: devolve as fixtures pela fonte (não é homologação das APIs reais).
const buscarFixture = async (fonte) => (fonte === "ANVISA" ? csv : pncp);

test("flag desligada (padrão): nenhuma chamada de rede", async () => {
  const fetcher = () => assert.fail("fetch não pode ser chamado com a flag desligada");
  for (const env of [{}, { EVIDENCIA_PUBLICA_ATIVA: "false" }, { EVIDENCIA_PUBLICA_ATIVA: "1" }]) {
    const r = await conferirEvidencias({ cnpjs: [CNPJ], env, buscar: criarBuscador({ fetcher }) });
    assert.deepEqual(r, { ativa: false, sugestoes: [], falhas: [] });
  }
});

test("leitores: só registros válidos e contratos do CNPJ", () => {
  assert.deepEqual(registrosAnvisa(csv, CNPJ).map((r) => r.registro), ["80000000001", "80000000002"], "cancelado e de outra empresa ficam fora");
  assert.deepEqual(contratosPncp(JSON.parse(pncp), CNPJ).map((c) => c.controle), ["07954480000179-2-000001/2026"]);
  assert.throws(() => registrosAnvisa("A;B\n1;2", CNPJ), (e) => e.code === "ANVISA_FORMAT");
});

test("com as fixtures cria evidências sugeridas com proveniência completa", async () => {
  const agora = new Date("2026-12-11T06:00:00Z");
  const r = await conferirEvidencias({ cnpjs: ["11.222.333/0001-81"], env: ATIVA, buscar: buscarFixture, agora });
  assert.equal(r.ativa, true);
  assert.deepEqual(r.falhas, []);
  assert.equal(r.sugestoes.length, 3);
  for (const s of r.sugestoes) {
    assert.equal(s.estado, "SUGERIDA", "não altera nota: só sugestão");
    assert.equal(s.consultadoEm, agora.toISOString());
    assert.match(s.dataDoDado, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(s.url && s.identificador && s.fonteNome && s.regra && s.versao);
    assert.match(s.chave, /^[a-f0-9]{64}$/);
    assert.equal("valor" in s, false);
  }
  const anvisa = r.sugestoes.filter((s) => s.fonte === "ANVISA");
  assert.deepEqual(anvisa.map((s) => s.criterios), [["regulatory"], ["regulatory"]]);
  const contrato = r.sugestoes.find((s) => s.fonte === "PNCP");
  assert.deepEqual(contrato.criterios, ["traction", "team", "sus"]);
  assert.match(contrato.resumo, /SECRETARIA DA SAUDE FICTICIA/);
  const texto = JSON.stringify(r);
  assert.equal(texto.includes("OUTRA EMPRESA"), false);
});

test("rodar duas vezes não duplica evidências e preserva a decisão do analista", async () => {
  const a = await conferirEvidencias({ cnpjs: [CNPJ], env: ATIVA, buscar: buscarFixture });
  const gravadas = mesclarSugestoes([], a.sugestoes).map((s, i) => (i === 0 ? { ...s, estado: "DESCARTADA" } : s));
  const b = await conferirEvidencias({ cnpjs: [CNPJ], env: ATIVA, buscar: buscarFixture, agora: new Date("2026-12-12T06:00:00Z") });
  const depois = mesclarSugestoes(gravadas, b.sugestoes);
  assert.equal(depois.length, 3);
  assert.equal(depois[0].estado, "DESCARTADA");
});

test("falha de uma fonte não derruba a conferência; limite de 1/s e espera crescente", async () => {
  let t = 0;
  const esperas = [];
  const dormir = async (ms) => { esperas.push(ms); t += ms; };
  const chamadas = [];
  const fetcher = async (url) => {
    chamadas.push(url);
    if (url.includes("anvisa")) return { ok: false, status: 503, text: async () => "" };
    return { ok: true, status: 200, text: async () => pncp };
  };
  const buscar = criarBuscador({ fetcher, dormir, relogio: () => t });
  const r = await conferirEvidencias({ cnpjs: [CNPJ, "99888777000166"], env: ATIVA, buscar });
  assert.equal(r.falhas.length, 1);
  assert.equal(r.falhas[0].fonte, "ANVISA");
  assert.equal(r.sugestoes.filter((s) => s.fonte === "PNCP").length, 2, "PNCP seguiu para os dois CNPJs");
  assert.equal(chamadas.filter((u) => u.includes("anvisa")).length, 3, "três tentativas na ANVISA");
  assert.ok(esperas.includes(1000) && esperas.includes(2000), "espera crescente 1 s, 2 s: " + esperas.join(","));
  assert.equal(chamadas.filter((u) => u.includes("pncp")).length, 2);
  // Duas consultas seguidas à mesma fonte respeitam 1 requisição por segundo.
  const pausas = [];
  const relogioParado = criarBuscador({ fetcher: async () => ({ ok: true, status: 200, text: async () => "{}" }), dormir: async (ms) => pausas.push(ms), relogio: () => 5000 });
  await relogioParado("PNCP", "https://pncp.gov.br/a");
  await relogioParado("PNCP", "https://pncp.gov.br/b");
  await relogioParado("ANVISA", "https://dados.anvisa.gov.br/c");
  assert.deepEqual(pausas, [1000], "só a segunda chamada ao PNCP espera; outra fonte não");
  const erro400 = criarBuscador({ fetcher: async () => ({ ok: false, status: 404, text: async () => "" }), dormir, relogio: () => t });
  await assert.rejects(erro400("PNCP", "https://pncp.gov.br/x"), (e) => e.code === "SOURCE_HTTP");
});

test("contrato real ANVISA e PNCP (cabecalho oficial e janela YYYYMMDD)", async () => {
  const realCsv = [
    "NUMERO_REGISTRO_CADASTRO;NUMERO_PROCESSO;NOME_TECNICO;CLASSE_RISCO;NOME_COMERCIAL;CNPJ_DETENTOR_REGISTRO_CADASTRO;DETENTOR_REGISTRO_CADASTRO;NOME_FABRICANTE;NOME_PAIS_FABRIC;DT_PUB_REGISTRO_CADASTRO;VALIDADE_REGISTRO_CADASTRO;DT_ATUALIZACAO_DADO",
    `"80000000099";"25351";"Aparelho";II;"Monitor Real";"${CNPJ}";"ACME";;"BR";"11/03/2025";"VIGENTE";"01/12/2026"`,
    `"80000000100";"25352";"Aparelho";II;"Monitor Vencido";"${CNPJ}";"ACME";;"BR";"11/03/2024";"VENCIDO";"01/12/2026"`,
  ].join("\n");
  const rows = registrosAnvisa(realCsv, CNPJ);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].registro, "80000000099");
  assert.equal(rows[0].dataDoDado, "2025-03-11");

  const urls = [];
  const agora = new Date("2026-12-11T06:00:00Z");
  await conferirEvidencias({
    cnpjs: [CNPJ],
    env: ATIVA,
    agora,
    anvisaCsv: "",
    buscar: async (fonte, url) => {
      urls.push({ fonte, url });
      return "{}";
    },
  });
  const pncpUrl = urls.find((x) => x.fonte === "PNCP")?.url || "";
  assert.match(pncpUrl, /dataInicial=20251211/);
  assert.match(pncpUrl, /dataFinal=20261211/);
  assert.match(pncpUrl, new RegExp(`niFornecedor=${CNPJ}`));
});
