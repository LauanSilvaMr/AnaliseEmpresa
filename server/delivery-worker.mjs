import {persistentCommunicationWorker} from './communication-worker.mjs';
import { createDeliveryWorker, validateDeliverySettings } from './delivery-secrets.mjs';
import { selectedEmailProvider } from './integrations/status.mjs';
import { createSmtpTransport } from './smtp.mjs';
import { createResendTransport } from './integrations/resend.mjs';
import { senderAddress } from './integrations/email-message.mjs';
import { createBrevoTransport } from './integrations/brevo.mjs';
export function persistentDeliveryWorker({query,key,origin,transport,provider}) {
  validateDeliverySettings(key, origin);
  return async () => {
    let claimed;
    return createDeliveryWorker({key,origin,transport,
      claim:async()=>{claimed=(await query('SELECT identity.claim_delivery($1) item',[provider||null])).rows[0].item;if (provider === 'resend' && claimed?.purpose === 'INVITE' && typeof claimed.selfRegistration !== 'boolean') throw Error('REGISTRATION_TEMPLATE_MIGRATION_REQUIRED');return claimed;},
      markDelivered: async (digest, messageId) => {
        const { rows } = await query('SELECT identity.settle_delivery($1,$2,true,$3) settled', [
          digest, claimed.leaseId, provider === 'resend' ? messageId ?? null : null,
        ]);
        return rows[0].settled;
      },
      release: (digest, diagnostic) => query('SELECT identity.fail_delivery($1,$2,$3,$4,$5,$6)', [
        digest, claimed.leaseId, diagnostic.category,
        diagnostic.retryable && !(provider !== 'resend' && diagnostic.acceptanceUncertain),
        diagnostic.acceptanceUncertain, diagnostic.retryAfterSeconds,
      ]),
    })();
  };
}
export function configuredEmailTransport(environment = process.env) {
  // Choose a real transport explicitly. SMTP remains available for existing deployments.
  // No fallback to simulated delivery in a non-synthetic environment.
  const provider = selectedEmailProvider(environment);
  let transport;
  if (provider === 'resend') {
    const production = environment.NODE_ENV==='production' || environment.VERCEL==='1' || Boolean(environment.RAILWAY_ENVIRONMENT_ID || environment.RAILWAY_PROJECT_ID);
    if (production && senderAddress(environment.RESEND_FROM)?.split('@')[1] !== 'adtis.com.br') throw Error('RESEND_INSTITUTIONAL_FROM_REQUIRED');
    transport = createResendTransport({
      apiKey: environment.RESEND_API_KEY,
      from: environment.RESEND_FROM,
    });
  } else if (provider === 'brevo') {
    transport = createBrevoTransport({apiKey:environment.BREVO_API_KEY,fromEmail:environment.BREVO_FROM_EMAIL});
  } else if (provider === 'smtp') {
    transport = createSmtpTransport({
      host: environment.SMTP_HOST,
      port: Number(environment.SMTP_PORT || 465),
      secure: environment.SMTP_SECURE !== 'false',
      starttls: environment.SMTP_STARTTLS === 'true',
      user: environment.SMTP_USER,
      password: environment.SMTP_PASSWORD,
      from: environment.SMTP_FROM,
      ca: environment.SMTP_CA_CERT?.replaceAll("\\n", "\n"),
    });
  } else {
    throw Error('EMAIL_PROVIDER_UNSUPPORTED');
  }
  return {transport,provider};
}

export function configuredDeliveryWorker(query, environment = process.env) {
  const {transport,provider}=configuredEmailTransport(environment);
  return persistentDeliveryWorker({query,transport,provider,key:environment.ADTIS_DELIVERY_KEY,origin:environment.APP_ORIGIN});
}
export function configuredTransactionalWorker(query,environment=process.env){
 const {transport,provider}=configuredEmailTransport(environment);
 const options={query,transport,provider,key:environment.ADTIS_DELIVERY_KEY,origin:environment.APP_ORIGIN};
 const workers=[persistentDeliveryWorker(options),persistentCommunicationWorker(options)];
 let next=0;
 return async()=>{
  const first=next;next=1-next;
  if(await workers[first]())return true;
  return workers[1-first]();
 };
}
