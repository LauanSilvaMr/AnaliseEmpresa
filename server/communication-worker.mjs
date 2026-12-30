import {validateDeliverySettings} from './delivery-secrets.mjs';
import {openCommunicationSecret} from './communication-secrets.mjs';
import {communicationMessage} from './communication-message.mjs';
import {deliveryFailure,deliveryDiagnostic} from './delivery-diagnostics.mjs';

// The same bounded service and transport process both queues; no per-module senders.
export function persistentCommunicationWorker({query,key,origin,transport,provider}){
 validateDeliverySettings(key,origin);
 return async()=>{
  const item=(await query('SELECT identity.claim_communication($1) item',[provider])).rows[0].item;
  if(!item)return false;
  let stage='decode';
  try{
   const secret=item.secretCiphertext?openCommunicationSecret(item.kind,item.dedupe,item.secretCiphertext,key):null;
   // Comunicado institucional: o texto vem do próprio item reservado (mesmo lease), nunca do navegador.
   const broadcast=item.kind==='ADMIN_BROADCAST'?(await query('SELECT identity.broadcast_content($1,$2) content',[item.id,item.leaseId])).rows[0]?.content||null:null;
   if(item.kind==='ADMIN_BROADCAST'&&!broadcast)throw Error('INVALID_COMMUNICATION_MESSAGE');
   const communication={kind:item.kind,metadata:item.metadata,secret,origin,...(broadcast?{broadcast}:{})};
   const message=communicationMessage(communication);
   stage='transport';
   const receipt=await transport({to:item.to,dedupe:item.dedupe,subject:message.subject,url:message.url,communication});
   stage='settle';
   return (await query('SELECT identity.settle_communication($1,$2,$3) settled',[item.id,item.leaseId,provider==='resend'?receipt?.providerMessageId??null:null])).rows[0].settled;
  }catch(error){
   const failure=deliveryFailure(error,stage),diagnostic=deliveryDiagnostic(failure);
   try{await query('SELECT identity.fail_communication($1,$2,$3,$4,$5,$6)',[item.id,item.leaseId,diagnostic.category,diagnostic.retryable,diagnostic.acceptanceUncertain,diagnostic.retryAfterSeconds]);}
   catch{throw deliveryFailure(null,'release');}
   throw failure;
  }
 };
}
