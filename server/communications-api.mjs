import {transaction,mutation,shape} from './repository.mjs';
import {insist,DomainError} from './domain.mjs';
import {sanitizeBroadcastDesign} from '../shared/broadcast-template.mjs';

export const BROADCAST_AUDIENCES=Object.freeze(['ALL','INTERNAL','SUPERADMIN','ANALISTA','ENTERPRISE']);
const UUID_RX=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const TEMPLATE_ITEM_RX=/^\/api\/communication\/broadcast-templates\/([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/i;

function readDesign(raw){
 if(raw===undefined)return null;
 try{return sanitizeBroadcastDesign(raw);}
 catch{throw new DomainError(422,'INVALID_BROADCAST_TEMPLATE','Confira as opções visuais e o link interno do template.');}
}

function validateTemplateFields(b){
 shape(b,['name','description','audience','subject','body','design']);
 insist(typeof b.name==='string'&&b.name.trim().length>=2&&b.name.trim().length<=80&&!/[\r\n]/.test(b.name),422,'INVALID_BROADCAST_TEMPLATE','O nome do template precisa ter entre 2 e 80 caracteres.');
 const desc=b.description===undefined||b.description===null?'':String(b.description);
 insist(desc.trim().length<=200&&!/[\r\n]/.test(desc),422,'INVALID_BROADCAST_TEMPLATE','A descrição pode ter até 200 caracteres, em uma linha.');
 insist(BROADCAST_AUDIENCES.includes(b.audience),422,'INVALID_AUDIENCE','Escolha um público válido.');
 insist(typeof b.subject==='string'&&b.subject.trim().length>=4&&b.subject.trim().length<=120&&!/[\r\n]/.test(b.subject),422,'INVALID_BROADCAST_TEMPLATE','O assunto precisa ter entre 4 e 120 caracteres, em uma linha.');
 insist(typeof b.body==='string'&&b.body.trim().length>=10&&b.body.trim().length<=5000,422,'INVALID_BROADCAST_TEMPLATE','A mensagem precisa ter entre 10 e 5.000 caracteres.');
 return {name:b.name.trim(),description:desc.trim(),audience:b.audience,subject:b.subject.trim(),body:b.body.trim(),design:readDesign(b.design)??sanitizeBroadcastDesign()};
}

export async function handleCommunications({path,req,res,actor,reply,bodyOf,requestId}){
 if(!actor.v2)return false;
 const read={'/api/communication/preferences':'SELECT identity.communication_preferences() data','/api/communication/catalog':"SELECT jsonb_build_object('items',identity.communication_catalog_view()) data",'/api/communication/operations':'SELECT identity.communication_operations() data'};
 if(req.method==='GET'&&read[path]){
  reply(res,200,await transaction(actor,async c=>(await c.query(read[path])).rows[0].data));return true;
 }
 // Templates manipuláveis de E-mail Global (db/106): listar, criar, editar e excluir.
 if(path==='/api/communication/broadcast-templates'&&req.method==='GET'){
  reply(res,200,await transaction(actor,async c=>(await c.query('SELECT identity.broadcast_templates() data')).rows[0].data));return true;
 }
 if(path==='/api/communication/broadcast-templates'&&req.method==='POST'){
  const t=validateTemplateFields(await bodyOf(req));
  const result=await mutation(actor,req.method+' '+path,req.headers['idempotency-key'],t,requestId,async c=>({status:201,data:(await c.query('SELECT identity.save_broadcast_template(NULL,$1,$2,$3,$4,$5,$6::jsonb,$7) data',[t.name,t.description,t.audience,t.subject,t.body,JSON.stringify(t.design),requestId])).rows[0].data}));
  reply(res,result.status,result.data,result.replayed?{'Idempotency-Replayed':'true'}:{});return true;
 }
 const tm=path.match(TEMPLATE_ITEM_RX);
 if(tm&&req.method==='PUT'){
  const t=validateTemplateFields(await bodyOf(req));
  const result=await mutation(actor,req.method+' '+path,req.headers['idempotency-key'],t,requestId,async c=>({status:200,data:(await c.query('SELECT identity.save_broadcast_template($1,$2,$3,$4,$5,$6,$7::jsonb,$8) data',[tm[1],t.name,t.description,t.audience,t.subject,t.body,JSON.stringify(t.design),requestId])).rows[0].data}));
  reply(res,result.status,result.data,result.replayed?{'Idempotency-Replayed':'true'}:{});return true;
 }
 if(tm&&req.method==='DELETE'){
  const result=await mutation(actor,req.method+' '+path,req.headers['idempotency-key'],{id:tm[1]},requestId,async c=>({status:200,data:(await c.query('SELECT identity.delete_broadcast_template($1,$2) data',[tm[1],requestId])).rows[0].data}));
  reply(res,result.status,result.data,result.replayed?{'Idempotency-Replayed':'true'}:{});return true;
 }
 // E-mail global do Superadmin (db/101 + db/106): histórico, prévia do público e envio pela fila institucional.
 if(path==='/api/communication/broadcasts'&&req.method==='GET'){
  reply(res,200,await transaction(actor,async c=>(await c.query('SELECT identity.broadcasts() data')).rows[0].data));return true;
 }
 if(path==='/api/communication/broadcasts/audience'&&req.method==='GET'){
  const audience=new URL(req.url,'http://localhost').searchParams.get('audience')||'';
  insist(BROADCAST_AUDIENCES.includes(audience),422,'INVALID_AUDIENCE','Escolha um público válido.');
  reply(res,200,await transaction(actor,async c=>(await c.query('SELECT identity.broadcast_audience($1) data',[audience])).rows[0].data));return true;
 }
 if(path==='/api/communication/broadcasts'&&req.method==='POST'){
  const b=await bodyOf(req);shape(b,['subject','body','audience','templateId','design']);
  insist(typeof b.subject==='string'&&b.subject.trim().length>=4&&b.subject.trim().length<=120&&!/[\r\n]/.test(b.subject),422,'INVALID_BROADCAST','O assunto precisa ter entre 4 e 120 caracteres, em uma linha.');
  insist(typeof b.body==='string'&&b.body.trim().length>=10&&b.body.trim().length<=5000,422,'INVALID_BROADCAST','A mensagem precisa ter entre 10 e 5.000 caracteres.');
  insist(BROADCAST_AUDIENCES.includes(b.audience),422,'INVALID_AUDIENCE','Escolha um público válido.');
  const templateId=b.templateId===undefined||b.templateId===null?null:(insist(typeof b.templateId==='string'&&UUID_RX.test(b.templateId),422,'INVALID_BROADCAST_TEMPLATE','Identificador de template inválido.'),b.templateId);
  const design=readDesign(b.design)??{};
  const result=await mutation(actor,req.method+' '+path,req.headers['idempotency-key'],b,requestId,async c=>({status:201,data:(await c.query('SELECT identity.send_broadcast_with_template($1,$2,$3,$4,$5::jsonb,$6) data',[b.subject,b.body,b.audience,templateId,JSON.stringify(design),requestId])).rows[0].data}));
  reply(res,result.status,result.data,result.replayed?{'Idempotency-Replayed':'true'}:{});return true;
 }
 if(path!=='/api/communication/preferences'||req.method!=='POST')return false;
 const b=await bodyOf(req);shape(b,['category','email','inbox','revision']);
 insist(['REGISTRATION','BUSINESS','DISEC','OPPORTUNITIES','ADMINISTRATION'].includes(b.category)&&typeof b.email==='boolean'&&typeof b.inbox==='boolean'&&Number.isSafeInteger(b.revision)&&b.revision>0,422,'INVALID_PREFERENCE','Confira a categoria e os canais de comunicação.');
 const result=await mutation(actor,req.method+' '+path,req.headers['idempotency-key'],b,requestId,async c=>({status:200,data:(await c.query('SELECT identity.save_communication_preference($1,$2,$3,$4,$5) data',[b.category,b.email,b.inbox,b.revision,requestId])).rows[0].data}));
 reply(res,result.status,result.data,result.replayed?{'Idempotency-Replayed':'true'}:{});return true;
}
