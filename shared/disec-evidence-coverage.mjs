// Descriptive coverage, not a score of trust or proof of document validation.
const pillars = ['maturity','alignment','readiness'];
const present = v => typeof v === 'string' && v.trim().length > 0;
const date = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0,10) === v;
const pct = (n,total) => total ? Math.floor(100*n/total) : null;
const unavailable = () => ({version:'coverage-v1',status:'UNAVAILABLE',coverage:null,requiredCoverage:null,verification:'NOT_ASSESSED',pillars:null,context:null,emptyPillars:[],gaps:[]});

export function evidenceCoverage(payload,method) {
 const criteria=method?.criteria,scale=method?.scale;
 if(!Array.isArray(criteria)||!criteria.length||criteria.length>100||!Array.isArray(scale)||!scale.length||!Array.isArray(payload?.scores))return unavailable();
 const ids=new Set(criteria.map(c=>c?.id));
 if(ids.size!==criteria.length||criteria.some(c=>!present(c?.id)||!pillars.includes(c.pillar)||typeof c.required!=='boolean')||pillars.some(p=>!criteria.some(c=>c.pillar===p)))return unavailable();
 const values=new Set(scale.map(s=>s?.value));
 if(values.size!==scale.length||[...values].some(v=>typeof v!=='number'||!Number.isFinite(v)))return unavailable();
 const scores=new Map();
 for(const s of payload.scores){if(!ids.has(s?.id)||scores.has(s.id))return unavailable();scores.set(s.id,s);}
 const groups=Object.fromEntries(pillars.map(p=>[p,{total:0,complete:0,required:0,requiredComplete:0}]));
 const gaps=[];
 for(const c of criteria){
  const s=scores.get(c.id),g=groups[c.pillar],missing=[];
  // Meta 4: critério em branco fica fora da conta; evidência só é exigida para nota acima do limite.
  if(!values.has(s?.value))missing.push('score');
  else if(s.value>(method.evidenceAboveScore??3)&&!present(s?.evidence))missing.push('evidence');
  if(Array.isArray(payload.evidenceValidations)&&payload.evidenceValidations.some(v=>v.criterionId===c.id&&v.state==='CONTESTED'))missing.push('contestedEvidence');
  g.total++;if(c.required)g.required++;
  if(missing.length)gaps.push({id:c.id,pillar:c.pillar,required:c.required,missing});
  else{g.complete++;if(c.required)g.requiredComplete++;}
 }
 const context={vertical:/^(V[1-6]|ADJ|OUT)$/.test(payload.primaryVertical??'')&&present(payload.verticalReason),interview:date(payload.interviewDate)&&present(payload.participants)};
 const required=criteria.filter(c=>c.required).length,requiredMissing=gaps.filter(g=>g.required).length;
 const emptyPillars=pillars.filter(p=>groups[p].complete===0);
 const status=requiredMissing||emptyPillars.length||!context.vertical||!context.interview?'REQUIRED_PENDING':gaps.length?'REQUIRED_COMPLETE':'COMPLETE';
 for(const g of Object.values(groups)){g.coverage=pct(g.complete,g.total);g.requiredCoverage=pct(g.requiredComplete,g.required);}
 return {version:'coverage-v1',status,coverage:pct(criteria.length-gaps.length,criteria.length),requiredCoverage:pct(required-requiredMissing,required),verification:'NOT_ASSESSED',pillars:groups,context,emptyPillars,gaps};
}
