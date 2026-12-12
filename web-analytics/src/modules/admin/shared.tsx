import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { analyticsFetch } from "../../utils/apiClient";
// Each independent page owns its in-flight requests, including refresh and mutations.
// Leaving a route aborts transport; it does not imply that a submitted server action was undone.
export function useAdminFetch(onError: (message: string) => void) {
  // The lifetime signal remains attached after fetch resolves its headers: it also
  // cancels response bodies and rejects follow-up refreshes from late callbacks.
  const lifetime = useRef(new AbortController());
  useEffect(() => {
    // React Strict Mode replays effect setup after its initial cleanup.
    if (lifetime.current.signal.aborted)
      lifetime.current = new AbortController();
    const controller = lifetime.current;
    return () => controller.abort();
  }, []);
  return useCallback(
    async (path: string, init: RequestInit = {}) => {
      const signal = init.signal
        ? AbortSignal.any([lifetime.current.signal, init.signal])
        : lifetime.current.signal;
      signal.throwIfAborted();
      const response = await analyticsFetch(path, { ...init, signal });
      if (!response.ok) {
        const data = await response
          .clone()
          .json()
          .catch(() => null);
        if (!signal.aborted)
          onError(
            data?.detail ||
              data?.message ||
              "Não foi possível consultar ou atualizar os dados autorizados.",
          );
      }
      return response;
    },
    [onError],
  );
}

export const isSensitiveKey = (key: string) =>
  /password|passwd|senha|secret|ciphertext|token|verification.?code|authorization|api.?key|private.?key|credential/i.test(
    key,
  );
export function diagnosticJson(value: unknown) {
  return JSON.stringify(
    value,
    (key, item) => (isSensitiveKey(key) ? undefined : item),
    2,
  );
}
export function operationalDate(value: unknown) {
  if (!value) return "Não informado";
  const date = new Date(String(value));
  return Number.isNaN(date.getTime())
    ? "Data indisponível"
    : date.toLocaleString("pt-BR", { timeZone: "America/Fortaleza" });
}

export interface AdminPageProps {
  session?: any;
  reportCompanyId?: string | null;
  mailboxRequestId?: string | null;
  onClearReportCompany?: () => void;
}
export function canAdminAction(session: any, action: string) {
  return (
    session?.activeContext?.type === "INTERNAL" &&
    Array.isArray(session.capabilities) &&
    session.capabilities.some(
      (capability: any) =>
        capability.action === action &&
        capability.context === "INTERNAL" &&
        capability.scope?.type === "GLOBAL",
    )
  );
}
export const inputClass = "w-full rounded border border-[#D5E2DD] p-2 text-sm";
export const buttonClass =
  "rounded bg-[#14574B] px-3 py-2 text-sm font-semibold text-white disabled:opacity-50";

export async function adminRequest(
  path: string,
  body?: unknown,
  signal?: AbortSignal,
): Promise<any> {
  const res = await analyticsFetch(
    path,
    body === undefined
      ? { signal }
      : {
          method: "POST",
          headers: { "Idempotency-Key": crypto.randomUUID() },
          body: JSON.stringify(body),
          signal,
        },
  );
  const data = await res.json().catch(() => null);
  if (!res.ok || data === null)
    throw Object.assign(
      new Error(
        data?.detail ||
          data?.message ||
          "Não foi possível concluir a operação.",
      ),
      { status: res.status, code: data?.code },
    );
  return data;
}

export async function reauthenticate(password: string) {
  try {
    await adminRequest("/api/auth/reauthenticate", { password });
  } catch (error: any) {
    if (error.code !== "MFA_REAUTH_REQUIRED") throw error;
    const { completeMfa } =
      await import("../../../../frontend/src/access/mfa-dialog.js");
    await completeMfa(
      (path: string, options: any = {}) => adminRequest(path, options.body),
      { password },
    );
    await adminRequest("/api/auth/reauthenticate", { password });
  }
}

export function useResource(path: string, revision = 0) {
  const [data, setData] = useState<any>(null),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true),
    [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    setData(null);
    adminRequest(path, undefined, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setData(value);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [path, revision, refresh]);
  return { data, error, loading, reload: () => setRefresh((n) => n + 1) };
}

export function Panel({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-lg border border-[#E1EAE6] bg-white p-4 space-y-4">
      <h3 className="text-lg font-bold text-[#0D2925]">{title}</h3>
      {children}
    </section>
  );
}
export function Notice({
  error,
  loading,
}: {
  error?: string;
  loading?: boolean;
}) {
  return error ? (
    <p role="alert" className="text-red-800">
      {error}
    </p>
  ) : loading ? (
    <p role="status">Consultando dados autorizados…</p>
  ) : null;
}
export function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="grid gap-1 text-sm">
      <span>{label}</span>
      {children}
    </label>
  );
}

// Operational responses contain already-sanitized server diagnostics. Unknown values
// remain explicit; this renderer neither estimates nor invents infrastructure metrics.
export function Facts({ value }: { value: any }) {
  if (value === null || value === undefined) return <span>Sem dados</span>;
  if (typeof value !== "object")
    return (
      <span className="break-words">
        {typeof value === "boolean" ? (value ? "Sim" : "Não") : String(value)}
      </span>
    );
  if (Array.isArray(value))
    return value.length ? (
      <div className="space-y-2">
        {value.map((item, i) => (
          <div
            key={item?.id || item?.event_id || i}
            className="rounded border p-2"
          >
            <Facts value={item} />
          </div>
        ))}
      </div>
    ) : (
      <p>Nenhum registro.</p>
    );
  return (
    <dl className="grid gap-2 sm:grid-cols-2">
      {Object.entries(value)
        .filter(([key]) => !isSensitiveKey(key))
        .map(([key, item]) => (
          <div key={key} className="min-w-0 rounded bg-[#F1F5F3] p-2">
            <dt className="text-xs font-semibold text-[#4A6560]">
              {key.replaceAll("_", " ")}
            </dt>
            <dd className="mt-1 text-sm">
              <Facts value={item} />
            </dd>
          </div>
        ))}
    </dl>
  );
}

export function AdminPage({
  title,
  loading,
  error,
  onRefresh,
  children,
}: {
  title: string;
  loading?: boolean;
  error?: string | null;
  onRefresh?: () => void;
  children: ReactNode;
}) {
  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E1EAE6] bg-white px-4 py-3">
        <h2 className="text-lg font-bold text-[#0D2925]">{title}</h2>
        {onRefresh && (
          <button
            type="button"
            className={buttonClass}
            disabled={loading}
            onClick={onRefresh}
          >
            Atualizar
          </button>
        )}
      </header>
      <Notice error={error || undefined} loading={loading} />
      {children}
    </div>
  );
}
