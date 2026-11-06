/**
 * GUIA DE LEITURA — src/TriageEvidence.jsx
 * Função: Cadastro e manutenção de referências de evidências da triagem.
 * Efeitos: Solicita inclusão, alteração, arquivamento ou restauração de referências pela API.
 * Manutenção: Rótulos e campos aceitos pelo validador. Não equivale a repositório de arquivos enviados.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import React, { useState, useEffect } from "react";
import { Plus, Save, Archive, RotateCcw, Pencil } from "lucide-react";
import { api, staticPreview } from "./api";
import { evidenceTypes, localDate } from "../shared/triage-evidence.mjs";
const blank = {
  type: "CONSTITUICAO",
  title: "",
  reference: "",
  status: "RECEBIDO",
  validUntil: "",
  note: "",
};
export default function TriageEvidence({
  analysis,
  editable,
  onUpdated,
  onBusyChange,
  onDirtyChange,
}) {
  const [editor, setEditor] = useState(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [archived, setArchived] = useState(false);
  const records = analysis.onboarding?.evidence || [];
  const sameFields = (item) =>
    JSON.stringify(Object.keys(blank).map((k) => item?.[k] || ""));
  const hasChanges =
    !!editor &&
    sameFields(editor.item) !==
      sameFields(editor.id ? records.find((r) => r.id === editor.id) : blank);
  useEffect(() => {
    onDirtyChange?.(hasChanges);
  }, [hasChanges, onDirtyChange]);
  function cancel() {
    if (
      !hasChanges ||
      window.confirm("Descartar alterações não salvas nesta referência?")
    )
      setEditor(null);
  }

  async function change(action, id, evidence) {
    setBusy(true);
    onBusyChange?.(true);
    setError("");
    try {
      await onUpdated(
        await api("/analyses/" + analysis.id + "/triage-evidence", {
          method: "POST",
          body: {
            revision: analysis.revision,
            action,
            ...(id ? { id } : {}),
            ...(evidence ? { evidence } : {}),
          },
        }),
      );
      setEditor(null);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
      onBusyChange?.(false);
    }
  }
  return (
    <section className="card triage-evidence">
      <div className="card-heading">
        <div>
          <h2>Evidências da triagem</h2>
          <p>
            Registre a origem e a conferência humana. Esta área não recebe
            arquivos nem lê documentos automaticamente.
          </p>
        </div>
        <button
          className="button secondary"
          disabled={!editable || busy || staticPreview || !!editor}
          onClick={() => setEditor({ item: { ...blank } })}
        >
          <Plus size={15} />
          Adicionar referência
        </button>
      </div>
      {error && (
        <div className="workflow-alert error" role="alert">
          {error}
        </div>
      )}
      {editor && (
        <form
          className="startup-form triage-edit"
          onSubmit={(e) => {
            e.preventDefault();
            change(editor.id ? "update" : "add", editor.id, editor.item);
          }}
        >
          <fieldset disabled={busy}>
            <legend>
              {editor.id ? "Editar referência" : "Nova referência"}
            </legend>
            <label>
              Tipo
              <select
                value={editor.item.type}
                onChange={(e) =>
                  setEditor({
                    ...editor,
                    item: { ...editor.item, type: e.target.value },
                  })
                }
              >
                {Object.entries(evidenceTypes).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            {[
              ["title", "Título", 120],
              ["reference", "Link ou localização do documento", 1000],
              ["validUntil", "Validade (opcional)", 10],
              ["note", "Observação (opcional)", 1000],
            ].map(([key, label, max]) => (
              <label key={key}>
                {label}
                <input
                  required={["title", "reference"].includes(key)}
                  minLength={
                    ["title", "reference"].includes(key) ? 3 : undefined
                  }
                  type={key === "validUntil" ? "date" : "text"}
                  maxLength={max}
                  value={editor.item[key]}
                  onChange={(e) =>
                    setEditor({
                      ...editor,
                      item: { ...editor.item, [key]: e.target.value },
                    })
                  }
                />
              </label>
            ))}
            <label>
              Situação
              <select
                value={editor.item.status}
                onChange={(e) =>
                  setEditor({
                    ...editor,
                    item: { ...editor.item, status: e.target.value },
                  })
                }
              >
                <option value="RECEBIDO">Recebido — aguarda conferência</option>
                <option value="VALIDADO">Conferido por mim</option>
              </select>
            </label>
            <div className="modal-actions">
              <button
                type="button"
                className="button secondary"
                onClick={cancel}
              >
                Cancelar
              </button>
              <button className="button primary">
                <Save size={15} />
                Salvar referência
              </button>
            </div>
          </fieldset>
        </form>
      )}
      <div className="evidence-records">
        {records
          .filter((r) => (archived ? !!r.archivedAt : !r.archivedAt))
          .map((r) => (
            <article key={r.id}>
              <div>
                <strong>{r.title}</strong>
                <small>
                  {evidenceTypes[r.type]} ·{" "}
                  {r.validUntil && r.validUntil < localDate()
                    ? "Vencido"
                    : r.status === "VALIDADO"
                      ? "Conferido pela equipe"
                      : "Aguardando conferência"}
                  {r.validUntil ? " · Validade: " + r.validUntil : ""}
                </small>
                <p>{r.reference}</p>
                {r.note && <p>{r.note}</p>}
              </div>
              {editable && !staticPreview && (
                <div>
                  <button
                    className="icon-button"
                    disabled={busy || !!editor}
                    aria-label={
                      (r.archivedAt ? "Restaurar " : "Arquivar ") + r.title
                    }
                    onClick={() =>
                      change(r.archivedAt ? "restore" : "archive", r.id)
                    }
                  >
                    {r.archivedAt ? (
                      <RotateCcw size={16} />
                    ) : (
                      <Archive size={16} />
                    )}
                  </button>
                  {!r.archivedAt && (
                    <button
                      className="icon-button"
                      disabled={busy || !!editor}
                      aria-label={"Editar " + r.title}
                      onClick={() =>
                        setEditor({
                          id: r.id,
                          item: Object.fromEntries(
                            Object.keys(blank).map((k) => [k, r[k] || ""]),
                          ),
                        })
                      }
                    >
                      <Pencil size={16} />
                    </button>
                  )}
                </div>
              )}
            </article>
          ))}
        {!records.some((r) => (archived ? !!r.archivedAt : !r.archivedAt)) && (
          <p>Nenhuma referência {archived ? "arquivada" : "registrada"}.</p>
        )}
      </div>
      <label className="evidence-archive-toggle">
        <input
          type="checkbox"
          checked={archived}
          onChange={(e) => setArchived(e.target.checked)}
        />
        Mostrar referências arquivadas
      </label>
    </section>
  );
}
