import { useState } from "react";

import {
  canAdminAction,
  AdminPage,
  Panel,
  Notice,
  Field,
  Facts,
  inputClass,
  buttonClass,
  adminRequest,
  reauthenticate,
  useResource,
  type AdminPageProps,
} from "./shared";
import RegistrationMetrics from "./RegistrationMetrics";
function IntegrationsArea({
  revision,
  session,
}: {
  revision: number;
  session: any;
}) {
  const resource = useResource("/api/environment/integrations", revision);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [password, setPassword] = useState(""),
    [lookup, setLookup] = useState<Record<string, string>>({}),
    [result, setResult] = useState<any>(null);
  async function toggle(item: any) {
    if (busy || !canAdminAction(session, "superadmin.manage")) return;
    setBusy(true);
    setError("");
    const secret = password;
    setPassword("");
    try {
      await reauthenticate(secret);
      await adminRequest("/api/environment/integrations", {
        id: item.id,
        revision: resource.data.management.revision,
        enabled: !resource.data.management.enabled[item.id],
      });
      resource.reload();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function consult(id: string) {
    if (!canAdminAction(session, "registry.lookup")) return;
    setBusy(true);
    setError("");
    try {
      setResult(
        await adminRequest("/api/registry/" + id, {
          [id === "cnpj" ? "document" : id === "cep" ? "cep" : "query"]:
            lookup[id] || "",
        }),
      );
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Panel title="APIs e integrações">
      <Notice {...resource} />
      <Notice error={error} />
      {canAdminAction(session, "superadmin.manage") && (
        <Field label="Senha para alterar integrações">
          <input
            type="password"
            autoComplete="current-password"
            className={inputClass}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>
      )}
      {resource.data?.items
        ?.filter((i: any) => ["cnpj", "cep", "search"].includes(i.id))
        .map((item: any) => (
          <article key={item.id} className="rounded border p-3 space-y-2">
            <h4 className="font-semibold">{item.name}</h4>
            <p>{item.purpose}</p>
            <p>
              {resource.data.management?.enabled[item.id] ? "Ativa" : "Pausada"}{" "}
              · {item.status} · {item.requests ?? 0} consultas ·{" "}
              {item.failures ?? 0} falhas
            </p>
            {canAdminAction(session, "superadmin.manage") && (
              <button
                type="button"
                className={buttonClass}
                disabled={busy || !password}
                onClick={() => void toggle(item)}
              >
                {resource.data.management?.enabled[item.id]
                  ? "Pausar"
                  : "Ativar"}{" "}
                {item.name}
              </button>
            )}
            {canAdminAction(session, "registry.lookup") &&
              resource.data.management?.enabled[item.id] && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void consult(item.id);
                  }}
                  className="flex flex-wrap gap-2"
                >
                  <Field
                    label={
                      item.id === "cnpj"
                        ? "CNPJ"
                        : item.id === "cep"
                          ? "CEP"
                          : "Nome empresarial"
                    }
                  >
                    <input
                      className={inputClass}
                      value={lookup[item.id] || ""}
                      onChange={(e) =>
                        setLookup((v) => ({ ...v, [item.id]: e.target.value }))
                      }
                      required
                    />
                  </Field>
                  <button className={buttonClass} disabled={busy}>
                    Consultar {item.name}
                  </button>
                </form>
              )}
          </article>
        ))}
      {result && <Facts value={result} />}
      {["environment.read", "account.read", "superadmin.manage"].every(
        (action) => canAdminAction(session, action),
      ) && <RegistrationMetrics />}
      <h4 className="font-semibold">Fila e worker de e-mail</h4>
      <Facts value={resource.data?.management?.delivery} />
      <h4 className="font-semibold">Configuração do provedor</h4>
      <Facts value={resource.data?.items?.find((i: any) => i.id === "email")} />
    </Panel>
  );
}

export default function IntegrationsPage(props: AdminPageProps) {
  const [revision, setRevision] = useState(0);
  return (
    <AdminPage
      title="APIs e Integrações"
      onRefresh={() => setRevision((n) => n + 1)}
    >
      <IntegrationsArea revision={revision} session={props.session} />
    </AdminPage>
  );
}
