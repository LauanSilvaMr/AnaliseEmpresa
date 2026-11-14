import { accountURL } from "./api.js";
import MentorAvailability from "./MentorAvailability.jsx";
import React, { useEffect, useState } from "react";
import { api } from "./api.js";
const stateNames = {
  OPEN: "Planejada",
  DOING: "Em andamento",
  WAITING_EVIDENCE: "Aguardando evidência",
  REVIEW: "Em revisão",
  DONE: "Concluída",
  CANCELLED: "Cancelada",
};
export async function uploadPrivate(file, parent) {
  if (file.size > 10 * 1024 * 1024) throw Error("Arquivo de até 10 MB.");
  const data = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(",")[1]);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
  return api("/files", {
    method: "POST",
    body: { ...parent, name: file.name, mime: file.type, data },
  });
}
function Fields({ fields }) {
  return fields.map(([name, label, type = "text", min]) => (
    <label key={name}>
      {label}
      {type === "textarea" ? (
        <textarea name={name} required minLength={min || 1} maxLength={10000} />
      ) : (
        <input
          name={name}
          type={type}
          required
          min={type === "number" ? undefined : min}
          step={type === "number" ? "any" : undefined}
        />
      )}
    </label>
  ));
}
export default function DevelopmentPlan({ plan, session, onChange }) {
  const [people, setPeople] = useState([]);
  const [mentors, setMentors] = useState([]),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [reason, setReason] = useState("");
  const staff = session.capabilities.some(
      (c) => c.action === "workflow.manage",
    ),
    editable = staff && plan.state === "ACTIVE";
  const manager = session.assignments?.some(
    (a) =>
      a.role === "GESTOR_STARTUP" &&
      a.startupId === session.activeContext.startupId,
  );
  const enterpriseWrite = session.capabilities.some(
    (c) => c.action === "enterprise.workflow.write",
  );
  async function loadMentors() {
    if (staff) setMentors((await api("/development/mentors")).items);
  }
  useEffect(() => {
    loadMentors().catch((e) => setError(e.message));
    if (staff && plan.startup_id)
      api("/workflow/startups/" + plan.startup_id + "/people")
        .then((r) => setPeople(r.items))
        .catch((e) => setError(e.message));
  }, []);
  async function run(path, body) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api(path, { method: "POST", body });
      await onChange();
      setNotice("Registro salvo.");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  function submit(event, path, transform = (x) => x) {
    event.preventDefault();
    run(path, transform(Object.fromEntries(new FormData(event.currentTarget))));
  }
  async function upload(task, file) {
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      await uploadPrivate(file, { taskId: task.id });
      await onChange();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section aria-label={"Desenvolvimento de " + plan.title}>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {plan.objectives && <p>Objetivos: {plan.objectives}</p>}
      {plan.next_evaluation_at && (
        <p>
          Próxima avaliação:{" "}
          {new Date(plan.next_evaluation_at).toLocaleDateString("pt-BR")}
        </p>
      )}
      {editable && mentors.map(m=><MentorAvailability key={m.id+":"+m.revision} mentor={m} onChange={loadMentors}/>)}
      {editable && (
        <details>
          <summary>Objetivos, riscos e próxima avaliação</summary>
          <form
            onSubmit={(e) =>
              submit(e, "/development/plans/" + plan.id + "/details", (b) => ({
                ...b,
                revision: plan.revision,
                nextEvaluationAt: b.nextEvaluationAt
                  ? new Date(b.nextEvaluationAt).toISOString()
                  : null,
              }))
            }
          >
            <label>
              Objetivos
              <textarea
                name="objectives"
                defaultValue={plan.objectives}
                maxLength={10000}
              />
            </label>
            <label>
              Riscos e recomendações internas
              <textarea
                name="risks"
                defaultValue={plan.risks}
                maxLength={10000}
              />
            </label>
            <label>
              Próxima avaliação
              <input name="nextEvaluationAt" type="datetime-local" />
            </label>
            <button className="button secondary" disabled={busy}>
              Salvar plano
            </button>
          </form>
        </details>
      )}
      {(staff || enterpriseWrite) && (
        <label>
          Observação sobre a atividade
          <input
            value={reason}
            minLength={8}
            maxLength={2000}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
      )}
      {(plan.tasks || []).map((t) => (
        <article key={t.id}>
          <h4>
            {t.title} · {stateNames[t.state]}
          </h4>
          {t.description && <p>{t.description}</p>}
          <p>
            Responsável: {t.assigned_to}
            {t.due_at
              ? " · Prazo: " + new Date(t.due_at).toLocaleString("pt-BR")
              : ""}
            {t.overdue ? " · Prazo vencido" : ""}
          </p>
          {(t.evidence || []).map((a) => (
            <p key={a.id}>
              <a href={accountURL("/api/files/" + a.id)} target="_blank" rel="noreferrer">
                {a.name}
              </a>
            </p>
          ))}
          {(editable ||
            (enterpriseWrite && t.assigned_to === session.actor.id)) &&
            !["DONE", "CANCELLED"].includes(t.state) && (
              <>
                {["OPEN", "DOING", "WAITING_EVIDENCE"].includes(t.state) && (
                  <label>
                    Enviar evidência
                    <input
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg"
                      disabled={busy}
                      onChange={(e) => upload(t, e.target.files[0])}
                    />
                  </label>
                )}
                <div className="modal-actions">
                  {(t.state === "REVIEW"
                    ? staff
                      ? ["DONE", "WAITING_EVIDENCE", "CANCELLED"]
                      : []
                    : [
                        "DOING",
                        "WAITING_EVIDENCE",
                        "REVIEW",
                        ...(!t.requires_evidence || staff ? ["DONE"] : []),
                        ...(staff ? ["CANCELLED"] : []),
                      ]
                  )
                    .filter((state) => state !== t.state)
                    .map((state) => (
                      <button
                        key={state}
                        className="button secondary"
                        disabled={busy || reason.trim().length < 8}
                        onClick={() =>
                          run("/workflow/tasks/" + t.id + "/transition", {
                            state,
                            revision: t.revision,
                            reason,
                          })
                        }
                      >
                        {stateNames[state]}
                      </button>
                    ))}
                </div>
              </>
            )}
        </article>
      ))}
      {editable && (
        <details>
          <summary>Criar atividade e entregável</summary>
          <form
            onSubmit={(e) =>
              submit(e, "/workflow/plans/" + plan.id + "/tasks", (b) => ({
                ...b,
                dueAt: b.dueAt ? new Date(b.dueAt).toISOString() : null,
                requiresEvidence: b.requiresEvidence === "on",
              }))
            }
          >
            <Fields
              fields={[
                ["title", "Título"],
                ["description", "Descrição e entregável", "textarea"],
              ]}
            />
            <label>
              Responsável
              <select
                name="assignedTo"
                aria-label="Responsável pela atividade"
                required
                defaultValue={session.actor.id}
              >
                {(people.length ? people : [session.actor]).map((person) => (
                  <option key={person.id} value={person.id}>
                    {person.name || "Usuário autenticado"}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Prazo
              <input type="datetime-local" name="dueAt" />
            </label>
            <label>
              Visibilidade
              <select name="visibility">
                <option value="INTERNAL">Somente equipe técnica</option>
                <option value="ENTERPRISE">Portal empresarial</option>
              </select>
            </label>
            <label>
              <input type="checkbox" name="requiresEvidence" />
              Exigir evidência e revisão antes da conclusão
            </label>
            <button className="button primary" disabled={busy}>
              Criar atividade
            </button>
          </form>
        </details>
      )}
      {(staff || manager) && (
        <>
          <h4>Metas e indicadores</h4>
          {!(plan.goals || []).length && <p>Nenhuma meta registrada.</p>}
          {(plan.goals || []).map((g) => (
            <div key={g.id}>
              <p>
                {g.title} · {g.indicator}: {g.current_value} / {g.target}{" "}
                {g.unit} · {g.state}
                {g.due_at
                  ? " · " + new Date(g.due_at).toLocaleDateString("pt-BR")
                  : ""}
              </p>
              {editable && g.state === "ACTIVE" && (
                <form
                  onSubmit={(e) =>
                    submit(
                      e,
                      "/development/goals/" + g.id + "/update",
                      (b) => ({
                        ...b,
                        value: Number(b.value),
                        revision: g.revision,
                        reason,
                      }),
                    )
                  }
                >
                  <label>
                    Valor observado
                    <input
                      required
                      type="number"
                      step="any"
                      name="value"
                      defaultValue={g.current_value}
                    />
                  </label>
                  <label>
                    Situação
                    <select name="state">
                      <option value="ACTIVE">Em acompanhamento</option>
                      <option value="COMPLETED">Concluída</option>
                      <option value="CANCELLED">Cancelada</option>
                    </select>
                  </label>
                  <button
                    className="button secondary"
                    disabled={busy || reason.trim().length < 8}
                  >
                    Registrar evolução
                  </button>
                </form>
              )}
            </div>
          ))}
          {editable && (
            <details>
              <summary>Propor meta mensurável</summary>
              <form
                onSubmit={(e) =>
                  submit(
                    e,
                    "/development/plans/" + plan.id + "/goals",
                    (b) => ({
                      ...b,
                      baseline: Number(b.baseline),
                      target: Number(b.target),
                      dueAt: b.dueAt ? new Date(b.dueAt).toISOString() : null,
                    }),
                  )
                }
              >
                <Fields
                  fields={[
                    ["title", "Meta"],
                    ["indicator", "Indicador"],
                    ["unit", "Unidade"],
                    ["baseline", "Valor inicial", "number"],
                    ["target", "Valor alvo", "number"],
                  ]}
                />
                <label>
                  Prazo
                  <input type="datetime-local" name="dueAt" />
                </label>
                <button className="button primary" disabled={busy}>
                  Criar meta
                </button>
              </form>
            </details>
          )}
          <h4>Reuniões e mentorias</h4>
          {!(plan.meetings || []).length && <p>Nenhum encontro agendado.</p>}
          {(plan.meetings || []).map((m) => (
            <details key={m.id}>
              <summary>
                {m.title} · {new Date(m.starts_at).toLocaleString("pt-BR")} ·{" "}
                {m.state}
              </summary>
              <p>
                {m.mentor_name} · {m.objectives}
              </p>
              {m.recommendations && <p>Recomendações: {m.recommendations}</p>}
              {m.deliverables && <p>Próximas ações: {m.deliverables}</p>}
              {editable && m.state === "SCHEDULED" && (
                <form
                  onSubmit={(e) =>
                    submit(
                      e,
                      "/development/meetings/" + m.id + "/update",
                      (b) => ({ ...b, revision: m.revision }),
                    )
                  }
                >
                  <Fields
                    fields={[
                      ["minutes", "Registro da sessão", "textarea", 8],
                      ["recommendations", "Recomendações", "textarea", 8],
                      [
                        "deliverables",
                        "Entregáveis e próximas ações",
                        "textarea",
                        3,
                      ],
                    ]}
                  />
                  <label>
                    Situação
                    <select name="state">
                      <option value="COMPLETED">Realizada</option>
                      <option value="CANCELLED">Cancelada</option>
                    </select>
                  </label>
                  <button className="button secondary" disabled={busy}>
                    Salvar registro da sessão
                  </button>
                </form>
              )}
            </details>
          ))}
        </>
      )}
      {(editable ||
        (manager &&
          session.capabilities.some(
            (c) => c.action === "enterprise.meeting.schedule",
          ) &&
          plan.state === "ACTIVE")) && (
        <>
          <details>
            <summary>Agendar reunião ou mentoria</summary>
            <form
              onSubmit={(e) =>
                submit(
                  e,
                  "/development/plans/" + plan.id + "/meetings",
                  (b) => ({
                    ...b,
                    mentorId: b.mentorId || null,
                    startsAt: new Date(b.startsAt).toISOString(),
                    endsAt: new Date(b.endsAt).toISOString(),
                  }),
                )
              }
            >
              <Fields
                fields={[
                  ["title", "Título"],
                  ["startsAt", "Início", "datetime-local"],
                  ["endsAt", "Fim", "datetime-local"],
                  ["objectives", "Objetivos e lacunas DISEC", "textarea", 8],
                  ["participants", "Participantes", "text", 3],
                ]}
              />
              <label>
                Mentor
                <select name="mentorId">
                  <option value="">Reunião sem mentor</option>
                  {mentors
                    .filter((m) => m.active)
                    .map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} · {m.specialties} · {m.availability}
                      </option>
                    ))}
                </select>
              </label>
              <button className="button primary" disabled={busy}>
                Agendar encontro
              </button>
            </form>
          </details>
          {editable && (
            <details>
              <summary>Cadastrar mentor</summary>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await run(
                    "/development/mentors",
                    Object.fromEntries(new FormData(e.currentTarget)),
                  );
                  await loadMentors();
                }}
              >
                <Fields
                  fields={[
                    ["name", "Nome"],
                    ["specialties", "Especialidades", "textarea", 3],
                    ["availability", "Disponibilidade"],
                  ]}
                />
                <button className="button secondary" disabled={busy}>
                  Cadastrar mentor
                </button>
              </form>
            </details>
          )}
        </>
      )}
    </section>
  );
}
