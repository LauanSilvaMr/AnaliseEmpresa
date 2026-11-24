export function filterRanking(rows,filters={}) {
  const list=['NOT_EVALUATED','INCOMPLETE','IN_REVIEW','PUBLISHED','OFFICIAL','PENDING','PRELIMINARY'];
  if(filters.status&&!list.includes(filters.status))throw Error('INVALID_STATUS');
  if(filters.method&&(!/^\d+$/.test(String(filters.method))||Number(filters.method)<1))throw Error('INVALID_METHOD');
  for(const date of [filters.since,filters.until])if(date&&(!/^\d{4}-\d{2}-\d{2}$/.test(date)||new Date(date).toISOString().slice(0,10)!==date))throw Error('INVALID_DATE');
  const norm=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR');
  if(filters.q&&String(filters.q).length>120)throw Error('INVALID_SEARCH');
  const terms=norm(filters.q).trim().split(/\s+/).filter(Boolean);
  const ids=filters.ids?String(filters.ids).split(','):[];
  if(ids.length>50||ids.some(id=>! /^[a-f0-9-]{36}$/i.test(id)))throw Error('INVALID_IDS');
  return rows.filter(r=>(!ids.length||ids.includes(r.startupId))&&terms.every(term=>norm([r.name,r.sector,r.city,r.responsible].join(' ')).includes(term))&&(!filters.method||r.methodVersion===Number(filters.method))&&(!filters.status||r.resultStatus===filters.status)&&(!filters.route||r.route===filters.route)&&(!filters.sector||r.sector===filters.sector)&&(!filters.city||norm(r.city).includes(norm(filters.city)))&&(!filters.responsible||r.responsible===filters.responsible)&&(!filters.since||new Date(r.createdAt)>=new Date(filters.since))&&(!filters.until||new Date(r.createdAt)<new Date(new Date(filters.until).getTime()+86400000)));
}
export function rankingSummary(rows) {
  return [...new Set(rows.map(r=>r.methodVersion))].map(version=>{
    const values=rows.filter(r=>r.methodVersion===version),valid=values.filter(r=>r.score!==null);
    return {methodVersion:version,total:values.length,ranked:valid.length,incomplete:values.length-valid.length,average:valid.length?valid.reduce((sum,r)=>sum+r.score,0)/valid.length:null};
  });
}
