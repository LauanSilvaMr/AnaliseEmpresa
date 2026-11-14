/**
 * GUIA DE LEITURA — src/DisecAssessment.jsx
 * Função: Formulário de pontuação DISEC, evidências, entrevista e reavaliação.
 * Efeitos: Carrega versões e avaliações; salva rascunho ou conclui pela API.
 * Manutenção: Ajuda, organização e campos de apresentação. Não calcular uma metodologia alternativa só
 *   no navegador.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import React, { useState, useEffect } from "react";
import { api, reconnectSession } from "./api";
import {
  pillars,
  verticals,
  calculateAssessment,
} from "../shared/disec-method.mjs";
import DisecResult from "./DisecResult";
export default function DisecAssessment({ analysis, actor, onDirtyChange }) {
  const allowed=action=>actor.capabilities?actor.capabilities.some(c=>c.action===action && (c.scope.type==='GLOBAL'||c.scope.id===analysis.startup_id)):actor.role==='ADMIN';
  const [data, setData] = useState(null),
    [selected, setSelected] = useState(""),
    [payload, setPayload] = useState(null),
    [error, setError] = useState(""),
    [errorCode, setErrorCode] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [approvalReason, setApprovalReason] = useState("");
  const row = data?.items.find((e) => e.id === selected);
  const dirty =
    !!row &&
    !row.completed_at &&
    JSON.stringify(payload) !== JSON.stringify(row.payload);
  const editable =
    !!row &&
    !row.completed_at &&
    row.evaluator === actor.id &&
    row.analysis_id === analysis.id &&
    analysis.assigned_to === actor.id &&
    analysis.state === "EM_AUDITORIA" &&
    !analysis.archived_at;
  useEffect(() => {
    onDirtyChange(dirty);
    return () => onDirtyChange(false);
  }, [dirty, onDirtyChange]);
  // Atualiza o estado local a partir da resposta validada pela API; não recalcula uma nota alternativa.
  function accept(d, id) {
    const r = d.items.find((e) => e.id === id) || d.items[0];
    setData(d);
    setSelected(r?.id ?? "");
    setPayload(r ? structuredClone(r.payload) : null);
  }
  // Carrega o histórico e as versões aplicáveis à empresa.
  async function load() {
    try {
      const d = await api("/disec/analyses/" + analysis.id);
      accept(d, selected);
      setError("");
    } catch (e) {
      setError(e.message);
      setErrorCode(e.code || "");
    }
  }
  useEffect(() => {
    load();
  }, [analysis.id]);
  const method = row?.method;
  const draft = data?.items.find((e) => !e.completed_at);
  // Explica cada impedimento, sem liberar operações que a API proíbe.
  const createBlock = busy
    ? "Aguarde a operação em andamento."
    : dirty
      ? "Salve ou descarte as alterações antes de iniciar outra avaliação."
      : analysis.archived_at
        ? "Empresa inativa: somente consulta."
        : analysis.assigned_to !== actor.id
          ? "Somente o responsável pela análise pode iniciar uma avaliação."
          : analysis.state !== "EM_AUDITORIA"
            ? "Conclua a triagem e encaminhe a análise para avaliação."
            : !data?.methods.length
              ? "Ative a primeira metodologia em Critérios e versões."
              : "";
  let progress = null;
  let validationMessage = "";
  if (payload && method) {
    try {
      progress = calculateAssessment(payload, method);
    } catch (e) {
      validationMessage = e.message;
    }
  }
  const answered = (c) => {
    const answer = payload?.scores.find((s) => s.id === c.id);
    return !!(
      answer &&
      answer.value !== null &&
      answer.justification.trim() &&
      answer.evidence.trim()
    );
  };
  const completedCount = method ? method.criteria.filter(answered).length : 0;
  function revealCriterion(id) {
    const target = document.getElementById("criterion-" + id);
    let parent = target?.parentElement;
    while (parent) {
      if (parent.tagName === "DETAILS") parent.open = true;
      parent = parent.parentElement;
    }
  }
  function continueDraft() {
    if (draft.id === selected) {
      document
        .getElementById("disec-responses")
        ?.scrollIntoView({ behavior: "smooth" });
      return;
    }
    if (
      !dirty ||
      window.confirm("Descartar alterações não salvas e abrir o rascunho?")
    ) {
      accept(data, draft.id);
      document
        .getElementById("disec-responses")
        ?.scrollIntoView({ behavior: "smooth" });
    }
  }
  // Envia criar, salvar ou concluir; o servidor verifica revisão, evidências e permissões.
  async function mutate(action) {
    if (
      action === "complete" &&
      !window.confirm(
        "Concluir esta avaliação? As respostas serão preservadas sem edição. Mudanças futuras exigirão uma nova avaliação.",
      )
    )
      return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const d = await api("/disec/analyses/" + analysis.id, {
        method: "POST",
        body:
          action === "create"
            ? { action, methodVersion: data.methods[0]?.version }
            : { action, id: row.id, revision: row.revision, payload },
      });
      accept(d, action === "create" ? null : row.id);
      setNotice(
        action === "complete"
          ? "Avaliação concluída e preservada no histórico."
          : "Alteração salva.",
      );
    } catch (e) {
      setError(e.message);
      setErrorCode(e.code || "");
    } finally {
      setBusy(false);
    }
  }


  // Aprova uma avaliação concluída.
  // A API verifica o papel do administrador e registra a auditoria.
  async function approveEvaluation() {
    if (!row?.completed_at || !allowed('evaluation.approve')) return;

    const justification = approvalReason.trim();

    if (justification.length < 10 || justification.length > 2000) {
      setError("A justificativa deve ter entre 10 e 2000 caracteres.");
      return;
    }

    if (
      !window.confirm(
        "Confirma a aprovação administrativa desta avaliação DISEC?"
      )
    ) {
      return;
    }

    setBusy(true);
    setError("");
    setErrorCode("");
    setNotice("");

    try {
      await api(`/disec/evaluations/${row.id}/approve`, {
        method: "POST",
        body: {
          revision: row.revision,
          justification,
        },
      });

      const updated = await api(
        "/disec/analyses/" + analysis.id
      );

      accept(updated, row.id);
      setApprovalReason("");
      setNotice("Avaliação DISEC aprovada pelo administrador.");
    } catch (e) {
      setError(e.message);
      setErrorCode(e.code || "");
    } finally {
      setBusy(false);
    }
  }

  // Atualiza um campo do rascunho no navegador; ainda não equivale a salvar no banco.
  function update(key, value) {
    setPayload((p) => ({ ...p, [key]: value }));
    setNotice("");
  }
  // Atualiza a resposta local de um critério; a nota permanece pendente quando o usuário ainda não a
  // informou.
  function score(id, key, value) {
    setPayload((p) => ({
      ...p,
      scores: p.scores.some((s) => s.id === id)
        ? p.scores.map((s) => (s.id === id ? { ...s, [key]: value } : s))
        : [
            ...p.scores,
            { id, value: null, justification: "", evidence: "", [key]: value },
          ],
    }));
    setNotice("");
  }
  return (
    <section className="disec-assessment">
      {error && (
        <div className="workflow-alert error" role="alert">
          {error}
          <button
            className="button secondary"
            disabled={busy}
            onClick={async () => {
              if (errorCode === "SESSION_REQUIRED") {
                try {
                  await reconnectSession();
                  setError("");
                  setNotice(
                    "Sessão restabelecida. Seu preenchimento foi mantido; você pode salvar novamente.",
                  );
                } catch (e) {
                  setError(e.message);
                }
              } else if (
                !dirty ||
                window.confirm(
                  "Recarregar descarta alterações não salvas. Continuar?",
                )
              )
                load();
            }}
          >
            {errorCode === "SESSION_REQUIRED"
              ? "Reconectar sem perder preenchimento"
              : "Tentar novamente"}
          </button>
        </div>
      )}
      {notice && (
        <p className="connection-banner" role="status">
          {notice}
        </p>
      )}
      {data && (
        <>
          <div className="card disec-body">
            <h3>Avaliação DISEC</h3>
            <p>
              Avaliação manual com notas, justificativas e evidências. A
              prontidão organiza os contatos sem mudar a trilha.
            </p>
            <div className="onboarding-grid">
              <label>
                Histórico de avaliações
                <select
                  aria-label="Histórico de avaliações"
                  value={selected}
                  disabled={busy}
                  onChange={(e) => {
                    if (
                      !dirty ||
                      window.confirm("Descartar alterações não salvas?")
                    )
                      accept(data, e.target.value);
                  }}
                >
                  {data.items.length === 0 && (
                    <option value="">Nenhuma avaliação DISEC</option>
                  )}
                  {data.items.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.completed_at ? e.result.status : "Em avaliação"} · v
                      {e.method_version} ·{" "}
                      {new Date(e.created_at).toLocaleString("pt-BR")} ·{" "}
                      {e.evaluator_name}
                    </option>
                  ))}
                </select>
              </label>
              <div className="analysis-export-actions">
                <button
                  className="button primary"
                  disabled={draft ? busy : !!createBlock}
                  onClick={() => (draft ? continueDraft() : mutate("create"))}
                >
                  {draft
                    ? "Continuar avaliação"
                    : data.items.length
                      ? "Iniciar reavaliação"
                      : "Iniciar avaliação"}
                </button>
              </div>
            </div>
            {draft ? (
              <p className="assessment-help">
                Há um rascunho em andamento. Continue e conclua essa avaliação
                antes de abrir outra.
              </p>
            ) : createBlock ? (
              <p className="assessment-help" role="status">
                {createBlock}
              </p>
            ) : (
              <p className="assessment-help">
                {data.items.length
                  ? "A avaliação concluída está preservada. Inicie uma reavaliação para registrar um novo diagnóstico, sem alterar o anterior."
                  : "Comece pela entrevista, preencha os três pilares e confira as pendências antes de concluir."}
              </p>
            )}
          </div>
          {row && payload && (
            <>
              {row.completed_at && (
                <>
                  <DisecResult result={row.result} method={method} />

                  <section className="card disec-body">
                    <h3>Aprovação administrativa DISEC</h3>

                    {row.approved_at ? (
                      <>
                        <p>
                          <strong>Status:</strong> Aprovada
                        </p>
                        <p>
                          <strong>Administrador:</strong>{" "}
                          {row.approver_name || row.approved_by}
                        </p>
                        <p>
                          <strong>Data:</strong>{" "}
                          {new Date(row.approved_at).toLocaleString("pt-BR")}
                        </p>
                        <p>
                          <strong>Justificativa:</strong>{" "}
                          {row.approval_justification}
                        </p>
                      </>
                    ) : (
                      <>
                        <p>
                          <strong>Status:</strong> Aguardando aprovação
                        </p>

                        {allowed('evaluation.approve') ? (
                          <>
                            <label>
                              Justificativa da aprovação
                              <textarea
                                value={approvalReason}
                                minLength={10}
                                maxLength={2000}
                                disabled={busy}
                                placeholder="Descreva os motivos para aprovar esta avaliação."
                                onChange={(e) =>
                                  setApprovalReason(e.target.value)
                                }
                              />
                            </label>

                            <button
                              type="button"
                              className="button primary"
                              disabled={
                                busy ||
                                approvalReason.trim().length < 10 ||
                                approvalReason.trim().length > 2000 ||
                                data.items.some(
                                  (item) =>
                                    item.id !== row.id &&
                                    (
                                      new Date(item.created_at).getTime() >
                                      new Date(row.created_at).getTime() ||
                                      (
                                        item.created_at === row.created_at &&
                                        item.id > row.id
                                      )
                                    )
                                )
                              }
                              onClick={approveEvaluation}
                            >
                              {busy
                                ? "Processando..."
                                : "Aprovar avaliação DISEC"}
                            </button>
                          </>
                        ) : (
                          <p>
                            Somente o administrador pode aprovar
                            esta avaliação.
                          </p>
                        )}
                      </>
                    )}
                  </section>
                </>
              )}
              <div
                className="card onboarding-form disec-body"
                id="disec-responses"
              >
                <p>
                  <strong>Avaliador:</strong> {row.evaluator_name} ·{" "}
                  <strong>Metodologia:</strong> {method.name}, versão{" "}
                  {row.method_version} · Revisão {row.revision}
                </p>
                <p>
                  {row.completed_at
                    ? "Concluída em " +
                      new Date(row.completed_at).toLocaleString("pt-BR")
                    : "Em avaliação — rascunho"}
                  {dirty ? " · Alterações não salvas" : ""}
                </p>
                {!row.completed_at && (
                  <section
                    className="assessment-progress"
                    aria-label="Progresso da avaliação"
                  >
                    <strong>
                      {completedCount} de {method.criteria.length} critérios
                      preenchidos
                    </strong>
                    <progress
                      value={completedCount}
                      max={method.criteria.length}
                    />
                    <span role="status">
                      {dirty
                        ? "Alterações ainda não salvas"
                        : "Rascunho salvo no servidor"}
                    </span>
                    {(progress?.requiredPending.length > 0 ||
                      progress?.missingContext.length > 0 ||
                      validationMessage) && (
                      <div>
                        <details className="assessment-pending">
                          <summary>Ver o que falta para concluir</summary>
                          <ul>
                            {progress?.missingContext.map((item) => (
                              <li key={item}>
                                <a href="#disec-context">{item}</a>
                              </li>
                            ))}
                            {progress?.requiredPending.map((id) => (
                              <li key={id}>
                                <a
                                  href={"#criterion-" + id}
                                  onClick={() => revealCriterion(id)}
                                >
                                  {
                                    method.criteria.find((c) => c.id === id)
                                      ?.name
                                  }
                                  : nota, justificativa e evidência
                                </a>
                              </li>
                            ))}
                            {validationMessage && <li>{validationMessage}</li>}
                          </ul>
                        </details>
                      </div>
                    )}
                  </section>
                )}
                {!row.completed_at && !editable && (
                  <p className="assessment-completed-note">
                    Este rascunho está em modo de consulta: a edição exige
                    empresa ativa, análise em auditoria e o mesmo responsável
                    pela análise e pela avaliação.
                  </p>
                )}
                {row.completed_at && (
                  <p className="assessment-completed-note">
                    Avaliação concluída e protegida contra edição. O resultado
                    acima pertence a esta versão; o histórico e as evidências
                    continuam disponíveis para consulta.
                  </p>
                )}
                <details
                  key={row.id}
                  className="assessment-responses"
                  open={!row.completed_at}
                >
                  <summary>
                    {row.completed_at
                      ? "Consultar respostas e evidências"
                      : "Preencher entrevista e critérios"}
                  </summary>
                  <fieldset
                    disabled={!editable || busy}
                    className="disec-fieldset"
                  >
                    <fieldset id="disec-context">
                      <legend>Enquadramento e entrevista</legend>
                      <label>
                        Vertical principal
                        <select
                          value={payload.primaryVertical}
                          onChange={(e) => {
                            update("primaryVertical", e.target.value);
                            update(
                              "secondaryVerticals",
                              payload.secondaryVerticals.filter(
                                (v) => v !== e.target.value,
                              ),
                            );
                          }}
                        >
                          <option value="">Selecione a vertical</option>
                          {verticals.map(([id, name]) => (
                            <option key={id} value={id}>
                              {id} · {name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <p>Verticais secundárias</p>
                      {verticals
                        .filter(([id]) => id !== payload.primaryVertical)
                        .map(([id, name, desc, strategy]) => (
                          <label className="onboarding-auto" key={id}>
                            <input
                              type="checkbox"
                              checked={payload.secondaryVerticals.includes(id)}
                              onChange={(e) =>
                                update(
                                  "secondaryVerticals",
                                  e.target.checked
                                    ? [...payload.secondaryVerticals, id]
                                    : payload.secondaryVerticals.filter(
                                        (v) => v !== id,
                                      ),
                                )
                              }
                            />
                            {id} · {name}
                          </label>
                        ))}
                      <details>
                        <summary>Descrição das seis verticais</summary>
                        {verticals.map(([id, name, desc, strategy]) => (
                          <p key={id}>
                            <strong>
                              {id} · {name}
                            </strong>
                            : {desc} {strategy}.
                          </p>
                        ))}
                        <p>
                          A orientação estratégica não gera pontuação ou bônus
                          automático.
                        </p>
                      </details>
                      <label>
                        Justificativa do enquadramento
                        <textarea
                          value={payload.verticalReason}
                          maxLength={2000}
                          onChange={(e) =>
                            update("verticalReason", e.target.value)
                          }
                        />
                      </label>
                      <div className="onboarding-grid">
                        <label>
                          Data da entrevista
                          <input
                            type="date"
                            value={payload.interviewDate}
                            onChange={(e) =>
                              update("interviewDate", e.target.value)
                            }
                          />
                        </label>
                        <label>
                          Participantes e decisor envolvido
                          <input
                            value={payload.participants}
                            maxLength={1000}
                            onChange={(e) =>
                              update("participants", e.target.value)
                            }
                          />
                        </label>
                      </div>
                    </fieldset>
                    {pillars.map(([p, name]) => (
                      <details
                        key={p}
                        className="assessment-pillar"
                        open={p === "maturity"}
                      >
                        <summary>
                          {name}
                          <span>
                            {
                              method.criteria
                                .filter((c) => c.pillar === p)
                                .filter(answered).length
                            }{" "}
                            /{" "}
                            {
                              method.criteria.filter((c) => c.pillar === p)
                                .length
                            }{" "}
                            critérios · {method.weights[p]}% da nota
                          </span>
                        </summary>
                        <fieldset>
                          <legend>
                            {name} · {method.weights[p]}% da nota final
                          </legend>
                          <p>
                            {method.aggregation[p] === "weighted"
                              ? "Média ponderada pelos pesos abaixo."
                              : "Média simples dos critérios respondidos."}
                          </p>
                          {method.criteria
                            .filter((c) => c.pillar === p)
                            .map((c) => {
                              const s = payload.scores.find(
                                (s) => s.id === c.id,
                              ) || {
                                value: null,
                                justification: "",
                                evidence: "",
                              };
                              return (
                                <div
                                  key={c.id}
                                  id={"criterion-" + c.id}
                                  className="assessment-criterion"
                                >
                                  <h4>
                                    {c.name} · peso interno {c.weight}% ·{" "}
                                    {c.required ? "Obrigatório" : "Opcional"}
                                  </h4>
                                  <p className="criterion-guidance">
                                    {c.guidance}
                                  </p>
                                  <label>
                                    Pontuação
                                    <select
                                      aria-label={`Pontuação: ${c.name}`}
                                      value={s.value === null ? "" : s.value}
                                      onChange={(e) =>
                                        score(
                                          c.id,
                                          "value",
                                          e.target.value === ""
                                            ? null
                                            : Number(e.target.value),
                                        )
                                      }
                                    >
                                      <option value="">
                                        Pendente — ainda não avaliado
                                      </option>
                                      {method.scale.map((x) => (
                                        <option key={x.value} value={x.value}>
                                          {x.value} · {x.label}
                                        </option>
                                      ))}
                                    </select>
                                  </label>
                                  <label>
                                    Justificativa
                                    <textarea
                                      aria-label={`Justificativa: ${c.name}`}
                                      value={s.justification}
                                      maxLength={2000}
                                      onChange={(e) =>
                                        score(
                                          c.id,
                                          "justification",
                                          e.target.value,
                                        )
                                      }
                                    />
                                  </label>
                                  <label>
                                    Evidências e referências
                                    <textarea
                                      aria-label={`Evidências e referências: ${c.name}`}
                                      value={s.evidence}
                                      maxLength={4000}
                                      placeholder="Documento, página, registro, teste ou entrevista que sustenta a pontuação."
                                      onChange={(e) =>
                                        score(c.id, "evidence", e.target.value)
                                      }
                                    />
                                  </label>
                                </div>
                              );
                            })}
                        </fieldset>
                      </details>
                    ))}
                    <label>
                      Pontos fortes
                      <textarea
                        aria-label="Pontos fortes"
                        value={payload.strengths}
                        maxLength={4000}
                        onChange={(e) => update("strengths", e.target.value)}
                      />
                    </label>
                    <label>
                      Limitações
                      <textarea
                        aria-label="Limitações"
                        value={payload.limitations}
                        maxLength={4000}
                        onChange={(e) => update("limitations", e.target.value)}
                      />
                    </label>
                    <p>
                      Notas pendentes não valem zero. Critérios obrigatórios
                      exigem nota, justificativa e evidência. Opcionais
                      pendentes são excluídos, com normalização dos pesos dos
                      respondidos.
                    </p>
                    {!row.completed_at && (
                      <div className="analysis-export-actions assessment-save-actions">
                        <button
                          className="button secondary"
                          disabled={!dirty}
                          onClick={() => mutate("save")}
                        >
                          Salvar rascunho
                        </button>
                        <button
                          className="button primary"
                          disabled={!progress?.complete}
                          title={
                            !progress?.complete
                              ? "Preencha as pendências indicadas acima para concluir."
                              : "Concluir e preservar esta avaliação"
                          }
                          onClick={() => mutate("complete")}
                        >
                          Concluir avaliação
                        </button>
                        <button
                          className="button secondary"
                          disabled={!dirty}
                          onClick={() => {
                            if (
                              window.confirm("Descartar alterações não salvas?")
                            )
                              setPayload(structuredClone(row.payload));
                          }}
                        >
                          Descartar alterações
                        </button>
                      </div>
                    )}
                  </fieldset>
                </details>
              </div>
              {!row.completed_at && (
                <DisecResult result={row.result} method={method} />
              )}
              {dirty && (
                <p className="connection-banner">
                  O resultado exibido é o último salvo no servidor. Salve ou
                  conclua para atualizá-lo.
                </p>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
