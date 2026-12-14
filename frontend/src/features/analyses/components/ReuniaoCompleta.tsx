import { useEffect, useState, type ReactElement } from 'react';
import { calcularPesquisa, pendenciasReuniao, type SnapshotPesquisaCompleta } from '../../../../../shared/disec-completo.mjs';
import { verticalChoices, type MetodoDisec, type PayloadDisec } from '../../../../../shared/disec-method.mjs';
import { Grp } from './Comum';
import { pesquisaDoPayload } from './N1PesquisaCompleta';

export interface CatalogItem { id: string; kind: 'anchor' | 'persona'; name: string; area: string; description: string; active: boolean; revision: number }
interface Acceptance { id: string; analysisId: string; date: string; acceptedBy: string; acceptedAt: string }
interface PendingDocument { criterionId: string; description: string; dueDate: string; status: 'pending' | 'received' | 'waived'; reason?: string }
export interface RegistroReuniaoCompleta {
  catalogRefs: { anchor: string; persona: string };
  intention: { request: string; deadline: string; owner: string };
  schedule: { date: string; acceptanceId: string };
  decisionMaker: { present: boolean; name: string };
  alignmentReason: string; minutes: string; endedAt: string; pendingDocuments: PendingDocument[];
  delayReason?: string;
}
export interface ReuniaoCompletaProps { payload: PayloadDisec; method: MetodoDisec; n1?: unknown; startupId: string; onChange: (patch: Partial<PayloadDisec>) => void; readOnly?: boolean }
const emptyMeeting: RegistroReuniaoCompleta = { catalogRefs: { anchor: '', persona: '' }, intention: { request: '', deadline: '', owner: '' }, schedule: { date: '', acceptanceId: '' }, decisionMaker: { present: false, name: '' }, alignmentReason: '', minutes: '', endedAt: '', pendingDocuments: [] };
const dateValue = (value: string) => value ? new Date(new Date(value).getTime() - new Date(value).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '';
const prazoDocumental = (endedAt: string): string => { if (!endedAt) return ''; const day = new Date(endedAt.slice(0, 10) + 'T12:00:00Z'); let added = 0; while (added < 5) { day.setUTCDate(day.getUTCDate() + 1); if (![0, 6].includes(day.getUTCDay())) added++; } return day.toISOString().slice(0, 10); };

export function ReuniaoCompleta({ payload, method, n1, startupId, onChange, readOnly = false }: ReuniaoCompletaProps): ReactElement {
  const [catalogs, setCatalogs] = useState<CatalogItem[]>([]);
  const [acceptances, setAcceptances] = useState<Acceptance[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const saved = (payload as PayloadDisec & { reuniao?: Partial<RegistroReuniaoCompleta> }).reuniao;
  const meeting: RegistroReuniaoCompleta = { ...emptyMeeting, ...saved, catalogRefs: { ...emptyMeeting.catalogRefs, ...saved?.catalogRefs }, intention: { ...emptyMeeting.intention, ...saved?.intention }, schedule: { ...emptyMeeting.schedule, ...saved?.schedule }, decisionMaker: { ...emptyMeeting.decisionMaker, ...saved?.decisionMaker }, pendingDocuments: saved?.pendingDocuments ?? [] };
  const change = (patch: Partial<RegistroReuniaoCompleta>) => onChange({ reuniao: { ...meeting, ...patch } } as Partial<PayloadDisec>);
  useEffect(() => {
    let alive = true;
    const api = window.adtisApiReal;
    if (!api) { setError('Conecte a sessão para consultar catálogos e aceites.'); setLoading(false); return; }
    setLoading(true);
    void Promise.allSettled([api.request<{ items: CatalogItem[] }>('/api/disec/catalogs'), api.request<{ items: Acceptance[] }>(`/api/startups/${encodeURIComponent(startupId)}/disec-schedule-acceptances`)]).then(results => {
      if (!alive) return;
      const [catalog, schedule] = results;
      if (catalog.status === 'fulfilled') setCatalogs(catalog.value.items ?? []);
      if (schedule.status === 'fulfilled') setAcceptances(schedule.value.items ?? []);
      const failures = results.filter(x => x.status === 'rejected').map(x => x.status === 'rejected' ? String((x.reason as Error).message ?? x.reason) : '');
      setError(failures.join(' · ')); setLoading(false);
    });
    return () => { alive = false; };
  }, [startupId]);
  const n1Payload = (n1 as { payload?: PayloadDisec } | undefined)?.payload ?? n1 as PayloadDisec | undefined;
  const research = n1Payload && pesquisaDoPayload(n1Payload) ? calcularPesquisa(n1Payload as never, method) : null;
  const risks = pesquisaDoPayload(n1Payload)?.riscos ?? [];
  const pending = pendenciasReuniao(payload as never, method, { n1: n1 as SnapshotPesquisaCompleta | undefined, catalogs, now: new Date().toISOString() });
  const vertical = payload.primaryVertical || pesquisaDoPayload(n1Payload)?.indicios.primaryVertical || '';
  const verticalName = verticalChoices.find(([id]) => id === vertical)?.[1] ?? 'vertical ainda não confirmada';
  const documentChange = (index: number, patch: Partial<PendingDocument>) => change({ pendingDocuments: meeting.pendingDocuments.map((d, i) => i === index ? { ...d, ...patch } : d) });
  return <section data-reuniao-completa>
    <Grp titulo="Uma reunião · 65 minutos" sub="Alinhamento, Prontidão e dúvidas da pesquisa">
      {error && <p role="alert" className="dnote">{error}</p>}{loading && <p role="status">Consultando referências e aceites…</p>}
      <div className="dnote"><b>Ficha da N1</b>{research ? <><p>Maturidade {research.notas.maturity ?? 'pendente'} · Alinhamento preliminar {research.notas.alignment ?? 'pendente'} · Confiança {research.confidence.level}</p><ul>{research.pontos.map(p => <li key={p.id}>{p.criterio} · {p.texto}</li>)}</ul></> : <p>Pesquisa N1 não disponível nesta sessão.</p>}{risks.map(r => <p key={r.code}><b>{r.code} · {r.status}:</b> {r.detail} · {r.source} · {r.at}</p>)}</div>
      <div className="dnote"><b>Roteiro B1 / B3 · {verticalName}</b><p>B1: qual entrega concreta nesta vertical, para qual usuário e em qual processo? Qual evidência sustenta o encaixe direto, complementar ou adjacente?</p><p>B3: que problema do SUS esta entrega resolve? Em que serviço, com qual indicador e qual evidência de benefício, acesso ou eficiência?</p><small>Perguntas específicas por vertical e exemplos reais ainda dependem de validação do Distrito.</small></div>
      <fieldset disabled={readOnly} style={{ border: 0, padding: 0, margin: 0 }}>
        <div className="gg c2">{(['anchor', 'persona'] as const).map(kind => <label className="fld2" key={kind}>{kind === 'anchor' ? 'B2 · Âncora / demanda cadastrada' : 'B4 · Persona cadastrada'}<select value={meeting.catalogRefs[kind]} onChange={e => change({ catalogRefs: { ...meeting.catalogRefs, [kind]: e.target.value } })}><option value="">Sem referência selecionada</option>{catalogs.filter(c => c.kind === kind && c.active).map(c => <option key={c.id} value={c.id}>{c.name} · {c.area}</option>)}</select>{!catalogs.some(c => c.kind === kind && c.active) && <small>Catálogo sem referência ativa. Notas altas dependem de cadastro real pela Governança.</small>}</label>)}</div>
        <h4>C1 · Pedido concreto</h4><div className="gg c2"><label className="fld2">Pedido / entrega<textarea value={meeting.intention.request} onChange={e => change({ intention: { ...meeting.intention, request: e.target.value } })} maxLength={2000} rows={2} /></label><label className="fld2">Responsável pelo pedido<input value={meeting.intention.owner} onChange={e => change({ intention: { ...meeting.intention, owner: e.target.value } })} /></label><label className="fld2">Prazo do pedido<input type="date" value={meeting.intention.deadline} onChange={e => change({ intention: { ...meeting.intention, deadline: e.target.value } })} /></label></div>
        <h4>C2 · Data e aceite verificável</h4><div className="gg c2"><label className="fld2">Data combinada<input type="date" value={meeting.schedule.date.slice(0, 10)} onChange={e => change({ schedule: { date: e.target.value, acceptanceId: '' } })} /></label><label className="fld2">Aceite autenticado da empresa<select value={meeting.schedule.acceptanceId} onChange={e => change({ schedule: { ...meeting.schedule, acceptanceId: e.target.value } })}><option value="">Sem aceite registrado</option>{acceptances.map(a => <option key={a.id} value={a.id}>{a.date} · {a.acceptedBy} · {a.acceptedAt}</option>)}</select></label></div><p><small>O analista seleciona um aceite existente. O aceite deve ser registrado pela própria empresa autenticada.</small></p>
        <h4>C3 · Decisor presente</h4><label style={{ display: 'flex', gap: 8 }}><input type="checkbox" checked={meeting.decisionMaker.present} onChange={e => change({ decisionMaker: { ...meeting.decisionMaker, present: e.target.checked } })} />Decisor participou da reunião</label><label className="fld2">Nome do decisor registrado na ata<input value={meeting.decisionMaker.name} onChange={e => change({ decisionMaker: { ...meeting.decisionMaker, name: e.target.value } })} /></label>
        <label className="fld2">Justificativa da diferença de Alinhamento (quando maior que 20 pontos)<textarea value={meeting.alignmentReason} onChange={e => change({ alignmentReason: e.target.value })} maxLength={4000} rows={3} /></label>
        <label className="fld2">Ata e evidências da reunião<textarea value={meeting.minutes} onChange={e => change({ minutes: e.target.value })} maxLength={12000} rows={6} /></label>
        <div className="gg c2"><label className="fld2">Encerramento real da reunião<input type="datetime-local" value={dateValue(meeting.endedAt)} onChange={e => change({ endedAt: e.target.value ? new Date(e.target.value).toISOString() : '' })} /></label><label className="fld2">Registro de atraso no fechamento (após 24 horas)<textarea value={meeting.delayReason ?? ''} onChange={e => change({ delayReason: e.target.value })} rows={2} maxLength={2000} /></label></div>
        <h4>Pendências documentais · até cinco dias úteis</h4><p>Escreva a pendência, o responsável e a data limite. A reunião não será repetida; a conferência será documental.</p>
        {meeting.pendingDocuments.map((d, i) => <div key={i} className="dnote"><div className="gg c2"><label className="fld2">Documento / evidência solicitada<input value={d.description} onChange={e => documentChange(i, { description: e.target.value })} /></label><label className="fld2">Critério<select value={d.criterionId} onChange={e => documentChange(i, { criterionId: e.target.value })}><option value="">Selecione</option>{method.criteria.map(c => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}</select></label><label className="fld2">Prazo documental<input type="date" value={d.dueDate} onChange={e => documentChange(i, { dueDate: e.target.value })} /></label><label className="fld2">Situação<select value={d.status} onChange={e => documentChange(i, { status: e.target.value as PendingDocument['status'] })}><option value="pending">A receber</option><option value="received">Recebido e conferido</option></select></label></div><button type="button" className="btn" onClick={() => change({ pendingDocuments: meeting.pendingDocuments.filter((_, index) => index !== i) })}>Remover pendência {i + 1}</button></div>)}
        <button type="button" className="btn" onClick={() => change({ pendingDocuments: [...meeting.pendingDocuments, { criterionId: '', description: '', dueDate: prazoDocumental(meeting.endedAt), status: 'pending' }] })}>Adicionar pendência documental</button>
      </fieldset>
      <div className="dnote" aria-live="polite"><b>Próximos passos</b>{pending.length ? <ul>{pending.map((p, i) => <li key={i}>{p}</li>)}</ul> : <p>Complementos conferidos. Salve o rascunho antes de assinar o termo e avançar.</p>}<p>Após a publicação: validade de 12 meses e registro dos marcos de 6 e 12 meses.</p></div>
    </Grp>
  </section>;
}
