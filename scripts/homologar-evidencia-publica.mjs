/**
 * GUIA DE LEITURA — scripts/homologar-evidencia-publica.mjs
 * Função: Homologa a coleta de evidências públicas (ANVISA e PNCP, server/evidencia-publica.mjs) para uma lista
 *   pequena de CNPJs, gravando só num banco PostgreSQL DESCARTÁVEL, e imprime o relatório: quantas evidências,
 *   de quais fontes, os erros e o tempo.
 * Flag: EVIDENCIA_PUBLICA_ATIVA=true vale só dentro deste processo (é passada à coleta como ambiente local);
 *   o ambiente do servidor não muda e o agendador continua desligado.
 * Banco: recusa qualquer alvo que não seja o contêiner descartável criado por scripts/test-v2-disposable.mjs
 *   (rótulo adtis.disposable, sem rede, sem volume). Não lê .env nem DATABASE_URL.
 * Uso (o usuário roda; acessa as APIs reais da ANVISA e do PNCP):
 *   node scripts/test-v2-disposable.mjs --homologar-evidencia-publica --cnpjs=11222333000181,99888777000166
 * Máximo de 10 CNPJs por execução. Os testes usam fetch interceptado com as fixtures de tests/fixtures/.
 */
import { pathToFileURL } from "node:url";
import { conferirEvidencias, criarBuscador } from "../server/evidencia-publica.mjs";

export const MAX_CNPJS = 10;

const digitoCnpj = (base) => {
  let soma = 0, peso = base.length - 7;
  for (const d of base) { soma += Number(d) * peso; peso = peso === 2 ? 9 : peso - 1; }
  const r = soma % 11;
  return r < 2 ? 0 : 11 - r;
};
export const cnpjValido = (c) =>
  /^\d{14}$/.test(c) && !/^(\d)\1{13}$/.test(c) && digitoCnpj(c.slice(0, 12)) === Number(c[12]) && digitoCnpj(c.slice(0, 13)) === Number(c[13]);

/** Lê `--cnpjs=a,b` (ou `--cnpjs a,b`) e devolve a lista limpa, sem repetição; recusa lista vazia, longa ou inválida. */
export function lerCnpjs(argv) {
  const i = argv.findIndex((a) => a === "--cnpjs" || a.startsWith("--cnpjs="));
  const bruto = i < 0 ? "" : argv[i].includes("=") ? argv[i].slice(8) : argv[i + 1] ?? "";
  const cnpjs = [...new Set(bruto.split(",").map((c) => c.replace(/\D/g, "")).filter(Boolean))];
  if (!cnpjs.length) throw Error("Informe os CNPJs: --cnpjs=11222333000181,99888777000166");
  if (cnpjs.length > MAX_CNPJS) throw Error(`No máximo ${MAX_CNPJS} CNPJs por homologação.`);
  const ruins = cnpjs.filter((c) => !cnpjValido(c));
  if (ruins.length) throw Error(`CNPJ inválido: ${ruins.join(", ")}`);
  return cnpjs;
}

/** Monta o relatório a partir do resultado da coleta e do que foi gravado. */
export function montarRelatorio({ cnpjs, resultado, gravadas, ms }) {
  const porFonte = {};
  for (const s of resultado.sugestoes) porFonte[s.fonte] = (porFonte[s.fonte] ?? 0) + 1;
  const porCnpj = Object.fromEntries(cnpjs.map((c) => [c, resultado.sugestoes.filter((s) => s.cnpj === c).length]));
  return {
    cnpjs: cnpjs.length,
    evidencias: resultado.sugestoes.length,
    gravadas,
    porFonte,
    porCnpj,
    erros: resultado.falhas.map((f) => ({ fonte: f.fonte, ...(f.cnpj ? { cnpj: f.cnpj } : {}), erro: f.erro })),
    tempoMs: ms,
  };
}

export function formatarRelatorio(r) {
  const linhas = [
    "Homologação da coleta de evidências públicas (banco descartável)",
    `CNPJs consultados: ${r.cnpjs}`,
    `Evidências encontradas: ${r.evidencias} (gravadas agora: ${r.gravadas})`,
    `Por fonte: ${Object.entries(r.porFonte).map(([f, n]) => `${f} ${n}`).join(", ") || "nenhuma"}`,
    ...Object.entries(r.porCnpj).map(([c, n]) => `  ${c}: ${n}`),
    `Erros: ${r.erros.length}`,
    ...r.erros.map((e) => `  ${e.fonte}${e.cnpj ? " " + e.cnpj : ""}: ${e.erro}`),
    `Tempo: ${(r.tempoMs / 1000).toFixed(1)} s`,
  ];
  return linhas.join("\n");
}

/**
 * Usa (ou cria, pela rota oficial) no banco descartável uma empresa sintética por CNPJ, roda a coleta com a flag ligada
 * só neste processo e grava as sugestões pela mesma função do agendador (scheduler_sync_public_evidence).
 * `ctx` é o runtime de tests/v2-test-runtime.mjs, que só aceita o contêiner descartável.
 */
export async function homologar({ ctx, cnpjs, fetcher = globalThis.fetch, dormir, relogio = () => Date.now(), agora = new Date() }) {
  const { cookie } = await ctx.session("lsnADMIN");
  const empresas = new Map();
  for (const cnpj of cnpjs) {
    const existente = (await ctx.root.query(
      "SELECT startup_id FROM adtis.startup_legal_identity WHERE document_type='CNPJ' AND document_value=$1 LIMIT 1", [cnpj],
    )).rows[0];
    if (existente) { empresas.set(cnpj, existente.startup_id); continue; }
    const criada = (
      await ctx.request("/startups", {
        cookie, method: "POST", expected: 201,
        body: {
          name: `Homologação evidência ${cnpj.slice(0, 8)}`, sector: "Saúde", city: "Fortaleza", documentType: "CNPJ", document: cnpj,
          profile: { contactName: "Homologação", email: "homologacao@example.invalid", phone: "85900000000", stage: "Validação",
            summary: "Empresa sintética do banco descartável para homologar a coleta pública." },
        },
      })
    ).json;
    empresas.set(cnpj, criada.id);
  }
  const inicio = relogio();
  const buscar = criarBuscador({ fetcher, relogio, ...(dormir ? { dormir } : {}) });
  const resultado = await conferirEvidencias({ cnpjs, env: { EVIDENCIA_PUBLICA_ATIVA: "true" }, buscar, agora });
  let gravadas = 0;
  for (const [cnpj, id] of empresas) {
    const itens = resultado.sugestoes.filter((s) => s.cnpj === cnpj);
    if (!itens.length) continue;
    const r = await ctx.root.query("SELECT adtis.scheduler_sync_public_evidence($1, $2::jsonb) AS n", [id, JSON.stringify(itens)]);
    gravadas += Number(r.rows[0]?.n || 0);
  }
  return { relatorio: montarRelatorio({ cnpjs, resultado, gravadas, ms: relogio() - inicio }), empresas };
}

async function principal() {
  const [id, ...resto] = process.argv.slice(2);
  const cnpjs = lerCnpjs(resto);
  const { testRuntime } = await import("../tests/v2-test-runtime.mjs");
  const ctx = await testRuntime(id); // recusa o que não for o contêiner descartável
  try {
    const { relatorio } = await homologar({ ctx, cnpjs });
    console.log(formatarRelatorio(relatorio));
    console.log("RELATORIO_JSON", JSON.stringify(relatorio));
  } finally {
    await ctx.close();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  principal().catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
}
