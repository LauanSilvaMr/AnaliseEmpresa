import { useEffect, useState, type ReactElement } from 'react';
interface TermoEtapa { id: string; stage: number; signed_by: string; signed_at: string; snapshot_hash: string; revoked_at: string | null; revoke_reason?: string }
export interface TermosDaEtapaProps { analysisId: string; stage: number; onSigned?: () => void; refresh?: unknown }
export function TermosDaEtapa({ analysisId, stage, onSigned, refresh }: TermosDaEtapaProps): ReactElement {
  const [items, setItems] = useState<TermoEtapa[]>([]);
  const [revision, setRevision] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [acknowledged, setAcknowledged] = useState(false);
  const [reason, setReason] = useState('');
  const path = `/api/analysis-flow/${encodeURIComponent(analysisId)}/terms`;
  async function load() {
    const api = window.adtisApiReal; if (!api) throw new Error('Sessão autenticada indisponível.');
    const [terms, flows] = await Promise.all([api.request<{ items: TermoEtapa[] }>(path), api.request<{ items: Array<{ analysisId: string; revision: number }> }>('/api/analysis-flow')]);
    setItems(terms.items ?? []); setRevision(flows.items.find(f => f.analysisId === analysisId)?.revision ?? null);
  }
  useEffect(() => { let alive = true; if (alive) void load().catch((e: Error) => alive && setError(e.message)); return () => { alive = false; }; }, [analysisId, stage, refresh]);
  const current = items.find(t => t.stage === stage && !t.revoked_at);
  const mutate = async (reopen: boolean) => {
    if (busy) return; const api = window.adtisApiReal; if (!api) return;
    setBusy(true); setError('');
    try {
      let rev = revision;
      if (!reopen) { const flows = await api.request<{ items: Array<{ analysisId: string; revision: number }> }>('/api/analysis-flow'); rev = flows.items.find(f => f.analysisId === analysisId)?.revision ?? rev; }
      await api.request(reopen ? `${path}/reopen` : path, { method: 'POST', body: reopen ? { stage, termId: current?.id, reason: reason.trim() } : { stage, revision: rev, acknowledged: true } });
      setAcknowledged(false); setReason(''); await load(); onSigned?.();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  return <section className="dnote" data-termos-etapa><h4>Termo interno · etapa {stage}</h4><p>Salve o rascunho antes de assinar. A assinatura registra seu usuário, a data e o hash do retrato salvo. Alterações posteriores exigem reabertura com motivo.</p>
    {error && <p role="alert">{error}</p>}
    {current ? <><p>Assinado por {current.signed_by} em {new Date(current.signed_at).toLocaleString('pt-BR')}.</p><p style={{ overflowWrap: 'anywhere' }}>Hash: {current.snapshot_hash}</p><a href={`${path}/${encodeURIComponent(current.id)}.pdf`} target="_blank" rel="noopener noreferrer">Abrir termo em PDF</a><label className="fld2">Motivo da reabertura<textarea value={reason} onChange={e => setReason(e.target.value)} minLength={20} maxLength={2000} rows={2} /></label><button type="button" className="btn" disabled={busy || reason.trim().length < 20} onClick={() => void mutate(true)}>Reabrir etapa assinada</button></> : <><label style={{ display: 'flex', gap: 8 }}><input type="checkbox" checked={acknowledged} onChange={e => setAcknowledged(e.target.checked)} />Conferi o retrato salvo desta etapa e assino como usuário da sessão.</label><button type="button" className="btn dk" disabled={busy || !acknowledged} onClick={() => void mutate(false)}>Assinar termo da etapa</button></>}
    {items.some(t => t.stage === stage && t.revoked_at) && <details><summary>Histórico de reaberturas</summary>{items.filter(t => t.stage === stage && t.revoked_at).map(t => <p key={t.id}>{t.revoked_at} · {t.revoke_reason}</p>)}</details>}
    <small>Registro interno de ciência. Assinatura gov.br permanece uma decisão aberta.</small>
  </section>;
}
