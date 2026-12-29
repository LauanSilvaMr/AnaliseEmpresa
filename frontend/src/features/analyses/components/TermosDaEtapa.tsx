import { useEffect, useState, type ReactElement } from 'react';
interface Preview { stage: number; revision: number; snapshotHash: string; snapshot: unknown }
interface TermoEtapa { id: string; stage: number; signed_by: string; signed_at: string; snapshot_hash: string; revoked_at: string | null; revoke_reason?: string }
export interface TermosDaEtapaProps { analysisId: string; stage: number; onSigned?: () => void; refresh?: unknown; bloquearAssinatura?: boolean }
export function TermosDaEtapa({ analysisId, stage, onSigned, refresh, bloquearAssinatura }: TermosDaEtapaProps): ReactElement {
  const [items, setItems] = useState<TermoEtapa[]>([]);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [acknowledged, setAcknowledged] = useState(false);
  const [reason, setReason] = useState('');
  const path = `/api/analysis-flow/${encodeURIComponent(analysisId)}/terms`;
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let alive = true;
    const api = window.adtisApiReal;
    if (!api) return;
    void api.request<{items: TermoEtapa[]; preview: Preview}>(path).then(data => {
      if (!alive) return;
      setItems(data.items);
      setPreview(data.preview.stage === stage ? data.preview : null);
      setAcknowledged(false);
      setError(data.preview.stage === stage ? '' : 'A etapa mudou. Reabra a análise.');
    }).catch((e: Error) => { if (alive) setError(e.message); });
    return () => { alive = false; };
  }, [path, stage, refresh, reload]);
  const current = items.find(t => t.stage === stage && !t.revoked_at);
  const mutate = async (reopen: boolean) => {
    if (busy) return; const api = window.adtisApiReal; if (!api) return;
    setBusy(true); setError('');
    try {
      if (!preview || (!reopen && bloquearAssinatura)) return;
      await api.request(reopen ? `${path}/reopen` : path, { method: 'POST', body: reopen ? { stage, termId: current?.id, reason: reason.trim() } : { stage, revision: preview.revision, snapshotHash: preview.snapshotHash, acknowledged: true } });
      setAcknowledged(false); setReason(''); setPreview(null); setReload(n => n + 1); onSigned?.();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  return <section className="dnote" data-termos-etapa><h4>Termo interno · etapa {stage}</h4><p>Salve o rascunho antes de assinar. A assinatura registra seu usuário, a data e o hash do retrato salvo. Alterações posteriores exigem reabertura com motivo.</p>
    {error && <p role="alert">{error}</p>}
    {!current && preview && <details><summary>Conferir conteúdo salvo · revisão {preview.revision}</summary><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',maxHeight:300,overflow:'auto'}}>{JSON.stringify(preview.snapshot,null,2)}</pre></details>}
    <button type="button" className="btn" disabled={busy} onClick={() => { setAcknowledged(false); setPreview(null); setReload(n => n+1); }}>Atualizar conteúdo salvo</button>
    {current ? <><p>Assinado por {current.signed_by} em {new Date(current.signed_at).toLocaleString('pt-BR')}.</p><p style={{ overflowWrap: 'anywhere' }}>Hash: {current.snapshot_hash}</p><a href={`${path}/${encodeURIComponent(current.id)}.pdf`} target="_blank" rel="noopener noreferrer">Abrir termo em PDF</a><label className="fld2">Motivo da reabertura<textarea value={reason} onChange={e => setReason(e.target.value)} minLength={20} maxLength={2000} rows={2} /></label><button type="button" className="btn" disabled={busy || reason.trim().length < 20} onClick={() => void mutate(true)}>Reabrir etapa assinada</button></> : <><label style={{ display: 'flex', gap: 8 }}><input type="checkbox" disabled={bloquearAssinatura || !preview || busy} checked={acknowledged} onChange={e => setAcknowledged(e.target.checked)} />Conferi o retrato salvo desta etapa e assino como usuário da sessão.</label><button type="button" className="btn dk" disabled={bloquearAssinatura || busy || !preview || !acknowledged} onClick={() => void mutate(false)}>Assinar termo da etapa</button></>}
    {items.some(t => t.stage === stage && t.revoked_at) && <details><summary>Histórico de reaberturas</summary>{items.filter(t => t.stage === stage && t.revoked_at).map(t => <p key={t.id}>{t.revoked_at} · {t.revoke_reason}</p>)}</details>}
    <small>Registro interno de ciência. Assinatura gov.br permanece uma decisão aberta.</small>
  </section>;
}
