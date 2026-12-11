/**
 * Apagar um lead do Diagnóstico Empresarial (POST /api/filho/delete-lead). Só o Superadmin; exige o nome
 * exato da organização, o motivo e a senha (a permissão é crítica). Usa a mesma exclusão do formulário:
 * o diagnóstico e a oportunidade saem do sistema e o navegador da pessoa recomeça com um novo registro.
 * Uma empresa já encaminhada ao sistema não é apagada aqui (remova-a pelo Painel de Empresas).
 */
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { reauthenticate } from '../../admin/shared';
import type { ContextoDiag } from './contexto';

const VERMELHO = '#b42318';
const MIN_MOTIVO = 8;
const campo: CSSProperties = { border: '1px solid #d6e3de', borderRadius: 10, padding: '10px 12px', fontSize: 15, width: '100%', fontFamily: 'inherit', background: '#fff', boxSizing: 'border-box' };
const rotulo: CSSProperties = { display: 'block', fontWeight: 700, fontSize: 14, margin: '14px 0 6px', color: '#1f3d37' };

export const podeApagarLead = (c: ContextoDiag) => c.can('superadmin.manage');

/** Ícone de lixeira para o card (irmão do botão do card, nunca dentro dele). */
export function BotaoApagarLead({ nome, aoClicar, style, className }: { nome: string; aoClicar: () => void; style?: CSSProperties; className?: string }) {
  return (
    <button
      type="button"
      data-apagar-lead={nome}
      className={className}
      title="Apagar lead"
      aria-label={`Apagar lead ${nome}`}
      onClick={aoClicar}
      style={{ width: 34, height: 34, display: 'grid', placeItems: 'center', borderRadius: 10, border: '1px solid #f1c9c4', background: '#fff', color: VERMELHO, cursor: 'pointer', ...style }}
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6" />
      </svg>
    </button>
  );
}

export function ApagarLead({ c, alvo, fechar }: { c: ContextoDiag; alvo: { instancia: string; id: string; nome: string; convertida: boolean }; fechar: () => void }) {
  const [motivo, setMotivo] = useState('');
  const [nome, setNome] = useState('');
  const [senha, setSenha] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const painel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    painel.current?.focus();
  }, []);
  const ok = nome === alvo.nome && motivo.trim().length >= MIN_MOTIVO && senha.length > 0 && !ocupado;

  const apagar = async () => {
    setOcupado(true);
    setErro('');
    try {
      await reauthenticate(senha);
      const r = await c.api('/api/filho/delete-lead', {
        method: 'POST',
        headers: { 'Idempotency-Key': crypto.randomUUID() },
        body: JSON.stringify({ instanceId: alvo.instancia, personId: alvo.id, confirmation: nome, reason: motivo.trim() }),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok) throw new Error(d?.detail || d?.message || 'Não foi possível apagar o lead.');
      c.avisar(`Lead ${alvo.nome} apagado.`);
      c.recarregar();
      fechar();
    } catch (e) {
      setErro((e instanceof Error && e.message) || 'Erro de rede ao apagar.');
    } finally {
      setSenha('');
      setOcupado(false);
    }
  };

  return (
    <div className="dg-modal">
      <div className="ov" onMouseDown={(e) => e.target === e.currentTarget && !ocupado && fechar()}>
        <div
          className="ov-panel"
          role="dialog"
          aria-modal="true"
          aria-label={`Apagar lead ${alvo.nome}`}
          ref={painel}
          tabIndex={-1}
          style={{ width: 'min(620px, 100%)', marginTop: '8vh' }}
          onKeyDown={(e) => e.key === 'Escape' && !ocupado && fechar()}
        >
          <header className="ov-head">
            <div>
              <span className="eyebrow" style={{ color: VERMELHO }}>APAGAR LEAD</span>
              <h2 style={{ fontSize: 22, marginTop: 2 }}>Apagar {alvo.nome}?</h2>
              <div className="sub">O diagnóstico, as respostas e a oportunidade saem do sistema. Não há como restaurar.</div>
            </div>
          </header>
          <div className="ov-body">
            {alvo.convertida && (
              <div className="notice" style={{ margin: 0 }}>
                Esta organização já foi encaminhada ao sistema. Apagar o lead não remove a empresa criada: para isso, use o Painel de Empresas.
              </div>
            )}
            <div>
              <label style={{ ...rotulo, marginTop: 0 }} htmlFor="al-motivo">Motivo</label>
              <textarea id="al-motivo" rows={2} style={campo} value={motivo} placeholder={`Por que apagar? (mín. ${MIN_MOTIVO} caracteres)`} onChange={(e) => setMotivo(e.target.value)} />
              <label style={rotulo} htmlFor="al-nome">
                Digite o nome da organização para confirmar: <b style={{ userSelect: 'all' }}>{alvo.nome}</b>
              </label>
              <input id="al-nome" style={campo} autoComplete="off" value={nome} onChange={(e) => setNome(e.target.value)} />
              <label style={rotulo} htmlFor="al-senha">Confirme sua senha</label>
              <input id="al-senha" type="password" style={campo} autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} />
            </div>
            {erro && <div className="notice err" role="alert" style={{ margin: 0 }}>{erro}</div>}
          </div>
          <footer className="ov-foot">
            <span className="sub">Esta ação não pode ser desfeita.</span>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="btn" disabled={ocupado} onClick={fechar}>Cancelar</button>
              <button type="button" className="btn" data-confirmar-apagar-lead disabled={!ok} style={{ background: VERMELHO, borderColor: VERMELHO, color: '#fff', opacity: ok ? 1 : 0.5 }} onClick={() => void apagar()}>
                {ocupado ? 'Apagando…' : 'Apagar lead'}
              </button>
            </div>
          </footer>
        </div>
      </div>
    </div>
  );
}
