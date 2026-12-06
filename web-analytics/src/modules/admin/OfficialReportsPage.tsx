import { useEffect, useState } from "react";
import { withAccountParam } from "../../utils/apiClient";
import {
  operationalDate,
  AdminPage,
  Panel,
  Notice,
  Field,
  inputClass,
  buttonClass,
  useResource,
  type AdminPageProps,
} from "./shared";
import { adminReportQuery } from "../../utils/admin-deep-link.mjs";
import { routes } from "../../../../frontend/src/admin/methodology-model.js";
function ReportsArea({
  revision,
  reportCompanyId,
  onClearReportCompany,
}: {
  revision: number;
  reportCompanyId?: string | null;
  onClearReportCompany?: () => void;
}) {
  const [filters, setFilters] = useState<Record<string, string>>({
    q: "",
    method: "",
    status: "",
    route: "",
    mode: "current",
    since: "",
    until: "",
  });
  const [query, setQuery] = useState(() =>
    adminReportQuery({}, reportCompanyId),
  );
  useEffect(() => {
    setQuery(adminReportQuery(filters, reportCompanyId));
  }, [reportCompanyId]);
  const resource = useResource(
    "/api/v2/reports" + (query ? "?" + query : ""),
    revision,
  );
  const fields = [
    ["q", "Empresa, setor ou município"],
    ["method", "Versão metodológica"],
    ["since", "Criadas a partir de"],
    ["until", "Criadas até"],
  ];
  return (
    <Panel title="Relatórios DISEC">
      {reportCompanyId && (
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm">
            Relatório individual: empresa selecionada no Ranking.
          </p>
          <button
            type="button"
            className={buttonClass}
            onClick={onClearReportCompany}
          >
            Mostrar todas as empresas
          </button>
        </div>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setQuery(adminReportQuery(filters, reportCompanyId));
        }}
        className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
      >
        {fields.map(([key, label]) => (
          <Field key={key} label={label}>
            <input
              className={inputClass}
              type={
                key === "method"
                  ? "number"
                  : ["since", "until"].includes(key)
                    ? "date"
                    : "search"
              }
              min={key === "method" ? 1 : undefined}
              value={filters[key]}
              onChange={(e) =>
                setFilters((f) => ({ ...f, [key]: e.target.value }))
              }
            />
          </Field>
        ))}
        {[
          [
            "status",
            "Situação",
            [
              "",
              "PUBLISHED",
              "OFFICIAL",
              "IN_REVIEW",
              "INCOMPLETE",
              "NOT_EVALUATED",
              "PRELIMINARY",
              "PENDING",
            ],
          ],
          ["route", "Trilha", ["", ...routes]],
          ["mode", "Exibição", ["current", "history"]],
        ].map(([key, label, options]) => (
          <Field key={String(key)} label={String(label)}>
            <select
              className={inputClass}
              value={filters[String(key)]}
              onChange={(e) =>
                setFilters((f) => ({ ...f, [String(key)]: e.target.value }))
              }
            >
              {(options as string[]).map((v) => (
                <option key={v} value={v}>
                  {v || "Todos"}
                </option>
              ))}
            </select>
          </Field>
        ))}
        <button className={buttonClass}>Aplicar filtros</button>
      </form>
      <Notice {...resource} />
      <p className="text-sm">
        Resultados de versões metodológicas diferentes não são diretamente
        comparáveis. Publicações oficiais são preservadas.
      </p>
      {resource.data && (
        <>
          <div className="flex flex-wrap gap-3 text-sm">
            <a
              href={withAccountParam(
                "/api/v2/reports/export" + (query ? "?" + query : ""),
              )}
            >
              Exportar CSV
            </a>
            <a
              href={withAccountParam(
                "/api/v2/reports/xlsx" + (query ? "?" + query : ""),
              )}
            >
              Exportar Excel (.xlsx)
            </a>
            <button type="button" onClick={() => window.print()}>
              Imprimir / salvar PDF
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr>
                  {[
                    "Empresa",
                    "Município",
                    "Setor",
                    "Versão",
                    "Situação",
                    "Nota",
                    "Trilha",
                    "Maturidade",
                    "Alinhamento",
                    "Prontidão",
                    ...(resource.data.mode === "history"
                      ? ["Avaliação", "Criada em", "Publicação", "Variação"]
                      : []),
                  ].map((v) => (
                    <th className="p-2" key={v}>
                      {v}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(resource.data.items || []).map((r: any) => (
                  <tr
                    key={r.evaluationId || r.id || r.startupId}
                    className="border-t"
                  >
                    <td className="p-2">{r.name}</td>
                    <td>{r.city}</td>
                    <td>{r.sector}</td>
                    <td>{r.methodVersion ?? "—"}</td>
                    <td>{r.resultStatus}</td>
                    <td>{r.score ?? "—"}</td>
                    <td>{r.route ?? "—"}</td>
                    <td>{r.pillars?.maturity ?? "—"}</td>
                    <td>{r.pillars?.alignment ?? "—"}</td>
                    <td>{r.pillars?.readiness ?? "—"}</td>
                    {resource.data.mode === "history" && (
                      <>
                        <td>{r.evaluationId}</td>
                        <td>
                          {r.createdAt
                            ? operationalDate(r.createdAt)
                            : "Não informado"}
                        </td>
                        <td>
                          {r.publicationAt
                            ? operationalDate(r.publicationAt)
                            : "Não publicada"}
                        </td>
                        <td>{r.scoreDelta ?? "Não comparável"}</td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!resource.data.items?.length && (
            <p>Nenhum registro corresponde aos filtros.</p>
          )}
        </>
      )}
    </Panel>
  );
}

export default function OfficialReportsPage(props: AdminPageProps) {
  const [revision, setRevision] = useState(0);
  return (
    <AdminPage
      title="Relatórios Oficiais"
      onRefresh={() => setRevision((n) => n + 1)}
    >
      <ReportsArea
        revision={revision}
        reportCompanyId={props.reportCompanyId}
        onClearReportCompany={props.onClearReportCompany}
      />
    </AdminPage>
  );
}
