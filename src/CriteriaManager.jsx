/**
 * GUIA DE LEITURA — src/CriteriaManager.jsx
 * Função: Página de administração que reúne critérios legados e metodologia DISEC.
 * Efeitos: Controla edição e gravação dos catálogos pelo contrato de cada avaliação.
 * Manutenção: Organização dos editores; preservar separação entre os dois motores e confirmação de
 *   alterações não salvas.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import DisecSettings from "./DisecSettings";
import React, { useEffect, useState } from "react";
import {
  Plus,
  Pencil,
  Trash2,
  Save,
  Search,
  RotateCcw,
  X,
  SlidersHorizontal,
} from "lucide-react";
import { api, staticPreview } from "./api";
import { dimensionNames, validateCriteria } from "../shared/criteria.mjs";
function LegacyCriteriaManager() {
  const [versions, setVersions] = useState([]),
    [items, setItems] = useState([]),
    [base, setBase] = useState(""),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [editor, setEditor] = useState(null),
    [remove, setRemove] = useState(null),
    [query, setQuery] = useState(""),
    [reason, setReason] = useState("");
  async function load() {
    const data = await api("/criteria");
    setVersions(data.versions);
    setBase(data.versions[0].version);
    setItems(structuredClone(data.versions[0].items));
    setReason("");
  }
  useEffect(() => {
    load().catch((e) => setError(e.message));
  }, []);
  useEffect(() => {
    if (editor || remove)
      document
        .getElementById("criteria-editing-panel")
        ?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [editor?.item.criterion, remove?.criterion]);
  const dirty =
    versions.length > 0 &&
    JSON.stringify(items) !== JSON.stringify(versions[0].items);
  function edit(e) {
    e.preventDefault();
    try {
      const next = editor.isNew
        ? [...items, editor.item]
        : items.map((c) =>
            c.criterion === editor.item.criterion ? editor.item : c,
          );
      setItems(validateCriteria(next));
      setEditor(null);
      setError("");
      setNotice("Alteração no rascunho. Salve uma nova versão para ativar.");
    } catch (e) {
      setError(e.message);
    }
  }
  function removeItem() {
    try {
      setItems(
        validateCriteria(items.filter((c) => c.criterion !== remove.criterion)),
      );
      setRemove(null);
      setError("");
      setNotice(
        "Critério removido do rascunho; avaliações anteriores serão preservadas.",
      );
    } catch (e) {
      setError(e.message);
    }
  }
  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/criteria", {
        method: "POST",
        body: { baseVersion: base, items: validateCriteria(items), reason },
      });
      await load();
      setNotice(
        "Nova versão salva e ativa para novas análises. Avaliações existentes mantêm sua versão.",
      );
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="criteria-manager">
      <div className="card criteria-admin-intro">
        <div>
          <span className="section-kicker">GESTÃO DE CRITÉRIOS</span>
          <h2>Seu método de avaliação.</h2>
          <p>
            Adicione, edite, mova entre dimensões e remova critérios. Cada
            versão vale para novas análises; notas e evidências anteriores
            continuam com o catálogo original.
          </p>
        </div>
        <SlidersHorizontal size={30} />
      </div>
      {staticPreview && (
        <div className="connection-banner">
          Demonstração: mudanças salvas somente neste navegador. No sistema
          conectado, o catálogo fica no PostgreSQL.
        </div>
      )}
      {error && (
        <div className="workflow-alert error" role="alert">
          {error}
          <button
            className="icon-button"
            aria-label="Fechar erro"
            onClick={() => setError("")}
          >
            <X size={16} />
          </button>
        </div>
      )}
      {notice && (
        <div className="connection-banner" role="status">
          {notice}
        </div>
      )}
      <div className="card criteria-admin-toolbar">
        <label className="criteria-search">
          <Search size={17} />
          <input
            placeholder="Buscar critério…"
            aria-label="Buscar critério"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <span>
          {items.length} critérios · {base || "Carregando…"}{" "}
          {dirty && "· Rascunho alterado"}
        </span>
        <button
          className="button primary"
          disabled={busy || !base || !!editor}
          onClick={() => {
            const nextId =
              Math.max(
                0,
                ...versions.flatMap((v) => v.items.map((c) => c.criterion)),
                ...items.map((c) => c.criterion),
              ) + 1;
            setEditor({
              isNew: true,
              item: {
                criterion: nextId,
                dimension: 0,
                name: "",
                description: "",
              },
            });
            setRemove(null);
          }}
        >
          <Plus size={16} />
          Novo critério
        </button>
      </div>
      {editor && (
        <form
          id="criteria-editing-panel"
          className="card criterion-editor"
          onSubmit={edit}
        >
          <div className="card-heading">
            <h2>{editor.isNew ? "Adicionar critério" : "Editar critério"}</h2>
            <button
              type="button"
              className="icon-button"
              aria-label="Cancelar edição"
              onClick={() => setEditor(null)}
            >
              <X size={18} />
            </button>
          </div>
          <label>
            Nome
            <input
              autoFocus
              required
              minLength={3}
              maxLength={120}
              value={editor.item.name}
              onChange={(e) =>
                setEditor({
                  ...editor,
                  item: { ...editor.item, name: e.target.value },
                })
              }
            />
          </label>
          <label>
            Dimensão
            <select
              value={editor.item.dimension}
              onChange={(e) =>
                setEditor({
                  ...editor,
                  item: { ...editor.item, dimension: Number(e.target.value) },
                })
              }
            >
              {dimensionNames.map((n, i) => (
                <option key={n} value={i}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label>
            Orientação para avaliar
            <textarea
              rows={3}
              maxLength={1000}
              value={editor.item.description}
              placeholder="Descreva o que avaliar e quais evidências procurar."
              onChange={(e) =>
                setEditor({
                  ...editor,
                  item: { ...editor.item, description: e.target.value },
                })
              }
            />
          </label>
          <div className="criterion-editor-actions">
            <button
              type="button"
              className="button secondary"
              onClick={() => setEditor(null)}
            >
              Cancelar
            </button>
            <button className="button primary">Aplicar ao rascunho</button>
          </div>
        </form>
      )}
      {remove && (
        <div
          id="criteria-editing-panel"
          className="card criterion-removal"
          role="alert"
        >
          <h3>Remover “{remove.name}”?</h3>
          <p>
            A remoção será aplicada somente à próxima versão. As análises
            existentes manterão este critério.
          </p>
          <div>
            <button
              className="button secondary"
              onClick={() => setRemove(null)}
            >
              Cancelar
            </button>
            <button className="button danger" onClick={removeItem}>
              <Trash2 size={15} />
              Confirmar remoção
            </button>
          </div>
        </div>
      )}
      <div className="criteria-admin-grid">
        {dimensionNames.map((name, d) => (
          <section className="card" key={name}>
            <div className="card-heading">
              <h3>{name}</h3>
              <span className="badge neutral">
                {items.filter((c) => c.dimension === d).length}
              </span>
            </div>
            <div className="criteria-admin-list">
              {items
                .filter(
                  (c) =>
                    c.dimension === d &&
                    `${c.name} ${c.description}`
                      .toLocaleLowerCase("pt-BR")
                      .includes(query.toLocaleLowerCase("pt-BR")),
                )
                .map((c) => (
                  <article key={c.criterion}>
                    <div>
                      <code>C{c.criterion}</code>
                      <strong>{c.name}</strong>
                      {c.description && <p>{c.description}</p>}
                    </div>
                    <div className="criterion-actions">
                      <button
                        className="icon-button"
                        aria-label={"Editar " + c.name}
                        disabled={busy}
                        onClick={() => {
                          setEditor({ isNew: false, item: { ...c } });
                          setRemove(null);
                        }}
                      >
                        <Pencil size={15} />
                      </button>
                      <button
                        className="icon-button"
                        aria-label={"Remover " + c.name}
                        disabled={busy}
                        onClick={() => {
                          setRemove(c);
                          setEditor(null);
                        }}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </article>
                ))}
              {!items.some(
                (c) =>
                  c.dimension === d &&
                  `${c.name} ${c.description}`
                    .toLocaleLowerCase("pt-BR")
                    .includes(query.toLocaleLowerCase("pt-BR")),
              ) && (
                <p className="criteria-empty">Nenhum critério encontrado.</p>
              )}
            </div>
          </section>
        ))}
      </div>
      <form className="card criteria-publish" onSubmit={save}>
        <h2>Salvar e ativar nova versão</h2>
        <p>
          Notas de 0 a 5, com o mesmo peso por critério. Mantenha ao menos um
          critério em cada dimensão. Alterações não afetam análises já criadas.
        </p>
        <label>
          Justificativa da versão
          <textarea
            required
            minLength={10}
            maxLength={1000}
            rows={2}
            value={reason}
            disabled={busy}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Descreva o motivo das alterações (mínimo de 10 caracteres)."
          />
        </label>
        <div>
          <button
            type="button"
            className="button secondary"
            disabled={busy || !dirty}
            onClick={() => {
              setItems(structuredClone(versions[0].items));
              setEditor(null);
              setRemove(null);
              setNotice("Rascunho descartado.");
            }}
          >
            <RotateCcw size={15} />
            Descartar alterações
          </button>
          <button
            className="button primary"
            disabled={busy || !dirty || !!editor || !!remove}
          >
            <Save size={16} />
            {busy ? "Salvando…" : "Salvar e ativar versão"}
          </button>
        </div>
      </form>
      <section className="card criteria-history">
        <div className="card-heading">
          <h2>Histórico de versões</h2>
          <span className="badge neutral">{versions.length}</span>
        </div>
        {versions.map((v, i) => (
          <article key={v.version}>
            <div>
              <strong>
                {v.version} {i === 0 ? "· Ativa" : ""}
              </strong>
              <p>
                {v.items.length} critérios ·{" "}
                {new Date(v.created_at).toLocaleString("pt-BR")} · {v.reason}
              </p>
            </div>
            {i > 0 && (
              <button
                className="button secondary"
                disabled={busy || !!editor}
                onClick={() => {
                  setItems(structuredClone(v.items));
                  setNotice(
                    "Versão anterior carregada no rascunho. Revise e salve para ativar como uma nova versão.",
                  );
                }}
              >
                <RotateCcw size={14} />
                Usar como rascunho
              </button>
            )}
          </article>
        ))}
      </section>
    </section>
  );
}

export default function CriteriaManager({ onDirtyChange }) {
  return (
    <>
      <DisecSettings onDirtyChange={onDirtyChange} />
      <details className="card disec-body">
        <summary>Catálogo anterior — avaliações históricas</summary>
        <LegacyCriteriaManager />
      </details>
    </>
  );
}
