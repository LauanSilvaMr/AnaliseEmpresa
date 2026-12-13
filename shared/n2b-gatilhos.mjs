/**
 * GUIA DE LEITURA — shared/n2b-gatilhos.mjs
 * Função: item 5.4 da fase "Melhoria geral" — N2b condicional, por gatilho escrito. Regras puras e
 *   versionadas (sem IA). Cada regra devolve `{ code, motivo }`.
 *   - N2B-BORDA: Maturidade ou Alinhamento dentro da zona de revisão (`reviewBand`, padrão 55–65).
 *   - N2B-INCOMPLETO: algum pilar abaixo da cobertura mínima (2.1) depois da N2a.
 *   - N2B-COERENCIA: alerta de coerência de nível "bloqueio", ou aviso de fonte oficial (COH-A4-FONTE),
 *     não resolvido na N2a.
 *   - N2B-DECISOR: decisor ausente na N2a.
 *   - N2B-CONVERTER: trilha provável Converter (aprofundar antes de recomendar a admissão).
 * Encaixe no fluxo (sem fases novas): a N2 ocupa as etapas 3 e 4. Ao concluir a N2a, o servidor calcula os
 *   gatilhos. Sem gatilho, a N2 segue para a revisão com o registro "N2b não necessária". Com gatilho, a N2b
 *   é marcada com os motivos e o roteiro traz só os pontos dos motivos (30 minutos, configurável no método
 *   em `n2bMinutes`). O analista pode dispensar um gatilho ou pedir uma N2b sem gatilho, sempre com
 *   justificativa escrita; as duas ações ficam registradas no fluxo e na auditoria da rota.
 */
export const N2B_VERSAO = "2026.12.2";
export const N2B_MINUTOS_PADRAO = 30;
export const BANDA_PADRAO = Object.freeze([55, 65]);
export const JUSTIFICATIVA_MINIMA = 20;

export const GATILHOS = Object.freeze({
  "N2B-BORDA": "Nota na zona de revisão do corte",
  "N2B-INCOMPLETO": "Pilar abaixo da cobertura mínima",
  "N2B-COERENCIA": "Alerta de coerência não resolvido",
  "N2B-DECISOR": "Decisor ausente na N2a",
  "N2B-CONVERTER": "Trilha provável Converter",
});

const PILAR = { maturity: "Maturidade", alignment: "Alinhamento", readiness: "Prontidão" };

/** Pergunta da N2b para cada gatilho (só os pontos dos motivos entram no roteiro). */
const PONTO = {
  "N2B-BORDA": "Revisar com a startup os critérios do pilar que ficou na borda do corte, com evidência.",
  "N2B-INCOMPLETO": "Completar os critérios em branco do pilar sem cobertura mínima.",
  "N2B-COERENCIA": "Resolver o alerta de coerência com documento ou fonte oficial.",
  "N2B-DECISOR": "Repetir os pontos decisivos com quem decide pela empresa presente.",
  "N2B-CONVERTER": "Aprofundar com alguém técnico da área ou da âncora antes de recomendar a admissão.",
};

/**
 * Gatilhos da N2b a partir do resultado da N2a.
 * @param {{ resultado: { notes?: Record<string, number|null>, incompletePillars?: string[], status?: string }, method?: { reviewBand?: number[] },
 *   alertas?: Array<{ code: string, level: string, criterion?: string }>, decisor?: boolean|null }} e
 * @returns {Array<{ code: string, motivo: string }>}
 */
export function gatilhosN2b({ resultado, method, alertas = [], decisor }) {
  const out = [];
  const [min, max] = Array.isArray(method?.reviewBand) ? method.reviewBand : BANDA_PADRAO;
  const borda = ["maturity", "alignment"].filter((p) => typeof resultado?.notes?.[p] === "number" && resultado.notes[p] >= min && resultado.notes[p] <= max);
  if (borda.length)
    out.push({ code: "N2B-BORDA", motivo: `${borda.map((p) => `${PILAR[p]} ${Math.round(resultado.notes[p] * 10) / 10}`).join(" e ")} na zona de revisão (${min} a ${max}).` });
  const incompletos = resultado?.incompletePillars || [];
  if (incompletos.length) out.push({ code: "N2B-INCOMPLETO", motivo: `${incompletos.map((p) => PILAR[p] ?? p).join(" e ")} abaixo da cobertura mínima depois da N2a.` });
  const coerencia = alertas.filter((a) => a.level === "bloqueio" || a.code === "COH-A4-FONTE");
  if (coerencia.length) out.push({ code: "N2B-COERENCIA", motivo: `Não resolvido na N2a: ${coerencia.map((a) => `${a.code}${a.criterion ? ` (${a.criterion})` : ""}`).join(", ")}.` });
  if (decisor === false) out.push({ code: "N2B-DECISOR", motivo: "O decisor não participou da N2a." });
  if (resultado?.status === "Converter") out.push({ code: "N2B-CONVERTER", motivo: "Trilha provável Converter: aprofundar antes de recomendar a admissão." });
  return out;
}

/** Roteiro da N2b: só os pontos dos motivos, com o tempo do método (padrão 30 minutos). */
export function roteiroN2b(gatilhos, method) {
  const minutos = Number.isInteger(method?.n2bMinutes) && method.n2bMinutes >= 10 && method.n2bMinutes <= 120 ? method.n2bMinutes : N2B_MINUTOS_PADRAO;
  return { minutos, pontos: gatilhos.map((g) => ({ code: g.code, motivo: g.motivo, ponto: PONTO[g.code] ?? g.motivo })) };
}

const texto = (t) => typeof t === "string" && t.trim().length >= JUSTIFICATIVA_MINIMA && t.length <= 2000;

/**
 * Decisão da N2b depois da N2a. `n2b` anterior guarda dispensas e pedido. Devolve o novo registro:
 * `{ necessaria, gatilhos, pendentes, dispensas, pedido, roteiro?, registro, calculadoEm }`.
 */
export function decidirN2b(gatilhos, anterior = {}, { method, agora = new Date().toISOString() } = {}) {
  const dispensas = anterior.dispensas || [];
  const dispensados = new Set(dispensas.map((d) => d.code));
  const pendentes = gatilhos.filter((g) => !dispensados.has(g.code));
  const pedido = anterior.pedido || null;
  const necessaria = pendentes.length > 0 || Boolean(pedido);
  // `n2a`: nota e trilha calculadas ao fim da N2a (5.7 mede se a nota mudou depois da N2b).
  const base = { necessaria, gatilhos, pendentes, dispensas, pedido, calculadoEm: agora, versao: N2B_VERSAO, ...(anterior.n2a ? { n2a: anterior.n2a } : {}) };
  if (!necessaria) return { ...base, registro: gatilhos.length ? "N2b dispensada com justificativa" : "N2b não necessária" };
  const motivos = pedido ? [...pendentes, { code: "N2B-PEDIDA", motivo: `Pedida pelo analista: ${pedido.justificativa}` }] : pendentes;
  return { ...base, registro: "N2b marcada", roteiro: roteiroN2b(motivos, method), ...(anterior.realizada ? { realizada: anterior.realizada } : {}) };
}

/** Dispensa de um gatilho (justificativa escrita, ≥ 20 caracteres). Lança TypeError se inválida. */
export function dispensarGatilho(n2b, code, justificativa, por, agora = new Date().toISOString()) {
  if (!n2b?.gatilhos?.some((g) => g.code === code)) throw new TypeError("Gatilho não encontrado nesta N2b.");
  if (!texto(justificativa)) throw new TypeError(`Justifique a dispensa com pelo menos ${JUSTIFICATIVA_MINIMA} caracteres.`);
  if (n2b.dispensas?.some((d) => d.code === code)) throw new TypeError("Este gatilho já foi dispensado.");
  return { ...n2b, dispensas: [...(n2b.dispensas || []), { code, justificativa: justificativa.trim(), por, em: agora }] };
}

/** Pedido de N2b sem gatilho (justificativa escrita, ≥ 20 caracteres). */
export function pedirN2b(n2b, justificativa, por, agora = new Date().toISOString()) {
  if (!texto(justificativa)) throw new TypeError(`Justifique o pedido com pelo menos ${JUSTIFICATIVA_MINIMA} caracteres.`);
  return { ...(n2b || { gatilhos: [], dispensas: [] }), pedido: { justificativa: justificativa.trim(), por, em: agora } };
}

/** A N2 pode seguir para a revisão? Só quando a N2b foi decidida e, se necessária, realizada. */
export const n2bResolvida = (n2b) => Boolean(n2b) && (!n2b.necessaria || Boolean(n2b.realizada));
