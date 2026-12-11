/**
 * E-mail Global (Superadmin): comunicado institucional para um público de contas ativas.
 * Envia pela fila institucional de e-mails (db/078 + db/101): o servidor reconfere superadmin.manage e a senha
 * recente, cria um item por destinatário (sem duplicar) e o worker entrega pelo provedor configurado,
 * respeitando quem desligou o e-mail da categoria Administração. Layout padrão ADTIS (.dg5).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { adminRequest, reauthenticate } from '../admin/shared';
import { analyticsFetch } from '../../utils/apiClient';
import { dataHora } from '../usuarios/perfis';
import '../diagnosis/painel/diagnostico.css';
import '../usuarios/usuarios.css';

type Publico = 'ALL' | 'INTERNAL' | 'SUPERADMIN' | 'ANALISTA' | 'ENTERPRISE';
const PUBLICOS: Array<{ id: Publico; nome: string; desc: string }> = [
  { id: 'ALL', nome: 'Todas as contas', desc: 'Equipe interna e empresas' },
  { id: 'INTERNAL', nome: 'Equipe interna', desc: 'Superadmins, analistas e leitura' },
  { id: 'SUPERADMIN', nome: 'Superadmins', desc: 'Somente administradores' },
  { id: 'ANALISTA', nome: 'Analistas', desc: 'Quem opera a Central' },
  { id: 'ENTERPRISE', nome: 'Empresas', desc: 'Gestores e colaboradores' },
];
const nomePublico = (id: string) => PUBLICOS.find((p) => p.id === id)?.nome || id;
const MAX_ASSUNTO = 120;
const MAX_TEXTO = 5000;

type Comunicado = { id: string; subject: string; body: string; audience: Publico; recipients: number; created_at: string; created_by: string; states: Record<string, number> };
const GRUPOS: Array<{ rotulo: string; estados: string[]; cor: string }> = [
  { rotulo: 'Entregues', estados: ['DELIVERED', 'ACCEPTED'], cor: '#2F9B83' },
  { rotulo: 'Na fila', estados: ['QUEUED', 'SENDING', 'DEFERRED'], cor: '#7FD4BD' },
  { rotulo: 'Não entregues', estados: ['BOUNCED', 'COMPLAINED', 'FAILED', 'EXPIRED', 'SUPPRESSED'], cor: '#E5484D' },
];

export default function EmailGlobalPage({ session }: { session: any }) {
  void session;
  const [publico, setPublico] = useState<Publico>('INTERNAL');
  const [assunto, setAssunto] = useState('');
  const [texto, setTexto] = useState('');
  const [contagens, setContagens] = useState<Partial<Record<Publico, number>>>({});
  const [historico, setHistorico] = useState<Comunicado[] | null>(null);
  const [erro, setErro] = useState('');
  const [confirmar, setConfirmar] = useState(false);
  const [atualizadoEm, setAtualizadoEm] = useState<Date | null>(null);
  const [toasts, setToasts] = useState<Array<{ id: number; texto: string; erro: boolean }>>([]);
  const seq = useRef(0);

  const avisar = useCallback((t: string, e = false) => {
    const id = ++seq.current;
    setToasts((x) => [...x, { id, texto: t, erro: e }]);
    window.setTimeout(() => setToasts((x) => x.filter((y) => y.id !== id)), 4200);
  }, []);

  const carregar = useCallback(async (signal?: AbortSignal) => {
    setErro('');
    try {
      const [hist, ...cont] = await Promise.all([
        adminRequest('/api/communication/broadcasts', undefined, signal),
        ...PUBLICOS.map((p) => adminRequest('/api/communication/broadcasts/audience?audience=' + p.id, undefined, signal)),
      ]);
      if (signal?.aborted) return;
      setHistorico(Array.isArray(hist?.items) ? hist.items : []);
      setContagens(Object.fromEntries(PUBLICOS.map((p, i) => [p.id, Number(cont[i]?.recipients) || 0])));
      setAtualizadoEm(new Date());
    } catch (e: any) {
      if (!signal?.aborted && e?.name !== 'AbortError') setErro(e?.message || 'Não foi possível consultar os comunicados.');
    }
  }, []);
  useEffect(() => {
    const ctrl = new AbortController();
    void carregar(ctrl.signal);
    return () => ctrl.abort();
  }, [carregar]);

  const a = assunto.trim(), t = texto.trim();
  const problemas = [
    a.length < 4 && 'Assunto com pelo menos 4 caracteres.',
    a.length > MAX_ASSUNTO && `Assunto com até ${MAX_ASSUNTO} caracteres.`,
    t.length < 10 && 'Mensagem com pelo menos 10 caracteres.',
    t.length > MAX_TEXTO && `Mensagem com até ${MAX_TEXTO} caracteres.`,
    contagens[publico] === 0 && 'O público escolhido não tem destinatários.',
  ].filter(Boolean) as string[];
  const paragrafos = useMemo(() => t.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean), [t]);

  return (
    <main className="dg5 us5" data-dashboard="comunicados">
      <div className="wrap">
        <header className="hdr solo">
          <div className="hdr-top">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}>
              <span className="eyebrow">SUPERADMIN · COMUNICAÇÃO INSTITUCIONAL</span>
              <h1>E-mail Global</h1>
              <p>Envie um comunicado institucional por e-mail para toda a rede ou para um perfil. Cada pessoa recebe uma única mensagem.</p>
            </div>
            <div className="hdr-actions">
              <span className="status" role="status"><span className="sq" />{atualizadoEm ? `Fila institucional · ${atualizadoEm.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : 'Fila institucional'}</span>
              <button type="button" className="hbtn" onClick={() => void carregar()}>Atualizar</button>
            </div>
          </div>
        </header>

        {erro && <div className="notice err" role="alert">{erro}</div>}

        <div className="em-g">
          <section className="card" aria-labelledby="em-novo">
            <div><h2 id="em-novo">Novo comunicado</h2><p className="sub">Texto simples: o servidor monta o e-mail no modelo ADTIS e não aceita HTML nem anexos.</p></div>
            <div>
              <h3 className="us-h3">Público</h3>
              <div className="em-aud" role="group" aria-label="Público do comunicado">
                {PUBLICOS.map((p) => (
                  <button key={p.id} type="button" aria-pressed={publico === p.id} data-publico={p.id} onClick={() => setPublico(p.id)}>
                    <b>{p.nome}</b><small>{p.desc}</small>
                    <span className="em-cnt">{contagens[p.id] === undefined ? '…' : `${contagens[p.id]} ${contagens[p.id] === 1 ? 'destinatário' : 'destinatários'}`}</span>
                  </button>
                ))}
              </div>
            </div>
            <label className="f" htmlFor="em-assunto">Assunto
              <input id="em-assunto" className="in" maxLength={MAX_ASSUNTO + 20} value={assunto} placeholder="Ex.: Novo ciclo de avaliação DISEC" onChange={(e) => setAssunto(e.target.value.replace(/[\r\n]/g, ' '))} />
              <span className="em-cc"><span>Aparece como “{a || 'Assunto'} · ADTIS”.</span><span>{a.length}/{MAX_ASSUNTO}</span></span>
            </label>
            <label className="f" htmlFor="em-texto">Mensagem
              <textarea id="em-texto" className="in" rows={10} value={texto} placeholder={'Olá,\n\nEscreva o comunicado. Deixe uma linha em branco entre parágrafos.'} onChange={(e) => setTexto(e.target.value)} />
              <span className="em-cc"><span>Linhas em branco separam parágrafos.</span><span>{t.length}/{MAX_TEXTO}</span></span>
            </label>
            {problemas.length > 0 && (a || t) && <div className="notice warn">{problemas[0]}</div>}
            <div className="between">
              <span className="sub">Quem desligou o e-mail da categoria Administração nas preferências não recebe.</span>
              <button type="button" className="btn pri" data-enviar-comunicado disabled={problemas.length > 0} onClick={() => setConfirmar(true)}>Revisar e enviar</button>
            </div>
          </section>

          <section className="card" aria-labelledby="em-prev">
            <div><h2 id="em-prev">Prévia do e-mail</h2><p className="sub">Como a pessoa verá a mensagem na caixa de entrada.</p></div>
            <div className="em-prev">
              <div className="em-mail" data-previa>
                <p className="b">ADTIS</p>
                <h4>{a || 'Assunto do comunicado'}</h4>
                {(paragrafos.length ? paragrafos : ['O texto do comunicado aparece aqui.']).map((p, i) => <p key={i}>{p}</p>)}
                <span className="cta">Acessar a plataforma</span>
                <p className="ft" style={{ marginTop: 12 }}>Comunicado enviado pela administração da rede ADTIS. Para deixar de receber comunicados, desligue o e-mail da categoria Administração nas preferências.</p>
              </div>
            </div>
          </section>
        </div>

        <section className="card" aria-labelledby="em-hist">
          <div className="between">
            <div><h2 id="em-hist">Comunicados enviados</h2><p className="sub">Últimos 50 comunicados, com a situação da entrega por destinatário.</p></div>
          </div>
          {historico === null ? <div className="empty">Consultando comunicados…</div> : !historico.length ? <div className="empty">Nenhum comunicado enviado ainda.</div> : (
            <ul className="em-hist">
              {historico.map((c) => {
                const total = Math.max(1, Object.values(c.states || {}).reduce((s, n) => s + n, 0));
                const soma = (es: string[]) => es.reduce((s, e) => s + (c.states?.[e] || 0), 0);
                return (
                  <li key={c.id} data-comunicado={c.id}>
                    <div className="between"><b>{c.subject}</b><span className="chip">{nomePublico(c.audience)}</span></div>
                    <span className="sub" style={{ margin: 0 }}>{dataHora(c.created_at)} · por {c.created_by} · {c.recipients} {c.recipients === 1 ? 'destinatário' : 'destinatários'}</span>
                    <div className="em-bar" aria-hidden="true">{GRUPOS.map((g) => <i key={g.rotulo} style={{ width: `${(soma(g.estados) / total) * 100}%`, background: g.cor }} />)}</div>
                    <div className="row">{GRUPOS.map((g) => <span key={g.rotulo} className="chip"><span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 2, background: g.cor, marginRight: 6 }} />{g.rotulo}: {soma(g.estados)}</span>)}</div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {confirmar && (
        <ConfirmarEnvio
          publico={publico} assunto={a} texto={t} destinatarios={contagens[publico] ?? 0}
          fechar={() => setConfirmar(false)}
          enviado={(n) => { setConfirmar(false); setAssunto(''); setTexto(''); avisar(`Comunicado enfileirado para ${n} ${n === 1 ? 'destinatário' : 'destinatários'}.`); void carregar(); }}
        />
      )}
      <div className="toasts" aria-live="polite">
        {toasts.map((x) => <div key={x.id} className={`toast${x.erro ? ' err' : ''}`}>{x.texto}</div>)}
      </div>
    </main>
  );
}

function ConfirmarEnvio({ publico, assunto, texto, destinatarios, fechar, enviado }: { publico: Publico; assunto: string; texto: string; destinatarios: number; fechar: () => void; enviado: (n: number) => void }) {
  const [senha, setSenha] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const painel = useRef<HTMLDivElement>(null);
  const chave = useRef(crypto.randomUUID());
  useEffect(() => { painel.current?.focus(); }, []);
  const enviar = async () => {
    setOcupado(true);
    setErro('');
    try {
      await reauthenticate(senha);
      // Mesma chave em novas tentativas: um clique repetido nunca duplica o comunicado.
      const r = await analyticsFetch('/api/communication/broadcasts', {
        method: 'POST',
        headers: { 'Idempotency-Key': chave.current },
        body: JSON.stringify({ subject: assunto, body: texto, audience: publico }),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok) throw new Error(d?.detail || d?.message || 'Não foi possível enviar o comunicado.');
      enviado(Number(d?.recipients) || 0);
    } catch (e: any) {
      setErro(e?.message || 'Erro de rede ao enviar.');
    } finally {
      setSenha('');
      setOcupado(false);
    }
  };
  return (
    <div className="dg-modal">
      <div className="ov" onMouseDown={(e) => e.target === e.currentTarget && !ocupado && fechar()}>
        <div className="ov-panel" role="dialog" aria-modal="true" aria-label="Confirmar envio do comunicado" ref={painel} tabIndex={-1} style={{ width: 'min(600px, 100%)', marginTop: '10vh' }} onKeyDown={(e) => e.key === 'Escape' && !ocupado && fechar()}>
          <header className="ov-head">
            <div>
              <span className="eyebrow">CONFIRMAR ENVIO</span>
              <h2 style={{ fontSize: 22, margin: '4px 0 0' }}>Enviar para {destinatarios} {destinatarios === 1 ? 'pessoa' : 'pessoas'}?</h2>
              <div className="sub">Público: {nomePublico(publico)} · Assunto: “{assunto}”</div>
            </div>
          </header>
          <div className="ov-body">
            <div className="notice warn" style={{ margin: 0 }}>Depois de enfileirado, o comunicado não pode ser cancelado. A entrega depende do serviço de e-mail configurado no servidor.</div>
            <label className="f" htmlFor="em-senha">Confirme sua senha
              <input id="em-senha" className="in" type="password" autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && senha && !ocupado && void enviar()} />
            </label>
            {erro && <div className="notice err" role="alert" style={{ margin: 0 }}>{erro}</div>}
          </div>
          <footer className="ov-foot">
            <span className="sub">Ação registrada na auditoria de segurança.</span>
            <div className="row">
              <button type="button" className="btn" disabled={ocupado} onClick={fechar}>Cancelar</button>
              <button type="button" className="btn pri" data-confirmar-envio disabled={!senha || ocupado} onClick={() => void enviar()}>{ocupado ? 'Enviando…' : 'Enviar comunicado'}</button>
            </div>
          </footer>
        </div>
      </div>
    </div>
  );
}
