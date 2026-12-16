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

// Registration accepts an explicit, complete email; institutional aliases keep their stricter rules.
export function normalizeRegistrationEmail(value) {
  if (typeof value !== 'string') return null;
  const input=value.trim();
  if (input.length>100 || !/^[\x21-\x7e]+$/.test(input)) return null;
  const normalized=input.toLowerCase();
  const parts=normalized.split('@');
  if(parts.length!==2) return null;
  const [local,domain]=parts;
  if(domain===institutionalDomain) return normalizeInstitutionalIdentity(normalized);
  if(local.length>64 || !/^[a-z0-9_+%-]+(?:\.[a-z0-9_+%-]+)*$/.test(local)) return null;
  const labels=domain.split('.');
  if(labels.length<2 || !labels.every(x=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(x)) || !/^[a-z]{2,63}$/.test(labels.at(-1))) return null;
  return normalized;
}
