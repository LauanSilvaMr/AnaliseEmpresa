// Advisory review of a validated proposal (DISEC Meta 4). No activation or approval is inferred.
const pillars=['maturity','alignment','readiness'];
const routes=['Converter','Desenvolver','Conectar','Nutrir'];
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export function reviewMethodImpact(base,proposal){
 const flags=new Set(),affected=new Set();
 const set=(key,condition)=>{if(condition)flags.add(key);};
 set('CALCULATION',pillars.some(p=>base.weights[p]!==proposal.weights[p])||base.evidenceAboveScore!==proposal.evidenceAboveScore||!same(base.scale.map(s=>s.value),proposal.scale.map(s=>s.value))||!same(base.criteria.map(c=>c.id),proposal.criteria.map(c=>c.id)));
 set('CALCULATION',base.minCoverage!==proposal.minCoverage||!same(base.decisionPolicy,proposal.decisionPolicy));
 set('EVIDENCE_SEMANTICS',!same(base.decisionPolicy,proposal.decisionPolicy)||!same(base.reviewBand,proposal.reviewBand)||base.validityMonths!==proposal.validityMonths);
 set('CUTOFFS',['maturity','alignment'].some(p=>base.thresholds[p]!==proposal.thresholds[p]));
 set('EVIDENCE_SEMANTICS',!same(base.scale.map(s=>[s.value,s.label]),proposal.scale.map(s=>[s.value,s.label])));
 const old=new Map(base.criteria.map(c=>[c.id,c])),next=new Map(proposal.criteria.map(c=>[c.id,c]));
 for(const id of new Set([...old.keys(),...next.keys()])){
  const a=old.get(id),b=next.get(id);
  const calc=!a||!b||['pillar','weight','required'].some(k=>a[k]!==b[k]);
  const semantic=!a||!b||['pillar','name','guidance','required','code','question'].some(k=>a[k]!==b[k])||!same(a.anchors||{},b.anchors||{})||!same(a.questions||[],b.questions||[]);
  set('CALCULATION',calc);set('EVIDENCE_SEMANTICS',semantic);
  if(calc||semantic)affected.add(id);
 }
 set('RANKING_ORDER',!same(base.order.map(x=>[x.field,x.direction]),proposal.order.map(x=>[x.field,x.direction])));
 set('DISPLAY',base.decimals!==proposal.decimals);
 set('ROUTING',routes.some(r=>base.routes[r]!==proposal.routes[r]));
 set('METADATA',base.name!==proposal.name);
 const categories=['CALCULATION','CUTOFFS','EVIDENCE_SEMANTICS','RANKING_ORDER','DISPLAY','ROUTING','METADATA'].filter(k=>flags.has(k));
 return {version:'method-impact-v1',categories,affectedCriteria:[...affected].sort(),requiresEvidenceReview:flags.has('EVIDENCE_SEMANTICS'),cohortMode:flags.has('CALCULATION')?'CUTOFF_ONLY_PARTIAL':flags.has('EVIDENCE_SEMANTICS')?'CUTOFF_COMPARISON_WITH_SEMANTIC_WARNING':'CUTOFF_COMPARISON'};
}
