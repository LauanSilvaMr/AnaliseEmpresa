import { institutionalLogin } from './identity-policy.js';
export function loginIdentity(value, legacy=false) {
  if (typeof value !== 'string') return '';
  return legacy ? value.trim() : institutionalLogin(value);
}
