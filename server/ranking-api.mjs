import {transaction} from './repository.mjs';
import {internalRanking} from '../shared/ranking.mjs';
import {filterRanking,rankingSummary} from '../shared/ranking-filters.mjs';
import {csvCell} from '../shared/csv-cell.mjs';
import {DomainError} from './domain.mjs';
export async function handleRanking({path,req,res,actor,reply}) {
 if(!actor.v2||req.method!=='GET'||!['/api/v2/ranking','/api/v2/ranking/export','/api/v2/reports'].includes(path))return false;
 const filters=Object.fromEntries(new URL(req.url,'http://localhost').searchParams);
 const all=await transaction(actor,async c=>(await c.query('SELECT identity.ranking_source($1) items',[path==='/api/v2/reports'?'reports.read':'ranking.read'])).rows[0].items);
 let items;try{items=filterRanking(internalRanking(all),filters);}catch(e){throw new DomainError(422,'INVALID_FILTER',e.message);}
 if(path.endsWith('/export')){
  const columns=['Posição','Startup','Setor','Cidade','Versão','Nota','Estado','Trilha','Avaliação','Criação','Aprovação','Publicação'];
  const csv='\ufeff'+[columns,...items.map(r=>[r.position,r.name,r.sector,r.city,r.methodVersion,r.score,r.resultStatus,r.route,r.evaluationId,r.createdAt,r.approvalAt,r.publicationAt])].map(row=>row.map(csvCell).join(';')).join('\r\n');
  res.writeHead(200,{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="ranking-disec.csv"','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(csv);
 } else reply(res,200,{items,summary:rankingSummary(items),filters,source:'DISEC_SNAPSHOTS',generatedAt:new Date().toISOString()});
 return true;
}
