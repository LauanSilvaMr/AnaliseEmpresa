/**
 * CNPJ das empresas encaminhadas pelo formulário (Sistema Filho): opcional e nunca CPF (db/094).
 * Reaproveita a máscara e a verificação de dígitos compartilhadas com o servidor
 * (inclui o CNPJ alfanumérico), sem regra própria.
 */
import { checkLegalDocument } from '../../../../../shared/legal-document.mjs';
import { formatLegalDocument } from '../../../../../shared/input-masks.mjs';

/** Valor canônico enviado ao servidor (sem pontuação, letras em maiúsculas). */
export const soDigitos = (v: string) => v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 14);

export const mascaraCnpj = (v: string): string => formatLegalDocument('CNPJ', v);

export const cnpjValido = (v: string): boolean => checkLegalDocument('CNPJ', soDigitos(v)) !== null;
