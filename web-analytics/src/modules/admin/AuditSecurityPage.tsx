import { useMemo, useState } from "react";
import {
  auditEventLabel,
  filterAuditEvents,
  type AuditFilters,
} from "./audit-model";
import {
  AdminPage,
  Panel,
  Field,
  Facts,
  inputClass,
  operationalDate,
  useResource,
  type AdminPageProps,
} from "./shared";

export default function AuditSecurityPage(_props: AdminPageProps) {
  const resource = useResource("/api/audit-events");
  const [filters, setFilters] = useState<AuditFilters>({
    user: "",
    event: "",
    source: "",
    since: "",
    until: "",
  });
  const items = resource.data?.items || [];
  const filtered = useMemo(
    () => filterAuditEvents(items, filters),
    [items, filters],
  );
  const events = [
    ...new Set<string>(items.map((item: any) => item.action).filter(Boolean)),
  ].sort();
  const update = (key: keyof AuditFilters, value: string) =>
    setFilters((current) => ({ ...current, [key]: value }));
  return (
    <AdminPage
      title="Auditoria e Segurança"
      loading={resource.loading}
      error={resource.error}
      onRefresh={resource.reload}
    >
      <Panel title="Histórico de auditoria">
        <p className="text-sm">
          Filtro local dos registros recebidos: até 100 eventos operacionais e
          100 de segurança recentes. Este lote não representa todo o histórico.
          Datas em America/Fortaleza.
        </p>
        <form
          className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5"
          onSubmit={(event) => event.preventDefault()}
        >
          <Field label="Usuário ou identificador">
            <input
              className={inputClass}
              type="search"
              value={filters.user}
              onChange={(event) => update("user", event.target.value)}
            />
          </Field>
          <Field label="Evento">
            <select
              className={inputClass}
              value={filters.event}
              onChange={(event) => update("event", event.target.value)}
            >
              <option value="">Todos os eventos</option>
              {events.map((code) => (
                <option key={code} value={code}>
                  {auditEventLabel(code)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Origem">
            <select
              className={inputClass}
              value={filters.source}
              onChange={(event) => update("source", event.target.value)}
            >
              <option value="">Todas</option>
              <option value="OPERATIONAL">Operacional</option>
              <option value="SECURITY">Segurança</option>
            </select>
          </Field>
          <Field label="Desde">
            <input
              className={inputClass}
              type="date"
              value={filters.since}
              onChange={(event) => update("since", event.target.value)}
            />
          </Field>
          <Field label="Até">
            <input
              className={inputClass}
              type="date"
              value={filters.until}
              min={filters.since || undefined}
              onChange={(event) => update("until", event.target.value)}
            />
          </Field>
        </form>
        {resource.data && (
          <p className="text-sm" role="status">
            {filtered.length} de {items.length} registros recebidos.
          </p>
        )}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr>
                {["Evento", "Usuário", "Ocorrido em", "Origem", "Detalhes"].map(
                  (label) => (
                    <th key={label} className="p-2">
                      {label}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {filtered.map((item: any, index: number) => (
                <tr
                  className="border-t align-top"
                  key={item.id || item.request_id || index}
                >
                  <td className="p-2">
                    <strong>{auditEventLabel(item.action)}</strong>
                    <code className="block text-xs">{item.action}</code>
                    <span className="break-all">{item.target}</span>
                  </td>
                  <td className="p-2">
                    {item.actor_name || item.actor_id || "Não informado"}
                  </td>
                  <td className="p-2">{operationalDate(item.created_at)}</td>
                  <td className="p-2">
                    {item.source === "SECURITY"
                      ? "Segurança"
                      : item.source === "OPERATIONAL"
                        ? "Operacional"
                        : item.source || "Não informada"}
                  </td>
                  <td className="p-2">
                    <details>
                      <summary>Examinar evento</summary>
                      <Facts value={item} />
                    </details>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!resource.loading && !resource.error && !filtered.length && (
          <p>Nenhum registro corresponde aos filtros deste lote.</p>
        )}
      </Panel>
    </AdminPage>
  );
}
