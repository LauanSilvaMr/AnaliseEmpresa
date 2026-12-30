import { createHash } from 'node:crypto';
import { changesCalculation, runPortfolioImpact } from './disec-portfolio-impact.mjs';
import { audit } from './repository.mjs';
import { strategicCsv } from '../shared/intelligence-csv.mjs';

export class PortfolioImpactError extends Error {
  constructor(status,code,message) {super(message);this.status=status;this.code=code;}
}
const invalid = () => new PortfolioImpactError(422,'IMPACT_INVALID','Confira a versão, a metodologia e os filtros da simulação.');
const shape = (v,keys) => v && typeof v==='object' && !Array.isArray(v) && Object.keys(v).every(k=>keys.includes(k));
const date = v => typeof v==='string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0,10)===v;
const weightOK = m => m?.weights?.maturity===40 && m.weights.alignment===40 && m.weights.readiness===20;
const scoreWhitespace = "\t\n\v\f\r \u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff";

async function includeCriterionScores(client, rows, baseVersion, recalculate) {
  const ids = rows.filter(r => r.resultStatus === 'PUBLISHED').map(r => r.evaluationId);
  if (!ids.length) return rows;
  // Apply evaluation permissions as well as the publication scope. Pass only scores and presence flags to Python.
  const inputs = await client.query(`
    SELECT e.id,e.payload->>'primaryVertical' vertical,
      CASE WHEN e.method_version=$2 AND $3 THEN (
        SELECT jsonb_agg(jsonb_build_object(
          'id',score->>'id','value',score->'value',
          'evidence',jsonb_typeof(score->'evidence')='string'
            AND jsonb_typeof(score->'justification')='string'
            AND length(btrim(score->>'evidence',$4))>0
            AND length(btrim(score->>'justification',$4))>0))
        FROM jsonb_array_elements(CASE WHEN jsonb_typeof(e.payload->'scores')='array'
          THEN e.payload->'scores' ELSE '[]'::jsonb END) score
      ) END criteria
    FROM adtis.disec_evaluation e
    WHERE e.id=ANY($1::uuid[]) AND identity.can_startup('evaluation.read',e.startup_id)
  `, [ids, baseVersion, recalculate, scoreWhitespace]);
  const saved = new Map(inputs.rows.map(r => [r.id, r]));
  return rows.map(row => {
    const entry = saved.get(row.evaluationId);
    return {...row, vertical: /^V[1-6]$/.test(entry?.vertical) ? entry.vertical : null, criteria: entry?.criteria ?? []};
  });
}

function exportAdvancedReport(result, rows) {
  const companies = new Map(rows.map(r => [r.evaluationId, r.name]));
  const changes = result.mudancas.map(item => ({...item, empresa: companies.get(item.id)}));
  const matrix = Object.entries(result.matriz_trilha_atual_para_simulada).flatMap(([from, transitions]) =>
    Object.entries(transitions).map(([to, n]) => ['Transição', '', n, from, to, '', '', '', '']));
  const groups = Object.entries(result.grupos).flatMap(([key, entries]) =>
    entries.map(item => [key, item.nome, item.avaliacoes, '', '', '', '', item.variacao_media, '']));
  const details = changes.map(item => ['Empresa', item.empresa, 1, item.trilha_atual, item.trilha_simulada,
    item.nota_atual, item.nota_simulada, item.variacao, '']);
  const exclusions = Object.entries(result.registros_excluidos).map(([key, count]) =>
    ['Exclusão', '', count, '', '', '', '', '', key]);
  const excludedEvaluations = result.nao_comparaveis.filter(item => item.id).map(item =>
    ['Avaliação excluída', item.id, 1, '', '', '', '', '', item.motivo]);
  const sensitivity = result.sensibilidade.map(item => ['Sensibilidade', item.id, '', '', '', '', '', item.amplitude_pontos, item.pilar]);
  return {...result, mudancas: changes, exportacao: {
    csv: strategicCsv(['Grupo','Item','Avaliações','Trilha atual','Trilha simulada','Nota atual','Nota simulada','Variação','Motivo/Pilar'],
      [...matrix, ...groups, ...details, ...exclusions, ...excludedEvaluations, ...sensitivity]),
    arquivo:'adtis-impacto-disec.csv',
  }};
}

// Numeric comparison is not proof that the original evidence has the same meaning.
function semanticSignature(method) {
  const {scale,criteria}=method||{};
  if(!Array.isArray(scale)||!scale.length||!Array.isArray(criteria)||!criteria.length ||
    !scale.every(s=>Number.isFinite(s?.value)&&typeof s.label==='string'&&s.label.trim()) ||
    !criteria.every(c=>typeof c?.id==='string'&&c.id&&typeof c.pillar==='string'&&typeof c.name==='string'&&c.name.trim()&&typeof c.guidance==='string'&&typeof c.required==='boolean') ||
    new Set(criteria.map(c=>c.id)).size!==criteria.length) return null;
  return JSON.stringify([method.decisionPolicy??null,method.minCoverage??null,scale.map(s=>[s.value,s.label]),criteria.map(c=>[c.id,c.pillar,c.name,c.guidance,c.required,c.anchors||{},c.questions||[]]).sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0)]);
}
function evidenceReview(base,proposal) {
  const a=semanticSignature(base),b=semanticSignature(proposal);
  return a===null||b===null?'UNDETERMINED':a===b?'NO_CHANGE_DETECTED':'REQUIRED';
}

export async function simulatePublishedPortfolio(actor,body,{transaction,validateMethod,project,filter,engine=runPortfolioImpact,requestId}) {
  if(!actor?.v2)throw new PortfolioImpactError(403,'FORBIDDEN','A simulação de carteira exige sessão institucional.');
  if(!shape(body,['baseVersion','config','filters','cutoffsOnly','reason']) || !Number.isSafeInteger(body.baseVersion) || body.baseVersion<1 || body.baseVersion>2147483647 || (body.cutoffsOnly!==undefined&&typeof body.cutoffsOnly!=='boolean'))throw invalid();
  const advanced=body.reason!==undefined;
  if (advanced && (typeof body.reason!=='string' || body.reason.trim().length<10 || body.reason.length>2000))
    throw new PortfolioImpactError(422,'IMPACT_REASON_REQUIRED','Descreva o motivo da simulação com 10 a 2.000 caracteres.');
  const filters=body.filters===undefined?{}:body.filters;
  if(!shape(filters,['q','sector','since','until']) || Object.values(filters).some(v=>typeof v!=='string'||v.length>120) || ['since','until'].some(k=>filters[k]&&!date(filters[k])) || (filters.since&&filters.until&&filters.since>filters.until))throw invalid();
  let config;
  try { config=validateMethod(body.config); } catch { throw invalid(); }
  if(!weightOK(config))throw invalid();
  const {baseline,rows,review}=await transaction(actor,async c=>{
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
    if (advanced && selected.length>500) throw new PortfolioImpactError(422,'IMPACT_LIMIT','Refine os filtros para simular até 500 empresas.');
    const review=evidenceReview(reference,config);
    const recalculate=advanced && !body.cutoffsOnly && review==='NO_CHANGE_DETECTED' && changesCalculation(reference,config);
    return {baseline:reference,review,rows:advanced ? await includeCriterionScores(c,selected,body.baseVersion,recalculate) : selected};
  });
  if(!weightOK(baseline))throw invalid();
  let result;
  try { result=await engine({baseVersion:body.baseVersion,baseline,config,rows,cutoffsOnly:body.cutoffsOnly??false,advanced,semanticChange:review!=='NO_CHANGE_DETECTED'}); }
  catch(error) {
    if(error?.message==='IMPACT_REQUIRES_CUTOFFS_ONLY')throw new PortfolioImpactError(422,'IMPACT_REQUIRES_CUTOFFS_ONLY','A proposta altera o cálculo dos pilares. Autorize comparar somente os cortes, sem recalcular as notas publicadas.');
    if(error?.message==='IMPACT_LIMIT')throw new PortfolioImpactError(422,'IMPACT_LIMIT','Refine os filtros para reduzir o volume da simulação.');
    if(error?.message==='IMPACT_BUSY')throw new PortfolioImpactError(429,'IMPACT_BUSY','Simulações em execução. Tente novamente.');
    throw new PortfolioImpactError(503,'IMPACT_EXECUTION_FAILED','Simulador Python indisponível. Nenhuma avaliação foi alterada.');
  }
  if (advanced) {
    await transaction(actor, async c => {
      for (const permission of ['methodology.simulate','methodology.read','reports.read'])
        await c.query('SELECT identity.require_permission($1,$2)',[permission,null]);
      const scope = await c.query(`
        SELECT EXISTS (
          SELECT 1 FROM unnest($1::uuid[]) AS chosen(id)
          WHERE NOT identity.can_startup('reports.read',chosen.id) OR EXISTS (
            SELECT 1 FROM adtis.startup s WHERE s.id=chosen.id AND s.archived_at IS NOT NULL)
          UNION ALL
          SELECT 1 FROM unnest($2::uuid[]) id WHERE NOT identity.can_startup('evaluation.read',id)
        ) changed
      `, [rows.map(r=>r.startupId), rows.filter(r=>r.vertical || r.criteria?.length).map(r=>r.startupId)]);
      if (scope.rows[0].changed) throw new PortfolioImpactError(403,'FORBIDDEN','O acesso à carteira mudou. Inicie nova simulação.');
      await audit(c, actor, 'DISEC_PORTFOLIO_SIMULATED', String(body.baseVersion), requestId, null, {
        reason:body.reason.trim(), comparable:result.avaliacoes_comparaveis, mode:result.modo,
        evaluated:result.registros_lidos, changedRoutes:result.avaliacoes_com_mudanca_de_trilha,
        proposalHash:createHash('sha256').update(JSON.stringify(config)).digest('hex'),
        cohortHash:createHash('sha256').update(JSON.stringify(rows.map(r=>[r.startupId,r.resultStatus==='PUBLISHED'?r.evaluationId:null]).sort())).digest('hex'),
        cutoffsOnly:body.cutoffsOnly===true,
      });
    });
    result=exportAdvancedReport(result,rows);
  }
  return {...result,source:'CURRENT_AUTHORIZED_PORTFOLIO',engine:'PYTHON',evidenceReview:review};
}
