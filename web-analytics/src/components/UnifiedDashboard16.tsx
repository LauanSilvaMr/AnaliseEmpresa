import { useCallback, useEffect, useRef, useState } from 'react';
import type { EChartsOption } from 'echarts';
import {
  Activity,
  ArrowDown,
  ArrowUp,
  BellOff,
  CalendarClock,
  ChevronRight,
  Download,
  Eye,
  Info,
  Layers,
  Mail,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ActiveSessionRecord,
  AlertRuleRecord,
  DashboardWidgetConfig,
  IncidentStatus,
  MetricDefinition,
  OverviewSnapshot,
  SavedDashboardView,
  SystemId,
  TimezoneOption,
} from '../../../shared/analyticsTypes';
import { EChartPanel } from './EChartPanel';
import { GeoMapChart } from './GeoMapChart';
import { BlueprintsSpecView } from './dashboards/ReportsSettingsFutureViews';
import {
  exportRowsToCsv,
  formatDuration,
  formatNumber,
  formatSystemName,
  formatTimestamp,
} from '../utils/formatters';
import { withAccountParam } from '../utils/apiClient';

import { useModuleFetch } from '../modules/shared/useModuleFetch';

interface SecurityData {
  active_sessions: Array<{
    token_preview: string;
    email: string;
    role: string;
    mfa_verified: boolean;
    issued_at: string;
    expires_at: string;
  }>;
  denied_attempts: Array<{
    audit_id: string;
    occurred_at: string;
    actor_email: string;
    actor_role: string;
    action: string;
    sanitized_detail: string;
  }>;
}

interface UnifiedDashboard16Props {
  authToken?: string;
  snapshot: OverviewSnapshot;
  timezone: TimezoneOption;
  comparePrevious: boolean;
  isPaused: boolean;
  isStale: boolean;
  onTogglePause: () => void;
  onSeedPrototype: () => void;
  onUpdateIncidentStatus: (incidentId: string, status: IncidentStatus) => Promise<void>;
  onRefreshSnapshot: () => void;
  metricDefinitions: MetricDefinition[];
  widgets: DashboardWidgetConfig[];
  savedViews: SavedDashboardView[];
  onUpdateWidgets: (next: DashboardWidgetConfig[]) => void;
  onRestoreDefaultWidgets: () => void;
  onViewSaved: (views: SavedDashboardView[]) => void;
}

function SectionHeading({
  id,
  number,
  title,
  priorityLabel,
  description,
  rightSlot,
}: {
  id: string;
  number: string;
  title: string;
  priorityLabel: string;
  description: string;
  rightSlot?: React.ReactNode;
}) {
  return (
    <div
      id={id}
      className="scroll-mt-24 pt-1 pb-3 border-b border-[#DCE6E1] flex flex-wrap items-end justify-between gap-3"
    >
      <div className="space-y-0.5">
        <div className="text-[11px] font-semibold text-[#14574B] flex items-center gap-2">
          <span className="font-mono">#{number}</span>
          <span aria-hidden="true">·</span>
          <span className="text-[#4A6560]">{priorityLabel}</span>
        </div>
        <h2 className="text-lg font-bold text-[#0D2925] tracking-tight">{title}</h2>
        <p className="text-xs text-[#4A6560]">{description}</p>
      </div>
      {rightSlot && <div className="shrink-0">{rightSlot}</div>}
    </div>
  );
}

export function UnifiedDashboard16({
  authToken,
  snapshot,
  timezone,
  comparePrevious,
  isPaused,
  isStale,
  onTogglePause,
  onSeedPrototype,
  onUpdateIncidentStatus,
  onRefreshSnapshot,
  metricDefinitions,
  widgets,
  savedViews,
  onUpdateWidgets,
  onRestoreDefaultWidgets,
  onViewSaved,
}: UnifiedDashboard16Props) {
  const analyticsFetch = useModuleFetch();
  const securityRequest = useRef<AbortController | null>(null);
  // Drill-down interactive filters
  const [drillState, setDrillState] = useState<string | null>(null);
  const [drillRoute, setDrillRoute] = useState<string | null>(null);
  const [drillService, setDrillService] = useState<string | null>(null);

  // Interactive states across the 16 unified blocks
  const [selectedMetricKey, setSelectedMetricKey] = useState<string | null>(null);
  const [routeSearch, setRouteSearch] = useState('');
  const [pagesTab, setPagesTab] = useState<'top' | 'least'>('top');
  const [sessionSearch, setSessionSearch] = useState('');
  const [sessionStatusFilter, setSessionStatusFilter] = useState<'all' | 'ativa' | 'ociosa' | 'encerrada'>('all');
  const [selectedSession, setSelectedSession] = useState<ActiveSessionRecord | null>(null);
  const [funnelUnitMode, setFunnelUnitMode] = useState<'sessions' | 'unique_companies'>('sessions');
  const [logMode, setLogMode] = useState<'events' | 'audit'>('events');
  const [logSystemFilter, setLogSystemFilter] = useState<SystemId | 'all'>('all');
  const [logSearch, setLogSearch] = useState('');
  const [secData, setSecData] = useState<SecurityData | null>(null);
  const [secActionMsg, setSecActionMsg] = useState<string | null>(null);

  // Operations Center states
  const [connResult, setConnResult] = useState<string | null>(null);
  const [restartTarget, setRestartTarget] = useState('svc_ingestion_query');
  const [confirmRestart, setConfirmRestart] = useState(false);
  const [opFeedback, setOpFeedback] = useState<string | null>(null);
  const [alertFeedback, setAlertFeedback] = useState<string | null>(null);

  // Reports & Schedules states
  const [reportScope, setReportScope] = useState('visao_global_completa');
  const [reportFormat, setReportFormat] = useState<'CSV' | 'XLSX' | 'PDF'>('CSV');
  const [creatingReport, setCreatingReport] = useState(false);
  const [scheduleName, setScheduleName] = useState('Resumo Semanal Executivo');
  const [scheduleFreq, setScheduleFreq] = useState<'diario' | 'semanal' | 'mensal'>('semanal');
  const [scheduleFormat, setScheduleFormat] = useState<'CSV' | 'XLSX' | 'PDF'>('PDF');
  const [scheduleRecipient, setScheduleRecipient] = useState('superadmin@adtis.gov.br');

  // Customization, Alert Rules & Settings states
  const [viewName, setViewName] = useState('Minha Visão Unificada');
  const [retentionEvents, setRetentionEvents] = useState(90);
  const [sampling, setSampling] = useState(100);
  const [configMsg, setConfigMsg] = useState<string | null>(null);
  const [editingRuleThresholds, setEditingRuleThresholds] = useState<Record<string, number>>({});

  const securityVisible = widgets.some(widget => widget.id === 'sec_12' && widget.visible);
  const loadSecurityData = useCallback(() => {
    securityRequest.current?.abort();
    const controller = new AbortController();
    securityRequest.current = controller;
    analyticsFetch('/api/analytics/security', { signal: controller.signal })
      .then(r => { if (!r.ok) throw new Error('Monitoramento de segurança indisponível.'); return r.json(); })
      .then(data => {
        if (!controller.signal.aborted) {
          setSecData({
            ...data,
            active_sessions: Array.isArray(data?.active_sessions) ? data.active_sessions : [],
            denied_attempts: Array.isArray(data?.denied_attempts) ? data.denied_attempts : [],
          });
        }
      })
      .catch(error => { if (!controller.signal.aborted && error.name !== 'AbortError') setSecActionMsg(error.message); });
  }, [analyticsFetch]);

  useEffect(() => {
    if (!securityVisible || isPaused) return;
    loadSecurityData();
    const timer = window.setInterval(() => { if (!document.hidden) loadSecurityData(); }, 30_000);
    return () => { window.clearInterval(timer); securityRequest.current?.abort(); };
  }, [authToken, securityVisible, isPaused, loadSecurityData]);

  const { kpis, kpi_deltas, traffic_breakdown, product_engagement } = snapshot;
  const activeDefinition = metricDefinitions.find((d) => d.key === selectedMetricKey) || null;
  const dataLabel = snapshot.has_prototype_data
    ? `Telemetria Real (${snapshot.counts.real_events}) + Protótipo (${snapshot.counts.prototype_events})`
    : `Telemetria Real (${snapshot.counts.real_events} eventos)`;

  // Charts Options
  const trafficOption: EChartsOption = {
    tooltip: { trigger: 'axis' },
    legend: { top: 0, right: 0, textStyle: { color: '#4A6560', fontSize: 11 } },
    grid: { left: 42, right: 20, top: 34, bottom: 50 },
    dataZoom: [
      { type: 'inside', start: 0, end: 100 },
      { type: 'slider', height: 18, bottom: 6, borderColor: '#E1EAE6', fillerColor: 'rgba(47,155,131,0.16)' },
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
        name: 'Eventos Totais',
        type: 'line',
        data: snapshot.timeseries.map((t) => t.events),
        itemStyle: { color: '#14574B' },
        lineStyle: { width: 2.5, color: '#14574B' },
        areaStyle: { color: 'rgba(143, 220, 198, 0.28)' },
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
              name: 'Pageviews Anterior',
              type: 'line' as const,
              data: snapshot.timeseries.map((t) => t.prev_pageviews),
              lineStyle: { type: 'dashed' as const, color: '#0E3A34' },
              itemStyle: { color: '#0E3A34' },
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
    grid: { left: 110, right: 20, top: 14, bottom: 24 },
    xAxis: {
      type: 'value',
      splitLine: { lineStyle: { color: '#E1EAE6', type: 'dashed' } },
      axisLabel: { color: '#4A6560', fontSize: 11, fontFamily: 'JetBrains Mono' },
    },
    yAxis: {
      type: 'category',
      data: snapshot.acquisition.map((a) => a.source),
      axisLabel: { color: '#0D2925', fontSize: 11 },
    },
    series: [
      {
        name: 'Sessões',
        type: 'bar',
        barMaxWidth: 16,
        data: snapshot.acquisition.map((a) => a.sessions),
        itemStyle: { color: '#14574B' },
      },
    ],
  };

  const heatmapDays = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
  const heatmapHours = ['00h', '02h', '04h', '06h', '08h', '10h', '12h', '14h', '16h', '18h', '20h', '22h'];
  const maxHeat = Math.max(1, ...traffic_breakdown.peak_hours_heatmap.map((h) => h.events));
  const peakHoursOption: EChartsOption = {
    tooltip: {
      position: 'top',
      formatter: (params: unknown) => {
        const p = params as { value: [number, number, number] };
        return `${heatmapDays[p.value[1]]} · ${heatmapHours[p.value[0]]}: <strong>${p.value[2]}</strong> eventos`;
      },
    },
    grid: { left: 42, right: 16, top: 14, bottom: 28 },
    xAxis: {
      type: 'category',
      data: heatmapHours,
      splitArea: { show: true },
      axisLabel: { color: '#4A6560', fontSize: 10, fontFamily: 'JetBrains Mono' },
    },
    yAxis: {
      type: 'category',
      data: heatmapDays,
      splitArea: { show: true },
      axisLabel: { color: '#0D2925', fontSize: 10 },
    },
    visualMap: {
      min: 0,
      max: maxHeat,
      show: false,
      inRange: { color: ['#F1F5F3', '#8FDCC6', '#2F9B83', '#14574B'] },
    },
    series: [
      {
        name: 'Eventos por Horário',
        type: 'heatmap',
        data: traffic_breakdown.peak_hours_heatmap.map((h) => [
          Math.floor(h.hour / 2),
          heatmapDays.indexOf(h.day),
          h.events,
        ]),
        itemStyle: { borderColor: '#FFFFFF', borderWidth: 1 },
      },
    ],
  };

  // Geo by State
  const stateMap = new Map<string, { state: string; sessions: number; active: number }>();
  for (const r of snapshot.geo_regions) {
    const cur = stateMap.get(r.state) || { state: r.state, sessions: 0, active: 0 };
    cur.sessions += r.sessions;
    cur.active += r.active_sessions;
    stateMap.set(r.state, cur);
  }
  const byState = Array.from(stateMap.values()).sort((a, b) => b.sessions - a.sessions);

  // Product Features
  const featuresOption: EChartsOption = {
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    grid: { left: 135, right: 20, top: 16, bottom: 26 },
    xAxis: {
      type: 'value',
      splitLine: { lineStyle: { color: '#E1EAE6', type: 'dashed' } },
      axisLabel: { color: '#4A6560', fontSize: 11, fontFamily: 'JetBrains Mono' },
    },
    yAxis: {
      type: 'category',
      data: snapshot.product_features.slice(0, 7).map((f) => f.feature),
      axisLabel: { color: '#0D2925', fontSize: 11 },
    },
    series: [
      { name: 'Usos', type: 'bar', barMaxWidth: 14, data: snapshot.product_features.slice(0, 7).map((f) => f.uses), itemStyle: { color: '#14574B' } },
      { name: 'Sessões', type: 'bar', barMaxWidth: 14, data: snapshot.product_features.slice(0, 7).map((f) => f.unique_sessions), itemStyle: { color: '#2F9B83' } },
    ],
  };

  // Navigation Flows (Sankey acyclic DAG)
  const sankeyLinksRaw = snapshot.navigation_flows;
  const sankeyNodesSet = new Set<string>();
  const acyclicLinks: Array<{ source: string; target: string; value: number }> = [];
  for (const edge of sankeyLinksRaw) {
    const srcLabel = `Origem: ${edge.source}`;
    const dstLabel = `Destino: ${edge.target}`;
    sankeyNodesSet.add(srcLabel);
    sankeyNodesSet.add(dstLabel);
    acyclicLinks.push({ source: srcLabel, target: dstLabel, value: edge.value });
  }
  const sankeyOption: EChartsOption = {
    tooltip: { trigger: 'item', triggerOn: 'mousemove' },
    series: [
      {
        type: 'sankey',
        left: 8,
        right: 110,
        top: 12,
        bottom: 12,
        emphasis: { focus: 'adjacency' },
        nodeAlign: 'left',
        lineStyle: { color: '#8FDCC6', opacity: 0.65, curveness: 0.45 },
        itemStyle: { color: '#14574B', borderColor: '#0E3A34' },
        label: { color: '#0D2925', fontSize: 10, fontFamily: 'JetBrains Mono' },
        data: Array.from(sankeyNodesSet).map((name) => ({ name })),
        links: acyclicLinks,
      },
    ],
  };

  // Funnel
  const funnelOption: EChartsOption = {
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    grid: { left: 185, right: 24, top: 16, bottom: 24 },
    xAxis: {
      type: 'value',
      splitLine: { lineStyle: { color: '#E1EAE6', type: 'dashed' } },
      axisLabel: { color: '#4A6560', fontSize: 11, fontFamily: 'JetBrains Mono' },
    },
    yAxis: {
      type: 'category',
      inverse: true,
      data: snapshot.funnel_steps.map((s) => s.label),
      axisLabel: { color: '#0D2925', fontSize: 11 },
    },
    series: [
      {
        name: funnelUnitMode === 'sessions' ? 'Sessões' : 'Empresas Únicas',
        type: 'bar',
        barMaxWidth: 18,
        data: snapshot.funnel_steps.map((s) => s[funnelUnitMode]),
        itemStyle: { color: '#14574B' },
      },
    ],
  };

  // UX Scroll Buckets & Load by System
  const scrollBucketsOption: EChartsOption = {
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    grid: { left: 42, right: 16, top: 18, bottom: 26 },
    xAxis: {
      type: 'category',
      data: snapshot.ux_vitals.scroll_buckets.map((b) => b.range),
      axisLabel: { color: '#0D2925', fontSize: 11, fontFamily: 'JetBrains Mono' },
    },
    yAxis: {
      type: 'value',
      splitLine: { lineStyle: { color: '#E1EAE6', type: 'dashed' } },
      axisLabel: { color: '#4A6560', fontSize: 11, fontFamily: 'JetBrains Mono' },
    },
    series: [
      {
        name: 'Eventos de Rolagem',
        type: 'bar',
        barMaxWidth: 32,
        data: snapshot.ux_vitals.scroll_buckets.map((b) => b.events),
        itemStyle: { color: '#2F9B83' },
      },
    ],
  };

  const loadBySystemOption: EChartsOption = {
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    legend: { top: 0, right: 0, textStyle: { color: '#4A6560', fontSize: 11 } },
    grid: { left: 48, right: 16, top: 30, bottom: 28 },
    xAxis: {
      type: 'category',
      data: snapshot.ux_vitals.load_by_system.map((l) => formatSystemName(l.system)),
      axisLabel: { color: '#0D2925', fontSize: 10 },
    },
    yAxis: {
      type: 'value',
      name: 'ms',
      splitLine: { lineStyle: { color: '#E1EAE6', type: 'dashed' } },
      axisLabel: { color: '#4A6560', fontSize: 11, fontFamily: 'JetBrains Mono' },
    },
    series: [
      { name: 'LCP Médio', type: 'bar', barMaxWidth: 22, data: snapshot.ux_vitals.load_by_system.map((l) => l.avg_lcp_ms), itemStyle: { color: '#14574B' } },
      { name: 'INP Médio', type: 'bar', barMaxWidth: 22, data: snapshot.ux_vitals.load_by_system.map((l) => l.avg_inp_ms), itemStyle: { color: '#8FDCC6' } },
    ],
  };

  // API Latency & HTTP Status Codes
  const latencyOption: EChartsOption = {
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    legend: { top: 0, right: 0, textStyle: { color: '#4A6560', fontSize: 11 } },
    grid: { left: 165, right: 24, top: 32, bottom: 26 },
    xAxis: {
      type: 'value',
      name: 'ms',
      splitLine: { lineStyle: { color: '#E1EAE6', type: 'dashed' } },
      axisLabel: { color: '#4A6560', fontSize: 11, fontFamily: 'JetBrains Mono' },
    },
    yAxis: {
      type: 'category',
      data: snapshot.services.map((s) => s.name),
      axisLabel: { color: '#0D2925', fontSize: 11 },
    },
    series: [
      { name: 'p50', type: 'bar', data: snapshot.services.map((s) => s.p50_ms), itemStyle: { color: '#8FDCC6' } },
      { name: 'p95', type: 'bar', data: snapshot.services.map((s) => s.p95_ms), itemStyle: { color: '#2F9B83' } },
      { name: 'p99', type: 'bar', data: snapshot.services.map((s) => s.p99_ms), itemStyle: { color: '#14574B' } },
    ],
  };

  const httpStatusOption: EChartsOption = {
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    legend: { top: 0, right: 0, textStyle: { color: '#4A6560', fontSize: 11 } },
    grid: { left: 165, right: 24, top: 32, bottom: 26 },
    xAxis: {
      type: 'value',
      splitLine: { lineStyle: { color: '#E1EAE6', type: 'dashed' } },
      axisLabel: { color: '#4A6560', fontSize: 11, fontFamily: 'JetBrains Mono' },
    },
    yAxis: {
      type: 'category',
      data: snapshot.services.map((s) => s.name),
      axisLabel: { color: '#0D2925', fontSize: 11 },
    },
    series: [
      { name: '2xx', type: 'bar', stack: 'http', data: snapshot.services.map((s) => s.http_2xx), itemStyle: { color: '#14574B' } },
      { name: '3xx', type: 'bar', stack: 'http', data: snapshot.services.map((s) => s.http_3xx), itemStyle: { color: '#8FDCC6' } },
      { name: '4xx', type: 'bar', stack: 'http', data: snapshot.services.map((s) => s.http_4xx), itemStyle: { color: '#D97706' } },
      { name: '5xx', type: 'bar', stack: 'http', data: snapshot.services.map((s) => s.http_5xx), itemStyle: { color: '#B91C1C' } },
    ],
  };

  // New Rich Visual Charts for Full Bento Diversity
  const systemCompareOption: EChartsOption = {
    tooltip: { trigger: 'axis', backgroundColor: '#0E3A34', borderColor: '#2F9B83', textStyle: { color: '#FFFFFF', fontSize: 12 } },
    legend: { top: 0, right: 0, textStyle: { color: '#4A6560', fontSize: 11 } },
    grid: { left: 42, right: 44, top: 34, bottom: 26 },
    xAxis: {
      type: 'category',
      data: snapshot.system_summary.map((s) => formatSystemName(s.system)),
      axisLabel: { color: '#0D2925', fontSize: 11 },
    },
    yAxis: [
      {
        type: 'value',
        name: 'Vol.',
        splitLine: { lineStyle: { color: '#E1EAE6', type: 'dashed' } },
        axisLabel: { color: '#4A6560', fontSize: 11, fontFamily: 'JetBrains Mono' },
      },
      {
        type: 'value',
        name: 'Disp. %',
        min: 80,
        max: 100,
        splitLine: { show: false },
        axisLabel: { color: '#14574B', fontSize: 11, fontFamily: 'JetBrains Mono', formatter: '{value}%' },
      },
    ],
    series: [
      { name: 'Sessões', type: 'bar', barMaxWidth: 20, data: snapshot.system_summary.map((s) => s.sessions), itemStyle: { color: '#14574B', borderRadius: [4, 4, 0, 0] } },
      { name: 'Pageviews', type: 'bar', barMaxWidth: 20, data: snapshot.system_summary.map((s) => s.pageviews), itemStyle: { color: '#2F9B83', borderRadius: [4, 4, 0, 0] } },
      { name: 'Eventos', type: 'bar', barMaxWidth: 20, data: snapshot.system_summary.map((s) => s.events), itemStyle: { color: '#0284C7', borderRadius: [4, 4, 0, 0] } },
      { name: 'Disponib. %', type: 'line', yAxisIndex: 1, smooth: true, data: snapshot.system_summary.map((s) => s.availability_percent), itemStyle: { color: '#D97706' }, lineStyle: { width: 2.5, color: '#D97706' } },
    ],
  };

  const deviceAggMap = new Map<string, number>();
  for (const d of snapshot.devices) {
    deviceAggMap.set(d.device, (deviceAggMap.get(d.device) || 0) + d.sessions);
  }
  const devicePalette = ['#14574B', '#2F9B83', '#0284C7', '#6366F1', '#D97706'];
  const devicesDonutOption: EChartsOption = {
    tooltip: { trigger: 'item', backgroundColor: '#0E3A34', borderColor: '#2F9B83', textStyle: { color: '#FFFFFF', fontSize: 12 } },
    legend: { bottom: 0, textStyle: { color: '#4A6560', fontSize: 11 } },
    color: devicePalette,
    series: [
      {
        name: 'Dispositivos',
        type: 'pie',
        radius: ['48%', '74%'],
        center: ['50%', '44%'],
        avoidLabelOverlap: true,
        itemStyle: { borderColor: '#FFFFFF', borderWidth: 2 },
        label: { show: false },
        data: Array.from(deviceAggMap.entries()).map(([name, value]) => ({
          name: name.charAt(0).toUpperCase() + name.slice(1),
          value,
        })),
      },
    ],
  };

  const sessionMixDonutOption: EChartsOption = {
    tooltip: { trigger: 'item', backgroundColor: '#0E3A34', borderColor: '#2F9B83', textStyle: { color: '#FFFFFF', fontSize: 12 } },
    legend: { bottom: 0, textStyle: { color: '#4A6560', fontSize: 11 } },
    color: ['#14574B', '#8FDCC6', '#0284C7', '#D97706'],
    series: [
      {
        name: 'Perfil de Sessões',
        type: 'pie',
        radius: ['48%', '74%'],
        center: ['50%', '44%'],
        itemStyle: { borderColor: '#FFFFFF', borderWidth: 2 },
        label: { show: false },
        data: [
          { name: 'Novas', value: traffic_breakdown.new_sessions },
          { name: 'Recorrentes', value: traffic_breakdown.returning_sessions },
          { name: 'Autenticadas', value: traffic_breakdown.authenticated_sessions },
          { name: 'Anônimas', value: traffic_breakdown.anonymous_sessions },
        ],
      },
    ],
  };

  const topStates = byState.slice(0, 8);
  const geoTopStatesOption: EChartsOption = {
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, backgroundColor: '#0E3A34', textStyle: { color: '#FFFFFF', fontSize: 12 } },
    grid: { left: 40, right: 20, top: 14, bottom: 24 },
    xAxis: {
      type: 'value',
      splitLine: { lineStyle: { color: '#E1EAE6', type: 'dashed' } },
      axisLabel: { color: '#4A6560', fontSize: 11, fontFamily: 'JetBrains Mono' },
    },
    yAxis: {
      type: 'category',
      inverse: true,
      data: topStates.map((s) => s.state),
      axisLabel: { color: '#0D2925', fontSize: 11, fontFamily: 'JetBrains Mono', fontWeight: 600 },
    },
    series: [
      {
        name: 'Sessões',
        type: 'bar',
        barMaxWidth: 16,
        data: topStates.map((s) => s.sessions),
        itemStyle: { color: '#14574B', borderRadius: [0, 4, 4, 0] },
      },
      {
        name: 'Ativas',
        type: 'bar',
        barMaxWidth: 16,
        data: topStates.map((s) => s.active),
        itemStyle: { color: '#2F9B83', borderRadius: [0, 4, 4, 0] },
      },
    ],
  };

  const cohortOption: EChartsOption = {
    tooltip: { trigger: 'axis', backgroundColor: '#0E3A34', textStyle: { color: '#FFFFFF', fontSize: 12 } },
    legend: { top: 0, right: 0, textStyle: { color: '#4A6560', fontSize: 11 } },
    grid: { left: 42, right: 16, top: 32, bottom: 26 },
    xAxis: {
      type: 'category',
      data: snapshot.cohort_retention.map((c) => c.cohort),
      axisLabel: { color: '#4A6560', fontSize: 10, fontFamily: 'JetBrains Mono' },
    },
    yAxis: {
      type: 'value',
      max: 100,
      splitLine: { lineStyle: { color: '#E1EAE6', type: 'dashed' } },
      axisLabel: { color: '#4A6560', fontSize: 11, fontFamily: 'JetBrains Mono', formatter: '{value}%' },
    },
    series: [
      { name: 'Sessões', type: 'bar', barMaxWidth: 18, data: snapshot.cohort_retention.map((c) => c.sessions), itemStyle: { color: '#8FDCC6', borderRadius: [4, 4, 0, 0] } },
      { name: 'Retenção D1 (%)', type: 'line', smooth: true, data: snapshot.cohort_retention.map((c) => c.d1_percent ?? 0), itemStyle: { color: '#14574B' }, lineStyle: { width: 2.5 } },
      { name: 'Retenção D7 (%)', type: 'line', smooth: true, data: snapshot.cohort_retention.map((c) => c.d7_percent ?? 0), itemStyle: { color: '#0284C7' }, lineStyle: { width: 2, type: 'dashed' } },
    ],
  };

  const lcpScore = snapshot.ux_vitals.lcp_ms !== null ? Math.max(0, Math.min(100, Math.round(100 - (snapshot.ux_vitals.lcp_ms / 4000) * 100))) : 0;
  const inpScore = snapshot.ux_vitals.inp_ms !== null ? Math.max(0, Math.min(100, Math.round(100 - (snapshot.ux_vitals.inp_ms / 400) * 100))) : 0;
  const scrollScore = snapshot.ux_vitals.scroll_avg_percent !== null ? Math.max(0, Math.min(100, Math.round(snapshot.ux_vitals.scroll_avg_percent))) : 0;
  const vitalsGaugeOption: EChartsOption = {
    tooltip: { trigger: 'item' },
    series: [
      {
        type: 'gauge',
        startAngle: 90,
        endAngle: -270,
        radius: '82%',
        pointer: { show: false },
        progress: { show: true, overlap: false, roundCap: true, clip: false, itemStyle: { borderWidth: 1, borderColor: '#FFFFFF' } },
        axisLine: { lineStyle: { width: 26, color: [[1, '#EEF3F0']] } },
        splitLine: { show: false },
        axisTick: { show: false },
        axisLabel: { show: false },
        data: [
          { value: lcpScore, name: 'LCP Score', title: { offsetCenter: ['0%', '-28%'], fontSize: 10, color: '#4A6560' }, detail: { offsetCenter: ['0%', '-14%'], fontSize: 12, fontWeight: 'bold', color: '#14574B', formatter: '{value}%' }, itemStyle: { color: '#14574B' } },
          { value: inpScore, name: 'INP Score', title: { offsetCenter: ['0%', '6%'], fontSize: 10, color: '#4A6560' }, detail: { offsetCenter: ['0%', '20%'], fontSize: 12, fontWeight: 'bold', color: '#2F9B83', formatter: '{value}%' }, itemStyle: { color: '#2F9B83' } },
          { value: scrollScore, name: 'Scroll Médio', title: { offsetCenter: ['0%', '40%'], fontSize: 10, color: '#4A6560' }, detail: { offsetCenter: ['0%', '54%'], fontSize: 12, fontWeight: 'bold', color: '#0284C7', formatter: '{value}%' }, itemStyle: { color: '#0284C7' } },
        ],
      },
    ],
  };

  const infraResourcesOption: EChartsOption = {
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, backgroundColor: '#0E3A34', textStyle: { color: '#FFFFFF', fontSize: 12 } },
    legend: { top: 0, right: 0, textStyle: { color: '#4A6560', fontSize: 11 } },
    grid: { left: 160, right: 20, top: 32, bottom: 24 },
    xAxis: {
      type: 'value',
      splitLine: { lineStyle: { color: '#E1EAE6', type: 'dashed' } },
      axisLabel: { color: '#4A6560', fontSize: 11, fontFamily: 'JetBrains Mono' },
    },
    yAxis: {
      type: 'category',
      data: snapshot.services.map((s) => s.name),
      axisLabel: { color: '#0D2925', fontSize: 11 },
    },
    series: [
      { name: 'CPU %', type: 'bar', barMaxWidth: 12, data: snapshot.services.map((s) => s.cpu_percent), itemStyle: { color: '#14574B', borderRadius: [0, 3, 3, 0] } },
      { name: 'RAM (x10 MB)', type: 'bar', barMaxWidth: 12, data: snapshot.services.map((s) => s.memory_mb === null ? null : Math.round(s.memory_mb / 10)), itemStyle: { color: '#0284C7', borderRadius: [0, 3, 3, 0] } },
    ],
  };

  // Sparkline helper from timeseries
  const renderSparkline = (values: number[], strokeColor: string) => {
    const pts = values.slice(-12);
    if (pts.length < 2) return null;
    const max = Math.max(1, ...pts);
    const min = Math.min(...pts);
    const span = Math.max(1, max - min);
    const coords = pts.map((v, idx) => {
      const x = (idx / (pts.length - 1)) * 72;
      const y = 18 - ((v - min) / span) * 14;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });
    return (
      <svg width="72" height="20" viewBox="0 0 72 20" className="shrink-0" aria-hidden="true">
        <polyline fill="none" stroke={strokeColor} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" points={coords.join(' ')} />
      </svg>
    );
  };

  // Filtered tables (incorporating active Drill-Down filters)
  const baseFilteredPages = snapshot.top_pages.filter((p) => {
    if (drillRoute && p.page_id !== drillRoute) return false;
    return p.page_id.toLowerCase().includes(routeSearch.toLowerCase());
  });
  const orderedPages =
    pagesTab === 'least'
      ? [...baseFilteredPages].sort((a, b) => a.views - b.views)
      : baseFilteredPages;

  const filteredSessions = snapshot.sessions.filter((s) => {
    if (drillState && s.geo_state !== drillState) return false;
    if (drillRoute && s.current_page !== drillRoute) return false;
    if (sessionStatusFilter !== 'all' && s.status !== sessionStatusFilter) return false;
    if (sessionSearch) {
      const q = sessionSearch.toLowerCase();
      return (
        s.session_id.toLowerCase().includes(q) ||
        s.current_page.toLowerCase().includes(q) ||
        s.geo_city.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const filteredEvents = snapshot.recent_events.filter((e) => {
    if (logSystemFilter !== 'all' && e.system !== logSystemFilter) return false;
    if (drillRoute && e.page_id !== drillRoute) return false;
    if (drillService && !e.service.includes(drillService) && !drillService.toLowerCase().includes(formatSystemName(e.system).toLowerCase())) {
      if (!drillService.toLowerCase().includes(e.system.split('_')[0])) return false;
    }
    if (!logSearch) return true;
    const q = logSearch.toLowerCase();
    return (
      e.event_name.toLowerCase().includes(q) ||
      e.trace_id.toLowerCase().includes(q) ||
      e.page_id.toLowerCase().includes(q) ||
      e.service.toLowerCase().includes(q)
    );
  });

  const filteredAudits = snapshot.audit_logs.filter((a) => {
    if (!logSearch) return true;
    const q = logSearch.toLowerCase();
    return (
      a.action.toLowerCase().includes(q) ||
      a.actor_email.toLowerCase().includes(q) ||
      a.trace_id.toLowerCase().includes(q) ||
      a.sanitized_detail.toLowerCase().includes(q)
    );
  });

  const sensitiveAudits = snapshot.audit_logs.filter((a) =>
    ['export_completed', 'technical_config_updated', 'alert_rule_updated', 'service_restart_requested', 'revoke_other_sessions', 'permission_change'].includes(a.action),
  );

  // Action Handlers
  const runConnectivityTest = async (target: string) => {
    setConnResult(null);
    const res = await analyticsFetch('/api/analytics/operations/connectivity-test', {
      method: 'POST',
      body: JSON.stringify({ target }),
    });
    const data = await res.json();
    setConnResult(
      res.ok
        ? `Conectividade OK para ${data.target}: ${data.latency_ms} ms (${formatTimestamp(data.checked_at_utc, timezone)})`
        : data.message || 'Falha no teste.',
    );
  };

  const triggerControlledRestart = async () => {
    if (!confirmRestart) {
      setOpFeedback('Marque a confirmação explícita antes de executar o reinício controlado.');
      return;
    }
    const res = await analyticsFetch('/api/analytics/operations/restart-service', {
      method: 'POST',
      body: JSON.stringify({ service_id: restartTarget, confirmed: true }),
    });
    const data = await res.json();
    setOpFeedback(data.message || 'Operação registrada.');
    setConfirmRestart(false);
  };

  const triggerTestAlert = async () => {
    const res = await analyticsFetch('/api/analytics/operations/test-alert', {
      method: 'POST',
      body: JSON.stringify({ rule_id: 'rule_err_rate' }),
    });
    const data = await res.json();
    if (res.ok && data.delivery) {
      setAlertFeedback(`Alerta "${data.delivery.rule_name}": ${data.delivery.status} (${data.delivery.recipient}).`);
      onRefreshSnapshot();
    }
  };

  const handleMuteAlertRule = async (ruleId: string, minutes: number) => {
    const res = await analyticsFetch(`/api/analytics/alerts/${ruleId}/mute`, {
      method: 'POST',
      body: JSON.stringify({ minutes }),
    });
    if (res.ok) {
      setAlertFeedback(minutes > 0 ? `Regra silenciada por ${minutes} min (auditado).` : 'Silenciamento removido.');
      onRefreshSnapshot();
    }
  };

  const handleRevokeOtherSessions = async () => {
    const res = await analyticsFetch('/api/analytics/revoke-others', {
      method: 'POST',
    });
    const data = await res.json();
    if (res.ok) {
      setSecActionMsg(`${data.revoked_count} sessão(ões) paralela(s) revogada(s) e registrada(s) em auditoria.`);
      loadSecurityData();
      onRefreshSnapshot();
    }
  };

  const handleGenerateReport = async () => {
    setCreatingReport(true);
    try {
      const res = await analyticsFetch('/api/analytics/reports', {
        method: 'POST',
        body: JSON.stringify({
          scope: reportScope,
          format: reportFormat,
          filters: { includePrototype: snapshot.has_prototype_data },
        }),
      });
      if (res.ok) {
        onRefreshSnapshot();
        if (reportFormat === 'PDF') window.print();
      }
    } finally {
      setCreatingReport(false);
    }
  };

  const handleCreateSchedule = async () => {
    const res = await analyticsFetch('/api/analytics/reports/schedule', {
      method: 'POST',
      body: JSON.stringify({
        name: scheduleName,
        scope: reportScope,
        format: scheduleFormat,
        frequency: scheduleFreq,
        recipient: scheduleRecipient,
      }),
    });
    if (res.ok) onRefreshSnapshot();
  };

  const handleDeleteSchedule = async (scheduleId: string) => {
    const res = await analyticsFetch(`/api/analytics/reports/schedule/${scheduleId}`, {
      method: 'DELETE',
    });
    if (res.ok) onRefreshSnapshot();
  };

  const handleUpdateAlertRule = async (rule: AlertRuleRecord) => {
    const nextThreshold = editingRuleThresholds[rule.rule_id] ?? rule.threshold;
    const res = await analyticsFetch(`/api/analytics/alerts/${rule.rule_id}`, {
      method: 'PATCH',
      body: JSON.stringify({ threshold: nextThreshold, enabled: rule.enabled }),
    });
    if (res.ok) {
      setConfigMsg(`Regra "${rule.name}" salva com limiar ${nextThreshold}${rule.unit}.`);
      onRefreshSnapshot();
    }
  };

  const handleToggleAlertRule = async (rule: AlertRuleRecord) => {
    const res = await analyticsFetch(`/api/analytics/alerts/${rule.rule_id}`, {
      method: 'PATCH',
      body: JSON.stringify({ enabled: !rule.enabled }),
    });
    if (res.ok) onRefreshSnapshot();
  };

  const sortedWidgets = [...widgets].sort((a, b) => a.order - b.order);

  const handleSaveView = async () => {
    const res = await analyticsFetch('/api/analytics/views', {
      method: 'POST',
      body: JSON.stringify({ name: viewName, widgets: sortedWidgets }),
    });
    const data = await res.json();
    if (res.ok) {
      onViewSaved(data.views);
      setConfigMsg(`Visão "${data.view.name}" salva e auditada.`);
    }
  };

  const handleSaveConfig = async () => {
    const res = await analyticsFetch('/api/analytics/config', {
      method: 'POST',
      body: JSON.stringify({
        retentionDays: { events: retentionEvents, sessions: 30, logs: 180, audit: 365 },
        samplingRatePercent: sampling,
      }),
    });
    if (res.ok) {
      setConfigMsg('Política de retenção e amostragem atualizada com auditoria.');
    }
  };

  const jumpTo = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const hasDrilldown = Boolean(drillState || drillRoute || drillService);

  const renderBlockContent = (w: DashboardWidgetConfig) => {
    const colClass = w.colSpan === 2 ? 'xl:col-span-2' : 'xl:col-span-1';

    switch (w.id) {
      case 'sec_01':
        return (
          <section key={w.id} className={`${colClass} space-y-4`}>
            <SectionHeading
              id="sec-01"
              number="01"
              title="01. Visão Global Executiva"
              priorityLabel="Resumo em Tempo Quase Real"
              description="Principais indicadores de uso, formulários, erros críticos, requisições/min e comparativo direto dos sistemas."
            />

            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
              {[
                { key: 'online_users', label: 'Usuários Online', value: formatNumber(kpis.online_users), sub: `${kpis.sessions_active} ativas`, target: 'sec-03', color: '#14574B', spark: snapshot.timeseries.map((t) => t.events) },
                { key: 'estimated_unique_visitors', label: 'Únicos Est.', value: formatNumber(kpis.estimated_unique_visitors), sub: comparePrevious ? `${kpi_deltas.visitors_percent >= 0 ? '+' : ''}${kpi_deltas.visitors_percent}% vs ant.` : `${kpis.sessions_total} sessões`, target: 'sec-02', color: '#2F9B83', spark: snapshot.timeseries.map((t) => t.pageviews) },
                { key: 'pageviews', label: 'Pageviews', value: formatNumber(kpis.pageviews), sub: comparePrevious ? `${kpi_deltas.pageviews_percent >= 0 ? '+' : ''}${kpi_deltas.pageviews_percent}% vs ant.` : `${traffic_breakdown.avg_pages_per_session} pág/sessão`, target: 'sec-02', color: '#0284C7', spark: snapshot.timeseries.map((t) => t.pageviews) },
                { key: 'events_per_minute', label: 'Eventos / min', value: String(kpis.events_per_minute), sub: comparePrevious ? `${kpi_deltas.events_percent >= 0 ? '+' : ''}${kpi_deltas.events_percent}% vol.` : 'Fluxo ativo', target: 'sec-11', color: '#4F46E5', spark: snapshot.timeseries.map((t) => t.events) },
                { key: 'form_completion_rate', label: 'Formulários', value: `${kpis.forms_started}/${kpis.forms_completed}`, sub: kpis.forms_started > 0 ? `${Math.round((kpis.forms_completed / kpis.forms_started) * 100)}% concl.` : 'Aguardando', target: 'sec-06', color: '#0D9488', spark: snapshot.funnel_steps.map((f) => f.sessions) },
                { key: 'api_p95_latency', label: 'Disponib. APIs', value: `${kpis.service_availability_percent ?? '—'}%`, sub: `${kpis.requests_per_minute} req/min`, target: 'sec-08', color: '#16A34A', spark: snapshot.services.map((s) => s.uptime_percent) },
                { key: 'critical_errors', label: 'Erros Críticos', value: String(kpis.critical_errors), sub: comparePrevious ? `${kpi_deltas.errors_percent >= 0 ? '+' : ''}${kpi_deltas.errors_percent}% vs ant.` : 'HTTP/JS/Cálc', target: 'sec-10', color: '#B91C1C', spark: snapshot.timeseries.map((t) => t.errors) },
                { key: 'open_incidents', label: 'Incidentes', value: String(kpis.open_incidents), sub: kpis.open_incidents > 0 ? 'Abertos agora' : 'Estável', target: 'sec-10', color: '#D97706', spark: snapshot.timeseries.map((t) => t.errors) },
              ].map((card) => (
                <div key={card.key} className="bg-white border border-[#DCE6E1] hover:border-[#14574B]/50 rounded-xl p-3.5 flex flex-col justify-between gap-2 transition-colors">
                  <div className="flex items-start justify-between gap-1">
                    <span className="text-[11px] font-semibold text-[#4A6560] leading-tight">{card.label}</span>
                    {metricDefinitions.some((d) => d.key === card.key) && (
                      <button
                        type="button"
                        onClick={() => setSelectedMetricKey(selectedMetricKey === card.key ? null : card.key)}
                        className="text-[#4A6560] hover:text-[#14574B] p-0.5 rounded shrink-0"
                        title="Ver fórmula auditável"
                        aria-label={`Fórmula de ${card.label}`}
                      >
                        <Info className="w-3 h-3" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                  <div className="flex items-end justify-between gap-2">
                    <div className="text-xl font-bold text-[#0D2925] font-mono tabular-nums tracking-tight">
                      {card.value}
                    </div>
                    {renderSparkline(card.spark.filter((value): value is number => value !== null), card.color)}
                  </div>
                  <div className="flex items-center justify-between gap-1 pt-1.5 border-t border-[#EEF3F0]">
                    <span className="text-[10px] text-[#4A6560] truncate">{card.sub}</span>
                    <button
                      type="button"
                      onClick={() => jumpTo(card.target)}
                      className="text-[10px] font-semibold text-[#14574B] hover:underline flex items-center shrink-0"
                    >
                      <span>Ir</span>
                      <ChevronRight className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* System-by-system Executive Comparison Chart + Live Health Strip */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
              <div className="lg:col-span-7">
                <EChartPanel
                  title="Comparativo Consolidado por Sistema (Volume × Disponibilidade)"
                  subtitle="Sessões, pageviews, eventos e disponibilidade (%) lado a lado"
                  option={systemCompareOption}
                  height={235}
                  isEmpty={snapshot.system_summary.every((s) => s.events === 0)}
                  tableColumns={[
                    { key: 'system', label: 'Sistema', align: 'left' },
                    { key: 'sessions', label: 'Sessões', align: 'right' },
                    { key: 'pageviews', label: 'Pageviews', align: 'right' },
                    { key: 'events', label: 'Eventos', align: 'right' },
                    { key: 'availability_percent', label: 'Disp. %', align: 'right' },
                  ]}
                  tableRows={snapshot.system_summary.map((s) => ({
                    system: formatSystemName(s.system),
                    sessions: s.sessions,
                    pageviews: s.pageviews,
                    events: s.events,
                    availability_percent: s.availability_percent,
                  }))}
                  ariaSummary="Comparativo de sessões, pageviews, eventos e disponibilidade por sistema."
                />
              </div>
              <div className="lg:col-span-5 grid grid-cols-1 sm:grid-cols-2 gap-3 content-stretch">
                {snapshot.system_summary.map((sys) => (
                  <div key={sys.system} className="bg-white border border-[#DCE6E1] rounded-xl p-4 flex flex-col justify-between gap-2 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="font-bold text-[#0D2925] leading-snug">{formatSystemName(sys.system)}</div>
                      <span className="font-mono font-bold text-sm text-[#14574B] shrink-0">{sys.availability_percent ?? '—'}%</span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#EEF3F0] font-mono tabular-nums">
                      <div>
                        <div className="text-[10px] text-[#4A6560]">Sessões</div>
                        <div className="font-bold text-[#0D2925]">{sys.sessions}</div>
                      </div>
                      <div>
                        <div className="text-[10px] text-[#4A6560]">Views</div>
                        <div className="font-bold text-[#2F9B83]">{sys.pageviews}</div>
                      </div>
                      <div>
                        <div className="text-[10px] text-[#4A6560]">Erros</div>
                        <div className={`font-bold ${sys.errors > 0 ? 'text-[#B91C1C]' : 'text-[#0D2925]'}`}>{sys.errors}</div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {activeDefinition && (
              <div className="bg-white border border-[#14574B] rounded-lg p-4 flex flex-wrap items-start justify-between gap-4 text-xs">
                <div className="space-y-1">
                  <div className="font-semibold text-[#0D2925]">
                    Fórmula Auditável: {activeDefinition.label} · Confiança: {activeDefinition.confidence}
                  </div>
                  <div className="font-mono text-[11px] text-[#14574B]">{activeDefinition.formula}</div>
                  <div className="text-[#4A6560]">
                    Fonte: {activeDefinition.source} · Janela: {activeDefinition.window} · Exclusões: {activeDefinition.exclusions}
                  </div>
                </div>
                <button type="button" onClick={() => setSelectedMetricKey(null)} className="font-semibold text-[#14574B] hover:underline">
                  Fechar
                </button>
              </div>
            )}
          </section>
        );

      case 'sec_02':
        return (
          <section key={w.id} className={`${colClass} space-y-4`}>
            <SectionHeading
              id="sec-02"
              number="02"
              title="02. Tráfego, Visitantes, Horários de Pico e Entrada/Saída"
              priorityLabel="Prioridade 1"
              description="Série temporal, mapa de calor hora × dia, novos vs. recorrentes, entrada/saída, canais, mais/menos acessadas e dispositivos."
              rightSlot={
                <button
                  type="button"
                  onClick={() =>
                    exportRowsToCsv(
                      'adtis-v4-paginas.csv',
                      ['Rota', 'Sistema', 'Views', 'Únicos Est.', 'Engajamento (s)', 'Saída (%)', 'Tendência (%)'],
                      orderedPages.map((p) => [p.page_id, formatSystemName(p.system), p.views, p.unique_visitors, p.avg_engagement_sec, p.exit_rate_percent, p.trend_percent]),
                    )
                  }
                  className="px-3 py-1.5 text-xs font-semibold bg-white border border-[#E1EAE6] hover:bg-[#F1F5F3] text-[#14574B] rounded-md flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>CSV Páginas</span>
                </button>
              }
            />

            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
              <div className="bg-white border border-[#E1EAE6] rounded-lg p-3.5">
                <div className="text-[11px] text-[#4A6560]">Novas vs. Recorrentes</div>
                <div className="text-base font-bold font-mono tabular-nums text-[#0D2925] mt-1">
                  {traffic_breakdown.new_sessions} · {traffic_breakdown.returning_sessions}
                </div>
              </div>
              <div className="bg-white border border-[#E1EAE6] rounded-lg p-3.5">
                <div className="text-[11px] text-[#4A6560]">Autenticados vs. Anônimos</div>
                <div className="text-base font-bold font-mono tabular-nums text-[#0D2925] mt-1">
                  {traffic_breakdown.authenticated_sessions} · {traffic_breakdown.anonymous_sessions}
                </div>
              </div>
              <div className="bg-white border border-[#E1EAE6] rounded-lg p-3.5">
                <div className="text-[11px] text-[#4A6560]">Páginas/Sessão · Duração</div>
                <div className="text-base font-bold font-mono tabular-nums text-[#0D2925] mt-1">
                  {traffic_breakdown.avg_pages_per_session} · {formatDuration(traffic_breakdown.avg_session_duration_sec)}
                </div>
              </div>
              <div className="bg-white border border-[#E1EAE6] rounded-lg p-3.5">
                <div className="text-[11px] text-[#4A6560]">Principal Entrada</div>
                <div className="text-xs font-mono font-semibold text-[#14574B] truncate mt-1.5">
                  {traffic_breakdown.entry_pages[0]?.page_id || 'Sem dados'} ({traffic_breakdown.entry_pages[0]?.count ?? 0})
                </div>
              </div>
              <div className="bg-white border border-[#E1EAE6] rounded-lg p-3.5">
                <div className="text-[11px] text-[#4A6560]">Principal Saída</div>
                <div className="text-xs font-mono font-semibold text-[#0D2925] truncate mt-1.5">
                  {traffic_breakdown.exit_pages[0]?.page_id || 'Sem dados'} ({traffic_breakdown.exit_pages[0]?.count ?? 0})
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              <div className="lg:col-span-2">
                <EChartPanel
                  title="Série Temporal de Eventos, Pageviews e Erros"
                  subtitle="Arraste a barra inferior para zoom temporal e compare com janela anterior"
                  dataOriginLabel={dataLabel}
                  option={trafficOption}
                  height={265}
                  isEmpty={snapshot.timeseries.every((t) => t.events === 0)}
                  onEmptyAction={onSeedPrototype}
                  emptyActionLabel="Ativar Protótipo (3 Sistemas)"
                  tableColumns={[
                    { key: 'bucket', label: 'Janela', align: 'left' },
                    { key: 'events', label: 'Eventos', align: 'right' },
                    { key: 'pageviews', label: 'Pageviews', align: 'right' },
                    { key: 'errors', label: 'Erros', align: 'right' },
                  ]}
                  tableRows={snapshot.timeseries}
                  ariaSummary="Série temporal de tráfego e eventos."
                />
              </div>

              <div className="lg:col-span-1">
                <EChartPanel
                  title="Mapa de Calor: Horários de Pico"
                  subtitle="Distribuição dia da semana × faixa de hora"
                  option={peakHoursOption}
                  height={265}
                  isEmpty={traffic_breakdown.peak_hours_heatmap.length === 0}
                  tableColumns={[
                    { key: 'day', label: 'Dia', align: 'left' },
                    { key: 'hour', label: 'Hora', align: 'right' },
                    { key: 'events', label: 'Eventos', align: 'right' },
                  ]}
                  tableRows={traffic_breakdown.peak_hours_heatmap}
                  ariaSummary="Mapa de calor de horários de pico."
                />
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-4">
                <EChartPanel
                  title="Canais de Aquisição"
                  subtitle="Direto, busca orgânica, referência, UTM e interno"
                  option={acquisitionOption}
                  height={250}
                  isEmpty={snapshot.acquisition.length === 0}
                  tableColumns={[
                    { key: 'source', label: 'Canal', align: 'left' },
                    { key: 'sessions', label: 'Sessões', align: 'right' },
                    { key: 'share_percent', label: '%', align: 'right' },
                  ]}
                  tableRows={snapshot.acquisition}
                  ariaSummary="Sessões por canal de aquisição."
                />
              </div>

              <div className="lg:col-span-4">
                <EChartPanel
                  title="Distribuição por Dispositivo"
                  subtitle="Proporção desktop, mobile e tablet"
                  option={devicesDonutOption}
                  height={250}
                  isEmpty={snapshot.devices.length === 0}
                  tableColumns={[
                    { key: 'device', label: 'Dispositivo', align: 'left' },
                    { key: 'sessions', label: 'Sessões', align: 'right' },
                    { key: 'share_percent', label: '%', align: 'right' },
                  ]}
                  tableRows={snapshot.devices}
                  ariaSummary="Proporção de sessões por dispositivo."
                />
              </div>

              <div className="lg:col-span-4">
                <EChartPanel
                  title="Composição de Sessões"
                  subtitle="Novas, recorrentes, autenticadas e anônimas"
                  option={sessionMixDonutOption}
                  height={250}
                  isEmpty={kpis.sessions_total === 0}
                  tableColumns={[
                    { key: 'segmento', label: 'Segmento', align: 'left' },
                    { key: 'total', label: 'Sessões', align: 'right' },
                  ]}
                  tableRows={[
                    { segmento: 'Novas', total: traffic_breakdown.new_sessions },
                    { segmento: 'Recorrentes', total: traffic_breakdown.returning_sessions },
                    { segmento: 'Autenticadas', total: traffic_breakdown.authenticated_sessions },
                    { segmento: 'Anônimas', total: traffic_breakdown.anonymous_sessions },
                  ]}
                  ariaSummary="Composição de novas, recorrentes, autenticadas e anônimas."
                />
              </div>

              <div className="lg:col-span-7 bg-white border border-[#DCE6E1] rounded-xl p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1 bg-[#F1F5F3] border border-[#DCE6E1] p-0.5 rounded-lg text-[11px]">
                    <button
                      type="button"
                      onClick={() => setPagesTab('top')}
                      className={`px-2.5 py-1 rounded-md font-semibold ${pagesTab === 'top' ? 'bg-[#14574B] text-white' : 'text-[#4A6560]'}`}
                    >
                      Mais Acessadas
                    </button>
                    <button
                      type="button"
                      onClick={() => setPagesTab('least')}
                      className={`px-2.5 py-1 rounded-md font-semibold ${pagesTab === 'least' ? 'bg-[#14574B] text-white' : 'text-[#4A6560]'}`}
                    >
                      Menos Acessadas
                    </button>
                  </div>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#4A6560] absolute left-2.5 top-2" aria-hidden="true" />
                    <input
                      type="text"
                      value={routeSearch}
                      onChange={(e) => setRouteSearch(e.target.value)}
                      placeholder="Filtrar rota..."
                      className="w-44 pl-8 pr-2.5 py-1 text-xs border border-[#DCE6E1] rounded-lg"
                    />
                  </div>
                </div>
                <div className="overflow-x-auto border border-[#DCE6E1] rounded-lg max-h-[230px]">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-[#F1F5F3] text-[#0D2925] sticky top-0">
                      <tr>
                        <th className="py-2 px-3 font-semibold border-b border-[#DCE6E1]">Rota (clique p/ filtrar)</th>
                        <th className="py-2 px-2.5 font-semibold border-b border-[#DCE6E1]">Sistema</th>
                        <th className="py-2 px-2.5 font-semibold border-b border-[#DCE6E1] text-right">Views</th>
                        <th className="py-2 px-2.5 font-semibold border-b border-[#DCE6E1] text-right">Saída</th>
                        <th className="py-2 px-3 font-semibold border-b border-[#DCE6E1] text-right">Tendência</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEF3F0]">
                      {orderedPages.slice(0, 12).map((p) => (
                        <tr
                          key={`${p.system}:${p.page_id}`}
                          onClick={() => setDrillRoute(drillRoute === p.page_id ? null : p.page_id)}
                          className="hover:bg-[#F1F5F3] cursor-pointer"
                        >
                          <td className="py-2 px-3 font-mono text-[11px] truncate max-w-[200px] text-[#14574B] font-semibold">
                            {p.page_id}
                          </td>
                          <td className="py-2 px-2.5 text-[#4A6560]">{formatSystemName(p.system)}</td>
                          <td className="py-2 px-2.5 text-right font-mono tabular-nums font-semibold">{p.views}</td>
                          <td className="py-2 px-2.5 text-right font-mono tabular-nums">{p.exit_rate_percent}%</td>
                          <td className={`py-2 px-3 text-right font-mono tabular-nums font-semibold ${p.trend_percent >= 0 ? 'text-[#14574B]' : 'text-[#B91C1C]'}`}>
                            {p.trend_percent >= 0 ? `+${p.trend_percent}%` : `${p.trend_percent}%`}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="lg:col-span-5 bg-white border border-[#DCE6E1] rounded-xl p-5 space-y-3">
                <h3 className="text-[15px] font-bold text-[#0D2925]">Entrada/Saída & Dispositivos Detalhados</h3>
                <div className="divide-y divide-[#EEF3F0] border border-[#DCE6E1] rounded-lg max-h-[230px] overflow-y-auto text-xs">
                  {traffic_breakdown.entry_pages.slice(0, 2).map((ep, i) => (
                    <div key={`en-${i}`} className="p-2.5 flex justify-between items-center bg-[#F1F5F3]/60">
                      <span className="font-mono text-[11px] text-[#14574B] font-semibold truncate max-w-[240px]">Entrada: {ep.page_id}</span>
                      <span className="font-mono tabular-nums font-bold">{ep.count}</span>
                    </div>
                  ))}
                  {traffic_breakdown.exit_pages.slice(0, 2).map((ex, i) => (
                    <div key={`ex-${i}`} className="p-2.5 flex justify-between items-center bg-[#F1F5F3]/60">
                      <span className="font-mono text-[11px] text-[#0D2925] font-semibold truncate max-w-[240px]">Saída: {ex.page_id}</span>
                      <span className="font-mono tabular-nums font-bold">{ex.count}</span>
                    </div>
                  ))}
                  {snapshot.devices.slice(0, 6).map((d, i) => (
                    <div key={`dev-${i}`} className="p-2.5 flex justify-between items-center gap-2">
                      <div className="min-w-0">
                        <div className="text-[#0D2925] capitalize font-semibold truncate">
                          {d.device} · {d.os}
                        </div>
                        <div className="text-[11px] text-[#4A6560] font-mono truncate">
                          {d.browser} {d.browser_version} · {d.viewport}
                        </div>
                      </div>
                      <span className="font-mono tabular-nums text-[#14574B] font-semibold shrink-0">
                        {d.sessions} ({d.share_percent}%)
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>
        );

      case 'sec_03':
        return (
          <section key={w.id} className={`${colClass} space-y-4`}>
            <SectionHeading
              id="sec-03"
              number="03"
              title="03. Sessões ao Vivo"
              priorityLabel="Presença Pseudônima"
              description="Sessões ativas, origem, dispositivo, páginas anteriores e timeline clicável sem gravar digitação."
              rightSlot={
                <button
                  type="button"
                  onClick={onTogglePause}
                  className="px-3 py-1.5 text-xs font-semibold bg-white border border-[#E1EAE6] hover:bg-[#F1F5F3] text-[#14574B] rounded-md"
                >
                  {isPaused ? 'Retomar Stream' : 'Pausar Lista'}
                </button>
              }
            />

            {(isPaused || isStale) && (
              <div className="p-2.5 bg-[#FEF3C7] border border-[#D97706] rounded-md text-xs text-[#92400E]">
                {isPaused
                  ? 'Atualização da interface pausada; ingestão no backend continua ativa.'
                  : 'Aviso de atraso: última atualização SSE recebida há mais de 16 segundos.'}
              </div>
            )}

            <div className="bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="relative flex-1 min-w-[160px]">
                  <Search className="w-3.5 h-3.5 text-[#4A6560] absolute left-2.5 top-2" aria-hidden="true" />
                  <input
                    type="text"
                    value={sessionSearch}
                    onChange={(e) => setSessionSearch(e.target.value)}
                    placeholder="Buscar sessão, rota ou cidade..."
                    className="w-full pl-8 pr-3 py-1 text-xs border border-[#E1EAE6] rounded-md"
                  />
                </div>
                <div className="flex items-center gap-1 bg-[#F1F5F3] border border-[#E1EAE6] p-0.5 rounded-md">
                  {(['all', 'ativa', 'ociosa', 'encerrada'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setSessionStatusFilter(st)}
                      className={`px-2 py-1 text-[11px] font-medium rounded ${
                        sessionStatusFilter === st ? 'bg-white text-[#0D2925] border border-[#E1EAE6]' : 'text-[#4A6560]'
                      }`}
                    >
                      {st === 'all' ? 'Todas' : st}
                    </button>
                  ))}
                </div>
              </div>

              <div className="overflow-x-auto border border-[#E1EAE6] rounded-md max-h-[290px]">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-[#F1F5F3] text-[#0D2925] sticky top-0">
                    <tr>
                      <th className="py-2 px-3 font-semibold border-b border-[#E1EAE6]">Sessão</th>
                      <th className="py-2 px-3 font-semibold border-b border-[#E1EAE6]">Sistema / Rota</th>
                      <th className="py-2 px-3 font-semibold border-b border-[#E1EAE6]">Local</th>
                      <th className="py-2 px-3 font-semibold border-b border-[#E1EAE6] text-right">Duração</th>
                      <th className="py-2 px-3 font-semibold border-b border-[#E1EAE6] text-right">Timeline</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E1EAE6]">
                    {filteredSessions.slice(0, 12).map((s) => (
                      <tr key={s.session_id} className="hover:bg-[#F1F5F3]/60">
                        <td className="py-2 px-3">
                          <div className="font-mono text-[11px] font-medium text-[#0D2925]">{s.session_id}</div>
                          <div className="text-[11px] text-[#4A6560]">
                            {s.status} · {s.user_type} {s.user_id ? `(${s.user_id})` : ''}
                          </div>
                        </td>
                        <td className="py-2 px-3">
                          <div className="font-medium text-[#0D2925]">{formatSystemName(s.system)}</div>
                          <div className="font-mono text-[11px] text-[#4A6560] truncate max-w-[140px]">{s.current_page}</div>
                        </td>
                        <td className="py-2 px-3 text-[#4A6560]">{s.geo_city}/{s.geo_state}</td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">{formatDuration(s.duration_seconds)}</td>
                        <td className="py-2 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => setSelectedSession(selectedSession?.session_id === s.session_id ? null : s)}
                            className="px-2 py-1 text-[11px] font-medium text-[#14574B] border border-[#E1EAE6] rounded hover:bg-[#F1F5F3] inline-flex items-center gap-1"
                          >
                            <Eye className="w-3 h-3" aria-hidden="true" />
                            <span>Ver</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {selectedSession && (
                <div className="p-3 bg-[#F1F5F3] border border-[#14574B] rounded-md space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[#0D2925]">Timeline: {selectedSession.session_id}</span>
                    <button type="button" onClick={() => setSelectedSession(null)} className="text-[#14574B] font-semibold hover:underline">
                      Fechar
                    </button>
                  </div>
                  <div className="text-[11px] text-[#4A6560] space-y-0.5 pb-1 border-b border-[#E1EAE6]">
                    <div>
                      Origem: <strong>{selectedSession.acquisition_source}</strong> · {selectedSession.device_type} ({selectedSession.os}, {selectedSession.browser} {selectedSession.browser_version}, {selectedSession.viewport})
                    </div>
                    <div>
                      Última atividade: <span className="font-mono">{formatTimestamp(selectedSession.last_activity_at, timezone)}</span> · Rotas anteriores: <span className="font-mono">{selectedSession.previous_pages.join(' → ') || 'Nenhuma'}</span>
                    </div>
                  </div>
                  <div className="max-h-[140px] overflow-y-auto divide-y divide-[#E1EAE6]">
                    {selectedSession.timeline.map((item) => (
                      <div key={item.event_id} className="py-1.5 flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] text-[#0D2925] truncate">
                          <strong className="text-[#14574B]">{item.event_name}</strong> · {item.page_id}
                        </span>
                        <span className="font-mono tabular-nums text-[11px] text-[#4A6560] shrink-0">
                          {formatTimestamp(item.occurred_at, timezone)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </section>
        );

      case 'sec_04':
        return (
          <section key={w.id} className={`${colClass} space-y-4`}>
            <SectionHeading
              id="sec-04"
              number="04"
              title="04. Geolocalização e Mapas (Brasil e Mundial)"
              priorityLabel="LGPD · Supressão < 2"
              description="Mapa interativo por UF e macrorregião mundial. Geolocalização por IP é aproximada (não é GPS)."
            />

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
              <div className="lg:col-span-5">
                <GeoMapChart
                  byState={byState}
                  totalSessions={snapshot.kpis.sessions_total}
                  selectedState={drillState}
                  onSelectState={setDrillState}
                />
              </div>

              <div className="lg:col-span-3">
                <EChartPanel
                  title="Ranking de UFs"
                  subtitle="Sessões totais vs. ativas"
                  option={geoTopStatesOption}
                  height={270}
                  isEmpty={topStates.length === 0}
                  onChartClick={(p) => {
                    if (p.name) setDrillState(drillState === p.name ? null : p.name);
                  }}
                  tableColumns={[
                    { key: 'state', label: 'UF', align: 'left' },
                    { key: 'sessions', label: 'Sessões', align: 'right' },
                    { key: 'active', label: 'Ativas', align: 'right' },
                  ]}
                  tableRows={topStates}
                  ariaSummary="Ranking das unidades federativas por sessões."
                />
              </div>

              <div className="lg:col-span-4 bg-white border border-[#DCE6E1] rounded-xl p-4 flex flex-col gap-2.5">
                <div className="flex items-start gap-2 text-[11px] text-[#4A6560] pb-2 border-b border-[#EEF3F0]">
                  <ShieldAlert className="w-4 h-4 text-[#14574B] shrink-0" aria-hidden="true" />
                  <span>
                    Cidades &lt; 2 sessões sofrem supressão LGPD ({snapshot.geo_regions.filter((g) => g.suppressed_small_cell).length} suprimida(s)). Clique na UF para filtrar.
                  </span>
                </div>
                <div className="overflow-x-auto border border-[#DCE6E1] rounded-lg flex-1 max-h-[260px]">
                  <table className="w-full text-left border-collapse text-[11px]">
                    <thead className="bg-[#F1F5F3] text-[#0D2925] sticky top-0">
                      <tr>
                        <th className="py-1.5 px-2.5 font-semibold border-b border-[#DCE6E1]">UF / Cidade</th>
                        <th className="py-1.5 px-2 font-semibold border-b border-[#DCE6E1]">Confiança</th>
                        <th className="py-1.5 px-2 font-semibold border-b border-[#DCE6E1] text-right">Sessões</th>
                        <th className="py-1.5 px-2.5 font-semibold border-b border-[#DCE6E1]">LGPD</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEF3F0]">
                      {snapshot.geo_regions.slice(0, 12).map((g, i) => (
                        <tr key={i} className="hover:bg-[#F1F5F3]/60">
                          <td className="py-1.5 px-2.5 font-medium text-[#0D2925]">{g.state} · {g.city}</td>
                          <td className="py-1.5 px-2 text-[#4A6560]">{g.confidence}</td>
                          <td className="py-1.5 px-2 text-right font-mono tabular-nums font-semibold">{g.sessions}</td>
                          <td className="py-1.5 px-2.5 text-[#4A6560]">{g.suppressed_small_cell ? 'Suprimida' : 'Segura'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </section>
        );

      case 'sec_05':
        return (
          <section key={w.id} className={`${colClass} space-y-4`}>
            <SectionHeading
              id="sec-05"
              number="05"
              title="05. Analytics de Produto, DAU/WAU/MAU, Fluxos e Fricções"
              priorityLabel="Prioridade 2"
              description="Usuários ativos (DAU/WAU/MAU), adoção de recursos, pouco utilizados, diagrama Sankey e sinais heurísticos."
            />

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="bg-white border border-[#E1EAE6] rounded-lg p-3.5">
                <div className="text-[11px] text-[#4A6560]">DAU (24h Únicos Est.)</div>
                <div className="text-xl font-bold font-mono tabular-nums text-[#0D2925] mt-1">{product_engagement.dau}</div>
              </div>
              <div className="bg-white border border-[#E1EAE6] rounded-lg p-3.5">
                <div className="text-[11px] text-[#4A6560]">WAU (7 dias Únicos Est.)</div>
                <div className="text-xl font-bold font-mono tabular-nums text-[#0D2925] mt-1">{product_engagement.wau}</div>
              </div>
              <div className="bg-white border border-[#E1EAE6] rounded-lg p-3.5">
                <div className="text-[11px] text-[#4A6560]">MAU (30 dias Únicos Est.)</div>
                <div className="text-xl font-bold font-mono tabular-nums text-[#0D2925] mt-1">{product_engagement.mau}</div>
              </div>
              <div className="bg-white border border-[#E1EAE6] rounded-lg p-3.5">
                <div className="text-[11px] text-[#4A6560]">Taxa de Retorno</div>
                <div className="text-xl font-bold font-mono tabular-nums text-[#14574B] mt-1">{product_engagement.returning_rate_percent}%</div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <EChartPanel
                title="Frequência de Uso por Funcionalidade"
                subtitle="Acionamentos vs. sessões únicas"
                option={featuresOption}
                height={265}
                isEmpty={snapshot.product_features.length === 0}
                onEmptyAction={onSeedPrototype}
                emptyActionLabel="Ativar Protótipo"
                tableColumns={[
                  { key: 'feature', label: 'Recurso', align: 'left' },
                  { key: 'uses', label: 'Usos', align: 'right' },
                  { key: 'adoption_percent', label: 'Adoção %', align: 'right' },
                  { key: 'repeated_clicks', label: 'Cliques Rep.', align: 'right' },
                ]}
                tableRows={snapshot.product_features}
                ariaSummary="Frequência de uso por funcionalidade."
              />

              <EChartPanel
                title="Fluxos e Caminhos de Navegação (Sankey)"
                subtitle="Transições sequenciais de rotas observadas nas sessões"
                option={sankeyOption}
                height={265}
                isEmpty={acyclicLinks.length === 0}
                onEmptyAction={onSeedPrototype}
                emptyActionLabel="Ativar Protótipo"
                tableColumns={[
                  { key: 'source', label: 'Rota Origem', align: 'left' },
                  { key: 'target', label: 'Rota Destino', align: 'left' },
                  { key: 'value', label: 'Transições', align: 'right' },
                ]}
                tableRows={snapshot.navigation_flows}
                ariaSummary="Diagrama Sankey de caminhos de navegação entre páginas."
              />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-2.5">
                <h3 className="text-sm font-semibold text-[#0D2925]">Sinais Heurísticos de Fricção (Sem afirmar defeito sem evidência)</h3>
                <div className="overflow-x-auto border border-[#E1EAE6] rounded-md max-h-[190px]">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-[#F1F5F3] text-[#0D2925] sticky top-0">
                      <tr>
                        <th className="py-2 px-2.5 font-semibold border-b border-[#E1EAE6]">Recurso</th>
                        <th className="py-2 px-2.5 font-semibold border-b border-[#E1EAE6]">Sistema</th>
                        <th className="py-2 px-2 font-semibold border-b border-[#E1EAE6] text-right">Cliques Rep.</th>
                        <th className="py-2 px-2 font-semibold border-b border-[#E1EAE6] text-right">Erros UI</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E1EAE6]">
                      {snapshot.product_features.map((f) => (
                        <tr key={`${f.system}-${f.feature}`} className="hover:bg-[#F1F5F3]/60">
                          <td className="py-1.5 px-2.5 font-mono text-[11px]">{f.feature}</td>
                          <td className="py-1.5 px-2.5 text-[#4A6560]">{formatSystemName(f.system)}</td>
                          <td className="py-1.5 px-2 text-right font-mono tabular-nums text-[#B45309]">{f.repeated_clicks}</td>
                          <td className="py-1.5 px-2 text-right font-mono tabular-nums text-[#B91C1C]">{f.ui_errors}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-2.5">
                <h3 className="text-sm font-semibold text-[#0D2925]">Recursos Pouco Utilizados (Descoberta vs. Uso)</h3>
                <div className="divide-y divide-[#E1EAE6] border border-[#E1EAE6] rounded-md text-xs">
                  {product_engagement.least_used_features.length === 0 ? (
                    <div className="p-4 text-center text-[#4A6560]">Sem recursos registrados na janela.</div>
                  ) : (
                    product_engagement.least_used_features.map((f) => (
                      <div key={`low-${f.system}-${f.feature}`} className="p-2.5 flex items-center justify-between gap-2">
                        <div>
                          <div className="font-mono text-[11px] text-[#0D2925] font-medium">{f.feature}</div>
                          <div className="text-[11px] text-[#4A6560]">{formatSystemName(f.system)}</div>
                        </div>
                        <div className="text-right font-mono tabular-nums">
                          <div className="font-semibold text-[#0D2925]">{f.uses} usos</div>
                          <div className="text-[11px] text-[#4A6560]">{f.adoption_percent}% adoção</div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </section>
        );

      case 'sec_06':
        return (
          <section key={w.id} className={`${colClass} space-y-4`}>
            <SectionHeading
              id="sec-06"
              number="06"
              title="06. Funis, Jornadas, Abandono e Retenção por Coortes (D1/D7/D30)"
              priorityLabel="Conversão Completa"
              description="Conversão por etapa, tempo mediano, abandono estimado, empresas únicas vs. sessões e coortes longitudinais."
              rightSlot={
                <div className="flex items-center bg-white border border-[#E1EAE6] rounded-md p-0.5">
                  <button
                    type="button"
                    onClick={() => setFunnelUnitMode('sessions')}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded ${
                      funnelUnitMode === 'sessions' ? 'bg-[#14574B] text-white' : 'text-[#4A6560]'
                    }`}
                  >
                    Sessões
                  </button>
                  <button
                    type="button"
                    onClick={() => setFunnelUnitMode('unique_companies')}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded ${
                      funnelUnitMode === 'unique_companies' ? 'bg-[#14574B] text-white' : 'text-[#4A6560]'
                    }`}
                  >
                    Empresas Únicas
                  </button>
                </div>
              }
            />

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <div className="lg:col-span-6 space-y-4">
                <EChartPanel
                  title="Funil de Maturidade e Portal"
                  subtitle="Visita → Abertura → Início → Avanço → Conclusão → Cálculo → Portal"
                  option={funnelOption}
                  height={250}
                  isEmpty={snapshot.funnel_steps.every((s) => s.sessions === 0)}
                  onEmptyAction={onSeedPrototype}
                  emptyActionLabel="Ativar Protótipo"
                  tableColumns={[
                    { key: 'label', label: 'Etapa', align: 'left' },
                    { key: 'sessions', label: 'Sessões', align: 'right' },
                    { key: 'unique_companies', label: 'Empresas', align: 'right' },
                    { key: 'conversion_from_prev_percent', label: 'Conv. %', align: 'right' },
                  ]}
                  tableRows={snapshot.funnel_steps}
                  ariaSummary="Funil de etapas de formulário e portal empresa."
                />
                <EChartPanel
                  title="Curva de Retenção Longitudinal (Coortes)"
                  subtitle="Sessões iniciais e retenção D1 / D7"
                  option={cohortOption}
                  height={210}
                  isEmpty={snapshot.cohort_retention.length === 0}
                  tableColumns={[
                    { key: 'cohort', label: 'Coorte', align: 'left' },
                    { key: 'sessions', label: 'Sessões', align: 'right' },
                    { key: 'd1_percent', label: 'D1 %', align: 'right' },
                  ]}
                  tableRows={snapshot.cohort_retention.map((c) => ({
                    cohort: c.cohort,
                    sessions: c.sessions,
                    d1_percent: c.d1_percent ?? 0,
                  }))}
                  ariaSummary="Curva longitudinal de retenção por coorte."
                />
                <div className="p-3 bg-white border border-[#DCE6E1] rounded-xl text-[11px] text-[#4A6560]">
                  <strong className="text-[#0D2925]">Denominadores e Janelas:</strong> Conversão calculada passo a passo sobre a etapa imediatamente anterior na janela do filtro global; abandono estimado após 15 min sem avanço. Janelas D7/D30 sem histórico completo permanecem marcadas como aguardando.
                </div>
              </div>

              <div className="lg:col-span-6 space-y-5">
                <div className="bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-2.5">
                  <h3 className="text-sm font-semibold text-[#0D2925]">Conversão, Abandono e Tempo Mediano por Etapa</h3>
                  <div className="overflow-x-auto border border-[#E1EAE6] rounded-md">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="bg-[#F1F5F3] text-[#0D2925]">
                        <tr>
                          <th className="py-2 px-2.5 font-semibold border-b border-[#E1EAE6]">Etapa</th>
                          <th className="py-2 px-2.5 font-semibold border-b border-[#E1EAE6] text-right">Sessões</th>
                          <th className="py-2 px-2.5 font-semibold border-b border-[#E1EAE6] text-right">Abandono Est.</th>
                          <th className="py-2 px-2.5 font-semibold border-b border-[#E1EAE6] text-right">Conv.</th>
                          <th className="py-2 px-2.5 font-semibold border-b border-[#E1EAE6] text-right">Mediana</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E1EAE6]">
                        {snapshot.funnel_steps.map((st, i) => (
                          <tr key={st.step_id} className="hover:bg-[#F1F5F3]/60">
                            <td className="py-1.5 px-2.5 font-medium">{i + 1}. {st.label}</td>
                            <td className="py-1.5 px-2.5 text-right font-mono tabular-nums">{st.sessions}</td>
                            <td className="py-1.5 px-2.5 text-right font-mono tabular-nums text-[#B45309]">{st.abandon_estimated}</td>
                            <td className="py-1.5 px-2.5 text-right font-mono tabular-nums text-[#14574B]">{st.conversion_from_prev_percent}%</td>
                            <td className="py-1.5 px-2.5 text-right font-mono tabular-nums">{formatDuration(st.median_seconds)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-2.5">
                  <h3 className="text-sm font-semibold text-[#0D2925]">Matriz de Coortes e Retenção (D1 / D7 / D30)</h3>
                  <div className="overflow-x-auto border border-[#E1EAE6] rounded-md">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="bg-[#F1F5F3] text-[#0D2925]">
                        <tr>
                          <th className="py-2 px-2.5 font-semibold border-b border-[#E1EAE6]">Coorte (Data)</th>
                          <th className="py-2 px-2.5 font-semibold border-b border-[#E1EAE6] text-right">Sessões</th>
                          <th className="py-2 px-2.5 font-semibold border-b border-[#E1EAE6] text-right">D1</th>
                          <th className="py-2 px-2.5 font-semibold border-b border-[#E1EAE6] text-right">D7</th>
                          <th className="py-2 px-2.5 font-semibold border-b border-[#E1EAE6] text-right">D30</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E1EAE6]">
                        {snapshot.cohort_retention.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="py-4 text-center text-[#4A6560]">Sem coortes registradas.</td>
                          </tr>
                        ) : (
                          snapshot.cohort_retention.map((c) => (
                            <tr key={c.cohort} className="hover:bg-[#F1F5F3]/60">
                              <td className="py-1.5 px-2.5 font-mono">{c.cohort}</td>
                              <td className="py-1.5 px-2.5 text-right font-mono tabular-nums">{c.sessions}</td>
                              <td className="py-1.5 px-2.5 text-right font-mono tabular-nums">
                                {c.d1_percent !== null ? `${c.d1_percent}%` : 'Janela < 1d'}
                              </td>
                              <td className="py-1.5 px-2.5 text-right font-mono tabular-nums text-[#4A6560]">
                                {c.d7_percent !== null ? `${c.d7_percent}%` : 'Aguardando 7d'}
                              </td>
                              <td className="py-1.5 px-2.5 text-right font-mono tabular-nums text-[#4A6560]">
                                {c.d30_percent !== null ? `${c.d30_percent}%` : 'Aguardando 30d'}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          </section>
        );

      case 'sec_07':
        return (
          <section key={w.id} className={`${colClass} space-y-4`}>
            <SectionHeading
              id="sec-07"
              number="07"
              title="07. Experiência do Usuário, Web Vitals e Atenção Agregada"
              priorityLabel="Desempenho Percebido"
              description="LCP, INP, CLS, profundidade de rolagem, mapa de atenção agregado por rota e velocidade por sistema sem gravar digitação."
            />
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
              {[
                { label: 'LCP Médio', val: snapshot.ux_vitals.lcp_ms !== null ? `${snapshot.ux_vitals.lcp_ms} ms` : 'Sem dado', hint: 'Meta ≤ 2.500ms' },
                { label: 'INP Médio', val: snapshot.ux_vitals.inp_ms !== null ? `${snapshot.ux_vitals.inp_ms} ms` : 'Sem dado', hint: 'Meta ≤ 200ms' },
                { label: 'CLS Médio', val: snapshot.ux_vitals.cls !== null ? String(snapshot.ux_vitals.cls) : 'Sem dado', hint: 'Meta ≤ 0.1' },
                { label: 'Rolagem Média', val: `${snapshot.ux_vitals.scroll_avg_percent}%`, hint: 'Agregada' },
                { label: 'Exceções JS', val: String(snapshot.ux_vitals.js_exceptions), hint: 'Erros cliente', alert: snapshot.ux_vitals.js_exceptions > 0 },
                { label: 'Cliques Repetidos', val: String(snapshot.ux_vitals.repeated_clicks_signals), hint: 'Heurística ≥3', alert: snapshot.ux_vitals.repeated_clicks_signals > 0 },
                { label: 'Erros de UI/Form', val: String(snapshot.ux_vitals.form_validation_errors), hint: 'Sem texto digitado' },
              ].map((item) => (
                <div key={item.label} className="bg-white border border-[#E1EAE6] rounded-lg p-3.5">
                  <div className="text-[11px] font-medium text-[#4A6560]">{item.label}</div>
                  <div className={`text-xl font-bold font-mono tabular-nums mt-1 ${item.alert ? 'text-[#B91C1C]' : 'text-[#0D2925]'}`}>
                    {item.val}
                  </div>
                  <div className="text-[11px] text-[#4A6560] mt-0.5">{item.hint}</div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-3">
                <EChartPanel
                  title="Medidor Web Vitals"
                  subtitle="Índice LCP, INP e rolagem"
                  option={vitalsGaugeOption}
                  height={235}
                  tableColumns={[
                    { key: 'metrica', label: 'Métrica', align: 'left' },
                    { key: 'score', label: 'Índice %', align: 'right' },
                  ]}
                  tableRows={[
                    { metrica: 'LCP Score', score: lcpScore },
                    { metrica: 'INP Score', score: inpScore },
                    { metrica: 'Rolagem Média', score: scrollScore },
                  ]}
                  ariaSummary="Medidores radiais de Web Vitals LCP, INP e rolagem."
                />
              </div>
              <div className="lg:col-span-3">
                <EChartPanel
                  title="Distribuição de Rolagem"
                  subtitle="Faixas agregadas sem gravação"
                  option={scrollBucketsOption}
                  height={235}
                  isEmpty={snapshot.ux_vitals.scroll_buckets.every((b) => b.events === 0)}
                  tableColumns={[
                    { key: 'range', label: 'Faixa de Rolagem', align: 'left' },
                    { key: 'events', label: 'Eventos', align: 'right' },
                  ]}
                  tableRows={snapshot.ux_vitals.scroll_buckets}
                  ariaSummary="Distribuição de profundidade de rolagem."
                />
              </div>
              <div className="lg:col-span-3">
                <EChartPanel
                  title="LCP e INP por Sistema"
                  subtitle="Comparativo entre sistemas"
                  option={loadBySystemOption}
                  height={235}
                  isEmpty={snapshot.ux_vitals.load_by_system.length === 0}
                  tableColumns={[
                    { key: 'system', label: 'Sistema', align: 'left' },
                    { key: 'avg_lcp_ms', label: 'LCP Médio (ms)', align: 'right' },
                    { key: 'avg_inp_ms', label: 'INP Médio (ms)', align: 'right' },
                  ]}
                  tableRows={snapshot.ux_vitals.load_by_system}
                  ariaSummary="Tempo de carregamento LCP e INP por sistema."
                />
              </div>

              <div className="lg:col-span-3 bg-white border border-[#DCE6E1] rounded-xl p-4 space-y-2.5">
                <h3 className="text-sm font-bold text-[#0D2925]">Mapa Agregado de Atenção & Fricção</h3>
                <div className="overflow-x-auto border border-[#DCE6E1] rounded-lg max-h-[205px]">
                  <table className="w-full text-left border-collapse text-[11px]">
                    <thead className="bg-[#F1F5F3] text-[#0D2925] sticky top-0">
                      <tr>
                        <th className="py-1.5 px-2 font-semibold border-b border-[#DCE6E1]">Rota</th>
                        <th className="py-1.5 px-2 font-semibold border-b border-[#DCE6E1] text-right">Inter.</th>
                        <th className="py-1.5 px-2 font-semibold border-b border-[#DCE6E1] text-right">Scroll</th>
                        <th className="py-1.5 px-2 font-semibold border-b border-[#DCE6E1] text-right">Fricção</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEF3F0]">
                      {snapshot.ux_vitals.attention_by_page.map((a) => (
                        <tr key={`att-${a.system}-${a.page_id}`} className="hover:bg-[#F1F5F3]/60">
                          <td className="py-1.5 px-2 font-mono truncate max-w-[110px]">{a.page_id}</td>
                          <td className="py-1.5 px-2 text-right font-mono tabular-nums">{a.interactions}</td>
                          <td className="py-1.5 px-2 text-right font-mono tabular-nums">{a.avg_scroll_percent === null ? "Sem medição" : `${a.avg_scroll_percent}%`}</td>
                          <td className={`py-1.5 px-2 text-right font-mono tabular-nums ${a.friction_signals > 0 ? 'text-[#B45309] font-semibold' : 'text-[#4A6560]'}`}>
                            {a.friction_signals}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="text-[10px] text-[#4A6560]">LGPD: apenas agregação por rota sem gravação de digitação.</p>
              </div>
            </div>
          </section>
        );

      case 'sec_08':
        return (
          <section key={w.id} className={`${colClass} space-y-4`}>
            <SectionHeading
              id="sec-08"
              number="08"
              title="08. Saúde de APIs, Códigos HTTP e Endpoints Mais Lentos"
              priorityLabel="Prioridade 3"
              description="Status por microsserviço, dependências, latência p50/p95/p99, distribuição 2xx/3xx/4xx/5xx e ranking de endpoints."
            />

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <EChartPanel
                title="Latência p50 / p95 / p99 por Serviço (Clique p/ Filtrar Logs)"
                subtitle="Serviços da Central medidos diretamente no Express"
                option={latencyOption}
                height={245}
                onChartClick={(p) => {
                  if (p.name) setDrillService(drillService === p.name ? null : p.name);
                }}
                tableColumns={[
                  { key: 'name', label: 'Serviço', align: 'left' },
                  { key: 'p50_ms', label: 'p50 (ms)', align: 'right' },
                  { key: 'p95_ms', label: 'p95 (ms)', align: 'right' },
                  { key: 'p99_ms', label: 'p99 (ms)', align: 'right' },
                ]}
                tableRows={snapshot.services.map((s) => ({
                  name: s.name,
                  p50_ms: s.p50_ms,
                  p95_ms: s.p95_ms,
                  p99_ms: s.p99_ms,
                }))}
                ariaSummary="Latências p50, p95 e p99 por serviço."
              />

              <EChartPanel
                title="Distribuição HTTP 2xx / 3xx / 4xx / 5xx"
                subtitle="Respostas agrupadas por microsserviço"
                option={httpStatusOption}
                height={245}
                tableColumns={[
                  { key: 'name', label: 'Serviço', align: 'left' },
                  { key: 'http_2xx', label: '2xx', align: 'right' },
                  { key: 'http_4xx', label: '4xx', align: 'right' },
                  { key: 'http_5xx', label: '5xx', align: 'right' },
                ]}
                tableRows={snapshot.services.map((s) => ({
                  name: s.name,
                  http_2xx: s.http_2xx,
                  http_4xx: s.http_4xx,
                  http_5xx: s.http_5xx,
                }))}
                ariaSummary="Distribuição de status HTTP por serviço."
              />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="bg-white border border-[#E1EAE6] rounded-lg p-5 space-y-3">
                <h3 className="text-[15px] font-semibold text-[#0D2925]">Matriz Operacional de Microsserviços</h3>
                <div className="overflow-x-auto border border-[#E1EAE6] rounded-md">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-[#F1F5F3] text-[#0D2925]">
                      <tr>
                        <th className="py-2 px-2.5 font-semibold border-b border-[#E1EAE6]">Serviço</th>
                        <th className="py-2 px-2 font-semibold border-b border-[#E1EAE6]">Estado</th>
                        <th className="py-2 px-2 font-semibold border-b border-[#E1EAE6] text-right">Uptime</th>
                        <th className="py-2 px-2 font-semibold border-b border-[#E1EAE6] text-right">Erro %</th>
                        <th className="py-2 px-2.5 font-semibold border-b border-[#E1EAE6]">Dependências</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E1EAE6]">
                      {snapshot.services.map((s) => (
                        <tr
                          key={s.service_id}
                          onClick={() => setDrillService(drillService === s.name ? null : s.name)}
                          className="hover:bg-[#F1F5F3]/60 cursor-pointer"
                        >
                          <td className="py-2 px-2.5">
                            <div className="font-medium text-[#0D2925]">{s.name}</div>
                            <div className="text-[10px] text-[#4A6560]">
                              {s.data_source === 'real_process' ? 'Processo real' : s.data_source === 'no_data' ? 'Sem observação' : 'Telemetria real'} · {s.timeouts} timeouts
                            </div>
                          </td>
                          <td className={`py-2 px-2 font-semibold ${s.status === 'operacional' ? 'text-[#14574B]' : 'text-[#B45309]'}`}>
                            {s.status === 'sem_dados' ? 'Sem dados' : s.status === 'operacional' ? 'Operacional' : 'Degradado'}
                          </td>
                          <td className="py-2 px-2 text-right font-mono tabular-nums">{s.uptime_percent ?? '—'}%</td>
                          <td className="py-2 px-2 text-right font-mono tabular-nums">{s.error_rate_percent}%</td>
                          <td className="py-2 px-2.5 text-[11px] text-[#4A6560]">{s.dependencies.join(', ')}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="bg-white border border-[#E1EAE6] rounded-lg p-5 space-y-3">
                <h3 className="text-[15px] font-semibold text-[#0D2925]">Endpoints Mais Lentos e com Mais Falhas</h3>
                {snapshot.slow_endpoints.length === 0 ? (
                  <div className="p-5 bg-[#F1F5F3] border border-[#E1EAE6] rounded-md text-xs text-center text-[#4A6560]">
                    Nenhum endpoint com resumo de requisição registrado ainda nesta janela.
                  </div>
                ) : (
                  <div className="overflow-x-auto border border-[#E1EAE6] rounded-md">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="bg-[#F1F5F3] text-[#0D2925]">
                        <tr>
                          <th className="py-2 px-2.5 font-semibold border-b border-[#E1EAE6]">Endpoint</th>
                          <th className="py-2 px-2 font-semibold border-b border-[#E1EAE6] text-right">Req.</th>
                          <th className="py-2 px-2 font-semibold border-b border-[#E1EAE6] text-right">Média</th>
                          <th className="py-2 px-2 font-semibold border-b border-[#E1EAE6] text-right">p95</th>
                          <th className="py-2 px-2.5 font-semibold border-b border-[#E1EAE6] text-right">Falhas</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E1EAE6]">
                        {snapshot.slow_endpoints.map((ep) => (
                          <tr key={`${ep.system}:${ep.endpoint}`} className="hover:bg-[#F1F5F3]/60">
                            <td className="py-2 px-2.5">
                              <div className="font-mono text-[11px]">{ep.endpoint}</div>
                              <div className="text-[10px] text-[#4A6560]">{formatSystemName(ep.system)}</div>
                            </td>
                            <td className="py-2 px-2 text-right font-mono tabular-nums">{ep.requests}</td>
                            <td className="py-2 px-2 text-right font-mono tabular-nums">{ep.avg_ms} ms</td>
                            <td className="py-2 px-2 text-right font-mono tabular-nums font-semibold text-[#14574B]">{ep.p95_ms} ms</td>
                            <td className={`py-2 px-2.5 text-right font-mono tabular-nums font-semibold ${ep.errors > 0 ? 'text-[#B91C1C]' : ''}`}>
                              {ep.errors}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </section>
        );

      case 'sec_09':
        return (
          <section key={w.id} className={`${colClass} space-y-4`}>
            <SectionHeading
              id="sec-09"
              number="09"
              title="09. Infraestrutura, Banco, Filas, Integrações e Auto-Observabilidade"
              priorityLabel="Métricas Reais + Pipeline"
              description="CPU/RAM do processo Node.js, PostgreSQL, Redis, BullMQ/DLQ, recursos por serviço, integrações externas e saúde do próprio Analytics."
            />
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white border border-[#E1EAE6] rounded-lg p-4">
                <div className="text-xs text-[#4A6560]">CPU / Memória RSS / Heap Real</div>
                <div className="text-lg font-bold font-mono tabular-nums text-[#0D2925] mt-1">
                  {snapshot.infra.host_cpu_percent ?? '—'}% · {snapshot.infra.host_memory_rss_mb}/{snapshot.infra.host_memory_heap_used_mb} MB
                </div>
                <div className="text-[11px] text-[#14574B] mt-1">Uptime: {formatDuration(snapshot.infra.host_uptime_sec)}</div>
              </div>
              <div className="bg-white border border-[#E1EAE6] rounded-lg p-4">
                <div className="text-xs text-[#4A6560]">Auto-Observabilidade (Seção 27)</div>
                <div className="text-lg font-bold font-mono tabular-nums text-[#0D2925] mt-1">
                  {snapshot.counts.ingestion_lag_ms} ms lag · {snapshot.infra.self_observability.rejection_rate_percent}% rej.
                </div>
                <div className="text-[11px] text-[#4A6560] mt-1">
                  Buffer: {snapshot.infra.self_observability.buffer_events_count}/{snapshot.infra.self_observability.buffer_capacity} · Agreg.: {snapshot.infra.self_observability.avg_aggregation_ms}ms
                </div>
              </div>
              <div className="bg-white border border-[#E1EAE6] rounded-lg p-4">
                <div className="text-xs text-[#4A6560]">PostgreSQL Pool</div>
                <div className="text-lg font-bold font-mono tabular-nums text-[#0D2925] mt-1">
                  {snapshot.infra.postgres_connections_used ?? '—'}/{snapshot.infra.postgres_connections_max ?? '—'}
                </div>
                <div className="text-[11px] text-[#4A6560] mt-1">Consultas lentas: {snapshot.infra.postgres_slow_queries} (sem SQL sensível)</div>
              </div>
              <div className="bg-white border border-[#E1EAE6] rounded-lg p-4">
                <div className="text-xs text-[#4A6560]">Redis & BullMQ Workers</div>
                <div className="text-lg font-bold font-mono tabular-nums text-[#0D2925] mt-1">
                  {snapshot.infra.redis_memory_mb ?? '—'} MB · {snapshot.infra.bullmq_completed ?? '—'} jobs
                </div>
                <div className="text-[11px] text-[#4A6560] mt-1">
                  Ativos: {snapshot.infra.bullmq_active} · Falhos: {snapshot.infra.bullmq_failed} · DLQ: {snapshot.infra.bullmq_dlq}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
              <div className="lg:col-span-5">
                <EChartPanel
                  title="Consumo de CPU e RAM por Serviço"
                  subtitle="Uso de CPU (%) e memória alocada (x10 MB)"
                  option={infraResourcesOption}
                  height={235}
                  tableColumns={[
                    { key: 'name', label: 'Serviço', align: 'left' },
                    { key: 'cpu_percent', label: 'CPU %', align: 'right' },
                    { key: 'memory_mb', label: 'RAM (MB)', align: 'right' },
                  ]}
                  tableRows={snapshot.services.map((s) => ({
                    name: s.name,
                    cpu_percent: s.cpu_percent,
                    memory_mb: s.memory_mb,
                  }))}
                  ariaSummary="Consumo de CPU e memória por serviço."
                />
              </div>

              <div className="lg:col-span-4 bg-white border border-[#DCE6E1] rounded-xl p-4 space-y-2.5 text-xs">
                <h3 className="text-sm font-bold text-[#0D2925]">Recursos por Serviço / Contêiner</h3>
                <div className="divide-y divide-[#EEF3F0] border border-[#DCE6E1] rounded-lg">
                  {snapshot.services.map((s) => (
                    <div key={`res-${s.service_id}`} className="p-2.5 flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#0D2925]">{s.name}</span>
                      <span className="font-mono tabular-nums text-[#4A6560]">
                        CPU {s.cpu_percent ?? '—'}% · RAM {s.memory_mb ?? '—'} MB
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="lg:col-span-3 bg-white border border-[#DCE6E1] rounded-xl p-4 space-y-2.5 text-xs">
                <h3 className="text-sm font-bold text-[#0D2925]">Integrações Externas</h3>
                <div className="divide-y divide-[#EEF3F0] border border-[#DCE6E1] rounded-lg">
                  {snapshot.infra.external_integrations.map((ext) => (
                    <div key={ext.name} className="p-2.5 flex items-center justify-between gap-2">
                      <div>
                        <div className="font-semibold text-[#0D2925]">{ext.name}</div>
                        <div className="text-[11px] text-[#4A6560]">Latência: {ext.latency_ms} ms · Falhas: {ext.failures}</div>
                      </div>
                      <span className={`font-semibold ${ext.status === 'operacional' ? 'text-[#14574B]' : 'text-[#B45309]'}`}>
                        {ext.status === 'operacional' ? 'Operacional' : 'Degradado'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>
        );

      case 'sec_10':
        return (
          <section key={w.id} className={`${colClass} space-y-4`}>
            <SectionHeading
              id="sec-10"
              number="10"
              title="10. Erros Agrupados e Gestão de Incidentes"
              priorityLabel="Ciclo de Resposta"
              description="Falhas HTTP, exceções JS e erros de cálculo agrupados por assinatura com responsável, histórico de decisões e correlação."
            />
            {snapshot.incidents.length === 0 ? (
              <div className="bg-white border border-[#E1EAE6] rounded-lg p-6 text-center text-xs text-[#4A6560]">
                Nenhum incidente aberto ou registrado na janela atual.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {snapshot.incidents.slice(0, 6).map((inc) => (
                  <article key={inc.incident_id} className="bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#B91C1C]">
                          {inc.severity.toUpperCase()} · {formatSystemName(inc.system)} · {inc.occurrences}x ({inc.affected_sessions} sessões)
                        </div>
                        <h3 className="text-sm font-semibold text-[#0D2925] truncate">{inc.title}</h3>
                        <div className="text-[11px] font-mono text-[#4A6560] truncate">{inc.signature}</div>
                      </div>
                      <span className="text-xs font-semibold text-[#14574B] shrink-0">Estado: {inc.status}</span>
                    </div>

                    <div className="text-[11px] text-[#4A6560] flex flex-wrap items-center justify-between gap-2">
                      <span>1ª: {formatTimestamp(inc.first_seen_at, timezone)} · Última: {formatTimestamp(inc.last_seen_at, timezone)}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setLogMode('events');
                          setLogSearch(inc.trace_id);
                          jumpTo('sec-11');
                        }}
                        className="font-mono text-[#14574B] hover:underline"
                      >
                        Trace: {inc.trace_id}
                      </button>
                    </div>

                    {inc.history.length > 0 && (
                      <div className="p-2 bg-[#F1F5F3] border border-[#E1EAE6] rounded text-[11px] text-[#4A6560]">
                        Última decisão: <strong className="text-[#0D2925]">{inc.history[inc.history.length - 1].action}</strong> ({inc.history[inc.history.length - 1].actor})
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E1EAE6]">
                      <span className="text-[11px] text-[#4A6560]">Resp.: {inc.assignee || 'superadmin@adtis.gov.br'}</span>
                      <div className="flex items-center gap-1.5">
                        {(['reconhecido', 'investigando', 'resolvido'] as IncidentStatus[]).map((st) => (
                          <button
                            key={st}
                            type="button"
                            disabled={inc.status === st}
                            onClick={() => onUpdateIncidentStatus(inc.incident_id, st)}
                            className={`px-2.5 py-1 text-[11px] font-medium rounded border ${
                              inc.status === st ? 'bg-[#14574B] text-white border-[#14574B]' : 'bg-white text-[#0D2925] border-[#E1EAE6] hover:bg-[#F1F5F3]'
                            }`}
                          >
                            {st}
                          </button>
                        ))}
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        );

      case 'sec_11':
        return (
          <section key={w.id} className={`${colClass} space-y-4`}>
            <SectionHeading
              id="sec-11"
              number="11"
              title="11. Central Global de Logs e Auditoria"
              priorityLabel="Correlação trace_id"
              description="Timeline unificada sanitizada dos eventos dos sistemas e trilha imutável de auditoria com exportação controlada."
              rightSlot={
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={onTogglePause}
                    className="px-2.5 py-1.5 text-xs font-medium bg-white border border-[#E1EAE6] hover:bg-[#F1F5F3] text-[#0D2925] rounded-md"
                  >
                    {isPaused ? 'Retomar UI' : 'Pausar UI'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      exportRowsToCsv(
                        `adtis-v4-${logMode}.csv`,
                        logMode === 'events'
                          ? ['Hora', 'Sistema', 'Evento', 'Rota', 'Trace ID', 'Origem']
                          : ['Hora', 'Ator', 'Ação', 'Resultado', 'Detalhe'],
                        logMode === 'events'
                          ? filteredEvents.map((e) => [e.occurred_at, formatSystemName(e.system), e.event_name, e.page_id, e.trace_id, e.origin])
                          : filteredAudits.map((a) => [a.occurred_at, a.actor_email, a.action, a.result, a.sanitized_detail]),
                      )
                    }
                    className="px-2.5 py-1.5 text-xs font-semibold bg-white border border-[#E1EAE6] hover:bg-[#F1F5F3] text-[#14574B] rounded-md flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>CSV</span>
                  </button>
                </div>
              }
            />

            <div className="bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1 bg-[#F1F5F3] border border-[#E1EAE6] p-0.5 rounded-md">
                  <button
                    type="button"
                    onClick={() => setLogMode('events')}
                    className={`px-2.5 py-1 text-xs font-medium rounded ${
                      logMode === 'events' ? 'bg-white text-[#0D2925] border border-[#E1EAE6]' : 'text-[#4A6560]'
                    }`}
                  >
                    Eventos ({filteredEvents.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setLogMode('audit')}
                    className={`px-2.5 py-1 text-xs font-medium rounded ${
                      logMode === 'audit' ? 'bg-white text-[#0D2925] border border-[#E1EAE6]' : 'text-[#4A6560]'
                    }`}
                  >
                    Auditoria ({filteredAudits.length})
                  </button>
                </div>

                {logMode === 'events' && (
                  <select
                    value={logSystemFilter}
                    onChange={(e) => setLogSystemFilter(e.target.value as SystemId | 'all')}
                    aria-label="Filtrar sistema nos logs"
                    className="px-2 py-1 text-xs border border-[#E1EAE6] rounded-md bg-white"
                  >
                    <option value="all">Todos sistemas</option>
                    <option value="adtis_principal">ADTIS Principal</option>
                    <option value="sistema_filho">Sistema Filho</option>
                    <option value="portal_empresa">Portal Empresa</option>
                    <option value="adtis_v4_analytics">Console V4</option>
                  </select>
                )}

                <div className="relative flex-1 min-w-[160px] max-w-xs">
                  <Search className="w-3.5 h-3.5 text-[#4A6560] absolute left-2.5 top-2" aria-hidden="true" />
                  <input
                    type="text"
                    value={logSearch}
                    onChange={(e) => setLogSearch(e.target.value)}
                    placeholder="Buscar trace_id ou ação..."
                    className="w-full pl-8 pr-3 py-1 text-xs border border-[#E1EAE6] rounded-md"
                  />
                </div>
              </div>

              <div className="overflow-x-auto border border-[#E1EAE6] rounded-md max-h-[260px]">
                {logMode === 'events' ? (
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-[#F1F5F3] text-[#0D2925] sticky top-0">
                      <tr>
                        <th className="py-2 px-3 font-semibold border-b border-[#E1EAE6]">Hora</th>
                        <th className="py-2 px-3 font-semibold border-b border-[#E1EAE6]">Sistema / Evento</th>
                        <th className="py-2 px-3 font-semibold border-b border-[#E1EAE6]">Rota</th>
                        <th className="py-2 px-3 font-semibold border-b border-[#E1EAE6]">Trace (clique)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E1EAE6]">
                      {filteredEvents.slice(0, 20).map((ev) => (
                        <tr key={ev.event_id} className="hover:bg-[#F1F5F3]/60">
                          <td className="py-1.5 px-3 font-mono tabular-nums text-[11px] text-[#4A6560] whitespace-nowrap">
                            {formatTimestamp(ev.occurred_at, timezone)}
                          </td>
                          <td className="py-1.5 px-3">
                            <span className="font-semibold text-[#14574B]">{ev.event_name}</span>
                            <span className="text-[#4A6560]"> · {formatSystemName(ev.system)}</span>
                          </td>
                          <td className="py-1.5 px-3 font-mono text-[11px] truncate max-w-[140px]">{ev.page_id}</td>
                          <td className="py-1.5 px-3 font-mono text-[11px]">
                            <button
                              type="button"
                              onClick={() => setLogSearch(logSearch === ev.trace_id ? '' : ev.trace_id)}
                              className="text-[#14574B] hover:underline"
                            >
                              {ev.trace_id}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-[#F1F5F3] text-[#0D2925] sticky top-0">
                      <tr>
                        <th className="py-2 px-3 font-semibold border-b border-[#E1EAE6]">Hora</th>
                        <th className="py-2 px-3 font-semibold border-b border-[#E1EAE6]">Ação / Ator</th>
                        <th className="py-2 px-3 font-semibold border-b border-[#E1EAE6]">Status</th>
                        <th className="py-2 px-3 font-semibold border-b border-[#E1EAE6]">Detalhe</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E1EAE6]">
                      {filteredAudits.slice(0, 20).map((a) => (
                        <tr key={a.audit_id} className="hover:bg-[#F1F5F3]/60">
                          <td className="py-1.5 px-3 font-mono tabular-nums text-[11px] text-[#4A6560] whitespace-nowrap">
                            {formatTimestamp(a.occurred_at, timezone)}
                          </td>
                          <td className="py-1.5 px-3">
                            <div className="font-mono text-[11px] text-[#0D2925]">{a.action}</div>
                            <div className="text-[11px] text-[#4A6560]">{a.actor_email}</div>
                          </td>
                          <td className={`py-1.5 px-3 font-semibold ${a.result === 'negado' ? 'text-[#B91C1C]' : 'text-[#14574B]'}`}>
                            {a.result}
                          </td>
                          <td className="py-1.5 px-3 text-[#4A6560]">{a.sanitized_detail}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          </section>
        );

      case 'sec_12':
        return (
          <section key={w.id} className={`${colClass} space-y-4`}>
            <SectionHeading
              id="sec-12"
              number="12"
              title="12. Segurança, Sessões e Bloqueios RBAC"
              priorityLabel="Conta Única MFA"
              description="Sessões ativas, revogação controlada, acessos negados (HTTP 403), exportações sensíveis e zero exposição de IPs completos."
            />
            <div className="bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-bold text-[#14574B]">
                  <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                  <span>Sessões Super Admin Ativas ({secData?.active_sessions?.length ?? 0})</span>
                </div>
                <button
                  type="button"
                  onClick={handleRevokeOtherSessions}
                  className="px-2.5 py-1 text-[11px] font-semibold border border-[#E1EAE6] hover:bg-[#FEF2F2] text-[#B91C1C] rounded"
                >
                  Revogar Outras Sessões
                </button>
              </div>
              {secActionMsg && <div className="p-2 bg-[#F1F5F3] border border-[#14574B] rounded text-[11px]">{secActionMsg}</div>}

              {(secData?.active_sessions ?? []).map((s, idx) => (
                <div key={idx} className="p-2.5 bg-[#F1F5F3] border border-[#E1EAE6] rounded flex justify-between items-center">
                  <span>{s.email} (MFA)</span>
                  <span className="font-mono text-[#14574B]">{s.token_preview}</span>
                </div>
              ))}

              <div className="font-bold text-[#0D2925] pt-1">Tentativas Negadas (HTTP 403)</div>
              {!(secData?.denied_attempts?.length) ? (
                <div className="p-2.5 bg-[#F1F5F3] border border-[#E1EAE6] rounded text-[#4A6560]">
                  Nenhum bloqueio RBAC registrado nesta sessão.
                </div>
              ) : (
                <div className="divide-y divide-[#E1EAE6] border border-[#E1EAE6] rounded max-h-[110px] overflow-y-auto">
                  {(secData?.denied_attempts ?? []).slice(0, 4).map((d) => (
                    <div key={d.audit_id} className="p-2 space-y-0.5">
                      <div className="font-semibold text-[#B91C1C]">{d.action} · {d.actor_role}</div>
                      <div className="text-[11px] text-[#4A6560]">{d.sanitized_detail}</div>
                    </div>
                  ))}
                </div>
              )}

              <div className="font-bold text-[#0D2925] pt-1">Alterações Administrativas e Exportações Sensíveis</div>
              <div className="divide-y divide-[#E1EAE6] border border-[#E1EAE6] rounded max-h-[110px] overflow-y-auto">
                {sensitiveAudits.length === 0 ? (
                  <div className="p-2.5 text-[#4A6560]">Nenhuma operação administrativa crítica registrada ainda.</div>
                ) : (
                  sensitiveAudits.slice(0, 4).map((sa) => (
                    <div key={sa.audit_id} className="p-2 flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] text-[#0D2925] truncate">{sa.action}: {sa.sanitized_detail}</span>
                      <span className="font-mono text-[10px] text-[#4A6560] shrink-0">{formatTimestamp(sa.occurred_at, timezone)}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </section>
        );

      case 'sec_13':
        return (
          <section key={w.id} className={`${colClass} space-y-4`}>
            <SectionHeading
              id="sec-13"
              number="13"
              title="13. Central de Operações Controladas"
              priorityLabel="Sem Shell Arbitrário"
              description="Testes de conectividade, reinício pré-definido com trava anti-concorrência, alerta deduplicado e silenciamento."
            />
            <div className="bg-white border border-[#E1EAE6] rounded-lg p-5 space-y-4 text-xs">
              <div>
                <div className="font-semibold text-[#0D2925] mb-2 flex items-center gap-1.5">
                  <Activity className="w-3.5 h-3.5 text-[#14574B]" aria-hidden="true" />
                  <span>Testar Conectividade</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {['adtis_principal', 'sistema_filho', 'portal_empresa', 'postgres_pool', 'redis_presence'].map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => runConnectivityTest(t)}
                      className="px-2.5 py-1 bg-[#F1F5F3] hover:bg-[#E1EAE6] border border-[#E1EAE6] rounded text-[#0D2925]"
                    >
                      {t}
                    </button>
                  ))}
                </div>
                {connResult && <div className="mt-2 p-2.5 bg-[#F1F5F3] border border-[#14574B] rounded">{connResult}</div>}
              </div>

              <div className="pt-3 border-t border-[#E1EAE6] space-y-2.5">
                <div className="font-semibold text-[#0D2925] flex items-center gap-1.5">
                  <RefreshCw className="w-3.5 h-3.5 text-[#14574B]" aria-hidden="true" />
                  <span>Reinício Controlado de Microsserviço</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={restartTarget}
                    onChange={(e) => setRestartTarget(e.target.value)}
                    className="flex-1 min-w-[180px] px-2.5 py-1.5 border border-[#E1EAE6] rounded bg-white"
                    aria-label="Serviço para reinício"
                  >
                    {snapshot.services.map((s) => (
                      <option key={s.service_id} value={s.service_id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={triggerControlledRestart}
                    className="px-3 py-1.5 font-semibold bg-[#14574B] hover:bg-[#0E3A34] text-white rounded"
                  >
                    Reiniciar
                  </button>
                </div>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmRestart}
                    onChange={(e) => setConfirmRestart(e.target.checked)}
                    className="accent-[#14574B]"
                  />
                  <span>Confirmo reinício controlado com registro em auditoria</span>
                </label>
                {opFeedback && <div className="p-2.5 bg-[#F1F5F3] border border-[#E1EAE6] rounded">{opFeedback}</div>}
              </div>

              <div className="pt-3 border-t border-[#E1EAE6] space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={triggerTestAlert}
                    className="px-3 py-1.5 font-semibold border border-[#14574B] text-[#14574B] hover:bg-[#F1F5F3] rounded inline-flex items-center gap-1.5"
                  >
                    <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Testar Alerta E-mail Deduplicado</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleMuteAlertRule('rule_err_rate', 30)}
                    className="px-2.5 py-1.5 font-medium border border-[#E1EAE6] text-[#4A6560] hover:bg-[#F1F5F3] rounded inline-flex items-center gap-1"
                  >
                    <BellOff className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Silenciar 30m</span>
                  </button>
                </div>
                {alertFeedback && <div className="p-2 bg-[#F1F5F3] border border-[#E1EAE6] rounded text-[11px] text-[#0D2925]">{alertFeedback}</div>}

                {snapshot.alert_deliveries.length > 0 && (
                  <div className="divide-y divide-[#E1EAE6] border border-[#E1EAE6] rounded max-h-[100px] overflow-y-auto">
                    {snapshot.alert_deliveries.slice(0, 4).map((d) => (
                      <div key={d.delivery_id} className="p-2 flex items-center justify-between gap-2 text-[11px]">
                        <span className="truncate">{d.rule_name}</span>
                        <span className="font-mono font-semibold text-[#14574B] shrink-0">{d.status}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </section>
        );

      case 'sec_14':
        return (
          <section key={w.id} className={`${colClass} space-y-4`}>
            <SectionHeading
              id="sec-14"
              number="14"
              title="14. Relatórios, Exportações e Agendamentos"
              priorityLabel="CSV · XLSX · PDF"
              description="Exportação auditada imediata e programação automática por frequência e destinatário."
            />
            <div className="bg-white border border-[#E1EAE6] rounded-lg p-5 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
                <div>
                  <label htmlFor="u-rep-scope" className="block font-semibold text-[#0D2925] mb-1">Escopo</label>
                  <select
                    id="u-rep-scope"
                    value={reportScope}
                    onChange={(e) => setReportScope(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-[#E1EAE6] rounded bg-white"
                  >
                    <option value="visao_global_completa">Visão Global</option>
                    <option value="trafego_e_visitantes">Tráfego (P1)</option>
                    <option value="produto_e_funis">Produto e Funis (P2)</option>
                    <option value="saude_apis_incidentes">Saúde e Incidentes (P3)</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="u-rep-fmt" className="block font-semibold text-[#0D2925] mb-1">Formato</label>
                  <select
                    id="u-rep-fmt"
                    value={reportFormat}
                    onChange={(e) => setReportFormat(e.target.value as typeof reportFormat)}
                    className="w-full px-2.5 py-1.5 border border-[#E1EAE6] rounded bg-white"
                  >
                    <option value="CSV">CSV</option>
                    <option value="XLSX">XLSX / Excel</option>
                    <option value="PDF">PDF Visual</option>
                  </select>
                </div>
                <button
                  type="button"
                  disabled={creatingReport}
                  onClick={handleGenerateReport}
                  className="px-3 py-1.5 font-semibold bg-[#14574B] hover:bg-[#0E3A34] text-white rounded flex items-center justify-center gap-1.5"
                >
                  {reportFormat === 'PDF' ? <Printer className="w-3.5 h-3.5" /> : <Download className="w-3.5 h-3.5" />}
                  <span>{creatingReport ? 'Gerando...' : `Gerar ${reportFormat}`}</span>
                </button>
              </div>

              <div className="divide-y divide-[#E1EAE6] border border-[#E1EAE6] rounded max-h-[140px] overflow-y-auto">
                {snapshot.reports.length === 0 ? (
                  <div className="p-4 text-center text-[#4A6560]">Nenhum relatório gerado ainda.</div>
                ) : (
                  snapshot.reports.slice(0, 5).map((r) => (
                    <div key={r.report_id} className="p-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-medium text-[#0D2925] truncate">
                          {r.format} · {r.scope} ({r.row_count} linhas)
                        </div>
                        <div className="text-[11px] font-mono text-[#4A6560] truncate">
                          {formatTimestamp(r.created_at, timezone)} · {r.filters_summary}
                        </div>
                      </div>
                      {r.format !== 'PDF' && (
                        <button
                          type="button"
                          onClick={() => {
                            window.location.href = withAccountParam(`/api/analytics/reports/${r.report_id}/download`);
                          }}
                          className="px-2.5 py-1 text-[11px] font-semibold text-[#14574B] border border-[#E1EAE6] rounded hover:bg-[#F1F5F3] shrink-0"
                        >
                          Baixar
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>

              <div className="pt-3 border-t border-[#E1EAE6] space-y-2.5">
                <div className="font-semibold text-[#0D2925] flex items-center gap-1.5">
                  <CalendarClock className="w-3.5 h-3.5 text-[#14574B]" aria-hidden="true" />
                  <span>Agendar Envio Automático por E-mail</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                  <input
                    type="text"
                    value={scheduleName}
                    onChange={(e) => setScheduleName(e.target.value)}
                    placeholder="Nome do agendamento"
                    className="sm:col-span-2 px-2.5 py-1.5 border border-[#E1EAE6] rounded"
                  />
                  <select
                    value={scheduleFreq}
                    onChange={(e) => setScheduleFreq(e.target.value as typeof scheduleFreq)}
                    className="px-2 py-1.5 border border-[#E1EAE6] rounded bg-white"
                    aria-label="Frequência"
                  >
                    <option value="diario">Diário</option>
                    <option value="semanal">Semanal</option>
                    <option value="mensal">Mensal</option>
                  </select>
                  <select
                    value={scheduleFormat}
                    onChange={(e) => setScheduleFormat(e.target.value as typeof scheduleFormat)}
                    className="px-2 py-1.5 border border-[#E1EAE6] rounded bg-white"
                    aria-label="Formato agendado"
                  >
                    <option value="PDF">PDF</option>
                    <option value="XLSX">XLSX</option>
                    <option value="CSV">CSV</option>
                  </select>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="email"
                    value={scheduleRecipient}
                    onChange={(e) => setScheduleRecipient(e.target.value)}
                    placeholder="Destinatário"
                    className="flex-1 min-w-[180px] px-2.5 py-1.5 border border-[#E1EAE6] rounded"
                  />
                  <button
                    type="button"
                    onClick={handleCreateSchedule}
                    className="px-3 py-1.5 font-semibold border border-[#14574B] text-[#14574B] hover:bg-[#F1F5F3] rounded"
                  >
                    Agendar Envio
                  </button>
                </div>

                {snapshot.scheduled_reports.length > 0 && (
                  <div className="divide-y divide-[#E1EAE6] border border-[#E1EAE6] rounded">
                    {snapshot.scheduled_reports.map((sch) => (
                      <div key={sch.schedule_id} className="p-2 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-medium text-[#0D2925] truncate">
                            {sch.name} · {sch.frequency} ({sch.format})
                          </div>
                          <div className="text-[11px] text-[#4A6560] truncate">Para: {sch.recipient}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteSchedule(sch.schedule_id)}
                          className="p-1 text-[#B91C1C] hover:bg-[#FEF2F2] rounded"
                          aria-label="Remover agendamento"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </section>
        );

      case 'sec_15':
        return (
          <section key={w.id} className={`${colClass} space-y-4`}>
            <SectionHeading
              id="sec-15"
              number="15"
              title="15. Personalização dos 16 Blocos, Limiares de Alerta, Retenção e Métricas"
              priorityLabel="Preferências Auditadas"
              description="Reordene, redimensione (1 ou 2 colunas), salve/aplique visões, edite regras de alerta e consulte o catálogo de fórmulas (Seção 24)."
            />

            <div className="bg-white border border-[#E1EAE6] rounded-lg p-5 space-y-5 text-xs">
              {configMsg && <div className="p-2.5 bg-[#F1F5F3] border border-[#14574B] rounded">{configMsg}</div>}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-[#0D2925]">
                  Blocos Ativos ({sortedWidgets.filter((x) => x.visible).length}/16) · Visões Salvas ({savedViews.length})
                </span>
                <button
                  type="button"
                  onClick={onRestoreDefaultWidgets}
                  className="px-2.5 py-1 text-[#14574B] border border-[#E1EAE6] rounded hover:bg-[#F1F5F3] inline-flex items-center gap-1"
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  <span>Restaurar Padrão</span>
                </button>
              </div>

              <div className="grid grid-cols-1 gap-2 max-h-[250px] overflow-y-auto pr-1">
                {sortedWidgets.map((item, idx) => (
                  <div key={item.id} className="p-2 bg-[#F1F5F3] border border-[#E1EAE6] rounded flex items-center justify-between gap-2">
                    <label className="flex items-center gap-2 cursor-pointer truncate">
                      <input
                        type="checkbox"
                        checked={item.visible}
                        onChange={() =>
                          onUpdateWidgets(sortedWidgets.map((x) => (x.id === item.id ? { ...x, visible: !x.visible } : x)))
                        }
                        className="accent-[#14574B]"
                      />
                      <span className="truncate font-medium">{item.title}</span>
                    </label>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateWidgets(
                            sortedWidgets.map((x) => (x.id === item.id ? { ...x, colSpan: x.colSpan === 2 ? 1 : 2 } : x)),
                          )
                        }
                        className="px-1.5 py-0.5 text-[10px] font-mono border border-[#E1EAE6] bg-white rounded hover:bg-[#E1EAE6]"
                      >
                        {item.colSpan} col
                      </button>
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => {
                          const copy = [...sortedWidgets];
                          const t = copy[idx];
                          copy[idx] = copy[idx - 1];
                          copy[idx - 1] = t;
                          onUpdateWidgets(copy.map((x, i) => ({ ...x, order: i + 1 })));
                        }}
                        className="p-0.5 border border-[#E1EAE6] bg-white rounded disabled:opacity-30"
                        aria-label="Subir bloco"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === sortedWidgets.length - 1}
                        onClick={() => {
                          const copy = [...sortedWidgets];
                          const t = copy[idx];
                          copy[idx] = copy[idx + 1];
                          copy[idx + 1] = t;
                          onUpdateWidgets(copy.map((x, i) => ({ ...x, order: i + 1 })));
                        }}
                        className="p-0.5 border border-[#E1EAE6] bg-white rounded disabled:opacity-30"
                        aria-label="Descer bloco"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Saved Views Apply List */}
              {savedViews.length > 0 && (
                <div className="pt-2 border-t border-[#E1EAE6] space-y-1.5">
                  <div className="font-semibold text-[#0D2925]">Aplicar Visão Salva</div>
                  <div className="flex flex-wrap gap-1.5">
                    {savedViews.map((sv) => (
                      <button
                        key={sv.view_id}
                        type="button"
                        onClick={() => {
                          onUpdateWidgets(sv.widgets);
                          setConfigMsg(`Visão "${sv.name}" aplicada ao painel.`);
                        }}
                        className="px-2.5 py-1 bg-[#F1F5F3] hover:bg-[#E1EAE6] border border-[#E1EAE6] rounded text-[#0D2925]"
                      >
                        {sv.name} ({sv.widgets.filter((x) => x.visible).length})
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Alert Rules Threshold Editor */}
              <div className="pt-3 border-t border-[#E1EAE6] space-y-2">
                <div className="font-semibold text-[#0D2925]">Regras de Alerta Determinísticas</div>
                <div className="divide-y divide-[#E1EAE6] border border-[#E1EAE6] rounded">
                  {snapshot.alert_rules.map((rule) => (
                    <div key={rule.rule_id} className="p-2 flex flex-wrap items-center justify-between gap-2">
                      <label className="flex items-center gap-2 cursor-pointer min-w-[160px]">
                        <input
                          type="checkbox"
                          checked={rule.enabled}
                          onChange={() => handleToggleAlertRule(rule)}
                          className="accent-[#14574B]"
                        />
                        <span className="font-medium text-[#0D2925]">{rule.name}</span>
                      </label>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          step="0.5"
                          value={editingRuleThresholds[rule.rule_id] ?? rule.threshold}
                          onChange={(e) =>
                            setEditingRuleThresholds({
                              ...editingRuleThresholds,
                              [rule.rule_id]: Number(e.target.value),
                            })
                          }
                          aria-label={`Limiar de ${rule.name}`}
                          className="w-16 px-2 py-1 font-mono border border-[#E1EAE6] rounded text-right"
                        />
                        <span className="text-[#4A6560] font-mono w-7">{rule.unit}</span>
                        <button
                          type="button"
                          onClick={() => handleUpdateAlertRule(rule)}
                          className="px-2 py-1 font-semibold border border-[#14574B] text-[#14574B] hover:bg-[#F1F5F3] rounded"
                        >
                          Salvar
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Save View + Retention/Sampling */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-[#E1EAE6] items-end">
                <div>
                  <label htmlFor="u-view-name" className="block font-semibold mb-1">Nome da Visão</label>
                  <input
                    id="u-view-name"
                    type="text"
                    value={viewName}
                    onChange={(e) => setViewName(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-[#E1EAE6] rounded"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleSaveView}
                  className="px-3 py-1.5 font-semibold bg-[#14574B] text-white rounded inline-flex items-center justify-center gap-1.5"
                >
                  <Save className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Salvar Visão</span>
                </button>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={7}
                    max={365}
                    value={retentionEvents}
                    onChange={(e) => setRetentionEvents(Number(e.target.value))}
                    aria-label="Retenção dias"
                    title="Retenção de eventos (dias)"
                    className="w-14 px-2 py-1.5 font-mono border border-[#E1EAE6] rounded"
                  />
                  <input
                    type="number"
                    min={5}
                    max={100}
                    value={sampling}
                    onChange={(e) => setSampling(Number(e.target.value))}
                    aria-label="Amostragem %"
                    title="Taxa de amostragem (%)"
                    className="w-14 px-2 py-1.5 font-mono border border-[#E1EAE6] rounded"
                  />
                  <button
                    type="button"
                    onClick={handleSaveConfig}
                    className="px-2.5 py-1.5 font-semibold border border-[#14574B] text-[#14574B] rounded whitespace-nowrap"
                  >
                    Aplicar
                  </button>
                </div>
              </div>

              {/* Seção 24: Catálogo de Definições de Métricas */}
              {metricDefinitions.length > 0 && (
                <div className="pt-3 border-t border-[#E1EAE6] space-y-2">
                  <div className="font-semibold text-[#0D2925]">Qualidade de Dados & Fórmulas (Seção 24)</div>
                  <div className="overflow-x-auto border border-[#E1EAE6] rounded max-h-[140px]">
                    <table className="w-full text-left border-collapse text-[11px]">
                      <thead className="bg-[#F1F5F3] text-[#0D2925] sticky top-0">
                        <tr>
                          <th className="py-1.5 px-2 font-semibold border-b border-[#E1EAE6]">Métrica</th>
                          <th className="py-1.5 px-2 font-semibold border-b border-[#E1EAE6]">Confiança</th>
                          <th className="py-1.5 px-2 font-semibold border-b border-[#E1EAE6]">Fórmula</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E1EAE6]">
                        {metricDefinitions.map((m) => (
                          <tr key={m.key}>
                            <td className="py-1.5 px-2 font-medium text-[#0D2925]">{m.label}</td>
                            <td className="py-1.5 px-2 text-[#14574B]">{m.confidence}</td>
                            <td className="py-1.5 px-2 font-mono text-[#4A6560]">{m.formula}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </section>
        );

      case 'sec_16':
        return (
          <section key={w.id} className={`${colClass} space-y-4`}>
            <SectionHeading
              id="sec-16"
              number="16"
              title="16. Inteligência Empresarial"
              priorityLabel="Fase Posterior (Seção 23)"
              description="Espaço reservado para DISEC, TRL, trilhas, planos, oportunidades e documentos pendentes."
            />
            <div className="bg-white border border-[#E1EAE6] rounded-lg p-5 space-y-3 text-xs">
              <div className="flex items-start gap-2.5">
                <Layers className="w-4 h-4 text-[#14574B] shrink-0 mt-0.5" aria-hidden="true" />
                <div className="space-y-2">
                  <p className="text-[#4A6560] leading-relaxed">
                    Módulo reservado para etapa posterior à homologação de tráfego, produto e saúde técnica. Resultados DISEC no Portal Empresa continuam condicionados ao cálculo e à liberação administrativa explícita.
                  </p>
                  <div className="font-mono text-[11px] text-[#4A6560] space-y-1 pt-1">
                    <div className="px-2 py-1 bg-[#F1F5F3] border border-[#E1EAE6] rounded">GET /analytics/business/disec-evolution</div>
                    <div className="px-2 py-1 bg-[#F1F5F3] border border-[#E1EAE6] rounded">GET /analytics/business/trl-progression</div>
                    <div className="px-2 py-1 bg-[#F1F5F3] border border-[#E1EAE6] rounded">GET /analytics/business/tracks-and-plans</div>
                    <div className="px-2 py-1 bg-[#F1F5F3] border border-[#E1EAE6] rounded">GET /analytics/business/opportunities-and-documents</div>
                  </div>
                </div>
              </div>
            </div>
          </section>
        );

      default:
        return null;
    }
  };

  return (
    <div className="space-y-8 pb-12">
      {/* Asymmetric Premium Executive Hero + 16-Area Bento Navigator */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-5 bg-[#0E3A34] text-white rounded-xl p-6 flex flex-col justify-between gap-5">
          <div className="space-y-2">
            <div className="text-[11px] font-semibold text-[#8FDCC6] tracking-wide">
              Central Global ADTIS V4 · {dataLabel}
            </div>
            <h1 className="text-2xl font-bold tracking-tight leading-snug text-balance">
              Observabilidade Executiva & Analytics em Tempo Real
            </h1>
            <p className="text-xs text-[#C7E7DD] leading-relaxed">
              Monitoramento consolidado dos 3 sistemas institucionais e do console administrativo com filtros sincronizados e gráficos interativos.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-3 pt-4 border-t border-white/15 font-mono tabular-nums">
            <div>
              <div className="text-[10px] text-[#8FDCC6]">Disponibilidade</div>
              <div className="text-lg font-bold">{kpis.service_availability_percent ?? '—'}%</div>
            </div>
            <div>
              <div className="text-[10px] text-[#8FDCC6]">Sessões Ativas</div>
              <div className="text-lg font-bold">{kpis.sessions_active}</div>
            </div>
            <div>
              <div className="text-[10px] text-[#8FDCC6]">Req / min</div>
              <div className="text-lg font-bold">{kpis.requests_per_minute}</div>
            </div>
          </div>

          {!snapshot.has_prototype_data && (
            <button
              type="button"
              onClick={onSeedPrototype}
              className="w-full py-2.5 px-4 text-xs font-semibold bg-[#2F9B83] hover:bg-[#14574B] text-white rounded-lg transition-colors whitespace-nowrap"
            >
              Preencher Protótipo Completo (3 Sistemas)
            </button>
          )}
        </div>

        <div className="lg:col-span-7 bg-white border border-[#DCE6E1] rounded-xl p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[#0D2925]">Mapa Rápido das 16 Áreas do Painel</h2>
              <p className="text-[11px] text-[#4A6560]">Clique em qualquer bloco para navegar direto para a seção correspondente</p>
            </div>
            <span className="text-[11px] font-mono font-semibold text-[#14574B]">
              {widgets.filter((w) => w.visible).length}/16 ativos
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {[
              { id: 'sec-01', code: '01', name: 'Visão Global', metric: `${kpis.online_users} online`, accent: 'text-[#14574B]' },
              { id: 'sec-02', code: '02', name: 'Tráfego (P1)', metric: `${formatNumber(kpis.pageviews)} views`, accent: 'text-[#14574B]' },
              { id: 'sec-03', code: '03', name: 'Sessões Vivas', metric: `${kpis.sessions_active} ativas`, accent: 'text-[#2F9B83]' },
              { id: 'sec-04', code: '04', name: 'Geolocalização', metric: `${byState.length} UFs`, accent: 'text-[#2F9B83]' },
              { id: 'sec-05', code: '05', name: 'Produto (P2)', metric: `${product_engagement.dau} DAU`, accent: 'text-[#0284C7]' },
              { id: 'sec-06', code: '06', name: 'Funis/Coortes', metric: `${kpis.forms_completed} concl.`, accent: 'text-[#0284C7]' },
              { id: 'sec-07', code: '07', name: 'UX / Vitals', metric: snapshot.ux_vitals.lcp_ms ? `${snapshot.ux_vitals.lcp_ms}ms LCP` : 'Sem LCP', accent: 'text-[#4F46E5]' },
              { id: 'sec-08', code: '08', name: 'Saúde APIs (P3)', metric: `${kpis.service_availability_percent ?? '—'}%`, accent: 'text-[#16A34A]' },
              { id: 'sec-09', code: '09', name: 'Infra & Dados', metric: `${snapshot.infra.host_memory_rss_mb} MB`, accent: 'text-[#0D9488]' },
              { id: 'sec-10', code: '10', name: 'Incidentes', metric: `${kpis.open_incidents} abertos`, accent: kpis.open_incidents > 0 ? 'text-[#B91C1C]' : 'text-[#14574B]' },
              { id: 'sec-11', code: '11', name: 'Logs Globais', metric: `${snapshot.recent_events.length} eventos`, accent: 'text-[#0D2925]' },
              { id: 'sec-12', code: '12', name: 'Segurança', metric: `${secData?.denied_attempts?.length ?? 0} bloqueios`, accent: 'text-[#D97706]' },
              { id: 'sec-13', code: '13', name: 'Operações', metric: 'Controles', accent: 'text-[#14574B]' },
              { id: 'sec-14', code: '14', name: 'Relatórios', metric: `${snapshot.reports.length} gerados`, accent: 'text-[#0284C7]' },
              { id: 'sec-15', code: '15', name: 'Layout/Regras', metric: `${widgets.filter((w) => w.visible).length}/16 ativos`, accent: 'text-[#4A6560]' },
              { id: 'sec-16', code: '16', name: 'BI (Depois)', metric: 'Reservado', accent: 'text-[#4A6560]' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => jumpTo(item.id)}
                className="p-2.5 text-left bg-[#F7FAF8] hover:bg-[#E7F2EE] border border-[#DCE6E1] hover:border-[#14574B]/50 rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-[#14574B]"
              >
                <div className="text-[11px] font-bold text-[#0D2925] truncate">
                  {item.code}. {item.name}
                </div>
                <div className={`text-[11px] font-mono font-semibold tabular-nums truncate mt-0.5 ${item.accent}`}>
                  {item.metric}
                </div>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Active Drill-Down Indicator */}
      {hasDrilldown && (
        <div className="p-3 bg-white border border-[#14574B] rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2 text-[#0D2925]">
            <span className="font-bold text-[#14574B]">Filtro Drill-Down Ativo:</span>
            {drillState && <span>UF = {drillState}</span>}
            {drillRoute && <span>Rota = {drillRoute}</span>}
            {drillService && <span>Serviço = {drillService}</span>}
          </div>
          <button
            type="button"
            onClick={() => {
              setDrillState(null);
              setDrillRoute(null);
              setDrillService(null);
            }}
            className="px-2.5 py-1 text-xs font-semibold bg-[#F1F5F3] border border-[#14574B] text-[#14574B] rounded-md inline-flex items-center gap-1"
          >
            <X className="w-3 h-3" aria-hidden="true" />
            <span>Limpar Drill-Down</span>
          </button>
        </div>
      )}

      {/* Dynamic 16-Block Grid (respects order, visibility, and 1/2 colSpan) */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-7 items-start">
        {sortedWidgets.filter((w) => w.visible).map((w) => renderBlockContent(w))}
      </div>

      {/* Section 31 Architecture & Governance Blueprints */}
      <section id="sec-blueprints" className="scroll-mt-28 pt-4 border-t border-[#E1EAE6]">
        <BlueprintsSpecView />
      </section>
    </div>
  );
}
