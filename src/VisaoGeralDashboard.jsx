import React,{useMemo,useState} from 'react';
import {Activity,ArrowRight,BarChart3,Building2,CheckCircle2,ClipboardCheck,Clock3,Filter,ShieldCheck,TrendingUp,AlertCircle,Layers3,RefreshCw} from 'lucide-react';
import {deriveOverview} from '../shared/overview-projection.mjs';

const humanDate=value=>{const d=new Date(value||"");return Number.isNaN(d.getTime())?"Sem data":d.toLocaleDateString('pt-BR');};
const stageColors=['#2f9b83','#8abbac','#e0a63f','#7fd4bd','#14574b'];
export default function VisaoGeralDashboard({items=[],metrics={},onNavigate,onNew,charts,dimensions,ranking,canNavigate=()=>true}) {
 const summary=useMemo(()=>deriveOverview(items,metrics),[items,metrics]);
 const [dimension,setDimension]=useState('all');
 const allPriorities=summary.priorities.filter(p=>canNavigate(p.page));
 const maximum=Math.max(...summary.byStage.map(item=>item.count),1);
 return <div className="adtis-vg">
   <div className="adtis-vg-top">
     <div><span className="adtis-vg-eyebrow">GESTÃO ESTRATÉGICA DO ECOSSISTEMA</span>
       <h2>Panorama da inovação em saúde</h2><p>Informações reais para orientar análises, priorizar decisões e acompanhar a evolução empresarial.</p></div>
     {onNew&&<button className="button primary" type="button" onClick={onNew}><Building2 size={17}/> Nova startup</button>}
   </div>
   {summary.inReview>0&&canNavigate('analyses')&&
     <section className="adtis-vg-action" aria-label="Próxima ação">
       <div className="adtis-vg-action-icon"><AlertCircle size={22}/></div>
       <div><small>PRÓXIMA AÇÃO</small><h3>{summary.inReview} {summary.inReview===1?'análise aguarda':'análises aguardam'} revisão</h3><p>Confirme as evidências e avance a revisão humana antes de qualquer publicação DISEC.</p></div>
       <button type="button" onClick={()=>onNavigate?.('analyses')} className="button secondary">Revisar agora <ArrowRight size={16}/></button>
     </section>}
   <div className="adtis-vg-kpis">
     {[
       {label:"Startups no ecossistema",value:summary.total,icon:Building2,detail:"Empresas cadastradas",tone:'green'},
       {label:"Análises em andamento",value:summary.inProgress,icon:ClipboardCheck,detail:"Triagem, auditoria ou revisão",tone:'mint'},
       {label:"Maturidade DISEC média",value:summary.average===null?'—':summary.average.toFixed(1),icon:TrendingUp,detail:"Somente médias oficialmente disponíveis",tone:'amber'},
       {label:"Resultados publicados",value:summary.published,icon:CheckCircle2,detail:summary.approved+" referências aprovadas",tone:'deep'},
     ].map(card=>{const Icon=card.icon;return <article key={card.label} className={'adtis-vg-kpi '+card.tone}>
       <span><Icon size={20}/>{card.label}</span><strong>{card.value}{card.label==="Maturidade DISEC média"&&summary.average!==null&&<small> / 100</small>}</strong><p>{card.detail}</p>
     </article>})}
   </div>
   <section className="adtis-vg-priorities">
     <div className="adtis-vg-section-head">
       <div><span className="adtis-vg-eyebrow">ACOMPANHAMENTO DE PRIORIDADES</span><h3>Onde agir primeiro</h3><p>Alertas gerados a partir de pendências, revisões e carteiras reais.</p></div>
       {canNavigate('pending')&&<button type="button" className="adtis-vg-link" onClick={()=>onNavigate?.('pending')}>Todas as pendências <ArrowRight size={16}/></button>}
     </div>
     {allPriorities.length? <div className="adtis-vg-priority-grid">{allPriorities.map((p,i)=><article key={p.kind}>
       <span className={'adtis-vg-count p'+i}>{p.count}</span><div><strong>{p.title}</strong><p>{p.detail}</p></div>
       <button type="button" onClick={()=>onNavigate?.(p.page)} aria-label={"Consultar "+p.title}><ArrowRight size={18}/></button>
     </article>)}</div> : <div className="adtis-vg-none"><CheckCircle2 size={19}/>Nenhum dos alertas calculados exige ação imediata neste momento.</div>}
   </section>
   <section className="adtis-vg-ecosystem">
     <div className="adtis-vg-section-head"><div><span className="adtis-vg-eyebrow">VISÃO ANALÍTICA</span><h3>Análise do ecossistema</h3><p>Resultados de maturidade, distribuição e estágio empresarial.</p></div></div>
     <div className="adtis-vg-analytics">
       <div className="adtis-vg-graph"><h4>Evolução do índice de maturidade</h4><p>Gráficos oficiais de avaliações, sem histórico simulado.</p><div className="adtis-vg-graph-inner">{charts||<p>Não há gráficos disponíveis neste contexto.</p>}</div></div>
       <div className="adtis-vg-graph">
         <h4>Startups avaliadas por trilha</h4><p>Trilhas explícitas nas avaliações DISEC registradas.</p>
         <div className="adtis-vg-route-list">{summary.routes.length ? summary.routes.map((r,i)=><div key={r.route}><span>{r.route}</span><div><i style={{width:summary.approved?(r.count/summary.approved*100)+'%':'0%',background:stageColors[i]}}/></div><strong>{r.count}</strong></div>):<div className="adtis-vg-no-data">Trilhas oficiais ainda não disponíveis na coleção consultada.</div>}</div>
         <div className="adtis-vg-mini-summary"><Layers3 size={17}/> Publicações e avaliações são informações distintas.</div>
       </div>
     </div>
   </section>
   <section className="adtis-vg-pane adtis-vg-dimensions">
     <div className="adtis-vg-section-head"><div><span className="adtis-vg-eyebrow">AVALIAÇÃO DISEC</span><h3>Maturidade por dimensão</h3><p>Distribuição somente das dimensões calculadas e registradas. Dados pendentes não recebem nota zero.</p></div></div>
     {dimensions||<p className="adtis-vg-no-data">Nenhuma dimensão calculada disponível para este perfil.</p>}
   </section>
   <div className="adtis-vg-bottom-grid">
     <section className="adtis-vg-pane">
       <div className="adtis-vg-section-head"><div><h3>Destaques do ranking</h3><p>As empresas com resultados classificáveis.</p></div>{canNavigate('ranking')&&<button className="adtis-vg-link" onClick={()=>onNavigate?.('ranking')}>Ranking completo <ArrowRight size={16}/></button>}</div>
       {ranking||<p>Nenhuma classificação disponível.</p>}
     </section>
     <section className="adtis-vg-pane">
       <div className="adtis-vg-section-head"><div><h3>Conversão e tempo por etapa</h3><p>Distribuição atual da jornada; tempos requerem eventos registrados.</p></div></div>
       <div className="adtis-vg-stage-bars">{summary.byStage.map((row,i)=><div key={row.state}><span>{row.label}</span><div><i style={{width:(row.count/maximum*100)+'%',background:stageColors[i]}}/></div><strong>{row.count}</strong></div>)}</div>
       <p className="adtis-vg-footnote">Tempo médio não calculado sem eventos temporais suficientes.</p>
     </section>
   </div>
   <div className="adtis-vg-bottom-grid">
     <section className="adtis-vg-pane">
       <div className="adtis-vg-section-head"><div><h3>Trilha por faixa de índice</h3><p>Apenas faixas derivadas das notas DISEC aprovadas.</p></div></div>
       <div className="adtis-vg-segments">{[
         {label:"Até 39",min:0,max:40},
         {label:"40–59",min:40,max:60},
         {label:"60–79",min:60,max:80},
         {label:"80–100",min:80,max:101},
       ].map(b=>{
         const n=items.filter(x=>{const score=x.disecApproved?.result?.final;return Number.isFinite(Number(score))&&score!==null&&score!==undefined&&Number(score)>=b.min&&Number(score)<b.max}).length;
         return <div key={b.label}><span>{b.label}</span><strong>{n}</strong><small>empresas aprovadas</small></div>;
       })}</div>
     </section>
     <section className="adtis-vg-pane">
       <div className="adtis-vg-section-head"><div><h3>Atividade recente</h3><p>Últimos cadastros ou atualizações com data disponível.</p></div><Clock3 size={18}/></div>
       <div className="adtis-vg-recent">{summary.recent.length ? summary.recent.map(row=><button key={row.id} type="button" onClick={()=>onNavigate?.('startups')} title={'Ver empresas: '+row.name}>
         <span className="adtis-vg-recent-mark"><Activity size={15}/></span><span><strong>{row.name}</strong><small>{row.sector||"Setor não informado"} · {humanDate(row.updated_at||row.date||row.created_at)}</small></span><ArrowRight size={15}/></button>) : <div className="adtis-vg-no-data">Sem movimentações datadas no período consultado.</div>}</div>
     </section>
   </div>
 </div>;
}
