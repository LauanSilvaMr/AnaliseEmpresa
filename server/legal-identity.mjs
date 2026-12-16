/**
 * GUIA DE LEITURA — server/legal-identity.mjs
 * Função: Validação do documento recebido e resumo seguro da identidade cadastral.
 * Efeitos: Normaliza CPF/CNPJ e mascara CPF nas respostas; não comprova regularidade cadastral.
 * Manutenção: Mensagens e apresentação. A validação dos dígitos e a unicidade no banco devem continuar
 *   compatíveis.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import { insist } from "./domain.mjs";
import { checkLegalDocument } from "../shared/legal-document.mjs";
export function validateLegalIdentity(type, input) {
  insist(
    ["CPF", "CNPJ"].includes(type),
    422,
    "DOCUMENT_TYPE_REQUIRED",
    "Escolha CPF do responsável legal ou CNPJ.",
  );
  const document = checkLegalDocument(type, input);
  insist(
    document,
    422,
    "INVALID_DOCUMENT",
    `${type} com formato ou dígitos verificadores inválidos.`,
  );
  return { type, document };
}

export function legalIdentitySummary(row) {
  // Sem registro ou sem documento (empresa do formulário, db/094): o CNPJ ainda precisa ser informado.
  if (!row || !row.document_type)
    return {
      registered: false,
      formatStatus: "PENDENTE_CADASTRO",
      registryStatus: "NAO_CONSULTADO",
    };
  return {
    registered: true,
    type: row.document_type,
    masked:
      (row.document_type === "CPF" ? "***.***.***-" : "**.***.***/****-") +
      row.document_value.slice(-2),
    formatStatus: "VALIDADO",
    registryStatus: row.profile?.registry?.status || "NAO_CONSULTADO",
    validatorVersion: "br-doc-1",
  };
}
