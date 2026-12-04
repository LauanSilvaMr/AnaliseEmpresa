import { transactionalMessage } from '../communication-message.mjs';
import { createHash } from 'node:crypto';
/**
 * Real, server-side Resend email transport.
 * No SDK, client-side credentials, logging of codes/tokens, or frontend dependency.
 * The worker controls queueing, leases, retries and secure-code unsealing.
 */
import { emailBrand, senderAddress } from './email-message.mjs';
import { providerHttpError, providerNetworkError } from '../delivery-diagnostics.mjs';

export function createResendTransport({
  apiKey,
  from,
  fetchImpl = globalThis.fetch,
  timeoutMs = 10000,
  templateId = 'adtis-validacao-cadastro',
  useInlineHtml = false,
} = {}) {
  if (typeof apiKey !== 'string' || !/^re_[A-Za-z0-9_-]{8,}$/.test(apiKey))
    throw Error('RESEND_API_KEY_REQUIRED');
  const address = senderAddress(from);
  if (!address) throw Error('RESEND_FROM_REQUIRED');
  if (typeof fetchImpl !== 'function') throw Error('RESEND_FETCH_REQUIRED');
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 60000)
    throw Error('RESEND_TIMEOUT_INVALID');
  const cleanTemplateId = typeof templateId === 'string' && /^[A-Za-z0-9_-]{2,80}$/.test(templateId.trim())
    ? templateId.trim()
    : 'adtis-validacao-cadastro';

  return async function sendVerificationMail({ to, subject, url, dedupe, code, communication, selfRegistration, customHtml, customText }) {
    const rendered = transactionalMessage({to,subject,url,dedupe,code,communication});
    const text = typeof customText === 'string' && customText.trim() && !selfRegistration ? customText : rendered.text;
    const html = typeof customHtml === 'string' && customHtml.trim() && !selfRegistration ? customHtml : rendered.html;
    const payload = {
      from: emailBrand + ' <' + address + '>', to: [to], subject, text, html,
      tags: [
        { name: 'adtis_transactional', value: '1' },
        { name: 'adtis_correlation', value: createHash('sha256').update('adtis-delivery:' + dedupe).digest('hex').slice(0, 32) },
      ],
    };

    if (selfRegistration === true && !communication && code !== undefined && !useInlineHtml) {
      payload.from = emailBrand + ' <' + address + '>';
      payload.subject = 'Confirme seu e-mail | ' + emailBrand;
      delete payload.text;
      delete payload.html;
      const variables = { CODE: code };
      if (cleanTemplateId === 'adtis-validacao-cadastro')
        variables.LOGO_URL = 'https://assets.adtis.app.br/logo.svg';
      payload.template = { id: cleanTemplateId, variables };
    }

    // The external provider deduplicates retried sends of the same queued
    // verification code. The database records acceptance separately from delivery receipts.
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
    } catch (error) {
      throw providerNetworkError('RESEND_NETWORK_FAILURE', error);
    }
    if (!response?.ok) throw providerHttpError('RESEND_DELIVERY_REJECTED', response?.status, response?.headers?.get?.('retry-after'));
    let result;
    try { result = await response.json(); } catch { throw Error('RESEND_RESPONSE_INVALID'); }
    if (typeof result?.id !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(result.id))
      throw Error('RESEND_RESPONSE_INVALID');
    // Do not surface provider details, verification material or API secrets.
    return { accepted: true, providerMessageId: result.id };
  };
}
