import { analyticsFetch } from '../utils/apiClient';
import type { EventOrigin, SystemId } from '../../../shared/analyticsTypes';

class AdtisAnalyticsSDK {
  private sessionId: string;
  private userId?: string;
  private currentPage = '/';
  private heartbeatTimer: number | null = null;
  private initialized = false;
  private requests = new AbortController();

  constructor() {
    const existing = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('adtis_v4_sid') : null;
    this.sessionId = existing || `sess_${crypto.randomUUID().slice(0, 12)}`;
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem('adtis_v4_sid', this.sessionId);
    }
  }

  private cleanup: Array<() => void> = [];

  public init(userId?: string, initialPage?: string): void {
    this.userId = userId;
    if (initialPage) this.currentPage = initialPage;
    if (this.initialized) return;
    this.initialized = true;
    this.requests = new AbortController();
    this.track('session_start', this.currentPage, { acquisition_source: this.detectAcquisitionSource() });
    if (!initialPage) {
      this.track('page_view', this.currentPage, {});
    }
    this.heartbeatTimer = window.setInterval(() => this.track('session_heartbeat', this.currentPage, {}), 25000);

    // Only observed browser measurements enter real telemetry. Unsupported vitals
    // remain absent; no geographic location is inferred from the institutional timezone.
    if (typeof PerformanceObserver !== 'undefined' && PerformanceObserver.supportedEntryTypes?.includes('largest-contentful-paint')) {
      const observer = new PerformanceObserver(list => {
        const entry = list.getEntries().at(-1);
        if (entry) this.track('web_vital', this.currentPage, { lcp_ms: entry.startTime });
      });
      observer.observe({ type: 'largest-contentful-paint', buffered: true });
      this.cleanup.push(() => observer.disconnect());
    }
    const onError = (event: ErrorEvent) => this.track('js_exception', this.currentPage, {
      error_signature: `adtis_v4_analytics:js:${event.message?.slice(0, 80) || 'unknown'}`,
      error_code: 'WindowError',
    });
    const onExit = () => this.track('page_exit', this.currentPage, {});
    window.addEventListener('error', onError);
    window.addEventListener('pagehide', onExit);
    this.cleanup.push(() => window.removeEventListener('error', onError), () => window.removeEventListener('pagehide', onExit));
  }

  public dispose(): void {
    if (this.heartbeatTimer !== null) window.clearInterval(this.heartbeatTimer);
    this.heartbeatTimer = null;
    for (const cleanup of this.cleanup.splice(0)) cleanup();
    this.requests.abort();
    this.initialized = false;
    this.userId = undefined;
  }

  public setUserId(userId?: string): void {
    this.userId = userId;
  }

  public trackPage(pageId: string, feature?: string): void {
    this.currentPage = pageId;
    this.track('dashboard_open', pageId, {
      feature: feature || pageId,
      device_type: this.detectDeviceType(),
      viewport: `${window.innerWidth}x${window.innerHeight}`,
    });
    this.track('page_view', pageId, {});
  }

  public track(
    eventName: string,
    pageId: string,
    properties: Record<string, string | number | boolean | null> = {},
  ): void {
    const body = {
      event_id: `evt_${crypto.randomUUID()}`,
      event_name: eventName,
      schema_version: '1.0',
      occurred_at: new Date().toISOString(),
      system: 'adtis_v4_analytics' as SystemId,
      service: 'analytics-console-web',
      environment: 'production',
      session_id: this.sessionId,
      user_id: this.userId,
      page_id: pageId,
      trace_id: `tr_${crypto.randomUUID().slice(0, 10)}`,
      origin: 'real_telemetry' as EventOrigin,
      properties: {
        device_type: this.detectDeviceType(),
        os: this.detectOS(),
        browser: this.detectBrowser(),
        ...(this.detectBrowserVersion() ? { browser_version: this.detectBrowserVersion() } : {}),
        viewport: `${window.innerWidth}x${window.innerHeight}`,
        ...properties,
      },
    };

    if (!this.initialized) return;
    analyticsFetch('/api/analytics/events', {
      signal: this.requests.signal,
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      keepalive: true,
    }).catch(() => {
      // Non-blocking telemetry drop on network failure
    });
  }

  private detectDeviceType(): 'desktop' | 'mobile' | 'tablet' {
    const w = window.innerWidth;
    if (w < 640) return 'mobile';
    if (w < 1024) return 'tablet';
    return 'desktop';
  }

  private detectOS(): string {
    const ua = navigator.userAgent;
    if (ua.includes('Win')) return 'Windows';
    if (ua.includes('Mac')) return 'macOS';
    if (ua.includes('Linux')) return 'Linux';
    if (ua.includes('Android')) return 'Android';
    if (ua.includes('iPhone') || ua.includes('iPad')) return 'iOS';
    return 'Web';
  }

  private detectBrowser(): string {
    const ua = navigator.userAgent;
    if (ua.includes('Firefox')) return 'Firefox';
    if (ua.includes('Edg')) return 'Edge';
    if (ua.includes('Chrome')) return 'Chrome';
    if (ua.includes('Safari')) return 'Safari';
    return 'Navegador';
  }

  private detectBrowserVersion(): string {
    const ua = navigator.userAgent;
    const match =
      ua.match(/Firefox\/([\d.]+)/) ||
      ua.match(/Edg\/([\d.]+)/) ||
      ua.match(/Chrome\/([\d.]+)/) ||
      ua.match(/Version\/([\d.]+).*Safari/);
    return match ? match[1] : '';
  }

  private detectAcquisitionSource(): 'direto' | 'busca_organica' | 'referencia' | 'utm_campanha' | 'interno' {
    try {
      const qs = new URLSearchParams(window.location.search);
      if (qs.get('utm_source') || qs.get('utm_campaign')) return 'utm_campanha';
      if (document.referrer) {
        const ref = new URL(document.referrer);
        if (ref.origin === window.location.origin) return 'interno';
        if (/google\.|bing\.|duckduckgo\.|yahoo\./i.test(ref.hostname)) return 'busca_organica';
        return 'referencia';
      }
    } catch {
      // Fallback direto
    }
    return 'direto';
  }
}

export const adtisAnalytics = new AdtisAnalyticsSDK();
