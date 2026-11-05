import { PrintableReport } from "./ReportsPanel";
import { WorkspaceMetric, StageBadge } from "./WorkspaceDesign";
import { downloadCsv } from "./csv";
import { criterionRows, criterionProgress } from "../shared/workbench.mjs";
import { formatCnae } from "../shared/input-masks.mjs";
import TriageWorkspace from "./TriageWorkspace";
import React, { useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  Clock3,
  Flag,
  MessageSquare,
  Plus,
  Save,
  ShieldCheck,
  UserRound,
  FileCheck2,
  ChartNoAxesCombined,
  X,
} from "lucide-react";
import LegalIdentityPanel from "./LegalIdentityPanel";
import { api } from "./api";
import { stateNames } from "./data";
import { dimensionNames } from "../shared/criteria.mjs";
const states = {
  ...stateNames,
  CONCLUIDA: "Concluída",
  SUBSTITUIDA: "Substituída",
};
export default function Assessment({
  id,
  actor,
  onBack,
  onUpdated,
  onDirtyChange,
}) {
  const [analysis, setAnalysis] = useState(null),
    [scores, setScores] = useState([]),
    [dimension, setDimension] = useState(0),
    [tab, setTab] = useState("criteria"),
    [mode, setMode] = useState("evaluation"),
    [showReport, setShowReport] = useState(false),
    [criterionQuery, setCriterionQuery] = useState(""),
    [criterionFilter, setCriterionFilter] = useState("all"),
    [justification, setJustification] = useState(""),
    [comment, setComment] = useState(""),
    [action, setAction] = useState(null),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [dirty, setDirty] = useState(false),
    [triageDirty, setTriageDirty] = useState(false);
  useEffect(() => {
    onDirtyChange(dirty || triageDirty);
  }, [dirty, triageDirty, onDirtyChange]);
  const load = async () => {
    try {
      setError("");
      const data = await api("/analyses/" + id);
      if (!analysis)
        setMode(data.state === "EM_TRIAGEM" ? "triage" : "evaluation");
      setAnalysis(data);
      setScores(
        data.scores.map(({ criterion, value, evidence }) => ({
          criterion,
          value,
          evidence,
        })),
      );
      setDirty(false);
    } catch (e) {
      setError(e.message);
    }
  };
  useEffect(() => {
    load();
  }, [id, actor.id]);
  useEffect(() => {
    if (!dirty && !triageDirty) return;
    const listener = (e) => {
      e.preventDefault();
      e.returnValue = "";
    };
    addEventListener("beforeunload", listener);
    return () => removeEventListener("beforeunload", listener);
  }, [dirty, triageDirty]);
  const canEdit =
    analysis?.assigned_to === actor.id && analysis?.state === "EM_AUDITORIA";
  const canTriage =
    analysis?.assigned_to === actor.id && analysis?.state === "EM_TRIAGEM";
  const canReview =
    analysis?.assigned_to !== actor.id && analysis?.state === "EM_REVISAO";
  async function mutate(suffix, body) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const data = await api(`/analyses/${id}/${suffix}`, {
        method: "POST",
        body,
      });
      setAnalysis(data);
      setScores(
        data.scores.map(({ criterion, value, evidence }) => ({
          criterion,
          value,
          evidence,
        })),
      );
      setDirty(false);
      setJustification("");
      setAction(null);
      setComment("");
      setMessage(
        data.result?.warnings?.length
          ? data.result.warnings.join(" ")
          : "Alteração salva no servidor.",
      );
      if (suffix === "transition" && data.state === "EM_AUDITORIA")
        setMode("evaluation");
      await onUpdated();
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  function updateScore(index, field, value) {
    setScores((prev) =>
      prev.map((s, i) => (i === index ? { ...s, [field]: value } : s)),
    );
    setDirty(true);
    setMessage("");
  }
  function back() {
    if (
      (!dirty && !triageDirty) ||
      window.confirm("Há alterações não salvas. Deseja sair sem salvar?")
    )
      onBack();
  }
  if (!analysis)
    return (
      <section className="card assessment-loading">
        <button className="text-button" onClick={onBack}>
          <ArrowLeft size={16} /> Voltar às análises
        </button>
        {error ? (
          <div role="alert">
            <p>{error}</p>
            <button className="button secondary" onClick={load}>
              Tentar novamente
            </button>
          </div>
        ) : (
          <p>Carregando avaliação…</p>
        )}
      </section>
    );
  const catalog = analysis.catalog;
  const group = catalog.filter((c) => c.dimension === dimension),
    filled = scores.filter((s) => s.value > 0 && s.evidence.trim()).length;
  const progress = criterionProgress(catalog, scores);
  const visibleCriteria = criterionRows(
    catalog,
    scores,
    dimension,
    criterionQuery,
    criterionFilter,
  );
  function exportCriteria() {
    downloadCsv(
      "avaliacao-" + analysis.id + ".csv",
      [
        "Código",
        "Critério",
        "Dimensão",
        "Nota salva",
        "Evidência salva",
        "Origem",
        "Versão",
      ],
      catalog.map((c) => {
        const s = analysis.scores.find((s) => s.criterion === c.criterion);
        return [
          "C" + c.criterion,
          c.name,
          dimensionNames[c.dimension],
          s?.value ?? 0,
          s?.evidence || "",
          s?.origin || "HUMANO",
          analysis.criteria_version,
        ];
      }),
    );
  }
  function switchMode(next) {
    if (busy) return;
    if (dirty || triageDirty) {
      setError("Salve ou descarte as alterações antes de mudar de área.");
      return;
    }
    setError("");
    setMode(next);
  }
  return (
    <div className={"assessment-workspace mode-" + mode}>
      <div className="assessment-breadcrumb">
        <button className="text-button" onClick={back}>
          <ArrowLeft size={16} /> Voltar às análises
        </button>
        <span>
          Critérios {analysis.criteria_version} · Motor{" "}
          {analysis.engine_version}
        </span>
      </div>
      <section className="card assessment-header">
        <div className="assessment-title">
          <div className="assessment-mark">
            <ClipboardCheck size={25} />
          </div>
          <div>
            <div className="eyebrow">ESPAÇO DE AVALIAÇÃO</div>
            <h2>{analysis.name}</h2>
            <p>
              {analysis.sector} · {analysis.city}
            </p>
          </div>
          <StageBadge state={analysis.state} />
        </div>
        <div className="assessment-meta">
          <span>
            <UserRound size={14} /> Responsável: <b>{analysis.assigned_name}</b>
          </span>
          <span>
            <Clock3 size={14} /> Revisão {analysis.revision}
          </span>
          <span>
            <ShieldCheck size={14} /> Dados fictícios · evidências declaradas
          </span>
        </div>
      </section>
      <div className="workspace-metrics assessment-overview">
        <WorkspaceMetric
          icon={ChartNoAxesCombined}
          label="Índice salvo"
          value={analysis.result ? `${analysis.result.index}/100` : "—"}
          detail={
            analysis.result
              ? "Último resultado calculado no servidor"
              : "Disponível após salvar a avaliação"
          }
        />
        <WorkspaceMetric
          icon={FileCheck2}
          label="Critérios com referência"
          value={`${progress.reduce((n, d) => n + d.withEvidence, 0)}/${catalog.length}`}
          detail="Referências informadas nesta avaliação"
        />
        <WorkspaceMetric
          icon={Flag}
          label="Pontos de atenção"
          value={analysis.flags.filter((f) => !f.resolved).length}
          detail="Alertas abertos para acompanhamento"
          tone={analysis.flags.some((f) => !f.resolved) ? "amber" : "teal"}
        />
      </div>
      {error && (
        <div className="workflow-alert error" role="alert">
          <Flag size={18} />
          <div>{error}</div>
          <button
            className="button secondary"
            disabled={busy}
            onClick={() => {
              if (
                !dirty ||
                window.confirm(
                  "Recarregar descarta alterações não salvas. Continuar?",
                )
              )
                load();
            }}
          >
            Recarregar
          </button>
          <button onClick={() => setError("")} aria-label="Fechar erro">
            <X size={16} />
          </button>
        </div>
      )}
      {message && (
        <div className="workflow-alert success" role="status">
          <CheckCircle2 size={18} />
          <div>{message}</div>
        </div>
      )}
      <nav className="assessment-area-nav" aria-label="Áreas da análise">
        {[
          ["triage", "1", "Triagem e cadastro", "Identificação e conferências"],
          [
            "evaluation",
            "2",
            "Critérios e evidências",
            "Notas, referências e contexto",
          ],
          ["result", "3", "Resultado e decisão", "Síntese e próximos passos"],
        ].map(([key, n, label, description]) => (
          <button
            key={key}
            className={mode === key ? "active" : ""}
            aria-current={mode === key ? "page" : undefined}
            disabled={busy}
            onClick={() => switchMode(key)}
          >
            <span>{n}</span>
            <div>
              <strong>{label}</strong>
              <small>{description}</small>
            </div>
          </button>
        ))}
      </nav>
      {mode === "triage" && (
        <>
          <TriageWorkspace
            key={analysis.id}
            analysis={analysis}
            editable={canTriage}
            onBusyChange={setBusy}
            onDirtyChange={setTriageDirty}
            onUpdated={async (data) => {
              setAnalysis(data);
              await onUpdated();
            }}
          />
          <LegalIdentityPanel
            analysis={analysis}
            canRegister={canTriage}
            onSaved={async () => {
              await load();
              await onUpdated();
            }}
          />
          <section className="card triage-decision-bar">
            <div>
              <h3>Decisão da triagem</h3>
              <p>
                Revise as pendências, confirme os dados e registre sua
                justificativa.
              </p>
            </div>
            <button
              className="button primary"
              disabled={busy || triageDirty || !canTriage}
              onClick={() =>
                setAction({ type: "triage", state: "EM_AUDITORIA" })
              }
            >
              Registrar decisão <ArrowRight size={15} />
            </button>
          </section>
        </>
      )}
      {mode !== "triage" && (
        <div className="assessment-layout">
          <section className="card assessment-main">
            <div className="assessment-tabs">
              <button
                className={tab === "criteria" ? "active" : ""}
                onClick={() => setTab("criteria")}
              >
                Critérios e evidências <span>{catalog.length}</span>
              </button>
              <button
                className={tab === "flags" ? "active" : ""}
                onClick={() => setTab("flags")}
              >
                Pontos de atenção{" "}
                <span>{analysis.flags.filter((f) => !f.resolved).length}</span>
              </button>
              <button
                className={tab === "comments" ? "active" : ""}
                onClick={() => setTab("comments")}
              >
                Comentários <span>{analysis.comments.length}</span>
              </button>
            </div>
            {tab === "criteria" && (
              <div className="criteria-workbench-body">
                <div className="dimension-picker">
                  {dimensionNames.map((g, i) => (
                    <button
                      className={dimension === i ? "active" : ""}
                      aria-pressed={dimension === i}
                      key={g}
                      onClick={() => setDimension(i)}
                    >
                      <span>{i + 1}</span>
                      {g}
                      <small>
                        {progress[i].withEvidence}/{progress[i].count} com
                        evidência
                      </small>
                      <i
                        className="dimension-evidence-track"
                        aria-hidden="true"
                      >
                        <i
                          style={{
                            width:
                              (progress[i].count
                                ? (progress[i].withEvidence /
                                    progress[i].count) *
                                  100
                                : 0) + "%",
                          }}
                        />
                      </i>
                    </button>
                  ))}
                </div>
                <div className="assessment-section-heading">
                  <div>
                    <h3>{dimensionNames[dimension]}</h3>
                    <p>
                      Notas de 0 a 5. Uma nota positiva exige referência de
                      evidência.
                    </p>
                  </div>
                  <span>{group.length} critérios</span>
                </div>
                <div className="workbench-toolbar">
                  <label>
                    <input
                      aria-label="Buscar critério nesta dimensão"
                      placeholder="Buscar nome, código ou orientação…"
                      value={criterionQuery}
                      onChange={(e) => setCriterionQuery(e.target.value)}
                    />
                  </label>
                  <select
                    aria-label="Filtrar critérios"
                    value={criterionFilter}
                    onChange={(e) => setCriterionFilter(e.target.value)}
                  >
                    <option value="all">Todos os critérios</option>
                    <option value="missing-evidence">
                      Nota positiva sem evidência
                    </option>
                    <option value="with-evidence">Com evidência</option>
                    <option value="zero">Nota zero</option>
                  </select>
                  <span>
                    {visibleCriteria.length} de {group.length}
                  </span>
                </div>
                <div className="assessment-criteria">
                  {visibleCriteria.map((criterion) => {
                    const index = scores.findIndex(
                        (s) => s.criterion === criterion.criterion,
                      ),
                      s = scores[index];
                    return (
                      <div
                        className={
                          "assessment-criterion " +
                          (s.value > 0 && !s.evidence.trim()
                            ? "needs-evidence"
                            : "")
                        }
                        key={s.criterion}
                      >
                        <div className="criterion-heading">
                          <span>C{s.criterion}</span>
                          <h4>{criterion.name}</h4>
                          <label>
                            Nota
                            <select
                              aria-label={`Nota C${s.criterion}`}
                              value={s.value}
                              disabled={!canEdit || busy}
                              onChange={(e) =>
                                updateScore(
                                  index,
                                  "value",
                                  Number(e.target.value),
                                )
                              }
                            >
                              {[0, 1, 2, 3, 4, 5].map((v) => (
                                <option key={v} value={v}>
                                  {v}
                                </option>
                              ))}
                            </select>
                          </label>
                        </div>
                        <span
                          className={
                            "criterion-state " +
                            (s.value > 0 && !s.evidence.trim()
                              ? "attention"
                              : "")
                          }
                        >
                          {s.value > 0 && !s.evidence.trim()
                            ? "Referência pendente"
                            : s.evidence.trim()
                              ? "Referência informada"
                              : "Nota zero"}
                        </span>
                        {criterion.description && (
                          <p className="criterion-guidance">
                            {criterion.description}
                          </p>
                        )}
                        <label
                          className="evidence-label"
                          htmlFor={"evidence-" + s.criterion}
                        >
                          Referência de evidência{" "}
                          {s.value > 0 && <b>obrigatória</b>}
                        </label>
                        <textarea
                          id={"evidence-" + s.criterion}
                          rows={2}
                          disabled={!canEdit || busy}
                          maxLength={2000}
                          placeholder="Ex.: relatório técnico fictício, seção 2, página 4."
                          value={s.evidence}
                          onChange={(e) =>
                            updateScore(index, "evidence", e.target.value)
                          }
                        />
                        {s.value > 0 && !s.evidence.trim() && (
                          <p className="inline-warning">
                            Sem evidência, o servidor zerará esta nota.
                          </p>
                        )}
                        <span className="origin-label">
                          Origem HUMANO · Critério ilustrativo
                        </span>
                      </div>
                    );
                  })}
                </div>
                {!visibleCriteria.length && (
                  <p className="form-note">
                    Nenhum critério corresponde aos filtros desta dimensão.
                  </p>
                )}
                <div className="dimension-navigation">
                  <button
                    className="button secondary"
                    disabled={dimension === 0}
                    onClick={() => setDimension((d) => d - 1)}
                  >
                    Dimensão anterior
                  </button>
                  <span>{dimension + 1} de 4</span>
                  <button
                    className="button secondary"
                    disabled={dimension === 3}
                    onClick={() => setDimension((d) => d + 1)}
                  >
                    Próxima dimensão
                  </button>
                </div>
                {canEdit && (
                  <form
                    className="assessment-save"
                    onSubmit={(e) => {
                      e.preventDefault();
                      mutate("scores", {
                        revision: analysis.revision,
                        scores,
                        justification,
                      });
                    }}
                  >
                    <label htmlFor="save-reason">
                      Justificativa das alterações
                    </label>
                    <textarea
                      id="save-reason"
                      value={justification}
                      onChange={(e) => setJustification(e.target.value)}
                      required
                      minLength={10}
                      maxLength={2000}
                      rows={2}
                      placeholder="Descreva o motivo da avaliação (mínimo de 10 caracteres)."
                      disabled={busy}
                    />
                    <div>
                      <span>
                        {dirty
                          ? "Alterações ainda não salvas"
                          : "Avaliação sincronizada"}{" "}
                        · {filled}/{catalog.length} critérios com nota e
                        evidência
                      </span>
                      {dirty && (
                        <button
                          type="button"
                          className="button secondary"
                          disabled={busy}
                          onClick={() => {
                            if (
                              window.confirm(
                                "Descartar as notas e evidências ainda não salvas?",
                              )
                            ) {
                              setScores(
                                analysis.scores.map(
                                  ({ criterion, value, evidence }) => ({
                                    criterion,
                                    value,
                                    evidence,
                                  }),
                                ),
                              );
                              setJustification("");
                              setDirty(false);
                              setError("");
                            }
                          }}
                        >
                          Descartar alterações
                        </button>
                      )}
                      <button
                        className="button primary"
                        disabled={busy || justification.trim().length < 10}
                      >
                        <Save size={15} />
                        {busy ? "Salvando…" : "Salvar avaliação"}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}
            {tab === "flags" && (
              <div className="assessment-tab-content">
                <div className="assessment-section-heading">
                  <div>
                    <h3>Riscos que precisam de contexto.</h3>
                    <p>
                      Alertas críticos abertos devem impedir a recomendação
                      AVANÇAR.
                    </p>
                  </div>
                  {canEdit && (
                    <button
                      className="button secondary"
                      onClick={() => setAction({ type: "flag" })}
                      disabled={busy || dirty}
                    >
                      <Plus size={15} /> Novo alerta
                    </button>
                  )}
                </div>
                {analysis.flags.length ? (
                  analysis.flags.map((f) => (
                    <article className="assessment-flag" key={f.id}>
                      <div>
                        <Flag size={17} />
                        <span
                          className={
                            "badge " +
                            (f.severity === "CRITICO"
                              ? "danger-badge"
                              : f.severity === "ALTO"
                                ? "orange"
                                : "blue")
                          }
                        >
                          {f.severity}
                        </span>
                        <span
                          className={
                            "badge " + (f.resolved ? "green" : "neutral")
                          }
                        >
                          {f.resolved ? "Resolvido" : "Aberto"}
                        </span>
                      </div>
                      <h4>{f.title}</h4>
                      {f.resolved ? (
                        <p>{f.resolution}</p>
                      ) : (
                        canEdit && (
                          <button
                            className="text-button"
                            onClick={() =>
                              setAction({ type: "resolve", flagId: f.id })
                            }
                            disabled={busy || dirty}
                          >
                            Registrar resolução <ArrowRight size={13} />
                          </button>
                        )
                      )}
                    </article>
                  ))
                ) : (
                  <div className="assessment-empty">
                    <ShieldCheck size={30} />
                    <h3>Nenhum alerta registrado</h3>
                    <p>
                      Registre riscos identificados durante a análise das
                      evidências.
                    </p>
                  </div>
                )}
              </div>
            )}
            {tab === "comments" && (
              <div className="assessment-tab-content">
                {analysis.comments.length ? (
                  analysis.comments.map((c) => (
                    <article className="analysis-comment" key={c.id}>
                      <div>
                        <b>{c.actor_name}</b>
                        <time>
                          {new Date(c.created_at).toLocaleString("pt-BR")}
                        </time>
                      </div>
                      <p>{c.body}</p>
                    </article>
                  ))
                ) : (
                  <div className="assessment-empty">
                    <MessageSquare size={28} />
                    <h3>Uma conversa para evoluir a avaliação.</h3>
                    <p>Registre pendências e contexto para a equipe.</p>
                  </div>
                )}
                {(canEdit ||
                  canTriage ||
                  canReview ||
                  actor.role === "ADMIN") && (
                  <form
                    className="comment-form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      mutate("comments", { body: comment });
                    }}
                  >
                    <label htmlFor="analysis-comment">Novo comentário</label>
                    <textarea
                      id="analysis-comment"
                      rows={3}
                      value={comment}
                      onChange={(e) => setComment(e.target.value)}
                      maxLength={2000}
                      required
                      placeholder="Escreva um comentário sobre esta avaliação fictícia…"
                    />
                    <button
                      className="button primary"
                      disabled={busy || !comment.trim() || dirty}
                    >
                      Adicionar comentário <ArrowRight size={15} />
                    </button>
                    {dirty && (
                      <small>Salve a avaliação antes de comentar.</small>
                    )}
                  </form>
                )}
              </div>
            )}
          </section>
          <aside className="assessment-side">
            <section className="card result-card">
              <div className="eyebrow">CÁLCULO NO SERVIDOR</div>
              <h3>Perfil de maturidade</h3>
              {analysis.result ? (
                <>
                  <div className="server-score">
                    {analysis.result.index}
                    <span>/100</span>
                  </div>
                  <span className="badge blue">{analysis.result.maturity}</span>
                  <p className="result-mean">
                    Média geral:{" "}
                    {analysis.result.mean.toLocaleString("pt-BR", {
                      minimumFractionDigits: 4,
                      maximumFractionDigits: 4,
                    })}{" "}
                    · {analysis.result.total}/{analysis.result.denominator * 5}{" "}
                    pontos
                  </p>
                  <div className="result-dimensions">
                    {analysis.result.dimensions.map((d, i) => (
                      <div key={i}>
                        <span>{dimensionNames[i]}</span>
                        <div>
                          <i style={{ width: d.index + "%" }} />
                        </div>
                        <b>{d.index}</b>
                      </div>
                    ))}
                  </div>
                  {dirty && (
                    <div className="result-stale">
                      Resultado da última versão salva. Salve para atualizar.
                    </div>
                  )}
                  <div className="pending-recommendation">
                    <ShieldCheck size={17} />
                    <div>
                      <strong>Recomendação pendente</strong>
                      <p>
                        Os limiares precisam de aprovação do negócio. Nenhuma
                        recomendação foi gerada.
                      </p>
                    </div>
                  </div>
                  {analysis.result.criticalOpen && (
                    <div className="inline-warning">
                      Alerta CRÍTICO aberto: AVANÇAR deve permanecer bloqueado.
                    </div>
                  )}
                </>
              ) : (
                <div className="assessment-empty">
                  <BarPlaceholder />
                  <p>
                    Salve as notas para receber o resultado calculado pelo
                    servidor.
                  </p>
                </div>
              )}
              {analysis.result && (
                <div className="analysis-export-actions">
                  <button
                    className="button secondary"
                    disabled={busy || dirty}
                    onClick={exportCriteria}
                  >
                    Exportar critérios CSV
                  </button>
                  <button
                    className="button secondary"
                    disabled={busy || dirty}
                    onClick={() => setShowReport(true)}
                  >
                    Resumo para PDF
                  </button>
                </div>
              )}
              <small>
                Faixas e critérios demonstrativos, ainda não aprovados.
              </small>
            </section>
            <section className="card workflow-card">
              <h3>Próximo passo</h3>
              {canTriage ? (
                <>
                  <p>
                    Valide situação cadastral, razão social e CNAE antes da
                    auditoria.
                  </p>
                  <button
                    className="button primary"
                    disabled={busy || triageDirty}
                    onClick={() =>
                      setAction({ type: "triage", state: "EM_AUDITORIA" })
                    }
                  >
                    Registrar triagem <ArrowRight size={15} />
                  </button>
                </>
              ) : canEdit ? (
                <>
                  <p>
                    Após salvar todos os critérios desta versão, envie para
                    revisão de outro analista.
                  </p>
                  <button
                    className="button primary"
                    disabled={busy || dirty || !analysis.result}
                    onClick={() =>
                      setAction({ type: "transition", state: "EM_REVISAO" })
                    }
                  >
                    Enviar para revisão <ArrowRight size={15} />
                  </button>
                  {dirty && (
                    <small>Salve suas alterações antes de continuar.</small>
                  )}
                </>
              ) : canReview ? (
                <>
                  <p>
                    Revise notas e evidências. Registre sua justificativa para
                    concluir ou devolver.
                  </p>
                  <button
                    className="button primary"
                    disabled={busy}
                    onClick={() =>
                      setAction({ type: "transition", state: "CONCLUIDA" })
                    }
                  >
                    <Check size={15} /> Concluir revisão
                  </button>
                  <button
                    className="button secondary"
                    disabled={busy}
                    onClick={() =>
                      setAction({ type: "transition", state: "EM_AUDITORIA" })
                    }
                  >
                    Devolver para correção
                  </button>
                </>
              ) : (
                <p>
                  {analysis.state === "EM_REVISAO"
                    ? "Aguardando revisão por outro analista. O autor não pode aprovar a própria avaliação."
                    : analysis.state === "CONCLUIDA"
                      ? "Avaliação concluída e congelada. A publicação está bloqueada até a aprovação das regras de negócio."
                      : "Somente o responsável pode editar esta avaliação."}
                </p>
              )}
            </section>
            <div className="assessment-trust">
              <ShieldCheck size={17} />
              <p>
                Alterações registradas em auditoria. Evidências são referências
                textuais demonstrativas, sem documentos verificados.
              </p>
            </div>
          </aside>
        </div>
      )}
      {showReport && analysis.result && (
        <PrintableReport
          rows={[
            {
              analysisId: analysis.id,
              startupId: analysis.startup_id,
              name: analysis.name,
              sector: analysis.sector,
              index: analysis.result.index,
              state: analysis.state,
              criteriaVersion: analysis.criteria_version,
              criteriaCount: analysis.result.denominator,
            },
          ]}
          period="Avaliação individual salva"
          onClose={() => setShowReport(false)}
        />
      )}
      {action && (
        <ActionDialog
          action={action}
          analysis={analysis}
          busy={busy}
          onCancel={() => setAction(null)}
          serverError={error}
          onSubmit={(body) =>
            mutate(
              action.type === "flag" || action.type === "resolve"
                ? "flags"
                : "transition",
              { revision: analysis.revision, ...body },
            )
          }
        />
      )}
    </div>
  );
}
function BarPlaceholder() {
  return (
    <div className="bar-placeholder">
      <i />
      <i />
      <i />
      <i />
    </div>
  );
}
function ActionDialog({
  action,
  analysis,
  busy,
  onCancel,
  onSubmit,
  serverError,
}) {
  const [error, setError] = useState("");
  const ref = React.useRef(null);
  React.useEffect(() => {
    const before = document.activeElement,
      overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    ref.current.focus();
    const listener = (e) => {
      if (e.key === "Escape" && !busy) onCancel();
      if (e.key === "Tab") {
        const els = [
          ...ref.current.querySelectorAll("button,input,select,textarea"),
        ].filter((el) => !el.disabled);
        const first = els[0],
          last = els.at(-1);
        if (
          e.shiftKey &&
          (document.activeElement === first ||
            document.activeElement === ref.current)
        ) {
          e.preventDefault();
          last?.focus();
        } else if (
          !e.shiftKey &&
          (document.activeElement === last ||
            document.activeElement === ref.current)
        ) {
          e.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener("keydown", listener);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener("keydown", listener);
      before?.focus();
    };
  }, [busy]);
  async function submit(e) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const reason = f.get("justification")?.trim();
    if (reason && reason.length < 10) {
      setError("Escreva ao menos 10 caracteres de justificativa.");
      return;
    }
    let body;
    if (action.type === "flag")
      body = { title: f.get("title"), severity: f.get("severity") };
    else if (action.type === "resolve")
      body = { id: action.flagId, resolution: reason };
    else
      body = {
        state: action.type === "triage" ? f.get("decision") : action.state,
        justification: reason,
        ...(action.type === "triage"
          ? {
              triage: {
                companyStatus: f.get("companyStatus"),
                legalName: f.get("legalName"),
                cnae: f.get("cnae"),
              },
            }
          : {}),
      };
    await onSubmit(body);
  }
  return (
    <div className="modal-backdrop">
      <section
        className="modal action-dialog"
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="action-title"
      >
        <div className="modal-header">
          <h2 id="action-title">
            {action.type === "flag"
              ? "Registrar ponto de atenção"
              : action.type === "resolve"
                ? "Resolver ponto de atenção"
                : action.type === "triage"
                  ? "Triagem cadastral"
                  : action.state === "CONCLUIDA"
                    ? "Concluir revisão"
                    : action.state === "EM_AUDITORIA"
                      ? "Devolver para correção"
                      : "Enviar para revisão"}
          </h2>
          <button
            className="icon-button"
            disabled={busy}
            aria-label="Fechar janela"
            onClick={onCancel}
          >
            <X size={20} />
          </button>
        </div>
        <form className="modal-body startup-form" onSubmit={submit}>
          {action.type === "triage" && (
            <>
              <p>
                Revise os dados disponíveis e confirme a decisão de triagem. A
                consulta cadastral, quando realizada no cadastro, aparece na
                pré-triagem.
              </p>
              <label>
                Razão social
                <input
                  name="legalName"
                  defaultValue={
                    analysis.onboarding?.registry?.legalName ||
                    analysis.onboarding?.legalName ||
                    analysis.name
                  }
                  required
                  maxLength={150}
                />
              </label>
              <label>
                Situação cadastral
                <select
                  name="companyStatus"
                  required
                  defaultValue={
                    ["ATIVA", "INAPTA", "BAIXADA", "SUSPENSA"].includes(
                      analysis.onboarding?.registry?.status,
                    )
                      ? analysis.onboarding.registry.status
                      : ""
                  }
                >
                  <option value="">Selecione após verificar</option>
                  <option>ATIVA</option>
                  <option>INAPTA</option>
                  <option>BAIXADA</option>
                  <option>SUSPENSA</option>
                </select>
              </label>
              <label>
                CNAE de referência
                <input
                  name="cnae"
                  defaultValue={formatCnae(
                    analysis.onboarding?.registry?.cnae || "",
                  )}
                  onChange={(e) => {
                    e.target.value = formatCnae(e.target.value);
                  }}
                  maxLength={9}
                  placeholder="Código e atividade fictícios"
                  required
                />
              </label>
              <label>
                Decisão da triagem
                <select
                  name="decision"
                  defaultValue={
                    analysis.legalIdentity?.registered
                      ? "EM_AUDITORIA"
                      : "REPROVADA_TRIAGEM"
                  }
                >
                  <option
                    value="EM_AUDITORIA"
                    disabled={!analysis.legalIdentity?.registered}
                  >
                    Aprovar e iniciar auditoria
                  </option>
                  <option value="REPROVADA_TRIAGEM">Reprovar na triagem</option>
                </select>
              </label>
            </>
          )}
          {action.type === "flag" ? (
            <>
              <label>
                Descrição do alerta
                <input
                  name="title"
                  maxLength={200}
                  required
                  placeholder="Ex.: documentação regulatória pendente"
                />
              </label>
              <label>
                Severidade
                <select name="severity">
                  <option value="MEDIO">Médio</option>
                  <option value="ALTO">Alto</option>
                  <option value="CRITICO">Crítico</option>
                </select>
              </label>
            </>
          ) : (
            <label>
              Justificativa
              <textarea
                name="justification"
                rows={4}
                required
                minLength={10}
                maxLength={2000}
                placeholder="Registre os motivos desta ação (mínimo de 10 caracteres)."
              />
            </label>
          )}
          {(error || serverError) && (
            <p className="inline-warning" role="alert">
              {error || serverError}
            </p>
          )}
          <div className="form-note">
            <ShieldCheck size={16} /> Esta ação será registrada na auditoria do
            ambiente de demonstração.
          </div>
          <div className="modal-actions">
            <button
              className="button secondary"
              type="button"
              disabled={busy}
              onClick={onCancel}
            >
              Cancelar
            </button>
            <button className="button primary" disabled={busy} type="submit">
              {busy ? "Salvando…" : "Confirmar"} <ArrowRight size={15} />
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
