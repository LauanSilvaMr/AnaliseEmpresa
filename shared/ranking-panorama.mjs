/** Dashboard-only rankings. Official eligibility and DISEC scoring remain on server. */
const states=[["EM_TRIAGEM","Em triagem"],["EM_AUDITORIA","Em auditoria"],["EM_REVISAO","Em revisão"],["CONCLUIDA","Concluída"],["PUBLICADA","Publicada"]];
const hasFullPublishing=e=>Boolean(e?.disecPublished?.evaluationId||e?.disecApproved?.publishedAt);
const grouped=(items,field)=>{
 const counts=new Map();
 for(const item of items){const label=field(item);if(!label)continue;counts.set(label,(counts.get(label)||0)+1);}
 return [...counts].map(([label,count])=>({label,count})).sort((a,b)=>b.count-a.count||a.label.localeCompare(b.label,'pt-BR'));
};
export function rankingPanorama(records=[],metrics={}){
 const items=Array.isArray(records)?records.filter(r=>r&&typeof r.id==='string'):[];
 const published=items.filter(hasFullPublishing);
 const essential=r=>[r.name,r.sector,r.city,r.responsible].every(v=>typeof v==="string"&&v.trim().length);
 return {
  total:items.length,published:published.length,unpublished:items.length-published.length,
  completeEssential:items.filter(essential).length,fieldsConsidered:4,
  routes:grouped(published,r=>(r.disecPublished?.result||r.disecApproved?.result)?.route),
  bySector:grouped(items,r=>r.sector),
  status:states.map(([code,label])=>({label,state:code,count:items.filter(r=>r.state===code).length})),
  recent:[...items].filter(r=>Number.isFinite(Date.parse(r.updated_at||r.date||r.created_at||''))).sort((a,b)=>Date.parse(b.updated_at||b.date||b.created_at)-Date.parse(a.updated_at||a.date||a.created_at)).slice(0,5),
 };
}
