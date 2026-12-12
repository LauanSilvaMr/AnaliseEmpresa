/** Abas "Ao vivo" e "Web-Forms". */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useDomainRealtime } from '../../shared/useDomainRealtime';
import type { ContextoDiag } from './contexto';
import { GraficoLinhas, Kpi, Pilha, Vazio } from './Graficos';
import { childPeriodQuery } from '../child-period.mjs';
import {
  ETAPAS, ha, lerJson, num, pct, rotuloMomento, type SessaoAoVivo,
} from './formato';

const COR_ETAPA = ['#059669', '#0284C7', '#7C3AED', '#D97706', '#DB2777'];
/** Eventos observados entre leituras reais do servidor (nada é simulado). */
type TipoEvento = 'entrada' | 'etapa' | 'saida';
interface Evento { em: number; chave: string; sessao: string; tipo: TipoEvento; texto: string }
const EVC: Record<TipoEvento, string> = { entrada: '#0284C7', etapa: '#059669', saida: '#94A3B8' };
const EVL: Record<TipoEvento, string> = { entrada: 'Entrada', etapa: 'Etapa', saida: 'Saída' };
const chaveSessao = (s: SessaoAoVivo) => `${s.instancia}:${s.sessao}`;

export function AoVivo({ c }: { c: ContextoDiag }) {
  const [sessoes, setSessoes] = useState<SessaoAoVivo[]>([]);
  const [janela, setJanela] = useState(15);
  const [pausado, setPausado] = useState(false);
  const [lidoEm, setLidoEm] = useState<number | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [agora, setAgora] = useState(Date.now());
  const [ordem, setOrdem] = useState('recente');
  const [filtro, setFiltro] = useState<'all' | 'id' | 'anon'>('all');
  const emCurso = useRef(false);
  const anterior = useRef<Map<string, SessaoAoVivo> | null>(null);
  const [eventos, setEventos] = useState<Evento[]>([]);
  const [selecionada, setSelecionada] = useState<string | null>(null);

  const registrarEventos = useCallback((novas: SessaoAoVivo[]) => {
    const atual = new Map(novas.map((x) => [chaveSessao(x), x]));
    const antes = anterior.current;
    anterior.current = atual;
    if (!antes) return; // primeira leitura: só estado inicial, sem eventos
    const t = Date.now(), ev: Evento[] = [];
    for (const [k, x] of atual) {
      const id = String(x.sessao).slice(0, 8), velho = antes.get(k);
      if (!velho) ev.push({ em: t, chave: k, sessao: id, tipo: 'entrada', texto: `entrou com presença na etapa ${x.etapa}` });
      else if (x.etapa > velho.etapa) ev.push({ em: t, chave: k, sessao: id, tipo: 'etapa', texto: x.etapa >= 5 ? 'chegou ao resultado' : `avançou para a etapa ${x.etapa} · ${ETAPAS[x.etapa - 1] ?? ''}` });
    }
    for (const [k, x] of antes) if (!atual.has(k)) ev.push({ em: t, chave: k, sessao: String(x.sessao).slice(0, 8), tipo: 'saida', texto: `saiu da presença na etapa ${x.etapa}` });
    if (ev.length) setEventos((e) => [...e, ...ev].slice(-60));
  }, []);

  const carregar = useCallback(async () => {
    if (emCurso.current || document.hidden) return;
    emCurso.current = true;
    try {
      const res = await c.api(`/api/filho/analitica?${childPeriodQuery(c.periodo)}&formato=ao-vivo`);
      const d = await lerJson(res);
      if (!res.ok) throw new Error(d?.detail || 'Monitoramento temporariamente indisponível.');
      const lidas: SessaoAoVivo[] = Array.isArray(d?.ao_vivo) ? d.ao_vivo : [];
      setSessoes(lidas);
      registrarEventos(lidas);
      if (typeof d?.janela_presenca === 'number') setJanela(d.janela_presenca);
      setLidoEm(Date.now()); setErro(null);
    } catch (e: any) { if (e?.name !== 'AbortError') setErro(e?.message || 'Monitoramento ao vivo indisponível.'); }
    finally { emCurso.current = false; }
  }, [c.api, c.periodo, registrarEventos]);

  useEffect(() => {
    if (pausado) return;
    void carregar();
    const t = window.setInterval(() => void carregar(), 10000);
    return () => window.clearInterval(t);
  }, [pausado, carregar]);
  useDomainRealtime(['child'], () => {
    if (!pausado) void carregar();
  }, { enabled: !pausado });
  useEffect(() => { const t = window.setInterval(() => setAgora(Date.now()), 1000); return () => window.clearInterval(t); }, []);

  const n = sessoes.length;
  const porEtapa = [1, 2, 3, 4, 5].map((k) => sessoes.filter((s) => s.etapa === k));
  const media = n ? Math.round(sessoes.reduce((s, x) => s + (Number(x.segundos_ativos) || 0), 0) / n) : 0;
  const ident = sessoes.filter((s) => s.identificado).length;
  const lista = sessoes.filter((s) => filtro === 'all' || (filtro === 'id' ? s.identificado : !s.identificado))
    .slice().sort((a, b) => ordem === 'etapa' ? b.etapa - a.etapa : ordem === 'ativo' ? b.segundos_ativos - a.segundos_ativos : Date.parse(b.ultima_interacao) - Date.parse(a.ultima_interacao));
  const picos = Array.isArray(c.analitica?.picos) ? c.analitica!.picos : [];
  const porDia = picos.length > 1 && Date.parse(picos.at(-1)!.momento) - Date.parse(picos[0].momento) > 2 * 86400e3;
  const mediaPicos = picos.length ? picos.reduce((s, p) => s + (Number(p.sessoes) || 0), 0) / picos.length : 0;
  const sel = sessoes.find((x) => chaveSessao(x) === selecionada) ?? null;
  const evSel = sel ? eventos.filter((e) => e.chave === selecionada).slice(-6).reverse() : [];
  const feed = eventos.slice(-14).reverse();
  const mediaEtapa = (i: number) => porEtapa[i].length ? Math.round(porEtapa[i].reduce((s, x) => s + (Number(x.segundos_ativos) || 0), 0) / porEtapa[i].length) : 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="note b">
        <span><strong style={{ fontSize: 11, letterSpacing: '.06em', background: '#D2E4EB', padding: '2px 7px', borderRadius: 4, marginRight: 8 }}>AO VIVO</strong>Sessões com sinal de presença nos últimos {janela} s, só de quem aceitou o termo de uso. Atualiza a cada 10 s.</span>
        <span className="row">
          <span className={`live-dot${pausado ? ' off' : ''}`} />
          <span style={{ fontWeight: 600 }}>{pausado ? 'Pausado' : lidoEm ? `Ao vivo · leitura ${ha(new Date(lidoEm).toISOString(), agora)}` : 'Conectando…'}</span>
          <button type="button" className="btn sm" onClick={() => setPausado(!pausado)}>{pausado ? 'Retomar' : 'Pausar'}</button>
          <button type="button" className="btn sm" onClick={() => void carregar()} disabled={pausado}>Recarregar agora</button>
        </span>
      </div>
      {erro && <div className="notice err" role="alert">{erro}</div>}

      <section className="k4" aria-label="Indicadores ao vivo">
        <div className="hero" style={{ padding: 16, gap: 8 }}>
          <div className="between"><span style={{ fontSize: 12, fontWeight: 600, color: '#B9D3CB' }}>Online agora ({janela} s)</span><span className={`live-dot${pausado ? ' off' : ''}`} /></div>
          <span style={{ fontSize: 40, fontWeight: 800, lineHeight: 1 }}>{n}</span>
          <Pilha partes={[{ rotulo: 'Identificadas', valor: ident, cor: '#7FD4BD', tinta: '#0E3A34' }, { rotulo: 'Anônimas', valor: n - ident, cor: '#D97706' }]} />
          <span className="m">{pct(ident, n)}% identificadas</span>
        </div>
        <Kpi rotulo="Tempo ativo médio na etapa" valor={`${media} s`} sub={<><div className="track" style={{ height: 6, margin: '4px 0' }}><div className="fill" style={{ width: `${Math.min(100, pct(media, c.analitica?.janela_abandono ?? 120))}%`, background: '#0284C7' }} /></div>{pct(media, c.analitica?.janela_abandono ?? 120)}% do limite de abandono ({c.analitica?.janela_abandono ?? 120} s)</>} cor="#0284C7" />
        <Kpi rotulo="Na etapa de resultado" valor={porEtapa[4].length} sub="sessões chegando ao fim" cor="#7C3AED" />
        <Kpi rotulo="No período" valor={num(c.analitica?.metricas?.concluidos)} sub={`concluídos · ${num(c.analitica?.metricas?.taxa_desistencia)}% de desistência`} cor="#D97706" />
      </section>

      <div className="split">
        <section className="card" aria-label="Evolução do período">
          <div className="between"><div><h2>Sessões com presença no período</h2><p className="sub">Linha tracejada: média do período.</p></div>
            <div className="row" style={{ fontSize: 12, color: 'var(--muted)' }}><span>Pico <strong style={{ color: 'var(--ink)' }}>{num(Math.max(0, ...picos.map((p) => Number(p.sessoes) || 0)))}</strong></span><span>Média <strong style={{ color: 'var(--ink)' }}>{num(mediaPicos)}</strong></span></div>
          </div>
          {picos.length ? <GraficoLinhas rotulos={picos.map((p) => rotuloMomento(p.momento, porDia))} series={[{ chave: 'on', rotulo: 'Sessões', cor: '#0284C7', valores: picos.map((p) => Number(p.sessoes) || 0) }]} altura={200} referencia={mediaPicos} totais={false} marcaAtual ticksX={4} preenchimento={0.12} aria="Sessões com presença no período" />
            : <Vazio>Nenhuma presença registrada neste período.</Vazio>}
        </section>
        <section className="card" aria-label="Funil ao vivo">
          <div><h2>Funil ao vivo</h2><p className="sub">Sessões em cada etapa agora e tempo ativo médio nela.</p></div>
          {n ? <GraficoLinhas rotulos={ETAPAS.map((_, i) => `Etapa ${i + 1}`)} series={[{ chave: 'on', rotulo: 'Sessões agora', cor: '#0284C7', valores: porEtapa.map((b) => b.length) }]} altura={170} totais={false} preenchimento={0.14} ticksX={5} aria="Sessões em cada etapa agora" tituloDica={(i) => `${i + 1}. ${ETAPAS[i]}`} /> : null}
          <div className="lvstrip">{ETAPAS.map((s, i) => <div key={s}><i style={{ background: COR_ETAPA[i] }} /><span>{i + 1}. {s}</span><b>{porEtapa[i].length}</b><small>{mediaEtapa(i)} s</small></div>)}</div>
        </section>
      </div>

      <div className="split">
      <section className="card" aria-label="Sessões em preenchimento">
        <div className="between">
          <div><h2>Empresas em preenchimento</h2><p className="sub">Clique em uma sessão para ver o detalhe. Sem interação por {c.analitica?.janela_abandono ?? 120} s, a sessão conta como abandono.</p></div>
          <label className="f" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>Ordenar
            <select className="in" value={ordem} onChange={(e) => setOrdem(e.target.value)} style={{ height: 34 }}><option value="recente">Interação mais recente</option><option value="etapa">Etapa mais avançada</option><option value="ativo">Mais tempo ativo</option></select>
          </label>
        </div>
        <div className="row" role="group" aria-label="Filtrar sessões">
          {([['all', 'Todas', n], ['id', 'Identificadas', ident], ['anon', 'Anônimas', n - ident]] as const).map(([k, l, v]) => (
            <button type="button" key={k} className="chipb" aria-pressed={filtro === k} onClick={() => setFiltro(k)}>{l} <b>{v}</b></button>
          ))}
        </div>
        {lista.length ? (
          <div className="tbl-wrap"><table className="tbl" style={{ minWidth: 720 }}>
            <thead><tr><th>SESSÃO</th><th>ETAPA ATUAL</th><th style={{ width: 220 }}>SEGUNDOS ATIVOS NA ETAPA</th><th>ÚLTIMA INTERAÇÃO</th></tr></thead>
            <tbody>{lista.map((s) => (
              <tr key={chaveSessao(s)} onClick={() => setSelecionada(chaveSessao(s))} style={{ cursor: 'pointer', ...(chaveSessao(s) === selecionada ? { background: '#EAF4EF' } : {}) }}>
                <td><code style={{ fontWeight: 600 }}>{String(s.sessao).slice(0, 8)}</code> <span className="tag" style={s.identificado ? { background: '#EAF4EF', color: '#14574B' } : { background: '#F1F5F3', color: '#60756F' }}>{s.identificado ? 'Identificada' : 'Anônima'}</span><div className="muted" style={{ fontSize: 12 }}>{s.instancia}</div></td>
                <td><div className="segs">{[1, 2, 3, 4, 5].map((k) => <span key={k} style={{ background: k < s.etapa ? '#059669' : k === s.etapa ? '#0E3A34' : '#E1EAE6' }} />)}</div><div style={{ fontSize: 12, marginTop: 4 }}>{s.etapa}/5 · {ETAPAS[s.etapa - 1] ?? ''}</div></td>
                <td><div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><div className="track" style={{ flex: 1, height: 6 }}><div className="fill" style={{ width: `${Math.min(100, pct(s.segundos_ativos, 120))}%`, background: s.segundos_ativos >= 100 ? '#D97706' : '#059669' }} /></div><strong className="num" style={{ minWidth: 48 }}>{s.segundos_ativos} s</strong></div></td>
                <td><strong>{ha(s.ultima_interacao, agora)}</strong></td>
              </tr>
            ))}</tbody>
          </table></div>
        ) : <Vazio>{n ? 'Nenhuma sessão neste filtro.' : `Nenhuma sessão ativa nos últimos ${janela} segundos.`}</Vazio>}
      </section>
      <aside style={{ display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
        {sel && (
          <section className="card" aria-label="Sessão selecionada">
            <div className="between">
              <div><span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '.08em', color: 'var(--muted)' }}>SESSÃO SELECIONADA</span><h2 style={{ marginTop: 4 }}><code style={{ fontSize: 18 }}>{String(sel.sessao).slice(0, 8)}</code></h2><p className="sub">Instância {sel.instancia}</p></div>
              <button type="button" className="btn ghost sm" aria-label="Fechar detalhe" onClick={() => setSelecionada(null)}>Fechar</button>
            </div>
            <div className="row">
              <span className="tag" style={sel.identificado ? { background: '#EAF4EF', color: '#14574B' } : { background: '#F1F5F3', color: '#60756F' }}>{sel.identificado ? 'Identificada' : 'Anônima'}</span>
              <span className="tag" style={{ background: '#EDF4F7', color: '#285B70' }}>Última interação {ha(sel.ultima_interacao, agora)}</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: '.06em', color: 'var(--muted)' }}>ETAPAS</span>
              {ETAPAS.map((e, i) => {
                const st = i < sel.etapa - 1 ? 'feita' : i === sel.etapa - 1 ? 'agora' : 'pendente';
                return (
                  <div key={e} style={{ display: 'grid', gridTemplateColumns: '150px minmax(0,1fr) 70px', gap: 10, alignItems: 'center', fontSize: 12 }}>
                    <span style={st === 'agora' ? { fontWeight: 700 } : st === 'pendente' ? { color: 'var(--muted)' } : undefined}>{i + 1}. {e}</span>
                    <div className="track" style={{ height: 8 }}><div className="fill" style={{ width: st === 'feita' ? '100%' : st === 'agora' ? `${Math.min(100, pct(sel.segundos_ativos, 180))}%` : '0%', background: st === 'agora' ? '#0E3A34' : COR_ETAPA[i] }} /></div>
                    <span className="num">{st === 'agora' ? `${sel.segundos_ativos} s` : st === 'feita' ? 'feita' : '—'}</span>
                  </div>
                );
              })}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: '.06em', color: 'var(--muted)' }}>EVENTOS DA SESSÃO</span>
              {evSel.length ? evSel.map((e, i) => <div key={i} style={{ fontSize: 13 }}><span className="sw" style={{ background: EVC[e.tipo] }} />{e.texto} <span style={{ color: 'var(--muted)' }}>· {ha(new Date(e.em).toISOString(), agora)}</span></div>)
                : <span style={{ fontSize: 13, color: 'var(--muted)' }}>Sem eventos observados desde que o painel abriu.</span>}
            </div>
          </section>
        )}
        <section className="card" aria-label="Eventos em tempo real">
          <div className="between"><h3>Eventos em tempo real</h3><span className="chip">{eventos.length}</span></div>
          <div className="row" style={{ gap: '6px 12px', fontSize: 11, color: 'var(--muted)' }}>{(Object.keys(EVL) as TipoEvento[]).map((k) => <span key={k}><span className="sw" style={{ background: EVC[k] }} />{EVL[k]}</span>)}</div>
          {feed.length ? (
            <ol className="feed">{feed.map((e, i) => (
              <li key={`${e.em}-${i}`}><span className="feed-dot" style={{ background: EVC[e.tipo] }} /><div>
                <div style={{ fontSize: 13 }}><button type="button" className="linkbtn" onClick={() => setSelecionada(e.chave)}><code>{e.sessao}</code></button> {e.texto}</div>
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>{EVL[e.tipo]} · {ha(new Date(e.em).toISOString(), agora)}</div>
              </div></li>
            ))}</ol>
          ) : <p className="sub" style={{ margin: 0 }}>As entradas, os avanços de etapa e as saídas aparecem aqui conforme o servidor registra, a cada leitura.</p>}
        </section>
      </aside>
      </div>
    </div>
  );
}

export function WebForms({ revisao }: { revisao: number }) {
  const [recarga, setRecarga] = useState(0);
  const [copiado, setCopiado] = useState(false);
  const [dispositivo, setDispositivo] = useState<'desktop' | 'mobile'>('desktop');
  const [cheia, setCheia] = useState(false);
  const link = `${window.location.origin}/diagnostico`;
  const reiniciar = () => {
    // Recarregar sozinho restaura o rascunho. Limpa só este formulário antes de remontar o iframe.
    for (const key of ['adtis_filho_draft_v1', 'adtis_filho_person_v1', 'adtis_filho_consent_at_v1', 'adtis_filho_rev_v1', 'adtis_filho_max_stage_v1']) {
      window.localStorage.removeItem(key);
    }
    window.sessionStorage.removeItem('adtis_filho_sid_v1');
    setRecarga((r) => r + 1);
  };
  useEffect(() => {
    if (!cheia) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setCheia(false); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [cheia]);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <section className="card">
        <div><h2>Link do formulário</h2><p className="sub">Endereço público do diagnóstico.</p></div>
        <div className="row" style={{ background: 'var(--soft)', border: '1px solid var(--line)', borderRadius: 10, padding: '8px 8px 8px 14px' }}>
          <code style={{ flex: '1 1 320px', minWidth: 0, overflowWrap: 'anywhere' }}>{link}</code>
          <button type="button" className="btn pri" onClick={() => { void navigator.clipboard?.writeText(link); setCopiado(true); }}>{copiado ? 'Link copiado ✓' : 'Copiar link'}</button>
        </div>
      </section>
      <section className={`card${cheia ? ' wf-full' : ''}`} aria-label="Formulário Web-Forms em funcionamento" style={{ gap: 12 }}>
        <div className="between">
          <div><h2>Formulário em funcionamento</h2><p className="sub">É o formulário público real. Cada etapa concluída aparece no painel, a sessão entra no Ao vivo e o resultado gera lead, oportunidade e alerta.</p></div>
          <div className="row">
            <div role="group" aria-label="Dispositivo" style={{ display: 'flex', background: 'var(--bg)', borderRadius: 8, padding: 3 }}>
              {([['desktop', 'Computador'], ['mobile', 'Celular']] as const).map(([v, l]) => (
                <button type="button" key={v} className="btn sm" aria-pressed={dispositivo === v} onClick={() => setDispositivo(v)} style={{ border: 0, ...(dispositivo === v ? { background: '#fff', boxShadow: '0 1px 2px rgba(13,41,37,.1)' } : { background: 'transparent', color: 'var(--muted)' }) }}>{l}</button>
              ))}
            </div>
            <button type="button" className="btn sm" onClick={reiniciar}>Reiniciar</button>
            <a className="btn sm" href="/diagnostico" target="_blank" rel="noopener noreferrer" style={{ display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}>Abrir em nova aba ↗</a>
            <button type="button" className="btn pri sm" onClick={() => setCheia(!cheia)}>{cheia ? 'Sair da tela cheia' : 'Tela cheia'}</button>
          </div>
        </div>
        <div className={`wf-browser${dispositivo === 'mobile' ? ' m' : ''}`}>
          <div className="wf-bar"><span className="wf-dots"><i /><i /><i /></span><span className="wf-url">{link.replace(/^https?:\/\//, '')}</span></div>
          <iframe key={`${revisao}-${recarga}`} className="wf-frame" src={`/pages/sistema-filho.html?_rev=${revisao}`} title="Sistema Filho — Diagnóstico Empresarial" />
        </div>
      </section>
    </div>
  );
}
