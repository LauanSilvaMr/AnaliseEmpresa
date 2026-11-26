// Only fixed categories cross the transport/worker boundary. Never retain raw provider bodies or causes.
const reasons = new WeakMap();
const descriptions = Object.freeze({
  AUTHENTICATION: 'Credencial de envio ausente ou rejeitada pelo provedor (HTTP 401).',
  FORBIDDEN: 'Envio nao autorizado (HTTP 403): confira permissoes, remetente, dominio e restricoes de teste.',
  INVALID_REQUEST: 'Parametros de envio rejeitados pelo provedor (HTTP 400/422).',
  RATE_LIMIT: 'Limite de requisicoes ou cota atingido (HTTP 429).',
  PROVIDER_UNAVAILABLE: 'Provedor apresentou falha HTTP 5xx.',
  PROVIDER_REJECTED: 'Provedor rejeitou a requisicao; consulte o painel de registros.',
  NETWORK: 'Falha de rede, TLS ou tempo limite; aceite nao confirmado.',
  INVALID_RESPONSE: 'Resposta do provedor invalida; aceite nao confirmado.',
  SMTP_REJECTED: 'Relay SMTP rejeitou uma etapa do envio; consulte sua configuracao.',
  MESSAGE_PREPARATION: 'Falha na preparacao ou descriptografia da mensagem.',
  SETTLEMENT: 'Falha ao registrar o aceite no banco; verifique a fila antes de reenviar.',
  UNKNOWN: 'Falha de entrega sem categoria identificada.',
});
function tagged(message, reason) {
  const error = Error(message);
  reasons.set(error, reason);
  return error;
}
export function providerHttpError(message, status) {
  const reason = status === 401 ? 'AUTHENTICATION' : status === 403 ? 'FORBIDDEN'
    : status === 400 || status === 422 ? 'INVALID_REQUEST' : status === 429 ? 'RATE_LIMIT'
    : Number.isInteger(status) && status >= 500 && status <= 599 ? 'PROVIDER_UNAVAILABLE'
    : 'PROVIDER_REJECTED';
  return tagged(message === 'BREVO_DELIVERY_REJECTED' ? message : 'RESEND_DELIVERY_REJECTED', reason);
}
export function deliveryFailure(error, stage) {
  let reason = 'UNKNOWN';
  if (stage === 'decode') reason = 'MESSAGE_PREPARATION';
  else if (stage === 'settle') reason = 'SETTLEMENT';
  else if (stage === 'transport') {
    reason = reasons.get(error) || ({
      RESEND_NETWORK_FAILURE: 'NETWORK', BREVO_NETWORK_FAILURE: 'NETWORK', SMTP_FAILED: 'NETWORK', SMTP_CLOSED: 'NETWORK', SMTP_TIMEOUT: 'NETWORK',
      RESEND_RESPONSE_INVALID: 'INVALID_RESPONSE', BREVO_RESPONSE_INVALID: 'INVALID_RESPONSE', SMTP_RESPONSE_LIMIT: 'INVALID_RESPONSE',
      SMTP_REJECTED: 'SMTP_REJECTED', SMTP_GREETING_REJECTED: 'SMTP_REJECTED',
      INVALID_VERIFICATION_EMAIL: 'MESSAGE_PREPARATION',
    })[error?.message] || 'UNKNOWN';
  }
  return tagged('DELIVERY_FAILED', Object.hasOwn(descriptions, reason) ? reason : 'UNKNOWN');
}
export function formatDeliveryFailure(error) {
  const reason = reasons.get(error) || 'UNKNOWN';
  return 'DELIVERY_FAILED ' + reason + ' | ' + descriptions[reason];
}
