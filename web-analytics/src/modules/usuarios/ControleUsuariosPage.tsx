/**
 * Controle de Usuários (Superadmin): contas do servidor, perfis aplicados e funcionalidades por perfil.
 * Usa somente a API existente de identidade (contas, estado, concessões, sessões); o banco reconfere cada
 * operação (superadmin.manage, role.grant, account.status, senha recente). Layout padrão ADTIS (.dg5).
 */
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { adminRequest, reauthenticate } from '../admin/shared';
import {
  AREAS, CONTA_PROTEGIDA, ESTADOS, PERFIS, PERMISSOES, areaDe, concessaoRaiz, dataCurta, dataHora, matrizPaineis, perfilPorId,
  fimDe, perfisVigentes, vigente, type Concessao, type Conta, type PerfilId,
} from './perfis';
import '../diagnosis/painel/diagnostico.css';
import './usuarios.css';
import { Icone } from './icones';

type Aba = 'contas' | 'perfis' | 'funcionalidades';
const DESCRICAO: Record<Aba, string> = {
  contas: 'Contas cadastradas no servidor, estado de acesso e perfis vigentes de cada pessoa.',
  perfis: 'Perfis disponíveis, quem os possui e o que cada um libera. Aplique ou revogue pelo cadastro da conta.',
  funcionalidades: 'Painéis e permissões liberados por perfil, conforme o registro de painéis e o catálogo do servidor.',
};

function iniciaisDe(nome: string) {
  const t = nome.trim().split(/\s+/).filter(Boolean);
  return ((t[0]?.[0] || '?') + (t.length > 1 ? t[t.length - 1][0] : '')).toUpperCase();
}
function Iniciais({ nome, cor }: { nome: string; cor?: string }) {
  return <span className="us-av" aria-hidden="true" style={cor ? { ['--pc' as any]: cor } : undefined}>{iniciaisDe(nome)}</span>;
}
/** Perfil de maior alcance entre os vigentes (define a cor do avatar e a distribuição). */
function perfilPrincipal(c: Conta) {
  const ps = perfisVigentes(c);
  return PERFIS.find((p) => ps.includes(p.id)) || null;
}
function SeloPerfil({ role }: { role: string }) {
  const p = perfilPorId(role);
  return <span className="us-pf" style={{ ['--pc' as any]: p?.cor || '#5B6472' }}>{p?.nome || role}</span>;
}

export default function ControleUsuariosPage({ session }: { session: any }) {
  const [aba, setAba] = useState<Aba>('contas');
  const [contas, setContas] = useState<Conta[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');
  const [atualizadoEm, setAtualizadoEm] = useState<Date | null>(null);
  const [busca, setBusca] = useState('');
  const [filtroPerfil, setFiltroPerfil] = useState('');
  const [filtroEstado, setFiltroEstado] = useState('');
  const [aberta, setAberta] = useState<string | null>(null);
  const [toasts, setToasts] = useState<Array<{ id: number; texto: string; erro: boolean }>>([]);
  const seq = useRef(0);
  const req = useRef<AbortController | null>(null);

  const avisar = useCallback((texto: string, erroMsg = false) => {
    const id = ++seq.current;
    setToasts((t) => [...t, { id, texto, erro: erroMsg }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3600);
  }, []);

  const carregar = useCallback(async () => {
    req.current?.abort();
    const ctrl = new AbortController();
    req.current = ctrl;
    setCarregando(true);
    setErro('');
    try {
      const todas: Conta[] = [];
      let after: string | null = null;
      for (let i = 0; i < 20; i++) {
        const q = new URLSearchParams({ limit: '100' });
        if (after) q.set('after', after);
        const d = await adminRequest('/api/identity/accounts?' + q, undefined, ctrl.signal);
        todas.push(...(Array.isArray(d?.items) ? d.items : []));
        after = typeof d?.nextCursor === 'string' ? d.nextCursor : null;
        if (!after) break;
      }
      if (ctrl.signal.aborted) return;
      setContas(todas.map((c) => ({ ...c, assignments: Array.isArray(c.assignments) ? c.assignments : [] })));
      setAtualizadoEm(new Date());
    } catch (e: any) {
      if (!ctrl.signal.aborted && e?.name !== 'AbortError') setErro(e?.message || 'Não foi possível consultar as contas do servidor.');
    } finally {
      if (!ctrl.signal.aborted) setCarregando(false);
    }
  }, []);
  useEffect(() => { void carregar(); return () => req.current?.abort(); }, [carregar]);

  const kpis = useMemo(() => {
    const n = (f: (c: Conta) => boolean) => contas.filter(f).length;
    return {
      total: contas.length,
      ativas: n((c) => c.state === 'ACTIVE'),
      bloqueadas: n((c) => c.state !== 'ACTIVE'),
      sa: n((c) => perfisVigentes(c).includes('SUPERADMIN')),
      an: n((c) => perfisVigentes(c).includes('ANALISTA')),
      semPerfil: n((c) => perfisVigentes(c).length === 0),
    };
  }, [contas]);

  const filtradas = useMemo(() => {
    const t = busca.trim().toLowerCase();
    return contas.filter((c) => {
      if (t && !`${c.name} ${c.login || ''} ${c.id}`.toLowerCase().includes(t)) return false;
      if (filtroEstado && c.state !== filtroEstado) return false;
      const ps = perfisVigentes(c);
      if (filtroPerfil === '_nenhum') return ps.length === 0;
      return !filtroPerfil || ps.includes(filtroPerfil);
    });
  }, [contas, busca, filtroPerfil, filtroEstado]);

  const conta = aberta ? contas.find((c) => c.id === aberta) || null : null;
  const abas: Array<{ id: Aba; rotulo: string; badge?: number }> = [
    { id: 'contas', rotulo: 'Contas do servidor', badge: contas.length },
    { id: 'perfis', rotulo: 'Perfis', badge: PERFIS.length },
    { id: 'funcionalidades', rotulo: 'Funcionalidades' },
  ];
  const distribuicao = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of contas) { const k = perfilPrincipal(c)?.id || '_nenhum'; m.set(k, (m.get(k) || 0) + 1); }
    return [...PERFIS.map((p) => ({ id: p.id, nome: p.nome, cor: p.cor, n: m.get(p.id) || 0 })), { id: '_nenhum', nome: 'Sem perfil', cor: '#C9D6D1', n: m.get('_nenhum') || 0 }];
  }, [contas]);
  const pctAtivas = kpis.total ? Math.round((kpis.ativas / kpis.total) * 100) : 0;

  return (
    <main className="dg5 us5" data-dashboard="usuarios">
      <div className="wrap">
        <header className="hdr">
          <div className="hdr-top">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}>
              <span className="eyebrow">SUPERADMIN · CONTROLE DE ACESSO</span>
              <h1>Controle de Usuários</h1>
              <p>{DESCRICAO[aba]}</p>
            </div>
            <div className="hdr-actions">
              <span className="status" role="status"><span className="sq" />{carregando ? 'Atualizando…' : atualizadoEm ? `Dados do servidor · ${atualizadoEm.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : 'Dados do servidor'}</span>
              <button type="button" className="hbtn" disabled={carregando} onClick={() => void carregar()}>Atualizar</button>
            </div>
          </div>
          <nav className="tabs" role="tablist" aria-label="Seções do controle de usuários">
            {abas.map((t) => (
              <button key={t.id} type="button" role="tab" id={`us-tab-${t.id}`} aria-controls="us-view" aria-selected={aba === t.id} className="tab" onClick={() => setAba(t.id)}>
                {t.rotulo}{t.badge !== undefined && <span className="badge">{t.badge}</span>}
              </button>
            ))}
          </nav>
        </header>

        {erro && <div className="notice err" role="alert">{erro} <button type="button" className="btn sm" onClick={() => void carregar()}>Tentar novamente</button></div>}

        <section id="us-view" role="tabpanel" aria-labelledby={`us-tab-${aba}`} className="us-view">
          {aba === 'contas' && (
            <>
              <div className="us-k">
                <div className="kpi us-kpi us-kpi-wide">
                  <div className="us-kpi-h"><span className="us-ki"><Icone nome="contas" /></span><span className="l">Contas no servidor</span></div>
                  <span className="v">{kpis.total}</span>
                  <div className="us-dist" aria-label="Distribuição das contas por perfil principal">
                    {distribuicao.filter((d) => d.n).map((d) => <i key={d.id} title={`${d.nome}: ${d.n}`} style={{ flexGrow: d.n, background: d.cor }} />)}
                  </div>
                  <div className="us-leg">{distribuicao.filter((d) => d.n).map((d) => <span key={d.id}><i style={{ background: d.cor }} />{d.nome} <b>{d.n}</b></span>)}</div>
                </div>
                <div className="kpi us-kpi" style={{ ['--k' as any]: '#2F9B83' }}>
                  <div className="us-kpi-h"><span className="us-ki"><Icone nome="ativa" /></span><span className="l">Ativas</span></div>
                  <span className="v">{kpis.ativas}<small>{pctAtivas}%</small></span>
                  <div className="us-meter"><i style={{ width: `${pctAtivas}%` }} /></div>
                  <span className="s">{kpis.bloqueadas ? `${kpis.bloqueadas} suspensas ou desativadas` : 'Nenhuma conta bloqueada'}</span>
                </div>
                <div className="kpi us-kpi" style={{ ['--k' as any]: '#0E3A34' }}>
                  <div className="us-kpi-h"><span className="us-ki"><Icone nome="escudo" /></span><span className="l">Superadmins</span></div>
                  <span className="v">{kpis.sa}</span>
                  <span className="s">Acesso total, inclusive contas e e-mail global</span>
                </div>
                <div className="kpi us-kpi" style={{ ['--k' as any]: '#1F4E79' }}>
                  <div className="us-kpi-h"><span className="us-ki"><Icone nome="analista" /></span><span className="l">Analistas</span></div>
                  <span className="v">{kpis.an}</span>
                  <span className="s">{kpis.semPerfil ? `${kpis.semPerfil} conta(s) sem perfil vigente` : 'Operam a Central de Análises'}</span>
                </div>
              </div>

              <div className="card us-lista">
                <div className="between">
                  <div><h2>Contas</h2><p className="sub">{filtradas.length} de {contas.length} contas · clique em uma linha para gerenciar estado, perfis e sessões.</p></div>
                  <div className="row us-filtros">
                    <div className="us-search">
                      <Icone nome="busca" tamanho={16} />
                      <label className="sr" htmlFor="us-busca">Buscar conta</label>
                      <input id="us-busca" className="in" placeholder="Nome, e-mail ou ID" value={busca} onChange={(e) => setBusca(e.target.value)} />
                    </div>
                    <label className="sr" htmlFor="us-estado">Estado</label>
                    <select id="us-estado" className="in" value={filtroEstado} onChange={(e) => setFiltroEstado(e.target.value)}>
                      <option value="">Todos os estados</option>
                      {Object.entries(ESTADOS).map(([k, v]) => <option key={k} value={k}>{v.rotulo}</option>)}
                    </select>
                  </div>
                </div>
                <div className="us-seg" role="group" aria-label="Filtrar por perfil">
                  {[{ id: '', nome: 'Todos', cor: '#0E3A34', n: contas.length }, ...distribuicao.filter((d) => d.n || d.id === 'SUPERADMIN' || d.id === 'ANALISTA')].map((d) => (
                    <button key={d.id || 'todos'} type="button" aria-pressed={filtroPerfil === d.id} onClick={() => setFiltroPerfil(d.id)} style={{ ['--pc' as any]: d.cor }}>
                      {d.id && <i />}{d.nome}<b>{d.n}</b>
                    </button>
                  ))}
                </div>
                {carregando && !contas.length ? <div className="empty">Consultando as contas do servidor…</div>
                  : !filtradas.length ? <div className="empty">Nenhuma conta com esses filtros.</div>
                  : (
                    <div className="tbl-wrap">
                      <table className="tbl us-tb">
                        <thead><tr><th>CONTA</th><th>PERFIL</th><th>ESTADO</th><th>ACESSO ATÉ</th><th>CONCESSÕES</th><th><span className="sr">Ações</span></th></tr></thead>
                        <tbody>
                          {filtradas.map((c) => {
                            const ps = perfisVigentes(c);
                            const est = ESTADOS[c.state] || ESTADOS.ACTIVE;
                            const vig = c.assignments.filter((a) => vigente(a));
                            const fim = vig.length ? Math.max(...vig.map((a) => fimDe(a.expiresAt))) : null;
                            return (
                              <tr key={c.id} data-conta={c.id} className="us-row" onClick={(e) => { if (!(e.target as HTMLElement).closest('button')) setAberta(c.id); }}>
                                <td><div className="us-who"><Iniciais nome={c.name} cor={perfilPrincipal(c)?.cor} /><div><b>{c.name}</b><small>{c.login || 'Sem e-mail de acesso'}</small></div></div></td>
                                <td><div className="row">{ps.length ? ps.map((r) => <SeloPerfil key={r} role={r} />) : <span className="chip">Sem perfil</span>}</div></td>
                                <td><span className={`us-st ${est.chip}`}><i />{est.rotulo}</span></td>
                                <td className="us-dim">{fim === null ? '—' : fim === Infinity ? 'Sem prazo' : dataCurta(new Date(fim).toISOString())}</td>
                                <td className="us-dim"><b>{vig.length}</b> vigente{vig.length === 1 ? '' : 's'}<small> · {c.assignments.length} no histórico</small></td>
                                <td style={{ textAlign: 'right' }}><button type="button" className="btn sm us-ger" onClick={() => setAberta(c.id)} aria-label={`Gerenciar ${c.name}`}>Gerenciar <Icone nome="seta" tamanho={14} /></button></td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
              </div>
            </>
          )}

          {aba === 'perfis' && <Perfis contas={contas} abrir={setAberta} />}
          {aba === 'funcionalidades' && <Funcionalidades />}
        </section>
      </div>

      {conta && <GerenciarConta key={conta.id} conta={conta} session={session} fechar={() => setAberta(null)} avisar={avisar} recarregar={carregar} />}
      <div className="toasts" aria-live="polite">
        {toasts.map((t) => <div key={t.id} className={`toast${t.erro ? ' err' : ''}`}>{t.texto}</div>)}
      </div>
    </main>
  );
}

function Perfis({ contas, abrir }: { contas: Conta[]; abrir: (id: string) => void }) {
  const matriz = useMemo(matrizPaineis, []);
  return (
    <div className="us-pgrid">
      {PERFIS.map((p) => {
        const donos = contas.filter((c) => perfisVigentes(c).includes(p.id));
        const paineis = matriz.filter((l) => l.acesso[p.id]);
        return (
          <article key={p.id} className="card us-pcard" data-perfil={p.id} style={{ ['--pc' as any]: p.cor }}>
            <header className="us-pc-h">
              <span className="us-pc-ic"><Icone nome={p.id === 'SUPERADMIN' ? 'escudo' : p.id === 'ANALISTA' ? 'analista' : p.contexto === 'ENTERPRISE' ? 'empresa' : 'painel'} tamanho={22} /></span>
              <div className="us-pc-t"><h3>{p.nome}</h3><span>{p.contexto === 'INTERNAL' ? 'Equipe interna' : 'Portal da empresa'} · {p.acoes.length} permissões</span></div>
              <div className="us-pn"><b>{donos.length}</b><small>{donos.length === 1 ? 'conta' : 'contas'}</small></div>
            </header>
            <p className="sub" style={{ margin: 0 }}>{p.resumo}</p>
            <div className="row">{p.concedivel ? <span className="chip g">Aplicável por este painel</span> : <span className="chip">Somente leitura do histórico</span>}</div>
            <div>
              <h4 className="us-h4">Painéis liberados <small>{paineis.length} de {matriz.length}</small></h4>
              {paineis.length ? <ul className="us-pl">{paineis.map((l) => <li key={l.id}><span className="us-ok sm">✓</span>{l.titulo}</li>)}</ul>
                : <p className="sub" style={{ margin: 0 }}>Nenhum painel interno: usa o portal da empresa.</p>}
            </div>
            <div className="us-pc-f">
              <h4 className="us-h4">Quem tem este perfil</h4>
              {donos.length ? (
                <ul className="us-donos">
                  {donos.slice(0, 6).map((c) => <li key={c.id}><button type="button" className="us-link" onClick={() => abrir(c.id)}><Iniciais nome={c.name} cor={p.cor} />{c.name}</button></li>)}
                  {donos.length > 6 && <li className="sub">e mais {donos.length - 6}…</li>}
                </ul>
              ) : <p className="sub" style={{ margin: 0 }}>Nenhuma conta com este perfil vigente.</p>}
            </div>
          </article>
        );
      })}
    </div>
  );
}

function CabecalhoPerfil({ p }: { p: (typeof PERFIS)[number] }) {
  return <th className="c"><span className="us-th" style={{ ['--pc' as any]: p.cor }}><i />{p.nome}</span></th>;
}

function Funcionalidades() {
  const matriz = useMemo(matrizPaineis, []);
  const internos = PERFIS.filter((p) => p.contexto === 'INTERNAL');
  const areas = useMemo(() => {
    const m = new Map<string, typeof PERMISSOES>();
    for (const p of PERMISSOES) m.set(areaDe(p.action), [...(m.get(areaDe(p.action)) || []), p]);
    return [...m.entries()];
  }, []);
  const [aberta, setAberta] = useState<string | null>(null);
  const tem = (perfil: PerfilId, acao: string) => perfilPorId(perfil)!.acoes.includes(acao);
  const criticas = PERMISSOES.filter((p) => p.critical).length;
  return (
    <>
      <div className="us-fk">
        <div className="us-fk-i"><span className="us-ki"><Icone nome="painel" /></span><div><b>{matriz.length}</b><span>painéis no menu</span></div></div>
        <div className="us-fk-i"><span className="us-ki"><Icone nome="chave" /></span><div><b>{PERMISSOES.length}</b><span>permissões no servidor</span></div></div>
        <div className="us-fk-i"><span className="us-ki r"><Icone nome="escudo" /></span><div><b>{criticas}</b><span>críticas, exigem senha recente</span></div></div>
        <div className="us-fk-i"><span className="us-ki"><Icone nome="contas" /></span><div><b>{PERFIS.length}</b><span>perfis ({internos.length} internos)</span></div></div>
      </div>
      <div className="card">
        <div><h2>Painéis por perfil</h2><p className="sub">Calculado pelo mesmo registro que monta o menu: o perfil abre o painel quando tem as permissões exigidas.</p></div>
        <div className="tbl-wrap">
          <table className="tbl us-mx" data-matriz="paineis">
            <thead><tr><th>PAINEL</th><th>EXIGE</th>{internos.map((p) => <CabecalhoPerfil key={p.id} p={p} />)}</tr></thead>
            <tbody>
              {matriz.map((l) => (
                <tr key={l.id} data-painel={l.id}>
                  <td><b>{l.titulo}</b></td>
                  <td><div className="row">{l.exige.map((a) => <code key={a} className="us-code">{a}</code>)}</div></td>
                  {internos.map((p) => <td key={p.id} className="c">{l.acesso[p.id] ? <span className="us-ok" aria-label="Liberado">✓</span> : <span className="us-no" aria-label="Bloqueado">—</span>}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="card">
        <div className="between">
          <div><h2>Permissões por área</h2><p className="sub">Catálogo de permissões do servidor. Abra uma área para ver cada funcionalidade.</p></div>
          <div className="row us-legenda"><span><span className="us-frac all">n/n</span> todas</span><span><span className="us-frac some">n/n</span> parte</span><span><span className="us-frac">0/n</span> nenhuma</span><span><span className="tag us-crit">CRÍTICA</span> exige senha recente</span></div>
        </div>
        <div className="tbl-wrap">
          <table className="tbl us-mx" data-matriz="permissoes">
            <thead><tr><th>ÁREA</th>{PERFIS.map((p) => <CabecalhoPerfil key={p.id} p={p} />)}</tr></thead>
            <tbody>
              {areas.map(([area, itens]) => (
                <Fragment key={area}>
                  <tr className={`us-area${aberta === area ? ' on' : ''}`} onClick={() => setAberta(aberta === area ? null : area)}>
                    <td><button type="button" className="us-link" aria-expanded={aberta === area}><span className="us-car">{aberta === area ? '▾' : '▸'}</span>{AREAS[area] || area} <small>{itens.length}</small></button></td>
                    {PERFIS.map((p) => {
                      const n = itens.filter((i) => tem(p.id, i.action)).length;
                      return <td key={p.id} className="c"><span className={`us-frac${n === itens.length ? ' all' : n ? ' some' : ''}`}>{n}/{itens.length}</span></td>;
                    })}
                  </tr>
                  {aberta === area && itens.map((i) => (
                    <tr key={i.action} className="us-sub">
                      <td><code className="us-code">{i.action}</code>{i.critical && <span className="tag us-crit" style={{ marginLeft: 6 }}>CRÍTICA</span>}</td>
                      {PERFIS.map((p) => <td key={p.id} className="c">{tem(p.id, i.action) ? <span className="us-ok sm">✓</span> : <span className="us-no">—</span>}</td>)}
                    </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

const ESTADOS_ACAO: Array<{ estado: Conta['state']; acao: string; andamento: string; desc: string; icone: string; chip: string }> = [
  { estado: 'ACTIVE', acao: 'Ativar', andamento: 'Ativando…', desc: 'Libera o acesso com os perfis vigentes.', icone: 'ativa', chip: 'g' },
  { estado: 'SUSPENDED', acao: 'Suspender', andamento: 'Suspendendo…', desc: 'Bloqueia temporariamente, sem perder perfis.', icone: 'pausa', chip: 'a' },
  { estado: 'DISABLED', acao: 'Desativar', andamento: 'Desativando…', desc: 'Encerra o acesso até nova ativação.', icone: 'bloqueio', chip: 'r' },
];

/** Validade padrão: um ano, limitada ao vencimento da concessão Superadmin de quem aplica (o servidor exige). */
function limiteRaiz(session: any) {
  const raiz = concessaoRaiz(session, Date.now());
  const fim = raiz ? fimDe(raiz.expiresAt) : NaN;
  return Number.isFinite(fim) ? new Date(fim - 864e5).toISOString().slice(0, 10) : null;
}
function validadePadrao(session: any) {
  const umAno = new Date(Date.now() + 365 * 864e5).toISOString().slice(0, 10);
  const max = limiteRaiz(session);
  return max && max < umAno ? max : umAno;
}

function GerenciarConta({ conta, session, fechar, avisar, recarregar }: { conta: Conta; session: any; fechar: () => void; avisar: (t: string, e?: boolean) => void; recarregar: () => Promise<void> }) {
  const [senha, setSenha] = useState('');
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [erro, setErro] = useState('');
  const [perfil, setPerfil] = useState<'ANALISTA' | 'SUPERADMIN'>('ANALISTA');
  const [validade, setValidade] = useState(() => validadePadrao(session));
  const maxValidade = limiteRaiz(session);
  const [motivo, setMotivo] = useState('');
  const [sessoes, setSessoes] = useState<any[] | null>(null);
  const painel = useRef<HTMLDivElement>(null);
  const protegida = conta.id === CONTA_PROTEGIDA;
  const propria = conta.id === session?.actor?.id;
  const est = ESTADOS[conta.state] || ESTADOS.ACTIVE;
  useEffect(() => { painel.current?.focus(); }, []);
  useEffect(() => {
    const ctrl = new AbortController();
    adminRequest(`/api/identity/accounts/${encodeURIComponent(conta.id)}/sessions`, undefined, ctrl.signal)
      .then((d) => { if (!ctrl.signal.aborted) setSessoes(Array.isArray(d?.items) ? d.items : []); })
      .catch(() => { if (!ctrl.signal.aborted) setSessoes([]); });
    return () => ctrl.abort();
  }, [conta.id]);

  const executar = async (rotulo: string, acao: () => Promise<unknown>, ok: string) => {
    if (!senha) { setErro('Confirme sua senha para aplicar alterações.'); return; }
    setOcupado(rotulo);
    setErro('');
    // A senha sai do campo assim que é usada: nunca fica guardada nem apaga o que já foi digitado depois.
    const confirmacao = senha;
    setSenha('');
    try {
      await reauthenticate(confirmacao);
      await acao();
      avisar(ok);
      setMotivo('');
      await recarregar();
    } catch (e: any) {
      setErro(e?.message || 'Não foi possível concluir a operação.');
    } finally {
      setOcupado(null);
    }
  };

  const aplicarPerfil = () => {
    const fim = Date.parse(validade + 'T23:59:59-03:00');
    if (!Number.isFinite(fim) || fim <= Date.now()) { setErro('Informe uma validade futura.'); return; }
    const raiz = concessaoRaiz(session, fim);
    if (!raiz) { setErro(`Sua concessão de Superadmin não cobre essa validade. Escolha uma data até ${maxValidade ? dataCurta(maxValidade + 'T12:00:00Z') : 'o fim do seu acesso'}.`); return; }
    const actions = perfil === 'ANALISTA' ? (perfilPorId('ANALISTA')!.acoes.filter((a) => (raiz.actions || []).includes(a))) : [...(raiz.actions || [])];
    void executar('perfil', () => adminRequest('/api/identity/grants', {
      userId: conta.id, role: perfil, actions, context: 'INTERNAL', startupId: null, parentId: raiz.id, expiresAt: new Date(fim).toISOString(),
    }), `Perfil ${perfilPorId(perfil)!.nome} aplicado a ${conta.name}.`);
  };
  const revogar = (a: Concessao) => void executar('rev:' + a.id, () => adminRequest(`/api/identity/grants/${encodeURIComponent(a.id)}/revoke`, {}), `Perfil ${perfilPorId(a.role)?.nome || a.role} revogado.`);
  const mudarEstado = (state: Conta['state']) => {
    if (motivo.trim().length < 8) { setErro('Informe o motivo da mudança de estado (mínimo de 8 caracteres).'); return; }
    void executar('est:' + state, () => adminRequest(`/api/identity/accounts/${encodeURIComponent(conta.id)}/state`, { state, revision: conta.revision, reason: motivo.trim() }), `Conta ${ESTADOS[state].rotulo.toLowerCase()}.`);
  };

  const ordenadas = [...conta.assignments].sort((a, b) => Number(vigente(b)) - Number(vigente(a)));
  return (
    <div className="dg-modal">
      <div className="ov" onMouseDown={(e) => e.target === e.currentTarget && !ocupado && fechar()}>
        <div className="ov-panel us-modal" role="dialog" aria-modal="true" aria-label={`Gerenciar ${conta.name}`} ref={painel} tabIndex={-1} onKeyDown={(e) => e.key === 'Escape' && !ocupado && fechar()}>
          <header className="ov-head">
            <div className="row" style={{ gap: 14, alignItems: 'center', minWidth: 0 }}>
              <span className="av" style={{ width: 52, height: 52, fontSize: 18 }}>{iniciaisDe(conta.name)}</span>
              <div style={{ minWidth: 0 }}>
                <span className="eyebrow">CONTA DO SERVIDOR</span>
                <h2 style={{ fontSize: 22, marginTop: 2 }}>{conta.name}</h2>
                <div className="sub">{conta.login || 'Sem e-mail de acesso'} · ID {conta.id}</div>
              </div>
            </div>
            <div className="row">
              <span className={`chip ${est.chip}`}>{est.rotulo}</span>
              <button type="button" className="btn" onClick={fechar} disabled={!!ocupado}>Fechar</button>
            </div>
          </header>
          <div className="ov-body">
            {protegida && <div className="notice warn">Conta original do Superadmin: protegida pelo servidor. Não muda de estado nem perde concessões.</div>}
            {propria && !protegida && <div className="notice warn">Esta é a sua conta. Alterar o próprio estado ou perfis pode encerrar seu acesso.</div>}
            <div className="us-g2">
              <section className="us-sec">
                <h3 className="us-h3">Perfis e concessões</h3>
                {ordenadas.length ? (
                  <ul className="us-cl">
                    {ordenadas.map((a) => {
                      const ok = vigente(a);
                      return (
                        <li key={a.id} className={ok ? '' : 'off'} data-concessao={a.role}>
                          <div><SeloPerfil role={a.role} /> <small>{a.context === 'INTERNAL' ? 'Interno' : 'Empresa'} · {(a.actions || []).length} permissões</small></div>
                          <small>{a.revokedAt ? `Revogada em ${dataCurta(a.revokedAt)}` : ok ? `Vigente até ${dataCurta(a.expiresAt)}` : `Expirou em ${dataCurta(a.expiresAt)}`}</small>
                          {ok && !protegida && a.role !== 'SUPERADMIN' && (
                            <button type="button" className="btn sm danger" disabled={!!ocupado} onClick={() => revogar(a)}>{ocupado === 'rev:' + a.id ? 'Revogando…' : 'Revogar'}</button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                ) : <p className="sub">Nenhuma concessão registrada.</p>}
                {!protegida && (
                  <div className="us-apl">
                    <h3 className="us-h3">Aplicar perfil</h3>
                    <div className="us-g3">
                      <label className="f">Perfil
                        <select className="in" value={perfil} onChange={(e) => setPerfil(e.target.value as any)}>
                          <option value="ANALISTA">Analista</option>
                          <option value="SUPERADMIN">Superadmin</option>
                        </select>
                      </label>
                      <label className="f">Válido até
                        <input className="in" type="date" value={validade} min={new Date().toISOString().slice(0, 10)} max={maxValidade || undefined} onChange={(e) => setValidade(e.target.value)} />
                      </label>
                      <button type="button" className="btn pri" disabled={!!ocupado || !senha} onClick={aplicarPerfil}>{ocupado === 'perfil' ? 'Aplicando…' : 'Aplicar perfil'}</button>
                    </div>
                    <p className="sub">{perfilPorId(perfil)!.resumo}</p>
                  </div>
                )}
              </section>
              <section className="us-sec">
                <h3 className="us-h3">Estado da conta</h3>
                {protegida ? <p className="sub">Sem alterações para esta conta.</p> : (
                  <>
                    <label className="f">Motivo (registrado na auditoria)
                      <textarea className="in" rows={2} value={motivo} placeholder="Ex.: desligamento do programa, retorno às atividades…" onChange={(e) => setMotivo(e.target.value)} />
                    </label>
                    <div className="us-states">
                      {ESTADOS_ACAO.map((e) => conta.state === e.estado ? (
                        <div key={e.estado} className={`us-stc atual ${e.chip}`}><span className="us-stc-ic"><Icone nome={e.icone} /></span><div><b>{ESTADOS[e.estado].rotulo}</b><small>Estado atual</small></div></div>
                      ) : (
                        <div key={e.estado} className={`us-stc ${e.chip}`}>
                          <span className="us-stc-ic"><Icone nome={e.icone} /></span>
                          <div><small>{e.desc}</small></div>
                          <button type="button" className={`btn sm ${e.estado === 'ACTIVE' ? 'pri' : e.estado === 'DISABLED' ? 'danger' : ''}`} disabled={!!ocupado || !senha} onClick={() => mudarEstado(e.estado)}>{ocupado === 'est:' + e.estado ? e.andamento : e.acao}</button>
                        </div>
                      ))}
                    </div>
                  </>
                )}
                <h3 className="us-h3" style={{ marginTop: 8 }}>Sessões recentes</h3>
                {sessoes === null ? <p className="sub">Consultando sessões…</p> : !sessoes.length ? <p className="sub">Nenhuma sessão registrada.</p> : (
                  <ul className="us-ss">
                    {sessoes.slice(0, 6).map((s, i) => (
                      <li key={i}><span className={`us-dot${s.active ? ' on' : ''}`} />{dataHora(s.created_at)}<small>{s.active ? 'ativa' : s.revoked_at ? 'encerrada' : 'expirada'}{s.context && s.context !== 'NONE' ? ` · ${s.context === 'INTERNAL' ? 'interno' : 'empresa'}` : ''}</small></li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
            {erro && <div className="notice err" role="alert">{erro}</div>}
          </div>
          <footer className="ov-foot">
            <label className="f us-senha">Confirme sua senha para aplicar alterações
              <input className="in" type="password" autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} />
            </label>
            <span className="sub">Cada alteração pede a senha e fica registrada na auditoria de segurança.</span>
          </footer>
        </div>
      </div>
    </div>
  );
}
