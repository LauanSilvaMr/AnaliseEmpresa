import { accountURL } from "./api.js";
import { accountRoleLabel } from "../shared/access-experience.mjs";
import CompanyProfile from "./CompanyProfile.jsx";
import DelegatedFields from "./DelegatedFields.jsx";
import DevelopmentPlan from "./DevelopmentPlan.jsx";
import { CompanyMessages } from "./CompanyRelationshipPanels.jsx";
import { NotificationBell } from "./GovernancePanels.jsx";
import React, { useEffect, useState } from "react";
import { api } from "./api.js";
import FormFields from "./QuestionnaireFields.jsx";
import { useSubmissionDraft } from "./useSubmissionDraft.js";
import { roleActions } from "../shared/permissions.mjs";
export default function EnterprisePortal({ session }) {
  const [data, setData] = useState(null),
    [error, setError] = useState(""),
    [email, setEmail] = useState(""),
    [rights, setRights] = useState([]),
    [notice, setNotice] = useState(""),
    [reevaluationReason, setReevaluationReason] = useState("");
  const can = (a) => session.capabilities.some((c) => c.action === a),
    draft = useSubmissionDraft("/captacao/submissions", () => load());
  async function load() {
    const d = await api("/portal");
    setData(d);
  }
  useEffect(() => {
    load().catch((e) => setError(e.message));
  }, []);
  async function start(p) {
    try {
      await draft.save();
      let s = data.submissions.find(
        (s) => s.publication_id === p.id && s.state === "DRAFT",
      );
      if (!s)
        s = await api("/captacao/submissions", {
          method: "POST",
          body: { publicationId: p.id, startupId: data.company.id },
        });
      draft.open({ ...s, state: "DRAFT", definition: p.definition });
      await load();
    } catch (e) {
      setError(e.message);
    }
  }
  async function uploadDocument(d, file) {
    if (!file) return;
    setError("");
    try {
      if (file.size > 10 * 1024 * 1024) throw Error("Arquivo de até 10 MB.");
      const content = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result.split(",")[1]);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      await api("/files", {
        method: "POST",
        body: {
          documentId: d.id,
          name: file.name,
          mime: file.type,
          data: content,
        },
      });
      await load();
    } catch (e) {
      setError(e.message);
    }
  }
  async function transition(kind, row, state) {
    const reason = window.prompt("Motivo ou observação (mínimo 8 caracteres)");
    if (!reason) return;
    try {
      await api("/workflow/" + kind + "/" + row.id + "/transition", {
        method: "POST",
        body: { revision: row.revision, state, reason },
      });
      await load();
    } catch (e) {
      setError(e.message);
    }
  }
  async function invite(e) {
    e.preventDefault();
    try {
      const parent = session.assignments.find(
        (a) => a.role === "GESTOR_STARTUP" && a.startupId === data.company.id,
      );
      await api("/identity/invitations", {
        method: "POST",
        body: {
          login: email,
          role: "COLABORADOR",
          actions: rights,
          context: "ENTERPRISE",
          startupId: data.company.id,
          parentId: parent?.id,
        },
      });
      setEmail("");
      setRights([]);
      setNotice("Convite enfileirado para entrega.");
    } catch (e) {
      setError(e.message);
    }
  }
  async function revoke(member) {
    if (
      !window.confirm("Revogar o acesso desta pessoa somente a esta empresa?")
    )
      return;
    try {
      await api(
        "/portal/startups/" +
          data.company.id +
          "/collaborators/" +
          encodeURIComponent(member.id) +
          "/revoke",
        { method: "POST", body: {} },
      );
      await load();
    } catch (e) {
      setError(e.message);
    }
  }
  if (!data)
    return (
      <section className="card criterion-editor">
        <h2>Portal empresarial</h2>
        <p>{error || "Carregando…"}</p>
      </section>
    );
  return (
    <section className="card criterion-editor">
      <div className="card-heading">
        <h2>{data.company.name || "Portal empresarial"}</h2>
        <NotificationBell />
        <button
          className="button secondary"
          onClick={() => load().catch((e) => setError(e.message))}
        >
          Atualizar
        </button>
      </div>
      <p>Seu perfil: {accountRoleLabel(session)}. As ações abaixo seguem as permissões concedidas nesta empresa.</p>
      {(error || draft.error) && <p role="alert">{error || draft.error}</p>}
      {(notice || draft.notice) && (
        <p role="status">{notice || draft.notice}</p>
      )}
      {(can("enterprise.profile.read")||can("enterprise.fields.read"))&&<CompanyProfile startupId={data.company.id}/>}
      {(can("enterprise.collaborator.manage")||can("enterprise.fields.read"))&&<DelegatedFields session={session} startupId={data.company.id} members={data.members}/>}
      {can("enterprise.submission.write") && (
        <>
          <h3>Questionários disponíveis</h3>
          {data.publications.length === 0 && (
            <p>Nenhum questionário disponível.</p>
          )}
          {data.publications.map((p) => (
            <div className="team-row" key={p.id}>
              <strong>{p.definition.title}</strong>
              <button className="button secondary" onClick={() => start(p)}>
                Responder
              </button>
            </div>
          ))}
        </>
      )}
      {draft.active && (
        <>
          <h3>{draft.active.definition.title}</h3>
          <FormFields
            definition={draft.active.definition}
            submissionId={draft.active.id}
            answers={draft.answers}
            setAnswers={draft.setAnswers}
            disabled={draft.active.state !== "DRAFT"}
          />
          {draft.active.state === "DRAFT" && (
            <div className="modal-actions">
              <button
                className="button secondary"
                disabled={draft.busy}
                onClick={() => draft.save().catch(() => {})}
              >
                Salvar rascunho
              </button>
              <button
                className="button primary"
                disabled={draft.busy}
                onClick={() => draft.save(true).catch(() => {})}
              >
                Enviar respostas
              </button>
            </div>
          )}
        </>
      )}
      {can("enterprise.submission.read") && (
        <>
          <h3>Respostas enviadas</h3>
          {data.submissions
            .filter((s) => s.state === "SUBMITTED")
            .map((s) => (
              <p key={s.id}>
                {new Date(s.submitted_at).toLocaleString("pt-BR")} ·{" "}
                {s.triage_state}
              </p>
            ))}
        </>
      )}
      {can("enterprise.document.read") && (
        <>
          <h3>Pendências documentais</h3>
          {data.documents.length === 0 && (
            <p>Nenhuma solicitação documental.</p>
          )}
          {data.documents.map((d) => (
            <section key={d.id}>
              <h4>{d.title}</h4>
              <p>
                {d.reason} · {d.state}
                {d.due_at
                  ? " · " + new Date(d.due_at).toLocaleDateString("pt-BR")
                  : ""}
              </p>
              {d.evidence.map((a) => (
                <p key={a.id}>
                  <a
                    href={accountURL("/api/files/" + a.id)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {a.name}
                  </a>
                </p>
              ))}
              {can("enterprise.document.write") &&
                ["REQUESTED", "REJECTED", "CORRECTION"].includes(d.state) && (
                  <>
                    <input
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg"
                      onChange={(e) => uploadDocument(d, e.target.files[0])}
                    />
                    <button
                      className="button secondary"
                      disabled={!d.evidence.length}
                      onClick={() => transition("documents", d, "SENT")}
                    >
                      Enviar para análise
                    </button>
                  </>
                )}
            </section>
          ))}
        </>
      )}
      {can("enterprise.workflow.read") && <CompanyMessages startupId={data.company.id} session={session}/>}
      {can("enterprise.workflow.read") && (
        <>
          <h3>Acompanhamento</h3>
          {data.plans.length === 0 && <p>Nenhum plano disponível.</p>}
          {data.plans.map((p) => (
            <section key={p.id}>
              <h4>
                {p.title} · {p.route || "Aguardando classificação DISEC"}
              </h4>
              <p>{p.state}</p>
              <DevelopmentPlan plan={p} session={session} onChange={load} />
              {p.interactions.map((i) => (
                <p key={i.id}>
                  {new Date(i.created_at).toLocaleDateString("pt-BR")} ·{" "}
                  {i.kind}: {i.body}
                </p>
              ))}
            </section>
          ))}
        </>
      )}
      {can("enterprise.results.read") && (
        <>
          <h3>Resultados liberados</h3>
          {data.results.length === 0 && (
            <p>Nenhum resultado foi liberado para a empresa.</p>
          )}
          {data.results.map((r) => (
            <p key={r.id}>
              Metodologia v{r.snapshot.methodVersion} · Nota{" "}
              {r.snapshot.score ?? "—"} · {r.snapshot.route || "—"} · Publicado
              em {new Date(r.published_at).toLocaleDateString("pt-BR")}
            </p>
          ))}
        </>
      )}
      {can("enterprise.evaluation.request") && data.results.length > 0 && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await api(
                "/portal/startups/" + data.company.id + "/reevaluation",
                { method: "POST", body: { reason: reevaluationReason } },
              );
              setReevaluationReason("");
              setNotice(
                "Pedido de reavaliação registrado para análise e autorização.",
              );
            } catch (e) {
              setError(e.message);
            }
          }}
        >
          <h3>Solicitar reavaliação</h3>
          <label>
            Novas evidências e justificativa
            <textarea
              required
              minLength={10}
              maxLength={2000}
              value={reevaluationReason}
              onChange={(e) => setReevaluationReason(e.target.value)}
            />
          </label>
          <button className="button secondary">
            Encaminhar pedido de reavaliação
          </button>
        </form>
      )}
      {can("enterprise.collaborator.manage") && (
        <>
          <h3>Colaboradores autorizados</h3>
          {data.members.map((m) => (
            <div className="team-row" key={m.id}>
              <span>
                {m.name} · {m.login} · {m.active ? "Ativo" : "Revogado"}
              </span>
              {m.active && m.id !== session.actor.id && (
                <button className="button secondary" onClick={() => revoke(m)}>
                  Revogar vínculo
                </button>
              )}
            </div>
          ))}
          <form onSubmit={invite}>
            <label>
              E-mail do colaborador
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            <fieldset>
              <legend>Permissões concedidas</legend>
              {roleActions.COLABORADOR.filter(can).map((action) => (
                <label key={action}>
                  <input
                    type="checkbox"
                    checked={rights.includes(action)}
                    onChange={(e) =>
                      setRights(
                        e.target.checked
                          ? [...rights, action]
                          : rights.filter((a) => a !== action),
                      )
                    }
                  />
                  {action}
                </label>
              ))}
            </fieldset>
            <button className="button primary" disabled={!rights.length}>
              Convidar colaborador
            </button>
          </form>
        </>
      )}
    </section>
  );
}
