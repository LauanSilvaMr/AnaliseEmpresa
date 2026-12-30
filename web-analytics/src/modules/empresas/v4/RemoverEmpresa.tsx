/**
 * Remover empresa pelo Painel de Empresas, com as rotas oficiais de retenção (as mesmas da Central):
 *  - Arquivar (POST /api/startups/{id}/archive): restaurável; vai ao Baú após 30 dias;
 *  - Mover para a Lixeira (POST …/delete): restaurável por 15 dias;
 *  - Apagar definitivamente: Lixeira e em seguida POST …/permanent-delete (senha recente, frase de confirmação).
 * Restaurar fica em "Arquivadas e Lixeira", na Central de Análises.
 */
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { reauthenticate } from '../../admin/shared';
import { lerJson } from '../../diagnosis/painel/formato';

type Api = (path: string, init?: RequestInit) => Promise<Response>;
type Acao = 'arquivar' | 'lixeira' | 'apagar';
const VERMELHO = '#b42318';
const FRASE = 'EXCLUIR DEFINITIVAMENTE';
const MIN_MOTIVO = 8;
const campo: CSSProperties = { border: '1px solid #d6e3de', borderRadius: 10, padding: '10px 12px', fontSize: 15, width: '100%', fontFamily: 'inherit', background: '#fff', boxSizing: 'border-box' };
const rotulo: CSSProperties = { display: 'block', fontWeight: 700, fontSize: 14, margin: '14px 0 6px', color: '#1f3d37' };
const OPCOES: ReadonlyArray<{ id: Acao; titulo: string; texto: string }> = [
  { id: 'arquivar', titulo: 'Arquivar', texto: 'Sai da lista e da Central. Pode ser restaurada; depois de 30 dias vai para o Baú.' },
  { id: 'lixeira', titulo: 'Mover para a Lixeira', texto: 'Pode ser restaurada por 15 dias; depois vai para o Baú, só para consulta.' },
  { id: 'apagar', titulo: 'Apagar definitivamente', texto: 'Apaga a empresa, a análise e os registros dela. Não há como restaurar.' },
];

export interface AlvoRemover {
  id: string;
  nome: string;
  revisao: number;
}

export const podeRemoverEmpresa = (pode: (p: string) => boolean) => pode('retention.archive') || pode('retention.delete');

export function BotaoRemoverEmpresa({ nome, aoClicar }: { nome: string; aoClicar: () => void }) {
  return (
    <button type="button" className="btn" data-remover-empresa={nome} title="Remover ou apagar empresa" aria-label={`Remover ${nome}`} onClick={aoClicar} style={{ color: VERMELHO, padding: '0 12px' }}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6" />
      </svg>
    </button>
  );
}

export function ModalRemoverEmpresa({ api, alvo, pode, fechar, concluido }: { api: Api; alvo: AlvoRemover; pode: (p: string) => boolean; fechar: () => void; concluido: (texto: string) => void }) {
  const disponiveis = OPCOES.filter((o) => (o.id === 'arquivar' ? pode('retention.archive') : o.id === 'lixeira' ? pode('retention.delete') : pode('retention.delete') && pode('retention.purge')));
  const [acao, setAcao] = useState<Acao>(disponiveis[0]?.id ?? 'arquivar');
  const [motivo, setMotivo] = useState('');
  const [nome, setNome] = useState('');
  const [frase, setFrase] = useState('');
  const [senha, setSenha] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const painel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    painel.current?.focus();
    const esc = (ev: KeyboardEvent) => { if (ev.key === 'Escape' && !ocupado) fechar(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [fechar, ocupado]);
  const definitiva = acao === 'apagar';
  const ok = !ocupado && nome === alvo.nome && motivo.trim().length >= MIN_MOTIVO && (!definitiva || (frase === FRASE && senha.length > 0));

  const enviar = async (rota: string, revisao: number, extra: Record<string, unknown> = {}) => {
    const r = await api(`/api/startups/${encodeURIComponent(alvo.id)}/${rota}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
      body: JSON.stringify({ confirmation: alvo.nome, reason: motivo.trim(), revision: revisao, ...extra }),
    });
    const d = await lerJson<{ detail?: string; message?: string; archiveRevision?: number }>(r);
    if (!r.ok) throw new Error(d?.detail || d?.message || `Não foi possível concluir (${r.status}).`);
    return d;
  };

  const confirmar = async () => {
    setOcupado(true);
    setErro('');
    let naLixeira = false;
    try {
      if (acao === 'arquivar') await enviar('archive', alvo.revisao);
      else if (acao === 'lixeira') await enviar('delete', alvo.revisao);
      else {
        await reauthenticate(senha);
        const d = await enviar('delete', alvo.revisao);
        naLixeira = true;
        await enviar('permanent-delete', Number(d?.archiveRevision), { permanentConfirmation: FRASE });
      }
      concluido(acao === 'arquivar' ? `${alvo.nome} foi arquivada` : acao === 'lixeira' ? `${alvo.nome} foi para a Lixeira` : `${alvo.nome} foi apagada`);
    } catch (e) {
      const msg = (e instanceof Error && e.message) || 'Erro de rede.';
      setErro(naLixeira ? `A empresa foi para a Lixeira, mas não foi apagada: ${msg}` : msg);
    } finally {
      setSenha('');
      setOcupado(false);
    }
  };

  return (
    <div className="ev4">
      <div className="mdl" onMouseDown={(ev) => { if (ev.target === ev.currentTarget && !ocupado) fechar(); }}>
        <div className="mc" role="dialog" aria-modal="true" aria-label={`Remover ${alvo.nome}`} ref={painel} tabIndex={-1} style={{ width: 'min(640px, 100%)' }}>
          <div className="mh"><small>REMOVER EMPRESA</small><h3>Remover {alvo.nome}?</h3></div>
          <div className="mb">
            {!disponiveis.length ? <p>Sua conta não tem permissão para remover empresas.</p> : (
              <>
                <div role="radiogroup" aria-label="O que fazer" style={{ display: 'grid', gap: 8 }}>
                  {disponiveis.map((o) => {
                    const on = acao === o.id, cor = o.id === 'apagar' ? VERMELHO : '#14574b';
                    return (
                      <label key={o.id} style={{ display: 'flex', gap: 12, alignItems: 'flex-start', padding: '12px 14px', borderRadius: 12, cursor: 'pointer', border: `1.5px solid ${on ? cor : '#d6e3de'}`, background: on ? (o.id === 'apagar' ? '#fef3f2' : '#eef6f2') : '#fff' }}>
                        <input type="radio" name="rm-empresa" checked={on} onChange={() => setAcao(o.id)} style={{ marginTop: 3, accentColor: cor }} />
                        <span><b style={{ color: o.id === 'apagar' ? VERMELHO : '#1f3d37' }}>{o.titulo}</b><span style={{ display: 'block', color: '#5f746d', fontSize: 13, marginTop: 4 }}>{o.texto}</span></span>
                      </label>
                    );
                  })}
                </div>
                <label style={rotulo} htmlFor="rme-motivo">Motivo</label>
                <textarea id="rme-motivo" rows={2} style={campo} value={motivo} placeholder={`Por que esta ação? (mín. ${MIN_MOTIVO} caracteres)`} onChange={(e) => setMotivo(e.target.value)} />
                <label style={rotulo} htmlFor="rme-nome">Digite o nome da empresa para confirmar: <b style={{ userSelect: 'all' }}>{alvo.nome}</b></label>
                <input id="rme-nome" style={campo} autoComplete="off" value={nome} onChange={(e) => setNome(e.target.value)} />
                {definitiva && (
                  <>
                    <label style={rotulo} htmlFor="rme-frase">Digite <b>{FRASE}</b></label>
                    <input id="rme-frase" style={campo} autoComplete="off" value={frase} onChange={(e) => setFrase(e.target.value)} />
                    <label style={rotulo} htmlFor="rme-senha">Confirme sua senha</label>
                    <input id="rme-senha" type="password" style={campo} autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} />
                  </>
                )}
                {erro && <div className="notice err" role="alert" style={{ marginTop: 14 }}>{erro}</div>}
              </>
            )}
          </div>
          <div className="mf">
            <button type="button" className="btn" disabled={ocupado} onClick={fechar}>Cancelar</button>
            <button type="button" className="btn dk" data-confirmar-remover-empresa disabled={!ok || !disponiveis.length} style={definitiva ? { background: VERMELHO, borderColor: VERMELHO } : undefined} onClick={() => void confirmar()}>
              {ocupado ? 'Aguarde…' : OPCOES.find((o) => o.id === acao)?.titulo}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
