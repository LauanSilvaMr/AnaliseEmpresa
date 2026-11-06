/**
 * GUIA DE LEITURA — shared/input-masks.mjs
 * Função: Formatação de documento, CNAE, telefone e contagens para apresentação.
 * Efeitos: Converte valores e máscaras sem persistência ou comprovação cadastral.
 * Manutenção: Máscaras e formatos; não alterar o valor canônico necessário à validação e à busca por
 *   documento.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
export const digitsOnly = (value) => String(value ?? "").replace(/\D/g, "");
function grouped(raw, groups, separators) {
  let out = "",
    pos = 0;
  groups.forEach((size, i) => {
    if (raw.length > pos) {
      if (i) out += separators[i - 1];
      out += raw.slice(pos, pos + size);
    }
    pos += size;
  });
  return out;
}
export function formatLegalDocument(type, value) {
  const raw =
    type === "CPF"
      ? digitsOnly(value).slice(0, 11)
      : String(value ?? "")
          .toUpperCase()
          .replace(/[^A-Z0-9]/g, "")
          .slice(0, 14);
  return type === "CPF"
    ? grouped(raw, [3, 3, 3, 2], [".", ".", "-"])
    : grouped(raw, [2, 3, 3, 4, 2], [".", ".", "/", "-"]);
}
export function formatCnae(value) {
  return grouped(digitsOnly(value).slice(0, 7), [4, 1, 2], ["-", "/"]);
}
export function normalizePhone(value) {
  if (!value) return "";
  let d = digitsOnly(value);
  if (d.startsWith("55") && (d.length === 12 || d.length === 13))
    d = d.slice(2);
  return /^[1-9]{2}\d{8,9}$/.test(d) ? "+55" + d : null;
}
export function formatPhone(value) {
  let d = digitsOnly(value);
  if (d.startsWith("55") && d.length > 11) d = d.slice(2);
  d = d.slice(0, 11);
  if (!d) return "";
  const area = d.slice(0, 2),
    rest = d.slice(2),
    cut = rest.length > 8 ? 5 : 4;
  return (
    "(" +
    area +
    (d.length >= 2 ? ") " : "") +
    rest.slice(0, cut) +
    (rest.length > cut ? "-" + rest.slice(cut) : "")
  );
}
export const formatCount = (value) =>
  new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 }).format(
    Number(value) || 0,
  );
