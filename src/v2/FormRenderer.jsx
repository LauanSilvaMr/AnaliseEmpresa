import React from "react";
import { Field } from "./ui";

export default function FormRenderer({
  schema,
  answers,
  onChange,
  disabled = false,
  documents,
}) {
  function set(id, value) {
    const next = { ...answers, [id]: value };
    for (const q of schema.sections.flatMap((section) => section.questions)) {
      if (q.condition && next[q.condition.questionId] !== q.condition.equals)
        delete next[q.id];
    }
    onChange(next);
  }
  return (
    <>
      {(schema?.sections || []).map((section) => (
        <fieldset key={section.id} disabled={disabled}>
          <legend>{section.title}</legend>
          {section.questions
            .filter(
              (question) =>
                !question.condition ||
                answers[question.condition.questionId] ===
                  question.condition.equals,
            )
            .map((question) => {
              const value = answers[question.id] ?? "",
                label = `${question.label}${question.required ? " *" : ""}`;
              const common = {
                required: question.required,
                disabled,
                name: question.id,
                value,
                onChange: (e) => set(question.id, e.target.value),
              };
              if (question.type === "multipleChoice")
                return (
                  <fieldset key={question.id}>
                    <legend>{label}</legend>
                    {(question.options || []).map((option) => (
                      <label className="v2-check" key={option}>
                        <input
                          type="checkbox"
                          disabled={disabled}
                          checked={
                            Array.isArray(value) && value.includes(option)
                          }
                          onChange={(e) =>
                            set(
                              question.id,
                              e.target.checked
                                ? [
                                    ...(Array.isArray(value) ? value : []),
                                    option,
                                  ]
                                : value.filter((v) => v !== option),
                            )
                          }
                        />
                        {option}
                      </label>
                    ))}
                  </fieldset>
                );
              if (question.type === "singleChoice")
                return (
                  <Field key={question.id} label={label}>
                    <select {...common}>
                      <option value="">Selecione</option>
                      {(question.options || []).map((option) => (
                        <option key={option}>{option}</option>
                      ))}
                    </select>
                  </Field>
                );
              if (question.type === "longText")
                return (
                  <Field key={question.id} label={label}>
                    <textarea {...common} />
                  </Field>
                );
              if (question.type === "contact")
                return (
                  <fieldset key={question.id}>
                    <legend>{label}</legend>
                    {[
                      ["name", "Nome"],
                      ["email", "E-mail"],
                      ["phone", "Telefone"],
                    ].map(([key, title]) => (
                      <Field key={key} label={title}>
                        <input
                          type={key === "email" ? "email" : "text"}
                          value={value?.[key] || ""}
                          disabled={disabled}
                          required={question.required && key === "name"}
                          onChange={(e) =>
                            set(question.id, {
                              ...(typeof value === "object" ? value : {}),
                              [key]: e.target.value,
                            })
                          }
                        />
                      </Field>
                    ))}
                  </fieldset>
                );
              if (question.type === "upload")
                return (
                  <Field key={question.id} label={label}>
                    {documents ? (
                      <>
                        <select {...common}>
                          <option value="">
                            Selecione um documento privado
                          </option>
                          {documents.map((document) => (
                            <option key={document.id} value={document.id}>
                              {document.name}
                            </option>
                          ))}
                        </select>
                        <span className="v2-muted">
                          Envie arquivos na aba Documentos antes de vinculá-los
                          à resposta.
                        </span>
                      </>
                    ) : (
                      <p className="v2-muted">
                        Anexos são enviados pelo portal autenticado da empresa.
                      </p>
                    )}
                  </Field>
                );
              const number = ["number", "percentage", "scale"].includes(
                question.type,
              );
              return (
                <Field key={question.id} label={label}>
                  <input
                    {...common}
                    type={
                      number
                        ? "number"
                        : question.type === "date"
                          ? "date"
                          : "text"
                    }
                    min={
                      question.min ??
                      (question.type === "percentage" ? 0 : undefined)
                    }
                    max={
                      question.max ??
                      (question.type === "percentage" ? 100 : undefined)
                    }
                    step={number ? "any" : undefined}
                    onChange={(e) =>
                      set(
                        question.id,
                        number && e.target.value !== ""
                          ? Number(e.target.value)
                          : e.target.value,
                      )
                    }
                  />
                </Field>
              );
            })}
        </fieldset>
      ))}
    </>
  );
}
