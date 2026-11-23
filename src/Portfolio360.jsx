import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Building2, ClipboardList, FileText, RefreshCw, Search, ShieldCheck } from 'lucide-react';
import { api } from './api.js';
import StaffOperations from './StaffOperations.jsx';
import CompanyProfile from './CompanyProfile.jsx';
import { buildPortfolio, filterPortfolio } from '../shared/portfolio-360.mjs';

const tabChoices = [
  { id: 'resumo', label: 'Resumo 360°', icon: Building2, permission: 'startup.read' },
  { id: 'plano', label: 'Planos e atividades', icon: ClipboardList, permission: 'workflow.read', focus: 'workflow' },
  { id: 'documentos', label: 'Documentos e evidências', icon: FileText, permission: 'document.read', focus: 'documents' },
  { id: 'disec', label: 'Reavaliações DISEC', icon: ShieldCheck, permission: 'evaluation.read', focus: 'disec' },
];

export default function Portfolio360({ session }) {
  const [items, setItems] = useState([]);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(null);
  const [tab, setTab] = useState('resumo');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const permissions = new Set((session?.capabilities || [])
    .filter(capability => capability.context === 'INTERNAL')
    .map(capability => capability.action));
  const canRead = session?.activeContext?.type === 'INTERNAL' && permissions.has('startup.read');

  useEffect(() => {
    if (!canRead) { setItems([]); setLoading(false); return; }
    let active = true;
    setLoading(true);
    setError('');
    api('/startups').then(result => {
      if (!active) return;
      setItems(Array.isArray(result.items) ? result.items : []);
    }).catch(err => { if (active) setError(err.message || 'Não foi possível consultar as empresas.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [canRead, revision, session?.authorizationVersion]);

  const portfolio = useMemo(() => buildPortfolio(items), [items]);
  const filtered = useMemo(() => filterPortfolio(portfolio.rows, query), [portfolio.rows, query]);
  const chosen = portfolio.rows.find(company => company.id === selected) || null;
  const tabs = tabChoices.filter(choice => permissions.has(choice.permission));
  const activeTab = tabs.find(choice => choice.id === tab) || tabs[0];

  if (!canRead) return <section className="card portfolio360-empty" role="status">A carteira empresarial só está disponível no contexto interno com permissão de leitura de startups.</section>;

  return <section className="portfolio360" aria-label="Acompanhamento Empresarial 360°">
    <div className="portfolio360-toolbar">
      <div>
        <span className="portfolio360-eyebrow">GESTÃO DA CARTEIRA EMPRESARIAL</span>
        <h2>Acompanhamento Empresarial 360°</h2>
        <p>Cadastros e operações vinculadas à API autenticada.</p>
      </div>
      <button type="button" className="button secondary" onClick={() => setRevision(value => value + 1)} disabled={loading}>
        <RefreshCw size={16} /> Atualizar carteira
      </button>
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
      {loading ? <p role="status" className="portfolio360-note">Consultando carteira autorizada…</p> : !filtered.length ? <p role="status" className="portfolio360-note">{query ? 'Nenhuma empresa corresponde à pesquisa.' : 'Nenhuma empresa cadastrada para este perfil.'}</p> :
        <div className="portfolio360-company-grid">{filtered.map(company => <button type="button" className="portfolio360-company" key={company.id} onClick={() => { setSelected(company.id); setTab('resumo'); }}>
          <span className="portfolio360-company-icon"><Building2 size={21}/></span>
          <span className="portfolio360-company-main"><strong>{company.name}</strong><small>{company.sector}</small><span className="portfolio360-company-meta">{company.approvedReference ? 'Referência DISEC aprovada' : 'Sem avaliação DISEC aprovada'}</span></span>
          <ArrowRight size={19} className="portfolio360-arrow" />
        </button>)}</div>}
    </section> : <section className="portfolio360-detail" aria-label={'Acompanhamento de ' + chosen.name}>
      <div className="portfolio360-detail-head">
        <button type="button" className="button secondary" onClick={() => setSelected(null)}><ArrowLeft size={16}/> Voltar à carteira</button>
        <div><span className="portfolio360-eyebrow">PERFIL EMPRESARIAL</span><h3>{chosen.name}</h3><p>{chosen.sector}{chosen.city ? ' · ' + chosen.city : ''}</p></div>
        <span className={'portfolio360-status ' + (chosen.approvedReference ? 'approved' : 'pending')}>
          {chosen.approvedReference ? 'Referência DISEC aprovada' : 'Aguardando avaliação aprovada'}
        </span>
      </div>
      <div className="portfolio360-tabs" role="tablist" aria-label="Informações da empresa">
        {tabs.map(choice => { const Icon = choice.icon; return <button type="button" key={choice.id} role="tab" aria-selected={activeTab?.id === choice.id} className={activeTab?.id === choice.id ? 'active' : ''} onClick={() => setTab(choice.id)}><Icon size={16}/>{choice.label}</button>; })}
      </div>
      <div className="portfolio360-tab-panel" role="tabpanel">
        {activeTab?.id === 'resumo' ? <><p className="portfolio360-note">Informações cadastradas e autorizadas. Nenhuma nota ou trilha é inferida.</p><CompanyProfile key={chosen.id} startupId={chosen.id}/></> : activeTab &&
          <StaffOperations key={chosen.id + ':' + activeTab.focus} session={session} target={{startup_reference: chosen.id}} lockedStartupId={chosen.id} focus={activeTab.focus} />}
      </div>
    </section>}
  </section>;
}
