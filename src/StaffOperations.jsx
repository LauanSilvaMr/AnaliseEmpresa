import { accountURL } from "./api.js";
import CompanyProfile from "./CompanyProfile.jsx";
import AdmissionPanel from "./AdmissionPanel.jsx";
import DevelopmentPlan from "./DevelopmentPlan.jsx";
import React, { useEffect, useRef, useState } from "react";
import { api } from "./api.js";
const routes = ["Converter", "Desenvolver", "Conectar", "Nutrir"];
export default function StaffOperations({ session, target, focus = "supervision", lockedStartupId = null }) {
  const [companies, setCompanies] = useState([]),
    [selected, setSelected] = useState(lockedStartupId || target?.startup_reference || ""),
    [data, setData] = useState({ plans: [], documents: [], revisions: [] }),
    [submissions, setSubmissions] = useState([]),
    [operators, setOperators] = useState([]),
    [operatorId, setOperatorId] = useState(session.actor.id),
    [error, setError] = useState(""),
    [conversion, setConversion] = useState(null),
    [startup, setStartup] = useState({
      name: "",
      sector: "Saúde digital",
      city: "",
      documentType: "CNPJ",
      document: "",
    }),
    [existing, setExisting] = useState(""),
    [grantManager, setGrantManager] = useState(true);
  useEffect(() => {
    if (target?.startup_reference) setSelected(target.startup_reference);
  }, [target]);
  const current = useRef(selected);
  current.current = selected;
  const can = (a, id = selected) =>
    session.capabilities.some(
      (c) =>
        c.action === a &&
        (c.scope.type === "GLOBAL" || !id || c.scope.id === id),
    );
  async function loadCompany() {
    if (!selected) return;
    const sid = selected;
    const resources = [
      ["plans", "workflow.read"],
      ["documents", "document.read"],
      ["revisions", "evaluation.read"],
    ];
    const results = await Promise.allSettled(
      resources.map(([kind, action]) =>
        can(action, sid)
          ? api("/workflow/startups/" + sid + "/" + kind)
          : Promise.resolve({ items: [] }),
      ),
    );
    if (current.current !== sid) return;
    setData(
      Object.fromEntries(
        resources.map(([kind], i) => [
          kind,
          results[i].status === "fulfilled" ? results[i].value.items : [],
        ]),
      ),
    );
    const failed = results.find((r) => r.status === "rejected");
    if (failed) setError(failed.reason.message);
  }
  async function loadCapture() {
    if (can("captacao.read"))
      setSubmissions((await api("/captacao/submissions")).items);
  }
  useEffect(() => {
    if (can("startup.read"))
      api("/startups")
        .then((r) => {
          setCompanies(r.items);
          if (r.items.length) setSelected(current => {
            const requested = lockedStartupId || target?.startup_reference || current;
            return r.items.some(company => company.id === requested) ? requested : r.items[0].id;
          });
        })
        .catch((e) => setError(e.message));
    loadCapture().catch((e) => setError(e.message));
    if (can("account.read"))
      api("/identity/accounts?limit=100")
        .then((response) => {
          const active = (response.items || []).filter(
            (account) => account.active && account.state === "ACTIVE",
          );
          setOperators(active);
          if (!active.some((account) => account.id === operatorId) && active[0])
            setOperatorId(active[0].id);
        })
        .catch((e) => setError(e.message));
  }, []);
  useEffect(() => {
    setData({ plans: [], documents: [], revisions: [] });
    setError("");
    loadCompany().catch((e) => setError(e.message));
  }, [selected]);
  async function create(kind) {
    const company = companies.find((item) => item.id === selected);
    const originalId = company?.disecApproved?.evaluationId;
    if (kind === "revisions" && !originalId) {
      setError("A empresa selecionada ainda não possui avaliação DISEC aprovada.");
      return;
    }
    const title =
      kind === "revisions" ? null : window.prompt("Título da solicitação");
    if (kind !== "revisions" && !title) return;
    const reason = window.prompt("Motivo (mínimo 8 caracteres)");
    if (!reason) return;
    try {
      let body =
        kind === "plans"
          ? { title, reason, route: routes[0] }
          : kind === "documents"
            ? { title, reason }
            : { originalId, reason };
      await api("/workflow/startups/" + selected + "/" + kind, {
        method: "POST",
        body,
      });
      await loadCompany();
    } catch (e) {
      setError(e.message);
    }
  }
  async function transition(kind, row, state) {
    const reason = window.prompt("Justificativa (mínimo 8 caracteres)");
    if (!reason) return;
    try {
      await api("/workflow/" + kind + "/" + row.id + "/transition", {
        method: "POST",
        body: { state, revision: row.revision, reason },
      });
      await loadCompany();
    } catch (e) {
      setError(e.message);
    }
  }
  async function task(plan) {
    const title = window.prompt("Tarefa");
    if (!title) return;
    const assignedTo = operatorId || session.actor.id;
    const dueAt = window.prompt("Prazo ISO (opcional)", "");
    const visible = window.confirm(
      "Disponibilizar esta tarefa no portal empresarial?",
    );
    try {
      await api("/workflow/plans/" + plan.id + "/tasks", {
        method: "POST",
        body: {
          title,
          assignedTo,
          dueAt: dueAt || null,
          visibility: visible ? "ENTERPRISE" : "INTERNAL",
        },
      });
      await loadCompany();
    } catch (e) {
      setError(e.message);
    }
  }
  async function interaction(plan) {
    const body = window.prompt(
      "Registro da reunião, encaminhamento ou recomendação",
    );
    if (!body) return;
    const visible = window.confirm("Liberar este registro para a empresa?");
    try {
      await api("/workflow/plans/" + plan.id + "/interactions", {
        method: "POST",
        body: {
          kind: "MEETING",
          body,
          visibility: visible ? "ENTERPRISE" : "INTERNAL",
        },
      });
      await loadCompany();
    } catch (e) {
      setError(e.message);
    }
  }
  async function route(plan, value) {
    const reason = window.prompt("Justifique a mudança de trilha");
    if (!reason) return;
    try {
      await api("/workflow/plans/" + plan.id + "/route", {
        method: "POST",
        body: { route: value, revision: plan.revision, reason },
      });
      await loadCompany();
    } catch (e) {
      setError(e.message);
    }
  }
  async function triage(submission, state) {
    const reason = window.prompt(
      "Justificativa da triagem (mínimo 8 caracteres)",
    );
    if (!reason) return;
    try {
      await api("/captacao/submissions/" + submission.id + "/triage", {
        method: "POST",
        body: { revision: submission.revision, state, reason },
      });
      await loadCapture();
    } catch (e) {
      setError(e.message);
    }
  }
  async function convert(e) {
    e.preventDefault();
    const reason = window.prompt("Justificativa da conversão");
    if (!reason) return;
    try {
      await api("/captacao/submissions/" + conversion.id + "/convert", {
        method: "POST",
        body: {
          revision: conversion.revision,
          ...(existing ? { startupId: existing } : { startup }),
          grantManager,
          reason,
        },
      });
      setConversion(null);
      await loadCapture();
      if (can("startup.read")) setCompanies((await api("/startups")).items);
    } catch (e) {
      setError(e.message);
    }
  }
  async function assignment(reviewer = false) {
    const a =
      companies.find((c) => c.id === selected)?.analysisId ||
      companies.find((c) => c.id === selected)?.analysis_id;
    if (!a) {
      setError("Selecione uma empresa com análise atual.");
      return;
    }
    const userId = operatorId;
    if (!userId) return;
    const reason = window.prompt("Justificativa");
    if (!reason) return;
    try {
      await api(
        "/identity/analyses/" + a + "/" + (reviewer ? "reviewer" : "assign"),
        { method: "POST", body: { userId, reason } },
      );
      await loadCompany();
    } catch (e) {
      setError(e.message);
    }
  }
  async function publish(id) {
    if (
      !window.confirm("Liberar o resultado aprovado para o portal empresarial?")
    )
      return;
    try {
      await api("/disec/evaluations/" + id + "/publish", {
        method: "POST",
        body: {},
      });
      await loadCompany();
    } catch (e) {
      setError(e.message);
    }
  }
  return (
    <section className="card criterion-editor">
      <div className="card-heading">
        <h2>
          {focus === "documents"
            ? "Central operacional de documentos"
            : focus === "disec"
              ? "Revisões, aprovações e publicação DISEC"
              : focus === "workflow"
                ? "Planos, tarefas e acompanhamento"
                : focus === "capture"
                  ? "Captação, entrevistas e admissão"
                  : "Captação e acompanhamento"}
        </h2>
        <button
          className="button secondary"
          onClick={() => {
            loadCompany().catch((e) => setError(e.message));
            loadCapture().catch((e) => setError(e.message));
          }}
        >
          Atualizar
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {["capture", "supervision"].includes(focus) && can("captacao.read") && (
        <>
          <h3>Central de captação</h3>
          {!submissions.length && <p>Nenhuma inscrição autorizada.</p>}
          {submissions.map((s) => (
            <details key={s.id} open={target?.target === s.id || undefined}>
              <summary>
                {s.definition.title} · {s.state} · {s.triage_state}
              </summary>
              <dl>
                {Object.entries(s.answers).map(([key, value]) => (
                  <React.Fragment key={key}>
                    <dt>
                      {s.definition.sections
                        .flatMap((x) => x.questions)
                        .find((q) => q.id === key)?.label || key}
                    </dt>
                    <dd>
                      {Array.isArray(value) ? value.join(", ") : String(value)}
                    </dd>
                  </React.Fragment>
                ))}
              </dl>
              {s.state === "SUBMITTED" && (
                <AdmissionPanel
                  submission={s}
                  session={session}
                  onChange={loadCapture}
                  onAdmit={() => {
                    setConversion(s);
                    setExisting("");
                  }}
                />
              )}
              {can("captacao.triage", s.startup_id) &&
                s.state === "SUBMITTED" && (
                  <>
                    <label>
                      Decisão
                      <select
                        value={s.triage_state}
                        onChange={(e) => triage(s, e.target.value)}
                      >
                        {[
                          "RECEIVED",
                          "INCOMPLETE",
                          "DOCUMENTS",
                          "VERIFYING",
                          "VALIDATED",
                          "INELIGIBLE",
                          "LINKED",
                          "ARCHIVED",
                          "UNLINKED",
                        ].map((st) => (
                          <option
                            key={st}
                            disabled={[
                              "RECEIVED",
                              "LINKED",
                              "UNLINKED",
                            ].includes(st)}
                          >
                            {st}
                          </option>
                        ))}
                      </select>
                    </label>
                  </>
                )}
            </details>
          ))}
        </>
      )}
      <h3>Empresa</h3>
      {companies.length ? (
        <label>
          Startup
          <select
            aria-label="Startup"
            value={selected}
            disabled={Boolean(lockedStartupId)}
            onChange={(e) => setSelected(e.target.value)}
          >
            {companies.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <label>
          ID da startup
          <input
            value={selected}
            disabled={Boolean(lockedStartupId)}
            onChange={(e) => setSelected(e.target.value)}
          />
        </label>
      )}
      {["supervision", "workflow"].includes(focus) && selected && can("startup.read") && <CompanyProfile key={selected} startupId={selected}/>}
      {selected && (
        <>
          {operators.length > 0 && (
            <label>
              Responsável pela operação
              <select
                value={operatorId}
                onChange={(event) => setOperatorId(event.target.value)}
              >
                {operators.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.name} · {account.role}
                  </option>
                ))}
              </select>
              <small>
                A API valida perfil, escopo e segregação de funções antes de confirmar.
              </small>
            </label>
          )}
          <div className="modal-actions">
            {["supervision", "workflow"].includes(focus) && can("workflow.manage") && (
              <button
                className="button secondary"
                onClick={() => create("plans")}
              >
                Criar plano
              </button>
            )}
            {["documents", "supervision"].includes(focus) && can("document.request") && (
              <button
                className="button secondary"
                onClick={() => create("documents")}
              >
                Solicitar documento
              </button>
            )}
            {["disec", "supervision"].includes(focus) && can("evaluation.reopen") && (
              <button
                className="button secondary"
                onClick={() => create("revisions")}
              >
                Solicitar reavaliação
              </button>
            )}
            {["disec", "supervision"].includes(focus) && can("role.grant") && (
              <>
                <button
                  className="button secondary"
                  onClick={() => assignment()}
                >
                  Atribuir analista
                </button>
                <button
                  className="button secondary"
                  onClick={async () => {
                    const userId = operatorId;
                    if (!userId) return;
                    const reason = window.prompt(
                      "Justificativa da transferência",
                    );
                    if (!reason) return;
                    try {
                      await api(
                        "/identity/startups/" + selected + "/portfolio",
                        { method: "POST", body: { userId, reason } },
                      );
                      await loadCompany();
                    } catch (e) {
                      setError(e.message);
                    }
                  }}
                >
                  Transferir carteira
                </button>
                <button
                  className="button secondary"
                  onClick={() => assignment(true)}
                >
                  Designar revisor
                </button>
              </>
            )}
          </div>
          {["documents", "supervision"].includes(focus) && (
            <>
          <h3>Pendências documentais</h3>
          {!data.documents.length && <p>Nenhuma solicitação documental pendente.</p>}
          {data.documents.map((d) => (
            <article key={d.id}>
              <h4>
                {d.title} · {d.state}
              </h4>
              <p>{d.reason}</p>
              {d.evidence.map((a) => (
                <p key={a.id}>
                  <a href={accountURL("/api/files/" + a.id)}>{a.name}</a>
                </p>
              ))}
              {can("document.review") &&
                ["SENT", "REVIEWING"].includes(d.state) && (
                  <div className="modal-actions">
                    {(d.state === "SENT"
                      ? ["REVIEWING"]
                      : ["APPROVED", "REJECTED", "CORRECTION"]
                    ).map((state) => (
                      <button
                        key={state}
                        className="button secondary"
                        onClick={() => transition("documents", d, state)}
                      >
                        {state}
                      </button>
                    ))}
                  </div>
                )}
            </article>
          ))}
            </>
          )}
        </>
      )}
      {["supervision", "workflow"].includes(focus) && (
        <>
      <h3>Planos e tarefas</h3>
      {data.plans.map((p) => (
        <article key={p.id}>
          <h4>
            {p.title} · {p.state}
          </h4>
          <DevelopmentPlan plan={p} session={session} onChange={loadCompany} />
          <label>
            Trilha
            <select
              disabled={!can("workflow.manage") || p.state !== "ACTIVE"}
              value={p.route || ""}
              onChange={(e) => route(p, e.target.value)}
            >
              <option value="" disabled>
                Aguardando classificação DISEC
              </option>
              {routes.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          </label>
          {p.interactions.map((i) => (
            <p key={i.id}>
              {i.kind}: {i.body}
            </p>
          ))}
          {can("workflow.manage") && p.state === "ACTIVE" && (
            <div className="modal-actions">
              <button
                className="button secondary"
                onClick={() => interaction(p)}
              >
                Registrar reunião
              </button>
              <button
                className="button secondary"
                onClick={() => transition("plans", p, "COMPLETED")}
              >
                Concluir plano
              </button>
            </div>
          )}
        </article>
      ))}
        </>
      )}
      {["disec", "supervision"].includes(focus) && (
        <>
      <h3>Revisões preservadas</h3>
      {!data.revisions.length && <p>Nenhuma reavaliação pendente para a empresa selecionada.</p>}
      {data.revisions.map((r) => (
        <article key={r.id}>
          <p>
            {r.original_reference} · {r.state} · {r.reason}
          </p>
          {r.replacement_analysis_id && (
            <p>Nova análise: {r.replacement_analysis_id}</p>
          )}
          {can("evaluation.approve") && (
            <div className="modal-actions">
              {(r.state === "REQUESTED"
                ? ["AUTHORIZED", "REJECTED"]
                : r.state === "AUTHORIZED"
                  ? ["COMPLETED"]
                  : []
              ).map((state) => (
                <button
                  key={state}
                  className="button secondary"
                  onClick={() => transition("revisions", r, state)}
                >
                  {state}
                </button>
              ))}
            </div>
          )}
          {can("evaluation.publish") && r.replacement_id && (
            <button
              className="button secondary"
              onClick={() => publish(r.replacement_id)}
            >
              Liberar resultado aprovado
            </button>
          )}
        </article>
      ))}
      {can("evaluation.publish") && (
        <button
          className="button secondary"
          disabled={!companies.find((company) => company.id === selected)?.disecApproved?.evaluationId}
          onClick={() =>
            publish(
              companies.find((company) => company.id === selected).disecApproved
                .evaluationId,
            )
          }
        >
          Liberar resultado DISEC aprovado da empresa selecionada
        </button>
      )}
        </>
      )}
      {["capture", "supervision"].includes(focus) && conversion && (
        <div className="modal-backdrop">
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-label="Converter inscrição"
          >
            <div className="modal-header">
              <h2>Converter inscrição validada</h2>
              <button
                className="icon-button"
                onClick={() => setConversion(null)}
                aria-label="Fechar conversão"
              >
                ×
              </button>
            </div>
            <form className="modal-body" onSubmit={convert}>
              <label>
                Associar empresa existente
                <select
                  value={existing}
                  onChange={(e) => setExisting(e.target.value)}
                >
                  <option value="">Criar nova startup</option>
                  {companies.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              {!existing && (
                <>
                  {[
                    ["name", "Nome"],
                    ["city", "Cidade"],
                    ["sector", "Setor"],
                    ["document", "CPF ou CNPJ"],
                  ].map(([key, label]) => (
                    <label key={key}>
                      {label}
                      <input
                        required
                        value={startup[key]}
                        onChange={(e) =>
                          setStartup({ ...startup, [key]: e.target.value })
                        }
                      />
                    </label>
                  ))}
                  <label>
                    Identificação
                    <select
                      value={startup.documentType}
                      onChange={(e) =>
                        setStartup({ ...startup, documentType: e.target.value })
                      }
                    >
                      <option>CNPJ</option>
                      <option>CPF</option>
                    </select>
                  </label>
                </>
              )}
              <label>
                <input
                  type="checkbox"
                  checked={grantManager}
                  onChange={(e) => setGrantManager(e.target.checked)}
                />
                Conceder ao autor o perfil de gestor desta startup
              </label>
              <p>
                A submissão original será preservada. Dados jurídicos e
                duplicidade serão verificados no servidor.
              </p>
              <button className="button primary">Confirmar conversão</button>
            </form>
          </section>
        </div>
      )}
    </section>
  );
}
