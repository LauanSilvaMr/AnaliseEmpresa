import { accountURL } from "./api.js";
import React from "react";
import { visibleQuestions } from "../shared/questionnaire.mjs";
import { api } from "./api.js";
export default function FormFields({
  definition,
  answers,
  setAnswers,
  submissionId,
  disabled = false,
  writableFields,
}) {
  const [error, setError] = React.useState(""),
    [uploading, setUploading] = React.useState("");
  async function upload(q, file) {
    if (!file) return;
    setError("");
    setUploading(q.id);
    try {
      if (file.size > 10 * 1024 * 1024) throw Error("Arquivo de até 10 MB.");
      const data = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result.split(",")[1]);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      const result = await api("/files", {
        method: "POST",
        body: {
          submissionId,
          questionId: q.id,
          name: file.name,
          mime: file.type,
          data,
        },
      });
      setAnswers((current) => ({
        ...current,
        [q.id]: [...(current[q.id] || []), result.id],
      }));
    } catch (e) {
      setError(e.message);
    } finally {
      setUploading("");
    }
  }
  let visible;
  try {
    visible = new Set(visibleQuestions(definition, answers).map((q) => q.id));
  } catch {
    return (
      <p role="alert">Revise as condições antes de visualizar o formulário.</p>
    );
  }
  return (
    <>
      {error && <p role="alert">{error}</p>}
      {definition.sections.map((s) => (
        <fieldset key={s.id} disabled={disabled}>
          <legend>{s.title}</legend>
          {s.questions
            .filter((q) => visible.has(q.id))
            .map((q) => (
              <fieldset key={q.id} disabled={disabled || (writableFields && !writableFields.includes(q.id))}><label>
                {q.label}
                {q.required ? " *" : ""}
                {q.type === "long" ? (
                  <textarea
                    value={answers[q.id] || ""}
                    onChange={(e) =>
                      setAnswers({ ...answers, [q.id]: e.target.value })
                    }
                  />
                ) : q.type === "single" ? (
                  <select
                    value={answers[q.id] || ""}
                    onChange={(e) =>
                      setAnswers({ ...answers, [q.id]: e.target.value })
                    }
                  >
                    <option value="">Selecione</option>
                    {q.options.map((o) => (
                      <option key={o}>{o}</option>
                    ))}
                  </select>
                ) : q.type === "multiple" ? (
                  <div>
                    {q.options.map((o) => (
                      <label key={o}>
                        <input
                          type="checkbox"
                          style={{ width: "auto" }}
                          checked={(answers[q.id] || []).includes(o)}
                          onChange={(e) =>
                            setAnswers({
                              ...answers,
                              [q.id]: e.target.checked
                                ? [...(answers[q.id] || []), o]
                                : (answers[q.id] || []).filter((x) => x !== o),
                            })
                          }
                        />
                        {o}
                      </label>
                    ))}
                  </div>
                ) : q.type === "upload" ? (
                  <span>
                    <input
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg"
                      disabled={!submissionId || !!uploading}
                      onChange={(e) => upload(q, e.target.files[0])}
                    />
                    {uploading === q.id && (
                      <small>Enviando para inspeção…</small>
                    )}
                    {!submissionId && (
                      <small>A prévia não envia arquivos.</small>
                    )}
                    {(answers[q.id] || []).map((id, i) => (
                      <a
                        key={id}
                        href={accountURL("/api/files/" + id)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Documento {i + 1}{" "}
                      </a>
                    ))}
                  </span>
                ) : (
                  <input
                    type={
                      ["number", "percentage", "scale"].includes(q.type)
                        ? "number"
                        : q.type === "date"
                          ? "date"
                          : "text"
                    }
                    min={q.min}
                    step="any"
                    max={q.max}
                    value={answers[q.id] ?? ""}
                    onChange={(e) =>
                      setAnswers({
                        ...answers,
                        [q.id]:
                          ["number", "percentage", "scale"].includes(q.type) &&
                          e.target.value !== ""
                            ? Number(e.target.value)
                            : e.target.value,
                      })
                    }
                  />
                )}
              </label></fieldset>
            ))}
        </fieldset>
      ))}
    </>
  );
}
