/**
 * Dash Geral de Empresas: um só painel para todas as empresas e tudo o que passa por elas —
 * fase de cadastro, liberações, encaminhamentos do Diagnóstico e a jornada na Central de Análise.
 * Usa o mesmo sistema visual do Diagnóstico Empresarial (.dg5). Somente dados reais: cada fonte é
 * consultada apenas se a sessão tiver a permissão correspondente, e o servidor/PostgreSQL decidem.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { hasInternalCapability } from '../../../../shared/hub-access.mjs';
import { useModuleFetch } from '../shared/useModuleFetch';
import { childPeriodQuery } from '../diagnosis/child-period.mjs';
import { COR_OPORTUNIDADE, OPORTUNIDADE, ORDEM_OPORTUNIDADE, iniciais, lerJson, telefone, type Periodo } from '../diagnosis/painel/formato';
import '../diagnosis/painel/diagnostico.css';
import './dash-geral.css';
import {
  AGUARDA_LIBERACAO, decidivel, CADASTRO, COR_ANALISE, COR_CADASTRO, ORDEM_ANALISE, ORDEM_CADASTRO,
  contar, csvEmpresas, dataCurta, etapaEmpresa, montarJornada, pendencias, rotuloEtapa,
  type Cadastro, type Empresa,
} from './jornada';
import { LiberacaoModal } from './LiberacaoModal';
import { EmpresasCards, montarLinhas, type LinhaEmpresa } from './EmpresasCards';
import { PerfilEmpresa } from './PerfilEmpresa';
import { ProtocoloModal } from './ProtocoloModal';
import type { Passagem } from './empresa';

type Aba = 'visao' | 'liberacoes' | 'cadastro' | 'encaminhadas' | 'empresas';
interface Encaminhada { instancia: string; id: string; organizacao: string | null; setor: string | null; atualizado_em: string; empresaId?: string | null; empresaNome?: string | null }
interface Fonte<T> { dados: T | null; erro: string | null }

const DESCRICAO: Record<Aba, string> = {
  visao: 'A jornada única: do pedido de cadastro e do formulário até a nota publicada.',
  liberacoes: 'Pedidos de cadastro com e-mail confirmado que aguardam a decisão da equipe.',
  cadastro: 'Cada pedido de cadastro e a fase em que está.',
  encaminhadas: 'Empresas que o Diagnóstico Empresarial encaminhou à Central de Análise.',
  empresas: 'Todas as empresas em um só lugar: de onde vieram (sistema interno ou formulário), em que etapa estão e o que falta. Cada passagem é justificada e gera protocolo.',
};
const SEM_ACESSO = 'Sua sessão não tem permissão para esta fonte.';
const vazio = <T,>(): Fonte<T> => ({ dados: null, erro: null });

export default function DashGeralPage({ session, reportCompanyId }: { session: any; reportCompanyId?: string | null }) {
  const api = useModuleFetch();
  const can = useCallback((acao: string) => hasInternalCapability(session, acao), [session]);
  const podeEmpresas = can('startup.read');
  const podeCadastros = can('account.read') && can('superadmin.manage');
  const podeLiberar = can('account.review');
  const podeCaptacao = can('captacao.read');
  const podeAnalise = can('evaluation.read');

  const [aba, setAba] = useState<Aba>('empresas');
  /** Empresa aberta no perfil; um link com ?empresa= (ex.: logo após Cadastrar startup) já abre o perfil. */
  const [aberta, setAberta] = useState<string | null>(reportCompanyId ?? null);
  const [periodo, setPeriodo] = useState<Periodo>('30d');
  const [carregando, setCarregando] = useState(false);
  const [atualizadoEm, setAtualizadoEm] = useState<Date | null>(null);
  const [empresas, setEmpresas] = useState<Fonte<Empresa[]>>(vazio);
  const [cadastros, setCadastros] = useState<Fonte<Cadastro[]>>(vazio);
  const [oportunidades, setOportunidades] = useState<Fonte<Record<string, number>>>(vazio);
  const [encaminhadas, setEncaminhadas] = useState<Fonte<Encaminhada[]>>(vazio);
  const [analisando, setAnalisando] = useState<Cadastro | null>(null);
  const [passando, setPassando] = useState<{ id: string; passagem: Passagem } | null>(null);
  const [toasts, setToasts] = useState<Array<{ id: number; texto: string; erro?: boolean }>>([]);

  const avisar = useCallback((texto: string, erro = false) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, texto, erro }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
  }, []);

  const ler = useCallback(async <T,>(caminho: string, extrair: (d: any) => T): Promise<Fonte<T>> => {
    try {
      const r = await api(caminho);
      const d = await lerJson(r);
      if (!r.ok) return { dados: null, erro: d?.detail || d?.message || `Falha ao consultar (${r.status}).` };
      return { dados: extrair(d), erro: null };
    } catch (e: any) {
      if (e?.name === 'AbortError') throw e;
      return { dados: null, erro: 'Erro de rede ao consultar.' };
    }
  }, [api]);

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const q = childPeriodQuery(periodo);
      const qConv = new URLSearchParams(q); qConv.set('oportunidade', 'CONVERTED'); qConv.set('limite', '100');
      const qRoll = new URLSearchParams(q); qRoll.set('limite', '1');
      const [emp, cad, roll, conv] = await Promise.all([
        podeEmpresas ? ler('/api/startups', (d) => (Array.isArray(d?.items) ? d.items : []) as Empresa[]) : Promise.resolve(vazio<Empresa[]>()),
        podeCadastros ? ler('/api/identity/registrations', (d) => (Array.isArray(d?.items) ? d.items : []) as Cadastro[]) : Promise.resolve(vazio<Cadastro[]>()),
        podeCaptacao ? ler(`/api/filho/analitica?${qRoll}`, (d) => (d?.oportunidades && typeof d.oportunidades === 'object' ? d.oportunidades : {}) as Record<string, number>) : Promise.resolve(vazio<Record<string, number>>()),
        podeCaptacao ? ler(`/api/filho/analitica?${qConv}`, (d) => (Array.isArray(d?.diagnosticos?.items) ? d.diagnosticos.items : []) as Encaminhada[]) : Promise.resolve(vazio<Encaminhada[]>()),
      ]);
      // Vincula cada encaminhamento à empresa criada (no máximo 30 consultas, só para os convertidos).
      if (conv.dados?.length) {
        conv.dados = await Promise.all(conv.dados.map(async (it, i) => {
          if (i >= 30) return it;
          try {
            const r = await api(`/api/filho/oportunidades/${encodeURIComponent(it.instancia)}/${encodeURIComponent(it.id)}`);
            const d = await lerJson(r);
            return r.ok ? { ...it, empresaId: d?.companyId ?? null, empresaNome: d?.companyName ?? null } : it;
          } catch (e: any) { if (e?.name === 'AbortError') throw e; return it; }
        }));
      }
      setEmpresas(emp); setCadastros(cad); setOportunidades(roll); setEncaminhadas(conv);
      setAtualizadoEm(new Date());
    } catch (e: any) {
      if (e?.name !== 'AbortError') avisar('Não foi possível atualizar o painel.', true);
    } finally { setCarregando(false); }
  }, [api, ler, periodo, podeEmpresas, podeCadastros, podeCaptacao, avisar]);

  useEffect(() => { void carregar(); }, [carregar]);

  const lista = empresas.dados ?? [];
  const linhas = useMemo(() => montarLinhas(lista, podeAnalise), [lista, podeAnalise]);
  const podePassar = useCallback((p: Passagem) => can(p.permissao), [can]);
  const autor = String(session?.actor?.name || session?.actor?.displayName || session?.actor?.login || 'usuário da sessão');
  const linhaDe = (id: string | null): LinhaEmpresa | null => (id ? linhas.find((x) => x.e.id === id) ?? null : null);
  const linhaAberta = linhaDe(aberta);
  const linhaPassando = passando ? linhaDe(passando.id) : null;
  const regs = cadastros.dados ?? [];
  const pendentes = useMemo(() => regs.filter((c) => AGUARDA_LIBERACAO.has(c.state)), [regs]);
  const nDecidir = pendentes.filter(decidivel).length;
  const jornada = useMemo(() => montarJornada(cadastros.dados, oportunidades.dados, empresas.dados), [cadastros.dados, oportunidades.dados, empresas.dados]);
  const porEtapa = useMemo(() => contar(empresas.dados, (e) => etapaEmpresa(e)) ?? {}, [empresas.dados]);
  const pend = useMemo(() => lista.reduce((s, e) => { const p = pendencias(e); return { docs: s.docs + p.docs, revisoes: s.revisoes + p.revisoes, tarefas: s.tarefas + p.tarefas }; }, { docs: 0, revisoes: 0, tarefas: 0 }), [lista]);
  const nConv = oportunidades.dados ? Number(oportunidades.dados.CONVERTED) || 0 : null;

  const exportarCsv = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csvEmpresas(lista)], { type: 'text/csv;charset=utf-8' }));
    a.download = 'adtis-dash-geral-empresas.csv';
    document.body.append(a); a.click(); a.remove();
  };

  const abas: Array<{ id: Aba; rotulo: string; badge?: [string | number, string?] }> = [
    { id: 'empresas', rotulo: 'Empresas', badge: podeEmpresas ? [lista.length] : undefined },
    { id: 'visao', rotulo: 'Jornada' },
    { id: 'liberacoes', rotulo: 'Liberações', badge: podeCadastros ? [pendentes.length, nDecidir ? 'warn' : undefined] : undefined },
    { id: 'cadastro', rotulo: 'Fase de cadastro', badge: podeCadastros ? [regs.length] : undefined },
    { id: 'encaminhadas', rotulo: 'Encaminhadas', badge: nConv == null ? undefined : [nConv] },
  ];

  return (
    <main className="dg5" data-dashboard="empresas">
      {linhaAberta ? (
        <div className="wrap">
          <PerfilEmpresa key={linhaAberta.e.id} api={api} linha={linhaAberta} podeAnalise={podeAnalise} podeCaptacao={podeCaptacao}
            podePassar={podePassar} passar={(p) => setPassando({ id: linhaAberta.e.id, passagem: p })} fechar={() => setAberta(null)} />
        </div>
      ) : aberta && empresas.dados ? (
        <div className="wrap"><div className="notice err" role="alert">Empresa não encontrada ou sem permissão. <button type="button" className="btn sm" onClick={() => setAberta(null)}>Voltar ao Dash Geral</button></div></div>
      ) : (
      <div className="wrap">
        <header className="hdr">
          <div className="hdr-top">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}>
              <span className="eyebrow">SISTEMA PAI · VISÃO UNIFICADA</span>
              <h1>Dash Geral de Empresas</h1>
              <p>{DESCRICAO[aba]}</p>
            </div>
            <div className="hdr-actions">
              <span className="status" role="status"><span className="sq" />{carregando ? 'Atualizando…' : atualizadoEm ? `Dados reais · ${atualizadoEm.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : 'Dados reais do sistema'}</span>
              {podeCaptacao && <>
                <label className="sr" htmlFor="dx-periodo">Período do Diagnóstico</label>
                <select id="dx-periodo" className="hsel" value={periodo} onChange={(e) => setPeriodo(e.target.value as Periodo)} title="Período usado para captação e encaminhamentos do Diagnóstico">
                  <option value="24h">Diagnóstico · 24 horas</option>
                  <option value="7d">Diagnóstico · 7 dias</option>
                  <option value="30d">Diagnóstico · 30 dias</option>
                </select>
              </>}
              <button type="button" className="hbtn" disabled={carregando} onClick={() => void carregar()}>Atualizar</button>
              {podeEmpresas && <button type="button" className="hbtn white" disabled={!lista.length} onClick={exportarCsv}>Exportar CSV</button>}
              {podeLiberar && podeCadastros && <button type="button" className="hbtn mint" onClick={() => setAba('liberacoes')}>Liberar cadastros{nDecidir ? ` (${nDecidir})` : ''}</button>}
            </div>
          </div>
          <nav className="tabs" role="tablist" aria-label="Seções do Dash Geral">
            {abas.map((t) => (
              <button key={t.id} type="button" role="tab" id={`dx-tab-${t.id}`} aria-controls="dx-view" aria-selected={aba === t.id} className="tab" onClick={() => setAba(t.id)}>
                {t.rotulo}{t.badge && <span className={`badge${t.badge[1] ? ` ${t.badge[1]}` : ''}`}>{t.badge[0]}</span>}
              </button>
            ))}
          </nav>
        </header>

        <section className="dg-view dx" id="dx-view" role="tabpanel" aria-labelledby={`dx-tab-${aba}`} tabIndex={-1}>
          {aba === 'visao' && (
            <>
              <div className="cks cks6">
                <Kpi rotulo="Empresas no sistema" valor={podeEmpresas ? lista.length : null} sub="cadastradas na Central de Análise" cor="#0E3A34" />
                <Kpi rotulo="Aguardando liberação" valor={podeCadastros ? pendentes.length : null} sub={podeCadastros ? `${nDecidir} para decidir · ${pendentes.length - nDecidir} com complemento` : ''} cor="#D97706" />
                <Kpi rotulo="Encaminhadas" valor={nConv} sub={`pelo Diagnóstico · ${periodo === '24h' ? '24 h' : periodo === '7d' ? '7 dias' : '30 dias'}`} cor="#0284C7" />
                <Kpi rotulo="Em análise ou revisão" valor={podeEmpresas ? (porEtapa.EM_AUDITORIA || 0) + (porEtapa.EM_REVISAO || 0) : null} sub="análise DISEC em andamento" cor="#7C3AED" />
                <Kpi rotulo="Notas publicadas" valor={podeEmpresas ? porEtapa.PUBLICADA || 0 : null} sub="resultado DISEC publicado" cor="#059669" />
                <Kpi rotulo="Pendências abertas" valor={podeEmpresas ? pend.docs + pend.revisoes + pend.tarefas : null} sub={podeEmpresas ? `${pend.docs} doc. · ${pend.revisoes} rev. · ${pend.tarefas} tarefas` : 'documentos, revisões e tarefas'} cor="#E5484D" />
              </div>

              <div className="split2">
                <div className="card">
                  <div className="between"><div><h2>Jornada única das empresas</h2><p className="sub">Tudo passa por aqui: cadastro, liberação, captação no Diagnóstico, encaminhamento e as etapas da Central de Análise.</p></div></div>
                  <Jornada etapas={jornada} />
                </div>
                <div className="card">
                  <div><h2>O que precisa de você</h2><p className="sub">Itens que dependem de uma decisão ou ação da equipe.</p></div>
                  <div className="dx-todo">
                    <Afazer cor="#D97706" titulo="Cadastros para liberar" valor={podeCadastros ? nDecidir : null} acao="Abrir liberações" onClick={() => setAba('liberacoes')} />
                    <Afazer cor="#14574B" titulo="Análises aguardando publicação" valor={podeEmpresas ? porEtapa.CONCLUIDA || 0 : null} acao="Ver empresas" onClick={() => setAba('empresas')} />
                    <Afazer cor="#D97706" titulo="Análises em revisão" valor={podeEmpresas ? porEtapa.EM_REVISAO || 0 : null} acao="Ver empresas" onClick={() => setAba('empresas')} />
                    <Afazer cor="#E5484D" titulo="Documentos pendentes" valor={podeEmpresas ? pend.docs : null} acao="Ver empresas" onClick={() => setAba('empresas')} />
                    <Afazer cor="#0284C7" titulo="Oportunidades em análise no Diagnóstico" valor={oportunidades.dados ? Number(oportunidades.dados.ANALYSIS) || 0 : null} acao="Abrir Diagnóstico" href="/#diagnostico-empresarial" />
                  </div>
                </div>
              </div>

              <div className="card">
                <div><h2>Empresas por etapa da Central de Análise</h2><p className="sub">Distribuição atual de todas as empresas cadastradas.</p></div>
                {podeEmpresas ? <Distribuicao total={lista.length} contagem={porEtapa} /> : <SemAcesso />}
              </div>
              <Erros fontes={[['Empresas', empresas], ['Cadastros', cadastros], ['Diagnóstico', oportunidades]]} />
            </>
          )}

          {aba === 'liberacoes' && (podeCadastros
            ? <Liberacoes pendentes={pendentes} erro={cadastros.erro} podeLiberar={podeLiberar} abrir={setAnalisando} />
            : <div className="card"><SemAcesso /></div>)}

          {aba === 'cadastro' && (podeCadastros
            ? <FaseCadastro regs={regs} erro={cadastros.erro} podeLiberar={podeLiberar} abrir={setAnalisando} />
            : <div className="card"><SemAcesso /></div>)}

          {aba === 'encaminhadas' && (podeCaptacao
            ? <Encaminhadas itens={encaminhadas.dados ?? []} erro={encaminhadas.erro ?? oportunidades.erro} rollup={oportunidades.dados} empresas={empresas.dados} />
            : <div className="card"><SemAcesso /></div>)}

          {aba === 'empresas' && (podeEmpresas
            ? <EmpresasCards linhas={linhas} erro={empresas.erro} abrir={(e) => setAberta(e.id)} passar={(l, p) => setPassando({ id: l.e.id, passagem: p })} podePassar={podePassar} />
            : <div className="card"><SemAcesso /></div>)}
        </section>
      </div>
      )}

      {passando && linhaPassando && (
        <ProtocoloModal
          key={`${passando.id}:${passando.passagem.etapa}`}
          api={api}
          linha={linhaPassando}
          passagem={passando.passagem}
          autor={autor}
          leCadastro={podeAnalise}
          fechar={() => setPassando(null)}
          concluido={(p) => { setPassando(null); avisar(`Protocolo ${p.protocol} registrado: ${linhaPassando.e.name}.`); void carregar(); }}
        />
      )}
      {analisando && (
        <LiberacaoModal
          key={analisando.id}
          api={api}
          cadastro={analisando}
          podeLiberar={podeLiberar}
          fechar={() => setAnalisando(null)}
          concluido={(texto) => { setAnalisando(null); avisar(texto); void carregar(); }}
        />
      )}
      <div className="toasts" aria-live="polite">
        {toasts.map((t) => <div key={t.id} className={`toast${t.erro ? ' err' : ''}`}>{t.texto}</div>)}
      </div>
    </main>
  );
}

function Kpi({ rotulo, valor, sub, cor }: { rotulo: string; valor: number | null; sub: string; cor: string }) {
  return (
    <div className="ck" style={{ ['--k' as any]: cor }}>
      <span className="l">{rotulo}</span>
      <strong>{valor == null ? '—' : valor.toLocaleString('pt-BR')}</strong>
      <span className="s">{valor == null ? 'sem acesso a esta fonte' : sub}</span>
    </div>
  );
}

function SemAcesso() {
  return <div className="empty"><b>Sem acesso</b><span>{SEM_ACESSO}</span></div>;
}

function Erros({ fontes }: { fontes: Array<[string, Fonte<unknown>]> }) {
  const com = fontes.filter(([, f]) => f.erro);
  if (!com.length) return null;
  return <div className="notice err" role="alert">{com.map(([n, f]) => <div key={n}><b>{n}:</b> {f.erro}</div>)}</div>;
}

function Jornada({ etapas }: { etapas: ReturnType<typeof montarJornada> }) {
  const max = Math.max(1, ...etapas.map((e) => e.valor ?? 0));
  let fonte = '';
  return (
    <ol className="dx-jor">
      {etapas.map((e, i) => {
        const cab = e.fonte !== fonte ? (fonte = e.fonte) : null;
        return (
          <li key={e.id}>
            {cab && <div className="dx-jor-src">{cab}</div>}
            <div className="dx-jor-row" title={e.ajuda}>
              <span className="fnx-n" style={{ ['--c' as any]: e.cor }}>{i + 1}</span>
              <div className="dx-jor-l"><b>{e.rotulo}</b><small>{e.ajuda}</small></div>
              <div className="dx-jor-lane"><div className="dx-jor-bar" style={{ width: e.valor == null ? 0 : `${Math.max(e.valor ? 4 : 0, (e.valor / max) * 100)}%`, background: e.cor }} /></div>
              <strong className="dx-jor-v">{e.valor == null ? <span className="mut" title={SEM_ACESSO}>—</span> : e.valor.toLocaleString('pt-BR')}</strong>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function Afazer({ cor, titulo, valor, acao, onClick, href }: { cor: string; titulo: string; valor: number | null; acao: string; onClick?: () => void; href?: string }) {
  return (
    <div className="dx-todo-i" style={{ ['--k' as any]: cor }}>
      <strong>{valor == null ? '—' : valor}</strong>
      <span>{titulo}{valor == null && <small className="mut"> · sem acesso</small>}</span>
      {href ? <a className="btn sm" href={href} target="_top">{acao}</a> : <button type="button" className="btn sm" disabled={valor == null} onClick={onClick}>{acao}</button>}
    </div>
  );
}

function Distribuicao({ total, contagem }: { total: number; contagem: Record<string, number> }) {
  if (!total) return <div className="empty"><b>Nenhuma empresa cadastrada</b><span>As empresas aparecem aqui quando são criadas na Central de Análise ou encaminhadas pelo Diagnóstico.</span></div>;
  const presentes = [...ORDEM_ANALISE, ...Object.keys(contagem).filter((k) => !ORDEM_ANALISE.includes(k))].filter((k) => contagem[k]);
  return (
    <>
      <div className="stack" role="img" aria-label={presentes.map((k) => `${rotuloEtapa(k)}: ${contagem[k]}`).join(', ')}>
        {presentes.map((k) => <span key={k} style={{ flex: contagem[k], background: COR_ANALISE[k] ?? '#60756F' }} title={`${rotuloEtapa(k)}: ${contagem[k]}`}>{contagem[k]}</span>)}
      </div>
      <div className="row">{presentes.map((k) => <span key={k} className="chip"><span className="sw" style={{ background: COR_ANALISE[k] ?? '#60756F' }} />{rotuloEtapa(k)} · <b>{contagem[k]}</b></span>)}</div>
    </>
  );
}

function CartaoCadastro({ c, podeLiberar, abrir }: { c: Cadastro; podeLiberar: boolean; abrir: (c: Cadastro) => void }) {
  const p = c.declaredProfile || {};
  const nome = c.full_name || c.login;
  const abertos = (c.complements || []).filter((x) => !x.cancelledAt && !x.respondedAt).length;
  return (
    <div className="crow dx-reg" style={{ ['--g' as any]: COR_CADASTRO[c.state] ?? '#94A3B8' }}>
      <div className="c-id dx-who">
        <span className="av" style={{ ['--c' as any]: COR_CADASTRO[c.state] ?? '#14574B' }}>{iniciais(nome)}</span>
        <div><b>{nome}</b><span>{c.login}</span></div>
      </div>
      <div className="c-id"><b>{p.organization || 'Organização não informada'}</b><span>{p.purpose || 'Finalidade não informada'}</span></div>
      <span className="tag" style={{ background: `color-mix(in srgb, ${COR_CADASTRO[c.state] ?? '#94A3B8'} 14%, #fff)`, color: COR_CADASTRO[c.state] ?? '#60756F' }}>{CADASTRO[c.state] ?? c.state}</span>
      <div className="c-id"><b>{telefone(p.phone) || '—'}</b><span>{c.source === 'CAPTURE' ? 'Via captação' : 'Pedido direto'} · {c.protocol || '—'}</span></div>
      <div className="dx-act">
        <span className="mut">Pedido em {dataCurta(c.requested_at)}{abertos ? ` · ${abertos} complemento(s) aberto(s)` : ''}</span>
        <button type="button" className={decidivel(c) && podeLiberar ? 'btn-lead' : 'btn sm'} onClick={() => abrir(c)}>
          {decidivel(c) && podeLiberar ? 'Analisar e liberar' : 'Ver pedido'}
        </button>
      </div>
    </div>
  );
}

function Liberacoes({ pendentes, erro, podeLiberar, abrir }: { pendentes: Cadastro[]; erro: string | null; podeLiberar: boolean; abrir: (c: Cadastro) => void }) {
  const ordem = [...pendentes].sort((a, b) => Date.parse(a.requested_at || '') - Date.parse(b.requested_at || ''));
  return (
    <div className="card">
      <div className="between">
        <div><h2>Fila de liberações</h2><p className="sub">Do pedido mais antigo para o mais novo. Liberar, recusar ou pedir complemento exige justificativa e confirmação de senha. Pedidos com complemento aberto aguardam a resposta do solicitante.</p></div>
        {!podeLiberar && <span className="chip a">Somente consulta: sua sessão não pode decidir liberações</span>}
      </div>
      {erro && <div className="notice err" role="alert">{erro}</div>}
      {ordem.length
        ? <div className="dx-list">{ordem.map((c) => <CartaoCadastro key={c.id} c={c} podeLiberar={podeLiberar} abrir={abrir} />)}</div>
        : !erro && <div className="empty"><b>Nenhum cadastro aguardando liberação</b><span>Quando alguém confirmar o e-mail de um pedido, ele aparece aqui.</span></div>}
    </div>
  );
}

function FaseCadastro({ regs, erro, podeLiberar, abrir }: { regs: Cadastro[]; erro: string | null; podeLiberar: boolean; abrir: (c: Cadastro) => void }) {
  const [filtro, setFiltro] = useState('');
  const cont = contar(regs, (c) => c.state) ?? {};
  const vis = filtro ? regs.filter((c) => c.state === filtro) : regs;
  return (
    <>
      <div className="cks cks5">
        {ORDEM_CADASTRO.map((k) => <Kpi key={k} rotulo={CADASTRO[k]} valor={cont[k] || 0} sub={k === 'EMAIL_PENDING' ? 'código enviado, sem confirmação' : k === 'PENDING_REVIEW' ? 'e-mail confirmado' : k === 'COMPLEMENT_REQUIRED' ? 'aguardando o solicitante' : k === 'APPROVED' ? 'acesso concedido' : 'pedido encerrado'} cor={COR_CADASTRO[k]} />)}
      </div>
      <div className="card">
        <div className="between">
          <div><h2>Pedidos de cadastro</h2><p className="sub">Os 100 pedidos mais recentes, em todas as fases.</p></div>
          <div className="row" role="group" aria-label="Filtrar por fase">
            <button type="button" className="chipb" aria-pressed={!filtro} onClick={() => setFiltro('')}>Todos <b>{regs.length}</b></button>
            {ORDEM_CADASTRO.filter((k) => cont[k]).map((k) => <button key={k} type="button" className="chipb" aria-pressed={filtro === k} onClick={() => setFiltro(k)}>{CADASTRO[k]} <b>{cont[k]}</b></button>)}
          </div>
        </div>
        {erro && <div className="notice err" role="alert">{erro}</div>}
        {vis.length
          ? <div className="dx-list">{vis.map((c) => <CartaoCadastro key={c.id} c={c} podeLiberar={podeLiberar} abrir={abrir} />)}</div>
          : !erro && <div className="empty"><b>Nenhum pedido de cadastro</b><span>Os pedidos chegam pelo link de publicação da chamada.</span></div>}
      </div>
    </>
  );
}

function Encaminhadas({ itens, erro, rollup, empresas }: { itens: Encaminhada[]; erro: string | null; rollup: Record<string, number> | null; empresas: Empresa[] | null }) {
  const porId = new Map((empresas ?? []).map((e) => [e.id, e]));
  return (
    <>
      <div className="card">
        <div><h2>Funil de captação do Diagnóstico</h2><p className="sub">Oportunidades criadas pelo formulário público no período escolhido.</p></div>
        {rollup ? (
          <div className="cks cks6">
            {[...ORDEM_OPORTUNIDADE, 'DISCARDED'].map((k) => <Kpi key={k} rotulo={OPORTUNIDADE[k] ?? k} valor={Number(rollup[k]) || 0} sub={k === 'CONVERTED' ? 'viraram empresa no sistema' : k === 'DISCARDED' ? 'fora do processo' : 'no Diagnóstico Empresarial'} cor={COR_OPORTUNIDADE[k] ?? '#60756F'} />)}
          </div>
        ) : erro ? null : <p className="sub">Carregando…</p>}
      </div>
      <div className="card">
        <div className="between">
          <div><h2>Empresas encaminhadas</h2><p className="sub">Cada diagnóstico convertido, a empresa criada e a etapa atual dela na Central de Análise.</p></div>
          <a className="btn sm" href="/#diagnostico-empresarial" target="_top">Abrir Diagnóstico Empresarial ↗</a>
        </div>
        {erro && <div className="notice err" role="alert">{erro}</div>}
        {itens.length ? (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead><tr><th>ORGANIZAÇÃO</th><th>EMPRESA NO SISTEMA</th><th>ETAPA ATUAL</th><th>RESPONSÁVEL</th><th>ENCAMINHADA EM</th></tr></thead>
              <tbody>
                {itens.map((it) => {
                  const emp = it.empresaId ? porId.get(it.empresaId) : undefined;
                  const et = emp ? etapaEmpresa(emp) : null;
                  return (
                    <tr key={`${it.instancia}:${it.id}`}>
                      <td><b>{it.organizacao || 'Organização não informada'}</b><div className="mut">{it.setor || 'Setor não informado'}</div></td>
                      <td>{it.empresaNome || emp?.name || <span className="mut">Vínculo indisponível</span>}</td>
                      <td>{et ? <span className="tag" style={{ background: `color-mix(in srgb, ${COR_ANALISE[et] ?? '#60756F'} 14%, #fff)`, color: COR_ANALISE[et] ?? '#60756F' }}>{rotuloEtapa(et)}</span> : <span className="mut">{empresas ? 'Sem acesso à empresa' : 'Sem acesso às empresas'}</span>}</td>
                      <td>{emp?.assignedName || <span className="mut">—</span>}</td>
                      <td>{dataCurta(it.atualizado_em)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : !erro && <div className="empty"><b>Nenhuma empresa encaminhada no período</b><span>Encaminhe pelo Diagnóstico Empresarial (Inteligência de Captação → Encaminhar ao sistema).</span></div>}
      </div>
    </>
  );
}
