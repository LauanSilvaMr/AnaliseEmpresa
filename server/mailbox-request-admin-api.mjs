import {transaction,mutation} from './repository.mjs';
import {insist} from './domain.mjs';
import {mailboxShape,mailboxText} from './mailbox-request-model.mjs';
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
export async function handleMailboxRequestAdmin({path,req,res,actor,reply,bodyOf,requestId}){
 if(process.env.ADTIS_V2_ENABLED!=='true')return false;
 const match=path.match(/^\/api\/identity\/mailbox-requests(?:\/([a-f0-9-]{36})(\/action)?)?$/);if(!match)return false;
 const rid=match[1];if(rid)insist(uuid.test(rid),422,'INVALID_ID','Pedido inválido.');
 if(req.method==='GET'&&!match[2]){
  const params=new URL(req.url,'http://localhost').searchParams;insist([...params.keys()].every(k=>['state','limit','cursor'].includes(k))&&[...params.keys()].every(k=>params.getAll(k).length===1),400,'INVALID_FILTER','Filtros inválidos.');
  let data;if(rid){insist(params.size===0,400,'INVALID_FILTER','Filtros inválidos.');data=await transaction(actor,async c=>(await c.query('SELECT identity.mailbox_request_detail($1) data',[rid])).rows[0].data);}
  else{const raw=params.get('limit')??'100';insist(/^[0-9]{1,3}$/.test(raw)&&Number(raw)>0&&Number(raw)<=100,400,'INVALID_FILTER','Limite inválido.');let cursor=null;if(params.has('cursor')){try{cursor=JSON.parse(params.get('cursor'));}catch{insist(false,400,'INVALID_FILTER','Página inválida.');}}data=await transaction(actor,async c=>(await c.query('SELECT identity.mailbox_requests($1,$2,$3) data',[Number(raw),params.get('state'),cursor])).rows[0].data);}
  reply(res,200,data);return true;
 }
 if(req.method!=='POST'||!rid||!match[2])return false;
 const b=await bodyOf(req);const actions={START_REVIEW:[],REQUEST_COMPLEMENT:['message','internalNote'],CANCEL_COMPLEMENT:['internalNote'],FORWARD:['responsibleId','internalNote','publicMessage'],RECORD_EXTERNAL_REPORT:['occurredAt','reference','internalNote','publicMessage'],CLOSE:['internalNote','publicMessage']};
 insist(typeof b?.action==='string'&&Object.hasOwn(actions,b.action),422,'INVALID_MAILBOX_ACTION','Ação inválida.');mailboxShape(b,['action','revision',...actions[b.action]]);insist(Number.isSafeInteger(b.revision)&&b.revision>0,422,'INVALID_REVISION','Atualize o pedido antes de continuar.');
 const{action,revision,...fields}=b;
 for(const name of Object.keys(fields)){if(name==='responsibleId')mailboxText(fields[name],1,100);else if(name==='occurredAt')insist(typeof fields[name]==='string'&&Number.isFinite(Date.parse(fields[name]))&&Date.parse(fields[name])<=Date.now(),422,'INVALID_MAILBOX_ACTION','Data inválida.');else mailboxText(fields[name],12,name==='message'?2000:name==='reference'?200:name==='internalNote'&&action==='RECORD_EXTERNAL_REPORT'?1000:500);}
 const result=await mutation(actor,'POST '+path,req.headers['idempotency-key'],b,requestId,async c=>({status:200,data:(await c.query('SELECT identity.act_on_mailbox_request($1,$2,$3,$4,$5) data',[rid,revision,action,fields,requestId])).rows[0].data}));
 if(result.replayed)res.setHeader('Idempotency-Replayed','true');reply(res,result.status,result.data);return true;
}
