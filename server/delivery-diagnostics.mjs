// Only fixed categories cross the transport/worker boundary. Never retain raw provider bodies or causes.
const reasons = new WeakMap();
const diagnostics = new WeakMap();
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
  LEASE_RELEASE: 'Falha ao liberar o lease; a fila exige revisão operacional.',
  UNKNOWN: 'Falha de entrega sem categoria identificada.',
  LOCAL_RECIPIENT_BLOCKED: 'Destinatario local nao autorizado: configure EMAIL_LOCAL_RECIPIENTS no ambiente do worker.',
});
function tagged(message, reason, diagnostic) {
  const error = Error(message);
  reasons.set(error, reason);
  if (diagnostic) diagnostics.set(error, Object.freeze(diagnostic));
  return error;
}
export function providerHttpError(message, status, retryAfter) {
  const reason = status === 401 ? 'AUTHENTICATION' : status === 403 ? 'FORBIDDEN'
    : status === 400 || status === 422 ? 'INVALID_REQUEST' : status === 429 ? 'RATE_LIMIT'
    : Number.isInteger(status) && status >= 500 && status <= 599 ? 'PROVIDER_UNAVAILABLE'
    : 'PROVIDER_REJECTED';
  let retryAfterSeconds=0;
  if(typeof retryAfter==='string' && retryAfter.length<=100){
    if(/^\d+$/.test(retryAfter)) retryAfterSeconds=Math.min(86400,Number(retryAfter));
    else {const parsed=Date.parse(retryAfter);if(Number.isFinite(parsed))retryAfterSeconds=Math.min(86400,Math.max(0,Math.ceil((parsed-Date.now())/1000)));}
  }
  return tagged(message === 'BREVO_DELIVERY_REJECTED' ? message : 'RESEND_DELIVERY_REJECTED', reason, {
    category: Number.isInteger(status) && status>=400 && status<=599 ? 'HTTP_'+status : 'UNKNOWN',
    retryable:status===429 || Number.isInteger(status)&&status>=500&&status<=599,
    acceptanceUncertain:Number.isInteger(status)&&status>=500&&status<=599,
    retryAfterSeconds,
  });
}
export function deliveryFailure(error, stage) {
  let reason = 'UNKNOWN';
  if (stage === 'decode') reason = 'MESSAGE_PREPARATION';
  else if (stage === 'settle') reason = 'SETTLEMENT';
  else if (stage === 'release') reason = 'LEASE_RELEASE';
  else if (stage === 'transport') {
    reason = reasons.get(error) || ({
      RESEND_NETWORK_FAILURE: 'NETWORK', BREVO_NETWORK_FAILURE: 'NETWORK', SMTP_FAILED: 'NETWORK', SMTP_CLOSED: 'NETWORK', SMTP_TIMEOUT: 'NETWORK',
      RESEND_RESPONSE_INVALID: 'INVALID_RESPONSE', BREVO_RESPONSE_INVALID: 'INVALID_RESPONSE', SMTP_RESPONSE_LIMIT: 'INVALID_RESPONSE',
      SMTP_REJECTED: 'SMTP_REJECTED', SMTP_GREETING_REJECTED: 'SMTP_REJECTED',
      INVALID_VERIFICATION_EMAIL: 'MESSAGE_PREPARATION',
      LOCAL_MAIL_RECIPIENT_NOT_AUTHORIZED: 'LOCAL_RECIPIENT_BLOCKED',
    })[error?.message] || 'UNKNOWN';
  }
  const defaults={category:({MESSAGE_PREPARATION:'DECRYPTION',SETTLEMENT:'PERSISTENCE',LEASE_RELEASE:'LEASE_RELEASE'})[reason]||reason,retryable:!['MESSAGE_PREPARATION','SMTP_REJECTED','UNKNOWN'].includes(reason),acceptanceUncertain:['SETTLEMENT','NETWORK','INVALID_RESPONSE'].includes(reason),retryAfterSeconds:0};
  if (reason === 'LOCAL_RECIPIENT_BLOCKED') Object.assign(defaults, {category:'UNKNOWN', retryable:false, acceptanceUncertain:false});
  return tagged('DELIVERY_FAILED', Object.hasOwn(descriptions, reason) ? reason : 'UNKNOWN', stage==='transport' && diagnostics.has(error) ? diagnostics.get(error) : defaults);
}
export function formatDeliveryFailure(error) {
  const reason = reasons.get(error) || 'UNKNOWN';
  return 'DELIVERY_FAILED ' + reason + ' | ' + descriptions[reason];
}

export function providerNetworkError(message, source) {
  const code=source?.cause?.code || source?.code;
  const category=['ENOTFOUND','EAI_AGAIN'].includes(code)?'DNS'
    : ['ECONNREFUSED','ECONNRESET','EHOSTUNREACH','ENETUNREACH'].includes(code)?'CONNECTION'
    : source?.name==='TimeoutError'||source?.message==='SMTP_TIMEOUT'||['ETIMEDOUT','UND_ERR_CONNECT_TIMEOUT','UND_ERR_HEADERS_TIMEOUT'].includes(code)?'TIMEOUT'
    : typeof code==='string' && /^(?:ERR_TLS_|ERR_SSL_|CERT_|DEPTH_ZERO_|UNABLE_TO_|SELF_SIGNED_)/.test(code)?'TLS':'NETWORK';
  return tagged(['RESEND_NETWORK_FAILURE','BREVO_NETWORK_FAILURE','SMTP_FAILED'].includes(message)?message:'RESEND_NETWORK_FAILURE','NETWORK',
    {category,retryable:true,acceptanceUncertain:true,retryAfterSeconds:0});
}
export function deliveryDiagnostic(error) {
  return {...(diagnostics.get(error)||{category:'UNKNOWN',retryable:false,acceptanceUncertain:false,retryAfterSeconds:0})};
}
export function smtpDeliveryError(status, authentication=false) {
  return tagged('SMTP_REJECTED','SMTP_REJECTED',{
    category:authentication?'SMTP_AUTHENTICATION':'SMTP_REJECTED',
    retryable:!authentication && Number.isInteger(status)&&status>=400&&status<500,
    acceptanceUncertain:false,retryAfterSeconds:0,
  });
}
