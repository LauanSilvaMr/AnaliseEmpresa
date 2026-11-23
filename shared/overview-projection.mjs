/** Read-only data projection for Visão Geral; no simulated progress or scores. */
const stages=[["EM_TRIAGEM","Triagem"],["EM_AUDITORIA","Auditoria"],["EM_REVISAO","Revisão humana"],["CONCLUIDA","Concluída"],["PUBLICADA","Publicada"]];
const routes=["Converter","Desenvolver","Conectar","Nutrir"];
const validDate=value=>{const n=Date.parse(value||"");return Number.isFinite(n)?n:0;};
export function deriveOverview(records=[],metrics={}) {
 const items=Array.isArray(records)?records.filter(x=>x&&typeof x.id==="string"):[];
 const byStage=stages.map(([state,label])=>({state,label,count:items.filter(x=>x.state===state).length}));
 const routesCount=routes.map(route=>({route,count:items.filter(x=>x.disecApproved?.result?.route===route).length})).filter(x=>x.count>0);
 const inReview=Number.isFinite(Number(metrics.inReview))?Number(metrics.inReview):items.filter(x=>x.state==="EM_REVISAO").length;
 const pending=Number.isFinite(Number(metrics.pendingApprovals))?Number(metrics.pendingApprovals):0;
 const unassigned=items.filter(x=>!x.responsible).length;
 const priorities=[
  {kind:"approval",title:"Aprovações DISEC aguardando decisão",count:pending,detail:"Resultados concluídos aguardam autorização administrativa",page:"pending"},
  {kind:"review",title:"Avaliações para revisão humana",count:inReview,detail:"Análises precisam de verificação especializada",page:"analyses"},
  {kind:"unassigned",title:"Empresas sem responsável informado",count:unassigned,detail:"Verifique a necessidade de atribuição de carteira",page:"supervision"}
 ].filter(x=>x.count>0);
 const average=metrics.evaluation?.average==null || !Number.isFinite(Number(metrics.evaluation.average))?null:Number(metrics.evaluation.average);
 return {
  total:items.length,average,
  approved:Number.isFinite(Number(metrics.approved))?Number(metrics.approved):items.filter(x=>Boolean(x.disecApproved)).length,
  published:Number.isFinite(Number(metrics.published))?Number(metrics.published):items.filter(x=>Boolean(x.disecApproved?.publishedAt)).length,
  inProgress:Number.isFinite(Number(metrics.inProgress))?Number(metrics.inProgress):items.filter(x=>["EM_TRIAGEM","EM_AUDITORIA","EM_REVISAO"].includes(x.state)).length,
  pendingApprovals:pending,inReview,unassigned,priorities,byStage,routes:routesCount,
  recent:[...items].filter(x=>validDate(x.updated_at||x.date||x.created_at)>0).sort((a,b)=>validDate(b.updated_at||b.date||b.created_at)-validDate(a.updated_at||a.date||a.created_at)).slice(0,6)
 };
}
