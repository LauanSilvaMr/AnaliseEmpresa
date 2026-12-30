/**
 * Validade da avaliação DISEC (item 2.5, versão 2026.12.2). Regra escrita, sem IA.
 *
 * A trilha publicada vale `validityMonths` meses (padrão 12) a partir da publicação. Depois disso aparece como
 * "a reavaliar" no ranking e na ficha. Antes do prazo, uma evidência oficial nova (registro ANVISA, patente
 * INPI, contrato PNCP) registrada pelo radar depois da publicação sugere reavaliação. Nada muda a nota
 * publicada: é só o aviso para a equipe.
 * Versões do método sem `validityMonths` não têm prazo (devolve null).
 */
export const VALIDADE_VERSAO = "2026.12.2";
export const VALIDADE_PADRAO_MESES = 12;
/** Fonte do radar → tipo de evidência oficial que sugere reavaliação. */
export const TIPO_POR_FONTE = Object.freeze({ ANVISA: "registro", INPI: "patente", PNCP: "contrato" });
export const ROTULO_VALIDADE = Object.freeze({
  VIGENTE: "Vigente",
  REAVALIACAO_SUGERIDA: "Reavaliação sugerida",
  A_REAVALIAR: "A reavaliar",
});

/** Soma meses no calendário (UTC), limitando ao último dia do mês (31/01 + 1 mês = 28/02 ou 29/02). */
export function somarMeses(iso, meses) {
  const d = new Date(iso);
  const dia = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + meses);
  const ultimo = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(dia, ultimo));
  return d.toISOString();
}

/**
 * Situação de validade de uma avaliação publicada.
 * `evidenciasOficiais`: [{ fonte: 'ANVISA'|'INPI'|'PNCP', em: data em que o radar registrou }].
 */
export function validadeDaAvaliacao({ publicadaEm, validityMonths, agora = Date.now(), evidenciasOficiais = [] }) {
  if (!publicadaEm || !Number.isInteger(validityMonths) || validityMonths < 1) return null;
  const inicio = Date.parse(publicadaEm);
  if (!Number.isFinite(inicio)) return null;
  const venceEm = somarMeses(publicadaEm, validityMonths);
  const hoje = typeof agora === "number" ? agora : Date.parse(agora);
  if (hoje >= Date.parse(venceEm))
    return { estado: "A_REAVALIAR", venceEm, motivo: `Avaliação publicada há mais de ${validityMonths} meses: a trilha precisa ser reavaliada.` };
  const novas = evidenciasOficiais.filter((e) => TIPO_POR_FONTE[e?.fonte] && Date.parse(e.em) > inicio);
  if (novas.length) {
    const tipos = [...new Set(novas.map((e) => TIPO_POR_FONTE[e.fonte]))].sort();
    return { estado: "REAVALIACAO_SUGERIDA", venceEm, motivo: `Nova evidência oficial depois da publicação (${tipos.join(", ")}): considere reavaliar antes do prazo.` };
  }
  return { estado: "VIGENTE", venceEm, motivo: null };
}
