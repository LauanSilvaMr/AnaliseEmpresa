/** Internal acknowledgment only. No external digital certification is implied. */
export const GOVERNANCE_VERSION = '2026.12.4';
const fail = message => { throw new Error(message); };
const bounded = (v,min,max) => typeof v==='string' && v.trim().length>=min && v.length<=max;
export function canonicalJSON(value) {
 if (Array.isArray(value)) return '['+value.map(canonicalJSON).join(',')+']';
 if (value && typeof value==='object') return '{'+Object.keys(value).sort().filter(k=>value[k]!==undefined).map(k=>JSON.stringify(k)+':'+canonicalJSON(value[k])).join(',')+'}';
 return JSON.stringify(value);
}
const volatile = new Set(['updatedAt','updated_at','atualizadoEm']);
function stable(value) {
 if(Array.isArray(value)) return value.map(stable);
 if(value && typeof value==='object') return Object.fromEntries(Object.entries(value).filter(([k])=>!volatile.has(k)).map(([k,v])=>[k,stable(v)]));
 return value;
}
export function stageSnapshot(stage,{data={},evaluation=null}={}) {
 if(!Number.isInteger(stage)||stage<1||stage>8) fail('Etapa inválida.');
 const clean=stable(data);
 // Derived completion bookkeeping is not the content acknowledged by the actor.
 // A opinião da startup sobre a reunião é registrada depois e não altera o conteúdo assinado.
 delete clean.opiniao;
 // A marca da versão do fluxo é bookkeeping (pode ser gravada na conclusão da N1).
 delete clean.workflow;
 if(stage===2) delete clean.n1;
 if(stage===4 && clean.n2) for(const k of ['nota','notaGeral','rota','avaliacao','pilares','prontidaoAlta']) delete clean.n2[k];
 if(stage===5 && clean.revisao) for(const k of ['analistas','concluidaEm','segundoOlhar']) delete clean.revisao[k];
 if(stage===6 && clean.validacao) for(const k of ['analistas','concluidaEm']) delete clean.validacao[k];
 if(stage===7) {delete clean.confirmacao;delete clean.recusas;}
 const ev=evaluation?{id:evaluation.id,methodVersion:evaluation.methodVersion??evaluation.method_version,payload:stable(evaluation.payload)}:null;
 return {version:GOVERNANCE_VERSION,stage,data:clean,evaluation:ev};
}
export function validScheduleDate(v) {
 return typeof v==='string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v+'T12:00:00Z')) && new Date(v+'T12:00:00Z').toISOString().slice(0,10)===v;
}
export function validateCatalog(p) {
 if(!p||!['anchor','persona'].includes(p.kind)||!bounded(p.name,2,160)||!bounded(p.area,2,120)||!bounded(p.description,10,4000)||typeof p.active!=='boolean') fail('Catálogo inválido: informe tipo, nome, área, descrição e situação.');
 return {kind:p.kind,name:p.name.trim(),area:p.area.trim(),description:p.description.trim(),active:p.active};
}
export function validateFollowup(p,{releasedAt,now=Date.now(),appealDays=15}={}) {
 if(!p||!['appeal','milestone','feedback'].includes(p.kind)||!bounded(p.summary,20,4000)||!bounded(p.evidence,3,1000)) fail('Informe tipo, relato (20 caracteres) e evidência.');
 let url; try{url=new URL(p.evidence);}catch{fail('A evidência deve ser um link HTTP(S) verificável.');}
 if(!['https:','http:'].includes(url.protocol)) fail('Link de evidência inválido.');
 if(!releasedAt||!Number.isFinite(new Date(releasedAt).getTime())) fail('É necessário resultado publicado.');
 const elapsed=new Date(now).getTime()-new Date(releasedAt).getTime();
 if(elapsed<0) fail('Resultado ainda não publicado.');
 if(p.kind==='appeal' && elapsed>appealDays*86400000) fail('Prazo de contestação encerrado.');
 if(p.kind==='milestone' && ![6,12].includes(p.month)) fail('O marco deve indicar 6 ou 12 meses.');
 return {kind:p.kind,summary:p.summary.trim(),evidence:p.evidence.trim(),month:p.kind==='milestone'?p.month:null};
}
