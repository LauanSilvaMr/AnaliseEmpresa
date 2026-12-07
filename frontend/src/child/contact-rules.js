// Generated from shared/contact-rules.mjs by npm run build.
/**
 * GUIA DE LEITURA — shared/contact-rules.mjs
 * Função: Formatação automática e validação de telefone brasileiro e e-mail do formulário público.
 * Efeitos: Somente cálculo local (sem rede). A existência do domínio do e-mail (MX) é conferida no
 *   servidor por server/email-domain-check.mjs.
 * Manutenção: O formulário usa a cópia gerada em frontend/src/child/contact-rules.js (npm run build);
 *   alterar aqui e regenerar. Listas de DDD, provedores e domínios temporários são revisáveis.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */

/** DDDs em uso no Brasil (Anatel). */
export const DDDS = new Set([
  11, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 24, 27, 28, 31, 32, 33, 34, 35, 37, 38,
  41, 42, 43, 44, 45, 46, 47, 48, 49, 51, 53, 54, 55, 61, 62, 63, 64, 65, 66, 67, 68, 69,
  71, 73, 74, 75, 77, 79, 81, 82, 83, 84, 85, 86, 87, 88, 89,
  91, 92, 93, 94, 95, 96, 97, 98, 99,
]);

/** Dígitos nacionais (DDD + número), sem o +55 e sem o zero de operadora. */
export function phoneDigits(value) {
  let d = String(value ?? "").replace(/\D/g, "");
  if (d.startsWith("55") && d.length >= 12) d = d.slice(2);
  if (d.startsWith("0") && d.length >= 11) d = d.replace(/^0+/, "");
  return d.slice(0, 11);
}

/** (00) 00000-0000 para celular, (00) 0000-0000 para fixo, enquanto a pessoa digita. */
export function formatPhoneBR(value) {
  const d = phoneDigits(value);
  if (!d) return "";
  if (d.length <= 2) return "(" + d;
  const rest = d.slice(2);
  const cut = d.length === 11 ? 5 : 4;
  return "(" + d.slice(0, 2) + ") " + rest.slice(0, cut) + (rest.length > cut ? "-" + rest.slice(cut) : "");
}

/**
 * Celular: DDD + 9 + 8 dígitos. Fixo: DDD + 8 dígitos começando por 2 a 5.
 * Recusa DDD inexistente e números de preenchimento (todos iguais ou em sequência).
 */
export function checkPhoneBR(value) {
  const d = phoneDigits(value);
  if (d.length < 10) return { ok: false, message: "Informe o telefone ou WhatsApp com DDD." };
  if (!DDDS.has(Number(d.slice(0, 2)))) return { ok: false, message: "DDD inválido. Confira os dois primeiros números." };
  const number = d.slice(2);
  if (d.length === 11 && number[0] !== "9") return { ok: false, message: "Celular deve começar com 9 depois do DDD." };
  if (d.length === 10 && !/^[2-5]/.test(number)) {
    return { ok: false, message: "Número incompleto. Celular tem 9 dígitos depois do DDD; fixo começa com 2, 3, 4 ou 5." };
  }
  const body = d.length === 11 ? number.slice(1) : number;
  if (/^(\d)\1+$/.test(body) || "0123456789".includes(body) || "9876543210".includes(body)) {
    return { ok: false, message: "Informe um número de telefone real." };
  }
  return { ok: true, digits: d, e164: "+55" + d, formatted: formatPhoneBR(d) };
}

/** Sem espaços e em minúsculas, como a pessoa digita. */
export function normalizeEmail(value) {
  return String(value ?? "").replace(/\s+/g, "").toLowerCase();
}

/** Provedores comuns (pessoais e brasileiros). Também servem de base para sugerir correções. */
export const EMAIL_PROVIDERS = [
  "gmail.com", "googlemail.com", "hotmail.com", "hotmail.com.br", "outlook.com", "outlook.com.br",
  "live.com", "msn.com", "yahoo.com", "yahoo.com.br", "ymail.com", "icloud.com", "me.com", "mac.com",
  "bol.com.br", "uol.com.br", "terra.com.br", "ig.com.br", "globo.com", "globomail.com", "r7.com",
  "protonmail.com", "proton.me", "zoho.com", "aol.com", "gmx.com", "mail.com", "yandex.com",
];

/** Domínios de e-mail temporário/descartável e domínios reservados que não recebem e-mail. */
export const DISPOSABLE_DOMAINS = new Set([
  "mailinator.com", "guerrillamail.com", "guerrillamail.net", "guerrillamail.org", "guerrillamailblock.com",
  "sharklasers.com", "grr.la", "pokemail.net", "spam4.me", "10minutemail.com", "10minutemail.net",
  "temp-mail.org", "temp-mail.io", "tempmail.com", "tempmail.net", "tempmailo.com", "tempmail.dev",
  "tempr.email", "tmpmail.org", "tmpmail.net", "yopmail.com", "yopmail.net", "yopmail.fr",
  "throwawaymail.com", "trashmail.com", "trash-mail.com", "getnada.com", "nada.email", "dispostable.com",
  "maildrop.cc", "mailnesia.com", "mohmal.com", "emailondeck.com", "fakeinbox.com", "fakemail.net",
  "emailfake.com", "mintemail.com", "mytemp.email", "discard.email", "burnermail.io", "spamgourmet.com",
  "mail.tm", "mail.gw", "moakt.com", "inboxkitten.com", "getairmail.com", "dropmail.me", "mailcatch.com",
  "mailpoof.com", "emailtemporario.com.br", "minuteinbox.com", "tempinbox.com", "mailsac.com",
  "example.com", "example.net", "example.org",
]);
const RESERVED_TLDS = new Set(["test", "example", "invalid", "localhost", "local", "internal"]);

/** Erros de digitação frequentes nos provedores mais usados: sempre corrigidos antes de enviar. */
const PROVIDER_TYPOS = {
  "gmail.com": ["gmial", "gmal", "gmai", "gamil", "gnail", "gmaill", "gemail", "gmaio", "gmsil", "gimail", "gmali", "gmil", "gmaul"],
  "hotmail.com": ["hotmial", "hotmal", "hotmai", "homail", "hotmaill", "hotamil", "hotnail", "hormail", "hotmali", "hotmil", "rotmail"],
  "outlook.com": ["outlok", "outllok", "outloo", "outlool", "otlook", "outook", "outlokk", "oulook", "outloook"],
  "yahoo.com": ["yaho", "yahooo", "yahho", "yhaoo", "yhoo", "yaoo"],
  "icloud.com": ["iclod", "icoud", "icloude", "iclould", "icluod"],
};
const TLD_TYPOS = /^(con|cmo|cm|om|co|cpm|vom|xom|comm|coom|c0m|cim|ocm)$/;

function distance(a, b) {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cur = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
  }
  return row[b.length];
}

/**
 * Sugere a correção do domínio. certain=true indica erro conhecido (gmial.com, gmail.con…):
 * o formulário não deixa seguir sem corrigir. Nos demais casos é só uma sugestão.
 */
export function suggestEmailDomain(domain) {
  const d = String(domain || "").toLowerCase();
  if (!d || EMAIL_PROVIDERS.includes(d)) return null;
  const [label, ...rest] = d.split(".");
  const tld = rest.join(".");
  for (const [provider, typos] of Object.entries(PROVIDER_TYPOS)) {
    const name = provider.split(".")[0];
    if (typos.includes(label) && (tld === "com" || tld === "com.br" || TLD_TYPOS.test(tld))) {
      const target = tld === "com.br" && EMAIL_PROVIDERS.includes(name + ".com.br") ? name + ".com.br" : provider;
      return { domain: target, certain: true };
    }
    if (label === name && rest.length === 1 && TLD_TYPOS.test(tld)) return { domain: provider, certain: true };
  }
  let best = null;
  for (const provider of EMAIL_PROVIDERS) {
    if (provider.length < 8) continue;
    const dist = distance(d, provider);
    if (dist > 0 && dist <= 2 && (!best || dist < best.dist)) best = { domain: provider, dist };
  }
  return best ? { domain: best.domain, certain: false } : null;
}

/**
 * Formato do e-mail (RFC 5321 simplificado) + domínio temporário ou reservado.
 * Não confere se o domínio existe: isso é feito no servidor (MX).
 */
export function checkEmail(value) {
  const email = normalizeEmail(value);
  if (!email) return { ok: false, email, message: "Informe o e-mail. O e-mail é obrigatório." };
  const at = email.lastIndexOf("@");
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  const labels = domain.split(".");
  const syntaxOk =
    at > 0 &&
    email.indexOf("@") === at &&
    email.length <= 254 &&
    local.length <= 64 &&
    /^[a-z0-9!#$%&'*+/=?^_`{|}~.-]+$/.test(local) &&
    !local.startsWith(".") && !local.endsWith(".") && !local.includes("..") &&
    labels.length >= 2 &&
    labels.every((l) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(l)) &&
    /^[a-z]{2,24}$/.test(labels[labels.length - 1]);
  if (!syntaxOk) return { ok: false, email, message: "Informe um e-mail válido, como nome@gmail.com ou nome@empresa.com.br." };
  if (DISPOSABLE_DOMAINS.has(domain) || RESERVED_TLDS.has(labels[labels.length - 1])) {
    return { ok: false, email, domain, message: "Use um e-mail permanente. E-mails temporários ou de exemplo não são aceitos." };
  }
  const suggestion = suggestEmailDomain(domain);
  const suggested = suggestion ? local + "@" + suggestion.domain : null;
  if (suggestion?.certain) {
    return { ok: false, email, domain, suggestion: suggested, message: `O domínio parece ter um erro de digitação. Você quis dizer ${suggested}?` };
  }
  return { ok: true, email, domain, ...(suggested ? { suggestion: suggested } : {}) };
}
