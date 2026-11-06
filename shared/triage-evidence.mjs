/**
 * GUIA DE LEITURA — shared/triage-evidence.mjs
 * Função: Tipos, validação e resumo das referências documentais da triagem.
 * Efeitos: Verifica campos, situação e datas; calcula pendências por evidência.
 * Manutenção: Tipos e regras de validade. Referência documental não equivale a upload, autenticidade ou
 *   validação automática.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
export const evidenceTypes = {
  CONSTITUICAO: "Constituição ou registro da empresa",
  VINCULO: "Vínculo do responsável",
  SOLUCAO: "Apresentação ou evidência da solução",
  REGULATORIO: "Documento regulatório",
  OUTRO: "Outro documento",
};
export function validDate(value) {
  return (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
  );
}
export const localDate = (now = Date.now()) =>
  new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/Fortaleza",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(now));
export function validateEvidence(input) {
  if (
    !input ||
    typeof input !== "object" ||
    Array.isArray(input) ||
    Object.keys(input).some(
      (k) =>
        ![
          "type",
          "title",
          "reference",
          "status",
          "validUntil",
          "note",
        ].includes(k),
    )
  )
    throw Error("Campos da referência inválidos.");
  const e = {};
  for (const [k, max] of Object.entries({
    title: 120,
    reference: 1000,
    note: 1000,
    validUntil: 10,
  })) {
    const v = input[k] ?? "";
    if (typeof v !== "string" || v.trim().length > max)
      throw Error("Revise os limites dos campos da referência.");
    e[k] = v.trim();
  }
  if (
    !Object.hasOwn(evidenceTypes, input.type) ||
    !["RECEBIDO", "VALIDADO"].includes(input.status) ||
    e.title.length < 3 ||
    e.reference.length < 3
  )
    throw Error("Informe o tipo, título, origem e situação do documento.");
  if (e.validUntil && !validDate(e.validUntil))
    throw Error("Data de validade inválida.");
  if (/^[a-z][a-z0-9+.-]*:/i.test(e.reference)) {
    let u;
    try {
      u = new URL(e.reference);
    } catch {}
    if (
      !u ||
      !["https:", "http:"].includes(u.protocol) ||
      u.username ||
      u.password
    )
      throw Error(
        "Use um endereço HTTP/HTTPS sem credenciais, ou uma localização descritiva.",
      );
  }
  return { ...e, type: input.type, status: input.status };
}
export function evidenceStats(records = [], type = "CNPJ", now = Date.now()) {
  const active = records.filter((e) => !e.archivedAt),
    today = localDate(now);
  const expired = active.filter((e) => e.validUntil && e.validUntil < today);
  const valid = active.filter(
    (e) => e.status === "VALIDADO" && (!e.validUntil || e.validUntil >= today),
  );
  const required = type === "CPF" ? ["VINCULO"] : ["CONSTITUICAO", "VINCULO"];
  return {
    total: active.length,
    expired: expired.length,
    pending: active.filter((e) => e.status !== "VALIDADO").length,
    validated: valid.length,
    missing: required.filter((t) => !valid.some((e) => e.type === t)),
    archived: records.length - active.length,
  };
}
