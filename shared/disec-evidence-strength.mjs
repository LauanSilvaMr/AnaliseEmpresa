/**
 * Força da evidência de cada nota DISEC (item 2.4, versão 2026.12.2). Regra escrita, sem IA.
 *
 * Níveis: `declarada` (a startup disse), `documento` (enviou comprovante) e `fonte_oficial` (ANVISA, INPI,
 * PNCP, Receita, edital conferido). O analista escolhe o nível na nota (`forca`); sem escolha, a força é
 * derivada da proveniência que já existe:
 *  - link de domínio oficial (gov.br, ANVISA, INPI, PNCP, Receita) na evidência → `fonte_oficial`;
 *  - fonte oficial marcada como consultada na N1 (3.3), com link ou anotação da evidência → `fonte_oficial`;
 *  - anexo confirmado para o critério (validação CONFIRMED de um ATTACHMENT) → `documento`;
 *  - resposta preenchida pela startup (`filledBy: 'startup'`) → `declarada`;
 *  - caso contrário, sem força definida (null).
 * A regra "evidência obrigatória acima de 3" continua valendo; a força não altera a nota.
 */
export const FORCA_VERSAO = "2026.12.2";
export const FORCAS = Object.freeze([
  ["declarada", "Declarada (a startup disse)"],
  ["documento", "Documento (comprovante enviado)"],
  ["fonte_oficial", "Fonte oficial (ANVISA, INPI, PNCP, Receita, edital conferido)"],
]);
export const FORCA_IDS = Object.freeze(FORCAS.map(([id]) => id));

const FONTE_OFICIAL_CONSULTADA = /^(ANVISA|INPI|PNCP|Receita|CNAE|Município IBGE|Resultados de editais)/i;
const LINK_OFICIAL = /https?:\/\/(?:[a-z0-9-]+\.)*(?:gov\.br|anvisa\.gov\.br|inpi\.gov\.br|pncp\.gov\.br)(?:[/?#:]|\s|$)/i;

/** Força derivada da proveniência (sem a escolha do analista). */
export function forcaDerivada(score, payload = {}) {
  if (!score || score.value === null || score.value === undefined) return null;
  if (LINK_OFICIAL.test(String(score.evidence ?? ""))) return "fonte_oficial";
  if (String(score.evidence ?? "").trim() && (score.consultas || []).some((x) => FONTE_OFICIAL_CONSULTADA.test(String(x?.fonte ?? "")))) return "fonte_oficial";
  const anexoConfirmado = (payload.evidenceValidations || []).some(
    (v) => v?.criterionId === score.id && v.state === "CONFIRMED" && String(v.sourceRef ?? "").startsWith("attachment:"),
  );
  if (anexoConfirmado) return "documento";
  if (score.filledBy === "startup") return "declarada";
  return null;
}

/** Força da nota: a escolhida pelo analista ou, sem escolha, a derivada. */
export function forcaDaNota(score, payload = {}) {
  return FORCA_IDS.includes(score?.forca) ? score.forca : forcaDerivada(score, payload);
}
