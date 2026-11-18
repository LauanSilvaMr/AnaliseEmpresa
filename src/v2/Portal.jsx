import React, { useEffect, useState } from "react";
import { allowed, api, rows, useResource } from "./client";
import { Field, Notice, Empty, useAction } from "./ui";
import FormRenderer from "./FormRenderer";

export default function Portal({ actor }) {
  const companies = useResource("/portal/companies"),
    [companyId, setCompanyId] = useState(""),
    [tab, setTab] = useState("profile");
  useEffect(() => {
    if (!companyId && rows(companies.data, "companies").length)
      setCompanyId(rows(companies.data, "companies")[0].id);
  }, [companies.data, companyId]);
  const company = useResource(
    companyId ? `/portal/companies/${companyId}` : null,
  );
  return (
    <section>
      <h1>Portal da empresa</h1>
      <p className="v2-description">
        Atualize o perfil, envie documentos e acompanhe solicitações e
        resultados liberados.
      </p>
      <Notice error={companies.error} loading={companies.loading} />
      <Field label="Empresa">
        <select
          value={companyId}
          onChange={(e) => setCompanyId(e.target.value)}
        >
          <option value="">Selecione uma empresa</option>
          {rows(companies.data, "companies").map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </Field>
      {!companies.loading && !rows(companies.data, "companies").length && (
        <Empty>Nenhuma empresa vinculada à sua conta.</Empty>
      )}
      {companyId && (
        <>
          <nav aria-label="Seções da empresa" className="v2-tabs">
            {[
              ["profile", "Perfil e resultados"],
              ["submissions", "Formulários"],
              ["documents", "Documentos"],
              ["requests", "Solicitações"],
            ].map(([id, label]) => (
              <button
                key={id}
                aria-current={tab === id ? "page" : undefined}
                onClick={() => setTab(id)}
              >
                {label}
              </button>
            ))}
          </nav>
          <Notice error={company.error} loading={company.loading} />
          {tab === "profile" && company.data && (
            <Profile
              key={companyId}
              company={company.data}
              canWrite={allowed(actor, "portal.write")}
              reload={company.reload}
            />
          )}
          {tab === "submissions" && (
            <Submissions
              key={companyId}
              companyId={companyId}
              canWrite={
                allowed(actor, "portal.write") ||
                allowed(actor, "questionnaires.submit")
              }
            />
          )}
          {tab === "documents" && (
            <Documents
              key={companyId}
              companyId={companyId}
              canWrite={allowed(actor, "portal.write")}
            />
          )}
          {tab === "requests" && (
            <Requests
              key={companyId}
              companyId={companyId}
              canWrite={allowed(actor, "portal.write")}
              canReview={allowed(actor, "submissions.review")}
            />
          )}
        </>
      )}
    </section>
  );
}

function Profile({ company, canWrite, reload }) {
  const action = useAction();
  return (
    <div className="v2-columns">
      <div className="v2-panel">
        <h2>Perfil empresarial</h2>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const body = Object.fromEntries(new FormData(e.currentTarget));
            const data = await action.run(
              () =>
                api(`/portal/companies/${company.id}/profile`, {
                  method: "PATCH",
                  body,
                }),
              "Perfil atualizado.",
            );
            if (data) reload();
          }}
        >
          <Field
            label="Nome da empresa"
            name="name"
            defaultValue={company.name || ""}
            required
            disabled
          />
          <Field
            label="Setor"
            name="sector"
            defaultValue={company.sector || ""}
            disabled
          />
          <Field
            label="Cidade"
            name="city"
            defaultValue={company.city || ""}
            disabled
          />
          <Field
            label="Site"
            name="website"
            type="url"
            defaultValue={company.profile?.website || ""}
            disabled={!canWrite}
          />
          <Field
            label="Contato"
            name="contactName"
            defaultValue={company.profile?.contactName || ""}
            disabled={!canWrite}
          />
          <Field
            label="E-mail do contato"
            name="contactEmail"
            type="email"
            defaultValue={company.profile?.contactEmail || ""}
            disabled={!canWrite}
          />
          <Field
            label="Telefone"
            name="phone"
            defaultValue={company.profile?.phone || ""}
            disabled={!canWrite}
          />
          <Field
            label="Endereço"
            name="address"
            defaultValue={company.profile?.address || ""}
            disabled={!canWrite}
          />
          <Field label="Descrição">
            <textarea
              name="description"
              defaultValue={company.profile?.description || ""}
              disabled={!canWrite}
            />
          </Field>
          {canWrite && (
            <button className="v2-primary" disabled={action.busy}>
              Salvar perfil
            </button>
          )}
        </form>
        <Notice {...action} />
      </div>
      <section>
        <h2>Resultados liberados</h2>
        {(company.results || []).map((result, index) => (
          <article className="v2-panel" key={result.id || index}>
            <h3>
              {result.title ||
                result.methodVersion ||
                result.method_version ||
                "Avaliação aprovada"}
            </h3>
            <p>Nota: {result.score ?? "—"}</p>
            <p>{result.summary || result.status}</p>
          </article>
        ))}
        {!company.results?.length && (
          <Empty>Os resultados aparecerão após a liberação pela equipe.</Empty>
        )}
      </section>
    </div>
  );
}

function Submissions({ companyId, canWrite }) {
  const documents = useResource(`/portal/companies/${companyId}/documents`);
  const resource = useResource(`/portal/companies/${companyId}/submissions`),
    forms = useResource("/portal/forms"),
    action = useAction();
  const [formId, setFormId] = useState(""),
    [submission, setSubmission] = useState(null),
    [answers, setAnswers] = useState({});
  const selectedForm = rows(forms.data, "forms").find(
    (f) => (f.versionId || f.id) === formId,
  );
  const immutable =
    submission &&
    [
      "SUBMITTED",
      "submitted",
      "FINAL",
      "FINALIZED",
      "ENVIADO",
      "APPROVED",
      "approved",
    ].includes(submission.state || submission.status);
  async function save() {
    const data = await action.run(
      () =>
        api(
          submission
            ? `/portal/companies/${companyId}/submissions/${submission.id}`
            : `/portal/companies/${companyId}/submissions`,
          {
            method: submission ? "PUT" : "POST",
            body: { versionId: formId, answers },
          },
        ),
      "Rascunho salvo.",
    );
    if (data) {
      setSubmission(data.submission || data);
      resource.reload();
    }
    return data;
  }
  return (
    <div className="v2-columns">
      <aside>
        <h2>Envios da empresa</h2>
        <Notice error={resource.error} loading={resource.loading} />
        <div className="v2-list">
          {rows(resource.data, "submissions").map((item) => (
            <button
              key={item.id}
              onClick={() => {
                setSubmission(item);
                setFormId(item.versionId || item.version_id);
                setAnswers(item.answers || {});
              }}
            >
              {item.title || "Formulário"}
              <br />
              <span className="v2-muted">{item.state || item.status}</span>
            </button>
          ))}
        </div>
        {!resource.loading && !rows(resource.data, "submissions").length && (
          <Empty>Nenhum formulário enviado.</Empty>
        )}
        <button
          onClick={() => {
            setSubmission(null);
            setFormId("");
            setAnswers({});
          }}
        >
          Novo preenchimento
        </button>
      </aside>
      <div>
        <h2>{immutable ? "Consulta do envio" : "Preencher formulário"}</h2>
        <Notice error={forms.error} loading={forms.loading} />
        <Field label="Formulário disponível">
          <select
            value={formId}
            disabled={Boolean(submission)}
            onChange={(e) => {
              setFormId(e.target.value);
              setAnswers({});
            }}
          >
            <option value="">Selecione</option>
            {rows(forms.data, "forms").map((form) => (
              <option
                key={form.versionId || form.id}
                value={form.versionId || form.id}
              >
                {form.title}
              </option>
            ))}
          </select>
        </Field>
        {selectedForm && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const saved = await save();
              if (!saved) return;
              const savedSubmission = saved.submission || saved;
              const data = await action.run(
                () =>
                  api(
                    `/portal/companies/${companyId}/submissions/${savedSubmission.id}/submit`,
                    { method: "POST", body: {} },
                  ),
                "Formulário enviado.",
              );
              if (data) {
                setSubmission({ ...savedSubmission, state: "SUBMITTED" });
                resource.reload();
              }
            }}
          >
            <FormRenderer
              schema={selectedForm.schema}
              answers={answers}
              onChange={setAnswers}
              documents={rows(documents.data, "documents")}
              disabled={!canWrite || immutable}
            />
            {canWrite && !immutable && (
              <div className="v2-actions">
                <button type="button" disabled={action.busy} onClick={save}>
                  Salvar rascunho
                </button>
                <button className="v2-primary" disabled={action.busy}>
                  Enviar formulário
                </button>
              </div>
            )}
          </form>
        )}
        <Notice {...action} />
      </div>
    </div>
  );
}

function Documents({ companyId, canWrite }) {
  const base = `/portal/companies/${companyId}/documents`,
    resource = useResource(base),
    action = useAction(),
    [file, setFile] = useState(null);
  async function upload(e) {
    e.preventDefault();
    if (!file) return;
    await action.run(async () => {
      if (file.size > 4 * 1024 * 1024)
        throw new Error("O documento deve ter até 4 MB.");
      const contentBase64 = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result.split(",")[1]);
        reader.onerror = () =>
          reject(new Error("Não foi possível ler o documento."));
        reader.readAsDataURL(file);
      });
      const data = await api(base, {
        method: "POST",
        body: {
          name: file.name,
          mimeType: file.type || "application/octet-stream",
          contentBase64,
        },
      });
      resource.reload();
      return data;
    }, "Documento enviado.");
  }
  return (
    <div>
      <h2>Documentos privados</h2>
      <Notice {...resource} />
      {canWrite && (
        <form onSubmit={upload} className="v2-form v2-panel">
          <Field label="Documento (até 4 MB)">
            <input
              type="file"
              required
              onChange={(e) => setFile(e.target.files[0] || null)}
            />
          </Field>
          <button className="v2-primary" disabled={action.busy || !file}>
            Enviar documento
          </button>
        </form>
      )}
      <Notice {...action} />
      <div className="v2-table-wrap">
        <table>
          <thead>
            <tr>
              <th scope="col">Documento</th>
              <th scope="col">Tipo</th>
              <th scope="col">Download</th>
            </tr>
          </thead>
          <tbody>
            {rows(resource.data, "documents").map((document) => (
              <tr key={document.id}>
                <td>{document.name || document.filename}</td>
                <td>{document.mimeType || document.mime_type}</td>
                <td>
                  <button
                    onClick={() =>
                      action.run(async () => {
                        const result = await api(
                          `${base}/${document.id}/content`,
                        );
                        const bytes = Uint8Array.from(
                          atob(result.contentBase64),
                          (char) => char.charCodeAt(0),
                        );
                        const url = URL.createObjectURL(
                          new Blob([bytes], { type: result.mimeType }),
                        );
                        const link = window.document.createElement("a");
                        link.href = url;
                        link.download = result.name;
                        link.click();
                        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
                        return result;
                      }, "Documento disponível para download.")
                    }
                    disabled={action.busy}
                  >
                    Baixar documento
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!resource.loading && !rows(resource.data, "documents").length && (
        <Empty>Nenhum documento enviado.</Empty>
      )}
    </div>
  );
}

function Requests({ companyId, canWrite, canReview }) {
  const base = `/portal/companies/${companyId}/requests`,
    resource = useResource(base),
    action = useAction();
  return (
    <div className="v2-columns">
      <div>
        <h2>Solicitações</h2>
        <Notice {...resource} />
        {rows(resource.data, "requests").map((request) => (
          <article key={request.id} className="v2-panel">
            <h3>{request.subject}</h3>
            <p className="v2-muted">{request.status}</p>
            <p>{request.message}</p>
            {request.response && (
              <p className="v2-spacer">Resposta: {request.response}</p>
            )}
            {canReview && (
              <form
                className="v2-spacer"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const fields = Object.fromEntries(
                    new FormData(e.currentTarget),
                  );
                  const data = await action.run(
                    () =>
                      api(base, {
                        method: "PATCH",
                        body: { id: request.id, ...fields },
                      }),
                    "Solicitação atualizada.",
                  );
                  if (data) resource.reload();
                }}
              >
                <Field label="Situação">
                  <select name="status" defaultValue={request.status}>
                    <option value="OPEN">Aberta</option>
                    <option value="IN_PROGRESS">Em andamento</option>
                    <option value="RESOLVED">Resolvida</option>
                  </select>
                </Field>
                <Field label="Resposta">
                  <textarea
                    name="response"
                    defaultValue={request.response || ""}
                  />
                </Field>
                <button disabled={action.busy}>Salvar resposta</button>
              </form>
            )}
          </article>
        ))}
        {!resource.loading && !rows(resource.data, "requests").length && (
          <Empty>Nenhuma solicitação aberta.</Empty>
        )}
      </div>
      {canWrite && (
        <div className="v2-panel">
          <h2>Nova solicitação</h2>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const form = e.currentTarget,
                body = Object.fromEntries(new FormData(form));
              const data = await action.run(
                () => api(base, { method: "POST", body }),
                "Solicitação enviada.",
              );
              if (data) {
                form.reset();
                resource.reload();
              }
            }}
          >
            <Field label="Assunto" name="subject" required />
            <Field label="Mensagem">
              <textarea name="message" required />
            </Field>
            <button className="v2-primary" disabled={action.busy}>
              Enviar solicitação
            </button>
          </form>
        </div>
      )}
      <Notice {...action} />
    </div>
  );
}
