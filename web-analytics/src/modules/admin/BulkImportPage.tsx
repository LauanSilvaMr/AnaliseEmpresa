import { useState } from "react";

import { useAdminFetch, AdminPage, type AdminPageProps } from "./shared";
import { parseCsvRows } from "./csv";

export default function BulkImportPage(_props: AdminPageProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const analyticsFetch = useAdminFetch(setError);
  // Bulk import state
  const [csvText, setCsvText] = useState("");
  const [bulkReport, setBulkReport] = useState<any>(null);
  const [bulkNotice, setBulkNotice] = useState<string | null>(null);

  const handleBulkRun = async (importNow: boolean) => {
    try {
      setBulkNotice(null);
      setBulkReport(null);
      const rows = parseCsvRows(csvText);
      if (!rows.length) {
        setBulkNotice("Cole ou carregue ao menos 1 linha CSV.");
        return;
      }
      setLoading(true);
      try {
        const res = await analyticsFetch(
          importNow
            ? "/api/startups/bulk-import"
            : "/api/startups/bulk-validate",
          {
            method: "POST",
            headers: { "Idempotency-Key": crypto.randomUUID() },
            body: JSON.stringify({ rows }),
          },
        );
        const d = await res.json().catch(() => ({}));
        if (!res.ok) {
          setBulkNotice(
            d?.detail || d?.message || "Falha no processamento em lote.",
          );
          return;
        }
        setBulkReport(d);
        setBulkNotice(
          importNow
            ? `Importação concluída: ${d.createdCount} criada(s), ${d.invalidCount} rejeitada(s).`
            : `Pré-validação concluída: ${d.validCount} válida(s), ${d.invalidCount} com pendência.`,
        );
      } finally {
        setLoading(false);
      }
    } catch (failure: any) {
      if (failure?.name !== "AbortError")
        setError(failure?.message || "Não foi possível concluir a operação.");
    }
  };

  return (
    <AdminPage title="Importação em Lote" loading={loading} error={error}>
      <div className="bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[#0D2925]">
            Importação em Lote de Startups (CSV · até 50 linhas)
          </h3>
          <span className="text-[#4A6560]">
            Colunas:
            Nome;Setor;Cidade;TipoDoc;Documento;Responsavel;Email;Estagio
          </span>
        </div>
        <label className="block space-y-1">
          <span className="font-semibold">
            Arquivo CSV em UTF-8 (até 1 MiB)
          </span>
          <input
            type="file"
            accept=".csv,text/csv"
            disabled={loading}
            onChange={async (event) => {
              const file = event.currentTarget.files?.[0];
              if (!file) return;
              setError(null);
              setBulkReport(null);
              setBulkNotice(null);
              try {
                if (!/\.csv$/i.test(file.name) || file.size > 1024 * 1024)
                  throw new Error("Selecione um arquivo CSV de até 1 MiB.");
                const text = new TextDecoder("utf-8", { fatal: true }).decode(
                  await file.arrayBuffer(),
                );
                parseCsvRows(text);
                setCsvText(text);
              } catch (failure: any) {
                setError(failure.message || "Arquivo CSV inválido.");
              }
            }}
          />
        </label>
        <label className="block space-y-1">
          <span className="font-semibold">
            Conteúdo CSV para validar ou importar
          </span>
          <textarea
            placeholder="Nome;Setor;Cidade;TipoDoc;Documento;Responsavel;Email;Estagio"
            rows={6}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            className="w-full font-mono p-2.5 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
          />
        </label>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleBulkRun(false)}
            className="px-3 py-1.5 border border-[#14574B] text-[#14574B] bg-white rounded font-semibold"
          >
            Pré-validar linhas
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleBulkRun(true)}
            className="px-3 py-1.5 bg-[#14574B] text-white rounded font-semibold"
          >
            Importar válidas para Triagem
          </button>
        </div>
        {bulkNotice && (
          <div className="p-2 rounded bg-[#F1F5F3] font-semibold text-[#14574B]">
            {bulkNotice}
          </div>
        )}
        {bulkReport?.items && (
          <div className="space-y-1 max-h-64 overflow-y-auto">
            {bulkReport.items.map((it: any) => (
              <div
                key={it.index}
                className={`px-2.5 py-1.5 rounded border ${it.valid ? "border-emerald-200 bg-emerald-50/40" : "border-red-200 bg-red-50/40"}`}
              >
                <strong>
                  #{it.index} {it.name}
                </strong>
                :{" "}
                {it.created
                  ? "Importada ✓"
                  : it.valid
                    ? "Válida para importação ✓"
                    : it.errors.join(" · ")}
              </div>
            ))}
          </div>
        )}
      </div>
    </AdminPage>
  );
}
