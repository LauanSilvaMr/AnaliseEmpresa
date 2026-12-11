import {transaction,mutation,shape} from './repository.mjs';
import {insist} from './domain.mjs';

export const BROADCAST_AUDIENCES=Object.freeze(['ALL','INTERNAL','SUPERADMIN','ANALISTA','ENTERPRISE']);

export async function handleCommunications({path,req,res,actor,reply,bodyOf,requestId}){
 if(!actor.v2)return false;
 const read={'/api/communication/preferences':'SELECT identity.communication_preferences() data','/api/communication/catalog':"SELECT jsonb_build_object('items',identity.communication_catalog_view()) data",'/api/communication/operations':'SELECT identity.communication_operations() data'};
 if(req.method==='GET'&&read[path]){
  reply(res,200,await transaction(actor,async c=>(await c.query(read[path])).rows[0].data));return true;
 }
 // E-mail global do Superadmin (db/101): histórico, prévia do público e envio pela fila institucional.
 if(path==='/api/communication/broadcasts'&&req.method==='GET'){
  reply(res,200,await transaction(actor,async c=>(await c.query('SELECT identity.broadcasts() data')).rows[0].data));return true;
 }
 if(path==='/api/communication/broadcasts/audience'&&req.method==='GET'){
  const audience=new URL(req.url,'http://localhost').searchParams.get('audience')||'';
  insist(BROADCAST_AUDIENCES.includes(audience),422,'INVALID_AUDIENCE','Escolha um público válido.');
  reply(res,200,await transaction(actor,async c=>(await c.query('SELECT identity.broadcast_audience($1) data',[audience])).rows[0].data));return true;
 }
 if(path==='/api/communication/broadcasts'&&req.method==='POST'){
  const b=await bodyOf(req);shape(b,['subject','body','audience']);
  insist(typeof b.subject==='string'&&b.subject.trim().length>=4&&b.subject.trim().length<=120&&!/[\r\n]/.test(b.subject),422,'INVALID_BROADCAST','O assunto precisa ter entre 4 e 120 caracteres, em uma linha.');
  insist(typeof b.body==='string'&&b.body.trim().length>=10&&b.body.trim().length<=5000,422,'INVALID_BROADCAST','A mensagem precisa ter entre 10 e 5.000 caracteres.');
  insist(BROADCAST_AUDIENCES.includes(b.audience),422,'INVALID_AUDIENCE','Escolha um público válido.');
  const result=await mutation(actor,req.method+' '+path,req.headers['idempotency-key'],b,requestId,async c=>({status:201,data:(await c.query('SELECT identity.send_broadcast($1,$2,$3,$4) data',[b.subject,b.body,b.audience,requestId])).rows[0].data}));
  reply(res,result.status,result.data,result.replayed?{'Idempotency-Replayed':'true'}:{});return true;
 }
 if(path!=='/api/communication/preferences'||req.method!=='POST')return false;
 const b=await bodyOf(req);shape(b,['category','email','inbox','revision']);
 insist(['REGISTRATION','BUSINESS','DISEC','OPPORTUNITIES','ADMINISTRATION'].includes(b.category)&&typeof b.email==='boolean'&&typeof b.inbox==='boolean'&&Number.isSafeInteger(b.revision)&&b.revision>0,422,'INVALID_PREFERENCE','Confira a categoria e os canais de comunicação.');
 const result=await mutation(actor,req.method+' '+path,req.headers['idempotency-key'],b,requestId,async c=>({status:200,data:(await c.query('SELECT identity.save_communication_preference($1,$2,$3,$4,$5) data',[b.category,b.email,b.inbox,b.revision,requestId])).rows[0].data}));
 reply(res,result.status,result.data,result.replayed?{'Idempotency-Replayed':'true'}:{});return true;
}
