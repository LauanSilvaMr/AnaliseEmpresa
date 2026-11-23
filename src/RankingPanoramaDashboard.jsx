import React,{useMemo,useState} from 'react';
import {Activity,ArrowRight,BarChart3,Building2,CheckCircle2,ClipboardList,Clock3,FileWarning,Layers3,RefreshCw} from 'lucide-react';
import {rankingPanorama} from '../shared/ranking-panorama.mjs';
const tones=['#14574b','#2f9b83','#89bda8','#c98a2b','#738fb2','#ad8668'];
const stamp=value=>{const d=new Date(value||'');return Number.isNaN(d.getTime())?'Não informado':d.toLocaleDateString('pt-BR');};
function Meter({label,count,total,index=0}) {
 return <div className="adtis-rp-meter"><span>{label}</span><div><i style={{width:total?(count/total*100)+'%':'0%',background:tones[index%tones.length]}}/></div><strong>{count}</strong></div>;
}
export default function RankingPanoramaDashboard({items=[],metrics={},onNavigate,onOpen}) {
 const r=useMemo(()=>rankingPanorama(items,metrics),[items,metrics]);
 const [details,setDetails]=useState(false);
 const max=Math.max(r.total,1);
 return <section className="adtis-rp" aria-label="Panorama do ecossistema">
   <div className="adtis-rp-heading"><div><span className="adtis-rp-kicker">INTELIGÊNCIA EMPRESARIAL</span><h2>Panorama do ecossistema</h2><p>Indicadores verificáveis das empresas e avaliações registradas, sem dados ilustrativos.</p></div>
     <button type="button" className="button secondary" aria-expanded={details} onClick={()=>setDetails(v=>!v)}><FileWarning size={16}/>{details?'Ocultar pendências':'O que falta?'}</button>
   </div>
   {details&&<div className="adtis-rp-attention"><div><strong>{r.unpublished}</strong><span>Sem referência DISEC publicada na carteira consultada</span></div><div><strong>{r.total-r.completeEssential}</strong><span>Sem preenchimento dos quatro campos básicos considerados</span></div><p>A classificação oficial depende das verificações DISEC no backend e não é calculada por esta página.</p></div>}
   <div className="adtis-rp-kpis">
     {[
       ['Empresas cadastradas',r.total,Building2],
       ['Com resultado publicado',r.published,CheckCircle2],
       ['Sem publicação DISEC',r.unpublished,ClipboardList],
       ['Quatro dados essenciais preenchidos',r.completeEssential,Layers3],
     ].map(([title,count,Icon],index)=><article key={title}><span><Icon size={17}/>{title}</span><strong>{count}</strong><small>{index===3?'Nome, setor, cidade e responsável':'Contagem dos dados disponíveis'}</small></article>)}
   </div>
   <div className="adtis-rp-subheading"><h3>Distribuição e evolução</h3><p>Comparações entre registros disponíveis, sem inferir índices ou tendências históricas ausentes.</p></div>
   <div className="adtis-rp-grid">
     <div className="adtis-rp-card"><header><h4>Distribuição por classificação DISEC</h4><p>Somente publicações com trilha oficial informada.</p></header>
       <div className="adtis-rp-meters">{r.routes.length?r.routes.map((x,i)=><Meter key={x.label} label={x.label} count={x.count} total={r.published} index={i}/>):<p className="adtis-rp-empty">Nenhuma classificação publicada disponível para esta seleção.</p>}</div>
     </div>
     <div className="adtis-rp-card"><header><h4>Situação das avaliações</h4><p>Estado operacional cadastrado para cada startup.</p></header>
       <div className="adtis-rp-meters">{r.status.map((x,i)=><Meter key={x.state} label={x.label} count={x.count} total={max} index={i}/>)}</div>
     </div>
     <div className="adtis-rp-card"><header><h4>Empresas por vertical ou setor informado</h4><p>Distribuição por setor cadastrado; não atribui vertical onde não houver.</p></header>
       <div className="adtis-rp-meters">{r.bySector.length?r.bySector.slice(0,8).map((x,i)=><Meter key={x.label} label={x.label} count={x.count} total={max} index={i}/>):<p className="adtis-rp-empty">Nenhum setor informado.</p>}</div>
     </div>
     <div className="adtis-rp-card"><header><h4>Movimentação recente</h4><p>Últimos cadastros ou alterações com data disponível.</p></header>
       <div className="adtis-rp-timeline">{r.recent.length?r.recent.map(x=><button key={x.id} type="button" onClick={()=>onOpen?.(x)}>
          <span className="adtis-rp-dot"><Activity size={14}/></span><span><strong>{x.name}</strong><small>{x.sector||'Setor não informado'} · {stamp(x.updated_at||x.date||x.created_at)}</small></span><ArrowRight size={15}/>
       </button>):<p className="adtis-rp-empty">Nenhum registro datado disponível.</p>}</div>
     </div>
     <div className="adtis-rp-card adtis-rp-wide"><header><h4>Completude cadastral essencial</h4><p>Proporção de empresas com quatro campos básicos (não equivale à completude do cadastro integral).</p></header>
       <div className="adtis-rp-progress"><div><i style={{width:r.total?r.completeEssential/r.total*100+'%':'0%'}}/></div><strong>{r.total?((r.completeEssential/r.total)*100).toFixed(1)+'%':'—'}</strong><span>{r.completeEssential} de {r.total} com os quatro campos.</span></div>
       <div className="adtis-rp-footer-actions"><span>Abra uma empresa para consultar todos os demais campos do cadastro empresarial.</span>{onNavigate&&<button type="button" className="button secondary" onClick={()=>onNavigate('acompanhamento')}>Acompanhamento 360° <ArrowRight size={15}/></button>}</div>
     </div>
   </div>
 </section>;
}
