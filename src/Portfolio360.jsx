import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Building2, ClipboardList, FileText, RefreshCw, Search } from 'lucide-react';
import { api } from './api.js';
import StaffOperations from './StaffOperations.jsx';
import CompanyProfile from './CompanyProfile.jsx';
import { buildPortfolio, filterPortfolio } from '../shared/portfolio-360.mjs';
import { portfolioTabs } from '../shared/portfolio-tabs.mjs';

const operations = {
  plans: 'workflow.read',
  documents: 'document.read',
  revisions: 'evaluation.read',
  timeline: 'workflow.read',
};
const tabGroup = (index) => index < 5 ? 'Visão e inteligência' : index < 10 ? 'Gestão e evolução' : index < 15 ? 'Relacionamento e entregas' : 'Registros e resultados';
function shortDate(value) {
  if (!value) return 'Data não informada';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? 'Data não informada' : parsed.toLocaleDateString('pt-BR');
}
function EmptyState({ children = 'Nenhum registro disponível para esta empresa.' }) {
  return <p role="status" className="portfolio360-note">{children}</p>;
}
function DataRows({ items, heading, description }) {
  return <section className="portfolio360-records">
    <h4>{heading}</h4>{description && <p>{description}</p>}
    {!items.length ? <EmptyState /> : <div className="portfolio360-record-grid">
      {items.map((item, index) => <article key={item.id || index} className="portfolio360-record">
        <strong>{String(item.title || item.name || item.kind || item.type || item.action || item.state || 'Registro da empresa')}</strong>
        <p>{typeof item.body === 'string' ? item.body : String(item.description || item.status || item.route || item.state || '')}</p>
        <small>{shortDate(item.created_at || item.updated_at || item.due_at)}</small>
      </article>)}
    </div>}
  </section>;
}

export default function Portfolio360({ session, onNavigate }) {
  const [items, setItems] = useState([]);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(null);
  const [tab, setTab] = useState('resumo');
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState('');
  const [detailError, setDetailError] = useState('');
  const [details, setDetails] = useState({ plans: [], documents: [], revisions: [], timeline: [] });
  const [revision, setRevision] = useState(0);
  const permissions = useMemo(() => new Set((session?.capabilities || [])
    .filter(item => item.context === 'INTERNAL')
    .map(item => item.action)), [session?.capabilities]);
  const capabilityKey = [...permissions].sort().join('|');
  const canRead = session?.activeContext?.type === 'INTERNAL' && permissions.has('startup.read');

  useEffect(() => {
    if (!canRead) { setItems([]); setLoading(false); return; }
    let active = true;
    setLoading(true);
    setError('');
    api('/startups').then(result => {
      if (active) setItems(Array.isArray(result.items) ? result.items : []);
    }).catch(err => { if (active) setError(err.message || 'Não foi possível consultar as empresas.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [canRead, revision, session?.authorizationVersion]);

  useEffect(() => {
    if (!canRead || !selected) {
      setDetails({ plans: [], documents: [], revisions: [], timeline: [] });
      setDetailError('');
      return;
    }
    let active = true;
    setDetailLoading(true);
    setDetailError('');
    const choices = Object.entries(operations).filter(([, right]) => permissions.has(right));
    Promise.allSettled(choices.map(async ([kind]) => {
      const result = await api('/workflow/startups/' + encodeURIComponent(selected) + '/' + kind);
      return { kind, items: Array.isArray(result.items) ? result.items : [] };
    })).then(results => {
      if (!active) return;
      const next = { plans: [], documents: [], revisions: [], timeline: [] };
      for (const result of results) if (result.status === 'fulfilled') next[result.value.kind] = result.value.items;
      setDetails(next);
      const failure = results.find(result => result.status === 'rejected');
      if (failure) setDetailError(failure.reason?.message || 'Parte dos dados não pôde ser consultada.');
    }).finally(() => { if (active) setDetailLoading(false); });
    return () => { active = false; };
  }, [canRead, selected, revision, capabilityKey, session?.authorizationVersion]);

  const portfolio = useMemo(() => buildPortfolio(items), [items]);
  const filtered = useMemo(() => filterPortfolio(portfolio.rows, query), [portfolio.rows, query]);
  const chosen = portfolio.rows.find(company => company.id === selected) || null;
  const tabs = portfolioTabs(permissions);
  const activeTab = tabs.find(choice => choice.id === tab && choice.enabled) || tabs.find(choice => choice.enabled);
  const tasks = details.plans.flatMap(plan => Array.isArray(plan.tasks) ? plan.tasks : []);
  const interactions = details.plans.flatMap(plan => Array.isArray(plan.interactions) ? plan.interactions : []);

  if (!canRead) return <section className="card portfolio360-empty" role="status">A carteira empresarial só está disponível no contexto interno com permissão de leitura de startups.</section>;

  function panel() {
    if (!chosen || !activeTab) return <EmptyState />;
    if (['resumo','gestao'].includes(activeTab.id))
      return <><p className="portfolio360-note">Dados cadastrais autorizados. Nenhum resultado DISEC é inferido.</p><CompanyProfile key={chosen.id} startupId={chosen.id}/></>;
    if (['documentos','evidencias'].includes(activeTab.id))
      return <StaffOperations key={chosen.id + ':documents'} session={session} target={{ startup_reference: chosen.id }} lockedStartupId={chosen.id} focus="documents"/>;
    if (activeTab.id === 'plano')
      return <StaffOperations key={chosen.id + ':workflow'} session={session} target={{ startup_reference: chosen.id }} lockedStartupId={chosen.id} focus="workflow"/>;
    if (activeTab.id === 'avaliacoes')
      return <StaffOperations key={chosen.id + ':disec'} session={session} target={{ startup_reference: chosen.id }} lockedStartupId={chosen.id} focus="disec"/>;
    if (['inteligencia','comparativo'].includes(activeTab.id))
      return <DataRows items={details.revisions} heading={activeTab.label} description="Revisões registradas no banco de dados. Os resultados publicados permanecem no Ranking Geral." />;
    if (['historico','jornada'].includes(activeTab.id))
      return <DataRows items={details.timeline} heading={activeTab.label} description="Eventos operacionais vinculados à empresa." />;
    if (['relacionamento','anotacoes'].includes(activeTab.id))
      return <DataRows items={interactions} heading={activeTab.label} description="Interações registradas nos planos de desenvolvimento da empresa." />;
    if (activeTab.id === 'pendencias')
      return <DataRows items={[...tasks.filter(x => !['DONE','CANCELLED'].includes(x.state)),...details.documents.filter(x => !['APPROVED','CANCELLED'].includes(x.state))]} heading="Pendências e próximos passos" description="Tarefas e solicitações documentais em aberto." />;
    if (activeTab.id === 'relatorios')
      return <section className="portfolio360-report"><h4>Relatórios DISEC</h4><p>Consulte os resultados disponíveis conforme sua permissão de acesso.</p><button type="button" className="button primary" onClick={() => onNavigate?.('reports')}>Abrir relatórios <ArrowRight size={16}/></button></section>;
    return <EmptyState>Este serviço ainda não possui integração operacional com o backend. Nenhum dado demonstrativo é exibido.</EmptyState>;
  }

  return <section className="portfolio360" aria-label="Acompanhamento Empresarial 360°">
    <div className="portfolio360-toolbar">
      <div><span className="portfolio360-eyebrow">GESTÃO DA CARTEIRA EMPRESARIAL</span><h2>Acompanhamento Empresarial 360°</h2><p>Empresas e operações vinculadas ao banco de dados.</p></div>
      <button type="button" className="button secondary" onClick={() => setRevision(value => value + 1)} disabled={loading || detailLoading}><RefreshCw size={16}/> Atualizar dados</button>
    </div>
    {error && <p role="alert" className="portfolio360-error">{error}</p>}
    <div className="portfolio360-kpis" aria-label="Resumo da carteira">
      <div className="portfolio360-kpi"><span>Empresas cadastradas</span><strong>{portfolio.summary.total}</strong><small>Visíveis para seu perfil</small></div>
      <div className="portfolio360-kpi"><span>Referências DISEC aprovadas</span><strong>{portfolio.summary.approvedReferences}</strong><small>Não significa publicação</small></div>
      <div className="portfolio360-kpi"><span>Sem referência aprovada</span><strong>{portfolio.summary.withoutApprovedReference}</strong><small>Sem classificação presumida</small></div>
    </div>
    {!chosen ? <section className="portfolio360-list" aria-label="Carteira de empresas">
      <div className="portfolio360-list-head">
        <div><h3>Todas as empresas</h3><p>Selecione uma empresa para consultar seu perfil e suas operações.</p></div>
        <label className="portfolio360-search"><Search size={18}/><span className="sr-only">Buscar empresas</span><input aria-label="Buscar empresas" value={query} placeholder="Buscar empresa, setor ou cidade" onChange={event => setQuery(event.target.value)} /></label>
      </div>
      {loading ? <EmptyState>Consultando carteira autorizada…</EmptyState> : !filtered.length ? <EmptyState>{query ? 'Nenhuma empresa corresponde à pesquisa.' : 'Nenhuma empresa cadastrada para este perfil.'}</EmptyState> :
        <div className="portfolio360-company-grid">{filtered.map(company => <button type="button" className="portfolio360-company" key={company.id} onClick={() => { setSelected(company.id); setTab('resumo'); }}>
          <span className="portfolio360-company-icon"><Building2 size={21}/></span>
          <span className="portfolio360-company-main"><strong>{company.name}</strong><small>{company.sector}</small><span className="portfolio360-company-meta">{company.approvedReference ? 'Referência DISEC aprovada' : 'Sem avaliação DISEC aprovada'}</span></span>
          <ArrowRight size={19} className="portfolio360-arrow" />
        </button>)}</div>}
    </section> : <section className="portfolio360-detail" aria-label={'Acompanhamento de ' + chosen.name}>
      <div className="portfolio360-detail-head">
        <button type="button" className="button secondary" onClick={() => setSelected(null)}><ArrowLeft size={16}/> Voltar à carteira</button>
        <div><span className="portfolio360-eyebrow">PERFIL EMPRESARIAL</span><h3>{chosen.name}</h3><p>{chosen.sector}{chosen.city ? ' · ' + chosen.city : ''}</p></div>
        <span className={'portfolio360-status ' + (chosen.approvedReference ? 'approved' : 'pending')}>{chosen.approvedReference ? 'Referência DISEC aprovada' : 'Aguardando avaliação aprovada'}</span>
      </div>
      <div className="portfolio360-tabs" role="tablist" aria-label="Áreas do acompanhamento empresarial">
        {tabs.map((choice, index) => <React.Fragment key={choice.id}>
          {(index === 0 || tabGroup(index) !== tabGroup(index - 1)) && <span className="portfolio360-tab-group" role="presentation">{tabGroup(index)}</span>}
          <button type="button" role="tab" aria-selected={activeTab?.id === choice.id} disabled={!choice.enabled} title={choice.enabled ? choice.label : 'Integração operacional indisponível ou acesso não concedido'} className={activeTab?.id === choice.id ? 'active' : ''} onClick={() => setTab(choice.id)}>{choice.label}</button>
        </React.Fragment>)}
      </div>
      <div className="portfolio360-tab-panel" role="tabpanel">
        {detailError && <p role="alert" className="portfolio360-error">{detailError}</p>}
        {detailLoading && <p role="status" className="portfolio360-note">Consultando histórico e operações autorizadas…</p>}
        {panel()}
      </div>
    </section>}
  </section>;
}
