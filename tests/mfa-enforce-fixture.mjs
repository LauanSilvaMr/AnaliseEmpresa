// A migração 115 desligou a exigência de MFA, mas o mecanismo (TOTP, recuperação, bloqueio) continua no código.
// Só no banco descartável: religa a exigência com as definições originais, para o mecanismo seguir testado.
import { readFileSync } from 'node:fs';
const definicao = (arquivo, nome) => {
  const sql = readFileSync(new URL('../db/' + arquivo, import.meta.url), 'utf8');
  const inicio = sql.indexOf('CREATE OR REPLACE FUNCTION identity.' + nome);
  const corpo = sql.indexOf('AS $$', inicio) + 5;
  return sql.slice(inicio, sql.indexOf('$$;', corpo) + 3);
};
export async function religarMfa(root) {
  await root.query(definicao('100_superadmin_mfa_only.sql', 'mfa_needed'));
  await root.query(definicao('107_mfa_disec_edit.sql', 'require_privileged_mfa'));
}
