import { accountURL } from "./api.js";
import React,{useEffect,useState} from 'react';
import {api} from './api.js';
export default function RankingPanel({report=false}) {
 const [data,setData]=useState({items:[],summary:[]}),[filters,setFilters]=useState({}),[error,setError]=useState('');
 const query=new URLSearchParams(Object.entries(filters).filter(([,v])=>v!=='')).toString();
 async function load(){setError('');try{setData(await api((report?'/v2/reports':'/v2/ranking')+(query?'?'+query:'')));}catch(e){setError(e.message);}}
 useEffect(()=>{load();},[query,report]);
 return <section className="card criterion-editor"><div className="card-heading"><div><h2>{report?'Relatório DISEC':'Ranking interno por versão DISEC'}</h2><p>Snapshots preservados; métodos distintos permanecem separados.</p></div>{report?<button className="button secondary" onClick={()=>window.print()}>Imprimir / PDF</button>:<a className="button secondary" href={accountURL('/api/v2/ranking/export'+(query?'?'+query:''))}>Exportar CSV</a>}</div>
  <div className="form-grid">{[['method','Versão'],['sector','Setor'],['city','Território'],['responsible','ID do responsável'],['since','Criada desde'],['until','Criada até']].map(([key,label])=><label key={key}>{label}<input type={['since','until'].includes(key)?'date':key==='method'?'number':'text'} min={key==='method'?1:undefined} value={filters[key]||''} onChange={e=>setFilters({...filters,[key]:e.target.value})}/></label>)}
   <label>Situação<select value={filters.status||''} onChange={e=>setFilters({...filters,status:e.target.value})}><option value="">Todas</option>{['NOT_EVALUATED','PRELIMINARY','INCOMPLETE','IN_REVIEW','PENDING','OFFICIAL','PUBLISHED'].map(s=><option key={s}>{s}</option>)}</select></label>
   <label>Trilha<select value={filters.route||''} onChange={e=>setFilters({...filters,route:e.target.value})}><option value="">Todas</option>{['Converter','Desenvolver','Conectar','Nutrir'].map(r=><option key={r}>{r}</option>)}</select></label></div>
  {error&&<p role="alert">{error}</p>}
  {data.summary.map(s=><p key={s.methodVersion}>{s.methodVersion ? "Método v"+s.methodVersion : "Sem avaliação"}: {s.total} empresas · {s.ranked} classificadas · média {s.average===null?'—':s.average.toFixed(2)}</p>)}
  <div className="table-scroll"><table><thead><tr>{['Posição','Startup','Método','Nota','Situação','Trilha','Referência oficial anterior'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{data.items.map(r=><tr key={r.evaluationId || r.startupId}><td>{r.position??'Não classificada'}</td><td>{r.name}<small>{r.sector} · {r.city}</small></td><td>{r.methodVersion ? "v"+r.methodVersion : "Sem avaliação"}</td><td>{r.score??'—'}</td><td>{r.resultStatus}{r.hasPending?' · Pendência':''}</td><td>{r.route||'—'}</td><td>{r.officialSuperseded?r.officialScore:'—'}</td></tr>)}</tbody></table></div>
  {!data.items.length&&<p>Nenhuma avaliação corresponde aos filtros autorizados.</p>}
 </section>;
}
