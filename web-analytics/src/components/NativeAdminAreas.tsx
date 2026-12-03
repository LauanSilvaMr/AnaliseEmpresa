import { adminReportQuery } from "../utils/admin-deep-link.mjs";
import {
  useCallback,
  useEffect,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { analyticsFetch, withAccountParam } from "../utils/apiClient";
import {
  prepareMethod,
  diffMethod,
  pillars,
  routes,
} from "../../../frontend/src/admin/methodology-model.js";
import { mailboxStateCopy } from "../../../frontend/src/access/mailbox-copy.js";
import { ChildDiagnosticHub } from "./ChildDiagnosticHub";

const inputClass = "w-full rounded border border-[#D5E2DD] p-2 text-sm";
const buttonClass =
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

async function reauthenticate(password: string) {
  try {
    await adminRequest("/api/auth/reauthenticate", { password });
  } catch (error: any) {
    if (error.code !== "MFA_REAUTH_REQUIRED") throw error;
    const { completeMfa } =
      await import("../../../frontend/src/access/mfa-dialog.js");
    await completeMfa(
      (path: string, options: any = {}) => adminRequest(path, options.body),
      { password },
    );
    await adminRequest("/api/auth/reauthenticate", { password });
  }
}

function useResource(path: string, revision = 0) {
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

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-lg border border-[#E1EAE6] bg-white p-4 space-y-4">
      <h3 className="text-lg font-bold text-[#0D2925]">{title}</h3>
      {children}
    </section>
  );
}
function Notice({ error, loading }: { error?: string; loading?: boolean }) {
  return error ? (
    <p role="alert" className="text-red-800">
      {error}
    </p>
  ) : loading ? (
    <p role="status">Consultando dados autorizados…</p>
  ) : null;
}
function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="grid gap-1 text-sm">
      <span>{label}</span>
      {children}
    </label>
  );
}

// Operational responses contain already-sanitized server diagnostics. Unknown values
// remain explicit; this renderer neither estimates nor invents infrastructure metrics.
function Facts({ value }: { value: any }) {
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
            key={item.id || item.event_id || i}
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
        .filter(
          ([key]) =>
            !/password|secret|ciphertext|(^|_)token($|_)|verificationcode/i.test(
              key,
            ),
        )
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

function InstitutionArea({ revision }: { revision: number }) {
  const resource = useResource("/api/v2/institution", revision);
  const [name, setName] = useState(""),
    [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(""),
    [error, setError] = useState("");
  useEffect(() => {
    if (resource.data) {
      setName(resource.data.name || "");
      setEmail(resource.data.supportEmail || "");
    }
  }, [resource.data]);
  async function save(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    const secret = password;
    setPassword("");
    try {
      await reauthenticate(secret);
      await adminRequest("/api/v2/institution", {
        revision: resource.data.revision,
        name: name.trim(),
        supportEmail: email.trim() || null,
      });
      setNotice("Configuração institucional salva.");
      resource.reload();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Panel title="Configuração institucional">
      <Notice {...resource} />
      <Notice error={error} />
      {notice && <p role="status">{notice}</p>}
      {resource.data && (
        <form onSubmit={save} className="space-y-3">
          <p>Revisão {resource.data.revision ?? 0}</p>
          <Field label="Nome da instituição">
            <input
              className={inputClass}
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              maxLength={120}
            />
          </Field>
          <Field label="E-mail de atendimento no Portal">
            <input
              className={inputClass}
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </Field>
          <Field label="Confirme sua senha">
            <input
              className={inputClass}
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </Field>
          <button className={buttonClass} disabled={busy}>
            {busy ? "Salvando…" : "Salvar configuração"}
          </button>
        </form>
      )}
    </Panel>
  );
}

function ReportsArea({ revision, reportCompanyId, onClearReportCompany }: { revision: number; reportCompanyId?: string|null; onClearReportCompany?: ()=>void }) {
  const [filters, setFilters] = useState<Record<string, string>>({
    q: "",
    method: "",
    status: "",
    route: "",
    mode: "current",
    since: "",
    until: "",
  });
  const [query, setQuery] = useState(()=>adminReportQuery({},reportCompanyId));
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
      {reportCompanyId && <div className="flex flex-wrap items-center gap-2"><p className="text-sm">Relatório individual: empresa selecionada no Ranking.</p><button type="button" className={buttonClass} onClick={onClearReportCompany}>Mostrar todas as empresas</button></div>}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setQuery(adminReportQuery(filters,reportCompanyId));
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
                    {resource.data.mode === "history" && <>
                      <td>{r.evaluationId}</td>
                      <td>{r.createdAt ? String(r.createdAt).slice(0,10) : "Não informado"}</td>
                      <td>{r.publicationAt ? String(r.publicationAt).slice(0,10) : "Não publicada"}</td>
                      <td>{r.scoreDelta ?? "Não comparável"}</td>
                    </>}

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

function AuditArea({ revision }: { revision: number }) {
  const resource = useResource("/api/audit-events", revision);
  return (
    <Panel title="Histórico de auditoria">
      <Notice {...resource} />
      {resource.data?.items?.length
        ? resource.data.items.map((item: any) => (
            <article
              className="border-b pb-2 text-sm"
              key={item.id || item.request_id}
            >
              <strong>{item.action}</strong>
              <p>
                {[
                  item.created_at,
                  item.actor_name || item.actor_id,
                  item.target,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </article>
          ))
        : !resource.loading && <p>Nenhum registro disponível.</p>}
    </Panel>
  );
}

function HealthArea({ revision }: { revision: number }) {
  const endpoints = [
    ["Saúde operacional", "/api/environment/operations"],
    ["Segurança e PostgreSQL", "/api/environment/database"],
    ["Motor Go", "/api/analytics/go-runtime"],
    ["Comunicações institucionais", "/api/communication/operations"],
  ];
  return (
    <div className="space-y-4">
      {endpoints.map(([title, path]) => (
        <DiagnosticResource
          key={path}
          title={title}
          path={path}
          revision={revision}
        />
      ))}
    </div>
  );
}
function DiagnosticResource({
  title,
  path,
  revision,
}: {
  title: string;
  path: string;
  revision: number;
}) {
  const resource = useResource(path, revision);
  return (
    <Panel title={title}>
      <Notice {...resource} />
      {resource.data && <Facts value={resource.data} />}
    </Panel>
  );
}

function IntegrationsArea({ revision }: { revision: number }) {
  const resource = useResource("/api/environment/integrations", revision);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [password, setPassword] = useState(""),
    [lookup, setLookup] = useState<Record<string, string>>({}),
    [result, setResult] = useState<any>(null);
  async function toggle(item: any) {
    if (busy) return;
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
      <Field label="Senha para alterar integrações">
        <input
          type="password"
          autoComplete="current-password"
          className={inputClass}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </Field>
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
            <button
              type="button"
              className={buttonClass}
              disabled={busy || !password}
              onClick={() => void toggle(item)}
            >
              {resource.data.management?.enabled[item.id] ? "Pausar" : "Ativar"}{" "}
              {item.name}
            </button>
            {resource.data.management?.enabled[item.id] && (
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
      <h4 className="font-semibold">Fila e worker de e-mail</h4>
      <Facts value={resource.data?.management?.delivery} />
      <h4 className="font-semibold">Configuração do provedor</h4>
      <Facts value={resource.data?.items?.find((i: any) => i.id === "email")} />
    </Panel>
  );
}

function MethodsArea({ revision }: { revision: number }) {
  const resource = useResource("/api/disec/methods", revision);
  const [draft, setDraft] = useState<any>(null),
    [reason, setReason] = useState(""),
    [notes,setNotes] = useState<Record<string,string>>({}),
    [password, setPassword] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [simulation, setSimulation] = useState<any>(null),
    [selected, setSelected] = useState("draft");
  const base = resource.data?.items?.[0]?.config || resource.data?.initial;
  const baseVersion = resource.data?.items?.[0]?.version || 0;
  useEffect(() => {
    if (base) setDraft(structuredClone(base));
  }, [base]);
  const config =
    selected === "draft"
      ? draft
      : resource.data?.items?.find((v: any) => String(v.version) === selected)
          ?.config;
  const edit = (fn: (next: any) => void) =>
    setDraft((previous: any) => {
      const next = structuredClone(previous);
      fn(next);
      return next;
    });
  async function run(kind: "simulate" | "portfolio" | "activate") {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    const secret = password;
    setPassword("");
    try {
      const configValue = prepareMethod(config);
      if (kind === "activate") {
        await reauthenticate(secret);
        const result = await adminRequest("/api/disec/methods", {
          config: configValue,
          baseVersion,
          reason: reason.trim(),
        });
        setNotice("Versão " + result.version + " ativada.");
        resource.reload();
      } else if (kind === "portfolio")
        setSimulation(
          await adminRequest("/api/disec/simulate-portfolio", {
            baseVersion,
            config: configValue,
            filters: {},
            cutoffsOnly: false,
            reason: reason.trim(),
          }),
        );
      else
        setSimulation(
          await adminRequest("/api/disec/simulate", {
            config: configValue,
            notes: Object.fromEntries(Object.keys(pillars).map(key=>[key,notes[key] === undefined || notes[key] === "" ? null : Number(notes[key])])),
          }),
        );
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Panel title="Metodologia e versões">
      <Notice {...resource} />
      <Notice error={error} />
      {notice && <p role="status">{notice}</p>}
      {config && base && (
        <>
          <p className="text-sm">
            Versão ativa: {baseVersion || "inicial"}. A ativação cria uma nova
            versão e preserva os resultados publicados.
          </p>
          <Field label="Versão para consultar">
            <select
              className={inputClass}
              value={selected}
              onChange={(e) => setSelected(e.target.value)}
            >
              <option value="draft">Proposta de nova versão</option>
              {resource.data?.items?.map((v: any) => (
                <option key={v.version} value={v.version}>
                  Versão {v.version}
                </option>
              ))}
            </select>
          </Field>
          <fieldset
            disabled={selected !== "draft" || busy}
            className="space-y-4"
          >
            <Field label="Nome da metodologia">
              <input
                className={inputClass}
                value={config.name}
                onChange={(e) =>
                  edit((v) => {
                    v.name = e.target.value;
                  })
                }
                required
              />
            </Field>
            <p>
              Pesos institucionais: Maturidade 40%, Alinhamento 40%, Prontidão
              20%.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              {(["maturity", "alignment"] as const).map((p) => (
                <Field key={p} label={"Corte de " + pillars[p]}>
                  <input
                    className={inputClass}
                    type="number"
                    min={0}
                    max={100}
                    value={config.thresholds[p]}
                    onChange={(e) =>
                      edit((v) => {
                        v.thresholds[p] = Number(e.target.value);
                      })
                    }
                  />
                </Field>
              ))}
            </div>
            {Object.entries(pillars).map(([pillar, label]) => (
              <fieldset key={pillar} className="rounded border p-3 space-y-3">
                <legend className="font-semibold">{label}</legend>
                <Field label={"Cálculo de " + label}>
                  <select
                    className={inputClass}
                    value={config.aggregation[pillar]}
                    onChange={(e) =>
                      edit((v) => {
                        v.aggregation[pillar] = e.target.value;
                      })
                    }
                  >
                    <option value="weighted">Média ponderada</option>
                    <option value="simple">Média simples</option>
                  </select>
                </Field>
                {config.criteria
                  .filter((c: any) => c.pillar === pillar)
                  .map((criterion: any) => (
                    <details key={criterion.id} className="rounded border p-2">
                      <summary>
                        {criterion.name} · {criterion.weight}%
                      </summary>
                      <div className="grid gap-2 pt-2">
                        <Field label={"Nome de " + criterion.id}>
                          <input
                            className={inputClass}
                            value={criterion.name}
                            onChange={(e) =>
                              edit((v) => {
                                v.criteria.find(
                                  (c: any) => c.id === criterion.id,
                                ).name = e.target.value;
                              })
                            }
                          />
                        </Field>
                        <Field label={"Peso de " + criterion.id}>
                          <input
                            className={inputClass}
                            type="number"
                            step="any"
                            min="0.01"
                            max="100"
                            value={criterion.weight}
                            onChange={(e) =>
                              edit((v) => {
                                v.criteria.find(
                                  (c: any) => c.id === criterion.id,
                                ).weight = Number(e.target.value);
                              })
                            }
                          />
                        </Field>
                        <label>
                          <input
                            type="checkbox"
                            checked={criterion.required}
                            onChange={(e) =>
                              edit((v) => {
                                v.criteria.find(
                                  (c: any) => c.id === criterion.id,
                                ).required = e.target.checked;
                              })
                            }
                          />{" "}
                          Obrigatório
                        </label>
                        <Field label={"Orientação de " + criterion.id}>
                          <textarea
                            className={inputClass}
                            value={criterion.guidance || ""}
                            onChange={(e) =>
                              edit((v) => {
                                v.criteria.find(
                                  (c: any) => c.id === criterion.id,
                                ).guidance = e.target.value;
                              })
                            }
                          />
                        </Field>
                        {(criterion.questions || []).map(
                          (q: any, index: number) => (
                            <div key={q.id} className="flex flex-wrap gap-2">
                              <Field label={"Pergunta " + q.id}>
                                <input
                                  className={inputClass}
                                  maxLength={500}
                                  value={q.text}
                                  onChange={(e) =>
                                    edit((v) => {
                                      v.criteria.find(
                                        (c: any) => c.id === criterion.id,
                                      ).questions[index].text = e.target.value;
                                    })
                                  }
                                />
                              </Field>
                              <label>
                                <input
                                  type="checkbox"
                                  checked={q.required}
                                  onChange={(e) =>
                                    edit((v) => {
                                      v.criteria.find(
                                        (c: any) => c.id === criterion.id,
                                      ).questions[index].required =
                                        e.target.checked;
                                    })
                                  }
                                />{" "}
                                Resposta obrigatória
                              </label>
                              <button
                                type="button"
                                onClick={() =>
                                  edit((v) => {
                                    v.criteria
                                      .find((c: any) => c.id === criterion.id)
                                      .questions.splice(index, 1);
                                  })
                                }
                              >
                                Remover pergunta
                              </button>
                            </div>
                          ),
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            edit((v) => {
                              const c = v.criteria.find(
                                (c: any) => c.id === criterion.id,
                              );
                              c.questions ??= [];
                              c.questions.push({
                                id: "q_" + crypto.randomUUID().slice(0, 8),
                                text: "",
                                required: false,
                              });
                            })
                          }
                        >
                          Adicionar pergunta
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            edit((v) => {
                              v.criteria = v.criteria.filter(
                                (c: any) => c.id !== criterion.id,
                              );
                            })
                          }
                        >
                          Remover critério
                        </button>
                      </div>
                    </details>
                  ))}
                <button
                  type="button"
                  onClick={() =>
                    edit((v) => {
                      v.criteria.push({
                        id: "criterion_" + crypto.randomUUID().slice(0, 8),
                        name: "Novo critério",
                        pillar,
                        weight: 1,
                        required: false,
                        guidance: "",
                        questions: [],
                      });
                    })
                  }
                >
                  Adicionar critério em {label}
                </button>
              </fieldset>
            ))}
            {routes.map((route) => (
              <Field key={route} label={"Encaminhamento " + route}>
                <textarea
                  className={inputClass}
                  value={config.routes[route]}
                  onChange={(e) =>
                    edit((v) => {
                      v.routes[route] = e.target.value;
                    })
                  }
                />
              </Field>
            ))}
          </fieldset>
          <details>
            <summary>Comparar alterações</summary>
            <Facts value={diffMethod(base, config)} />
          </details>
          <fieldset className="grid gap-3 sm:grid-cols-3">
            <legend>Notas do cenário (0 a 100)</legend>
            {Object.entries(pillars).map(([key,title])=><Field key={key} label={String(title)+" — nota do cenário"}><input className={inputClass} type="number" min="0" max="100" step="any" value={notes[key] ?? ""} onChange={e=>setNotes(previous=>({...previous,[key]:e.target.value}))}/></Field>)}
          </fieldset>
          <Field label="Justificativa da proposta">
            <textarea
              className={inputClass}
              minLength={12}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </Field>
          <div className="flex flex-wrap gap-2">
            <button
              className={buttonClass}
              type="button"
              disabled={busy || Object.keys(pillars).some(key=>notes[key]===undefined || notes[key]==="" || !Number.isFinite(Number(notes[key])) || Number(notes[key])<0 || Number(notes[key])>100)}
              onClick={() => void run("simulate")}
            >
              Simular proposta
            </button>
            <button
              className={buttonClass}
              type="button"
              disabled={busy || !baseVersion || reason.trim().length < 12}
              onClick={() => void run("portfolio")}
            >
              Simular impacto na carteira publicada
            </button>
          </div>
          {simulation && (
            <section aria-label="Resultado da simulação">
              <h4>Simulação · não altera publicações</h4>
              <Facts value={simulation} />
            </section>
          )}
          {selected === "draft" && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void run("activate");
              }}
              className="space-y-2"
            >
              <Field label="Senha para ativar nova versão">
                <input
                  className={inputClass}
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </Field>
              <button
                className={buttonClass}
                disabled={busy || reason.trim().length < 12}
              >
                Ativar nova versão
              </button>
            </form>
          )}
        </>
      )}
    </Panel>
  );
}

const mailboxStates = [
  "RECEIVED",
  "UNDER_REVIEW",
  "COMPLEMENT_REQUIRED",
  "FORWARDED",
  "CLOSED_WITH_EXTERNAL_RECORD",
  "CLOSED_NOT_PROCEEDED",
  "WITHDRAWN",
];
function MailboxArea({ revision }: { revision: number }) {
  const [state, setState] = useState(""),
    [cursor, setCursor] = useState<any>(null),
    [detail, setDetail] = useState<any>(null),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false);
  const params = new URLSearchParams({
    limit: "50",
    ...(state ? { state } : {}),
    ...(cursor ? { cursor: JSON.stringify(cursor) } : {}),
  });
  const resource = useResource(
    "/api/identity/mailbox-requests?" + params,
    revision,
  );
  async function open(id: string) {
    setError("");
    try {
      setDetail(
        await adminRequest(
          "/api/identity/mailbox-requests/" + encodeURIComponent(id),
        ),
      );
    } catch (e: any) {
      setError(e.message);
    }
  }
  const actions: any[] = [];
  if (detail?.state === "RECEIVED")
    actions.push(["START_REVIEW", "Iniciar análise", []]);
  if (detail?.canRequestComplement)
    actions.push([
      "REQUEST_COMPLEMENT",
      "Solicitar informações",
      ["message", "internalNote"],
    ]);
  if (detail?.state === "COMPLEMENT_REQUIRED")
    actions.push([
      "CANCEL_COMPLEMENT",
      "Cancelar complemento",
      ["internalNote"],
    ]);
  if (detail?.state === "UNDER_REVIEW")
    actions.push([
      "FORWARD",
      "Encaminhar ao responsável",
      ["responsibleId", "publicMessage", "internalNote"],
    ]);
  if (detail?.state === "FORWARDED")
    actions.push([
      "RECORD_EXTERNAL_REPORT",
      "Registrar retorno externo manual",
      ["occurredAt", "reference", "publicMessage", "internalNote"],
    ]);
  if (["RECEIVED", "UNDER_REVIEW", "FORWARDED"].includes(detail?.state))
    actions.push([
      "CLOSE",
      "Encerrar sem prosseguimento",
      ["publicMessage", "internalNote"],
    ]);
  async function act(e: FormEvent<HTMLFormElement>, action: string) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    const form = e.currentTarget;
    const values = Object.fromEntries(new FormData(form).entries()) as Record<
      string,
      string
    >;
    const password = values.password;
    delete values.password;
    for(const key of Object.keys(values)) if(typeof values[key]==="string" && !values[key].trim()) delete values[key];
    form.reset();
    try {
      await reauthenticate(password);
      if (values.occurredAt)
        values.occurredAt = new Date(values.occurredAt).toISOString();
      await adminRequest(
        "/api/identity/mailbox-requests/" + detail.id + "/action",
        { action, revision: detail.revision, ...values },
      );
      setNotice("Atendimento atualizado.");
      await open(detail.id);
      resource.reload();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Panel title="Pedidos de caixa institucional">
      <p>
        Atendimento operacional separado do cadastro. Nenhuma ação cria caixa
        postal nem concede acesso ao ADTIS.
      </p>
      <Field label="Situação do pedido">
        <select
          className={inputClass}
          value={state}
          onChange={(e) => {
            setState(e.target.value);
            setCursor(null);
            setDetail(null);
          }}
        >
          <option value="">Todas</option>
          {mailboxStates.map((s) => (
            <option key={s} value={s}>
              {mailboxStateCopy(s).label}
            </option>
          ))}
        </select>
      </Field>
      <Notice {...resource} />
      <Notice error={error} />
      {notice && <p role="status">{notice}</p>}
      {resource.data?.items?.map((item: any) => (
        <article className="rounded border p-3" key={item.id}>
          <h4>{item.protocol}</h4>
          <p>{mailboxStateCopy(item.state).label}</p>
          <button type="button" onClick={() => void open(item.id)}>
            Examinar pedido
          </button>
        </article>
      ))}
      {resource.data && !resource.data.items?.length && (
        <p>Nenhum pedido encontrado.</p>
      )}
      {resource.data?.nextCursor && (
        <button
          type="button"
          onClick={() => setCursor(resource.data.nextCursor)}
        >
          Próxima página
        </button>
      )}
      {cursor && (
        <button type="button" onClick={() => setCursor(null)}>
          Voltar ao início
        </button>
      )}
      {detail && (
        <section className="space-y-3" aria-label="Detalhe do pedido">
          <h4 className="font-semibold">{detail.protocol}</h4>
          <Facts value={detail} />
          {actions.map(([action, title, fields]) => (
            <details key={action}>
              <summary>{title}</summary>
              <form
                onSubmit={(e) => void act(e, action)}
                className="grid gap-2 p-2"
              >
                {fields.map((field: string) => (
                  <Field
                    key={field}
                    label={
                      field === "responsibleId"
                        ? "Responsável interno"
                        : (
                            {
                              message: "Mensagem pública ao solicitante",
                              publicMessage: "Mensagem pública ao solicitante",
                              internalNote: "Justificativa interna",
                              reference: "Referência do registro externo",
                              occurredAt: "Data da ocorrência externa",
                            } as any
                          )[field]
                    }
                  >
                    {field === "responsibleId" ? (
                      <select name={field} className={inputClass} required>
                        <option value="">Selecione</option>
                        {(detail.responsibles || []).map((p: any) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    ) : field === "occurredAt" ? (
                      <input
                        type="datetime-local"
                        name={field}
                        className={inputClass}
                        required
                      />
                    ) : (
                      <textarea
                        className={inputClass}
                        name={field}
                        minLength={12}
                        maxLength={
                          field === "message"
                            ? 2000
                            : field === "reference"
                              ? 200
                              : 500
                        }
                        required={
                          !(
                            action === "REQUEST_COMPLEMENT" &&
                            field === "internalNote"
                          )
                        }
                      />
                    )}
                  </Field>
                ))}
                <Field label="Confirme sua senha para esta ação">
                  <input
                    className={inputClass}
                    name="password"
                    type="password"
                    autoComplete="current-password"
                    required
                  />
                </Field>
                <button className={buttonClass} disabled={busy}>
                  {title}
                </button>
              </form>
            </details>
          ))}
        </section>
      )}
    </Panel>
  );
}

export function NativeAdminArea({
  area,
  revision = 0,
  session,
  reportCompanyId,
  onClearReportCompany,
}: {
  area: string;
  revision?: number;
  session?: any;
  reportCompanyId?: string|null;
  onClearReportCompany?: ()=>void;
}) {
  return (
    <div data-native-admin-area={area}>
      {area === "methods" ? (
        <MethodsArea revision={revision} />
      ) : area === "audit" ? (
        <AuditArea revision={revision} />
      ) : area === "health" ? (
        <HealthArea revision={revision} />
      ) : area === "integrations" ? (
        <IntegrationsArea revision={revision} />
      ) : area === "caixas" ? (
        <MailboxArea revision={revision} />
      ) : area === "institution" ? (
        <InstitutionArea revision={revision} />
      ) : area === "reports" ? (
        <ReportsArea revision={revision} reportCompanyId={reportCompanyId} onClearReportCompany={onClearReportCompany} />
      ) : area === "filho" ? (
        <ChildDiagnosticHub timezone="America/Fortaleza" session={session} />
      ) : null}
    </div>
  );
}
