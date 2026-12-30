import { useState } from 'react';
import type { EChartsOption } from 'echarts';
import { ArrowRight, Info, ChevronRight } from 'lucide-react';
import type {
  DashboardWidgetConfig,
  MetricDefinition,
  OverviewSnapshot,
  TimezoneOption,
} from '../../../../shared/analyticsTypes';
import { EChartPanel } from '../EChartPanel';
import { formatDuration, formatNumber, formatSystemName, formatTimestamp } from '../../utils/formatters';

interface GlobalOverviewViewProps {
  snapshot: OverviewSnapshot;
  widgets: DashboardWidgetConfig[];
  timezone: TimezoneOption;
  comparePrevious: boolean;
  onNavigate: (tabId: string) => void;
  onSeedPrototype: () => void;
  metricDefinitions: MetricDefinition[];
}

export function GlobalOverviewView({
  snapshot,
  widgets,
  timezone,
  comparePrevious,
  onNavigate,
  onSeedPrototype,
  metricDefinitions,
}: GlobalOverviewViewProps) {
  const [selectedMetricKey, setSelectedMetricKey] = useState<string | null>(null);
  const isUnifiedSchema = widgets.some((w) => w.id.startsWith('sec_'));
  const secVis = (id: string) => widgets.find((w) => w.id === id)?.visible ?? true;
  const legacyMapped: DashboardWidgetConfig[] = [
    { id: 'kpi_strip', title: 'Indicadores', category: 'trafego', visible: secVis('sec_01'), colSpan: 2, order: 1 },
    { id: 'traffic_timeseries', title: 'Série Temporal', category: 'trafego', visible: secVis('sec_02'), colSpan: 2, order: 2 },
    { id: 'top_pages', title: 'Páginas', category: 'trafego', visible: secVis('sec_02'), colSpan: 1, order: 3 },
    { id: 'acquisition_sources', title: 'Aquisição', category: 'trafego', visible: secVis('sec_02'), colSpan: 1, order: 4 },
    { id: 'mini_funnel', title: 'Mini-Funil', category: 'produto', visible: secVis('sec_06'), colSpan: 1, order: 5 },
    { id: 'service_health', title: 'Saúde APIs', category: 'saude', visible: secVis('sec_08'), colSpan: 1, order: 6 },
    { id: 'live_sessions', title: 'Sessões', category: 'trafego', visible: secVis('sec_03'), colSpan: 1, order: 7 },
    { id: 'event_timeline', title: 'Timeline', category: 'operacoes', visible: secVis('sec_11'), colSpan: 1, order: 8 },
  ];
  const visibleWidgets: DashboardWidgetConfig[] = isUnifiedSchema
    ? legacyMapped.filter((w) => w.visible)
    : [...widgets].filter((w) => w.visible).sort((a, b) => a.order - b.order);
  const { kpis } = snapshot;
  const dataLabel = snapshot.has_prototype_data
    ? `Telemetria Real (${snapshot.counts.real_events}) + Protótipo (${snapshot.counts.prototype_events})`
    : `Telemetria Real (${snapshot.counts.real_events} eventos)`;

  const activeDefinition = metricDefinitions.find((d) => d.key === selectedMetricKey) || null;

  const trafficOption: EChartsOption = {
    tooltip: { trigger: 'axis' },
    legend: {
      top: 0,
      right: 0,
      textStyle: { color: '#4A6560', fontSize: 11, fontFamily: 'Plus Jakarta Sans' },
    },
    grid: { left: 42, right: 20, top: 34, bottom: 52 },
    dataZoom: [
      { type: 'inside', start: 0, end: 100 },
      { type: 'slider', height: 18, bottom: 6, borderColor: '#E1EAE6', fillerColor: 'rgba(47,155,131,0.16)' },
    ],
    xAxis: {
      type: 'category',
      data: snapshot.timeseries.map((t) => t.bucket),
      axisLine: { lineStyle: { color: '#E1EAE6' } },
      axisLabel: { color: '#4A6560', fontSize: 11, fontFamily: 'JetBrains Mono' },
    },
    yAxis: {
      type: 'value',
      splitLine: { lineStyle: { color: '#E1EAE6', type: 'dashed' } },
      axisLabel: { color: '#4A6560', fontSize: 11, fontFamily: 'JetBrains Mono' },
    },
    series: [
      {
        name: 'Eventos Totais',
        type: 'line',
        smooth: false,
        data: snapshot.timeseries.map((t) => t.events),
        itemStyle: { color: '#14574B' },
        lineStyle: { width: 2.5, color: '#14574B' },
        areaStyle: { color: 'rgba(143, 220, 198, 0.25)' },
      },
      {
        name: 'Pageviews',
        type: 'bar',
        barMaxWidth: 18,
        data: snapshot.timeseries.map((t) => t.pageviews),
        itemStyle: { color: '#2F9B83' },
      },
      ...(comparePrevious
        ? [
            {
              name: 'Pageviews (Período Anterior)',
              type: 'line' as const,
              data: snapshot.timeseries.map((t) => t.prev_pageviews),
              itemStyle: { color: '#8FDCC6' },
              lineStyle: { width: 1.5, type: 'dashed' as const, color: '#0E3A34' },
            },
          ]
        : []),
      {
        name: 'Erros',
        type: 'line',
        data: snapshot.timeseries.map((t) => t.errors),
        itemStyle: { color: '#B91C1C' },
        lineStyle: { width: 2, color: '#B91C1C' },
      },
    ],
  };

  const acquisitionOption: EChartsOption = {
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    grid: { left: 110, right: 24, top: 16, bottom: 28 },
    xAxis: {
      type: 'value',
      splitLine: { lineStyle: { color: '#E1EAE6', type: 'dashed' } },
      axisLabel: { color: '#4A6560', fontSize: 11, fontFamily: 'JetBrains Mono' },
    },
    yAxis: {
      type: 'category',
      data: snapshot.acquisition.map((a) => a.source),
      axisLine: { lineStyle: { color: '#E1EAE6' } },
      axisLabel: { color: '#0D2925', fontSize: 11 },
    },
    series: [
      {
        name: 'Sessões',
        type: 'bar',
        barMaxWidth: 18,
        data: snapshot.acquisition.map((a) => a.sessions),
        itemStyle: { color: '#14574B' },
      },
    ],
  };

  const renderWidget = (w: DashboardWidgetConfig) => {
    const spanClass = w.colSpan === 2 ? 'lg:col-span-2' : 'lg:col-span-1';

    switch (w.id) {
      case 'kpi_strip':
        return (
          <section key={w.id} className={spanClass} aria-label="Indicadores Principais">
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
              {[
                { key: 'online_users', label: 'Usuários Online', value: formatNumber(kpis.online_users), sub: `${kpis.sessions_active} sessões ativas`, target: 'd03_sessions' },
                { key: 'estimated_unique_visitors', label: 'Visitantes Únicos Est.', value: formatNumber(kpis.estimated_unique_visitors), sub: `${kpis.sessions_total} sessões no período`, target: 'd02_traffic' },
                { key: 'pageviews', label: 'Visualizações (Pageviews)', value: formatNumber(kpis.pageviews), sub: `${kpis.events_per_minute} ev/min`, target: 'd02_traffic' },
                { key: 'form_completion_rate', label: 'Formulários (Inic. / Concl.)', value: `${kpis.forms_started} / ${kpis.forms_completed}`, sub: kpis.forms_started > 0 ? `${Math.round((kpis.forms_completed / kpis.forms_started) * 100)}% conclusão` : 'Sem formulários', target: 'd06_funnels' },
                { key: 'api_p95_latency', label: 'Saúde / Incidentes', value: `${kpis.service_availability_percent ?? '—'}%`, sub: `${kpis.open_incidents} incidentes abertos · ${kpis.critical_errors} erros`, target: 'd08_health' },
              ].map((card) => (
                <div
                  key={card.key}
                  className="bg-white border border-[#E1EAE6] rounded-lg p-4 flex flex-col justify-between gap-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-medium text-[#4A6560]">{card.label}</span>
                    <button
                      type="button"
                      onClick={() => setSelectedMetricKey(selectedMetricKey === card.key ? null : card.key)}
                      className="text-[#4A6560] hover:text-[#14574B] p-0.5 rounded focus-visible:outline-2 focus-visible:outline-[#14574B]"
                      title="Ver fórmula e fonte da métrica"
                      aria-label={`Fórmula de ${card.label}`}
                    >
                      <Info className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                  <div className="text-2xl font-bold text-[#0D2925] font-mono tabular-nums tracking-tight">
                    {card.value}
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#E1EAE6]/70">
                    <span className="text-[11px] text-[#4A6560] truncate">{card.sub}</span>
                    <button
                      type="button"
                      onClick={() => onNavigate(card.target)}
                      className="text-[11px] font-semibold text-[#14574B] hover:underline flex items-center gap-0.5 whitespace-nowrap shrink-0"
                    >
                      <span>Abrir</span>
                      <ChevronRight className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {activeDefinition && (
              <div className="mt-3 bg-white border border-[#14574B] rounded-lg p-4 flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1 text-xs">
                  <div className="font-semibold text-[#0D2925]">
                    Definição Auditável: {activeDefinition.label} · Confiança: {activeDefinition.confidence}
                  </div>
                  <div className="font-mono text-[11px] text-[#14574B]">{activeDefinition.formula}</div>
                  <div className="text-[#4A6560]">
                    Fonte: {activeDefinition.source} · Granularidade: {activeDefinition.granularity} · Exclusões: {activeDefinition.exclusions}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedMetricKey(null)}
                  className="text-xs font-medium text-[#14574B] hover:underline"
                >
                  Fechar
                </button>
              </div>
            )}
          </section>
        );

      case 'traffic_timeseries':
        return (
          <div key={w.id} className={spanClass}>
            <EChartPanel
              title="Tráfego Temporal e Volume de Eventos"
              subtitle="Zoom temporal interativo e comparação opcional de janela anterior"
              dataOriginLabel={dataLabel}
              option={trafficOption}
              height={290}
              isEmpty={snapshot.timeseries.every((t) => t.events === 0)}
              onEmptyAction={onSeedPrototype}
              emptyActionLabel="Ativar Protótipo (3 Sistemas)"
              tableColumns={[
                { key: 'bucket', label: 'Janela', align: 'left' },
                { key: 'events', label: 'Eventos', align: 'right' },
                { key: 'pageviews', label: 'Pageviews', align: 'right' },
                { key: 'errors', label: 'Erros', align: 'right' },
                { key: 'real_events', label: 'Reais', align: 'right' },
                { key: 'prototype_events', label: 'Protótipo', align: 'right' },
              ]}
              tableRows={snapshot.timeseries}
              csvFilename="adtis-v4-trafego-temporal.csv"
              ariaSummary="Série temporal de eventos totais, pageviews e erros por janela."
            />
          </div>
        );

      case 'top_pages':
        return (
          <section key={w.id} className={`${spanClass} bg-white border border-[#E1EAE6] rounded-lg p-5 flex flex-col gap-3`}>
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-[15px] font-semibold text-[#0D2925]">Principais Páginas</h3>
                <p className="text-xs text-[#4A6560]">Rotas normalizadas sem query strings sensíveis</p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('d02_traffic')}
                className="text-xs font-semibold text-[#14574B] hover:underline flex items-center gap-1 whitespace-nowrap"
              >
                <span>Ver Tráfego</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
            {snapshot.top_pages.length === 0 ? (
              <div className="py-10 text-center text-xs text-[#4A6560] bg-[#F1F5F3] rounded-md border border-[#E1EAE6]">
                Nenhuma visualização de página registrada neste filtro.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#E1EAE6] text-[#4A6560]">
                      <th className="py-2 font-semibold">Rota</th>
                      <th className="py-2 font-semibold">Sistema</th>
                      <th className="py-2 font-semibold text-right">Views</th>
                      <th className="py-2 font-semibold text-right">Únicos</th>
                      <th className="py-2 font-semibold text-right">Saída</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E1EAE6]">
                    {snapshot.top_pages.slice(0, 6).map((p) => (
                      <tr key={`${p.system}-${p.page_id}`} className="hover:bg-[#F1F5F3]/60">
                        <td className="py-2 pr-2 font-mono text-[11px] text-[#0D2925] truncate max-w-[180px]" title={p.page_id}>
                          {p.page_id}
                        </td>
                        <td className="py-2 pr-2 text-[#4A6560] whitespace-nowrap">{formatSystemName(p.system)}</td>
                        <td className="py-2 text-right font-mono tabular-nums text-[#0D2925]">{p.views}</td>
                        <td className="py-2 text-right font-mono tabular-nums text-[#4A6560]">{p.unique_visitors}</td>
                        <td className="py-2 text-right font-mono tabular-nums text-[#4A6560]">{p.exit_rate_percent}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        );

      case 'acquisition_sources':
        return (
          <div key={w.id} className={spanClass}>
            <EChartPanel
              title="Origens de Aquisição"
              subtitle="Distribuição por canal mensurável"
              option={acquisitionOption}
              height={235}
              isEmpty={snapshot.acquisition.length === 0}
              tableColumns={[
                { key: 'source', label: 'Origem', align: 'left' },
                { key: 'sessions', label: 'Sessões', align: 'right' },
                { key: 'share_percent', label: 'Participação (%)', align: 'right' },
              ]}
              tableRows={snapshot.acquisition}
              csvFilename="adtis-v4-aquisicao.csv"
              ariaSummary="Gráfico de barras horizontais mostrando sessões por origem de aquisição."
            />
          </div>
        );

      case 'mini_funnel':
        return (
          <section key={w.id} className={`${spanClass} bg-white border border-[#E1EAE6] rounded-lg p-5 flex flex-col gap-3`}>
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-[15px] font-semibold text-[#0D2925]">Mini-Funil de Maturidade</h3>
                <p className="text-xs text-[#4A6560]">Jornada visita → formulário → cálculo → portal</p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('d06_funnels')}
                className="text-xs font-semibold text-[#14574B] hover:underline flex items-center gap-1 whitespace-nowrap"
              >
                <span>Detalhar</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
            <div className="space-y-2.5">
              {snapshot.funnel_steps.map((st, idx) => {
                const maxVal = Math.max(1, snapshot.funnel_steps[0]?.sessions || 1);
                const widthPct = Math.max(4, Math.round((st.sessions / maxVal) * 100));
                return (
                  <div key={st.step_id} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#0D2925] font-medium">
                        {idx + 1}. {st.label}
                      </span>
                      <span className="font-mono tabular-nums text-[#4A6560]">
                        {st.sessions} sessões · {st.conversion_from_prev_percent}%
                      </span>
                    </div>
                    <div className="h-2 bg-[#F1F5F3] rounded overflow-hidden border border-[#E1EAE6]">
                      <div
                        className="h-full bg-[#14574B] transition-all"
                        style={{ width: `${st.sessions === 0 ? 0 : widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        );

      case 'service_health':
        return (
          <section key={w.id} className={`${spanClass} bg-white border border-[#E1EAE6] rounded-lg p-5 flex flex-col gap-3`}>
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-[15px] font-semibold text-[#0D2925]">Saúde por Serviço</h3>
                <p className="text-xs text-[#4A6560]">Latência p95 e disponibilidade em tempo real</p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('d08_health')}
                className="text-xs font-semibold text-[#14574B] hover:underline flex items-center gap-1 whitespace-nowrap"
              >
                <span>Saúde APIs</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
            <div className="divide-y divide-[#E1EAE6]">
              {snapshot.services.map((svc) => (
                <div key={svc.service_id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <div className="font-medium text-[#0D2925] truncate">{svc.name}</div>
                    <div className="text-[11px] text-[#4A6560]">
                      {svc.data_source === 'real_process' ? 'Processo real' : svc.data_source === 'no_data' ? 'Sem observação' : 'Telemetria real'} · p95 {svc.p95_ms ?? '—'}ms
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className={`font-semibold ${svc.status === 'operacional' ? 'text-[#14574B]' : 'text-[#B45309]'}`}>
                      {svc.status === 'sem_dados' ? 'Sem dados' : svc.status === 'operacional' ? 'Operacional' : 'Degradado'}
                    </div>
                    <div className="font-mono tabular-nums text-[11px] text-[#4A6560]">{svc.uptime_percent ?? '—'}%</div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        );

      case 'live_sessions':
        return (
          <section key={w.id} className={`${spanClass} bg-white border border-[#E1EAE6] rounded-lg p-5 flex flex-col gap-3`}>
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-[15px] font-semibold text-[#0D2925]">Sessões Recentes</h3>
                <p className="text-xs text-[#4A6560]">Identificadores pseudônimos e rota atual</p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('d03_sessions')}
                className="text-xs font-semibold text-[#14574B] hover:underline flex items-center gap-1 whitespace-nowrap"
              >
                <span>Ao Vivo</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
            <div className="divide-y divide-[#E1EAE6]">
              {snapshot.sessions.slice(0, 5).map((s) => (
                <div key={s.session_id} className="py-2 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <div className="font-mono text-[11px] text-[#0D2925] truncate">
                      {s.session_id} · {formatSystemName(s.system)}
                    </div>
                    <div className="text-[11px] text-[#4A6560] truncate">
                      {s.current_page} · {s.geo_city}/{s.geo_state}
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums text-[11px] text-[#4A6560] shrink-0">
                    <div>{s.status}</div>
                    <div>{formatDuration(s.duration_seconds)}</div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        );

      case 'event_timeline':
        return (
          <section key={w.id} className={`${spanClass} bg-white border border-[#E1EAE6] rounded-lg p-5 flex flex-col gap-3`}>
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-[15px] font-semibold text-[#0D2925]">Linha do Tempo Recente</h3>
                <p className="text-xs text-[#4A6560]">Últimos eventos validados com trace_id</p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('d11_logs')}
                className="text-xs font-semibold text-[#14574B] hover:underline flex items-center gap-1 whitespace-nowrap"
              >
                <span>Logs Globais</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
            <div className="divide-y divide-[#E1EAE6]">
              {snapshot.recent_events.slice(0, 6).map((ev) => (
                <div key={ev.event_id} className="py-2 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <div className="font-medium text-[#0D2925] truncate">
                      {ev.event_name} · {formatSystemName(ev.system)}
                    </div>
                    <div className="text-[11px] font-mono text-[#4A6560] truncate">
                      {ev.page_id} · {ev.origin === 'prototype_simulator' ? 'Protótipo' : 'Real'}
                    </div>
                  </div>
                  <span className="font-mono tabular-nums text-[11px] text-[#4A6560] shrink-0">
                    {formatTimestamp(ev.occurred_at, timezone)}
                  </span>
                </div>
              ))}
            </div>
          </section>
        );

      default:
        return null;
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#0D2925]">01. Visão Global do Ecossistema</h2>
          <p className="text-xs text-[#4A6560]">
            Consolidação em tempo quase real · Fonte ativa: {dataLabel}
          </p>
        </div>
        {!snapshot.has_prototype_data && (
          <button
            type="button"
            onClick={onSeedPrototype}
            className="px-3.5 py-2 text-xs font-semibold bg-[#14574B] hover:bg-[#0E3A34] text-white rounded-md transition-colors whitespace-nowrap"
          >
            Carregar Simulação Protótipo (3 Sistemas)
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {visibleWidgets.map((w) => renderWidget(w))}
      </div>
    </div>
  );
}
