/**
 * GUIA DE LEITURA — shared/saude-fluxo.mjs
 * Função: item 5.7 da fase "Melhoria geral" — quadro "Saúde do fluxo". Só contagens e médias simples, sem
 *   modelo estatístico. Grupos com menos de 5 análises aparecem como "menos de 5" (sem média nem
 *   porcentagem), para não expor casos individuais nem tirar conclusão de amostra pequena.
 *   - tempo médio da entrada até a publicação, e por grupo de etapa;
 *   - porcentagem de análises com N2b, por gatilho;
 *   - porcentagem de notas que mudaram depois da N2b (trilha diferente ou nota final 1 ponto ou mais acima
 *     ou abaixo da calculada ao fim da N2a);
 *   - desistências na etapa N2 (startup arquivada com o fluxo nas etapas 3 ou 4);
 *   - análises atrasadas por grupo (prazo com que cada uma entrou, shared/prazos.mjs).
 *   Faixa de referência da N2b configurável (padrão 10% a 30%), com dica fora dela.
 */
import { GRUPO_DA_ETAPA, PRAZOS_PADRAO, entradaNaEtapa, prazosDoFluxo, statusPrazo } from "./prazos.mjs";

export const SAUDE_VERSAO = "2026.12.2";
export const MINIMO_EXIBICAO = 5;
export const FAIXA_N2B_PADRAO = Object.freeze([10, 30]);
export const MUDANCA_MINIMA_NOTA = 1;
export const POUCAS_MUDANCAS_PCT = 10;
export const MENOS_DE_5 = "menos de 5";

const dias = (de, ate) => {
  const a = Date.parse(de), b = Date.parse(ate);
  return Number.isFinite(a) && Number.isFinite(b) && b >= a ? (b - a) / 86400000 : null;
};
const media = (xs) => (xs.length ? Math.round((xs.reduce((s, x) => s + x, 0) / xs.length) * 10) / 10 : null);
const pct = (n, d) => (d ? Math.round((n / d) * 1000) / 10 : null);
/** Estatística com o corte de exibição: abaixo de 5, só "menos de 5". */
const estat = (valores) => (valores.length < MINIMO_EXIBICAO ? { n: MENOS_DE_5, media: null } : { n: valores.length, media: media(valores) });
/** Proporção: base ou contagem (não nula) abaixo de 5 aparece como "menos de 5", sem porcentagem. */
const proporcao = (num, den) => (den < MINIMO_EXIBICAO || (num > 0 && num < MINIMO_EXIBICAO) ? { n: MENOS_DE_5, pct: null } : { n: num, de: den, pct: pct(num, den) });

/** Exibição de uma contagem: abaixo de 5 vira "menos de 5" (zero continua zero). */
export const exibirContagem = (n) => (n > 0 && n < MINIMO_EXIBICAO ? MENOS_DE_5 : n);

/** Trechos de cada grupo pelo registro do fluxo: entrada e saída (stage_log[n] = conclusão da etapa n). */
const TRECHOS = Object.freeze({ DADOS: [null, 1], N1: [1, 2], N2: [2, 4], PUBLICACAO: [4, 7] });

/** A nota mudou depois da N2b? (trilha diferente, ou nota final com diferença de 1 ponto ou mais.) */
export function mudouDepoisDaN2b(n2b, n2) {
  if (!n2b?.necessaria || !n2b.realizada || !n2b.n2a || n2?.nota == null) return null;
  if (n2b.n2a.status && n2?.rota && n2b.n2a.status !== n2.rota) return true;
  return typeof n2b.n2a.final === "number" ? Math.abs(n2.nota - n2b.n2a.final) >= MUDANCA_MINIMA_NOTA : false;
}

/**
 * @param {Array<{ stage: number, stage_log?: Record<string,string>, created_at: string, data?: object, arquivada?: boolean }>} linhas
 * @param {{ hoje?: Date|string, prazos?: object, faixaN2b?: number[] }} [opcoes]
 */
export function saudeDoFluxo(linhas, { hoje = new Date(), prazos = PRAZOS_PADRAO, faixaN2b = FAIXA_N2B_PADRAO } = {}) {
  const ativos = linhas.filter((l) => !l.arquivada);
  // Tempos (dias corridos): entrada → publicação e por grupo.
  const totais = [];
  const porGrupo = Object.fromEntries(Object.keys(TRECHOS).map((g) => [g, []]));
  for (const l of linhas) {
    const log = l.stage_log || {};
    if (Number(l.stage) === 8 && log[7]) {
      const t = dias(l.created_at, log[7]);
      if (t !== null) totais.push(t);
    }
    for (const [g, [de, ate]] of Object.entries(TRECHOS)) {
      const inicio = de === null ? l.created_at : log[de];
      if (inicio && log[ate]) {
        const t = dias(inicio, log[ate]);
        if (t !== null) porGrupo[g].push(t);
      }
    }
  }
  // N2b: entre as análises que passaram pela N2a.
  const comN2a = linhas.filter((l) => l.data?.n2b);
  const comN2b = comN2a.filter((l) => l.data.n2b.necessaria);
  const gatilhos = {};
  for (const l of comN2a) for (const g of l.data.n2b.gatilhos || []) gatilhos[g.code] = (gatilhos[g.code] || 0) + 1;
  const pedidas = comN2a.filter((l) => l.data.n2b.pedido).length;
  if (pedidas) gatilhos["N2B-PEDIDA"] = pedidas;
  const n2b = proporcao(comN2b.length, comN2a.length);
  const porGatilho = Object.fromEntries(Object.entries(gatilhos).map(([k, v]) => [k, proporcao(v, comN2a.length)]));
  // Notas que mudaram depois da N2b.
  const avaliadas = comN2b.map((l) => mudouDepoisDaN2b(l.data.n2b, l.data.n2)).filter((x) => x !== null);
  const mudaram = proporcao(avaliadas.filter(Boolean).length, avaliadas.length);
  // Desistências na N2 e atrasos por grupo.
  const desistencias = linhas.filter((l) => l.arquivada && [3, 4].includes(Number(l.stage))).length;
  const atrasadas = { DADOS: 0, N1: 0, N2: 0, PUBLICACAO: 0 };
  for (const l of ativos) {
    const etapa = Number(l.stage);
    const entrada = entradaNaEtapa(etapa, l.stage_log, l.created_at);
    const cfg = prazosDoFluxo(l.data?.prazos, prazos);
    const p = entrada ? statusPrazo({ etapa, entrada, n2b: l.data?.n2b?.necessaria === true }, hoje, cfg) : null;
    if (p?.status === "atrasada") atrasadas[GRUPO_DA_ETAPA[etapa]]++;
  }
  // Faixa de referência e dica.
  const [min, max] = faixaN2b;
  let dica = null;
  if (typeof n2b.pct === "number") {
    if (n2b.pct > max) dica = { tipo: "acima", texto: `N2b em ${n2b.pct}% (acima de ${max}%): melhore a N1 ou a N2a para resolver mais na primeira reunião.` };
    else if (n2b.pct < min && typeof mudaram.pct === "number" && mudaram.pct < POUCAS_MUDANCAS_PCT)
      dica = { tipo: "abaixo", texto: `N2b em ${n2b.pct}% (abaixo de ${min}%) e notas quase nunca mudam depois dela: os gatilhos podem estar sensíveis demais.` };
  }
  // Metodologia completa (2026.12.4): indicadores novos. Só contagens e médias; grupos pequenos viram "menos de 5".
  const completas = linhas.filter((l) => l.data?.workflow === "2026.12.4");
  const difs = completas.map((l) => {
    const a = l.data?.n1?.preliminar?.alinhamento, b = l.data?.n2?.pilares?.alinhamento;
    return typeof a === "number" && typeof b === "number" ? Math.abs(a - b) : null;
  }).filter((x) => x !== null);
  const alta = completas.map((l) => l.data?.n2?.prontidaoAlta).filter((x) => x && x.total > 0);
  const totalAltas = alta.reduce((n, x) => n + x.total, 0);
  const opinioes = completas.map((l) => l.data?.opiniao).filter(Boolean);
  const positivas = (campo) => opinioes.filter((o) => o[campo] === "sim").length;
  const completa = completas.length ? {
    diferencaAlinhamento: estat(difs.map((x) => Math.round(x * 10) / 10)),
    prontidaoAltaComRegistro: proporcao(alta.reduce((n, x) => n + x.comRegistro, 0), totalAltas),
    opiniaoStartup: { claro: proporcao(positivas("claro"), opinioes.length), mostrou: proporcao(positivas("mostrou"), opinioes.length) },
  } : null;
  return {
    versao: SAUDE_VERSAO,
    ...(completa ? { completa } : {}),
    tempos: { entradaAtePublicacao: estat(totais), porGrupo: Object.fromEntries(Object.entries(porGrupo).map(([g, v]) => [g, estat(v)])) },
    n2b: { ...n2b, faixa: [min, max], porGatilho },
    mudaramDepoisDaN2b: mudaram,
    desistenciasN2: exibirContagem(desistencias),
    atrasadasPorGrupo: Object.fromEntries(Object.entries(atrasadas).map(([g, n]) => [g, exibirContagem(n)])),
    dica,
  };
}
