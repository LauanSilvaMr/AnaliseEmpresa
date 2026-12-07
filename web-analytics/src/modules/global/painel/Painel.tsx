/**
 * Painel V5 do Web Analytics Global: casca (toolbar, hero, navegação por áreas e grade)
 * derivada do modelo HTML aprovado, ligada aos filtros, ao SSE/WebSocket e às ações reais.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { DashboardWidgetConfig, PeriodOption, SystemId, TimezoneOption } from '../../../../../shared/analyticsTypes';
import type { WsConnectionStatus } from '../../../utils/realtimeWsClient';
import { AREAS, type Area } from './Base';
import type { ContextoPainel } from './contexto';
import { baixarCsv, dataHora, dec, num } from './formato';
import { S01Executiva, S02Trafego, S03Sessoes, S04Territorio } from './SecoesAudiencia';
import { S05Produto, S06Jornadas, S07Experiencia } from './SecoesProduto';
import { S08Apis, S09Infra, S10Incidentes, S11Logs } from './SecoesConfiabilidade';
import { S12Seguranca, S13Operacoes, S14Relatorios, S15Personalizacao, S16Inteligencia, SAArquitetura } from './SecoesGovernanca';

export type FiltroAmbiente = 'all' | 'production' | 'staging' | 'prototype';
export type FiltroUsuario = 'all' | 'autenticado' | 'anonimo';
export type FiltroDispositivo = 'all' | 'desktop' | 'mobile' | 'tablet';

export interface FiltrosPainel {
  sistema: SystemId | 'all';
  periodo: PeriodOption;
  ambiente: FiltroAmbiente;
  usuario: FiltroUsuario;
  dispositivo: FiltroDispositivo;
  fuso: TimezoneOption;
  comparar: boolean;
}

export interface PainelProps {
  /** Contexto com o snapshot real; null enquanto o primeiro snapshot não chega. */
  ctx: ContextoPainel | null;
  filtros: FiltrosPainel;
  aoFiltrar: <K extends keyof FiltrosPainel>(chave: K, valor: FiltrosPainel[K]) => void;
  sse: 'conectado' | 'reconectando' | 'pausado';
  ws: WsConnectionStatus;
  ultimaAtualizacao: string | null;
  obsoleto: boolean;
  pausado: boolean;
  aoPausar: () => void;
  erro: string;
  widgets: DashboardWidgetConfig[];
  prototipo: {
    incluir: boolean;
    aoIncluir: (v: boolean) => void;
    stream: boolean;
    aoStream: () => void;
    aoGerar: () => void;
    aoLimpar: () => void;
  };
}

interface DefSecao {
  id: string;
  area: Area;
  render: (c: ContextoPainel, visivel: boolean) => ReactNode;
}

const SECOES: DefSecao[] = [
  { id: 's01', area: 'overview', render: (c) => <S01Executiva c={c} /> },
  { id: 's02', area: 'audience', render: (c) => <S02Trafego c={c} /> },
  { id: 's03', area: 'audience', render: (c) => <S03Sessoes c={c} /> },
  { id: 's04', area: 'audience', render: (c) => <S04Territorio c={c} /> },
  { id: 's05', area: 'product', render: (c) => <S05Produto c={c} /> },
  { id: 's06', area: 'product', render: (c) => <S06Jornadas c={c} /> },
  { id: 's07', area: 'product', render: (c) => <S07Experiencia c={c} /> },
  { id: 's08', area: 'reliability', render: (c) => <S08Apis c={c} /> },
  { id: 's09', area: 'reliability', render: (c) => <S09Infra c={c} /> },
  { id: 's10', area: 'reliability', render: (c) => <S10Incidentes c={c} /> },
  { id: 's11', area: 'reliability', render: (c) => <S11Logs c={c} /> },
  { id: 's12', area: 'governance', render: (c, v) => <S12Seguranca c={c} visivel={v} /> },
  { id: 's13', area: 'governance', render: (c) => <S13Operacoes c={c} /> },
  { id: 's14', area: 'governance', render: (c) => <S14Relatorios c={c} /> },
  { id: 's15', area: 'governance', render: (c) => <S15Personalizacao c={c} /> },
  { id: 's16', area: 'governance', render: () => <S16Inteligencia /> },
  { id: 'sA', area: 'governance', render: (c) => <SAArquitetura c={c} /> },
];

/** sec_01 ↔ s01; o apêndice de arquitetura não é um widget configurável. */
const idWidget = (secao: string) => (secao === 'sA' ? null : `sec_${secao.slice(1)}`);

function Relogio({ fuso }: { fuso: TimezoneOption }) {
  const [agora, setAgora] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setAgora(new Date()), 1000);
    return () => window.clearInterval(t);
  }, []);
  return (
    <div className="clock-readout" aria-live="off">
      <strong>{agora.toLocaleTimeString('pt-BR', { timeZone: fuso, hour12: false })}</strong>
      <span>{agora.toLocaleDateString('pt-BR', { timeZone: fuso, weekday: 'short', day: '2-digit', month: 'short' })}</span>
    </div>
  );
}

function variacao(p: number | null | undefined, sufixo: string) {
  if (typeof p !== 'number' || !Number.isFinite(p)) return <em>sem base de comparação</em>;
  if (Math.abs(p) < 0.5) return <em>estável {sufixo}</em>;
  return <em className={p > 0 ? 'up' : 'down'}>{p > 0 ? '▲' : '▼'} {dec(Math.abs(p), 0)}% {sufixo}</em>;
}

export function Painel(props: PainelProps) {
  const { ctx, filtros, aoFiltrar, sse, ws, ultimaAtualizacao, obsoleto, pausado, aoPausar, erro, widgets, prototipo } = props;
  const snap = ctx?.snap ?? null;
  const [area, setArea] = useState<Area | 'all'>('all');
  const [busca, setBusca] = useState('');
  const [semBusca, setSemBusca] = useState<Set<string>>(new Set());
  const gradeRef = useRef<HTMLDivElement>(null);

  const visiveisPorWidget = useMemo(() => {
    const m = new Map(widgets.map((w) => [w.id, w.visible]));
    return (secao: string) => {
      const w = idWidget(secao);
      return w == null ? true : m.get(w) !== false;
    };
  }, [widgets]);

  // A busca percorre o texto já renderizado de cada seção (inclusive as ocultas).
  const termo = busca.trim().toLocaleLowerCase('pt-BR');
  useLayoutEffect(() => {
    const grade = gradeRef.current;
    if (!grade || !termo) {
      setSemBusca((atual) => (atual.size ? new Set() : atual));
      return;
    }
    const fora = new Set<string>();
    grade.querySelectorAll<HTMLElement>('[data-slot]').forEach((el) => {
      if (!(el.textContent ?? '').toLocaleLowerCase('pt-BR').includes(termo)) fora.add(el.dataset.slot!);
    });
    setSemBusca((atual) => (atual.size === fora.size && [...fora].every((x) => atual.has(x)) ? atual : fora));
  }, [termo, snap]);

  const exibir = (s: DefSecao) => visiveisPorWidget(s.id) && (area === 'all' || s.area === area) && !semBusca.has(s.id);
  const visiveis = SECOES.filter(exibir);
  const contagem = visiveis.filter((s) => s.id !== 'sA').length;

  const exportarCsv = () => {
    const grade = gradeRef.current;
    if (!grade) return;
    const linhas: string[][] = [];
    grade.querySelectorAll<HTMLElement>('[data-slot]').forEach((slot) => {
      if (slot.hidden) return;
      const titulo = slot.querySelector('h2')?.textContent?.trim() ?? slot.dataset.slot ?? '';
      slot.querySelectorAll('table').forEach((tabela) => {
        const cartao = tabela.closest('.card')?.querySelector('h3')?.textContent?.trim() ?? '';
        linhas.push([`${titulo}${cartao ? ' — ' + cartao : ''}`]);
        tabela.querySelectorAll('tr').forEach((tr) => {
          linhas.push([...tr.querySelectorAll('th,td')].map((cel) => (cel.textContent ?? '').trim()));
        });
        linhas.push([]);
      });
    });
    if (!linhas.length) return;
    const carimbo = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
    baixarCsv(`web-analytics-global-${carimbo}.csv`, linhas);
  };

  const rotuloSse = sse === 'conectado' ? 'SSE Conectado' : sse === 'pausado' ? 'Stream Pausado' : 'Reconectando SSE';
  const tomSse = sse === 'conectado' ? '' : sse === 'pausado' ? ' off' : ' warn';
  const rotuloWs = ws === 'conectado' ? 'OK' : ws === 'pausado' ? 'pausado' : 'reconectando';

  return (
    <main data-dashboard="analytics" className="wa5">
      <header className="toolbar">
        <div className="brand">ADTIS<span style={{ fontSize: 12, letterSpacing: 0 }}> V4</span></div>
        <b>Web Analytics</b>
        <span className={`live${tomSse}`} role="status"><i aria-hidden="true" />{rotuloSse}</span>
        <div className="end" />
        <div className="wa-clock">
          <label className="clock-label" htmlFor="waTimezone">Fuso</label>
          <select id="waTimezone" aria-label="Fuso horário da interface" value={filtros.fuso} onChange={(e) => aoFiltrar('fuso', e.target.value as TimezoneOption)}>
            <option value="America/Fortaleza">Fortaleza (UTC−3)</option>
            <option value="UTC">UTC</option>
          </select>
          <Relogio fuso={filtros.fuso} />
        </div>
        <select aria-label="Filtrar sistema monitorado" value={filtros.sistema} onChange={(e) => aoFiltrar('sistema', e.target.value as SystemId | 'all')}>
          <option value="all">Todos os sistemas</option>
          <option value="adtis_principal">ADTIS Principal</option>
          <option value="sistema_filho">Sistema Filho</option>
          <option value="portal_empresa">Portal Empresa</option>
          <option value="adtis_v4_analytics">Console V4</option>
        </select>
        <select aria-label="Filtrar período" value={filtros.periodo} onChange={(e) => aoFiltrar('periodo', e.target.value as PeriodOption)}>
          <option value="15m">15 minutos</option>
          <option value="1h">1 hora</option>
          <option value="24h">24 horas</option>
          <option value="7d">7 dias</option>
          <option value="30d">30 dias</option>
        </select>
        <select aria-label="Filtrar ambiente" value={filtros.ambiente} onChange={(e) => aoFiltrar('ambiente', e.target.value as FiltroAmbiente)}>
          <option value="all">Todos ambientes</option>
          <option value="production">Produção</option>
          <option value="staging">Homologação</option>
          <option value="prototype">Protótipo</option>
        </select>
        <select aria-label="Filtrar tipo de usuário" value={filtros.usuario} onChange={(e) => aoFiltrar('usuario', e.target.value as FiltroUsuario)}>
          <option value="all">Todos usuários</option>
          <option value="autenticado">Autenticados</option>
          <option value="anonimo">Anônimos</option>
        </select>
        <select aria-label="Filtrar dispositivo" value={filtros.dispositivo} onChange={(e) => aoFiltrar('dispositivo', e.target.value as FiltroDispositivo)}>
          <option value="all">Todos dispositivos</option>
          <option value="desktop">Desktop</option>
          <option value="mobile">Mobile</option>
          <option value="tablet">Tablet</option>
        </select>
        <label className="chk"><input type="checkbox" checked={filtros.comparar} onChange={(e) => aoFiltrar('comparar', e.target.checked)} />Comparar período</label>
        <button type="button" onClick={aoPausar}>{pausado ? 'Retomar' : 'Pausar'}</button>
        <button type="button" onClick={exportarCsv} disabled={!snap} title="Exporta as tabelas das seções visíveis">Exportar CSV</button>
        <div className="status-line" style={{ flexBasis: '100%' }}>
          <span>WebSocket <b>{rotuloWs}</b></span>
          {snap?.realtime_transport?.mode === 'postgres_listen_notify' && <span>· PG LISTEN/NOTIFY</span>}
          {ultimaAtualizacao && <span>· atualizado às <b>{dataHora(ultimaAtualizacao, filtros.fuso, 'hora')}</b></span>}
          {obsoleto && <span className="stale">· Dados obsoletos (sem atualização há mais de 16 s)</span>}
        </div>
      </header>

      <div className="shell">
        {erro && <p role="alert" className="alerta-topo">{erro}</p>}
        {prototipo.incluir && <div role="status" className="aviso-topo">Modo demonstrativo: os dados de protótipo incluídos não representam a operação real.</div>}
        {!prototipo.incluir && snap?.counts?.real_events === 0 && <div role="status" className="aviso-topo neutro">Nenhum dado real capturado neste ambiente. Métricas sem observação aparecem como indisponíveis.</div>}

        <section className="hero">
          <div>
            <div className="eyebrow"><span className="pulse" />INTELIGÊNCIA DE PRODUTO · OBSERVABILIDADE</div>
            <h1>Central de inteligência analítica</h1>
            <p>ADTIS Principal, Sistema Filho, Portal Empresa e Console V4 — telemetria real recebida pelo servidor.</p>
            <div className="chips">
              <span>{snap ? `${snap.system_summary?.length ?? 0} sistemas com dados` : '4 sistemas monitorados'}</span>
              <span>16 seções</span>
              <span>{snap ? (snap.has_prototype_data && prototipo.incluir ? 'Inclui protótipo' : 'Dados reais') : 'Aguardando snapshot'}</span>
            </div>
          </div>
          <div className="stats">
            <div className="stat"><p>Sessões ativas</p><strong>{num(snap?.kpis?.sessions_active)}</strong><em>{snap ? `${num(snap?.kpis?.online_users)} usuários online` : '—'}</em></div>
            <div className="stat"><p>Req / min</p><strong>{num(snap?.kpis?.requests_per_minute)}</strong><em>{snap?.kpis?.service_availability_percent != null ? `disponibilidade ${dec(snap.kpis.service_availability_percent, 2)}%` : 'disponibilidade não medida'}</em></div>
            <div className="stat"><p>Eventos / min</p><strong>{num(snap?.kpis?.events_per_minute)}</strong>{snap?.kpi_deltas ? variacao(snap.kpi_deltas.events_percent, 'vs. período anterior') : <em>—</em>}</div>
          </div>
        </section>

        <div className="controls">
          <span className="origem">Origem dos dados: reais <b>{num(snap?.counts?.real_events ?? 0)}</b> · protótipo <b>{num(snap?.counts?.prototype_events ?? 0)}</b></span>
          <div className="end">
            <label><input type="checkbox" checked={prototipo.incluir} onChange={(e) => prototipo.aoIncluir(e.target.checked)} />Exibir dados de protótipo</label>
            <button type="button" onClick={prototipo.aoGerar}>Gerar carga protótipo</button>
            <button type="button" className={prototipo.stream ? 'active' : undefined} aria-pressed={prototipo.stream} onClick={prototipo.aoStream}>
              {prototipo.stream ? 'Stream protótipo: ativo' : 'Stream protótipo: desligado'}
            </button>
            {snap?.has_prototype_data && <button type="button" className="perigo" onClick={prototipo.aoLimpar}>Limpar protótipo</button>}
          </div>
        </div>
        <nav className="area-nav" aria-label="Áreas do painel">
          <div className="area-tabs">
            {AREAS.map(([id, rotulo, cor]) => (
              <button key={id} type="button" data-area={id} aria-pressed={area === id} style={{ '--tab-accent': cor } as CSSProperties} onClick={() => setArea(id)}>
                {id !== 'all' && <i aria-hidden="true" />}{rotulo}
              </button>
            ))}
          </div>
          <label className="search-box">
            <span aria-hidden="true">⌕</span>
            <input type="search" placeholder="Buscar métrica, rota ou seção" aria-label="Buscar no painel" value={busca} onChange={(e) => setBusca(e.target.value)} />
          </label>
          <span className="area-count">{contagem} de 16 seções</span>
        </nav>

        {!ctx ? (
          <p role="status" className="conectando">Conectando ao canal SSE de Analytics em tempo real…</p>
        ) : (
          <div className="grid" ref={gradeRef}>
            {SECOES.map((s) => {
              const ver = exibir(s);
              return (
                <div key={s.id} data-slot={s.id} hidden={!ver} style={{ display: ver ? 'contents' : 'none' }}>
                  {s.render(ctx, ver)}
                </div>
              );
            })}
            {visiveis.length === 0 && <div className="empty-results">Nenhuma seção corresponde aos filtros de apresentação.</div>}
          </div>
        )}

        <div className="footer">
          ADTIS V4 · Web Analytics Global. Valores calculados pelo servidor a partir de eventos capturados; campos sem medição aparecem como “—”.
          {snap && <> Snapshot gerado em {dataHora(snap.generated_at, filtros.fuso)} · cursor {num(snap.cursor)}.</>}
        </div>
      </div>
    </main>
  );
}
