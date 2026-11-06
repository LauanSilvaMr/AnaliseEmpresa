/**
 * GUIA DE LEITURA — src/DisecAssessment.jsx
 * Função: Formulário de pontuação DISEC, evidências, entrevista e reavaliação.
 * Efeitos: Carrega versões e avaliações; salva rascunho ou conclui pela API.
 * Manutenção: Ajuda, organização e campos de apresentação. Não calcular uma metodologia alternativa só
 *   no navegador.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import React, { useState, useEffect } from "react";
import { api } from "./api";
import { pillars, verticals } from "../shared/disec-method.mjs";
import DisecResult from "./DisecResult";
export default function DisecAssessment({ analysis, actor, onDirtyChange }) {
  const [data, setData] = useState(null),
    [selected, setSelected] = useState(""),
    [payload, setPayload] = useState(null),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false);
  const row = data?.items.find((e) => e.id === selected);
  const dirty =
    !!row && JSON.stringify(payload) !== JSON.stringify(row.payload);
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
    }
  }
  useEffect(() => {
    load();
  }, [analysis.id]);
  const method = row?.method;
  // Envia criar, salvar ou concluir; o servidor verifica revisão, evidências e permissões.
  async function mutate(action) {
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
      scores: p.scores.map((s) => (s.id === id ? { ...s, [key]: value } : s)),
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
            onClick={() => {
              if (
                !dirty ||
                window.confirm("Descartar o rascunho e recarregar?")
              )
                load();
            }}
          >
            Recarregar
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
                  disabled={
                    busy ||
                    dirty ||
                    !data.methods.length ||
                    !data.canCreate ||
                    analysis.assigned_to !== actor.id ||
                    data.items.some((e) => !e.completed_at)
                  }
                  onClick={() => mutate("create")}
                >
                  {data.items.length
                    ? "Iniciar reavaliação"
                    : "Iniciar avaliação"}
                </button>
              </div>
            </div>
            {!data.methods.length && (
              <p>
                O administrador precisa ativar a metodologia em Gestão →
                Critérios e versões.
              </p>
            )}
            {analysis.state !== "EM_AUDITORIA" && (
              <p>
                Para iniciar ou editar uma avaliação, conclua a triagem e inicie
                a auditoria. O histórico continua disponível para leitura.
              </p>
            )}
          </div>
          {row && payload && (
            <>
              <div className="card onboarding-form disec-body">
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
                <fieldset
                  disabled={!editable || busy}
                  className="disec-fieldset"
                >
                  <fieldset>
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
                    <fieldset key={p}>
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
                          const s = payload.scores.find((s) => s.id === c.id);
                          return (
                            <div key={c.id} className="assessment-criterion">
                              <h4>
                                {c.name} · peso interno {c.weight}% ·{" "}
                                {c.required ? "Obrigatório" : "Opcional"}
                              </h4>
                              <p className="criterion-guidance">{c.guidance}</p>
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
                                    score(c.id, "justification", e.target.value)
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
                  ))}
                  <label>
                    Pontos fortes
                    <textarea
                      value={payload.strengths}
                      maxLength={4000}
                      onChange={(e) => update("strengths", e.target.value)}
                    />
                  </label>
                  <label>
                    Limitações
                    <textarea
                      value={payload.limitations}
                      maxLength={4000}
                      onChange={(e) => update("limitations", e.target.value)}
                    />
                  </label>
                  <p>
                    Notas pendentes não valem zero. Critérios obrigatórios
                    exigem nota, justificativa e evidência. Opcionais pendentes
                    são excluídos, com normalização dos pesos dos respondidos.
                  </p>
                  <div className="analysis-export-actions">
                    <button
                      className="button secondary"
                      disabled={!dirty}
                      onClick={() => mutate("save")}
                    >
                      Salvar rascunho
                    </button>
                    <button
                      className="button primary"
                      onClick={() => mutate("complete")}
                    >
                      Concluir avaliação
                    </button>
                    <button
                      className="button secondary"
                      disabled={!dirty}
                      onClick={() => {
                        if (window.confirm("Descartar alterações não salvas?"))
                          setPayload(structuredClone(row.payload));
                      }}
                    >
                      Descartar alterações
                    </button>
                  </div>
                </fieldset>
              </div>
              <DisecResult result={row.result} method={method} />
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
