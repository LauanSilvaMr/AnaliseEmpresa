import { useEffect, useState, type ReactElement } from 'react';
import { metodoCompleto } from '../../../../shared/disec-completo.mjs';
import type { MetodoDisec } from '../../../../shared/disec-method.mjs';
import type { CatalogItem } from '../analyses/components/ReuniaoCompleta';
import type { Method } from './types';
export interface GovernancaCompletaProps { base: Method; version: number; editable: boolean; activate: (config: MetodoDisec, reason: string, password: string) => Promise<void> }
const emptyCatalog = { kind: 'anchor' as CatalogItem['kind'], name: '', area: '', description: '', active: true };
export function GovernancaCompleta({ base, version, editable, activate }: GovernancaCompletaProps): ReactElement {
  const [proposal, setProposal] = useState<MetodoDisec | null>(null);
  const [reason, setReason] = useState(''); const [password, setPassword] = useState('');
  const [message, setMessage] = useState(''); const [busy, setBusy] = useState(false);
  return <section className="card" data-governanca-completa style={{ margin: '16px 0', padding: 20 }}>
    <h3>Metodologia completa · 2026.12.4</h3><p>N1 com pesquisa pública e Maturidade; uma reunião N2 com Alinhamento, Prontidão e confirmação das lacunas. As avaliações mantêm a versão de origem.</p>
    <ul><li>Nota final: 40% Maturidade + 40% Alinhamento + 20% Prontidão. Cortes 60; cobertura mínima de 70%; escala 1–5.</li><li>Confiança por peso comprovado: alta a partir de 60%, média a partir de 30%.</li><li>Uma reunião de 65 minutos; pendências documentais em cinco dias úteis; fechamento até 24h com justificativa explícita quando houver atraso.</li><li>Dois avaliadores, termos internos por etapa e reabertura auditada. Validade de 12 meses; marcos de 6 e 12 meses; contestação proposta em 15 dias configuráveis.</li></ul>
    <details><summary>Decisões abertas e dados a fornecer</summary><p>Catálogos de âncoras e personas devem ser cadastrados pelo Distrito. Exemplos reais, perguntas específicas por vertical, amostra de calibração e assinatura gov.br permanecem em aberto. V1 e encaixes sem regra ficam para avaliação manual; nenhuma aprovação ou caso real foi presumido.</p></details>
    {editable && <button type="button" className="pr" disabled={busy} onClick={() => { setProposal(metodoCompleto(base as unknown as MetodoDisec)); setMessage('Configuração preparada para revisão e ativação autenticada.'); }}>Preparar metodologia completa</button>}
    {proposal && <form onSubmit={async e => { e.preventDefault(); if (busy || !editable || !proposal) return; setBusy(true); setMessage('Ativando nova versão…'); try { await activate(proposal, reason.trim(), password); setProposal(null); setMessage('Metodologia completa ativada para avaliações novas.'); } catch (err) { setMessage((err as Error).message); } finally { setPassword(''); setBusy(false); } }}>
      <h4>Proposta sobre a versão {version}</h4><details><summary>Revisar critérios e âncoras da proposta</summary>{proposal.criteria.map(c => <div key={c.id}><b>{c.code} · {c.name}</b><ul>{Object.entries(c.anchors).map(([n, text]) => <li key={n}>{n} · {text}</li>)}</ul></div>)}</details>
      <label style={{ display: 'grid', gap: 4, marginTop: 12 }}>Motivo da ativação<textarea required minLength={10} maxLength={2000} value={reason} onChange={e => setReason(e.target.value)} /></label><label style={{ display: 'grid', gap: 4, marginTop: 12 }}>Confirme sua senha<input type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} /></label><button type="submit" className="pr" disabled={busy || !editable || reason.trim().length < 10 || !password} style={{ marginTop: 12 }}>Ativar nova versão autenticada</button>
    </form>}
    <p role="status">{message}</p>
    <Catalogos editable={editable} />
  </section>;
}
export function Catalogos({editable}:{editable:boolean}): ReactElement {
  const [catalogs, setCatalogs] = useState<CatalogItem[]>([]);
  const [catalog, setCatalog] = useState<Omit<CatalogItem, 'id' | 'revision'> & { id?: string; revision?: number }>(emptyCatalog);
  const [catalogError, setCatalogError] = useState(''); const [catalogBusy, setCatalogBusy] = useState(false);
  const loadCatalogs = async () => {
    const api = window.adtisApiReal;
    if (!api) throw new Error('Sessão autenticada indisponível para consultar catálogos.');
    return (await api.request<{ items: CatalogItem[] }>('/api/disec/catalogs')).items ?? [];
  };
  useEffect(() => { void loadCatalogs().then(setCatalogs).catch((e: Error) => setCatalogError(e.message)); }, []);
  return <section className="card" style={{padding:16}}>
    <h4>Catálogos reais · âncoras e personas</h4><p>Notas altas de B2 e B4 dependem de referências ativas com nome e área.</p>{catalogError && <p role="alert">{catalogError}</p>}
    {catalogs.length ? <ul>{catalogs.map(c => <li key={c.id}><b>{c.name}</b> · {c.kind === 'anchor' ? 'Âncora' : 'Persona'} · {c.area} · {c.active ? 'Ativa' : 'Inativa'} {editable && <button type="button" disabled={catalogBusy} onClick={() => setCatalog(c)}>Editar {c.name}</button>}<p>{c.description}</p></li>)}</ul> : <p>Nenhuma referência cadastrada disponível.</p>}
    {editable && <form onSubmit={async e => { e.preventDefault(); if (catalogBusy) return; const api = window.adtisApiReal; if (!api) { setCatalogError('Sessão autenticada indisponível.'); return; } setCatalogBusy(true); setCatalogError(''); try { await api.request('/api/disec/catalogs', { method: 'POST', body: catalog }); setCatalog(emptyCatalog); setCatalogs(await loadCatalogs()); } catch (err) { setCatalogError((err as Error).message); } finally { setCatalogBusy(false); } }}>
      <fieldset disabled={catalogBusy} style={{ display: 'grid', gap: 10, border: '1px solid #dbe7e2', borderRadius: 10, padding: 16 }}><legend>{catalog.id ? 'Editar referência' : 'Cadastrar referência real'}</legend>
        <label>Tipo<select value={catalog.kind} onChange={e => setCatalog({ ...catalog, kind: e.target.value as CatalogItem['kind'] })}><option value="anchor">Âncora / demanda</option><option value="persona">Persona</option></select></label>
        <label>Nome<input required minLength={2} maxLength={160} value={catalog.name} onChange={e => setCatalog({ ...catalog, name: e.target.value })} /></label><label>Área<input required minLength={2} maxLength={120} value={catalog.area} onChange={e => setCatalog({ ...catalog, area: e.target.value })} /></label><label>Descrição verificável<textarea required minLength={10} maxLength={4000} rows={3} value={catalog.description} onChange={e => setCatalog({ ...catalog, description: e.target.value })} /></label><label style={{ display: 'flex', gap: 8 }}><input type="checkbox" checked={catalog.active} onChange={e => setCatalog({ ...catalog, active: e.target.checked })} />Referência ativa</label><div><button type="submit" className="pr">Salvar referência</button>{catalog.id && <button type="button" onClick={() => setCatalog(emptyCatalog)}>Cancelar edição</button>}</div>
      </fieldset>
    </form>}
  </section>;
}
