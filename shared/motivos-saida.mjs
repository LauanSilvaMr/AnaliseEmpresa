/**
 * Motivo estruturado de não seguimento (item 5.2): lista fixa e versionada, texto opcional curto, e
 * relatório agregado que só mostra grupos com 5 ou mais (abaixo disso, "menos de 5").
 */
export const MOTIVOS_SAIDA_VERSAO = 1;
export const MOTIVOS_SAIDA = Object.freeze({
  DESISTIU: "Desistiu",
  NAO_ELEGIVEL: "Não elegível",
  SEM_RETORNO: "Sem retorno",
  OUTRO_PROGRAMA: "Foi para outro programa",
});
export const TEXTO_MAXIMO = 280;
export const GRUPO_MINIMO = 5;
export const MENOS_DE_5 = "menos de 5";

/** Valida o motivo de saída; lança erro com `code` se faltar ou for inválido. */
export function validarMotivoSaida(entrada) {
  const motivo = entrada?.motivo;
  if (!motivo || !Object.hasOwn(MOTIVOS_SAIDA, motivo))
    throw Object.assign(new Error(`Informe o motivo da saída: ${Object.values(MOTIVOS_SAIDA).join(", ")}.`), { code: "EXIT_REASON_REQUIRED" });
  const texto = entrada.texto === undefined || entrada.texto === null ? "" : entrada.texto;
  if (typeof texto !== "string" || texto.trim().length > TEXTO_MAXIMO)
    throw Object.assign(new Error(`O texto do motivo tem até ${TEXTO_MAXIMO} caracteres.`), { code: "EXIT_REASON_TEXT" });
  return { motivo, texto: texto.trim(), versao: MOTIVOS_SAIDA_VERSAO };
}

/**
 * Agregado por motivo e por vertical: `saidas` `[{ motivo, vertical }]`. Grupos com menos de 5 saem como
 * `{ total: null, rotulo: "menos de 5" }`, e o texto livre nunca entra no relatório.
 */
export function agregadoMotivos(saidas) {
  const contar = (chave) => {
    const m = new Map();
    for (const s of saidas) m.set(chave(s), (m.get(chave(s)) ?? 0) + 1);
    return m;
  };
  const mostrar = (n) => (n >= GRUPO_MINIMO ? { total: n, rotulo: String(n) } : { total: null, rotulo: MENOS_DE_5 });
  const porMotivo = contar((s) => s.motivo);
  const porMotivoVertical = contar((s) => `${s.motivo}|${s.vertical || "SEM_VERTICAL"}`);
  return {
    versao: MOTIVOS_SAIDA_VERSAO,
    porMotivo: Object.keys(MOTIVOS_SAIDA).map((motivo) => ({ motivo, nome: MOTIVOS_SAIDA[motivo], ...mostrar(porMotivo.get(motivo) ?? 0) })),
    porMotivoEVertical: [...porMotivoVertical.entries()]
      .map(([k, n]) => {
        const [motivo, vertical] = k.split("|");
        return { motivo, vertical, ...mostrar(n) };
      })
      .sort((a, b) => a.motivo.localeCompare(b.motivo) || a.vertical.localeCompare(b.vertical)),
  };
}
