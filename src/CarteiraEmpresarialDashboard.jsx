import React,{useMemo,useState} from 'react';
import {ArrowRight,BarChart3,Building2,CalendarClock,CheckCircle2,ChevronLeft,ChevronRight,ClipboardList,Download,FileText,Filter,Search,ShieldCheck,SlidersHorizontal,RefreshCw} from 'lucide-react';
import {downloadCsv} from './csv.js';

const names={EM_TRIAGEM:'Triagem',EM_AUDITORIA:'Auditoria',EM_REVISAO:'Revisão humana',CONCLUIDA:'Concluída',PUBLICADA:'Publicada',REPROVADA_TRIAGEM:'Reprovada em triagem'};
export default function CarteiraEmpresarialDashboard({portfolio,query,setQuery,loading,onOpen,onNavigate,onRefresh,refreshing=false,can=()=>false}){
 const [stage,setStage]=useState('');
 const [classification,setClassification]=useState('all');
 const [sort,setSort]=useState('name');
 const [page,setPage]=useState(1);
 const [extra,setExtra]=useState(false);
 const rows=useMemo(()=>{
  const needle=query.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR').trim();
  return portfolio.rows.filter(row=>{
    const matched=!needle||[row.name,row.sector,row.city,row.responsible].some(value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR').includes(needle));
    const stageMatch=!stage||row.state===stage;
    const classMatch=classification==='all'||(classification==='approved'?row.approvedReference:!row.approvedReference);
    return matched&&stageMatch&&classMatch;
  }).sort((a,b)=>sort==='score'?(b.score??-1)-(a.score??-1)||a.name.localeCompare(b.name,'pt-BR'):a.name.localeCompare(b.name,'pt-BR'));
 },[portfolio.rows,query,stage,classification,sort]);
 const total=portfolio.rows.length;
 const pub=portfolio.rows.filter(x=>x.approvedReference).length;
 const unassigned=portfolio.rows.filter(x=>!x.responsible).length;
 const sectors=[...new Map(portfolio.rows.map(x=>x.sector).filter(x=>x&&x!=='Setor não informado').map(x=>[x,portfolio.rows.filter(y=>y.sector===x).length])).entries()].sort((a,b)=>b[1]-a[1]).slice(0,6);
 const pages=Math.max(1,Math.ceil(rows.length/10));
 const shown=rows.slice((Math.min(page,pages)-1)*10,Math.min(page,pages)*10);
 const stageList=[...new Set(portfolio.rows.map(x=>x.state).filter(Boolean))];
 function clear(){setQuery('');setStage('');setClassification('all');setSort('name');setPage(1);}
 function chooseClassification(value){setClassification(value);setPage(1);}
 function csv(){downloadCsv('adtis-carteira-empresarial.csv',['Empresa','Setor','Cidade','Responsável','Etapa','Referência DISEC','Nota aprovada','Trilha aprovada'],rows.map(x=>[x.name,x.sector,x.city||'',x.responsible||'',names[x.state]||x.state||'',x.approvedReference?'Sim':'Não',x.score??'',x.route||'']));}
 return <div className="adtis-carteira">
   <section className="adtis-carteira-hero"><div><span>PLATAFORMA ADTIS 2.0 · GOVERNANÇA EMPRESARIAL</span><h2>Acompanhamento de ponta a ponta</h2><p>Acesse a carteira, acompanhe o progresso de cada empresa e conduza ações operacionais com rastreabilidade.</p></div><div><span>CARTEIRA AUTORIZADA</span><strong>{total}</strong><small>empresas</small></div></section>
   <nav className="adtis-carteira-shortcuts" aria-label="Navegação do acompanhamento">
     <a href="#adtis-companies">Carteira de empresas</a><a href="#adtis-intelligence">Inteligência da carteira</a><a href="#adtis-operations">Ações e gestão</a><a href="#adtis-portfolio-stages">Indicadores complementares</a>
   </nav>
   <section className="adtis-carteira-executive" aria-label="Indicadores empresariais">
     <article><span><Building2 size={18}/>Empresas acompanhadas</span><strong>{total}</strong><small>Com cadastro na carteira</small></article>
     <article><span><CheckCircle2 size={18}/>DISEC aprovado</span><strong>{pub}</strong><small>Referência aprovada, não significa publicação</small></article>
     <article><span><ClipboardList size={18}/>Sem aprovação DISEC</span><strong>{total-pub}</strong><small>Resultado oficial ainda não aprovado</small></article>
     <article><span><ShieldCheck size={18}/>Sem responsável informado</span><strong>{unassigned}</strong><small>Verificar atribuição da carteira</small></article>
   </section>
   <section className="adtis-carteira-section" id="adtis-companies">
     <div className="adtis-carteira-heading"><div><span>VISÃO COMPLETA</span><h3>Carteira de empresas</h3><p>Encontre, filtre e abra o diagnóstico individual de qualquer empresa autorizada.</p></div><div className="adtis-carteira-header-actions">{onRefresh&&<button type="button" className="button secondary" onClick={onRefresh} disabled={refreshing}><RefreshCw size={16}/> Atualizar carteira</button>}<button type="button" className="button secondary" onClick={csv} disabled={!rows.length}><Download size={16}/> Exportar seleção CSV</button></div></div>
     <div className="adtis-carteira-filters">
       <label><Search size={18}/><input value={query} onChange={e=>{setQuery(e.target.value);setPage(1);}} aria-label="Pesquisar empresas" placeholder="Buscar empresa, setor ou responsável..."/></label>
       <label><Filter size={17}/><select value={stage} onChange={e=>{setStage(e.target.value);setPage(1);}} aria-label="Filtrar etapa"><option value="">Todas as etapas</option>{stageList.map(st=><option key={st} value={st}>{names[st]||st}</option>)}</select></label>
       <button type="button" className="button secondary" aria-expanded={extra} onClick={()=>setExtra(v=>!v)}><SlidersHorizontal size={16}/> {extra?'Menos filtros':'Mais filtros'}</button>
     </div>
     {extra&&<div className="adtis-carteira-extra"><label>Classificação<select value={classification} onChange={e=>chooseClassification(e.target.value)}><option value="all">Todas</option><option value="approved">DISEC aprovado</option><option value="pending">Aguardando aprovação</option></select></label><label>Ordenação<select value={sort} onChange={e=>setSort(e.target.value)}><option value="name">Nome A–Z</option><option value="score">Nota aprovada (maior primeiro)</option></select></label><button type="button" onClick={clear}>Limpar filtros</button></div>}
     <div className="adtis-carteira-table-scroll"><table><thead><tr><th>Empresa</th><th>Setor / território</th><th>Etapa</th><th>Responsável</th><th>Resultado DISEC</th><th>Detalhes</th></tr></thead><tbody>
      {shown.map(x=><tr key={x.id}><td><strong>{x.name}</strong><small>{x.id}</small></td><td>{x.sector}<small>{x.city||'Território não informado'}</small></td><td><span className="adtis-carteira-pill">{names[x.state]||x.state||'Não informada'}</span></td><td>{x.responsible||'Não atribuído'}</td><td>{x.approvedReference?<><strong>{x.score!==null?x.score.toFixed(2)+' pts':'Aprovado'}</strong><small>{x.route||'Trilha não informada'}</small></>:<span className="adtis-carteira-missing">DISEC pendente</span>}</td><td><button className="adtis-carteira-open" type="button" onClick={()=>onOpen(x.id)}>Abrir perfil 360° <ArrowRight size={16}/></button></td></tr>)}
     </tbody></table></div>
     {!shown.length&&<p role="status" className="adtis-carteira-empty">{loading?'Consultando carteira autorizada...':rows.length?'Nenhuma empresa nesta página.':'Nenhuma empresa corresponde à seleção.'}</p>}
     <div className="adtis-carteira-pagination"><span>{rows.length} empresas na seleção</span><div><button disabled={page<=1} onClick={()=>setPage(p=>Math.max(1,p-1))}><ChevronLeft size={16}/>Anterior</button><span>{Math.min(page,pages)} / {pages}</span><button disabled={page>=pages} onClick={()=>setPage(p=>Math.min(pages,p+1))}>Próxima<ChevronRight size={16}/></button></div></div>
   </section>
   <section className="adtis-carteira-section" id="adtis-intelligence">
     <div className="adtis-carteira-heading"><div><span>ANÁLISE DA CARTEIRA</span><h3>Inteligência da carteira</h3><p>Distribuição por setor informado, calculada somente com os cadastros disponíveis.</p></div><BarChart3 size={21}/></div>
     {sectors.length?<div className="adtis-carteira-bars">{sectors.map(([sector,count])=><div key={sector}><span>{sector}</span><div><i style={{width:total?(count/total*100)+'%':'0%'}}/></div><strong>{count}</strong></div>)}</div>:<p className="adtis-carteira-empty">Nenhum setor informado para produzir a distribuição.</p>}
   </section>
   <section className="adtis-carteira-section" id="adtis-operations">
     <div className="adtis-carteira-heading"><div><span>OPERAÇÃO</span><h3>Ações e gestão</h3><p>Atalhos para os fluxos existentes de análise, documentos, planos e revisões.</p></div></div>
     <div className="adtis-carteira-action-grid">{[
       ['Central de Análises','Revisar a maturidade e aprovar etapas','analyses',ShieldCheck],
       ['Planos e acompanhamento','Acompanhar responsabilidades e tarefas','supervision',ClipboardList],
       ['Documentos e evidências','Consultar documentos solicitados','documents',FileText],
       ['Relatórios DISEC','Consultar resultados e exportações','reports',BarChart3],
     ].filter(([, ,page])=>can(page)).map(([label,desc,page,Icon])=><button type="button" key={page} onClick={()=>onNavigate?.(page)}><Icon size={22}/><span><strong>{label}</strong><small>{desc}</small></span><ArrowRight size={17}/></button>)}</div>
   </section>
   <section className="adtis-carteira-section" id="adtis-portfolio-stages"><div className="adtis-carteira-heading"><div><span>INDICADORES COMPLEMENTARES</span><h3>Etapas das empresas</h3><p>Situação atual de cada cadastro; não representa uma série histórica.</p></div></div>
     <div className="adtis-carteira-stage-grid">{stageList.map(st=><div key={st}><span>{names[st]||st}</span><strong>{portfolio.rows.filter(x=>x.state===st).length}</strong></div>)}</div>
   </section>
 </div>;
}
