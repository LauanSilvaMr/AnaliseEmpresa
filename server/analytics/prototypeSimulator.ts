import crypto from 'node:crypto';
import type { AnalyticsStore } from './analyticsStore.ts';
import type { SystemId } from '../../shared/analyticsTypes.ts';

const SYSTEM_ROUTES: Record<SystemId, string[]> = {
  adtis_principal: [
    '/empresas/listagem',
    '/empresas/ranking',
    '/disec/painel',
    '/trl/evolucao',
    '/acompanhamento/planos',
    '/admin/usuarios',
  ],
  sistema_filho: [
    '/formularios/diagnostico-inicial',
    '/formularios/maturidade-etapa-1',
    '/formularios/maturidade-etapa-2',
    '/formularios/maturidade-etapa-3',
    '/formularios/envio-concluido',
    '/calculos/resultado-trl',
  ],
  portal_empresa: [
    '/portal/login',
    '/portal/inicio',
    '/portal/resultados-liberados',
    '/portal/atividades',
    '/portal/documentos',
  ],
  adtis_v4_analytics: ['/'],
};

const GEO_POOL = [
  { country: 'Brasil', state: 'CE', city: 'Fortaleza', weight: 28, confidence: 'alta' },
  { country: 'Brasil', state: 'SP', city: 'São Paulo', weight: 22, confidence: 'alta' },
  { country: 'Brasil', state: 'MG', city: 'Belo Horizonte', weight: 12, confidence: 'media' },
  { country: 'Brasil', state: 'RJ', city: 'Rio de Janeiro', weight: 11, confidence: 'media' },
  { country: 'Brasil', state: 'DF', city: 'Brasília', weight: 9, confidence: 'alta' },
  { country: 'Brasil', state: 'PE', city: 'Recife', weight: 8, confidence: 'media' },
  { country: 'Brasil', state: 'BA', city: 'Salvador', weight: 5, confidence: 'media' },
  { country: 'Brasil', state: 'PR', city: 'Curitiba', weight: 4, confidence: 'baixa' },
  { country: 'Brasil', state: 'AC', city: 'Rio Branco', weight: 1, confidence: 'baixa' },
];

const ACQUISITION_POOL = ['direto', 'busca_organica', 'referencia', 'utm_campanha', 'interno'] as const;
const DEVICE_POOL = [
  { device_type: 'desktop', os: 'Windows 11', browser: 'Chrome', browser_version: '131', viewport: '1440x900' },
  { device_type: 'desktop', os: 'macOS 15', browser: 'Chrome', browser_version: '131', viewport: '1512x982' },
  { device_type: 'desktop', os: 'Ubuntu 24.04', browser: 'Firefox', browser_version: '133', viewport: '1920x1080' },
  { device_type: 'mobile', os: 'Android 15', browser: 'Chrome Mobile', browser_version: '131', viewport: '390x844' },
  { device_type: 'mobile', os: 'iOS 18', browser: 'Safari', browser_version: '18.1', viewport: '393x852' },
  { device_type: 'tablet', os: 'iPadOS 18', browser: 'Safari', browser_version: '18.1', viewport: '820x1180' },
] as const;

function pickWeightedGeo() {
  const total = GEO_POOL.reduce((acc, g) => acc + g.weight, 0);
  let r = Math.random() * total;
  for (const g of GEO_POOL) {
    r -= g.weight;
    if (r <= 0) return g;
  }
  return GEO_POOL[0];
}

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function seedPrototypeDataset(store: AnalyticsStore, actorEmail: string): { eventsCreated: number; sessionsCreated: number } {
  const now = Date.now();
  let eventsCreated = 0;
  const sessionIds: string[] = [];

  const totalSessions = 36;
  for (let i = 0; i < totalSessions; i++) {
    const system: SystemId =
      i % 3 === 0 ? 'adtis_principal' : i % 3 === 1 ? 'sistema_filho' : 'portal_empresa';
    const sessionId = `proto_sess_${crypto.randomUUID().slice(0, 8)}`;
    sessionIds.push(sessionId);

    const geo = i === totalSessions - 1 ? GEO_POOL[GEO_POOL.length - 1] : pickWeightedGeo();
    const device = pick(DEVICE_POOL);
    const acq = pick(ACQUISITION_POOL);
    const isAuthenticated = i % 5 !== 0;
    const userId = isAuthenticated ? `usr_proto_${100 + i}` : undefined;
    const companyId = isAuthenticated ? `emp_${200 + (i % 14)}` : undefined;

    // Spread sessions across last 20 hours, keeping ~11 recent for live view
    const ageMs = i < 11 ? i * 5000 : (i * 35 * 60 * 1000) % (20 * 60 * 60 * 1000);
    const baseTime = now - ageMs;
    const routes = SYSTEM_ROUTES[system];
    const traceId = `tr_proto_${crypto.randomUUID().slice(0, 10)}`;

    const commonProps = {
      device_type: device.device_type,
      os: device.os,
      browser: device.browser,
      browser_version: device.browser_version,
      viewport: device.viewport,
      acquisition_source: acq,
      geo_country: geo.country,
      geo_state: geo.state,
      geo_city: geo.city,
      geo_confidence: geo.confidence,
    };

    const emit = (offsetMs: number, eventName: string, pageId: string, extraProps: Record<string, string | number | boolean> = {}) => {
      const occurredAt = new Date(Math.min(now, baseTime + offsetMs)).toISOString();
      const res = store.ingestEvent({
        event_id: `proto_${crypto.randomUUID()}`,
        event_name: eventName,
        schema_version: '1.0',
        occurred_at: occurredAt,
        system,
        service: `${system}-web`,
        environment: 'prototype',
        session_id: sessionId,
        user_id: userId,
        company_id: companyId,
        page_id: pageId,
        trace_id: traceId,
        origin: 'prototype_simulator',
        properties: { ...commonProps, ...extraProps },
      });
      if (res.accepted && !res.deduplicated) eventsCreated += 1;
    };

    emit(0, 'session_start', routes[0]);
    emit(1500, 'page_view', routes[0], { lcp_ms: 980 + (i % 6) * 140, inp_ms: 65 + (i % 5) * 18, cls: 0.03 });
    if (isAuthenticated) {
      emit(2500, 'user_login', routes[0]);
    }
    emit(5000, 'dashboard_open', routes[1] || routes[0], { feature: 'painel_principal', scroll_percent: 68 });
    emit(8000, 'filter_apply', routes[1] || routes[0], { feature: 'filtro_periodo', filter_name: 'trilha', filter_value: 'inovacao' });

    if (system === 'sistema_filho') {
      emit(10000, 'form_view', '/formularios/maturidade-etapa-1', { form_id: 'maturidade_v4' });
      if (i % 4 !== 0) {
        emit(12000, 'form_start', '/formularios/maturidade-etapa-1', { form_id: 'maturidade_v4', step_number: 1 });
        emit(16000, 'form_step_complete', '/formularios/maturidade-etapa-2', { form_id: 'maturidade_v4', step_number: 2 });
        if (i % 3 !== 0) {
          emit(21000, 'form_submit', '/formularios/envio-concluido', { form_id: 'maturidade_v4' });
          if (i % 5 !== 0) {
            emit(23000, 'maturity_calculation_complete', '/calculos/resultado-trl', { duration_ms: 410 + i * 12 });
          } else {
            emit(23000, 'maturity_calculation_failed', '/calculos/resultado-trl', {
              error_signature: 'sistema_filho:calc_timeout_disec',
              duration_ms: 3120,
            });
          }
        } else {
          emit(20000, 'form_abandon_estimated', '/formularios/maturidade-etapa-2', { form_id: 'maturidade_v4', step_number: 2 });
        }
      }
    } else if (system === 'adtis_principal') {
      emit(11000, 'feature_use', '/empresas/ranking', { feature: 'exportar_ranking', button_id: 'btn_export' });
      emit(14000, 'feature_use', '/disec/painel', { feature: 'filtro_disec', scroll_percent: 84 });
      if (i % 7 === 0) {
        emit(16000, 'button_click', '/trl/evolucao', { feature: 'recalcular_trl', repeated_click_count: 4 });
        emit(16500, 'ui_error', '/trl/evolucao', { feature: 'recalcular_trl', error_code: 'BTN_UNRESPONSIVE' });
      }
    } else if (system === 'portal_empresa') {
      emit(11000, 'feature_use', '/portal/resultados-liberados', { feature: 'visualizar_disec', scroll_percent: 91 });
      emit(14000, 'api_request_summary', '/portal/resultados-liberados', {
        endpoint: '/api/portal/resultados',
        http_status: 200,
        duration_ms: 118 + (i % 7) * 24,
      });
    }

    if (i % 8 === 0) {
      emit(18000, 'http_error', routes[0], {
        endpoint: system === 'sistema_filho' ? '/api/forms/submit' : '/api/disec/sync',
        http_status: 502,
        duration_ms: 1420,
        error_signature: `${system}:http_502_upstream_timeout`,
      });
    }

    if (i % 11 === 0) {
      emit(19000, 'js_exception', routes[1] || routes[0], {
        error_signature: `${system}:TypeError_cannot_read_trl_stage`,
        error_code: 'TypeError',
      });
    }

    if (i < 11) {
      emit(25000, 'session_heartbeat', routes[1] || routes[0]);
    } else {
      emit(30000, 'session_end', routes[routes.length - 1]);
    }
  }

  store.appendAudit({
    actor_email: actorEmail,
    actor_role: 'super_admin',
    action: 'seed_prototype_dataset',
    resource: '/api/analytics/prototype/seed',
    result: 'sucesso',
    trace_id: `tr_${crypto.randomUUID().slice(0, 10)}`,
    sanitized_detail: `Carga de protótipo rotulada ativada (${eventsCreated} eventos em ${sessionIds.length} sessões dos 3 sistemas).`,
  });

  return { eventsCreated, sessionsCreated: sessionIds.length };
}

export function pulsePrototypeTraffic(store: AnalyticsStore): number {
  const systems: SystemId[] = ['adtis_principal', 'sistema_filho', 'portal_empresa'];
  let emitted = 0;

  for (const system of systems) {
    const sessionId = `proto_live_${system}_${Math.floor(Math.random() * 5) + 1}`;
    const geo = pickWeightedGeo();
    const device = pick(DEVICE_POOL);
    const routes = SYSTEM_ROUTES[system];
    const pageId = pick(routes);
    const eventPool =
      system === 'sistema_filho'
        ? ['page_view', 'form_start', 'form_step_complete', 'form_submit', 'maturity_calculation_complete']
        : system === 'adtis_principal'
          ? ['page_view', 'dashboard_open', 'filter_apply', 'feature_use', 'session_heartbeat']
          : ['page_view', 'user_login', 'feature_use', 'api_request_summary', 'session_heartbeat'];

    const eventName = pick(eventPool);
    const res = store.ingestEvent({
      event_id: `proto_pulse_${crypto.randomUUID()}`,
      event_name: eventName,
      schema_version: '1.0',
      occurred_at: new Date().toISOString(),
      system,
      service: `${system}-web`,
      environment: 'prototype',
      session_id: sessionId,
      user_id: `usr_live_${Math.floor(Math.random() * 12) + 1}`,
      company_id: `emp_${Math.floor(Math.random() * 10) + 100}`,
      page_id: pageId,
      trace_id: `tr_live_${crypto.randomUUID().slice(0, 10)}`,
      origin: 'prototype_simulator',
      properties: {
        device_type: device.device_type,
        os: device.os,
        browser: device.browser,
        browser_version: device.browser_version,
        viewport: device.viewport,
        acquisition_source: pick(ACQUISITION_POOL),
        geo_country: geo.country,
        geo_state: geo.state,
        geo_city: geo.city,
        geo_confidence: geo.confidence,
        feature: eventName === 'feature_use' ? 'filtro_disec' : 'navegacao',
        duration_ms: 95 + Math.floor(Math.random() * 180),
        lcp_ms: 890 + Math.floor(Math.random() * 650),
        inp_ms: 48 + Math.floor(Math.random() * 90),
        cls: 0.02,
      },
    });
    if (res.accepted) emitted += 1;
  }

  return emitted;
}
