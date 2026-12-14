/**
 * Rascunho de devolutiva para a startup (item 5.1): texto montado só com modelos fixos por critério e
 * faixa de nota, sem geração livre. O analista revisa, edita e aprova; só depois o envio entra na fila
 * institucional (identity.communication).
 *
 * Entradas: a avaliação publicada (payload e resultado, com o método da versão dela) e o plano que o serviço
 * de avaliação já calcula (`next_track`, `gap_to_next_track`, `strongest_lever`, `action_plan_30_60_90`).
 * Âncoras: as do próprio método (com as âncoras 1 a 5 da 3.1 quando ativas).
 * Não leva notas de outras startups nem dados de pessoas.
 */
export const DEVOLUTIVA_VERSAO = "2026.12.1";

const PILAR = { maturity: "Maturidade", alignment: "Alinhamento ao DISEC", readiness: "Prontidão" };
const TRILHA = { CONVERTER: "Converter", DESENVOLVER: "Desenvolver", CONECTAR: "Conectar", NUTRIR: "Nutrir" };
const nomeTrilha = (t) => TRILHA[String(t ?? "").toUpperCase()] ?? String(t ?? "");
const num = (v) => Number(v).toFixed(1).replace(".", ",");

/** Modelos fixos por faixa de nota. `{c}` = critério; `{a}` = âncora da nota; `{p}` = âncora da próxima nota. */
export const MODELOS = Object.freeze({
  forte: "{c}: nota {n} de 5. O que vimos: {a}.",
  medio: "{c}: nota {n} de 5. Hoje: {a}. Para subir: {p}.",
  fraco: "{c}: nota {n} de 5. Hoje: {a}. Próximo passo: {p}.",
  contestarCompleta:
    "Se tiver evidência nova, envie em até {d} dias após esta devolutiva, indicando o critério e anexando a prova. A reavaliação é feita por outro analista. O resultado vale por {m} meses, com marcos de acompanhamento em 6 e 12 meses.",
  contestar:
    "Se discordar de alguma nota, responda a esta devolutiva indicando o critério e anexando a evidência. A equipe registra a evidência como contestada e revê a nota antes de uma nova publicação.",
});
const faixa = (n) => (n >= 4 ? "forte" : n === 3 ? "medio" : "fraco");
const preencher = (modelo, v) => modelo.replace(/\{(\w)\}/g, (_, k) => String(v[k] ?? ""));

/**
 * → `{ versao, titulo, secoes: [{ id, titulo, itens }], texto }`.
 * @param {{ empresa: string, metodo: object, versaoMetodo: number, payload: object, resultado: object, plano: object }} entrada
 */
export function montarDevolutiva({ empresa, metodo, versaoMetodo, payload, resultado, plano }) {
  const ancora = (c, n) => c.anchors?.[n] ?? c.anchors?.[String(n)] ?? "";
  const notas = (payload.scores || [])
    .map((s) => ({ s, c: metodo.criteria.find((c) => c.id === s.id) }))
    .filter(({ s, c }) => c && Number.isInteger(s.value));
  const linha = ({ s, c }) =>
    preencher(MODELOS[faixa(s.value)], { c: `${c.code} ${c.name}`, n: s.value, a: ancora(c, s.value), p: ancora(c, Math.min(5, s.value + 1)) });

  const fortes = notas.filter(({ s }) => s.value >= 4).map(linha);
  const alavanca = plano?.strongest_lever;
  const proxima = plano?.next_track ? nomeTrilha(plano.next_track) : null;
  const doPilar = notas.filter(({ s, c }) => s.value <= 3 && (!alavanca || c.pillar === alavanca)).sort((a, b) => a.s.value - b.s.value || b.c.weight - a.c.weight);
  const falta = proxima
    ? [
        `Para chegar à trilha ${proxima}, faltam ${num(plano.gap_to_next_track ?? 0)} ponto(s) em ${PILAR[alavanca] ?? alavanca}.`,
        ...doPilar.map(linha),
      ]
    : ["A empresa já está na trilha Converter: o próximo passo é a negociação direta (MOU, LOI ou pré-contrato)."];
  const plano306090 = (plano?.action_plan_30_60_90 || []).map((p) => `${p.horizon}: ${p.focus}. Entrega: ${p.deliverable}`);

  const secoes = [
    { id: "resultado", titulo: "Resultado", itens: [`Trilha ${nomeTrilha(resultado.status)} (metodologia DISEC, versão ${versaoMetodo}).`] },
    { id: "fortes", titulo: "Pontos fortes", itens: fortes.length ? fortes : ["Nenhum critério com nota 4 ou 5 nesta avaliação."] },
    { id: "falta", titulo: "O que falta para a próxima trilha", itens: falta },
    { id: "plano", titulo: "Plano de 30, 60 e 90 dias", itens: plano306090 },
    { id: "contestar", titulo: "Como contestar a avaliação", itens: [metodo.workflowPolicy?.contestDays ? preencher(MODELOS.contestarCompleta, { d: metodo.workflowPolicy.contestDays, m: metodo.validityMonths ?? 12 }) : MODELOS.contestar] },
  ];
  const titulo = `Devolutiva DISEC — ${String(empresa || "").trim()}`;
  const texto = [titulo, ...secoes.flatMap((s) => ["", s.titulo, ...s.itens.map((i) => `- ${i}`)])].join("\n");
  return { versao: DEVOLUTIVA_VERSAO, titulo, secoes, texto };
}
