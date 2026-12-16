import {transaction} from './repository.mjs';
import {internalRanking,historicalEvaluations,publishedCompanyRanking,publishedPositionHistory} from '../shared/ranking.mjs';
import {filterRanking,rankingSummary} from '../shared/ranking-filters.mjs';
import {csvCell} from '../shared/csv-cell.mjs';
import {DomainError} from './domain.mjs';
import {workbook} from './xlsx-report.mjs';
export async function handleRanking({path,req,res,actor,reply}) {
 const positionHistory=path==='/api/v2/ranking/history';
 if(!actor.v2||req.method!=='GET'||!['/api/v2/ranking','/api/v2/ranking/export','/api/v2/reports','/api/v2/reports/export','/api/v2/reports/xlsx'].includes(path)&&!positionHistory)return false;
 const filters=Object.fromEntries(new URL(req.url,'http://localhost').searchParams);
 const historical=filters.mode==='history'&&path.startsWith('/api/v2/reports');
 if(filters.mode&&filters.mode!=='current'&&(!historical||filters.mode!=='history'))throw new DomainError(422,'INVALID_FILTER','Modo de relatório inválido.');
 let officialEvidence=new Map();
 const all=await transaction(actor,async c=>{
  const items=(await c.query('SELECT identity.ranking_source($1) items',[path.startsWith('/api/v2/reports')?'reports.read':'ranking.read'])).rows[0].items;
  // 2.5 · Evidências oficiais do radar (RLS de public_evidence) que podem sugerir reavaliação antes do prazo.
  if(path==='/api/v2/ranking'||path==='/api/v2/ranking/export'){
   try{
    await c.query('SAVEPOINT ranking_evidence');
    for(const r of (await c.query("SELECT startup_id,source,created_at FROM adtis.public_evidence WHERE state<>'DESCARTADA'")).rows){
     if(!officialEvidence.has(r.startup_id))officialEvidence.set(r.startup_id,[]);
     officialEvidence.get(r.startup_id).push({fonte:r.source,em:new Date(r.created_at).toISOString()});
    }
    await c.query('RELEASE SAVEPOINT ranking_evidence');
   }catch{await c.query('ROLLBACK TO SAVEPOINT ranking_evidence');officialEvidence=new Map();}
  }
  return items;
 });
 if(positionHistory){
  const startupId=filters.startupId?.toLowerCase();
  if(!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(startupId??''))throw new DomainError(422,'INVALID_FILTER','Informe o identificador da empresa.');
  if(!all.some(row=>row.startup_id===startupId))throw new DomainError(404,'NOT_FOUND','Empresa indisponível no ranking.');
  reply(res,200,{items:publishedPositionHistory(all,startupId),source:'CURRENT_AUTHORIZED_PORTFOLIO'});
  return true;
 }
 let items;try{items=filterRanking(historical?historicalEvaluations(all):path.startsWith('/api/v2/ranking')?publishedCompanyRanking(all,{officialEvidence}):internalRanking(all),filters);}catch(e){throw new DomainError(422,'INVALID_FILTER',e.message);}
 if(path.endsWith('/export')||path.endsWith('/xlsx')){
  const columns=['Posição','Startup','Setor','Cidade','Versão','Nota','Estado','Trilha','Avaliação','Criação','Aprovação','Publicação','Maturidade','Alinhamento','Prontidão'];
  const rows=[columns,...items.map(r=>[r.position,r.name,r.sector,r.city,r.methodVersion,r.score,r.resultStatus,r.route,r.evaluationId,r.createdAt,r.approvalAt,r.publicationAt,r.pillars?.maturity,r.pillars?.alignment,r.pillars?.readiness])];
  if(historical){columns.push('Nota publicada anterior (mesma versão)','Variação','Avaliação anterior');for(let i=1;i<rows.length;i++){const item=items[i-1];rows[i].push(item.previousPublishedScore,item.scoreDelta,item.previousPublishedId);}}
  if(items.length>20000)throw new DomainError(422,'EXPORT_LIMIT','Refine os filtros para exportar até 20 mil registros.');
  if(path.endsWith('/xlsx')){
   const file=workbook(rows);
   res.writeHead(200,{'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','Content-Disposition':'attachment; filename="relatorio-disec.xlsx"','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Length':file.length});res.end(file);return true;
  }
  const csv='\ufeff'+rows.map(row=>row.map(csvCell).join(';')).join('\r\n');
  res.writeHead(200,{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="'+(path.startsWith('/api/v2/reports')?'relatorio-disec.csv':'ranking-disec.csv')+'"','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(csv);
 } else reply(res,200,{items,summary:historical?[]:rankingSummary(items),mode:historical?'history':'current',filters,source:'DISEC_SNAPSHOTS',generatedAt:new Date().toISOString()});
 return true;
}
