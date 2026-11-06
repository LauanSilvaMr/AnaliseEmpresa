/**
 * GUIA DE LEITURA — shared/legal-document.mjs
 * Função: Verificação comum de formato e dígitos de CPF/CNPJ, incluindo formato alfanumérico suportado.
 * Efeitos: Normaliza e valida o documento localmente, sem consultar serviços externos.
 * Manutenção: Algoritmo somente com revisão e testes; manter compatibilidade com valid_legal_document no
 *   PostgreSQL.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
// Syntax/check digits only: no registry, identity or ownership confirmation.
export function checkLegalDocument(type, input) {
  if (
    !["CPF", "CNPJ"].includes(type) ||
    typeof input !== "string" ||
    input.length > 32 ||
    !/^[a-zA-Z0-9.\/\s-]+$/.test(input)
  )
    return null;
  const document = input.toUpperCase().replace(/[.\/\s-]/g, "");
  const digit = (text, weights) => {
    const sum = [...text].reduce(
        (n, c, i) => n + (c.charCodeAt(0) - 48) * weights[i],
        0,
      ),
      r = sum % 11;
    return String(r < 2 ? 0 : 11 - r);
  };
  let valid = false;
  if (
    type === "CPF" &&
    /^\d{11}$/.test(document) &&
    !/^([0-9])\1+$/.test(document)
  ) {
    valid =
      digit(document.slice(0, 9), [10, 9, 8, 7, 6, 5, 4, 3, 2]) ===
        document[9] &&
      digit(document.slice(0, 10), [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]) ===
        document[10];
  }
  if (
    type === "CNPJ" &&
    /^[A-Z0-9]{12}\d{2}$/.test(document) &&
    !/^([A-Z0-9])\1+$/.test(document)
  ) {
    valid =
      digit(document.slice(0, 12), [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) ===
        document[12] &&
      digit(document.slice(0, 13), [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) ===
        document[13];
  }
  return valid ? document : null;
}
