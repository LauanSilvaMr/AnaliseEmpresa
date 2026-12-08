import type {
  AnalyticsEventEnvelope,
  OverviewSnapshot,
  PeriodOption,
  ServiceHealthRecord,
  SystemId,
  TimezoneOption,
} from '../../shared/analyticsTypes.ts';
import { getPeriodWindowMs, type AnalyticsStore } from './analyticsStore.ts';
import type { RealtimeTransportStatus } from './pgRealtimeBridge.ts';

export interface SnapshotFilters {
  system?: SystemId | 'all';
  period?: PeriodOption;
  environment?: 'all' | 'production' | 'staging' | 'prototype';
  userType?: 'all' | 'autenticado' | 'anonimo';
  device?: 'all' | 'desktop' | 'mobile' | 'tablet';
  includePrototype?: boolean;
  timezone?: TimezoneOption;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Math.round(sorted[idx]);
}

export function buildSnapshot(
  store: AnalyticsStore,
  filters: SnapshotFilters = {},
  transportStatus?: RealtimeTransportStatus,
): OverviewSnapshot {
  store.refreshSessionHeartbeats();

  const now = Date.now();
  const period: PeriodOption = filters.period || '24h';
  const windowMs = getPeriodWindowMs(period);
  const windowStart = now - windowMs;
  const prevWindowStart = windowStart - windowMs;
  const includeProto = filters.includePrototype === true;
  const timezone: TimezoneOption = filters.timezone === 'UTC' ? 'UTC' : 'America/Fortaleza';
  const isVisitorEvent = (e: AnalyticsEventEnvelope) => Boolean(e.user_id) || e.session_id !== 'adtis-http-api';

  const matchesBase = (e: AnalyticsEventEnvelope) => {
    if (!includeProto && (e.origin === 'prototype_simulator' || e.environment === 'prototype')) return false;
    if (filters.system && filters.system !== 'all' && e.system !== filters.system) return false;
    if (filters.environment && filters.environment !== 'all' && e.environment !== filters.environment) return false;
    if (filters.userType === 'autenticado' && !e.user_id) return false;
    if (filters.userType === 'anonimo' && e.user_id) return false;
    if (filters.device && filters.device !== 'all' && e.properties.device_type !== filters.device) return false;
    return true;
  };

  const currentEvents = store.events.filter((e) => {
    const t = Date.parse(e.occurred_at);
    return t >= windowStart && t <= now && matchesBase(e);
  });

  const previousEvents = store.events.filter((e) => {
    const t = Date.parse(e.occurred_at);
    return t >= prevWindowStart && t < windowStart && matchesBase(e);
  });

  const allSessions = Array.from(store.sessions.values()).filter((s) => {
    if (!includeProto && (s.origin === 'prototype_simulator' || s.environment === 'prototype')) return false;
    if (filters.system && filters.system !== 'all' && s.system !== filters.system) return false;
    if (filters.environment && filters.environment !== 'all' && s.environment !== filters.environment) return false;
    if (filters.userType && filters.userType !== 'all' && s.user_type !== filters.userType) return false;
    if (filters.device && filters.device !== 'all' && s.device_type !== filters.device) return false;
    return Date.parse(s.last_activity_at) >= windowStart;
  });

  const activeSessions = allSessions.filter((s) => s.status === 'ativa');
  const uniqueVisitorKeys = new Set(currentEvents.filter(isVisitorEvent).map((e) => e.user_id || e.session_id));
  const pageviews = currentEvents.filter((e) => e.event_name === 'page_view').length;
  const formsStarted = currentEvents.filter(
    (e) => e.event_name === 'form_start' || e.event_name === 'consent_accepted',
  ).length;
  const formsCompleted = currentEvents.filter(
    (e) => e.event_name === 'form_submit' || e.event_name === 'diagnostic_completed',
  ).length;
  const criticalErrors = currentEvents.filter(
    (e) =>
      e.event_name === 'http_error' ||
      e.event_name === 'js_exception' ||
      e.event_name === 'maturity_calculation_failed' ||
      e.event_name === 'integration_failure',
  ).length;

  const oneMinuteAgo = now - 60 * 1000;
  const eventsLastMinute = currentEvents.filter((e) => Date.parse(e.occurred_at) >= oneMinuteAgo).length;
  const eventsPerMinute =
    eventsLastMinute > 0
      ? eventsLastMinute
      : Math.round((currentEvents.length / Math.max(1, windowMs / 60000)) * 10) / 10;

  // Time series buckets (12 buckets across selected window)
  const bucketCount = 12;
  const bucketSizeMs = Math.max(1000, Math.floor(windowMs / bucketCount));
  const timeseries = Array.from({ length: bucketCount }, (_, i) => {
    const start = windowStart + i * bucketSizeMs;
    const end = start + bucketSizeMs;
    const prevStart = prevWindowStart + i * bucketSizeMs;
    const prevEnd = prevStart + bucketSizeMs;

    const inBucket = currentEvents.filter((e) => {
      const t = Date.parse(e.occurred_at);
      return t >= start && t < end;
    });
    const inPrev = previousEvents.filter((e) => {
      const t = Date.parse(e.occurred_at);
      return t >= prevStart && t < prevEnd;
    });

    const date = new Date(end);
    const label = date.toISOString();

    return {
      bucket: label,
      pageviews: inBucket.filter((e) => e.event_name === 'page_view').length,
      events: inBucket.length,
      errors: inBucket.filter((e) =>
        ['http_error', 'js_exception', 'maturity_calculation_failed', 'ui_error'].includes(e.event_name),
      ).length,
      prev_pageviews: inPrev.filter((e) => e.event_name === 'page_view').length,
      real_events: inBucket.filter((e) => e.origin === 'real_telemetry').length,
      prototype_events: inBucket.filter((e) => e.origin === 'prototype_simulator').length,
    };
  });

  // Top Pages
  const pageMap = new Map<
    string,
    { page_id: string; system: SystemId; views: number; visitors: Set<string>; exits: number; prevViews: number }
  >();
  for (const e of currentEvents) {
    if (e.event_name !== 'page_view' && e.event_name !== 'session_end' && e.event_name !== 'page_exit') continue;
    const key = `${e.system}::${e.page_id}`;
    const entry = pageMap.get(key) || {
      page_id: e.page_id,
      system: e.system,
      views: 0,
      visitors: new Set<string>(),
      exits: 0,
      prevViews: 0,
    };
    if (e.event_name === 'page_view') {
      entry.views += 1;
      entry.visitors.add(e.user_id || e.session_id);
    } else if (e.event_name === 'session_end' || e.event_name === 'page_exit') {
      entry.exits += 1;
    }
    pageMap.set(key, entry);
  }
  for (const pe of previousEvents) {
    if (pe.event_name !== 'page_view') continue;
    const key = `${pe.system}::${pe.page_id}`;
    const entry = pageMap.get(key);
    if (entry) entry.prevViews += 1;
  }

  const top_pages = Array.from(pageMap.values())
    .sort((a, b) => b.views - a.views)
    .slice(0, 12)
    .map((p) => {
      const trend = p.prevViews > 0 ? Math.round(((p.views - p.prevViews) / p.prevViews) * 100) : 0;
      return {
        page_id: p.page_id,
        system: p.system,
        views: p.views,
        unique_visitors: p.visitors.size,
        avg_engagement_sec: null,
        exit_rate_percent: p.views > 0 ? Math.min(100, Math.round((p.exits / p.views) * 100)) : 0,
        trend_percent: trend,
      };
    });

  // Acquisition (only sessions with measured acquisition_source)
  const acqSessions = allSessions.filter((s) => Boolean(s.acquisition_source));
  const acqCounts = new Map<string, number>();
  for (const s of acqSessions) {
    acqCounts.set(s.acquisition_source, (acqCounts.get(s.acquisition_source) || 0) + 1);
  }
  const totalAcqCount = Math.max(1, acqSessions.length);
  const acquisition = Array.from(acqCounts.entries())
    .map(([source, sessions]) => ({
      source,
      sessions,
      share_percent: Math.round((sessions / totalAcqCount) * 1000) / 10,
    }))
    .sort((a, b) => b.sessions - a.sessions);

  // Devices (only sessions with measured device_type)
  const devSessions = allSessions.filter((s) => Boolean(s.device_type));
  const devMap = new Map<
    string,
    { device: string; os: string; browser: string; browser_version: string; viewport: string; sessions: number }
  >();
  for (const s of devSessions) {
    const key = `${s.device_type}|${s.os}|${s.browser}|${s.browser_version}|${s.viewport}`;
    const cur = devMap.get(key) || {
      device: s.device_type,
      os: s.os,
      browser: s.browser,
      browser_version: s.browser_version,
      viewport: s.viewport,
      sessions: 0,
    };
    cur.sessions += 1;
    devMap.set(key, cur);
  }
  const totalDevCount = Math.max(1, devSessions.length);
  const devices = Array.from(devMap.values())
    .map((d) => ({
      ...d,
      share_percent: Math.round((d.sessions / totalDevCount) * 1000) / 10,
    }))
    .sort((a, b) => b.sessions - a.sessions);

  // Geo with small-cell privacy suppression when cell < 2 (only applied when >= 6 measured geo sessions)
  const geoSessions = allSessions.filter((s) => Boolean(s.geo_country && s.geo_state));
  const geoMap = new Map<
    string,
    {
      country: string;
      state: string;
      city: string;
      confidence: 'alta' | 'media' | 'baixa';
      sessions: number;
      active_sessions: number;
    }
  >();
  for (const s of geoSessions) {
    const key = `${s.geo_country}|${s.geo_state}|${s.geo_city}`;
    const cur = geoMap.get(key) || {
      country: s.geo_country,
      state: s.geo_state,
      city: s.geo_city,
      confidence: (s.geo_confidence || 'media') as 'alta' | 'media' | 'baixa',
      sessions: 0,
      active_sessions: 0,
    };
    cur.sessions += 1;
    if (s.status === 'ativa') cur.active_sessions += 1;
    geoMap.set(key, cur);
  }
  const geo_regions = Array.from(geoMap.values())
    .map((g) => {
      const suppress = geoSessions.length >= 6 && g.sessions < 2;
      return {
        country: g.country,
        state: g.state,
        city: suppress ? 'Suprimido (célula < 2)' : g.city,
        confidence: g.confidence,
        sessions: g.sessions,
        active_sessions: g.active_sessions,
        suppressed_small_cell: suppress,
      };
    })
    .sort((a, b) => b.sessions - a.sessions);

  // Funnel Steps (ADTIS Jornada Completa)
  const countSessionsByEvents = (names: string[], sys?: SystemId) => {
    const set = new Set<string>();
    const companies = new Set<string>();
    for (const e of currentEvents) {
      if (names.includes(e.event_name) && (!sys || e.system === sys)) {
        set.add(e.session_id);
        if (e.company_id) companies.add(e.company_id);
      }
    }
    return { sessions: set.size, companies: companies.size };
  };

  const stepVisit = countSessionsByEvents(['page_view']);
  const stepFormViewExact = countSessionsByEvents(['form_view']);
  const stepFormView = stepFormViewExact.sessions > 0 ? stepFormViewExact : countSessionsByEvents(['page_view'], 'sistema_filho');
  const stepFormStart = countSessionsByEvents(['form_start', 'consent_accepted']);
  const stepFormStep = countSessionsByEvents(['form_step_complete', 'step_completed']);
  const stepFormSubmit = countSessionsByEvents(['form_submit', 'diagnostic_completed']);
  const stepCalc = countSessionsByEvents(['maturity_calculation_complete', 'diagnostic_completed']);
  const stepPortal = countSessionsByEvents(['feature_use', 'page_view'], 'portal_empresa');

  const rawSteps = [
    { step_id: 'visit', label: 'Visita ao Ecossistema', ...stepVisit, median_seconds: null },
    { step_id: 'form_view', label: 'Abertura de Formulário', ...stepFormView, median_seconds: null },
    { step_id: 'form_start', label: 'Início de Preenchimento', ...stepFormStart, median_seconds: null },
    { step_id: 'form_advance', label: 'Avanço de Etapas', ...stepFormStep, median_seconds: null },
    { step_id: 'form_submit', label: 'Conclusão / Envio', ...stepFormSubmit, median_seconds: null },
    { step_id: 'calc_complete', label: 'Resultado Calculado (TRL/DISEC)', ...stepCalc, median_seconds: null },
    { step_id: 'portal_access', label: 'Acesso ao Portal Empresa', ...stepPortal, median_seconds: null },
  ];

  const funnel_steps = rawSteps.map((st, idx) => {
    const prev = idx === 0 ? st.sessions : rawSteps[idx - 1].sessions;
    const conv = idx === 0 ? (st.sessions > 0 ? 100 : 0) : prev > 0 ? Math.min(100, Math.round((st.sessions / prev) * 1000) / 10) : 0;
    const abandon = idx === 0 ? 0 : Math.max(0, prev - st.sessions);
    return {
      step_id: st.step_id,
      label: st.label,
      sessions: st.sessions,
      unique_companies: st.companies,
      conversion_from_prev_percent: conv,
      abandon_estimated: abandon,
      median_seconds: st.median_seconds,
    };
  });

  // Traffic Breakdown (new vs returning, auth vs anon, peak hours heatmap 1h in configured timezone, entry & exit pages)
  const dayNames = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
  const weekdayMap: Record<string, string> = {
    Sun: 'Dom',
    Mon: 'Seg',
    Tue: 'Ter',
    Wed: 'Qua',
    Thu: 'Qui',
    Fri: 'Sex',
    Sat: 'Sáb',
  };
  const tzFormatter = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    weekday: 'short',
    hour: '2-digit',
    hourCycle: 'h23',
  });
  const heatmapMap = new Map<string, number>();
  for (const e of currentEvents) {
    const t = Date.parse(e.occurred_at);
    if (!Number.isFinite(t)) continue;
    const parts = tzFormatter.formatToParts(new Date(t));
    const wd = parts.find((p) => p.type === 'weekday')?.value || '';
    const hrRaw = parts.find((p) => p.type === 'hour')?.value || '0';
    const day = weekdayMap[wd] || dayNames[new Date(t).getDay()];
    const hourNum = Number.parseInt(hrRaw, 10);
    const hour = hourNum === 24 ? 0 : hourNum;
    const key = `${day}::${hour}`;
    heatmapMap.set(key, (heatmapMap.get(key) || 0) + 1);
  }
  const peak_hours_heatmap: Array<{ day: string; hour: number; events: number }> = [];
  for (const day of dayNames) {
    for (let h = 0; h < 24; h += 1) {
      const count = heatmapMap.get(`${day}::${h}`) || 0;
      if (count > 0) peak_hours_heatmap.push({ day, hour: h, events: count });
    }
  }

  const userSeenBefore = new Set<string>();
  let newSessionsCount = 0;
  let returningSessionsCount = 0;
  for (const s of [...allSessions].sort((a, b) => Date.parse(a.started_at) - Date.parse(b.started_at))) {
    if (s.user_id && userSeenBefore.has(s.user_id)) {
      returningSessionsCount += 1;
    } else {
      newSessionsCount += 1;
      if (s.user_id) userSeenBefore.add(s.user_id);
    }
  }

  const entryMap = new Map<string, { page_id: string; system: SystemId; count: number }>();
  const exitMap = new Map<string, { page_id: string; system: SystemId; count: number }>();
  for (const s of allSessions) {
    const firstPage = s.previous_pages.length > 0 ? s.previous_pages[s.previous_pages.length - 1] : s.current_page;
    const eKey = `${s.system}::${firstPage}`;
    const eCur = entryMap.get(eKey) || { page_id: firstPage, system: s.system, count: 0 };
    eCur.count += 1;
    entryMap.set(eKey, eCur);

    const xKey = `${s.system}::${s.current_page}`;
    const xCur = exitMap.get(xKey) || { page_id: s.current_page, system: s.system, count: 0 };
    xCur.count += 1;
    exitMap.set(xKey, xCur);
  }

  const totalSessionDurationSec = allSessions.reduce((acc, s) => acc + s.duration_seconds, 0);
  const traffic_breakdown = {
    new_sessions: newSessionsCount,
    returning_sessions: returningSessionsCount,
    authenticated_sessions: allSessions.filter((s) => s.user_type === 'autenticado').length,
    anonymous_sessions: allSessions.filter((s) => s.user_type === 'anonimo').length,
    avg_pages_per_session: allSessions.length > 0 ? Math.round((pageviews / allSessions.length) * 10) / 10 : 0,
    avg_session_duration_sec: allSessions.length > 0 ? Math.round(totalSessionDurationSec / allSessions.length) : 0,
    peak_hours_heatmap,
    entry_pages: Array.from(entryMap.values()).sort((a, b) => b.count - a.count).slice(0, 6),
    exit_pages: Array.from(exitMap.values()).sort((a, b) => b.count - a.count).slice(0, 6),
  };

  // Navigation Flows (Sankey edges from session timelines)
  const flowEdgeMap = new Map<string, number>();
  for (const s of allSessions) {
    const ordered = [...s.timeline].reverse().map((t) => `${t.page_id}`);
    const dedupedPath: string[] = [];
    for (const p of ordered) {
      if (dedupedPath[dedupedPath.length - 1] !== p) dedupedPath.push(p);
    }
    for (let i = 0; i < dedupedPath.length - 1; i++) {
      const src = dedupedPath[i];
      const dst = dedupedPath[i + 1];
      if (src !== dst) {
        const key = `${src}|||${dst}`;
        flowEdgeMap.set(key, (flowEdgeMap.get(key) || 0) + 1);
      }
    }
  }
  const navigation_flows = Array.from(flowEdgeMap.entries())
    .map(([k, value]) => {
      const [source, target] = k.split('|||');
      return { source, target, value };
    })
    .sort((a, b) => b.value - a.value)
    .slice(0, 12);

  // Cohort Retention Matrix (D1/D7/D30 honest measurement)
  const cohortMap = new Map<string, { sessions: number; userIds: Set<string> }>();
  for (const s of allSessions) {
    const dayKey = s.started_at.slice(0, 10);
    const cur = cohortMap.get(dayKey) || { sessions: 0, userIds: new Set<string>() };
    cur.sessions += 1;
    if (s.user_id) cur.userIds.add(s.user_id);
    cohortMap.set(dayKey, cur);
  }
  const cohort_retention = Array.from(cohortMap.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .slice(0, 5)
    .map(([cohort, data]) => {
      const ageDays = Math.floor((now - Date.parse(cohort)) / (24 * 60 * 60 * 1000));
      // Retention needs a complete user cohort and return observations across the horizon.
      // The current windowed session projection cannot establish those measurements.
      return { cohort, sessions: data.sessions, d1_percent: null, d7_percent: null, d30_percent: null };
    });

  // Product Features
  const featMap = new Map<
    string,
    { feature: string; system: SystemId; uses: number; sessions: Set<string>; repeatedClicks: number; uiErrors: number }
  >();
  for (const e of currentEvents) {
    const feat = e.properties.feature ? String(e.properties.feature) : null;
    if (!feat) continue;
    const key = `${e.system}::${feat}`;
    const entry = featMap.get(key) || {
      feature: feat,
      system: e.system,
      uses: 0,
      sessions: new Set<string>(),
      repeatedClicks: 0,
      uiErrors: 0,
    };
    entry.uses += 1;
    entry.sessions.add(e.session_id);
    if (Number(e.properties.repeated_click_count || 0) >= 3) entry.repeatedClicks += 1;
    if (e.event_name === 'ui_error') entry.uiErrors += 1;
    featMap.set(key, entry);
  }
  const product_features = Array.from(featMap.values())
    .map((f) => ({
      feature: f.feature,
      system: f.system,
      uses: f.uses,
      unique_sessions: f.sessions.size,
      repeated_clicks: f.repeatedClicks,
      ui_errors: f.uiErrors,
      adoption_percent: allSessions.length > 0 ? Math.min(100, Math.round((f.sessions.size / allSessions.length) * 1000) / 10) : 0,
    }))
    .sort((a, b) => b.uses - a.uses);

  // DAU / WAU / MAU & Least Used Features (Product Engagement)
  const dayMs = 24 * 60 * 60 * 1000;
  const countUniqueVisitorsSince = (sinceMs: number) =>
    new Set(
      store.events
        .filter(
          (e) =>
            (includeProto || (e.origin !== 'prototype_simulator' && e.environment !== 'prototype')) &&
            Date.parse(e.occurred_at) >= sinceMs &&
            isVisitorEvent(e),
        )
        .map((e) => e.user_id || e.session_id),
    ).size;

  const product_engagement = {
    dau: countUniqueVisitorsSince(now - dayMs),
    wau: countUniqueVisitorsSince(now - 7 * dayMs),
    mau: countUniqueVisitorsSince(now - 30 * dayMs),
    returning_rate_percent:
      allSessions.length > 0 ? Math.round((returningSessionsCount / allSessions.length) * 1000) / 10 : 0,
    least_used_features: [...product_features]
      .sort((a, b) => a.uses - b.uses)
      .slice(0, 5)
      .map((f) => ({
        feature: f.feature,
        system: f.system,
        uses: f.uses,
        adoption_percent: f.adoption_percent,
      })),
  };

  // UX Web Vitals & Aggregated Attention/Friction by Page
  const lcpVals = currentEvents.map((e) => Number(e.properties.lcp_ms)).filter((v) => Number.isFinite(v) && v > 0);
  const inpVals = currentEvents.map((e) => Number(e.properties.inp_ms)).filter((v) => Number.isFinite(v) && v > 0);
  const clsVals = currentEvents.map((e) => Number(e.properties.cls)).filter((v) => Number.isFinite(v) && v >= 0);
  const scrollVals = currentEvents.map((e) => Number(e.properties.scroll_percent)).filter((v) => Number.isFinite(v) && v >= 0);

  const scrollBuckets = [
    { range: '0-25%', events: scrollVals.filter((s) => s <= 25).length },
    { range: '26-50%', events: scrollVals.filter((s) => s > 25 && s <= 50).length },
    { range: '51-75%', events: scrollVals.filter((s) => s > 50 && s <= 75).length },
    { range: '76-100%', events: scrollVals.filter((s) => s > 75).length },
  ];

  const systemsList: SystemId[] = ['adtis_principal', 'sistema_filho', 'portal_empresa', 'adtis_v4_analytics'];
  const load_by_system = systemsList
    .map((sys) => {
      const sysEv = currentEvents.filter((e) => e.system === sys);
      const lcp = sysEv.map((e) => Number(e.properties.lcp_ms)).filter((v) => Number.isFinite(v) && v > 0);
      const inp = sysEv.map((e) => Number(e.properties.inp_ms)).filter((v) => Number.isFinite(v) && v > 0);
      return {
        system: sys,
        avg_lcp_ms: lcp.length > 0 ? Math.round(lcp.reduce((a, b) => a + b, 0) / lcp.length) : 0,
        avg_inp_ms: inp.length > 0 ? Math.round(inp.reduce((a, b) => a + b, 0) / inp.length) : 0,
      };
    })
    .filter((item) => item.avg_lcp_ms > 0 || item.avg_inp_ms > 0);

  const attentionMap = new Map<
    string,
    { page_id: string; system: SystemId; interactions: number; scrollSum: number; scrollCount: number; friction: number }
  >();
  for (const e of currentEvents) {
    const key = `${e.system}::${e.page_id}`;
    const cur = attentionMap.get(key) || {
      page_id: e.page_id,
      system: e.system,
      interactions: 0,
      scrollSum: 0,
      scrollCount: 0,
      friction: 0,
    };
    if (['navigation_click', 'button_click', 'feature_use', 'filter_apply', 'page_view'].includes(e.event_name)) {
      cur.interactions += 1;
    }
    const sp = Number(e.properties.scroll_percent);
    if (Number.isFinite(sp) && sp >= 0) {
      cur.scrollSum += sp;
      cur.scrollCount += 1;
    }
    if (
      e.event_name === 'ui_error' ||
      e.event_name === 'js_exception' ||
      Number(e.properties.repeated_click_count || 0) >= 3
    ) {
      cur.friction += 1;
    }
    attentionMap.set(key, cur);
  }
  const attention_by_page = Array.from(attentionMap.values())
    .map((a) => ({
      page_id: a.page_id,
      system: a.system,
      interactions: a.interactions,
      avg_scroll_percent: a.scrollCount > 0 ? Math.round(a.scrollSum / a.scrollCount) : null,
      friction_signals: a.friction,
    }))
    .sort((a, b) => b.interactions - a.interactions)
    .slice(0, 8);

  const ux_vitals = {
    lcp_ms: lcpVals.length > 0 ? Math.round(lcpVals.reduce((a, b) => a + b, 0) / lcpVals.length) : null,
    inp_ms: inpVals.length > 0 ? Math.round(inpVals.reduce((a, b) => a + b, 0) / inpVals.length) : null,
    cls: clsVals.length > 0 ? Math.round((clsVals.reduce((a, b) => a + b, 0) / clsVals.length) * 1000) / 1000 : null,
    js_exceptions: currentEvents.filter((e) => e.event_name === 'js_exception').length,
    repeated_clicks_signals: currentEvents.filter((e) => Number(e.properties.repeated_click_count || 0) >= 3).length,
    form_validation_errors: currentEvents.filter((e) => e.event_name === 'ui_error').length,
    scroll_avg_percent: scrollVals.length > 0 ? Math.round(scrollVals.reduce((a, b) => a + b, 0) / scrollVals.length) : null,
    scroll_buckets: scrollBuckets,
    load_by_system,
    attention_by_page,
  };

  // Metrics without an observation remain null. Event telemetry never implies
  // measured infrastructure availability, CPU usage or external service health.
  const sortedLatencies = [...store.realHttpDurationsMs].sort((a,b)=>a-b);
  const memUsage=process.memoryUsage();
  const rssMb=Math.round(memUsage.rss/(1024*1024));
  const heapMb=Math.round(memUsage.heapUsed/(1024*1024));
  const realP50=sortedLatencies.length?percentile(sortedLatencies,50):null;
  const realTotalReqs=Object.values(store.realHttpStatusCounts).reduce((a,b)=>a+b,0);
  const measuredService=(sys:SystemId,id:string,name:string,processMetric=false):ServiceHealthRecord=>{
    const observations=currentEvents.filter(e=>e.system===sys && e.origin==='real_telemetry' && typeof e.properties.http_status==='number');
    const durations=processMetric?sortedLatencies:observations.map(e=>e.properties.duration_ms).filter((n):n is number=>typeof n==='number'&&Number.isFinite(n)).sort((a,b)=>a-b);
    const count=(low:number,high:number)=>observations.filter(e=>Number(e.properties.http_status)>=low&&Number(e.properties.http_status)<high).length;
    const errors=count(500,600);
    return {
      service_id:id,name,system:sys,
      status:processMetric?'operacional':observations.length?(errors?'degradado':'operacional'):'sem_dados',
      uptime_percent:null,
      requests_per_min:processMetric?Math.round(realTotalReqs/Math.max(1,process.uptime()/60)):observations.filter(e=>Date.parse(e.occurred_at)>=now-60000).length,
      p50_ms:durations.length?percentile(durations,50):null,p95_ms:durations.length?percentile(durations,95):null,p99_ms:durations.length?percentile(durations,99):null,
      http_2xx:processMetric?store.realHttpStatusCounts.s2xx:count(200,300),http_3xx:processMetric?store.realHttpStatusCounts.s3xx:count(300,400),
      http_4xx:processMetric?store.realHttpStatusCounts.s4xx:count(400,500),http_5xx:processMetric?store.realHttpStatusCounts.s5xx:errors,
      error_rate_percent:processMetric?(realTotalReqs?Math.round(store.realHttpStatusCounts.s5xx/realTotalReqs*1000)/10:0):(observations.length?Math.round(errors/observations.length*1000)/10:0),
      timeouts:observations.filter(e=>e.properties.http_status===504).length,cpu_percent:null,memory_mb:processMetric?rssMb:null,
      last_checked_at:new Date(now).toISOString(),dependencies:processMetric?['Node.js']:['PostgreSQL'],
      data_source:processMetric?'real_process':observations.length?'real_telemetry':'no_data',
    };
  };
  const services:ServiceHealthRecord[]=[
    measuredService('adtis_v4_analytics','svc_node_runtime','Node.js · processo e requisições observadas',true),
    measuredService('adtis_principal','svc_adtis_principal','ADTIS Principal API'),
    measuredService('sistema_filho','svc_sistema_filho','Sistema Filho'),
    measuredService('portal_empresa','svc_portal_empresa','Portal Empresa'),
  ];

  const openIncidents = Array.from(store.incidents.values()).filter((inc) => {
    if (!includeProto && inc.origin === 'prototype_simulator') return false;
    if (filters.system && filters.system !== 'all' && inc.system !== filters.system) return false;
    return inc.status !== 'resolvido';
  });

  const filteredIncidents = Array.from(store.incidents.values())
    .filter((inc) => {
      if (!includeProto && inc.origin === 'prototype_simulator') return false;
      if (filters.system && filters.system !== 'all' && inc.system !== filters.system) return false;
      return true;
    })
    .sort((a, b) => Date.parse(b.last_seen_at) - Date.parse(a.last_seen_at));

  const availabilityAvg = null;

  // Slowest & Most Failing Endpoints
  const endpointMap = new Map<
    string,
    { endpoint: string; system: SystemId; durations: number[]; errors: number }
  >();
  for (const e of currentEvents) {
    const ep = e.properties.endpoint ? String(e.properties.endpoint) : null;
    if (!ep) continue;
    const key = `${e.system}::${ep}`;
    const cur = endpointMap.get(key) || { endpoint: ep, system: e.system, durations: [], errors: 0 };
    if (typeof e.properties.duration_ms === 'number') cur.durations.push(e.properties.duration_ms);
    if (e.event_name === 'http_error' || Number(e.properties.http_status || 200) >= 400) cur.errors += 1;
    endpointMap.set(key, cur);
  }
  const slow_endpoints = Array.from(endpointMap.values())
    .map((ep) => {
      const sorted = [...ep.durations].sort((a, b) => a - b);
      const avg = sorted.length > 0 ? Math.round(sorted.reduce((a, b) => a + b, 0) / sorted.length) : 0;
      const p95 = sorted.length > 0 ? percentile(sorted, 95) : 0;
      return {
        endpoint: ep.endpoint,
        system: ep.system,
        requests: Math.max(ep.durations.length, ep.errors),
        avg_ms: avg,
        p95_ms: p95,
        errors: ep.errors,
      };
    })
    .sort((a, b) => b.p95_ms - a.p95_ms)
    .slice(0, 8);

  const prevPageviews = previousEvents.filter((e) => e.event_name === 'page_view').length;
  const prevVisitors = new Set(previousEvents.filter(isVisitorEvent).map((e) => e.user_id || e.session_id)).size;
  const prevErrors = previousEvents.filter((e) =>
    ['http_error', 'js_exception', 'maturity_calculation_failed', 'integration_failure'].includes(e.event_name),
  ).length;
  const pctDelta = (curr: number, prev: number) =>
    prev > 0 ? Math.round(((curr - prev) / prev) * 100) : curr > 0 ? 100 : 0;

  const system_summary = (['adtis_principal', 'sistema_filho', 'portal_empresa', 'adtis_v4_analytics'] as SystemId[]).map(
    (sys) => {
      const sysEv = currentEvents.filter((e) => e.system === sys);
      const sysSess = allSessions.filter((s) => s.system === sys);
      const sysErr = sysEv.filter((e) =>
        ['http_error', 'js_exception', 'maturity_calculation_failed', 'integration_failure'].includes(e.event_name),
      ).length;
      const svc = services.find((s) => s.system === sys);
      return {
        system: sys,
        sessions: sysSess.length,
        pageviews: sysEv.filter((e) => e.event_name === 'page_view').length,
        events: sysEv.length,
        errors: sysErr,
        availability_percent: svc ? svc.uptime_percent : null,
      };
    },
  );

  const external_integrations:OverviewSnapshot['infra']['external_integrations'] = [];

  const totalAttempts = store.events.length + store.rejectedEventsCount;
  const rejectionRate =
    totalAttempts > 0 ? Math.round((store.rejectedEventsCount / totalAttempts) * 1000) / 10 : 0;

  return {
    generated_at: new Date(now).toISOString(),
    cursor: store.cursorCounter,
    has_prototype_data: store.events.some((e) => e.origin === 'prototype_simulator'),
    counts: {
      real_events: store.events.filter((e) => e.origin === 'real_telemetry').length,
      prototype_events: store.events.filter((e) => e.origin === 'prototype_simulator').length,
      rejected_events: store.rejectedEventsCount,
      dlq_events: store.dlqEventsCount,
      ingestion_lag_ms: store.lastIngestionLagMs,
    },
    kpis: {
      online_users: activeSessions.length,
      estimated_unique_visitors: uniqueVisitorKeys.size,
      pageviews,
      sessions_total: allSessions.length,
      sessions_active: activeSessions.length,
      events_per_minute: eventsPerMinute,
      forms_started: formsStarted,
      forms_completed: formsCompleted,
      critical_errors: criticalErrors,
      service_availability_percent: availabilityAvg,
      requests_per_minute: services.reduce((acc, s) => acc + s.requests_per_min, 0),
      open_incidents: openIncidents.length,
    },
    kpi_deltas: {
      pageviews_percent: pctDelta(pageviews, prevPageviews),
      visitors_percent: pctDelta(uniqueVisitorKeys.size, prevVisitors),
      events_percent: pctDelta(currentEvents.length, previousEvents.length),
      errors_percent: pctDelta(criticalErrors, prevErrors),
    },
    system_summary,
    timeseries,
    top_pages,
    traffic_breakdown,
    acquisition,
    devices,
    geo_regions,
    funnel_steps,
    cohort_retention,
    navigation_flows,
    product_features,
    product_engagement,
    ux_vitals,
    services,
    slow_endpoints,
    infra: {
      host_cpu_percent: null,
      host_memory_rss_mb: rssMb,
      host_memory_heap_used_mb: heapMb,
      host_uptime_sec: Math.round(process.uptime()),
      postgres_status:
        transportStatus?.mode === 'postgres_listen_notify'
          ? 'PostgreSQL LISTEN/NOTIFY ativo (canal adtis_analytics_events)'
          : 'fallback em memória (sem PostgreSQL conectado)',
      postgres_connections_used: null,
      postgres_connections_max: null,
      postgres_slow_queries: null,
      redis_status: process.env.REDIS_URL
        ? 'Redis configurado (REDIS_URL)'
        : 'não configurado (pronto para Redis Streams quando escalar)',
      redis_memory_mb: null,
      redis_evictions: null,
      bullmq_pending: null,
      bullmq_active: null,
      bullmq_completed: null,
      bullmq_failed: null,
      bullmq_dlq: null,
      external_integrations,
      self_observability: {
        rejection_rate_percent: rejectionRate,
        buffer_events_count: store.events.length,
        buffer_capacity: 4000,
        avg_aggregation_ms: null,
      },
    },
    sessions: allSessions.sort((a, b) => Date.parse(b.last_activity_at) - Date.parse(a.last_activity_at)).slice(0, 60),
    incidents: filteredIncidents,
    recent_events: currentEvents.slice(0, 120),
    audit_logs: store.auditLogs.slice(0, 120),
    reports: store.reports.slice(0, 50),
    scheduled_reports: store.scheduledReports,
    alert_rules: store.alertRules,
    alert_deliveries: store.alertDeliveries.slice(0, 25),
  };
}
