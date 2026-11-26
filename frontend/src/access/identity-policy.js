// Generated from shared/institutional-identity.mjs by npm run build.
// ADTIS ID policy for new identities. Existing credentials keep their own login.
export const institutionalDomain = 'adtis.org.br';
const reserved = new Set(['admin','administrador','administrator','lsnadmin','root','suporte','seguranca','acesso','notificacoes','postmaster','abuse','sistema','system','adtis','noreply','no']);
export function normalizeInstitutionalIdentity(value) {
  if (typeof value !== 'string') return null;
  // Reject non-ASCII before case conversion: Unicode folding must not create an alias.
  const input = value.trim();
  if (!/^[\x21-\x7e]+$/.test(input)) return null;
  const parts = input.toLowerCase().split('@');
  if (parts.length > 2 || (parts.length === 2 && parts[1] !== institutionalDomain)) return null;
  const local = parts[0];
  if (local.length < 3 || local.length > 64 || !/^[a-z0-9]+(?:\.[a-z0-9]+)*$/.test(local) || reserved.has(local.split('.')[0])) return null;
  return local + '@' + institutionalDomain;
}
// Keep explicit legacy login addresses and the protected original account usable.
export function institutionalLogin(value) {
  if (typeof value !== 'string') return value;
  return normalizeInstitutionalIdentity(value) || value.trim();
}
