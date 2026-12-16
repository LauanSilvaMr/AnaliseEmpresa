import { useState } from 'react';
import type { EChartsOption } from 'echarts';
import { Search, Download, Eye, ShieldAlert } from 'lucide-react';
import type {
  ActiveSessionRecord,
  OverviewSnapshot,
  TimezoneOption,
} from '../../../../shared/analyticsTypes';
import { EChartPanel } from '../EChartPanel';
import {
  exportRowsToCsv,
  formatDuration,
  formatNumber,
  formatSystemName,
  formatTimestamp,
} from '../../utils/formatters';

interface TrafficViewProps {
  snapshot: OverviewSnapshot;
  comparePrevious: boolean;
  onSeedPrototype: () => void;
}

export function TrafficVisitorsView({ snapshot, comparePrevious, onSeedPrototype }: TrafficViewProps) {
  const [sortBy, setSortBy] = useState<'views' | 'unique_visitors' | 'exit_rate_percent'>('views');
  const [searchRoute, setSearchRoute] = useState('');

  const filteredPages = snapshot.top_pages
    .filter((p) => p.page_id.toLowerCase().includes(searchRoute.toLowerCase()))
    .sort((a, b) => b[sortBy] - a[sortBy]);

  const authSessions = snapshot.sessions.filter((s) => s.user_type === 'autenticado').length;
  const anonSessions = snapshot.sessions.filter((s) => s.user_type === 'anonimo').length;
  const avgEngagement =
    snapshot.sessions.length > 0
      ? Math.round(snapshot.sessions.reduce((acc, s) => acc + s.engagement_seconds, 0) / snapshot.sessions.length)
      : 0;

  const trafficOption: EChartsOption = {
    tooltip: { trigger: 'axis' },
    legend: { top: 0, right: 0, textStyle: { color: '#4A6560', fontSize: 11 } },
    grid: { left: 42, right: 20, top: 34, bottom: 52 },
    dataZoom: [
      { type: 'inside', start: 0, end: 100 },
      { type: 'slider', height: 18, bottom: 6, borderColor: '#E1EAE6' },
    ],
    xAxis: {
      type: 'category',
      data: snapshot.timeseries.map((t) => t.bucket),
      axisLabel: { color: '#4A6560', fontSize: 11, fontFamily: 'JetBrains Mono' },
    },
    yAxis: {
      type: 'value',
      splitLine: { lineStyle: { color: '#E1EAE6', type: 'dashed' } },
      axisLabel: { color: '#4A6560', fontSize: 11, fontFamily: 'JetBrains Mono' },
    },
    series: [
      {
        name: 'Pageviews',
        type: 'line',
        data: snapshot.timeseries.map((t) => t.pageviews),
        itemStyle: { color: '#14574B' },
        lineStyle: { width: 2.5, color: '#14574B' },
        areaStyle: { color: 'rgba(143, 220, 198, 0.28)' },
      },
      ...(comparePrevious
        ? [
            {
              name: 'Pageviews Anterior',
              type: 'line' as const,
              data: snapshot.timeseries.map((t) => t.prev_pageviews),
              lineStyle: { type: 'dashed' as const, color: '#2F9B83' },
              itemStyle: { color: '#2F9B83' },
            },
          ]
        : []),
    ],
  };

  const deviceOption: EChartsOption = {
    tooltip: { trigger: 'item' },
    legend: { bottom: 0, textStyle: { color: '#4A6560', fontSize: 11 } },
    series: [
      {
        name: 'Dispositivos',
        type: 'pie',
        radius: ['45%', '72%'],
        center: ['50%', '44%'],
        itemStyle: { borderColor: '#FFFFFF', borderWidth: 2 },
        color: ['#14574B', '#2F9B83', '#8FDCC6'],
        label: { show: false },
        data: ['desktop', 'mobile', 'tablet'].map((dev) => ({
          name: dev,
          value: snapshot.devices
            .filter((d) => d.device === dev)
            .reduce((acc, d) => acc + d.sessions, 0),
        })),
      },
    ],
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#0D2925]">02. Tráfego e Visitantes (Prioridade 1)</h2>
          <p className="text-xs text-[#4A6560]">
            Visitantes únicos são estimados por sessão/usuário autorizado · Bloqueadores de rastreamento podem reduzir cobertura anônima
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            exportRowsToCsv(
              'adtis-v4-paginas.csv',
              ['Rota', 'Sistema', 'Visualizações', 'Únicos Est.', 'Engajamento Médio (s)', 'Taxa Saída (%)'],
              filteredPages.map((p) => [p.page_id, formatSystemName(p.system), p.views, p.unique_visitors, p.avg_engagement_sec, p.exit_rate_percent]),
            )
          }
          className="px-3.5 py-2 text-xs font-semibold bg-white border border-[#E1EAE6] hover:bg-[#F1F5F3] text-[#14574B] rounded-md flex items-center gap-1.5"
        >
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Exportar Ranking CSV</span>
        </button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E1EAE6] rounded-lg p-4">
          <div className="text-xs text-[#4A6560]">Pageviews Totais</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-[#0D2925] mt-1">{formatNumber(snapshot.kpis.pageviews)}</div>
          <div className="text-[11px] text-[#4A6560] mt-1">{snapshot.top_pages.length} rotas únicas</div>
        </div>
        <div className="bg-white border border-[#E1EAE6] rounded-lg p-4">
          <div className="text-xs text-[#4A6560]">Visitantes Únicos Est.</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-[#0D2925] mt-1">{formatNumber(snapshot.kpis.estimated_unique_visitors)}</div>
          <div className="text-[11px] text-[#4A6560] mt-1">{authSessions} autenticados · {anonSessions} anônimos</div>
        </div>
        <div className="bg-white border border-[#E1EAE6] rounded-lg p-4">
          <div className="text-xs text-[#4A6560]">Sessões (Ativas / Total)</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-[#0D2925] mt-1">
            {snapshot.kpis.sessions_active} / {snapshot.kpis.sessions_total}
          </div>
          <div className="text-[11px] text-[#4A6560] mt-1">Heartbeat TTL 90s</div>
        </div>
        <div className="bg-white border border-[#E1EAE6] rounded-lg p-4">
          <div className="text-xs text-[#4A6560]">Engajamento Médio</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-[#0D2925] mt-1">{formatDuration(avgEngagement)}</div>
          <div className="text-[11px] text-[#4A6560] mt-1">Por sessão ativa/recente</div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2">
          <EChartPanel
            title="Série Temporal de Pageviews"
            subtitle="Granularidade adaptativa ao período selecionado"
            option={trafficOption}
            height={280}
            isEmpty={snapshot.kpis.pageviews === 0}
            onEmptyAction={onSeedPrototype}
            emptyActionLabel="Ativar Protótipo (3 Sistemas)"
            tableColumns={[
              { key: 'bucket', label: 'Janela', align: 'left' },
              { key: 'pageviews', label: 'Pageviews', align: 'right' },
              { key: 'prev_pageviews', label: 'Anterior', align: 'right' },
            ]}
            tableRows={snapshot.timeseries}
            ariaSummary="Série temporal de pageviews."
          />
        </div>
        <div className="lg:col-span-1">
          <EChartPanel
            title="Segmentação por Dispositivo"
            subtitle="Desktop, mobile e tablet"
            option={deviceOption}
            height={280}
            isEmpty={snapshot.devices.length === 0}
            tableColumns={[
              { key: 'device', label: 'Dispositivo', align: 'left' },
              { key: 'os', label: 'SO', align: 'left' },
              { key: 'browser', label: 'Navegador', align: 'left' },
              { key: 'sessions', label: 'Sessões', align: 'right' },
            ]}
            tableRows={snapshot.devices}
            ariaSummary="Distribuição de sessões por categoria de dispositivo."
          />
        </div>
      </div>

      {/* Ranking Table */}
      <section className="bg-white border border-[#E1EAE6] rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-[15px] font-semibold text-[#0D2925]">Ranking de Páginas, Entrada/Saída e Tendência</h3>
            <p className="text-xs text-[#4A6560]">Ordene por volume, visitantes únicos ou taxa de saída</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#4A6560] absolute left-2.5 top-2.5" aria-hidden="true" />
              <input
                type="text"
                value={searchRoute}
                onChange={(e) => setSearchRoute(e.target.value)}
                placeholder="Filtrar rota..."
                className="pl-8 pr-3 py-1.5 text-xs bg-white border border-[#E1EAE6] rounded-md text-[#0D2925] focus:outline-2 focus:outline-[#14574B]"
              />
            </div>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              className="px-3 py-1.5 text-xs bg-white border border-[#E1EAE6] rounded-md text-[#0D2925]"
              aria-label="Ordenar ranking de páginas"
            >
              <option value="views">Ordenar: Visualizações</option>
              <option value="unique_visitors">Ordenar: Únicos</option>
              <option value="exit_rate_percent">Ordenar: Taxa de Saída</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto border border-[#E1EAE6] rounded-md">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-[#F1F5F3] text-[#0D2925]">
              <tr>
                <th className="py-2.5 px-3 font-semibold border-b border-[#E1EAE6]">Rota Normalizada</th>
                <th className="py-2.5 px-3 font-semibold border-b border-[#E1EAE6]">Sistema</th>
                <th className="py-2.5 px-3 font-semibold border-b border-[#E1EAE6] text-right">Pageviews</th>
                <th className="py-2.5 px-3 font-semibold border-b border-[#E1EAE6] text-right">Únicos Est.</th>
                <th className="py-2.5 px-3 font-semibold border-b border-[#E1EAE6] text-right">Engajamento Médio</th>
                <th className="py-2.5 px-3 font-semibold border-b border-[#E1EAE6] text-right">Taxa de Saída</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E1EAE6]">
              {filteredPages.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-[#4A6560]">
                    Nenhuma rota encontrada para o filtro informado.
                  </td>
                </tr>
              ) : (
                filteredPages.map((p) => (
                  <tr key={`${p.system}:${p.page_id}`} className="hover:bg-[#F1F5F3]/60">
                    <td className="py-2.5 px-3 font-mono text-[11px] text-[#0D2925]">{p.page_id}</td>
                    <td className="py-2.5 px-3 text-[#4A6560]">{formatSystemName(p.system)}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{p.views}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{p.unique_visitors}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatDuration(p.avg_engagement_sec)}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{p.exit_rate_percent}%</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

interface LiveSessionsViewProps {
  snapshot: OverviewSnapshot;
  timezone: TimezoneOption;
  isPaused: boolean;
  onTogglePause: () => void;
}

export function LiveSessionsView({ snapshot, timezone, isPaused, onTogglePause }: LiveSessionsViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'ativa' | 'ociosa' | 'encerrada'>('all');
  const [selectedSession, setSelectedSession] = useState<ActiveSessionRecord | null>(null);

  const filtered = snapshot.sessions.filter((s) => {
    if (statusFilter !== 'all' && s.status !== statusFilter) return false;
    if (search) {
      const q = search.toLowerCase();
      return (
        s.session_id.toLowerCase().includes(q) ||
        s.current_page.toLowerCase().includes(q) ||
        s.geo_city.toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#0D2925]">03. Sessões ao Vivo</h2>
          <p className="text-xs text-[#4A6560]">
            Identificadores pseudônimos · Timeline de navegação sanitizada (sem captura de texto digitado ou gravação de tela)
          </p>
        </div>
        <button
          type="button"
          onClick={onTogglePause}
          className="px-3.5 py-2 text-xs font-semibold bg-white border border-[#E1EAE6] hover:bg-[#F1F5F3] text-[#14574B] rounded-md"
        >
          {isPaused ? 'Retomar Atualizações' : 'Pausar Lista'}
        </button>
      </div>

      <div className="bg-white border border-[#E1EAE6] rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-3.5 h-3.5 text-[#4A6560] absolute left-3 top-2.5" aria-hidden="true" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por session_id, rota ou cidade..."
            className="w-full pl-8 pr-3 py-1.5 text-xs border border-[#E1EAE6] rounded-md text-[#0D2925] focus:outline-2 focus:outline-[#14574B]"
          />
        </div>
        <div className="flex items-center gap-1 bg-[#F1F5F3] border border-[#E1EAE6] p-0.5 rounded-md">
          {(['all', 'ativa', 'ociosa', 'encerrada'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1 text-xs font-medium rounded whitespace-nowrap ${
                statusFilter === st ? 'bg-white text-[#0D2925] border border-[#E1EAE6]' : 'text-[#4A6560]'
              }`}
            >
              {st === 'all' ? 'Todas' : st.charAt(0).toUpperCase() + st.slice(1)}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className={`${selectedSession ? 'lg:col-span-7' : 'lg:col-span-12'} bg-white border border-[#E1EAE6] rounded-lg overflow-hidden`}>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-[#F1F5F3] text-[#0D2925]">
                <tr>
                  <th className="py-2.5 px-3 font-semibold border-b border-[#E1EAE6]">Sessão Pseudônima</th>
                  <th className="py-2.5 px-3 font-semibold border-b border-[#E1EAE6]">Sistema / Rota Atual</th>
                  <th className="py-2.5 px-3 font-semibold border-b border-[#E1EAE6]">Origem / Dispositivo</th>
                  <th className="py-2.5 px-3 font-semibold border-b border-[#E1EAE6]">Local Aprox.</th>
                  <th className="py-2.5 px-3 font-semibold border-b border-[#E1EAE6] text-right">Duração</th>
                  <th className="py-2.5 px-3 font-semibold border-b border-[#E1EAE6] text-right">Timeline</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E1EAE6]">
                {filtered.map((s) => (
                  <tr
                    key={s.session_id}
                    className={`hover:bg-[#F1F5F3]/70 ${
                      selectedSession?.session_id === s.session_id ? 'bg-[#F1F5F3]' : ''
                    }`}
                  >
                    <td className="py-2.5 px-3">
                      <div className="font-mono text-[11px] font-medium text-[#0D2925]">{s.session_id}</div>
                      <div className="text-[11px] text-[#4A6560]">
                        {s.status} · {s.user_type} {s.user_id ? `(${s.user_id})` : ''}
                      </div>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-[#0D2925]">{formatSystemName(s.system)}</div>
                      <div className="font-mono text-[11px] text-[#4A6560] truncate max-w-[200px]">{s.current_page}</div>
                    </td>
                    <td className="py-2.5 px-3 text-[#4A6560]">
                      <div>{s.acquisition_source}</div>
                      <div className="text-[11px]">
                        {s.device_type} · {s.browser}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-[#4A6560]">
                      {s.geo_city}/{s.geo_state}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#0D2925]">
                      <div>{formatDuration(s.duration_seconds)}</div>
                      <div className="text-[11px] text-[#4A6560]">{s.events_count} ev</div>
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedSession(s)}
                        className="px-2.5 py-1 text-xs font-medium text-[#14574B] border border-[#E1EAE6] rounded hover:bg-white inline-flex items-center gap-1"
                      >
                        <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Ver</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {selectedSession && (
          <aside className="lg:col-span-5 bg-white border border-[#E1EAE6] rounded-lg p-5 space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-[#E1EAE6] pb-3">
              <div>
                <h3 className="text-sm font-bold text-[#0D2925]">Timeline da Sessão</h3>
                <p className="text-xs font-mono text-[#4A6560]">{selectedSession.session_id}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedSession(null)}
                className="text-xs font-medium text-[#14574B] hover:underline"
              >
                Fechar
              </button>
            </div>
            <div className="text-xs text-[#4A6560] space-y-1">
              <div>Sistema: {formatSystemName(selectedSession.system)} · Origem: {selectedSession.origin}</div>
              <div>Ambiente: {selectedSession.viewport} · {selectedSession.os} · {selectedSession.browser}</div>
              <div>Rotas anteriores: {selectedSession.previous_pages.join(' → ') || 'Primeira página'}</div>
            </div>
            <div className="divide-y divide-[#E1EAE6] max-h-[380px] overflow-y-auto">
              {selectedSession.timeline.map((item) => (
                <div key={item.event_id} className="py-2.5 text-xs space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#14574B]">{item.event_name}</span>
                    <span className="font-mono tabular-nums text-[11px] text-[#4A6560]">
                      {formatTimestamp(item.occurred_at, timezone)}
                    </span>
                  </div>
                  <div className="font-mono text-[11px] text-[#0D2925]">{item.page_id}</div>
                </div>
              ))}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}

export function GeolocationView({ snapshot }: { snapshot: OverviewSnapshot }) {
  const stateMap = new Map<string, { state: string; sessions: number; active: number }>();
  for (const r of snapshot.geo_regions) {
    const cur = stateMap.get(r.state) || { state: r.state, sessions: 0, active: 0 };
    cur.sessions += r.sessions;
    cur.active += r.active_sessions;
    stateMap.set(r.state, cur);
  }
  const byState = Array.from(stateMap.values()).sort((a, b) => b.sessions - a.sessions);

  const geoOption: EChartsOption = {
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    grid: { left: 60, right: 24, top: 20, bottom: 32 },
    xAxis: {
      type: 'category',
      data: byState.map((s) => s.state),
      axisLabel: { color: '#0D2925', fontSize: 12, fontFamily: 'JetBrains Mono' },
    },
    yAxis: {
      type: 'value',
      splitLine: { lineStyle: { color: '#E1EAE6', type: 'dashed' } },
      axisLabel: { color: '#4A6560', fontSize: 11, fontFamily: 'JetBrains Mono' },
    },
    series: [
      {
        name: 'Sessões Totais',
        type: 'bar',
        barMaxWidth: 28,
        data: byState.map((s) => s.sessions),
        itemStyle: { color: '#14574B' },
      },
      {
        name: 'Sessões Ativas',
        type: 'bar',
        barMaxWidth: 28,
        data: byState.map((s) => s.active),
        itemStyle: { color: '#8FDCC6' },
      },
    ],
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-[#0D2925]">04. Geolocalização Aproximada</h2>
        <p className="text-xs text-[#4A6560]">
          Distribuição regional por UF e cidade · Regra LGPD ativa: supressão automática de células pequenas (&lt; 2 sessões) para mitigar reidentificação
        </p>
      </div>

      <div className="bg-white border border-[#E1EAE6] rounded-lg p-4 flex items-start gap-2.5 text-xs text-[#0D2925]">
        <ShieldAlert className="w-4 h-4 text-[#14574B] shrink-0 mt-0.5" aria-hidden="true" />
        <span>
          <strong>Limitação técnica documentada:</strong> A geolocalização por IP é aproximada, pode divergir em redes corporativas ou VPNs e não deve ser interpretada como localização GPS precisa.
        </span>
      </div>

      <EChartPanel
        title="Densidade de Sessões por Unidade Federativa (Brasil)"
        subtitle="Sessões históricas vs. sessões ativas"
        option={geoOption}
        height={280}
        isEmpty={byState.length === 0}
        tableColumns={[
          { key: 'state', label: 'UF', align: 'left' },
          { key: 'sessions', label: 'Sessões Totais', align: 'right' },
          { key: 'active', label: 'Sessões Ativas', align: 'right' },
        ]}
        tableRows={byState}
        csvFilename="adtis-v4-geolocalizacao-uf.csv"
        ariaSummary="Gráfico de barras de sessões por estado brasileiro."
      />

      <section className="bg-white border border-[#E1EAE6] rounded-lg p-5">
        <h3 className="text-[15px] font-semibold text-[#0D2925] mb-3">Detalhamento por Cidade / Região</h3>
        <div className="overflow-x-auto border border-[#E1EAE6] rounded-md">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-[#F1F5F3] text-[#0D2925]">
              <tr>
                <th className="py-2.5 px-3 font-semibold border-b border-[#E1EAE6]">País</th>
                <th className="py-2.5 px-3 font-semibold border-b border-[#E1EAE6]">UF</th>
                <th className="py-2.5 px-3 font-semibold border-b border-[#E1EAE6]">Cidade Aproximada</th>
                <th className="py-2.5 px-3 font-semibold border-b border-[#E1EAE6] text-right">Sessões</th>
                <th className="py-2.5 px-3 font-semibold border-b border-[#E1EAE6] text-right">Ativas</th>
                <th className="py-2.5 px-3 font-semibold border-b border-[#E1EAE6]">Privacidade</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E1EAE6]">
              {snapshot.geo_regions.map((g, idx) => (
                <tr key={idx} className="hover:bg-[#F1F5F3]/60">
                  <td className="py-2.5 px-3">{g.country}</td>
                  <td className="py-2.5 px-3 font-mono">{g.state}</td>
                  <td className="py-2.5 px-3">{g.city}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{g.sessions}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{g.active_sessions}</td>
                  <td className="py-2.5 px-3 text-[#4A6560]">
                    {g.suppressed_small_cell ? 'Célula suprimida (LGPD)' : 'Agregação segura'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
