import {randomBytes} from 'node:crypto';
import {pool} from './repository.mjs';
import {insist} from './domain.mjs';
import {mailboxShape,mailboxTokenDigest,mailboxText,validateMailboxRequest} from './mailbox-request-model.mjs';
const buckets=new Map();
async function query(sql,params){try{return await pool.query(sql,params);}catch(error){if(error.message==='INVALID_TOKEN')insist(false,422,'INVALID_TOKEN','Link inválido ou expirado.');if(error.message==='MAILBOX_RATE_LIMIT')insist(false,429,'MAILBOX_RATE_LIMIT','Muitas solicitações. Aguarde para tentar novamente.');throw error;}}
function admit(req,action,clock){
 const now=clock(),ip=req.socket?.remoteAddress||'unknown',write=['prepare','submit'].includes(action),key=ip+':'+(write?'write':'read');
 for(const [entry,value]of buckets)if(value.hourUntil<=now)buckets.delete(entry);
 let item=buckets.get(key);insist(item||buckets.size<4096,429,'MAILBOX_RATE_LIMIT','Muitas solicitações. Aguarde para tentar novamente.');
 if(!item){item={minuteUntil:now+60000,hourUntil:now+3600000,minute:0,hour:0};buckets.set(key,item);}
 if(item.minuteUntil<=now){item.minuteUntil=now+60000;item.minute=0;}
 insist(item.minute<(write?5:30)&&(!write||item.hour<20),429,'MAILBOX_RATE_LIMIT','Muitas solicitações. Aguarde para tentar novamente.');item.minute++;item.hour++;
}
export async function handleMailboxRequest({path,req,res,reply,bodyOf,requestId,clock=()=>Date.now()}){
 if(process.env.ADTIS_V2_ENABLED!=='true'||req.method!=='POST')return false;
 const match=path.match(/^\/api\/identity\/mailbox-request\/(prepare|submit|status|reply|withdraw)$/);if(!match)return false;
 const action=match[1];admit(req,action,clock);const b=await bodyOf(req);
 if(action==='prepare'){mailboxShape(b,[]);const token=randomBytes(32).toString('hex');await query('SELECT identity.prepare_mailbox_request($1,$2)',[mailboxTokenDigest(token),requestId]);reply(res,202,{token,expiresInSeconds:1800});return true;}
 const keys={submit:['token','name','organization','purpose','requestedIdentity','externalContact','requestConsent','contactConsent','noticeVersion'],status:['token'],reply:['token','complementId','revision','response'],withdraw:['token','revision']}[action];mailboxShape(b,keys);const digest=mailboxTokenDigest(b.token);
 if(action==='submit'){const{token,...fields}=b;const canonical=validateMailboxRequest(fields);const data=(await query('SELECT identity.submit_mailbox_request($1,$2,$3) data',[digest,canonical,requestId])).rows[0].data;reply(res,202,data);return true;}
 if(action==='status'){const data=(await query('SELECT identity.own_mailbox_request($1) data',[digest])).rows[0].data;insist(data,422,'INVALID_TOKEN','Link inválido ou expirado.');reply(res,200,data);return true;}
 insist(Number.isSafeInteger(b.revision)&&b.revision>0,422,'INVALID_REVISION','Atualize o pedido antes de continuar.');
 if(action==='reply'){insist(typeof b.complementId==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(b.complementId),422,'INVALID_COMPLEMENT','Confira o complemento.');await query('SELECT identity.reply_mailbox_request($1,$2,$3,$4,$5)',[digest,b.complementId,b.revision,mailboxText(b.response,12,2000),requestId]);}
 else await query('SELECT identity.withdraw_mailbox_request($1,$2,$3)',[digest,b.revision,requestId]);
 reply(res,200,{ok:true});return true;
}
