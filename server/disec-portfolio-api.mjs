import { runPortfolioImpact } from './disec-portfolio-impact.mjs';

export class PortfolioImpactError extends Error {
  constructor(status,code,message) {super(message);this.status=status;this.code=code;}
}
const invalid = () => new PortfolioImpactError(422,'IMPACT_INVALID','Confira a versão, a metodologia e os filtros da simulação.');
const shape = (v,keys) => v && typeof v==='object' && !Array.isArray(v) && Object.keys(v).every(k=>keys.includes(k));
const date = v => typeof v==='string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0,10)===v;
const weightOK = m => m?.weights?.maturity===40 && m.weights.alignment===40 && m.weights.readiness===20;

// Numeric comparison is not proof that the original evidence has the same meaning.
function semanticSignature(method) {
  const {scale,criteria}=method||{};
  if(!Array.isArray(scale)||!scale.length||!Array.isArray(criteria)||!criteria.length ||
    !scale.every(s=>Number.isFinite(s?.value)&&typeof s.label==='string'&&s.label.trim()) ||
    !criteria.every(c=>typeof c?.id==='string'&&c.id&&typeof c.pillar==='string'&&typeof c.name==='string'&&c.name.trim()&&typeof c.guidance==='string'&&typeof c.required==='boolean') ||
    new Set(criteria.map(c=>c.id)).size!==criteria.length) return null;
  return JSON.stringify([scale.map(s=>[s.value,s.label]),criteria.map(c=>[c.id,c.pillar,c.name,c.guidance,c.required]).sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0)]);
}
function evidenceReview(base,proposal) {
  const a=semanticSignature(base),b=semanticSignature(proposal);
  return a===null||b===null?'UNDETERMINED':a===b?'NO_CHANGE_DETECTED':'REQUIRED';
}

export async function simulatePublishedPortfolio(actor,body,{transaction,validateMethod,project,filter,engine=runPortfolioImpact}) {
  if(!actor?.v2)throw new PortfolioImpactError(403,'FORBIDDEN','A simulação de carteira exige sessão institucional.');
  if(!shape(body,['baseVersion','config','filters','cutoffsOnly']) || !Number.isSafeInteger(body.baseVersion) || body.baseVersion<1 || body.baseVersion>2147483647 || (body.cutoffsOnly!==undefined&&typeof body.cutoffsOnly!=='boolean'))throw invalid();
  const filters=body.filters===undefined?{}:body.filters;
  if(!shape(filters,['q','sector','since','until']) || Object.values(filters).some(v=>typeof v!=='string'||v.length>120) || ['since','until'].some(k=>filters[k]&&!date(filters[k])) || (filters.since&&filters.until&&filters.since>filters.until))throw invalid();
  let config;
  try { config=validateMethod(body.config); } catch { throw invalid(); }
  if(!weightOK(config))throw invalid();
  const {baseline,rows}=await transaction(actor,async c=>{
    for(const permission of ['methodology.simulate','methodology.read','reports.read'])await c.query('SELECT identity.require_permission($1,$2)',[permission,null]);
    const reference=(await c.query('SELECT config FROM disec_method WHERE version=$1',[body.baseVersion])).rows[0]?.config;
    if(!reference)throw new PortfolioImpactError(404,'IMPACT_REFERENCE_NOT_FOUND','Versão de referência não encontrada.');
    const source=(await c.query('SELECT identity.ranking_source($1) items',['reports.read'])).rows[0]?.items;
    if(!Array.isArray(source))throw new PortfolioImpactError(503,'IMPACT_SOURCE_UNAVAILABLE','Fonte de publicações indisponível.');
    const since=filters.since?Date.parse(filters.since):null, until=filters.until?Date.parse(filters.until)+86400000:null;
    const selected=filter(project(source),{q:filters.q,sector:filters.sector}).filter(r=>{
      if(since===null&&until===null)return true;
      if(!r.publicationAt)return false;
      const stamp=Date.parse(r.publicationAt);
      return Number.isFinite(stamp)&&(since===null||stamp>=since)&&(until===null||stamp<until);
    });
    return {baseline:reference,rows:selected};
  });
  if(!weightOK(baseline))throw invalid();
  let result;
  try { result=await engine({baseVersion:body.baseVersion,baseline,config,rows,cutoffsOnly:body.cutoffsOnly??false}); }
  catch(error) {
    if(error?.message==='IMPACT_REQUIRES_CUTOFFS_ONLY')throw new PortfolioImpactError(422,'IMPACT_REQUIRES_CUTOFFS_ONLY','A proposta altera o cálculo dos pilares. Autorize comparar somente os cortes, sem recalcular as notas publicadas.');
    if(error?.message==='IMPACT_LIMIT')throw new PortfolioImpactError(422,'IMPACT_LIMIT','Refine os filtros para reduzir o volume da simulação.');
    if(error?.message==='IMPACT_BUSY')throw new PortfolioImpactError(429,'IMPACT_BUSY','Simulações em execução. Tente novamente.');
    throw new PortfolioImpactError(503,'IMPACT_EXECUTION_FAILED','Simulador Python indisponível. Nenhuma avaliação foi alterada.');
  }
  return {...result,source:'CURRENT_AUTHORIZED_PORTFOLIO',engine:'PYTHON',evidenceReview:evidenceReview(baseline,config)};
}
