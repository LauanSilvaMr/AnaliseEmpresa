import React, { useState, useEffect } from "react";
import { api } from "./api.js";
import FormFields from "./QuestionnaireFields.jsx";
import { profileFields } from "../shared/enterprise-profile.mjs";
export default function DelegatedFields({ session, startupId, members = [] }) {
  const [resources, setResources] = useState([]),
    [active, setActive] = useState(null),
    [answers, setAnswers] = useState({}),
    [grants, setGrants] = useState([]),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [person, setPerson] = useState(""),
    [resource, setResource] = useState("PROFILE"),
    [fields, setFields] = useState([]),
    [write, setWrite] = useState(true),
    [expires, setExpires] = useState("");
  const can = (a) => session.capabilities.some((c) => c.action === a),
    manage = can("enterprise.collaborator.manage"),
    base = "/enterprise/startups/" + startupId;
  async function load() {
    if (can("enterprise.fields.read") || can("enterprise.submission.read"))
      setResources((await api(base + "/submissions")).items);
    if (manage) setGrants((await api(base + "/delegations")).items);
  }
  useEffect(() => {
    load().catch((e) => setError(e.message));
  }, [startupId]);
  async function open(id) {
    try {
      const d = await api(base + "/submissions/" + id);
      setActive(d);
      setAnswers(d.answers);
      setError("");
    } catch (e) {
      setError(e.message);
    }
  }
  async function save(e) {
    e.preventDefault();
    try {
      const patch = Object.fromEntries(
        Object.entries(answers).filter(
          ([k, v]) =>
            active.writable.includes(k) &&
            JSON.stringify(v) !== JSON.stringify(active.answers[k]),
        ),
      );
      if (!Object.keys(patch).length) return;
      await api(base + "/submissions/" + active.id, {
        method: "POST",
        body: { patch, revision: active.revision },
      });
      setNotice("Campos salvos. O envio definitivo cabe ao responsável.");
      await open(active.id);
    } catch (e) {
      setError(e.message);
    }
  }
  async function delegate(e) {
    e.preventDefault();
    try {
      const parent = session.assignments.find(
        (a) => a.role === "GESTOR_STARTUP" && a.startupId === startupId,
      );
      await api(base + "/delegations", {
        method: "POST",
        body: {
          userId: person,
          resourceType: resource === "PROFILE" ? "PROFILE" : "SUBMISSION",
          resourceId: resource === "PROFILE" ? startupId : resource,
          fields,
          operations: write ? ["read", "write"] : ["read"],
          parentId: parent?.id,
          expiresAt: new Date(expires).toISOString(),
        },
      });
      setNotice("Delegação registrada.");
      setFields([]);
      await load();
    } catch (e) {
      setError(e.message);
    }
  }
  const choices =
    resource === "PROFILE"
      ? Object.entries(profileFields).map(([id, f]) => ({ id, label: f.label }))
      : active?.id === resource
        ? active.definition.sections.flatMap((s) => s.questions)
        : [];
  return (
    <section>
      <h3>Campos delegados e questionários</h3>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {resources.map((r) => (
        <p key={r.id}>
          {r.title} · {r.state}{" "}
          <button className="button secondary" onClick={() => open(r.id)}>
            Abrir campos autorizados
          </button>
        </p>
      ))}
      {active && (
        <form onSubmit={save}>
          <FormFields
            definition={active.definition}
            answers={answers}
            setAnswers={setAnswers}
            submissionId={active.id}
            disabled={active.state !== "DRAFT"}
            writableFields={active.writable}
          />
          {active.state === "DRAFT" && active.writable.length > 0 && (
            <button className="button primary">
              Salvar campos autorizados
            </button>
          )}
        </form>
      )}
      {manage && (
        <details>
          <summary>Delegar preenchimento e consultar concessões</summary>
          <form onSubmit={delegate}>
            <label>
              Colaborador
              <select
                required
                value={person}
                onChange={(e) => setPerson(e.target.value)}
              >
                <option value="">Selecione</option>
                {members
                  .filter((m) => m.active && m.id !== session.actor.id)
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} · {m.login}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Recurso
              <select
                value={resource}
                onChange={(e) => {
                  setResource(e.target.value);
                  setFields([]);
                  if (e.target.value !== "PROFILE") open(e.target.value);
                }}
              >
                <option value="PROFILE">Cadastro empresarial</option>
                {resources.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.title} · {r.id}
                  </option>
                ))}
              </select>
            </label>
            <fieldset>
              <legend>Campos autorizados</legend>
              {choices.map((f) => (
                <label key={f.id}>
                  <input
                    type="checkbox"
                    checked={fields.includes(f.id)}
                    onChange={(e) =>
                      setFields(
                        e.target.checked
                          ? [...fields, f.id]
                          : fields.filter((k) => k !== f.id),
                      )
                    }
                  />
                  {f.label}
                </label>
              ))}
            </fieldset>
            <label>
              <input
                type="checkbox"
                checked={write}
                onChange={(e) => setWrite(e.target.checked)}
              />
              Permitir edição
            </label>
            <label>
              Válido até
              <input
                type="datetime-local"
                required
                value={expires}
                onChange={(e) => setExpires(e.target.value)}
              />
            </label>
            <button className="button primary" disabled={!fields.length}>
              Conceder campos
            </button>
          </form>
          {grants.map((g) => (
            <p key={g.id}>
              {g.userId} · {g.resourceType} · {g.field} · {g.operation} ·{" "}
              {g.revoked
                ? "Revogada"
                : new Date(g.expiresAt).toLocaleString("pt-BR")}
              {!g.revoked && (
                <button
                  className="button secondary"
                  onClick={async () => {
                    try {
                      await api("/enterprise/delegations/" + g.id + "/revoke", {
                        method: "POST",
                        body: {},
                      });
                      await load();
                    } catch (e) {
                      setError(e.message);
                    }
                  }}
                >
                  Revogar campo
                </button>
              )}
            </p>
          ))}
        </details>
      )}
    </section>
  );
}
