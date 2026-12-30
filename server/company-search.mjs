// Explicit public-company search, not automatic lead generation or contact enrichment.
import {DomainError,insist} from './domain.mjs';
import {validateLegalIdentity} from './legal-identity.mjs';
const attribution={name:'Consulta Data Stone',url:'https://www.datastone.com.br/consulta'};
export function normalizeCompanySearch(value){
 insist(typeof value==='string'&&value.trim().length>=3&&value.trim().length<=100&&!/[\x00-\x1f\x7f]/.test(value),422,'INVALID_COMPANY_SEARCH','Informe o nome empresarial (3 a 100 caracteres).');
 return value.trim().replace(/\s+/g,' ');
}
export function projectCompanySearch(raw){
 insist(Array.isArray(raw?.resultados),503,'SEARCH_INVALID_RESPONSE','A fonte retornou uma resposta inválida.');
 const items=[],seen=new Set(),short=(v,max)=>typeof v==='string'?v.trim().slice(0,max):'';
 for(const row of raw.resultados.slice(0,10)){
  if(!row||typeof row!=='object'||typeof row.cnpj!=='string'||!/^\d{14}$/.test(row.cnpj))continue;
  try{validateLegalIdentity('CNPJ',row.cnpj);}catch{continue;}
  const legalName=short(row.razao_social,160);if(!legalName||seen.has(row.cnpj))continue;seen.add(row.cnpj);
  items.push({cnpj:row.cnpj,legalName,tradeName:short(row.nome_fantasia,80),city:short(row.cidade,80),state:/^[A-Z]{2}$/.test(row.uf)?row.uf:'',status:short(row.situacao,80)});
 }
 return items;
}
export function createCompanySearch({fetcher=globalThis.fetch,clock=Date.now}={}){
 const actors=new Map();let minute=-1,count=0,inflight=0;
 return async function search(value,actorId){
  const query=normalizeCompanySearch(value),window=Math.floor(clock()/60000);
  if(minute!==window){minute=window;count=0;actors.clear();}
  const previous=actors.get(actorId)||0;
  insist(previous<5&&count<30&&inflight<4,429,'COMPANY_SEARCH_LIMIT','Limite de consulta atingido. Tente novamente mais tarde.');
  actors.set(actorId,previous+1);count++;inflight++;
  try{
   const url='https://www.datastone.com.br/consulta/api/v1/busca?q='+encodeURIComponent(query);
   const r=await fetcher(url,{signal:AbortSignal.timeout(5000),redirect:'error',headers:{Accept:'application/json'}});
   insist(r.ok,r.status===429?429:503,'COMPANY_SEARCH_UNAVAILABLE','Pesquisa cadastral indisponível. Continue com o CNPJ ou preenchimento manual.');
   const reader=r.body.getReader();let size=0;const chunks=[];
   try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>65536){await reader.cancel();throw Error('response limit');}chunks.push(Buffer.from(value));}}finally{reader.releaseLock();}
   const items=projectCompanySearch(JSON.parse(Buffer.concat(chunks).toString('utf8')));
   return {items,source:{...attribution}};
  }catch(e){if(e instanceof DomainError)throw e;throw new DomainError(503,'COMPANY_SEARCH_UNAVAILABLE','Pesquisa cadastral indisponível. Continue com o preenchimento manual.');}finally{inflight--;}
 };
}
export const searchCompaniesPublic=createCompanySearch();
