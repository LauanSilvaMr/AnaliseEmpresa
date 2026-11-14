import React, { useEffect, useState } from "react";
import { api } from "./api.js";
import {
  profileFields,
  validateProfilePatch,
} from "../shared/enterprise-profile.mjs";
export default function CompanyProfile({ startupId }) {
  const [data, setData] = useState(null),
    [values, setValues] = useState({}),
    [editing, setEditing] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const url = "/enterprise/startups/" + startupId + "/profile";
  async function load() {
    const d = await api(url);
    setData(d);
    setValues(d.data);
  }
  useEffect(() => {
    let alive = true;
    setData(null);
    setEditing(false);
    setError("");
    api(url)
      .then((d) => {
        if (alive) {
          setData(d);
          setValues(d.data);
        }
      })
      .catch((e) => {
        if (alive) setError(e.message);
      });
    return () => {
      alive = false;
    };
  }, [startupId]);
  async function save(e) {
    e.preventDefault();
    setError("");
    try {
      const patch = Object.fromEntries(
        Object.entries(values).filter(
          ([k, v]) => data.fields[k]?.write && v !== (data.data[k] || ""),
        ),
      );
      await api(url, {
        method: "POST",
        body: { patch: validateProfilePatch(patch), revision: data.revision },
      });
      setEditing(false);
      setNotice(
        "Cadastro atualizado. Alteração registrada e encaminhada ao acompanhamento.",
      );
      await load();
    } catch (e) {
      setError(e.message);
    }
  }
  return (
    <section>
      <h3>Cadastro empresarial</h3>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {data && (
        <>
          {data.identity && (
            <p>
              {data.identity.type}: {data.identity.document} · Identidade
              preservada
              {data.identity.registry?.source
                ? " · " + data.identity.registry.source
                : ""}
            </p>
          )}
          {Object.values(data.fields).some((f) => f.write) && (
            <button
              className="button secondary"
              onClick={() => {
                setValues(data.data);
                setEditing(!editing);
              }}
            >
              {editing ? "Cancelar edição" : "Editar cadastro completo"}
            </button>
          )}
          {editing ? (
            <form aria-label="Cadastro empresarial autorizado" onSubmit={save}>
              {Object.entries(profileFields)
                .filter(([k]) => data.fields[k]?.read)
                .map(([k, f]) => (
                  <label key={k} htmlFor={"profile-" + startupId + "-" + k}>
                    {f.label}
                    {f.required ? " *" : ""}
                    {f.multiline ? (
                      <textarea
                        id={"profile-" + startupId + "-" + k}
                        name={k}
                        aria-label={f.label}
                        disabled={!data.fields[k].write}
                        maxLength={f.max}
                        minLength={f.min}
                        required={f.required}
                        value={values[k] || ""}
                        onChange={(e) =>
                          setValues({ ...values, [k]: e.target.value })
                        }
                      />
                    ) : f.options ? (
                      <select
                        id={"profile-" + startupId + "-" + k}
                        name={k}
                        aria-label={f.label}
                        disabled={!data.fields[k].write}
                        required={f.required}
                        value={values[k] || ""}
                        onChange={(e) =>
                          setValues({ ...values, [k]: e.target.value, ...(k === "summaryMode" && e.target.value === "OMITTED" ? {summary:""} : {}) })
                        }
                      >
                        <option value="">Selecione</option>
                        {f.options.map((o) => (
                          <option key={o} value={o}>{k === "summaryMode" ? ({DESCRIBED:"Descrever o problema",OMITTED:"Não informar agora"}[o] || o) : o}</option>
                        ))}
                      </select>
                    ) : (
                      <input
                        id={"profile-" + startupId + "-" + k}
                        name={k}
                        aria-label={f.label}
                        disabled={!data.fields[k].write}
                        type={f.type || "text"}
                        maxLength={f.max}
                        required={f.required}
                        value={values[k] || ""}
                        onChange={(e) =>
                          setValues({ ...values, [k]: e.target.value })
                        }
                      />
                    )}
                  </label>
                ))}
              <button className="button primary">Salvar cadastro</button>
            </form>
          ) : (
            <details>
              <summary>Dados empresariais e tecnológicos</summary>
              <dl>
                {Object.entries(profileFields)
                  .filter(([k]) => data.fields[k]?.read)
                  .map(([k, f]) => (
                    <React.Fragment key={k}>
                      <dt>{f.label}</dt>
                      <dd>{k === "summaryMode" ? ({DESCRIBED:"Descrição informada",OMITTED:"Não informada por opção"}[data.data[k]] || "Não informado") : data.data[k] || "Não informado"}</dd>
                    </React.Fragment>
                  ))}
              </dl>
            </details>
          )}
          <details>
            <summary>Histórico de alterações</summary>
            {(data.history || []).length ? (
              (data.history || []).map((h) => (
                <p key={h.id}>
                  {new Date(h.created_at).toLocaleString("pt-BR")} ·{" "}
                  {h.fields.map((k) => profileFields[k]?.label || k).join(", ")}
                </p>
              ))
            ) : (
              <p>Nenhuma alteração registrada.</p>
            )}
          </details>
        </>
      )}
    </section>
  );
}
