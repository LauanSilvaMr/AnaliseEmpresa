import crypto from 'node:crypto';

export interface TraceContext {
  traceId: string;
  spanId: string;
  parentSpanId?: string;
  traceparent: string;
}

export interface SpanRecord {
  traceId: string;
  spanId: string;
  parentSpanId?: string;
  name: string;
  startedAt: string;
  durationMs: number;
  statusCode: number;
  attributes: Record<string, string | number | boolean>;
}

export interface TelemetrySummary {
  exporterMode: 'otlp_http' | 'local_ring_buffer';
  endpointConfigured: boolean;
  totalSpans: number;
  recentSpans: SpanRecord[];
}

const TRACEPARENT_RE = /^00-([0-9a-f]{32})-([0-9a-f]{16})-[0-9a-f]{2}$/i;

export function parseOrCreateTraceContext(traceparentHeader?: string | string[]): TraceContext {
  const raw = Array.isArray(traceparentHeader) ? traceparentHeader[0] : traceparentHeader;
  const spanId = crypto.randomBytes(8).toString('hex');
  if (typeof raw === 'string') {
    const match = TRACEPARENT_RE.exec(raw.trim());
    if (match && !/^0+$/.test(match[1]) && !/^0+$/.test(match[2])) {
      const traceId = match[1].toLowerCase();
      const parentSpanId = match[2].toLowerCase();
      return {
        traceId,
        spanId,
        parentSpanId,
        traceparent: `00-${traceId}-${spanId}-01`,
      };
    }
  }
  const traceId = crypto.randomBytes(16).toString('hex');
  return {
    traceId,
    spanId,
    traceparent: `00-${traceId}-${spanId}-01`,
  };
}

/**
 * Rastreador OpenTelemetry-compatible (W3C traceparent + spans OTLP) em TypeScript puro.
 */
export class TelemetryTracer {
  private readonly spans: SpanRecord[] = [];
  private totalSpans = 0;

  public recordSpan(input: {
    name: string;
    traceId: string;
    spanId: string;
    parentSpanId?: string;
    durationMs: number;
    statusCode: number;
    attributes?: Record<string, string | number | boolean>;
  }): SpanRecord {
    const span: SpanRecord = {
      traceId: input.traceId,
      spanId: input.spanId,
      parentSpanId: input.parentSpanId,
      name: input.name,
      startedAt: new Date().toISOString(),
      durationMs: Math.max(0, Math.round(input.durationMs * 100) / 100),
      statusCode: input.statusCode,
      attributes: input.attributes ?? {},
    };
    this.totalSpans += 1;
    this.spans.unshift(span);
    if (this.spans.length > 200) {
      this.spans.length = 200;
    }

    const endpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT;
    if (endpoint && /^https?:\/\//i.test(endpoint)) {
      const target = endpoint.replace(/\/+$/, '') + '/v1/traces';
      const nowNs = BigInt(Date.now()) * 1_000_000n;
      const startNs = nowNs - BigInt(Math.round(span.durationMs * 1_000_000));
      const payload = {
        resourceSpans: [
          {
            resource: {
              attributes: [{ key: 'service.name', value: { stringValue: 'adtis-v4' } }],
            },
            scopeSpans: [
              {
                scope: { name: 'adtis.analytics.telemetry', version: '1.0.0' },
                spans: [
                  {
                    traceId: span.traceId,
                    spanId: span.spanId,
                    parentSpanId: span.parentSpanId,
                    name: span.name,
                    kind: 2,
                    startTimeUnixNano: startNs.toString(),
                    endTimeUnixNano: nowNs.toString(),
                    attributes: Object.entries(span.attributes).map(([k, v]) => ({
                      key: k,
                      value:
                        typeof v === 'number'
                          ? { doubleValue: v }
                          : typeof v === 'boolean'
                            ? { boolValue: v }
                            : { stringValue: String(v) },
                    })),
                    status: { code: span.statusCode >= 500 ? 2 : 1 },
                  },
                ],
              },
            ],
          },
        ],
      };
      // Envio assíncrono não-bloqueante quando OTLP collector estiver configurado
      fetch(target, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(1500),
      }).catch(() => {});
    }

    return span;
  }

  public getSummary(): TelemetrySummary {
    const endpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT;
    const configured = Boolean(endpoint && /^https?:\/\//i.test(endpoint));
    return {
      exporterMode: configured ? 'otlp_http' : 'local_ring_buffer',
      endpointConfigured: configured,
      totalSpans: this.totalSpans,
      recentSpans: this.spans.slice(0, 20),
    };
  }
}
