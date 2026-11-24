export function filterRanking(rows,filters={}) {
  const list=['NOT_EVALUATED','INCOMPLETE','IN_REVIEW','PUBLISHED','OFFICIAL','PENDING','PRELIMINARY'];
  if(filters.status&&!list.includes(filters.status))throw Error('INVALID_STATUS');
  if(filters.method&&(!/^\d+$/.test(String(filters.method))||Number(filters.method)<1))throw Error('INVALID_METHOD');
  for(const date of [filters.since,filters.until])if(date&&(!/^\d{4}-\d{2}-\d{2}$/.test(date)||new Date(date).toISOString().slice(0,10)!==date))throw Error('INVALID_DATE');
  if(filters.since&&filters.until&&filters.since>filters.until)throw Error('INVALID_DATE_RANGE');
  const norm=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR');
  if(filters.q&&String(filters.q).length>120)throw Error('INVALID_SEARCH');
  const terms=norm(filters.q).trim().split(/\s+/).filter(Boolean);
  const ids=filters.ids?String(filters.ids).split(','):[];
  if(ids.length>50||ids.some(id=>! /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id)))throw Error('INVALID_IDS');
  return rows.filter(r=>(!ids.length||ids.includes(r.startupId))&&terms.every(term=>norm([r.name,r.sector,r.city,r.responsible].join(' ')).includes(term))&&(!filters.method||r.methodVersion===Number(filters.method))&&(!filters.status||r.resultStatus===filters.status)&&(!filters.route||r.route===filters.route)&&(!filters.sector||r.sector===filters.sector)&&(!filters.city||norm(r.city).includes(norm(filters.city)))&&(!filters.responsible||r.responsible===filters.responsible)&&(!filters.since||new Date(r.createdAt)>=new Date(filters.since))&&(!filters.until||new Date(r.createdAt)<new Date(new Date(filters.until).getTime()+86400000)));
}
export function rankingSummary(rows) {
  const versions=new Map();
  for(const r of rows){
    let v=versions.get(r.methodVersion);if(!v){v={methodVersion:r.methodVersion,total:0,ranked:0,incomplete:0,sum:0};versions.set(r.methodVersion,v);}
    v.total++;if(Number.isFinite(r.score)){v.ranked++;v.sum+=r.score;}else v.incomplete++;
  }
  return [...versions.values()].map(({sum,...v})=>({...v,average:v.ranked?sum/v.ranked:null}));
}
