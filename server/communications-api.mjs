import {transaction,mutation,shape} from './repository.mjs';
import {insist} from './domain.mjs';

export async function handleCommunications({path,req,res,actor,reply,bodyOf,requestId}){
 if(!actor.v2)return false;
 const read={'/api/communication/preferences':'SELECT identity.communication_preferences() data','/api/communication/catalog':"SELECT jsonb_build_object('items',identity.communication_catalog_view()) data",'/api/communication/operations':'SELECT identity.communication_operations() data'};
 if(req.method==='GET'&&read[path]){
  reply(res,200,await transaction(actor,async c=>(await c.query(read[path])).rows[0].data));return true;
 }
 if(path!=='/api/communication/preferences'||req.method!=='POST')return false;
 const b=await bodyOf(req);shape(b,['category','email','inbox','revision']);
 insist(['REGISTRATION','BUSINESS','DISEC','OPPORTUNITIES','ADMINISTRATION'].includes(b.category)&&typeof b.email==='boolean'&&typeof b.inbox==='boolean'&&Number.isSafeInteger(b.revision)&&b.revision>0,422,'INVALID_PREFERENCE','Confira a categoria e os canais de comunicação.');
 const result=await mutation(actor,req.method+' '+path,req.headers['idempotency-key'],b,requestId,async c=>({status:200,data:(await c.query('SELECT identity.save_communication_preference($1,$2,$3,$4,$5) data',[b.category,b.email,b.inbox,b.revision,requestId])).rows[0].data}));
 reply(res,result.status,result.data,result.replayed?{'Idempotency-Replayed':'true'}:{});return true;
}
