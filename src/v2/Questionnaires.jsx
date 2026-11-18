import React, { useState } from "react";
import { api, rows, useResource } from "./client";
import { Field, Notice, Empty, useAction } from "./ui";
import FormRenderer from "./FormRenderer";

const types = {
  texto: "Texto curto",
  longText: "Texto longo",
  number: "Número",
  percentage: "Percentual",
  date: "Data",
  singleChoice: "Escolha única",
  multipleChoice: "Múltipla escolha",
  scale: "Escala",
  contact: "Contato",
  upload: "Arquivo",
};
function move(list, index, offset) {
  const next = [...list],
    target = index + offset;
  if (target < 0 || target >= list.length) return list;
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}
const newSection = () => ({
  id: crypto.randomUUID(),
  title: "Nova seção",
  questions: [],
});
const newQuestion = () => ({
  id: crypto.randomUUID(),
  label: "Nova pergunta",
  type: "texto",
  required: false,
});

export default function Questionnaires() {
  const resource = useResource("/questionnaires"),
    action = useAction();
  const [document, setDocument] = useState({
      title: "",
      schema: { sections: [] },
    }),
    [publication, setPublication] = useState(null),
    [preview, setPreview] = useState(null);
  const [startupId, setStartupId] = useState(""),
    [expiresAt, setExpiresAt] = useState("");
  function sections(update) {
    setDocument((current) => ({
      ...current,
      schema: { ...current.schema, sections: update(current.schema.sections) },
    }));
  }
  function section(index, changes) {
    sections((list) =>
      list.map((value, at) =>
        at === index ? { ...value, ...changes } : value,
      ),
    );
  }
  function question(si, qi, changes) {
    sections((list) =>
      list.map((s, at) =>
        at === si
          ? {
              ...s,
              questions: s.questions.map((q, atq) =>
                atq === qi ? { ...q, ...changes } : q,
              ),
            }
          : s,
      ),
    );
  }
  const allQuestions = document.schema.sections.flatMap((s) => s.questions);
  async function open(id) {
    const data = await action.run(
      () => api(`/questionnaires/${id}`),
      "Questionário carregado.",
    );
    if (data) {
      setDocument(data);
      setPublication(null);
      setPreview(null);
    }
  }
  async function save() {
    const data = await action.run(
      () =>
        api(
          document.id ? `/questionnaires/${document.id}` : "/questionnaires",
          {
            method: document.id ? "PUT" : "POST",
            body: {
              title: document.title,
              schema: document.schema,
              ...(document.id ? { revision: document.revision } : {}),
            },
          },
        ),
      "Rascunho salvo.",
    );
    if (data) {
      setDocument(data.questionnaire || data);
      resource.reload();
    }
    return data;
  }
  return (
    <section>
      <h1>Questionários</h1>
      <p className="v2-description">
        Crie formulários por seção. Cada publicação preserva uma versão para
        consulta.
      </p>
      <Notice error={resource.error} loading={resource.loading} />
      <div className="v2-columns">
        <aside>
          <button
            onClick={() => {
              setDocument({ title: "", schema: { sections: [newSection()] } });
              setPublication(null);
              setPreview(null);
            }}
          >
            Novo questionário
          </button>
          <div className="v2-list v2-spacer">
            {rows(resource.data, "questionnaires").map((q) => (
              <button key={q.id} onClick={() => open(q.id)}>
                {q.title}
                <br />
                <span className="v2-muted">Revisão {q.revision ?? "—"}</span>
              </button>
            ))}
          </div>
          {!resource.loading &&
            !rows(resource.data, "questionnaires").length && (
              <Empty>Crie o primeiro questionário.</Empty>
            )}
          {document.versions?.length > 0 && (
            <div className="v2-spacer">
              <h2>Versões publicadas</h2>
              <div className="v2-list">
                {document.versions.map((version, index) => (
                  <button key={version.id} onClick={() => setPreview(version)}>
                    Versão {version.revision ?? version.version ?? index + 1}
                  </button>
                ))}
              </div>
            </div>
          )}
        </aside>
        <div>
          <Field
            label="Título do questionário"
            value={document.title}
            onChange={(e) =>
              setDocument((current) => ({ ...current, title: e.target.value }))
            }
            required
          />
          {document.schema.sections.map((s, si) => (
            <div className="v2-panel" key={s.id}>
              <Field
                label="Título da seção"
                value={s.title}
                onChange={(e) => section(si, { title: e.target.value })}
              />
              <div className="v2-actions">
                <button
                  aria-label={`Subir seção ${s.title}`}
                  disabled={si === 0}
                  onClick={() => sections((list) => move(list, si, -1))}
                >
                  Subir seção
                </button>
                <button
                  disabled={si === document.schema.sections.length - 1}
                  onClick={() => sections((list) => move(list, si, 1))}
                >
                  Descer seção
                </button>
                <button
                  className="v2-danger"
                  onClick={() =>
                    sections((list) => list.filter((_, at) => at !== si))
                  }
                >
                  Remover seção
                </button>
              </div>
              {s.questions.map((q, qi) => (
                <div className="v2-question" key={q.id}>
                  <Field
                    label="Pergunta"
                    value={q.label}
                    onChange={(e) =>
                      question(si, qi, { label: e.target.value })
                    }
                  />
                  <div className="v2-inline">
                    <Field label="Tipo de resposta">
                      <select
                        value={q.type}
                        onChange={(e) =>
                          question(si, qi, {
                            type: e.target.value,
                            ...(["singleChoice", "multipleChoice"].includes(
                              e.target.value,
                            ) && !q.options
                              ? { options: ["Opção 1"] }
                              : {}),
                          })
                        }
                      >
                        {Object.entries(types).map(([type, label]) => (
                          <option key={type} value={type}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <label className="v2-check">
                      <input
                        type="checkbox"
                        checked={q.required}
                        onChange={(e) =>
                          question(si, qi, { required: e.target.checked })
                        }
                      />
                      Resposta obrigatória
                    </label>
                  </div>
                  {["singleChoice", "multipleChoice"].includes(q.type) && (
                    <Field label="Opções (uma por linha)">
                      <textarea
                        value={(q.options || []).join("\n")}
                        onChange={(e) =>
                          question(si, qi, {
                            options: e.target.value.split("\n"),
                          })
                        }
                      />
                    </Field>
                  )}
                  {["number", "percentage", "scale"].includes(q.type) && (
                    <div className="v2-inline">
                      <Field
                        label="Valor mínimo"
                        type="number"
                        value={q.min ?? ""}
                        onChange={(e) =>
                          question(si, qi, {
                            min:
                              e.target.value === ""
                                ? undefined
                                : Number(e.target.value),
                          })
                        }
                      />
                      <Field
                        label="Valor máximo"
                        type="number"
                        value={q.max ?? ""}
                        onChange={(e) =>
                          question(si, qi, {
                            max:
                              e.target.value === ""
                                ? undefined
                                : Number(e.target.value),
                          })
                        }
                      />
                    </div>
                  )}
                  <Field label="Exibir quando a pergunta">
                    <select
                      value={q.condition?.questionId || ""}
                      onChange={(e) =>
                        question(si, qi, {
                          condition: e.target.value
                            ? { questionId: e.target.value, equals: "" }
                            : undefined,
                        })
                      }
                    >
                      <option value="">Sempre exibir</option>
                      {allQuestions
                        .filter(
                          (other) =>
                            allQuestions.indexOf(other) <
                            allQuestions.indexOf(q),
                        )
                        .map((other) => (
                          <option key={other.id} value={other.id}>
                            {other.label}
                          </option>
                        ))}
                    </select>
                  </Field>
                  {q.condition && (
                    <Field
                      label="Tiver resposta igual a"
                      type={
                        ["number", "percentage", "scale"].includes(
                          allQuestions.find(
                            (other) => other.id === q.condition.questionId,
                          )?.type,
                        )
                          ? "number"
                          : "text"
                      }
                      value={q.condition.equals}
                      onChange={(e) =>
                        question(si, qi, {
                          condition: {
                            ...q.condition,
                            equals:
                              ["number", "percentage", "scale"].includes(
                                allQuestions.find(
                                  (other) =>
                                    other.id === q.condition.questionId,
                                )?.type,
                              ) && e.target.value !== ""
                                ? Number(e.target.value)
                                : e.target.value,
                          },
                        })
                      }
                    />
                  )}
                  <div className="v2-actions">
                    <button
                      disabled={qi === 0}
                      onClick={() =>
                        section(si, { questions: move(s.questions, qi, -1) })
                      }
                    >
                      Subir pergunta
                    </button>
                    <button
                      disabled={qi === s.questions.length - 1}
                      onClick={() =>
                        section(si, { questions: move(s.questions, qi, 1) })
                      }
                    >
                      Descer pergunta
                    </button>
                    <button
                      className="v2-danger"
                      onClick={() =>
                        section(si, {
                          questions: s.questions.filter((_, at) => at !== qi),
                        })
                      }
                    >
                      Remover pergunta
                    </button>
                  </div>
                </div>
              ))}
              <button
                onClick={() =>
                  section(si, { questions: [...s.questions, newQuestion()] })
                }
              >
                Adicionar pergunta
              </button>
            </div>
          ))}
          <button onClick={() => sections((list) => [...list, newSection()])}>
            Adicionar seção
          </button>
          <div className="v2-panel v2-spacer">
            <h2>Publicação</h2>
            <Field
              label="ID da empresa vinculada (opcional)"
              value={startupId}
              onChange={(e) => setStartupId(e.target.value)}
            />
            <p className="v2-muted">
              Vincule uma empresa para disponibilizar o formulário no portal
              dela.
            </p>
            <Field
              label="Expiração do link (opcional)"
              type="datetime-local"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
            />
          </div>
          <div className="v2-actions">
            <button
              className="v2-primary"
              disabled={action.busy || !document.title.trim()}
              onClick={save}
            >
              Salvar rascunho
            </button>
            <button
              disabled={action.busy || !document.id}
              onClick={async () => {
                if (!(await save())) return;
                const data = await action.run(
                  () =>
                    api(`/questionnaires/${document.id}/publish`, {
                      method: "POST",
                      body: {
                        ...(startupId ? { startupId: startupId.trim() } : {}),
                        ...(expiresAt
                          ? { expiresAt: new Date(expiresAt).toISOString() }
                          : {}),
                      },
                    }),
                  "Versão publicada.",
                );
                if (data) {
                  await open(document.id);
                  setPublication(data);
                }
              }}
            >
              Publicar versão
            </button>
          </div>
          <Notice {...action} />
          {publication && (
            <p className="v2-link-list">
              Formulário publicado:{" "}
              <a
                href={`/v2/public/forms/${publication.token}`}
                target="_blank"
                rel="noreferrer"
              >
                Abrir formulário público
              </a>
            </p>
          )}
          {preview && (
            <section className="v2-panel">
              <h2>Consulta de versão publicada</h2>
              <p>Esta versão é imutável.</p>
              <FormRenderer
                schema={preview.schema || { sections: [] }}
                answers={{}}
                onChange={() => {}}
                disabled
              />
              <button onClick={() => setPreview(null)}>Fechar consulta</button>
            </section>
          )}
        </div>
      </div>
    </section>
  );
}

export function PublicForm({ token }) {
  const resource = useResource(`/public/forms/${encodeURIComponent(token)}`),
    action = useAction(),
    [answers, setAnswers] = useState({}),
    [draftToken, setDraftToken] = useState(""),
    [submitted, setSubmitted] = useState(false);
  const base = `/public/forms/${encodeURIComponent(token)}`;
  return (
    <section className="v2-form">
      <h1>{resource.data?.title || "Formulário ADTIS"}</h1>
      <Notice {...resource} />
      {resource.data && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const data = await action.run(
              () =>
                api(`${base}/submit`, {
                  method: "POST",
                  body: { answers, ...(draftToken ? { draftToken } : {}) },
                }),
              "Respostas enviadas. Obrigado pela participação.",
            );
            if (data) setSubmitted(true);
          }}
        >
          <FormRenderer
            schema={resource.data.schema}
            answers={answers}
            onChange={setAnswers}
            disabled={submitted}
          />
          {!submitted && (
            <div className="v2-actions">
              <button
                type="button"
                disabled={action.busy}
                onClick={async () => {
                  const data = await action.run(
                    () =>
                      api(`${base}/draft`, {
                        method: "POST",
                        body: {
                          answers,
                          ...(draftToken ? { draftToken } : {}),
                        },
                      }),
                    "Rascunho salvo nesta sessão.",
                  );
                  if (data) setDraftToken(data.draftToken);
                }}
              >
                Salvar rascunho
              </button>
              <button className="v2-primary" disabled={action.busy}>
                Enviar respostas
              </button>
            </div>
          )}
        </form>
      )}
      <Notice {...action} />
    </section>
  );
}
