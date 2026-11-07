/**
 * GUIA DE LEITURA — src/AdminData.jsx
 * Função: Gestão de empresas ativas, arquivadas, lixeira, Baú e limpeza de preferências locais.
 * Efeitos: Solicita confirmação e delega ações à API; a consulta dos registros inativos não os reativa.
 * Manutenção: Rótulos e organização dos botões. Prazos e autorização reais ficam no servidor e na
 *   migração 010.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import React, { useState } from "react";
import {
  Archive,
  RotateCcw,
  Trash2,
  ShieldCheck,
  Search,
  LockKeyhole,
  AlertTriangle,
} from "lucide-react";
import { staticPreview } from "./api";
// Confirma nome, justificativa e revisão antes de solicitar alteração. Arquivar e excluir têm destinos e
// prazos distintos.
export function RemovalConfirm({
  startup,
  restore = false,
  remove = false,
  permanent = false,
  onConfirm,
  onCancel,
}) {
  const [name, setName] = useState(""),
    [reason, setReason] = useState(""),
    [acknowledged, setAcknowledged] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await onConfirm({
        confirmation: name,
        reason: permanent
          ? "Exclusão definitiva solicitada pelo administrador."
          : reason.trim(),
        ...(permanent
          ? {
              permanentConfirmation: acknowledged
                ? "EXCLUIR DEFINITIVAMENTE"
                : "",
            }
          : {}),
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
          {permanent
            ? "Esta cópia e seus dados vinculados serão apagados definitivamente: avaliações, respostas, evidências, referências e conteúdo em cache. Um cadastro novo da mesma empresa não será afetado. Não será possível restaurar esta cópia pelo sistema."
            : restore
              ? "A startup voltará às listas e aos indicadores, mantendo o estado anterior da análise."
              : remove
                ? "A empresa ficará na lixeira por 15 dias e poderá ser restaurada nesse prazo. Depois, seus dados ficarão no Baú somente para consulta, sem reativação. O documento já fica liberado para um novo cadastro enquanto esta cópia está na lixeira."
                : "A startup sairá das listas, do ranking atual e das pendências. O histórico será preservado. Você terá 30 dias para desarquivar; depois, somente o administrador poderá recuperar pelo Baú."}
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
      {permanent ? (
        <label className="onboarding-auto">
          <input
            type="checkbox"
            checked={acknowledged}
            onChange={(e) => setAcknowledged(e.target.checked)}
            required
          />
          Entendo que esta cópia será apagada e não poderá ser restaurada pelo
          sistema.
        </label>
      ) : (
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
      )}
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
          disabled={
            busy ||
            name !== startup.name ||
            (permanent ? !acknowledged : reason.trim().length < 8)
          }
        >
          {busy
            ? permanent
              ? "Excluindo…"
              : "Salvando…"
            : permanent
              ? "Excluir definitivamente"
              : restore
                ? "Restaurar startup"
                : remove
                  ? "Enviar à lixeira"
                  : "Arquivar startup"}
        </button>
      </div>
    </form>
  );
}
// Confirma limpeza local; não exclui dados da empresa no PostgreSQL.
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
// Organiza listas e controles administrativos; o servidor decide prazos, versão disponível e conflitos
// de documento.
export default function AdminData({
  items,
  archived,
  vault = [],
  trash = [],
  onDelete,
  onPurge,
  onInspect,
  onRefresh,
  onArchive,
  onRestore,
  onClear,
  favoritesCount,
  viewsCount,
}) {
  const [tab, setTab] = useState("active"),
    [query, setQuery] = useState("");
  const visible = (
    tab === "active"
      ? items
      : tab === "vault"
        ? vault
        : tab === "trash"
          ? trash
          : archived
  ).filter((s) =>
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
                : "Arquivadas por 30 dias ou na lixeira por 15 dias; depois, preservadas no Baú inerte. Uma versão disponível por CPF/CNPJ."}
            </p>
          </div>
          <span className="badge blue">
            {items.length} ativas · {archived.length} arquivadas ·{" "}
            {vault.length} no Baú · {trash.length} na lixeira
          </span>
        </div>
        <div className="admin-data-toolbar">
          <button className="button secondary" onClick={onRefresh}>
            Atualizar listas
          </button>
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
            <button
              className={tab === "vault" ? "active" : ""}
              aria-pressed={tab === "vault"}
              onClick={() => setTab("vault")}
            >
              <LockKeyhole size={14} /> Baú ({vault.length})
            </button>
            <button
              className={tab === "trash" ? "active" : ""}
              aria-pressed={tab === "trash"}
              onClick={() => setTab("trash")}
            >
              Lixeira ({trash.length})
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
                {tab === "archived"
                  ? " · Arquivada"
                  : tab === "vault"
                    ? s.vaultOrigin === "DELETED"
                      ? " · Baú — excluída, somente consulta"
                      : " · Baú — arquivada"
                    : tab === "trash"
                      ? " · Na lixeira"
                      : ""}
                {(tab === "archived" || tab === "trash") && s.vaultAt
                  ? " · Vai para o Baú em " +
                    new Date(s.vaultAt).toLocaleString("pt-BR")
                  : ""}
              </span>
            </div>
            {["trash", "vault"].includes(tab) && (
              <button
                className="button danger-button"
                onClick={() => onPurge(s)}
              >
                <Trash2 size={16} /> Excluir definitivamente
              </button>
            )}
            {tab !== "active" && (
              <button className="button secondary" onClick={() => onInspect(s)}>
                Consultar dados
              </button>
            )}
            {["active", "archived"].includes(tab) && (
              <button
                className="button secondary danger"
                onClick={() => onDelete(s)}
              >
                <Trash2 size={16} /> Excluir
              </button>
            )}
            {!(tab === "vault" && s.vaultOrigin === "DELETED") && (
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
                {tab === "active"
                  ? "Arquivar"
                  : tab === "vault"
                    ? "Recuperar do Baú"
                    : tab === "trash"
                      ? "Restaurar da lixeira"
                      : "Desarquivar"}
              </button>
            )}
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
                ? "As startups podem ser desarquivadas aqui antes de completar 30 dias."
                : tab === "vault"
                  ? "Após os prazos, o Baú guarda uma versão disponível por documento. Excluídas permitem somente consulta; arquivadas podem ser recuperadas se não houver outro cadastro em uso."
                  : tab === "trash"
                    ? "Empresas excluídas podem ser restauradas durante 15 dias. Depois, ficam no Baú para consulta."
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
            Lixeira e Baú não bloqueiam novos cadastros. Uma única cópia inativa
            fica disponível por documento. Somente o administrador pode apagar
            definitivamente; o cadastro ativo não é afetado.
          </span>
        </div>
      </div>
    </div>
  );
}
