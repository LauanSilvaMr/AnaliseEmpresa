/**
 * GUIA DE LEITURA — shared/fluxo-enxuto.mjs
 * Função: BLOCO 5 da fase "Melhoria geral" (fluxo enxuto). Regras puras, escritas e versionadas (sem IA).
 *   5.1 · Coleta em paralelo: lista curta de documentos opcionais, configurável no método (`documentList`),
 *         pedida de uma vez quando a startup entra na triagem (workflow.document_request, tabela existente).
 *         Cada documento recebido alimenta a força da evidência (2.4) como "documento".
 * Princípio: coleta primeiro, reunião depois; a velocidade vem de fazer em paralelo e agendar cedo.
 */
export const FLUXO_VERSAO = "2026.12.2";

/** 5.1 · Documentos padrão: todos opcionais; podem chegar depois da N1, até a N2. */
export const DOCUMENTOS_PADRAO = Object.freeze([
  Object.freeze({ id: "apresentacao", titulo: "Apresentação da empresa", motivo: "Apresentação da solução e da equipe (opcional).", criterios: Object.freeze(["A1", "A3"]) }),
  Object.freeze({ id: "clientes", titulo: "Prova de clientes ou pilotos", motivo: "Contrato, carta ou relatório de um cliente ou piloto (opcional).", criterios: Object.freeze(["A2"]) }),
  Object.freeze({ id: "registro", titulo: "Comprovante de protocolo ou registro", motivo: "Protocolo ou registro na ANVISA ou no INPI, se houver (opcional).", criterios: Object.freeze(["A4"]) }),
  Object.freeze({ id: "fomento", titulo: "Comprovante de fomento", motivo: "Termo de outorga, contrato ou comprovante de investimento, se houver (opcional).", criterios: Object.freeze(["A5"]) }),
]);

/** Prefixo do título dos pedidos criados pela coleta em paralelo (identifica o pedido sem coluna nova). */
export const PREFIXO_DOCUMENTO = "Coleta inicial · ";

/** Lista do método (campo `documentList`) ou a padrão. */
export function documentosDoMetodo(method) {
  return Array.isArray(method?.documentList) && documentosValidos(method.documentList) ? method.documentList : DOCUMENTOS_PADRAO;
}

/** Valida `documentList` do método: até 8 itens com id, título, motivo (≥ 8 caracteres) e códigos de critério. */
export function documentosValidos(lista, method) {
  if (lista === undefined) return true;
  if (!Array.isArray(lista) || lista.length < 1 || lista.length > 8) return false;
  const codigos = method ? new Set(method.criteria.map((c) => c.code)) : null;
  const ids = new Set();
  return lista.every((d) => {
    const ok = d && typeof d === "object" && typeof d.id === "string" && /^[a-z0-9-]{1,30}$/.test(d.id) && !ids.has(d.id) &&
      typeof d.titulo === "string" && d.titulo.trim().length > 0 && d.titulo.length <= 120 &&
      typeof d.motivo === "string" && d.motivo.trim().length >= 8 && d.motivo.length <= 400 &&
      Array.isArray(d.criterios) && d.criterios.every((c) => typeof c === "string" && (!codigos || codigos.has(c)));
    ids.add(d?.id);
    return ok;
  });
}

/** Pedidos a criar: os da lista que ainda não existem para a startup (pelo título). */
export function pedidosACriar(lista, existentes = []) {
  const titulos = new Set(existentes.map((x) => x?.title));
  return lista.filter((d) => !titulos.has(PREFIXO_DOCUMENTO + d.titulo)).map((d) => ({ title: PREFIXO_DOCUMENTO + d.titulo, reason: d.motivo }));
}

const RECEBIDO = new Set(["SENT", "REVIEWING", "APPROVED"]);
/** Situação da coleta: documentos já recebidos e os ainda a receber (pedidos da coleta inicial). */
export function situacaoDocumentos(pedidos = []) {
  const da = pedidos.filter((p) => typeof p?.title === "string" && p.title.startsWith(PREFIXO_DOCUMENTO) && p.state !== "UNLINKED");
  const nome = (p) => p.title.slice(PREFIXO_DOCUMENTO.length);
  return {
    recebidos: da.filter((p) => RECEBIDO.has(p.state)).map(nome),
    aReceber: da.filter((p) => !RECEBIDO.has(p.state)).map(nome),
  };
}

/* ------------------------------------------------------------------ 5.2 · reunião agendada no início da N1 */

/** Sugestão padrão da data da N2: 10 dias corridos depois da abertura da N1 (configurável no método). */
export const DIAS_ATE_N2_PADRAO = 10;
/** Alerta na fila quando a N1 não está concluída a 2 dias (corridos) da reunião. */
export const ALERTA_N1_DIAS = 2;

const diaUTC = (iso) => new Date(iso + "T12:00:00Z");
const isoUTC = (d) => d.toISOString().slice(0, 10);

/** Data sugerida da N2 (AAAA-MM-DD): `hoje` + dias corridos (método `meetingLeadDays`), adiada para dia útil. */
export function sugestaoDataN2(hoje, method) {
  const dias = Number.isInteger(method?.meetingLeadDays) && method.meetingLeadDays >= 1 && method.meetingLeadDays <= 60 ? method.meetingLeadDays : DIAS_ATE_N2_PADRAO;
  const d = diaUTC(typeof hoje === "string" ? hoje.slice(0, 10) : isoUTC(new Date(hoje)));
  d.setUTCDate(d.getUTCDate() + dias);
  while ([0, 6].includes(d.getUTCDay())) d.setUTCDate(d.getUTCDate() + 1);
  return isoUTC(d);
}

/** Dias corridos de `hoje` até a reunião (negativo se já passou). */
export function diasAteReuniao(reuniao, hoje) {
  if (!reuniao?.data || !/^\d{4}-\d{2}-\d{2}$/.test(reuniao.data)) return null;
  const h = typeof hoje === "string" ? hoje.slice(0, 10) : isoUTC(new Date(hoje));
  return Math.round((diaUTC(reuniao.data) - diaUTC(h)) / 86400000);
}

/**
 * Alerta da fila: N1 (etapa 2) ainda não concluída a até 2 dias da reunião marcada.
 * → `{ code: 'N1_PERTO_DA_REUNIAO', dias, texto }` ou null.
 */
export function alertaReuniaoN1({ etapa, reuniao }, hoje) {
  if (Number(etapa) !== 2) return null;
  const dias = diasAteReuniao(reuniao, hoje);
  if (dias === null || dias > ALERTA_N1_DIAS) return null;
  const quando = dias < 0 ? `a reunião era há ${-dias} dia(s)` : dias === 0 ? "a reunião é hoje" : `a reunião é em ${dias} dia(s)`;
  return { code: "N1_PERTO_DA_REUNIAO", dias, texto: `N1 não concluída e ${quando}.` };
}

/**
 * 5.2 · A reunião entra no cálculo de prazo da N1: o vencimento não passa de 2 dias antes da reunião.
 * Recebe o prazo de shared/prazos.mjs (statusPrazo) e devolve o ajustado (mesma forma) com `motivo`.
 */
export function prazoN1ComReuniao(prazo, reuniao, hoje) {
  if (!prazo || prazo.grupo !== "N1" || !reuniao?.data) return prazo;
  const limite = diaUTC(reuniao.data);
  limite.setUTCDate(limite.getUTCDate() - ALERTA_N1_DIAS);
  const lim = isoUTC(limite);
  if (lim >= prazo.vence) return prazo;
  const h = typeof hoje === "string" ? hoje.slice(0, 10) : isoUTC(new Date(hoje));
  const diasRestantes = Math.round((diaUTC(lim) - diaUTC(h)) / 86400000);
  const status = h > lim ? "atrasada" : h === lim ? "vence-hoje" : diasRestantes <= ALERTA_N1_DIAS ? "vence-em-breve" : "no-prazo";
  return { ...prazo, vence: lim, diasRestantes, status, motivo: `Reunião da N2 em ${reuniao.data}: a N1 fecha 2 dias antes.` };
}

/* ------------------------------------------------------------------ 5.5 · revisão seletiva antes da publicação */

/**
 * O segundo olhar (validação por outro analista, etapa 6) é obrigatório só para: trilha Converter, nota na
 * zona de revisão (55–65) e avaliações em que a N2b foi dispensada. Nos demais casos a publicação segue sem
 * segunda revisão (o fluxo de validação continua disponível para quem pedir).
 * @param {{ result?: { status?: string, reviewBandPillars?: string[] }, n2b?: { dispensas?: Array<{code:string}> } }} e
 * @returns {{ obrigatorio: boolean, motivos: string[] }}
 */
export function segundoOlharObrigatorio({ result, n2b } = {}) {
  const motivos = [];
  if (result?.status === "Converter") motivos.push("Trilha Converter");
  if ((result?.reviewBandPillars || []).length) motivos.push("Nota na zona de revisão do corte");
  if ((n2b?.dispensas || []).length) motivos.push(`N2b dispensada (${n2b.dispensas.map((d) => d.code).join(", ")})`);
  return { obrigatorio: motivos.length > 0, motivos };
}
