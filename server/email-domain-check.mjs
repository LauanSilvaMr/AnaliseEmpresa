/**
 * GUIA DE LEITURA — server/email-domain-check.mjs
 * Função: Confere se o domínio de um e-mail existe e recebe mensagens (registro MX no DNS).
 * Efeitos: Somente consulta DNS (nenhum e-mail é enviado). Resultado em cache na memória.
 * Manutenção: Falha de DNS ou tempo esgotado retornam "unknown" e não bloqueiam a pessoa;
 *   só "no-mail" (domínio inexistente, sem MX ou com MX nulo) recusa o e-mail.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import { promises as dns } from "node:dns";

const OK_TTL = 6 * 60 * 60 * 1000;
const NO_MAIL_TTL = 30 * 60 * 1000;
const UNKNOWN_TTL = 60 * 1000;
const MAX_ENTRIES = 5000;

export function createEmailDomainChecker({ resolveMx = (d) => dns.resolveMx(d), clock = () => Date.now(), timeoutMs = 3000 } = {}) {
  const cache = new Map();
  const pending = new Map();
  async function lookup(domain) {
    let timer;
    try {
      const records = await Promise.race([
        resolveMx(domain),
        new Promise((_, reject) => { timer = setTimeout(() => reject(Object.assign(Error("timeout"), { code: "ETIMEOUT" })), timeoutMs); }),
      ]);
      // MX nulo (RFC 7505): o domínio declara que não recebe e-mail.
      const usable = (records || []).filter((r) => r && r.exchange && r.exchange !== ".");
      return usable.length ? "ok" : "no-mail";
    } catch (error) {
      return ["ENOTFOUND", "ENODATA", "NXDOMAIN"].includes(error?.code) ? "no-mail" : "unknown";
    } finally {
      clearTimeout(timer);
    }
  }
  return async function check(domain) {
    const key = String(domain || "").toLowerCase();
    const hit = cache.get(key);
    if (hit && hit.until > clock()) return hit.status;
    if (pending.has(key)) return pending.get(key);
    const job = lookup(key).then((status) => {
      if (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value);
      cache.set(key, { status, until: clock() + (status === "ok" ? OK_TTL : status === "no-mail" ? NO_MAIL_TTL : UNKNOWN_TTL) });
      pending.delete(key);
      return status;
    });
    pending.set(key, job);
    return job;
  };
}
