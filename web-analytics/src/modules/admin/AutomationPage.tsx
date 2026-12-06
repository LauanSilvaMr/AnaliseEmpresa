import { useCallback, useEffect, useState } from "react";
import { Play, RefreshCw } from "lucide-react";
import {
  useAdminFetch,
  operationalDate,
  AdminPage,
  type AdminPageProps,
} from "./shared";

export default function AutomationPage(_props: AdminPageProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const analyticsFetch = useAdminFetch(setError);
  // Hourly Scheduler state
  const [jobsList, setJobsList] = useState<any[]>([]);
  const [jobRuns, setJobRuns] = useState<any[]>([]);
  const [jobsSummary, setJobsSummary] = useState<any>(null);
  const [jobNotice, setJobNotice] = useState<string | null>(null);
  const [runningJobKey, setRunningJobKey] = useState<string | null>(null);
  const [runningAllJobs, setRunningAllJobs] = useState(false);
  const [goRuntime, setGoRuntime] = useState<any>(null);
  const [schedulerCountdown, setSchedulerCountdown] = useState(15);

  const loadJobs = useCallback(async (silent = false) => {
    try {
      setError(null);
      if (!silent) setLoading(true);
      try {
        const [jobsRes, goRes] = await Promise.all([
          analyticsFetch("/api/analytics/jobs"),
          analyticsFetch("/api/analytics/go-runtime"),
        ]);
        if (jobsRes.ok) {
          const d = await jobsRes.json();
          setJobsList(Array.isArray(d.jobs) ? d.jobs : []);
          setJobRuns(Array.isArray(d.runs) ? d.runs : []);
          setJobsSummary(d.summary || null);
        }
        if (goRes.ok) {
          setGoRuntime(await goRes.json());
        }
        setSchedulerCountdown(15);
      } finally {
        if (!silent) setLoading(false);
      }
    } catch (failure: any) {
      if (failure?.name !== "AbortError")
        setError(failure?.message || "Não foi possível concluir a operação.");
    }
  }, []);

  const handleRunAllJobs = async () => {
    try {
      setJobNotice(null);
      setRunningAllJobs(true);
      try {
        const res = await analyticsFetch("/api/analytics/jobs/run-all", {
          method: "POST",
          body: JSON.stringify({}),
        });
        const d = await res.json().catch(() => ({}));
        if (!res.ok) {
          setJobNotice(
            d?.message || "Não foi possível disparar todas as rotinas.",
          );
          return;
        }
        setJobNotice(
          `Execução completa: ${d.executed ?? "—"} rotina(s) executada(s), ${d.failed ?? "—"} falha(s).`,
        );
        await loadJobs(true);
      } finally {
        setRunningAllJobs(false);
      }
    } catch (failure: any) {
      if (failure?.name !== "AbortError")
        setError(failure?.message || "Não foi possível concluir a operação.");
    }
  };

  const handleRunJobNow = async (jobKey: string) => {
    try {
      setJobNotice(null);
      setRunningJobKey(jobKey);
      try {
        const res = await analyticsFetch(
          `/api/analytics/jobs/${encodeURIComponent(jobKey)}/run`,
          {
            method: "POST",
            body: JSON.stringify({}),
          },
        );
        const d = await res.json().catch(() => ({}));
        if (!res.ok) {
          setJobNotice(d?.message || "Não foi possível executar a rotina.");
          return;
        }
        setJobNotice(
          `Rotina "${jobKey}" executada (${d.run?.status}): ${d.run?.summary}`,
        );
        await loadJobs();
      } finally {
        setRunningJobKey(null);
      }
    } catch (failure: any) {
      if (failure?.name !== "AbortError")
        setError(failure?.message || "Não foi possível concluir a operação.");
    }
  };

  const handleUpdateJob = async (
    jobKey: string,
    patch: { enabled?: boolean; interval_minutes?: number },
  ) => {
    try {
      setJobNotice(null);
      const res = await analyticsFetch(
        `/api/analytics/jobs/${encodeURIComponent(jobKey)}`,
        {
          method: "PATCH",
          body: JSON.stringify(patch),
        },
      );
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        setJobNotice(d?.message || "Não foi possível atualizar a rotina.");
        return;
      }
      setJobNotice(`Configuração da rotina "${jobKey}" atualizada.`);
      await loadJobs();
    } catch (failure: any) {
      if (failure?.name !== "AbortError")
        setError(failure?.message || "Não foi possível concluir a operação.");
    }
  };

  useEffect(() => {
    void loadJobs();
  }, [loadJobs]);
  useEffect(() => {
    const poll = setInterval(() => void loadJobs(true), 15000);
    const tick = setInterval(
      () => setSchedulerCountdown((n) => (n <= 1 ? 15 : n - 1)),
      1000,
    );
    return () => {
      clearInterval(poll);
      clearInterval(tick);
    };
  }, [loadJobs]);
  return (
    <AdminPage
      title="Automação"
      loading={loading}
      error={error}
      onRefresh={() => void loadJobs()}
    >
      <div className="space-y-4 text-xs">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div className="bg-white border border-[#E1EAE6] rounded-lg p-3">
            <div className="text-[#4A6560]">Rotinas Configuradas</div>
            <div className="text-lg font-bold text-[#0D2925] mt-1">
              {jobsSummary?.total ?? "—"}
            </div>
          </div>
          <div className="bg-white border border-[#E1EAE6] rounded-lg p-3">
            <div className="text-[#4A6560]">Rotinas Ativas (Auto)</div>
            <div className="text-lg font-bold text-emerald-700 mt-1">
              {jobsSummary?.active ?? "—"}
            </div>
          </div>
          <div className="bg-white border border-[#E1EAE6] rounded-lg p-3">
            <div className="text-[#4A6560]">Falhas na Última Execução</div>
            <div className="text-lg font-bold text-[#0D2925] mt-1">
              {jobsSummary?.failedLast ?? "—"}
            </div>
          </div>
          <div className="bg-white border border-[#E1EAE6] rounded-lg p-3">
            <div className="text-[#4A6560]">Próximo Disparo Automático</div>
            <div className="text-sm font-bold text-[#0D2925] mt-1 font-mono">
              {jobsSummary?.nextRunAt
                ? operationalDate(jobsSummary.nextRunAt)
                : "-"}
            </div>
          </div>
        </div>

        {jobNotice && (
          <div className="bg-emerald-50 border border-emerald-200 text-[#0E3A34] rounded-lg px-4 py-2.5 font-medium">
            {jobNotice}
          </div>
        )}

        <div className="bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#0D2925]">
                Agenda Operacional Contínua (Hora a Hora / Diária)
              </h3>
              <p className="text-[11px] text-[#4A6560]">
                Consulta automática a cada 15s (próximo refresh em{" "}
                {schedulerCountdown}s).
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void loadJobs(false)}
                className="px-2.5 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3] font-semibold inline-flex items-center gap-1"
              >
                <RefreshCw className="w-3 h-3" aria-hidden="true" />
                <span>Atualizar</span>
              </button>
              <button
                type="button"
                disabled={runningAllJobs}
                onClick={() => void handleRunAllJobs()}
                className="px-3 py-1.5 bg-[#14574B] text-white rounded font-semibold inline-flex items-center gap-1 disabled:opacity-50"
              >
                <Play className="w-3 h-3" aria-hidden="true" />
                <span>
                  {runningAllJobs
                    ? "Executando Todas..."
                    : "Executar Todas Agora"}
                </span>
              </button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-[#E1EAE6] text-left text-[#4A6560]">
                  <th className="py-2">Rotina</th>
                  <th className="py-2">Frequência</th>
                  <th className="py-2">Status</th>
                  <th className="py-2">Último Resumo</th>
                  <th className="py-2">Ações</th>
                </tr>
              </thead>
              <tbody>
                {jobsList.map((job) => (
                  <tr
                    key={job.job_key}
                    className="border-b border-[#F1F5F3] align-top"
                  >
                    <td className="py-2 pr-3">
                      <div className="font-bold text-[#0D2925]">{job.name}</div>
                      <div className="text-[#4A6560]">{job.description}</div>
                      <div className="text-[11px] font-mono text-[#4A6560] mt-0.5">
                        Chave: {job.job_key} · Próx:{" "}
                        {operationalDate(job.next_run_at)}
                      </div>
                    </td>
                    <td className="py-2 pr-3">
                      <select
                        aria-label={`Frequência de ${job.name}`}
                        value={job.interval_minutes}
                        onChange={(e) =>
                          void handleUpdateJob(job.job_key, {
                            interval_minutes: Number(e.target.value),
                          })
                        }
                        className="px-2 py-1 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
                      >
                        <option value={15}>A cada 15 min</option>
                        <option value={30}>A cada 30 min</option>
                        <option value={60}>Hora a hora (60 min)</option>
                        <option value={360}>A cada 6 horas</option>
                        <option value={1440}>Diária (24 horas)</option>
                      </select>
                    </td>
                    <td className="py-2 pr-3">
                      <span
                        className={`px-2 py-0.5 rounded font-semibold ${
                          !job.enabled
                            ? "bg-gray-100 text-gray-700"
                            : job.last_status === "SUCCESS"
                              ? "bg-emerald-100 text-emerald-900"
                              : job.last_status === "FAILED"
                                ? "bg-red-100 text-red-900"
                                : "bg-amber-100 text-amber-900"
                        }`}
                      >
                        {job.enabled ? job.last_status : "PAUSADA"}
                      </span>
                      {job.last_duration_ms ? (
                        <div className="text-[11px] font-mono text-[#4A6560] mt-0.5">
                          {job.last_duration_ms}ms
                        </div>
                      ) : null}
                    </td>
                    <td className="py-2 pr-3 text-[#0D2925]">
                      {job.last_summary || "-"}
                    </td>
                    <td className="py-2">
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          disabled={runningJobKey === job.job_key}
                          onClick={() => void handleRunJobNow(job.job_key)}
                          className="px-2.5 py-1 bg-[#14574B] text-white rounded font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                        >
                          <Play className="w-3 h-3" aria-hidden="true" />
                          <span>
                            {runningJobKey === job.job_key
                              ? "Executando..."
                              : "Executar Agora"}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void handleUpdateJob(job.job_key, {
                              enabled: !job.enabled,
                            })
                          }
                          className="px-2.5 py-1 border border-[#E1EAE6] rounded bg-white hover:bg-[#F1F5F3]"
                        >
                          {job.enabled ? "Pausar" : "Ativar"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#0D2925]">
                Motor Go de Alto Desempenho & Observabilidade (p50 / p95 / p99)
              </h3>
              <p className="text-[11px] text-[#4A6560]">
                Pipeline concorrente em Go (`services/analytics-go`) com
                assinatura HMAC, backpressure, SSE e worker periódico.
              </p>
            </div>
            <span
              className={`px-2 py-0.5 rounded font-semibold ${
                goRuntime?.available
                  ? "bg-emerald-100 text-emerald-900"
                  : "bg-amber-100 text-amber-900"
              }`}
            >
              {goRuntime?.available ? "GO ONLINE" : "GO INDISPONÍVEL"}
            </span>
          </div>

          {goRuntime?.available && goRuntime.metrics ? (
            <div className="grid grid-cols-2 md:grid-cols-6 gap-2.5">
              <div className="bg-[#F1F5F3] rounded-md p-2.5">
                <div className="text-[#4A6560]">RPS (10s)</div>
                <div className="font-bold text-sm text-[#0D2925]">
                  {goRuntime.metrics.rps ?? "—"}/s
                </div>
              </div>
              <div className="bg-[#F1F5F3] rounded-md p-2.5">
                <div className="text-[#4A6560]">Latência p50 / p95 / p99</div>
                <div className="font-bold text-sm text-[#0D2925] font-mono">
                  {goRuntime.metrics.p50_ms ?? "—"} /{" "}
                  {goRuntime.metrics.p95_ms ?? "—"} /{" "}
                  {goRuntime.metrics.p99_ms ?? "—"}ms
                </div>
              </div>
              <div className="bg-[#F1F5F3] rounded-md p-2.5">
                <div className="text-[#4A6560]">Eventos / Dedupe / Drop</div>
                <div className="font-bold text-sm text-[#0D2925] font-mono">
                  {goRuntime.metrics.events_processed ?? "—"} /{" "}
                  {goRuntime.metrics.events_deduped ?? "—"} /{" "}
                  {goRuntime.metrics.events_dropped ?? "—"}
                </div>
              </div>
              <div className="bg-[#F1F5F3] rounded-md p-2.5">
                <div className="text-[#4A6560]">Fila (Depth / Cap)</div>
                <div className="font-bold text-sm text-[#0D2925] font-mono">
                  {goRuntime.metrics.queue_depth ?? "—"} /{" "}
                  {goRuntime.metrics.queue_capacity ?? "—"}
                </div>
              </div>
              <div className="bg-[#F1F5F3] rounded-md p-2.5">
                <div className="text-[#4A6560]">Goroutines / Heap</div>
                <div className="font-bold text-sm text-[#0D2925] font-mono">
                  {goRuntime.metrics.goroutines ?? "—"} ·{" "}
                  {goRuntime.metrics.heap_alloc_mb ?? "—"}MB
                </div>
              </div>
              <div className="bg-[#F1F5F3] rounded-md p-2.5">
                <div className="text-[#4A6560]">Taxa de Erro / SSE</div>
                <div className="font-bold text-sm text-[#0D2925] font-mono">
                  {goRuntime.metrics.error_rate_pct ?? "—"}% ·{" "}
                  {goRuntime.metrics.active_sse_clients ?? "—"} SSE
                </div>
              </div>
            </div>
          ) : (
            <p className="text-[#4A6560]">
              Métricas do serviço Go indisponíveis. Consulte Diagnóstico e Saúde
              para os demais recursos operacionais.
            </p>
          )}
        </div>

        <div className="bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-2">
          <h3 className="text-sm font-bold text-[#0D2925]">
            Histórico Auditável de Execuções ({jobRuns.length})
          </h3>
          {jobRuns.length === 0 ? (
            <p className="text-[#4A6560]">Nenhuma execução registrada ainda.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-[#E1EAE6] text-left text-[#4A6560]">
                    <th className="py-1.5">Início</th>
                    <th className="py-1.5">Rotina</th>
                    <th className="py-1.5">Origem</th>
                    <th className="py-1.5">Duração</th>
                    <th className="py-1.5">Status</th>
                    <th className="py-1.5">Resumo</th>
                  </tr>
                </thead>
                <tbody>
                  {jobRuns.map((r) => (
                    <tr key={r.run_id} className="border-b border-[#F1F5F3]">
                      <td className="py-1.5 font-mono text-[11px]">
                        {operationalDate(r.started_at)}
                      </td>
                      <td className="py-1.5 font-mono font-semibold">
                        {r.job_key}
                      </td>
                      <td className="py-1.5">{r.trigger_mode}</td>
                      <td className="py-1.5 font-mono">{r.duration_ms}ms</td>
                      <td className="py-1.5">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[11px] font-semibold ${
                            r.status === "SUCCESS"
                              ? "bg-emerald-100 text-emerald-900"
                              : "bg-red-100 text-red-900"
                          }`}
                        >
                          {r.status}
                        </span>
                      </td>
                      <td className="py-1.5 text-[#0D2925]">{r.summary}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </AdminPage>
  );
}
