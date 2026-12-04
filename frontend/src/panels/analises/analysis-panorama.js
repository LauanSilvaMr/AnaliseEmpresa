// Connected Central: read-only projections of authorized PostgreSQL records.
const stages=[['EM_TRIAGEM','Triagem'],['EM_AUDITORIA','Auditoria e avaliação'],['EM_REVISAO','Revisão independente'],['CONCLUIDA','Aprovada, aguardando publicação'],['PUBLICADA','Publicada'],['REPROVADA_TRIAGEM','Devolvida ou reprovada'],['OTHER','Sem análise atual']];
const civil=value=>{const d=new Date(value);return Number.isFinite(d.getTime())?new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Fortaleza',year:'numeric',month:'2-digit',day:'2-digit'}).format(d):null;};
const day=s=>new Date(s+'T00:00:00Z').getTime();
const iso=n=>new Date(n).toISOString().slice(0,10);
export function deriveAnalysisPanorama(records=[],{now=new Date()}={}){
 const rows=Array.isArray(records)?records.filter(r=>r&&typeof r.id==='string'):[];
 const publications=rows.flatMap(r=>{const p=r.disecPublished;return p?.publishedAt&&typeof p.result?.final==='number'&&Number.isFinite(p.result.final)?[{company:r,...p}]:[];});
 const sectors=new Map();for(const r of rows){const name=r.sector||'Setor não informado';sectors.set(name,(sectors.get(name)||0)+1);}
 const today=day(civil(now)),weekday=new Date(today).getUTCDay(),monday=today-((weekday+6)%7)*86400000;
 const weeks=Array.from({length:12},(_,i)=>({start:iso(monday-(11-i)*7*86400000),entries:0,publications:0}));
 for(const w of weeks){const start=day(w.start),end=start+7*86400000;w.entries=rows.filter(r=>{const d=civil(r.createdAt||r.created_at);return d&&day(d)>=start&&day(d)<end;}).length;w.publications=publications.filter(p=>{const d=civil(p.publishedAt);return d&&day(d)>=start&&day(d)<end;}).length;}
 return {total:rows.length,published:publications.length,publicationRate:rows.length?publications.length/rows.length*100:null,average:publications.length?publications.reduce((sum,p)=>sum+p.result.final,0)/publications.length:null,weeks,
  sectors:[...sectors].sort(([a],[b])=>a.localeCompare(b,'pt-BR')).map(([name,count])=>({name,count,percent:count/rows.length*100})),
  stages:stages.map(([state,label])=>({state,label,count:rows.filter(r=>{const s=r.currentAnalysisState||r.state;return state==='OTHER'?!stages.some(([k])=>k===s):s===state;}).length}))};
}
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=v=>v==null?'Sem dados':v.toLocaleString('pt-BR',{maximumFractionDigits:2});
export function renderAnalysisPanorama(root,model){
 const card=(title,key,value,detail)=>'<article class="analysis-stat"><h3>'+title+'</h3><strong data-testid="'+key+'">'+value+'</strong><p>'+detail+'</p></article>';
 const max=Math.max(1,...model.weeks.flatMap(w=>[w.entries,w.publications]));
 root.hidden=false;
 root.innerHTML='<header><h2>Panorama da fila autorizada</h2><p>Base atual: todas as empresas autorizadas, sem os filtros locais da fila. Etapas operacionais e resultados oficiais são mostrados separadamente.</p></header><div class="analysis-stats">'+
 card('Empresas','analysis-total',fmt(model.total),'Registros retornados pelo PostgreSQL para esta sessão.')+
 card('Com publicação válida','analysis-published',fmt(model.published),'Última publicação válida por empresa, inclusive durante reavaliação.')+
 card('Taxa de publicação','analysis-rate',fmt(model.publicationRate)+(model.publicationRate==null?'':'%'),'Empresas com publicação válida ÷ empresas autorizadas na base atual.')+
 card('Nota DISEC consolidada média','analysis-average',fmt(model.average),'Média das últimas notas publicadas. Rascunhos e aprovações sem publicação ficam fora.')+'</div>'+
 '<div class="analysis-chart-grid"><article class="analysis-stat"><h3>Entradas e publicações por semana</h3><p>12 semanas, de segunda a domingo, America/Fortaleza. Entradas por criação; publicações pela data da última publicação válida de cada empresa na base atual. Não representa todas as republicações históricas.</p><div data-testid="analysis-weekly" class="analysis-weekly"><table><caption>Contagens semanais da base atual</caption><thead><tr><th>Semana de</th><th>Entradas</th><th>Publicações</th></tr></thead><tbody>'+model.weeks.map(w=>'<tr><th>'+w.start.split('-').reverse().join('/')+'</th><td><span class="analysis-bar" style="--size:'+w.entries/max*100+'%">'+w.entries+'</span></td><td><span class="analysis-bar publication" style="--size:'+w.publications/max*100+'%">'+w.publications+'</span></td></tr>').join('')+'</tbody></table></div></article>'+
 '<article class="analysis-stat"><h3>Distribuição por setor</h3><p>Participação entre todas as empresas autorizadas.</p><ul data-testid="analysis-sectors">'+(model.sectors.map(s=>'<li><span>'+escape(s.name)+'</span><b>'+s.count+' · '+fmt(s.percent)+'%</b></li>').join('')||'<li>Sem dados</li>')+'</ul></article>'+
 '<article class="analysis-stat"><h3>Etapa operacional atual</h3><p>Uma etapa por empresa; a publicação anterior continua oficial durante nova avaliação.</p><ul data-testid="analysis-stages">'+model.stages.map(s=>'<li><span>'+escape(s.label)+'</span><b>'+s.count+'</b></li>').join('')+'</ul></article></div>';
}
