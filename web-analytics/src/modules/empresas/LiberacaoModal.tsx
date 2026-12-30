/**
 * Conferência e decisão de um pedido de cadastro (liberação). Usa apenas as ações reais do servidor:
 *  POST /api/identity/registrations/{id}/review       {decision, revision, reason}
 *  POST /api/identity/registrations/{id}/complements  {revision, message}
 * Antes de qualquer decisão a senha é reconfirmada (/api/auth/reauthenticate, com MFA se exigido).
 */
import { useEffect, useRef, useState } from 'react';
import { reauthenticate } from '../admin/shared';
import { iniciais, lerJson, telefone } from '../diagnosis/painel/formato';
import { CADASTRO, COR_CADASTRO, dataCurta, decidivel as podeDecidir, type Cadastro } from './jornada';

type Decisao = 'APPROVED' | 'REJECTED' | 'COMPLEMENT';
const MIN: Record<Decisao, number> = { APPROVED: 8, REJECTED: 8, COMPLEMENT: 12 };
const TITULO: Record<Decisao, string> = { APPROVED: 'Liberar cadastro', REJECTED: 'Recusar cadastro', COMPLEMENT: 'Pedir complemento' };

export function LiberacaoModal({ api, cadastro: c, podeLiberar, fechar, concluido }: {
  api: (path: string, init?: RequestInit) => Promise<Response>;
  cadastro: Cadastro;
  podeLiberar: boolean;
  fechar: () => void;
  concluido: (texto: string) => void;
}) {
  const [decisao, setDecisao] = useState<Decisao>('APPROVED');
  const [texto, setTexto] = useState('');
  const [senha, setSenha] = useState('');
  const [ok, setOk] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<{ t: string; erro?: boolean } | null>(null);
  const painel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    painel.current?.focus();
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !ocupado) fechar(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [fechar, ocupado]);

  const p = c.declaredProfile || {};
  const ev = c.emailVerification || {};
  const nome = c.full_name || c.login;
  const decidivel = podeLiberar && podeDecidir(c);
  const podeComplemento = decidivel && c.canRequestComplement !== false;
  const min = MIN[decisao];
  const pronto = decidivel && texto.trim().length >= min && senha.length > 0 && ok && !ocupado;

  const enviar = async () => {
    if (!pronto) return;
    setOcupado(true); setAviso(null);
    try {
      await reauthenticate(senha);
      const revisao = Number(c.revision ?? 0);
      const r = decisao === 'COMPLEMENT'
        ? await api(`/api/identity/registrations/${encodeURIComponent(c.id)}/complements`, {
          method: 'POST', headers: { 'Idempotency-Key': crypto.randomUUID() },
          body: JSON.stringify({ revision: revisao, message: texto.trim() }),
        })
        : await api(`/api/identity/registrations/${encodeURIComponent(c.id)}/review`, {
          method: 'POST', headers: { 'Idempotency-Key': crypto.randomUUID() },
          body: JSON.stringify({ decision: decisao, revision: revisao, reason: texto.trim() }),
        });
      const d = await lerJson(r);
      if (!r.ok) { setAviso({ t: d?.detail || d?.message || 'O servidor não aceitou a decisão. Atualize o painel e tente de novo.', erro: true }); return; }
      concluido(decisao === 'APPROVED' ? `Cadastro de ${nome} liberado.` : decisao === 'REJECTED' ? `Cadastro de ${nome} recusado.` : `Complemento pedido a ${nome}.`);
    } catch (e: any) {
      setAviso({ t: e?.message || 'Não foi possível confirmar a senha.', erro: true });
    } finally { setSenha(''); setOcupado(false); }
  };

  const dado = (k: string, v: React.ReactNode) => <div className="dx-kv"><span>{k}</span><b>{v || '—'}</b></div>;
  const cor = COR_CADASTRO[c.state] ?? '#60756F';

  return (
    <div className="dg-modal">
      <div className="ov" onMouseDown={(e) => { if (e.target === e.currentTarget && !ocupado) fechar(); }}>
        <div className="ov-panel dx-modal" role="dialog" aria-modal="true" aria-labelledby="dxTitle" ref={painel} tabIndex={-1}>
          <header className="ov-head">
            <div className="row" style={{ gap: 14, alignItems: 'center' }}>
              <span className="av" style={{ width: 52, height: 52, fontSize: 18 }}>{iniciais(nome)}</span>
              <div>
                <span className="eyebrow">LIBERAÇÃO DE CADASTRO</span>
                <h2 id="dxTitle" style={{ fontSize: 22, marginTop: 2 }}>{nome}</h2>
                <div className="sub">{[c.login, p.organization].filter(Boolean).join(' · ')}</div>
              </div>
            </div>
            <div className="row">
              <span className="tag" style={{ background: '#fff', color: cor }}>{CADASTRO[c.state] ?? c.state}</span>
              <button type="button" className="btn" onClick={fechar} disabled={ocupado}>Fechar</button>
            </div>
          </header>
          <div className="ov-body">
            <div className="g2">
              <section className="blk">
                <h3>Dados declarados</h3>
                {dado('Nome completo', c.full_name)}
                {dado('E-mail', c.login)}
                {dado('Telefone', telefone(p.phone))}
                {dado('Organização', p.organization)}
                {dado('Finalidade', p.purpose)}
              </section>
              <section className="blk">
                <h3>Pedido</h3>
                {dado('Protocolo', c.protocol)}
                {dado('Origem', c.source === 'CAPTURE' ? 'Captação (link de publicação)' : 'Pedido direto')}
                {dado('Pedido em', dataCurta(c.requested_at))}
                {dado('E-mail confirmado', ev.verifiedAt || c.verified_at ? dataCurta(ev.verifiedAt || c.verified_at) : 'Ainda não')}
                {c.reviewed_at && dado('Decidido em', `${dataCurta(c.reviewed_at)}${c.reviewed_by ? ` por ${c.reviewed_by}` : ''}`)}
                {c.reason && dado('Justificativa registrada', c.reason)}
              </section>
            </div>

            {(c.complements || []).length > 0 && (
              <section className="blk">
                <h3>Complementos</h3>
                {(c.complements || []).map((x) => (
                  <div key={x.id} className="dx-comp">
                    <div><b>Pedido em {dataCurta(x.requestedAt)}:</b> {x.message}</div>
                    {x.response ? <div className="mut">Resposta em {dataCurta(x.respondedAt)}: {x.response}</div>
                      : x.cancelledAt ? <div className="mut">Cancelado em {dataCurta(x.cancelledAt)}</div>
                        : <div className="mut">Aguardando resposta do solicitante.</div>}
                  </div>
                ))}
              </section>
            )}

            {decidivel ? (
              <section className="confirm" aria-labelledby="dxDec">
                <div className="cf-head"><span className="cf-ic">✓</span><div>
                  <h3 id="dxDec">Decisão da equipe</h3>
                  <p>A decisão fica registrada no histórico do pedido com a sua justificativa (revisão {String(c.revision ?? '—')}).</p>
                </div></div>
                <div className="cf-body">
                  <div className="row" role="radiogroup" aria-label="Decisão">
                    {(['APPROVED', 'REJECTED', 'COMPLEMENT'] as Decisao[]).filter((d) => d !== 'COMPLEMENT' || podeComplemento).map((d) => (
                      <button key={d} type="button" role="radio" aria-checked={decisao === d} className="chipb" aria-pressed={decisao === d} disabled={ocupado} onClick={() => { setDecisao(d); setOk(false); }}>{TITULO[d]}</button>
                    ))}
                  </div>
                  <label className="f">{decisao === 'COMPLEMENT' ? 'Mensagem ao solicitante' : 'Justificativa'} <span className="mut" style={{ fontWeight: 400 }}>(mínimo de {min} caracteres)</span>
                    <textarea className="in" rows={3} maxLength={decisao === 'COMPLEMENT' ? 2000 : 500} value={texto} disabled={ocupado} onChange={(e) => setTexto(e.target.value)}
                      placeholder={decisao === 'APPROVED' ? 'Ex.: Dados conferidos com a instituição; acesso liberado.' : decisao === 'REJECTED' ? 'Ex.: Organização não faz parte da chamada.' : 'Ex.: Envie o CNPJ da organização e o cargo do responsável.'} />
                  </label>
                  <div className="cf-cnt" style={{ color: texto.trim().length >= min ? '#047857' : '#B45309' }}>{texto.trim().length} de {min} caracteres mínimos</div>
                  <label className="f">Confirme sua senha<input className="in" type="password" autoComplete="current-password" value={senha} disabled={ocupado} onChange={(e) => setSenha(e.target.value)} /></label>
                  <label className={`cf-ck${ok ? ' on' : ''}`}><input type="checkbox" checked={ok} disabled={ocupado} onChange={(e) => setOk(e.target.checked)} />
                    <span><b>Confirmo a decisão.</b> Conferi os dados declarados {decisao === 'APPROVED' ? 'e autorizo o acesso desta pessoa ao sistema.' : decisao === 'REJECTED' ? 'e o pedido será encerrado.' : 'e o solicitante receberá o pedido de complemento.'}</span>
                  </label>
                  <div className="cf-act">
                    <span style={aviso?.erro ? { color: '#A34444' } : undefined} role={aviso?.erro ? 'alert' : undefined}>{aviso?.t ?? (pronto ? 'Tudo certo.' : 'Escreva a justificativa, confirme a senha e marque a confirmação.')}</span>
                    <button type="button" className={`btn-lead big${decisao === 'REJECTED' ? ' dx-neg' : ''}`} disabled={!pronto} onClick={() => void enviar()}>{ocupado ? 'Enviando…' : `${TITULO[decisao]} →`}</button>
                  </div>
                </div>
              </section>
            ) : (
              <div className="note b" role="status">
                {c.state === 'COMPLEMENT_REQUIRED' ? 'Complemento solicitado: a decisão fica disponível quando o solicitante responder.' : podeDecidir(c) ? 'Sua sessão pode consultar este pedido, mas não decidir liberações.' : c.state === 'EMAIL_PENDING' ? 'O solicitante ainda não confirmou o e-mail; a liberação fica disponível depois disso.' : 'Pedido já decidido.'}
              </div>
            )}
          </div>
          <footer className="ov-foot">
            <button type="button" className="btn ghost" onClick={fechar} disabled={ocupado}>Voltar</button>
          </footer>
        </div>
      </div>
    </div>
  );
}
