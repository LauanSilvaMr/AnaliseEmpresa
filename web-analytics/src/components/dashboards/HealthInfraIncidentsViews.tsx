import type { EChartsOption } from 'echarts';
import type { IncidentStatus, OverviewSnapshot, TimezoneOption } from '../../../../shared/analyticsTypes';
import { EChartPanel } from '../EChartPanel';
import { formatDuration, formatSystemName, formatTimestamp } from '../../utils/formatters';

export function ApiHealthView({ snapshot }: { snapshot: OverviewSnapshot }) {
  const latencyOption: EChartsOption = {
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    legend: { top: 0, right: 0, textStyle: { color: '#4A6560', fontSize: 11 } },
    grid: { left: 165, right: 24, top: 34, bottom: 28 },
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

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-[#0D2925]">08. Saúde de APIs e Microsserviços (Prioridade 3)</h2>
        <p className="text-xs text-[#4A6560]">
          Latências p50/p95/p99, códigos HTTP, dependências e detecção determinística de degradação por limiares
        </p>
      </div>

      <EChartPanel
        title="Comparativo de Latência por Serviço (p50 / p95 / p99)"
        subtitle="Serviços da Central medidos diretamente no Express; sistemas externos por telemetria"
        option={latencyOption}
        height={290}
        tableColumns={[
          { key: 'name', label: 'Serviço', align: 'left' },
          { key: 'p50_ms', label: 'p50 (ms)', align: 'right' },
          { key: 'p95_ms', label: 'p95 (ms)', align: 'right' },
          { key: 'p99_ms', label: 'p99 (ms)', align: 'right' },
          { key: 'error_rate_percent', label: 'Erro (%)', align: 'right' },
        ]}
        tableRows={snapshot.services.map((s) => ({
          name: s.name,
          p50_ms: s.p50_ms,
          p95_ms: s.p95_ms,
          p99_ms: s.p99_ms,
          error_rate_percent: s.error_rate_percent,
        }))}
        csvFilename="adtis-v4-saude-latencia.csv"
        ariaSummary="Gráfico de barras comparando latência p50, p95 e p99 entre microsserviços."
      />

      <section className="bg-white border border-[#E1EAE6] rounded-lg p-5">
        <h3 className="text-[15px] font-semibold text-[#0D2925] mb-3">Matriz Operacional dos Microsserviços</h3>
        <div className="overflow-x-auto border border-[#E1EAE6] rounded-md">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-[#F1F5F3] text-[#0D2925]">
              <tr>
                <th className="py-2.5 px-3 font-semibold border-b border-[#E1EAE6]">Serviço</th>
                <th className="py-2.5 px-3 font-semibold border-b border-[#E1EAE6]">Fonte</th>
                <th className="py-2.5 px-3 font-semibold border-b border-[#E1EAE6]">Estado</th>
                <th className="py-2.5 px-3 font-semibold border-b border-[#E1EAE6] text-right">Uptime</th>
                <th className="py-2.5 px-3 font-semibold border-b border-[#E1EAE6] text-right">Req/min</th>
                <th className="py-2.5 px-3 font-semibold border-b border-[#E1EAE6] text-right">2xx / 4xx / 5xx</th>
                <th className="py-2.5 px-3 font-semibold border-b border-[#E1EAE6]">Dependências</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E1EAE6]">
              {snapshot.services.map((s) => (
                <tr key={s.service_id} className="hover:bg-[#F1F5F3]/60">
                  <td className="py-2.5 px-3 font-medium text-[#0D2925]">{s.name}</td>
                  <td className="py-2.5 px-3 text-[#4A6560]">
                    {s.data_source === 'real_process' ? 'Processo real' : s.data_source === 'no_data' ? 'Sem observação' : 'Telemetria real'}
                  </td>
                  <td className="py-2.5 px-3 font-semibold">
                    <span className={s.status === 'operacional' ? 'text-[#14574B]' : 'text-[#B45309]'}>
                      {s.status === 'sem_dados' ? 'Sem dados' : s.status === 'operacional' ? 'Operacional' : 'Degradado'}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{s.uptime_percent ?? '—'}%</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{s.requests_per_min}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                    {s.http_2xx} / {s.http_4xx} / {s.http_5xx}
                  </td>
                  <td className="py-2.5 px-3 text-[#4A6560]">{s.dependencies.join(', ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

export function InfrastructureDataView({ snapshot }: { snapshot: OverviewSnapshot }) {
  const inf = snapshot.infra;
  const c = snapshot.counts;

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-[#0D2925]">09. Infraestrutura, Banco, Filas e Auto-Observabilidade</h2>
        <p className="text-xs text-[#4A6560]">
          Métricas reais do processo Node.js em execução + estado da fila, Redis e atraso de ingestão do próprio Analytics
        </p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E1EAE6] rounded-lg p-4">
          <div className="text-xs text-[#4A6560]">CPU Processo (Node.js)</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-[#0D2925] mt-1">{inf.host_cpu_percent ?? '—'}%</div>
          <div className="text-[11px] text-[#4A6560] mt-1">Uptime: {formatDuration(inf.host_uptime_sec)}</div>
        </div>
        <div className="bg-white border border-[#E1EAE6] rounded-lg p-4">
          <div className="text-xs text-[#4A6560]">Memória RSS / Heap</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-[#0D2925] mt-1">
            {inf.host_memory_rss_mb} / {inf.host_memory_heap_used_mb} MB
          </div>
          <div className="text-[11px] text-[#14574B] mt-1">Medição real do runtime</div>
        </div>
        <div className="bg-white border border-[#E1EAE6] rounded-lg p-4">
          <div className="text-xs text-[#4A6560]">Atraso de Ingestão (Lag)</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-[#0D2925] mt-1">{c.ingestion_lag_ms} ms</div>
          <div className="text-[11px] text-[#4A6560] mt-1">Rejeitados: {c.rejected_events} · DLQ: {c.dlq_events}</div>
        </div>
        <div className="bg-white border border-[#E1EAE6] rounded-lg p-4">
          <div className="text-xs text-[#4A6560]">Jobs Processados (Queue)</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-[#0D2925] mt-1">{inf.bullmq_completed ?? '—'}</div>
          <div className="text-[11px] text-[#4A6560] mt-1">Pendentes: {inf.bullmq_pending} · Falhos: {inf.bullmq_failed}</div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <section className="bg-white border border-[#E1EAE6] rounded-lg p-5 space-y-2 text-xs">
          <h3 className="text-sm font-bold text-[#0D2925]">PostgreSQL (Persistência)</h3>
          <div className="flex justify-between py-1.5 border-b border-[#E1EAE6]">
            <span className="text-[#4A6560]">Estado</span>
            <span className="font-medium text-[#14574B]">{inf.postgres_status}</span>
          </div>
          <div className="flex justify-between py-1.5 border-b border-[#E1EAE6]">
            <span className="text-[#4A6560]">Conexões Pool</span>
            <span className="font-mono tabular-nums">{inf.postgres_connections_used ?? '—'} / {inf.postgres_connections_max ?? '—'}</span>
          </div>
          <div className="flex justify-between py-1.5">
            <span className="text-[#4A6560]">Consultas Lentas (&gt;500ms)</span>
            <span className="font-mono tabular-nums">{inf.postgres_slow_queries}</span>
          </div>
        </section>

        <section className="bg-white border border-[#E1EAE6] rounded-lg p-5 space-y-2 text-xs">
          <h3 className="text-sm font-bold text-[#0D2925]">Redis (Cache e Presença)</h3>
          <div className="flex justify-between py-1.5 border-b border-[#E1EAE6]">
            <span className="text-[#4A6560]">Estado</span>
            <span className="font-medium text-[#14574B]">{inf.redis_status}</span>
          </div>
          <div className="flex justify-between py-1.5 border-b border-[#E1EAE6]">
            <span className="text-[#4A6560]">Memória Alocada</span>
            <span className="font-mono tabular-nums">{inf.redis_memory_mb ?? '—'} MB</span>
          </div>
          <div className="flex justify-between py-1.5">
            <span className="text-[#4A6560]">Evictions</span>
            <span className="font-mono tabular-nums">{inf.redis_evictions}</span>
          </div>
        </section>

        <section className="bg-white border border-[#E1EAE6] rounded-lg p-5 space-y-2 text-xs">
          <h3 className="text-sm font-bold text-[#0D2925]">BullMQ / Workers</h3>
          <div className="flex justify-between py-1.5 border-b border-[#E1EAE6]">
            <span className="text-[#4A6560]">Workers Ativos</span>
            <span className="font-mono tabular-nums">{inf.bullmq_active}</span>
          </div>
          <div className="flex justify-between py-1.5 border-b border-[#E1EAE6]">
            <span className="text-[#4A6560]">Concluídos</span>
            <span className="font-mono tabular-nums">{inf.bullmq_completed ?? '—'}</span>
          </div>
          <div className="flex justify-between py-1.5">
            <span className="text-[#4A6560]">Dead-Letter Queue (DLQ)</span>
            <span className="font-mono tabular-nums">{inf.bullmq_dlq}</span>
          </div>
        </section>
      </div>
    </div>
  );
}

export function ErrorsIncidentsView({
  snapshot,
  timezone,
  onUpdateIncidentStatus,
}: {
  snapshot: OverviewSnapshot;
  timezone: TimezoneOption;
  onUpdateIncidentStatus: (incidentId: string, status: IncidentStatus) => Promise<void>;
}) {
  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-[#0D2925]">10. Erros e Gestão de Incidentes</h2>
        <p className="text-xs text-[#4A6560]">
          Agrupamento determinístico por assinatura de erro · Fluxo auditado: novo → reconhecido → investigando → resolvido
        </p>
      </div>

      {snapshot.incidents.length === 0 ? (
        <div className="bg-white border border-[#E1EAE6] rounded-lg p-10 text-center text-xs text-[#4A6560]">
          Nenhum incidente aberto ou registrado para os filtros selecionados.
        </div>
      ) : (
        <div className="space-y-3">
          {snapshot.incidents.map((inc) => (
            <article key={inc.incident_id} className="bg-white border border-[#E1EAE6] rounded-lg p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span
                      className={`font-bold ${
                        inc.severity === 'critical'
                          ? 'text-[#B91C1C]'
                          : inc.severity === 'high'
                            ? 'text-[#B45309]'
                            : 'text-[#14574B]'
                      }`}
                    >
                      Severidade: {inc.severity.toUpperCase()}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#4A6560]">{formatSystemName(inc.system)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-[#4A6560]">{inc.trace_id}</span>
                  </div>
                  <h3 className="text-[15px] font-semibold text-[#0D2925]">{inc.title}</h3>
                  <p className="text-xs font-mono text-[#4A6560]">Assinatura: {inc.signature}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-[#0D2925] mr-2">
                    Estado: {inc.status}
                  </span>
                  {(['reconhecido', 'investigando', 'resolvido'] as IncidentStatus[]).map((st) => (
                    <button
                      key={st}
                      type="button"
                      disabled={inc.status === st}
                      onClick={() => onUpdateIncidentStatus(inc.incident_id, st)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors ${
                        inc.status === st
                          ? 'bg-[#14574B] text-white border-[#14574B]'
                          : 'bg-white text-[#0D2925] border-[#E1EAE6] hover:bg-[#F1F5F3]'
                      }`}
                    >
                      {st.charAt(0).toUpperCase() + st.slice(1)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-2 border-t border-[#E1EAE6] flex flex-wrap items-center justify-between gap-3 text-xs text-[#4A6560]">
                <span>
                  Ocorrências: <strong className="font-mono tabular-nums text-[#0D2925]">{inc.occurrences}</strong> · Sessões afetadas: <strong className="font-mono tabular-nums text-[#0D2925]">{inc.affected_sessions}</strong>
                </span>
                <span className="font-mono tabular-nums">
                  Primeira: {formatTimestamp(inc.first_seen_at, timezone)} · Última: {formatTimestamp(inc.last_seen_at, timezone)}
                </span>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
