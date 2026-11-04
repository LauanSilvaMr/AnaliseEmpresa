import React, { useState } from "react";
import {
  Archive,
  RotateCcw,
  Trash2,
  ShieldCheck,
  Search,
  AlertTriangle,
} from "lucide-react";
import { staticPreview } from "./api";
export function RemovalConfirm({
  startup,
  restore = false,
  onConfirm,
  onCancel,
}) {
  const [name, setName] = useState(""),
    [reason, setReason] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await onConfirm({
        confirmation: name,
        reason: reason.trim(),
        revision: startup.archiveRevision || 0,
      });
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }
  return (
    <form className="removal-confirm" onSubmit={submit}>
      <div className="removal-notice">
        <AlertTriangle size={22} />
        <p>
          {restore
            ? "A startup voltará às listas e aos indicadores, mantendo o estado anterior da análise."
            : "A startup sairá das listas, do ranking atual e das pendências. O histórico e a auditoria serão preservados, e você poderá restaurá-la."}
        </p>
      </div>
      {staticPreview && (
        <p className="local-data-note">
          Nesta prévia, a alteração afeta somente os exemplos neste navegador.
          Nenhum registro do servidor será apagado.
        </p>
      )}
      <label>
        Digite <strong>{startup.name}</strong> para confirmar
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoComplete="off"
          autoFocus
          required
          maxLength={80}
        />
      </label>
      <label>
        Justificativa
        <textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          minLength={8}
          maxLength={500}
          placeholder="Informe o motivo, sem incluir dados pessoais."
          required
          rows={3}
        />
      </label>
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      <div className="modal-actions">
        <button
          type="button"
          className="button secondary"
          disabled={busy}
          onClick={onCancel}
        >
          Cancelar
        </button>
        <button
          className={"button " + (restore ? "primary" : "danger-button")}
          type="submit"
          disabled={busy || name !== startup.name || reason.trim().length < 8}
        >
          {busy
            ? "Salvando…"
            : restore
              ? "Restaurar startup"
              : "Remover e arquivar"}
        </button>
      </div>
    </form>
  );
}
export function ClearConfirm({ label, onConfirm, onCancel }) {
  const [confirmation, setConfirmation] = useState("");
  return (
    <form
      className="removal-confirm"
      onSubmit={(e) => {
        e.preventDefault();
        if (confirmation === "LIMPAR") onConfirm();
      }}
    >
      <p>
        Remover {label.toLowerCase()} deste navegador. Esta ação não altera
        startups, avaliações nem auditoria.
      </p>
      <label>
        Digite LIMPAR para confirmar
        <input
          value={confirmation}
          onChange={(e) => setConfirmation(e.target.value)}
          autoComplete="off"
          required
          autoFocus
        />
      </label>
      <div className="modal-actions">
        <button type="button" className="button secondary" onClick={onCancel}>
          Cancelar
        </button>
        <button
          className="button danger-button"
          disabled={confirmation !== "LIMPAR"}
        >
          Limpar dados locais
        </button>
      </div>
    </form>
  );
}
export default function AdminData({
  items,
  archived,
  onArchive,
  onRestore,
  onClear,
  favoritesCount,
  viewsCount,
}) {
  const [tab, setTab] = useState("active"),
    [query, setQuery] = useState("");
  const visible = (tab === "active" ? items : archived).filter((s) =>
    s.name
      .toLocaleLowerCase("pt-BR")
      .includes(query.toLocaleLowerCase("pt-BR")),
  );
  return (
    <div className="admin-data">
      <section className="section-note">
        <ShieldCheck size={22} />
        <div>
          <strong>Workspace exclusivo do Administrador</strong>
          <span>
            Perfis Analista e Usuário desativados. Criação de perfis ficará para
            uma próxima etapa.
          </span>
        </div>
      </section>
      <section className="card">
        <div className="card-heading">
          <div>
            <h2>Gerenciar startups</h2>
            <p>
              {staticPreview
                ? "Arquivamento dos exemplos salvo somente neste navegador."
                : "Arquivamento persistente no PostgreSQL, com registro de auditoria."}
            </p>
          </div>
          <span className="badge blue">
            {items.length} ativas · {archived.length} arquivadas
          </span>
        </div>
        <div className="admin-data-toolbar">
          <div className="admin-tabs" aria-label="Listas de startups">
            <button
              className={tab === "active" ? "active" : ""}
              aria-pressed={tab === "active"}
              onClick={() => setTab("active")}
            >
              Ativas ({items.length})
            </button>
            <button
              className={tab === "archived" ? "active" : ""}
              aria-pressed={tab === "archived"}
              onClick={() => setTab("archived")}
            >
              Arquivadas ({archived.length})
            </button>
          </div>
          <label className="search-input">
            <Search size={16} />
            <input
              placeholder="Buscar startup…"
              aria-label="Buscar na gestão de dados"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
        </div>
        {visible.map((s) => (
          <div className="admin-data-row" key={s.id}>
            <span className={"company-avatar " + s.color}>{s.initials}</span>
            <div>
              <strong>{s.name}</strong>
              <span>
                {s.sector}
                {tab === "archived" ? " · Arquivada" : ""}
              </span>
            </div>
            <button
              className={
                "button secondary " + (tab === "active" ? "danger" : "")
              }
              onClick={() => (tab === "active" ? onArchive(s) : onRestore(s))}
            >
              {tab === "active" ? (
                <Archive size={16} />
              ) : (
                <RotateCcw size={16} />
              )}{" "}
              {tab === "active" ? "Remover" : "Restaurar"}
            </button>
          </div>
        ))}
        {!visible.length && (
          <div className="pending-empty">
            <Archive size={25} />
            <h3>
              {query ? "Nenhum resultado" : "Nenhuma startup nesta lista"}
            </h3>
            <p>
              {tab === "archived"
                ? "As startups removidas poderão ser restauradas aqui."
                : "Ajuste a busca ou restaure um registro arquivado."}
            </p>
          </div>
        )}
      </section>
      <section className="card">
        <div className="card-heading">
          <div>
            <h2>Limpar dados deste navegador</h2>
            <p>Você escolhe o que remover. Cada ação pede confirmação.</p>
          </div>
          <Trash2 size={22} />
        </div>
        {[
          ["favorites", "Favoritos", `${favoritesCount} startups salvas`],
          ["views", "Visualizações salvas", `${viewsCount} filtros salvos`],
          [
            "preferences",
            "Preferências de leitura",
            "Restaurar contraste e espaçamento padrão",
          ],
        ].map(([key, label, detail]) => (
          <div className="admin-data-row" key={key}>
            <div>
              <strong>{label}</strong>
              <span>{detail}</span>
            </div>
            <button
              className="button secondary danger"
              onClick={() => onClear(key, label)}
            >
              <Trash2 size={15} />
              Limpar
            </button>
          </div>
        ))}
      </section>
      <div className="section-note">
        <ShieldCheck size={20} />
        <div>
          <strong>Histórico protegido</strong>
          <span>
            Auditoria e análises não têm exclusão permanente nesta tela. A conta
            Administrador permanece ativa.
          </span>
        </div>
      </div>
    </div>
  );
}
