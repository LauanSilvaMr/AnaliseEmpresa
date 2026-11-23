import React, { useCallback, useEffect, useState } from 'react';
import { ArrowRight, CalendarDays, CheckCircle2, Clock3, MessageCircle, Plus, RefreshCw, Send, Target, TrendingUp } from 'lucide-react';
import { api } from './api.js';
import './adtis-relacionamento.css';

const base = (id, kind) => '/workflow/startups/' + encodeURIComponent(id) + '/' + kind;
const formatted = value => {
  if (!value) return 'Sem data';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? 'Data indisponível' : d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
};
const stageLabels = {
  IDENTIFIED: 'Identificada', CONTACT: 'Em contato', NEGOTIATION: 'Em negociação', WON: 'Concretizada', LOST: 'Não concretizada',
};
const initialForm = { title: '', partner: '', description: '', dueOn: '' };
const isInternal = session => session?.activeContext?.type === 'INTERNAL';
const may = (session, action) => session?.capabilities?.some(cap =>
  cap.action === action && cap.context === session?.activeContext?.type);

function SectionIntro({ eyebrow, title, description, action }) {
  return <div className="adtis-rel-head">
    <div><span className="adtis-rel-eyebrow">{eyebrow}</span><h4>{title}</h4><p>{description}</p></div>
    {action}
  </div>;
}

export function CompanyMessages({ startupId, session, refreshKey = 0 }) {
  const [messages, setMessages] = useState([]);
  const [body, setBody] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const canWrite = isInternal(session) ? may(session, 'workflow.manage') : may(session, 'enterprise.workflow.write');
  const ownId = session?.actor?.id;
  const endpoint = base(startupId, 'messages');

  const reload = useCallback(async ({ quiet = false, signal } = {}) => {
    try {
      const response = await api(endpoint);
      if (signal?.cancelled) return;
      setMessages(Array.isArray(response.items) ? response.items : []);
      if (!quiet) setError('');
    } catch (e) {
      if (!signal?.cancelled && !quiet) setError(e.message || 'Não foi possível consultar a conversa.');
    } finally {
      if (!signal?.cancelled && !quiet) setLoading(false);
    }
  }, [endpoint]);

  useEffect(() => {
    const signal = { cancelled: false };
    setLoading(true); setMessages([]); setError('');
    reload({ signal });
    // Near-real-time refresh, without opening a public socket or leaking another company context.
    const timer = setInterval(() => { if (document.visibilityState === 'visible') reload({ quiet: true, signal }); }, 8000);
    return () => { signal.cancelled = true; clearInterval(timer); };
  }, [reload, refreshKey, session?.authorizationVersion]);

  async function send(e) {
    e.preventDefault();
    const message = body.trim();
    if (!message || sending) return;
    setSending(true); setError(''); setNotice('');
    try {
      await api(endpoint, { method: 'POST', body: { body: message } });
      setBody('');
      await reload();
      setNotice('Mensagem enviada e registrada na empresa.');
    } catch (e) {
      setError(e.message || 'Não foi possível enviar a mensagem.');
    } finally { setSending(false); }
  }

  return <section className="adtis-rel-panel" aria-label="Mensagens da empresa">
    <SectionIntro eyebrow="CONVERSA DA EMPRESA" title="Mensagens e comunicação"
      description="Histórico privado entre a equipe ADTIS e os usuários autorizados desta empresa. Atualiza automaticamente enquanto esta área estiver aberta."
      action={<button className="button secondary" onClick={() => reload()} disabled={loading || sending} type="button"><RefreshCw size={16}/> Atualizar</button>}/>
    {error && <p className="adtis-rel-error" role="alert">{error}</p>}
    {notice && <p className="adtis-rel-note" role="status">{notice}</p>}
    <div className="adtis-rel-conversation" role="log" aria-label="Mensagens registradas">
      {loading ? <p>Consultando mensagens autorizadas…</p> :
        messages.length ? messages.map(msg => <article key={msg.id} className={'adtis-rel-message ' + (msg.author_id === ownId ? 'mine' : '')}>
          <div><strong>{msg.author_name || 'Usuário autorizado'}</strong><span>{msg.author_context === 'ENTERPRISE' ? 'Empresa' : 'Equipe ADTIS'} · {formatted(msg.created_at)}</span></div>
          <p>{msg.body}</p>
        </article>) : <p className="adtis-rel-empty">Ainda não há mensagens nesta conversa.</p>}
    </div>
    {canWrite ? <form onSubmit={send} className="adtis-rel-compose">
      <label htmlFor={'adtis-message-' + startupId}>Nova mensagem</label>
      <textarea id={'adtis-message-' + startupId} value={body} maxLength={3000} rows={3} onChange={e => setBody(e.target.value)}
        placeholder="Escreva uma mensagem para os participantes autorizados…" required/>
      <div><small>{body.length}/3.000 caracteres</small><button className="button primary" type="submit" disabled={sending || !body.trim()}><Send size={16}/> {sending ? 'Enviando…' : 'Enviar mensagem'}</button></div>
    </form> : <p className="adtis-rel-muted">A escrita de mensagens depende de permissão específica de acompanhamento.</p>}
  </section>;
}

export function CompanyEngagement({ startupId, refreshKey = 0 }) {
  const [snapshot, setSnapshot] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  const endpoint = base(startupId, 'engagement');
  const load = useCallback(async () => {
    setBusy(true);
    try { setSnapshot(await api(endpoint)); setError(''); }
    catch (e) { setError(e.message || 'Falha ao consultar os indicadores.'); }
    finally { setBusy(false); }
  }, [endpoint]);
  useEffect(() => { load(); }, [load, refreshKey]);
  const cards = [
    ['Tarefas em aberto','openTasks',Clock3],['Tarefas concluídas','completedTasks',CheckCircle2],
    ['Tarefas atrasadas','overdueTasks',Clock3],['Mensagens em 30 dias','messages30',MessageCircle],
    ['Interações em 30 dias','interactions30',TrendingUp],['Reuniões em 30 dias','meetings30',CalendarDays],
    ['Oportunidades ativas','activeOpportunities',Target],
  ];
  return <section className="adtis-rel-panel" aria-label="Engajamento empresarial">
    <SectionIntro eyebrow="INDICADORES REAIS" title="Engajamento e atividade"
      description="Métricas calculadas dos registros persistidos no banco, sem índices presumidos ou notas fictícias."
      action={<button type="button" className="button secondary" disabled={busy} onClick={load}><RefreshCw size={16}/> Atualizar</button>}/>
    {error && <p role="alert" className="adtis-rel-error">{error}</p>}
    {busy && !snapshot ? <p>Calculando os indicadores autorizados…</p> : snapshot && <>
      <div className="adtis-rel-metrics">
        {cards.map(([name,key,Icon]) => <article key={key}><div><Icon size={18}/><span>{name}</span></div><strong>{Number(snapshot[key] ?? 0).toLocaleString('pt-BR')}</strong></article>)}
      </div>
      <div className="adtis-rel-subhead"><h5>Atividades recentes</h5><span>Últimos 25 registros</span></div>
      <ol className="adtis-rel-activity">
        {Array.isArray(snapshot.timeline) && snapshot.timeline.length ?
          snapshot.timeline.map((item,index) => <li key={item.kind + item.created_at + index}>
            <div><strong>{item.title || 'Atividade empresarial'}</strong><span>{item.kind}</span></div><time>{formatted(item.created_at)}</time>
          </li>) : <li className="adtis-rel-empty">Não há atividades registradas para esta empresa.</li>}
      </ol>
    </>}
  </section>;
}

export function CompanyOpportunities({ startupId, session, refreshKey = 0 }) {
  const [items, setItems] = useState([]);
  const [form, setForm] = useState(initialForm);
  const [changes, setChanges] = useState({});
  const [reasons, setReasons] = useState({});
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const endpoint = base(startupId, 'opportunities');
  const canWrite = isInternal(session) && may(session, 'workflow.manage');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api(endpoint);
      setItems(Array.isArray(data.items) ? data.items : []);
      setError('');
    } catch (e) { setError(e.message || 'Não foi possível consultar oportunidades.'); }
    finally { setLoading(false); }
  }, [endpoint]);
  useEffect(() => { load(); }, [load, refreshKey]);

  async function create(e) {
    e.preventDefault(); if (busy) return;
    setBusy(true); setError(''); setNotice('');
    try {
      await api(endpoint, { method: 'POST', body: form });
      setForm(initialForm);
      await load();
      setNotice('Oportunidade registrada no acompanhamento da empresa.');
    } catch (e) { setError(e.message || 'Falha ao cadastrar oportunidade.'); }
    finally { setBusy(false); }
  }
  async function change(e, opportunity) {
    e.preventDefault(); if (busy) return;
    const stage = changes[opportunity.id];
    const reason = (reasons[opportunity.id] || '').trim();
    if (!stage || stage === opportunity.stage || reason.length < 8) return;
    setBusy(true); setError(''); setNotice('');
    try {
      await api(endpoint + '/' + opportunity.id + '/state',
        { method: 'POST', body: { stage, revision: opportunity.revision, reason } });
      setChanges(old => ({ ...old, [opportunity.id]: '' }));
      setReasons(old => ({ ...old, [opportunity.id]: '' }));
      await load();
      setNotice('Etapa atualizada com justificativa e histórico.');
    } catch (e) { setError(e.message || 'Não foi possível alterar a etapa.'); }
    finally { setBusy(false); }
  }
  return <section className="adtis-rel-panel" aria-label="Oportunidades empresariais">
    <SectionIntro eyebrow="RELACIONAMENTO INSTITUCIONAL" title="Oportunidades e parcerias"
      description="Registre oportunidades reais por empresa, acompanhe negociações e preserve o histórico das decisões."
      action={<button className="button secondary" type="button" onClick={load} disabled={loading || busy}><RefreshCw size={16}/> Atualizar</button>}/>
    {error && <p role="alert" className="adtis-rel-error">{error}</p>}
    {notice && <p role="status" className="adtis-rel-note">{notice}</p>}
    {canWrite && <form onSubmit={create} className="adtis-rel-new">
      <h5><Plus size={18}/> Registrar oportunidade</h5>
      <div className="adtis-rel-formgrid">
        <label>Oportunidade <input required minLength={3} maxLength={180} value={form.title} onChange={e => setForm(x=>({...x,title:e.target.value}))} placeholder="Ex.: Piloto de validação técnica"/></label>
        <label>Organização ou parceiro <input maxLength={140} value={form.partner} onChange={e => setForm(x=>({...x,partner:e.target.value}))} placeholder="Parceiro envolvido"/></label>
        <label>Data prevista <input type="date" value={form.dueOn} onChange={e => setForm(x=>({...x,dueOn:e.target.value}))}/></label>
      </div>
      <label>Descrição <textarea rows={2} maxLength={2000} value={form.description} onChange={e=>setForm(x=>({...x,description:e.target.value}))} placeholder="Objetivo, escopo e próximos passos…"/></label>
      <div className="adtis-rel-submit"><button type="submit" className="button primary" disabled={busy || form.title.trim().length<3}><Plus size={16}/> Cadastrar oportunidade</button></div>
    </form>}
    <div className="adtis-rel-subhead"><h5>Carteira de oportunidades</h5><span>{items.length} registro(s)</span></div>
    {loading && <p role="status">Carregando oportunidades…</p>}
    {!loading && !items.length && <p className="adtis-rel-empty">Nenhuma oportunidade cadastrada nesta empresa.</p>}
    <div className="adtis-rel-opportunities">
      {items.map(o => <article key={o.id}>
        <header><div><strong>{o.title}</strong><p>{o.partner || 'Parceiro não informado'}</p></div><span className={'adtis-rel-stage ' + o.stage.toLowerCase()}>{stageLabels[o.stage] || o.stage}</span></header>
        {o.description && <p className="adtis-rel-description">{o.description}</p>}
        <small>Criada em {formatted(o.created_at)}{o.due_on ? ' · Previsão ' + new Date(o.due_on+'T12:00:00').toLocaleDateString('pt-BR') : ''}</small>
        {Array.isArray(o.history) && o.history.length>0 && <details className="adtis-rel-history"><summary>Histórico de alterações ({o.history.length})</summary>
          <ul>{o.history.map((h,i)=><li key={i}>{stageLabels[h.before]} → {stageLabels[h.after]} · {formatted(h.at)}<p>{h.reason}</p></li>)}</ul>
        </details>}
        {canWrite && !['WON','LOST'].includes(o.stage) && <form className="adtis-rel-transition" onSubmit={e=>change(e,o)}>
          <label>Nova etapa<select required value={changes[o.id] ?? ''} onChange={e=>setChanges(x=>({...x,[o.id]:e.target.value}))}>
            <option value="">Selecionar</option>{Object.entries(stageLabels).filter(([code])=>code!==o.stage).map(([code,label])=><option key={code} value={code}>{label}</option>)}
          </select></label>
          <label>Justificativa <input required minLength={8} maxLength={1000} value={reasons[o.id] || ''} onChange={e=>setReasons(x=>({...x,[o.id]:e.target.value}))} placeholder="Informe o motivo da mudança"/></label>
          <button type="submit" className="button secondary" disabled={busy || !changes[o.id] || (reasons[o.id]||'').trim().length<8}>Atualizar etapa <ArrowRight size={15}/></button>
        </form>}
      </article>)}
    </div>
  </section>;
}
