import { DomainError, insist } from './domain.mjs';
const uf=new Set('AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO SC SP SE TO RR'.split(' '));
export function normalizeCep(value){
 insist(typeof value==='string'&&/^\d{5}-?\d{3}$/.test(value.trim()),422,'INVALID_CEP','Informe um CEP de oito dígitos.');
 return value.trim().replace('-','');
}
export function createCepLookup({fetcher=globalThis.fetch,clock=Date.now}={}){
 const cache=new Map(),actors=new Map(),inflight=new Map();let globalWindow={minute:-1,count:0};
 return async function lookup(value,actorId){
  const cep=normalizeCep(value),now=clock(),minute=Math.floor(now/60000);
  for(const [key,v] of actors)if(v.minute!==minute)actors.delete(key);
  if(!actors.has(actorId)&&actors.size>=2000)throw new DomainError(429,'CEP_RATE_LIMIT','Limite de consultas atingido.');
  const actor=actors.get(actorId)||{minute,count:0};
  insist(actor.count<10,429,'CEP_RATE_LIMIT','Limite de dez consultas por minuto. Aguarde e tente novamente.');
  actor.count++;actors.set(actorId,actor);
  const hit=cache.get(cep);if(hit&&hit.expires>now)return {...hit.data,cached:true};
  if(inflight.has(cep))return {...await inflight.get(cep),cached:false};
  if(globalWindow.minute!==minute)globalWindow={minute,count:0};
  insist(globalWindow.count<60&&inflight.size<6,429,'CEP_RATE_LIMIT','Serviço de CEP temporariamente ocupado.');
  globalWindow.count++;
  const work=(async()=>{
   try{
    const response=await fetcher('https://viacep.com.br/ws/'+cep+'/json/',{signal:AbortSignal.timeout(5000),redirect:'error',headers:{Accept:'application/json'}});
    insist(response.ok,503,'CEP_UNAVAILABLE','Consulta de CEP indisponível. Utilize o preenchimento manual.');
    const reader=response.body.getReader();let size=0;const chunks=[];
    try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>32768){await reader.cancel();throw Error('oversized');}chunks.push(Buffer.from(value));}}finally{reader.releaseLock();}
    const d=JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if(d?.erro===true||d?.erro==='true')throw new DomainError(404,'CEP_NOT_FOUND','CEP não localizado.');
    const clean=(v,max)=>typeof v==='string'?v.trim().slice(0,max):'';
    insist(typeof d?.cep==='string'&&d.cep.replace('-','')===cep&&uf.has(d.uf)&&clean(d.localidade,80),503,'CEP_INVALID_RESPONSE','Resposta de CEP inválida.');
    const data={postalCode:cep.slice(0,5)+'-'+cep.slice(5),city:clean(d.localidade,80),state:d.uf,street:clean(d.logradouro,200),neighborhood:clean(d.bairro,100),source:'ViaCEP'};
    if(cache.size>=1000)cache.delete(cache.keys().next().value);cache.set(cep,{data,expires:clock()+3600000});
    return data;
   }catch(e){if(e instanceof DomainError)throw e;throw new DomainError(503,'CEP_UNAVAILABLE','Consulta de CEP indisponível. Utilize o preenchimento manual.');}
  })();
  inflight.set(cep,work);try{return {...await work,cached:false};}finally{inflight.delete(cep);}
 };
}
export const lookupCep=createCepLookup();
