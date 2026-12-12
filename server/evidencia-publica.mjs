/**
 * Conferência de evidências públicas por CNPJ (item 4.1). Regra escrita, sem IA.
 *
 * Fontes gratuitas e oficiais:
 *  - ANVISA, dados abertos de registro de produtos (CSV, sem chave): evidência para A4 (regulatório).
 *  - PNCP, contratos por CNPJ do fornecedor (API pública, sem cadastro): venda ao setor público (A2, A3, B3).
 *  - Portal da Transparência (opcional, exige chave gratuita): não implementado nesta versão.
 *
 * O resultado é EVIDÊNCIA SUGERIDA: não altera nota; o analista confirma ou descarta na N1. Cada evidência
 * guarda fonte, identificador (URL ou número), data da consulta e data do dado, e uma chave estável para
 * não duplicar quando o job roda de novo.
 *
 * Rede: só com EVIDENCIA_PUBLICA_ATIVA=true (desligada por padrão). Uma requisição por segundo por fonte,
 * nova tentativa com espera crescente e falha de uma fonte não derruba a conferência.
 * Minimização: só dados da pessoa jurídica (registro, contrato, órgão contratante); nada de sócios ou pessoas.
 */
import { createHash } from "node:crypto";

export const EVIDENCIA_PUBLICA_VERSAO = "2026.12.1";
export const evidenciaPublicaAtiva = (env = process.env) => env.EVIDENCIA_PUBLICA_ATIVA === "true";

// Endereços conferidos antes de ligar a flag em produção; os testes não acessam a rede.
export const FONTES = Object.freeze({
  ANVISA: {
    nome: "ANVISA · dados abertos de registro de produtos para saúde",
    url: "https://dados.anvisa.gov.br/dados/TA_PRODUTO_SAUDE_SITE.csv",
    criterios: ["regulatory"],
  },
  PNCP: {
    nome: "PNCP · contratos por fornecedor",
    url: (cnpj, pagina = 1) => `https://pncp.gov.br/api/consulta/v1/contratos?niFornecedor=${cnpj}&pagina=${pagina}&tamanhoPagina=50`,
    criterios: ["traction", "team", "sus"],
  },
});

const soDigitos = (v) => String(v ?? "").replace(/\D/g, "");
const curto = (v, n = 200) => String(v ?? "").trim().slice(0, n);
const chave = (...partes) => createHash("sha256").update(partes.join("|")).digest("hex");

/** Lê o CSV da ANVISA (separador ";", com cabeçalho) e devolve os registros válidos do CNPJ. */
export function registrosAnvisa(csv, cnpj) {
  const linhas = String(csv).replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim());
  if (!linhas.length) return [];
  const cab = linhas[0].split(";").map((c) => c.trim().toUpperCase());
  const col = (nome) => cab.indexOf(nome);
  const iCnpj = col("CNPJ_DETENTOR_REGISTRO"), iReg = col("NUMERO_REGISTRO_CADASTRO"), iNome = col("NOME_COMERCIAL");
  const iTec = col("NOME_TECNICO"), iData = col("DATA_PUBLICACAO"), iSit = col("SITUACAO");
  if ([iCnpj, iReg].some((i) => i < 0)) throw Object.assign(new Error("CSV da ANVISA sem as colunas esperadas."), { code: "ANVISA_FORMAT" });
  return linhas
    .slice(1)
    .map((l) => l.split(";"))
    .filter((c) => soDigitos(c[iCnpj]) === cnpj && !/cancel|vencid|caduc/i.test(c[iSit] ?? ""))
    .map((c) => ({ registro: curto(c[iReg], 40), produto: curto(c[iNome] || c[iTec]), dataDoDado: curto(c[iData], 10) || null }));
}

/** Lê a resposta do PNCP e devolve os contratos do fornecedor. */
export function contratosPncp(json, cnpj) {
  const dados = Array.isArray(json?.data) ? json.data : [];
  return dados
    .filter((d) => soDigitos(d?.niFornecedor) === cnpj)
    .map((d) => ({
      controle: curto(d.numeroControlePNCP, 80),
      orgao: curto(d.orgaoEntidade?.razaoSocial, 160),
      objeto: curto(d.objetoContrato, 300),
      valor: Number.isFinite(Number(d.valorGlobal)) ? Number(d.valorGlobal) : null,
      dataDoDado: curto(d.dataAssinatura || d.dataPublicacaoPncp, 10) || null,
    }));
}

/**
 * Busca com limite de 1 requisição por segundo por fonte e nova tentativa com espera crescente.
 * `relogio` e `dormir` são injetáveis nos testes.
 */
export function criarBuscador({ fetcher = globalThis.fetch, dormir = (ms) => new Promise((r) => setTimeout(r, ms)), relogio = () => Date.now(), tentativas = 3, intervaloMs = 1000 } = {}) {
  const ultima = new Map();
  return async function buscar(fonte, url) {
    let erro;
    for (let t = 0; t < tentativas; t++) {
      const espera = (ultima.get(fonte) ?? -Infinity) + intervaloMs - relogio();
      if (espera > 0) await dormir(espera);
      ultima.set(fonte, relogio());
      try {
        const r = await fetcher(url, { redirect: "error", headers: { "User-Agent": "ADTIS-Evidencias/1.0", Accept: "*/*" } });
        if (r.ok) return await r.text();
        erro = Object.assign(new Error(`HTTP ${r.status}`), { code: "SOURCE_HTTP" });
        if (r.status < 500 && r.status !== 429) break; // erro do pedido: não adianta repetir
      } catch (e) {
        erro = e;
      }
      if (t < tentativas - 1) await dormir(intervaloMs * 2 ** t);
    }
    throw erro;
  };
}

/**
 * Confere as fontes para uma lista de CNPJs e devolve as evidências sugeridas e as falhas por fonte.
 * Com a flag desligada não faz nenhuma chamada de rede e devolve `{ ativa: false }`.
 * `anvisaCsv` permite reaproveitar o cache mensal do CSV.
 */
export async function conferirEvidencias({ cnpjs, env = process.env, buscar = criarBuscador(), agora = new Date(), anvisaCsv = null }) {
  if (!evidenciaPublicaAtiva(env)) return { ativa: false, sugestoes: [], falhas: [] };
  const consultadoEm = new Date(agora).toISOString();
  const sugestoes = [], falhas = [];
  const alvos = [...new Set((cnpjs || []).map(soDigitos).filter((c) => /^\d{14}$/.test(c)))];
  let csv = anvisaCsv;
  if (alvos.length && csv === null) {
    try {
      csv = await buscar("ANVISA", FONTES.ANVISA.url);
    } catch (e) {
      falhas.push({ fonte: "ANVISA", erro: curto(e?.message, 120) });
    }
  }
  for (const cnpj of alvos) {
    if (csv !== null) {
      try {
        for (const r of registrosAnvisa(csv, cnpj))
          sugestoes.push({
            cnpj, fonte: "ANVISA", fonteNome: FONTES.ANVISA.nome, identificador: `registro ${r.registro}`, url: FONTES.ANVISA.url,
            criterios: FONTES.ANVISA.criterios, resumo: `Registro ANVISA ${r.registro}: ${r.produto}`, dataDoDado: r.dataDoDado, consultadoEm,
            regra: "evidencia-publica-anvisa", versao: EVIDENCIA_PUBLICA_VERSAO, estado: "SUGERIDA", chave: chave("ANVISA", cnpj, r.registro),
          });
      } catch (e) {
        falhas.push({ fonte: "ANVISA", cnpj, erro: curto(e?.message, 120) });
      }
    }
    try {
      const url = FONTES.PNCP.url(cnpj);
      for (const c of contratosPncp(JSON.parse(await buscar("PNCP", url)), cnpj))
        sugestoes.push({
          cnpj, fonte: "PNCP", fonteNome: FONTES.PNCP.nome, identificador: c.controle, url: `https://pncp.gov.br/app/contratos/${encodeURIComponent(c.controle)}`,
          criterios: FONTES.PNCP.criterios, resumo: `Contrato com ${c.orgao}: ${c.objeto}`, dataDoDado: c.dataDoDado, consultadoEm,
          regra: "evidencia-publica-pncp", versao: EVIDENCIA_PUBLICA_VERSAO, estado: "SUGERIDA", chave: chave("PNCP", cnpj, c.controle),
        });
    } catch (e) {
      falhas.push({ fonte: "PNCP", cnpj, erro: curto(e?.message, 120) });
    }
  }
  return { ativa: true, sugestoes, falhas };
}

/** Junta sugestões novas às já gravadas sem duplicar (mesma chave), preservando confirmação/descarte. */
export function mesclarSugestoes(existentes, novas) {
  const vistas = new Set((existentes || []).map((e) => e.chave));
  return [...(existentes || []), ...novas.filter((n) => !vistas.has(n.chave) && vistas.add(n.chave))];
}
