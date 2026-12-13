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
