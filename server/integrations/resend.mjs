/**
 * Real, server-side Resend email transport.
 * No SDK, client-side credentials, logging of codes/tokens, or frontend dependency.
 * The worker controls queueing, leases, retries and secure-code unsealing.
 */
const email = value =>
  typeof value === 'string' &&
  value.length <= 254 &&
  !/[\r\n<>]/.test(value) &&
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
const sender = value => {
  if (typeof value !== 'string' || /[\r\n]/.test(value)) return false;
  if (email(value)) return true;
  const match = value.match(/^([^\r\n<>]{1,80}) <([^<>\r\n]+)>$/);
  return Boolean(match && email(match[2]));
};
const validLocation = value => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ||
      (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname));
  } catch { return false; }
};

export function createResendTransport({
  apiKey,
  from,
  fetchImpl = globalThis.fetch,
  timeoutMs = 10000,
} = {}) {
  if (typeof apiKey !== 'string' || !/^re_[A-Za-z0-9_-]{8,}$/.test(apiKey))
    throw Error('RESEND_API_KEY_REQUIRED');
  if (!sender(from)) throw Error('RESEND_FROM_REQUIRED');
  if (typeof fetchImpl !== 'function') throw Error('RESEND_FETCH_REQUIRED');
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 60000)
    throw Error('RESEND_TIMEOUT_INVALID');

  return async function sendVerificationMail({ to, subject, url, dedupe, code }) {
    if (!email(to) ||
      typeof subject !== 'string' || subject.length < 1 || subject.length > 180 ||
      /[\r\n]/.test(subject) ||
      !validLocation(url) ||
      typeof dedupe !== 'string' || !/^[a-f0-9]{64}$/.test(dedupe) ||
      (code !== undefined && (typeof code !== 'string' || !/^\d{8}$/.test(code))))
      throw Error('INVALID_VERIFICATION_EMAIL');

    const lines = [
      'ADTIS — acesso seguro',
      '',
      code ? 'Seu código de verificação: ' + code : 'Solicitação de acesso à plataforma ADTIS.',
      code ? 'O código é pessoal, tem validade limitada e pode ser utilizado apenas uma vez.' : '',
      '',
      'Link para continuar o acesso:',
      url,
      '',
      'Se você não solicitou esta ação, ignore esta mensagem.',
      'Nunca compartilhe este código ou link com terceiros.',
    ].filter((line, index) => line !== '' || index > 0);
    const payload = {
      from, to: [to], subject,
      text: lines.join('\n'),
    };

    // The external provider deduplicates retried sends of the same queued
    // verification code. The database marks delivery only after provider ACK.
    let response;
    try {
      response = await fetchImpl('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Authorization': 'Bearer ' + apiKey,
          'Content-Type': 'application/json',
          'Idempotency-Key': dedupe,
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(timeoutMs),
        redirect: 'error',
      });
    } catch {
      throw Error('RESEND_NETWORK_FAILURE');
    }
    if (!response?.ok) throw Error('RESEND_DELIVERY_REJECTED');
    let result;
    try { result = await response.json(); } catch { throw Error('RESEND_RESPONSE_INVALID'); }
    if (typeof result?.id !== 'string' || !/^[a-zA-Z0-9-]{8,128}$/.test(result.id))
      throw Error('RESEND_RESPONSE_INVALID');
    // Do not surface provider details, verification material or API secrets.
    return { accepted: true };
  };
}
