import { formatPhone } from "../shared/input-masks.mjs";
import { triageRows } from "../shared/workbench.mjs";
import { downloadCsv } from "./csv";
import { WorkspaceMetric, CompletionMeter } from "./WorkspaceDesign";
import TriageEvidence from "./TriageEvidence";
import React, { useEffect, useRef, useState } from "react";
import {
  RefreshCw,
  Save,
  Download,
  ClipboardCheck,
  Search,
  ShieldAlert,
  CircleCheck,
  ArrowUpRight,
} from "lucide-react";
import { api, staticPreview } from "./api";
import { freshRegistry } from "../shared/triage.mjs";
import { OnboardingSummary } from "./StartupOnboarding";
export default function TriageWorkspace({
  analysis,
  editable,
  onUpdated,
  onBusyChange,
  onDirtyChange,
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [editing, setEditing] = useState(false),
    [fields, setFields] = useState({}),
    [message, setMessage] = useState(""),
    [evidenceDirty, setEvidenceDirty] = useState(false);
  useEffect(() => {
    onBusyChange?.(busy);
  }, [busy, onBusyChange]);
  const attempted = useRef(false);
  const p = analysis.onboarding || {},
    t = p.preTriage;

  const profileKeys = [
    "legalName",
    "contactName",
    "email",
    "phone",
    "website",
    "summary",
    "stage",
    "state",
    "foundationDate",
  ];
  const profileDirty =
    editing &&
    JSON.stringify(profileKeys.map((k) => fields[k] || "")) !==
      JSON.stringify(profileKeys.map((k) => p[k] || ""));
  useEffect(() => {
    onDirtyChange?.(profileDirty || evidenceDirty);
  }, [profileDirty, evidenceDirty, onDirtyChange]);
  function cancelProfile() {
    if (
      !profileDirty ||
      window.confirm("Descartar alterações não salvas no cadastro?")
    )
      setEditing(false);
  }
  async function run(action, profile) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const updated = await api(`/analyses/${analysis.id}/triage-${action}`, {
        method: "POST",
        body: { revision: analysis.revision, ...(profile ? { profile } : {}) },
      });
      await onUpdated(updated);
      setEditing(false);
      setMessage(
        action === "refresh"
          ? "Conferências atualizadas. Revise as pendências e registre a decisão."
          : "Cadastro corrigido e pendências recalculadas.",
      );
    } catch (e) {
      if (e.code === "STALE_REVISION") {
        try {
          await onUpdated(await api("/analyses/" + analysis.id));
        } catch {}
      }
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (
      !attempted.current &&
      editable &&
      analysis.legalIdentity?.registered &&
      analysis.legalIdentity.type === "CNPJ" &&
      !freshRegistry(p.registry) &&
      !staticPreview
    ) {
      attempted.current = true;
      run("refresh");
    }
  }, [
    analysis.id,
    editable,
    analysis.legalIdentity?.registered,
    analysis.legalIdentity?.type,
  ]);
  function download() {
    const text = [
      "RESUMO DE TRIAGEM",
      analysis.name,
      `Estado: ${analysis.state}`,
      `Versão da análise: ${analysis.revision}`,
      `Fonte: ${p.registry?.source || "Sem consulta externa"}`,
      `Consulta: ${p.registry?.queriedAt || "Pendente"}`,
      `Regras: ${t?.version || "Sem regras"}`,
      t?.summary || "Pendente",
      ...(t?.checks || []).map(
        (c) =>
          `${c.ok ? "OK" : c.blocking ? "IMPEDIMENTO" : "PENDENTE"}: ${c.label}`,
      ),
      "TAREFAS HUMANAS",
      ...(t?.manualTasks || []),
    ].join("\n");
    const u = URL.createObjectURL(
      new Blob([text], { type: "text/plain;charset=utf-8" }),
    );
    const a = document.createElement("a");
    a.href = u;
    a.download = "triagem-" + analysis.id + ".txt";
    a.click();
    URL.revokeObjectURL(u);
  }
  const input = (k) => ({
    value: k === "phone" ? formatPhone(fields[k]) : fields[k] || "",
    onChange: (e) =>
      setFields({
        ...fields,
        [k]:
          k === "phone"
            ? formatPhone(e.target.value)
            : k === "state"
              ? e.target.value.toUpperCase()
              : e.target.value,
      }),
  });
  return (
    <div className="triage-workspace">
      <section className="card triage-control-panel">
        <div className="card-heading">
          <div>
            <h2>
              <ClipboardCheck size={18} /> Central de triagem
            </h2>
            <p>
              Conferências automáticas e decisão rastreável. Consultas vencem
              após sete dias.
            </p>
          </div>
          <CompletionMeter
            value={t?.completion ?? 0}
            label="Conferências concluídas"
          />
        </div>
        <div className="triage-actions">
          <button
            className="button secondary"
            disabled={
              !editable ||
              busy ||
              staticPreview ||
              !analysis.legalIdentity?.registered
            }
            onClick={() => run("refresh")}
          >
            <RefreshCw size={15} />
            {busy
              ? "Atualizando…"
              : analysis.legalIdentity?.type === "CPF"
                ? "Recalcular pendências"
                : "Reconsultar CNPJ"}
          </button>
          <button
            className="button secondary"
            disabled={
              !editable ||
              busy ||
              staticPreview ||
              !analysis.legalIdentity?.registered
            }
            onClick={() => {
              if (editing) {
                cancelProfile();
                return;
              }
              setFields(
                Object.fromEntries(
                  [
                    "legalName",
                    "contactName",
                    "email",
                    "phone",
                    "website",
                    "summary",
                    "stage",
                    "state",
                    "foundationDate",
                  ].map((k) => [k, p[k] || ""]),
                ),
              );
              setEditing(!editing);
            }}
          >
            Corrigir cadastro
          </button>
          <button className="button secondary" onClick={download} disabled={!t}>
            <Download size={15} />
            Baixar resumo
          </button>
        </div>
        {staticPreview && (
          <p className="form-note">
            Consultas e correções exigem a API conectada ao banco.
          </p>
        )}
        {error && (
          <div className="workflow-alert error" role="alert">
            {error} Os dados anteriores foram preservados.
          </div>
        )}
        {message && (
          <p className="form-note" role="status">
            {message}
          </p>
        )}
        {(profileDirty || evidenceDirty) && (
          <p className="form-note" role="status">
            Há alterações não salvas nesta triagem.
          </p>
        )}
        {editing && (
          <form
            className="startup-form triage-edit"
            onSubmit={(e) => {
              e.preventDefault();
              run("save", fields);
            }}
          >
            <label>
              Razão social
              <input maxLength={160} {...input("legalName")} />
            </label>
            <div className="onboarding-grid">
              <label>
                Responsável
                <input maxLength={100} {...input("contactName")} />
              </label>
              <label>
                E-mail
                <input type="email" maxLength={160} {...input("email")} />
              </label>
              <label>
                Telefone
                <input
                  type="tel"
                  inputMode="tel"
                  maxLength={30}
                  {...input("phone")}
                />
              </label>
              <label>
                UF
                <input maxLength={2} pattern="[A-Z]{2}" {...input("state")} />
              </label>
              <label>
                Site
                <input type="url" maxLength={250} {...input("website")} />
              </label>
              <label>
                Data de abertura
                <input type="date" {...input("foundationDate")} />
              </label>
            </div>
            <label>
              Estágio
              <select {...input("stage")}>
                <option value="">Pendente</option>
                {["Ideação", "Validação", "Operação", "Tração", "Escala"].map(
                  (s) => (
                    <option key={s}>{s}</option>
                  ),
                )}
              </select>
            </label>
            <label>
              Descrição da solução
              <textarea rows={3} maxLength={2000} {...input("summary")} />
            </label>
            <div className="modal-actions">
              <button
                type="button"
                className="button secondary"
                disabled={busy}
                onClick={cancelProfile}
              >
                Cancelar
              </button>
              <button className="button primary" disabled={busy}>
                <Save size={15} />
                Salvar e recalcular
              </button>
            </div>
          </form>
        )}
      </section>
      <OnboardingSummary onboarding={p} />
      <TriageEvidence
        analysis={analysis}
        editable={editable && !busy}
        onUpdated={onUpdated}
        onBusyChange={setBusy}
        onDirtyChange={setEvidenceDirty}
      />
      {t && (
        <section className="card triage-next-actions">
          <h3>Próximas ações preparadas pelo sistema</h3>
          <p>{t.summary}</p>
          {t.nextActions?.length > 0 && (
            <ul>
              {t.nextActions.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          )}
          <h3>Conferências humanas obrigatórias</h3>
          <ul>
            {t.manualTasks?.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
export function TriageQueue({ items, onOpen }) {
  const [query, setQuery] = useState(""),
    [status, setStatus] = useState(""),
    [priority, setPriority] = useState("");
  const list = triageRows(items, query, status, priority);
  const all = items.filter((s) => s.state === "EM_TRIAGEM");
  return (
    <section className="card triage-queue-panel">
      <div className="card-heading">
        <div>
          <span className="section-kicker">ENTRADA DO ECOSSISTEMA</span>
          <h2>Fila de triagem</h2>
          <p>
            Impedimentos primeiro, seguidos das pendências e cadastros prontos
            para decisão.
          </p>
        </div>
        <span className="badge neutral">{list.length} startups</span>
      </div>
      <div className="workspace-metrics">
        <WorkspaceMetric
          icon={ClipboardCheck}
          label="Na fila de triagem"
          value={all.length}
          detail="Todos os cadastros em triagem"
        />
        <WorkspaceMetric
          icon={ShieldAlert}
          label="Com impedimento"
          value={
            all.filter(
              (s) => s.triageSummary?.status === "IMPEDIMENTO_CADASTRAL",
            ).length
          }
          detail="Precisam de atenção cadastral"
          tone="amber"
        />
        <WorkspaceMetric
          icon={CircleCheck}
          label="Prontas para decisão"
          value={
            all.filter((s) => s.triageSummary?.status === "PRONTA_PARA_REVISAO")
              .length
          }
          detail="Aguardam a conferência humana"
        />
      </div>
      <div className="triage-actions">
        <label>
          <Search size={15} />
          <input
            aria-label="Buscar startup na triagem"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Startup, setor ou cidade…"
          />
        </label>
        <select
          aria-label="Filtrar situação da triagem"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="">Todas as situações</option>
          <option value="IMPEDIMENTO_CADASTRAL">Impedimentos</option>
          <option value="PENDENCIAS">Pendências</option>
          <option value="PRONTA_PARA_REVISAO">Prontas para decisão</option>
        </select>
        <select
          aria-label="Filtrar prioridade da triagem"
          value={priority}
          onChange={(e) => setPriority(e.target.value)}
        >
          <option value="">Todas as prioridades</option>
          <option value="ALTA">Alta</option>
          <option value="MEDIA">Média</option>
          <option value="BAIXA">Baixa</option>
        </select>
        <button
          className="button secondary"
          disabled={!list.length}
          onClick={() =>
            downloadCsv(
              "adtis-fila-triagem.csv",
              [
                "Startup",
                "Setor",
                "Cidade",
                "Situação",
                "Prioridade",
                "Conferido (%)",
                "Pendências",
              ],
              list.map((s) => [
                s.name,
                s.sector,
                s.city,
                s.triageSummary?.status || "PENDENCIAS",
                s.triageSummary?.priority || "MEDIA",
                s.triageSummary?.completion ?? 0,
                s.triageSummary?.pendingCount ?? "",
              ]),
            )
          }
        >
          <Download size={15} /> Exportar seleção
        </button>
      </div>
      <div className="queue-list-caption">
        <span>Cadastros por prioridade</span>
        <span>{list.length} nesta seleção</span>
      </div>
      <div className="triage-queue">
        {list.map((s) => (
          <button
            key={s.id}
            onClick={() => onOpen(s)}
            className={
              s.triageSummary?.status === "IMPEDIMENTO_CADASTRAL"
                ? "has-impediment"
                : ""
            }
          >
            <span className="queue-avatar" aria-hidden="true">
              {s.initials || s.name.slice(0, 2).toUpperCase()}
            </span>
            <div className="queue-company">
              <strong>{s.name}</strong>
              <small>
                {s.sector} · {s.city}
              </small>
            </div>
            <span className="queue-status">
              <small>
                Prioridade{" "}
                {{ ALTA: "alta", MEDIA: "média", BAIXA: "baixa" }[
                  s.triageSummary?.priority
                ] || "média"}{" "}
              </small>
              <span
                className={
                  "queue-status-label " +
                  (s.triageSummary?.status === "IMPEDIMENTO_CADASTRAL"
                    ? "attention"
                    : "")
                }
              >
                {s.triageSummary?.status === "IMPEDIMENTO_CADASTRAL"
                  ? "Impedimento"
                  : s.triageSummary?.status === "PRONTA_PARA_REVISAO"
                    ? "Pronta para decisão"
                    : `${s.triageSummary?.pendingCount ?? "—"} pendências`}
              </span>
            </span>
            <CompletionMeter
              value={s.triageSummary?.completion ?? 0}
              label="Conferências"
            />
            <ArrowUpRight size={18} className="queue-arrow" />
          </button>
        ))}
        {!list.length && <p>Nenhuma startup encontrada nesta situação.</p>}
      </div>
    </section>
  );
}
