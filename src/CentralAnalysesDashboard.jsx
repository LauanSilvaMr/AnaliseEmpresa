import React,{useMemo,useState,useEffect} from "react";
import {ArrowRight,CheckCircle2,Clock3,ClipboardCheck,FileCheck2,Filter,Search,ShieldCheck,UserRound,Layers3,X,ChevronLeft,ChevronRight,BarChart3} from "lucide-react";
import {prepareAnalysisQueue} from "../shared/analysis-queue.mjs";

const stageNames={
  EM_TRIAGEM:"Triagem",EM_AUDITORIA:"Auditoria",EM_REVISAO:"Revisão humana",
  CONCLUIDA:"Concluída",PUBLICADA:"Publicada",REPROVADA_TRIAGEM:"Triagem reprovada"
};
const stageTone=code=>code==="PUBLICADA"?"ok":code==="EM_REVISAO"?"warn":code==="REPROVADA_TRIAGEM"?"danger":"neutral";
const stamp=value=>{
  const dt=new Date(value||"");
  return Number.isNaN(dt.getTime())?"Sem data":dt.toLocaleDateString("pt-BR");
};

export default function CentralAnalysesDashboard({
  items=[],metrics={},onOpen,onPending,onSupervision,canSupervise=false
}) {
  const [query,setQuery]=useState("");
  const [stage,setStage]=useState("");
  const [onlyUnassigned,setOnlyUnassigned]=useState(false);
  const [attention,setAttention]=useState("");
  const [selected,setSelected]=useState(null);
  const [page,setPage]=useState(1);
  const data=useMemo(()=>prepareAnalysisQueue(items,{query,state:stage,onlyUnassigned}),[items,query,stage,onlyUnassigned]);
  const filtered=useMemo(()=>{
    if(attention==="review")return data.items.filter(row=>row.state==="EM_REVISAO");
    if(attention==="approval")return data.items.filter(row=>row.state==="CONCLUIDA"&&!row.disecApproved);
    return data.items;
  },[attention,data.items]);
  const perPage=10,totalPages=Math.max(1,Math.ceil(filtered.length/perPage));
  useEffect(()=>setPage(1),[query,stage,onlyUnassigned,attention]);
  const rows=filtered.slice((Math.min(page,totalPages)-1)*perPage,Math.min(page,totalPages)*perPage);
  const chosen=items.find(row=>row.id===selected)||null;
  const summary=data.summary;
  function setAttentionMode(mode){
    setStage("");setOnlyUnassigned(mode==="unassigned");
    setAttention(current=>current===mode?"":mode);
  }
  function reset(){setQuery("");setStage("");setOnlyUnassigned(false);setAttention("");setPage(1);}

  return <div className="adtis-ca">
    <section className="adtis-ca-header">
      <div><span className="adtis-ca-kicker">CENTRAL OPERACIONAL · DISEC</span><h2>Fila de análises</h2>
        <p>Triagem, auditoria e revisão em um único fluxo. Somente registros autorizados e persistidos.</p></div>
      <div className="adtis-ca-header-actions">
        {onPending && <button className="button secondary" type="button" onClick={onPending}><Clock3 size={16}/> Ver pendências</button>}
        {canSupervise && onSupervision && <button className="button primary" type="button" onClick={onSupervision}><ShieldCheck size={16}/> Gerenciar avaliações</button>}
      </div>
    </section>
    <section className="adtis-ca-stats" aria-label="Indicadores da fila">
      <div><span className="adtis-ca-icon"><Layers3 size={20}/></span><span>Empresas na fila</span><strong>{data.total}</strong><small>Carteira autorizada</small></div>
      <div><span className="adtis-ca-icon"><ClipboardCheck size={20}/></span><span>Em triagem</span><strong>{summary.inTriage}</strong><small>Primeira etapa</small></div>
      <div><span className="adtis-ca-icon"><FileCheck2 size={20}/></span><span>Em auditoria</span><strong>{summary.inAudit}</strong><small>Conferência de evidências</small></div>
      <div><span className="adtis-ca-icon"><UserRound size={20}/></span><span>Em revisão</span><strong>{summary.inReview}</strong><small>Validação humana</small></div>
    </section>
    <section className="adtis-ca-main" aria-label="Fila operacional de análises">
      <div className="adtis-ca-section-head">
        <div><h3>Análises e encaminhamentos</h3><p>Consulte os dados completos, localize gargalos e abra os casos existentes.</p></div>
        <span className="adtis-ca-count">{filtered.length} registros</span>
      </div>
      <div className="adtis-ca-attention" aria-label="Filtros de atenção">
        <button type="button" className={attention==="review"?"is-on":""} onClick={()=>setAttentionMode("review")}><span/>Precisam de revisão <b>{summary.inReview}</b></button>
        <button type="button" className={attention==="approval"?"is-on":""} onClick={()=>setAttentionMode("approval")}><span/>Aprovação pendente <b>{metrics.pendingApprovals??0}</b></button>
        <button type="button" className={onlyUnassigned?"is-on":""} onClick={()=>setAttentionMode("unassigned")}><span/>Sem analista <b>{summary.unassigned}</b></button>
        <button type="button" className="adtis-ca-reset" onClick={reset}>Limpar filtros</button>
      </div>
      <div className="adtis-ca-toolbar">
        <label><Search size={17}/><span className="sr-only">Buscar empresa ou responsável</span><input aria-label="Buscar empresa ou responsável" placeholder="Buscar empresa, vertical ou responsável..." value={query} onChange={e=>setQuery(e.target.value)} /></label>
        <label className="adtis-ca-stage"><Filter size={17}/><select aria-label="Filtrar por etapa" value={stage} onChange={e=>{setStage(e.target.value);setAttention("");setOnlyUnassigned(false);}}><option value="">Todas as etapas</option>{Object.entries(stageNames).map(([key,value])=><option key={key} value={key}>{value}</option>)}</select></label>
      </div>
      <div className="adtis-ca-table-scroll">
        <table><thead><tr><th>Empresa</th><th>Etapa atual</th><th>Responsável</th><th>Referência DISEC</th><th>Último registro</th><th><span className="sr-only">Ações</span></th></tr></thead>
          <tbody>{rows.map(row=><tr key={row.id}>
            <td><strong>{row.name}</strong><small>{row.sector}</small></td>
            <td><span className={"adtis-ca-pill "+stageTone(row.state)}>{stageNames[row.state]||row.state||"Não informada"}</span></td>
            <td>{row.responsible||<span className="adtis-ca-alert">Não atribuído</span>}</td>
            <td>{row.disecApproved?<span className="adtis-ca-approved"><CheckCircle2 size={15}/> {row.score===null?"Aprovada":"Nota "+row.score.toFixed(2)} {row.methodVersion?" · v"+row.methodVersion:""}</span>:<span className="adtis-ca-muted">Sem aprovação</span>}</td>
            <td>{stamp(row.date||row.updated_at)}</td>
            <td><button type="button" aria-label={"Consultar "+row.name} className="adtis-ca-open" onClick={()=>setSelected(row.id)}><ArrowRight size={17}/></button></td>
          </tr>)}</tbody>
        </table>
      </div>
      {!rows.length&&<div className="adtis-ca-empty"><Search size={23}/><strong>Nenhuma análise na seleção</strong><p>Experimente remover os filtros para consultar todas as empresas.</p></div>}
      <div className="adtis-ca-footer"><span>{filtered.length?"Exibindo "+((Math.min(page,totalPages)-1)*perPage+1)+"–"+Math.min(Math.min(page,totalPages)*perPage,filtered.length)+" de "+filtered.length:"Nenhum registro"}</span><div><button type="button" disabled={page===1} onClick={()=>setPage(v=>Math.max(1,v-1))}><ChevronLeft size={17}/> Anterior</button><span>Página {Math.min(page,totalPages)} de {totalPages}</span><button type="button" disabled={page>=totalPages} onClick={()=>setPage(v=>Math.min(totalPages,v+1))}>Próxima <ChevronRight size={17}/></button></div></div>
    </section>
    <section className="adtis-ca-analytics" aria-label="Panorama analítico da fila">
      <div className="adtis-ca-section-head"><div><span className="adtis-ca-kicker">LEITURA DO PROCESSO</span><h3>Panorama analítico</h3><p>Distribuição efetiva das etapas; nenhuma série histórica ilustrativa foi gerada.</p></div><BarChart3 size={22}/></div>
      <div className="adtis-ca-stage-chart">{Object.entries(stageNames).map(([key,label])=>{
        const count=items.filter(row=>row.state===key).length;
        return <div key={key}><span>{label}</span><div className="adtis-ca-bar"><i style={{width:data.total?(count/data.total*100)+"%":"0%"}}/></div><strong>{count}</strong></div>;
      })}</div>
    </section>
    {chosen&&<div className="adtis-ca-drawer-mask" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)setSelected(null);}}>
      <aside className="adtis-ca-drawer" role="dialog" aria-modal="true" aria-label={"Detalhes de "+chosen.name}>
        <header><div><span className="adtis-ca-kicker">DETALHES DA ANÁLISE</span><h2>{chosen.name}</h2><p>{chosen.sector}</p></div><button type="button" onClick={()=>setSelected(null)} aria-label="Fechar painel"><X size={20}/></button></header>
        <dl><div><dt>Etapa</dt><dd>{stageNames[chosen.state]||chosen.state||"Não informada"}</dd></div><div><dt>Responsável</dt><dd>{chosen.responsible||"Ainda não atribuído"}</dd></div><div><dt>DISEC</dt><dd>{chosen.disecApproved?"Referência aprovada":"Sem aprovação"}</dd></div><div><dt>Último registro</dt><dd>{stamp(chosen.date||chosen.updated_at)}</dd></div></dl>
        <p className="adtis-ca-muted">A aprovação, a classificação e a publicação são controladas pelo servidor.</p>
        <button className="button primary" type="button" onClick={()=>{setSelected(null);onOpen?.(chosen);}}>{chosen.analysisId?"Abrir avaliação DISEC":"Ver cadastro da empresa"}<ArrowRight size={16}/></button>
        {canSupervise&&<button className="button secondary" type="button" onClick={()=>{setSelected(null);onSupervision?.();}}>Ver operações autorizadas</button>}
      </aside>
    </div>}
  </div>;
}
