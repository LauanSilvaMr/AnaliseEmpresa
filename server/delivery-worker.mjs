import { futureEmailApiTransport } from "./integrations/future-apis.mjs";
import { createDeliveryWorker } from './delivery-secrets.mjs';
import { createSmtpTransport } from './smtp.mjs';
export function persistentDeliveryWorker({query,key,origin,transport}) {
  return async () => {
  let claimed;
  return createDeliveryWorker({key,origin,transport,
    claim:async()=>{claimed=(await query('SELECT identity.claim_delivery() item')).rows[0].item;return claimed;},
    markDelivered:digest=>query('SELECT identity.finish_delivery($1,$2,true)',[digest,claimed.leaseId]),
    release:digest=>query('SELECT identity.finish_delivery($1,$2,false)',[digest,claimed.leaseId]),
  })();
  };
}
export function configuredDeliveryWorker(query) {
  const transport=futureEmailApiTransport ?? createSmtpTransport({host:process.env.SMTP_HOST,port:Number(process.env.SMTP_PORT||465),
    secure:process.env.SMTP_SECURE!=='false',starttls:process.env.SMTP_STARTTLS==='true',
    user:process.env.SMTP_USER,password:process.env.SMTP_PASSWORD,from:process.env.SMTP_FROM,ca:process.env.SMTP_CA_CERT?.replaceAll("\\n","\n")});
  return persistentDeliveryWorker({query,transport,key:process.env.ADTIS_DELIVERY_KEY,origin:process.env.APP_ORIGIN});
}
