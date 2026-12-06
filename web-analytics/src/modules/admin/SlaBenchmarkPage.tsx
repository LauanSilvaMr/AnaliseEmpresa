import { useCallback, useEffect, useState } from "react";

import { useAdminFetch, AdminPage, type AdminPageProps } from "./shared";

export default function SlaBenchmarkPage(_props: AdminPageProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const analyticsFetch = useAdminFetch(setError);
  // SLA & Benchmark state
  const [slaSummary, setSlaSummary] = useState<any>(null);

  const loadSla = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      try {
        const res = await analyticsFetch("/api/analytics/sla-summary");
        if (res.ok) setSlaSummary(await res.json());
        else
          setError("Não foi possível calcular o painel de SLA e benchmarking.");
      } finally {
        setLoading(false);
      }
    } catch (failure: any) {
      if (failure?.name !== "AbortError")
        setError(failure?.message || "Não foi possível concluir a operação.");
    }
  }, []);

  useEffect(() => {
    void loadSla();
  }, [loadSla]);
  return (
    <AdminPage
      title="SLA e Benchmarking"
      loading={loading}
      error={error}
      onRefresh={() => void loadSla()}
    >
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
        <div className="bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#0D2925]">
              Gargalos Operacionais (SLA ≥ 7 dias)
            </h3>
            <span className="px-2 py-0.5 rounded bg-[#F1F5F3] font-semibold">
              Acima SLA: {slaSummary?.over_sla_count ?? "—"}
            </span>
          </div>
          {(slaSummary?.bottlenecks || []).length === 0 ? (
            <p className="text-[#4A6560]">
              Nenhum gargalo retornado no lote consultado, limitado a 30
              registros.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E1EAE6] text-[#4A6560]">
                    <th className="py-1.5 pr-2">Startup</th>
                    <th className="py-1.5 pr-2">Etapa</th>
                    <th className="py-1.5 pr-2">Responsável</th>
                    <th className="py-1.5">Dias</th>
                  </tr>
                </thead>
                <tbody>
                  {(slaSummary?.bottlenecks || []).map((b: any) => (
                    <tr key={b.id} className="border-b border-[#F1F5F3]">
                      <td className="py-1.5 pr-2 font-medium">{b.name}</td>
                      <td className="py-1.5 pr-2">{b.state}</td>
                      <td className="py-1.5 pr-2">{b.assigned_to}</td>
                      <td
                        className={`py-1.5 font-mono font-bold ${Number(b.days_in_state) >= 7 ? "text-red-700" : "text-[#14574B]"}`}
                      >
                        {b.days_in_state}d
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-3">
          <h3 className="text-sm font-bold text-[#0D2925]">
            Benchmarking Agregado por Setor (DISEC + Filho)
          </h3>
          <div className="space-y-2">
            <div className="font-semibold text-[#4A6560]">Carteira DISEC</div>
            {(slaSummary?.sector_benchmark || []).length === 0 ? (
              <p className="text-[#4A6560]">
                {slaSummary
                  ? "Nenhum registro setorial retornado pela consulta."
                  : "Dados setoriais indisponíveis."}
              </p>
            ) : (
              <ul className="space-y-1">
                {(slaSummary?.sector_benchmark || []).map((s: any) => (
                  <li
                    key={s.sector}
                    className="flex justify-between bg-[#F1F5F3] px-2.5 py-1.5 rounded"
                  >
                    <span>
                      {s.sector} ({s.total_startups} startups)
                    </span>
                    <span className="font-mono font-semibold">
                      {s.avg_score != null
                        ? `Média ${s.avg_score}`
                        : "Sem nota"}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <div className="font-semibold text-[#4A6560] pt-2">
              Diagnósticos Públicos (Sistema Filho)
            </div>
            {(slaSummary?.child_sector_benchmark || []).length === 0 ? (
              <p className="text-[#4A6560]">
                Sem dados de diagnósticos agregados disponíveis nesta resposta.
              </p>
            ) : (
              <ul className="space-y-1">
                {(slaSummary?.child_sector_benchmark || []).map((c: any) => (
                  <li
                    key={c.sector}
                    className="flex justify-between bg-[#F1F5F3] px-2.5 py-1.5 rounded"
                  >
                    <span>
                      {c.sector} ({c.total_diagnostics} diag.)
                    </span>
                    <span className="font-mono font-semibold">
                      {c.avg_percent != null
                        ? `${c.avg_percent}%`
                        : "Incompleto"}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </AdminPage>
  );
}
