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
import { Icone } from '../usuarios/icones';

type Publico = 'ALL' | 'INTERNAL' | 'SUPERADMIN' | 'ANALISTA' | 'ENTERPRISE';
const PUBLICOS: Array<{ id: Publico; nome: string; desc: string; icone: string }> = [
  { id: 'ALL', nome: 'Todas as contas', desc: 'Equipe interna e empresas', icone: 'todos' },
  { id: 'INTERNAL', nome: 'Equipe interna', desc: 'Superadmins, analistas e leitura', icone: 'interna' },
  { id: 'SUPERADMIN', nome: 'Superadmins', desc: 'Somente administradores', icone: 'escudo' },
  { id: 'ANALISTA', nome: 'Analistas', desc: 'Quem opera a Central', icone: 'analista' },
  { id: 'ENTERPRISE', nome: 'Empresas', desc: 'Gestores e colaboradores', icone: 'empresa' },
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
  const [aba, setAba] = useState<'novo' | 'historico'>('novo');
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
  const soma = (c: Comunicado, es: string[]) => es.reduce((n, e) => n + (c.states?.[e] || 0), 0);
  const resumo = useMemo(() => {
    const lista = historico || [];
    const total = lista.reduce((n, c) => n + Object.values(c.states || {}).reduce((x, y) => x + y, 0), 0);
    const entregues = lista.reduce((n, c) => n + soma(c, GRUPOS[0].estados), 0);
    const fila = lista.reduce((n, c) => n + soma(c, GRUPOS[1].estados), 0);
    const falhas = lista.reduce((n, c) => n + soma(c, GRUPOS[2].estados), 0);
    return { enviados: lista.length, alcance: lista.reduce((n, c) => n + (c.recipients || 0), 0), taxa: total ? Math.round((entregues / total) * 100) : null, fila, falhas };
  }, [historico]);
  const passo = (n: number, titulo: string, ok: boolean) => <h3 className={`em-step${ok ? ' ok' : ''}`}><span>{ok ? '✓' : n}</span>{titulo}</h3>;
  const qtd = contagens[publico];

  return (
    <main className="dg5 us5" data-dashboard="comunicados">
      <div className="wrap">
        <header className="hdr">
          <div className="hdr-top">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}>
              <span className="eyebrow">SUPERADMIN · COMUNICAÇÃO INSTITUCIONAL</span>
              <h1>E-mail Global</h1>
              <p>{aba === 'novo' ? 'Comunicado por e-mail para toda a rede ou para um perfil. Cada pessoa recebe uma única mensagem.' : 'Comunicados enviados e a situação da entrega de cada um, por destinatário.'}</p>
            </div>
            <div className="hdr-actions">
              <span className="status" role="status"><span className="sq" />{atualizadoEm ? `Fila institucional · ${atualizadoEm.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : 'Fila institucional'}</span>
              <button type="button" className="hbtn" onClick={() => void carregar()}>Atualizar</button>
            </div>
          </div>
          <nav className="tabs" role="tablist" aria-label="Seções do e-mail global">
            <button type="button" role="tab" id="em-tab-novo" aria-selected={aba === 'novo'} aria-controls="em-view" className="tab" onClick={() => setAba('novo')}>Novo comunicado</button>
            <button type="button" role="tab" id="em-tab-historico" aria-selected={aba === 'historico'} aria-controls="em-view" className="tab" onClick={() => setAba('historico')}>Histórico{historico && <span className="badge">{historico.length}</span>}</button>
          </nav>
        </header>

        {erro && <div className="notice err" role="alert">{erro}</div>}

        <div className="us-fk">
          <div className="us-fk-i"><span className="us-ki"><Icone nome="enviar" /></span><div><b>{resumo.enviados}</b><span>comunicados enviados</span></div></div>
          <div className="us-fk-i"><span className="us-ki"><Icone nome="alcance" /></span><div><b>{resumo.alcance}</b><span>destinatários alcançados</span></div></div>
          <div className="us-fk-i"><span className="us-ki"><Icone nome="ativa" /></span><div><b>{resumo.taxa === null ? '—' : `${resumo.taxa}%`}</b><span>taxa de entrega</span></div></div>
          <div className="us-fk-i"><span className={`us-ki${resumo.falhas ? ' r' : ''}`}><Icone nome="fila" /></span><div><b>{resumo.fila}</b><span>na fila{resumo.falhas ? ` · ${resumo.falhas} não entregues` : ''}</span></div></div>
        </div>

        <div id="em-view" role="tabpanel" aria-labelledby={`em-tab-${aba}`}>
          {aba === 'novo' ? (
            <div className="em-g">
              <section className="card em-comp" aria-labelledby="em-novo">
                <div><h2 id="em-novo">Novo comunicado</h2><p className="sub">Texto simples: o servidor monta o e-mail no modelo ADTIS e não aceita HTML nem anexos.</p></div>
                <div className="em-blk">
                  {passo(1, 'Escolha o público', qtd !== undefined && qtd > 0)}
                  <div className="em-aud" role="group" aria-label="Público do comunicado">
                    {PUBLICOS.map((p) => (
                      <button key={p.id} type="button" aria-pressed={publico === p.id} data-publico={p.id} onClick={() => setPublico(p.id)}>
                        <span className="em-aud-h"><span className="em-aud-ic"><Icone nome={p.icone} tamanho={17} /></span><b>{p.nome}</b></span>
                        <small>{p.desc}</small>
                        <span className="em-cnt">{contagens[p.id] === undefined ? '…' : `${contagens[p.id]} ${contagens[p.id] === 1 ? 'destinatário' : 'destinatários'}`}</span>
                      </button>
                    ))}
                  </div>
                </div>
                <div className="em-blk">
                  {passo(2, 'Escreva a mensagem', a.length >= 4 && t.length >= 10 && a.length <= MAX_ASSUNTO && t.length <= MAX_TEXTO)}
                  <label className="f" htmlFor="em-assunto">Assunto
                    <input id="em-assunto" className="in" maxLength={MAX_ASSUNTO + 20} value={assunto} placeholder="Ex.: Novo ciclo de avaliação DISEC" onChange={(e) => setAssunto(e.target.value.replace(/[\r\n]/g, ' '))} />
                    <span className="em-cc"><span>Aparece como “{a || 'Assunto'} · ADTIS”.</span><span className={a.length > MAX_ASSUNTO ? 'over' : ''}>{a.length}/{MAX_ASSUNTO}</span></span>
                  </label>
                  <label className="f" htmlFor="em-texto">Mensagem
                    <textarea id="em-texto" className="in" rows={11} value={texto} placeholder={'Olá,\n\nEscreva o comunicado. Deixe uma linha em branco entre parágrafos.'} onChange={(e) => setTexto(e.target.value)} />
                    <span className="em-cc"><span>Linhas em branco separam parágrafos.</span><span className={t.length > MAX_TEXTO ? 'over' : ''}>{t.length}/{MAX_TEXTO}</span></span>
                  </label>
                </div>
                {problemas.length > 0 && (a || t) && <div className="notice warn">{problemas[0]}</div>}
                <div className="em-send">
                  {passo(3, 'Revise e envie', false)}
                  <div className="between" style={{ alignItems: 'center' }}>
                    <span className="sub" style={{ margin: 0 }}>Quem desligou o e-mail da categoria Administração não recebe. O envio pede sua senha.</span>
                    <button type="button" className="btn pri em-go" data-enviar-comunicado disabled={problemas.length > 0} onClick={() => setConfirmar(true)}><Icone nome="enviar" tamanho={16} />Revisar e enviar</button>
                  </div>
                </div>
              </section>

              <section className="card em-pv" aria-labelledby="em-prev">
                <div><h2 id="em-prev">Prévia do e-mail</h2><p className="sub">Como a pessoa verá a mensagem na caixa de entrada.</p></div>
                <div className="em-client">
                  <div className="em-bar3" aria-hidden="true"><i /><i /><i /></div>
                  <dl className="em-meta">
                    <div><dt>De</dt><dd>ADTIS · Comunicado institucional</dd></div>
                    <div><dt>Para</dt><dd>{nomePublico(publico)} · {qtd === undefined ? '…' : `${qtd} ${qtd === 1 ? 'destinatário' : 'destinatários'}`}</dd></div>
                    <div><dt>Assunto</dt><dd><b>{a || 'Assunto do comunicado'} · ADTIS</b></dd></div>
                  </dl>
                  <div className="em-prev">
                    <div className="em-mail" data-previa>
                      <p className="b">ADTIS</p>
                      <h4>{a || 'Assunto do comunicado'}</h4>
                      {(paragrafos.length ? paragrafos : ['O texto do comunicado aparece aqui.']).map((p, i) => <p key={i}>{p}</p>)}
                      <span className="cta">Acessar a plataforma</span>
                      <p className="ft" style={{ marginTop: 12 }}>Comunicado enviado pela administração da rede ADTIS. Para deixar de receber comunicados, desligue o e-mail da categoria Administração nas preferências.</p>
                    </div>
                  </div>
                </div>
              </section>
            </div>
          ) : (
            <section className="card" aria-labelledby="em-hist">
              <div className="between">
                <div><h2 id="em-hist">Comunicados enviados</h2><p className="sub">Últimos 50 comunicados, com a situação da entrega por destinatário.</p></div>
                <div className="row us-legenda">{GRUPOS.map((g) => <span key={g.rotulo}><i className="em-dot" style={{ background: g.cor }} />{g.rotulo}</span>)}</div>
              </div>
              {historico === null ? <div className="empty">Consultando comunicados…</div> : !historico.length ? (
                <div className="empty"><Icone nome="email" tamanho={28} /><b>Nenhum comunicado enviado ainda.</b><button type="button" className="btn sm" onClick={() => setAba('novo')}>Escrever o primeiro</button></div>
              ) : (
                <div className="tbl-wrap">
                  <table className="tbl em-tb">
                    <thead><tr><th>ENVIADO EM</th><th>COMUNICADO</th><th>PÚBLICO</th><th className="c">DESTINATÁRIOS</th><th>ENTREGA</th></tr></thead>
                    <tbody>
                      {historico.map((c) => {
                        const total = Math.max(1, Object.values(c.states || {}).reduce((x, n) => x + n, 0));
                        const ok = soma(c, GRUPOS[0].estados);
                        return (
                          <tr key={c.id} data-comunicado={c.id}>
                            <td className="us-dim" style={{ whiteSpace: 'nowrap' }}>{dataHora(c.created_at)}</td>
                            <td><b className="em-subj">{c.subject}</b><small className="em-by">por {c.created_by} · {c.body.length > 90 ? c.body.slice(0, 90) + '…' : c.body}</small></td>
                            <td><span className="chip">{nomePublico(c.audience)}</span></td>
                            <td className="c"><b>{c.recipients}</b></td>
                            <td style={{ minWidth: 220 }}>
                              <div className="em-bar" aria-hidden="true">{GRUPOS.map((g) => <i key={g.rotulo} style={{ width: `${(soma(c, g.estados) / total) * 100}%`, background: g.cor }} />)}</div>
                              <small className="em-by">{Math.round((ok / total) * 100)}% entregues{GRUPOS.slice(1).map((g) => soma(c, g.estados) ? ` · ${soma(c, g.estados)} ${g.rotulo.toLowerCase()}` : '').join('')}</small>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}
        </div>
      </div>

      {confirmar && (
        <ConfirmarEnvio
          publico={publico} assunto={a} texto={t} destinatarios={contagens[publico] ?? 0}
          fechar={() => setConfirmar(false)}
          enviado={(n) => { setConfirmar(false); setAssunto(''); setTexto(''); setAba('historico'); avisar(`Comunicado enfileirado para ${n} ${n === 1 ? 'destinatário' : 'destinatários'}.`); void carregar(); }}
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
