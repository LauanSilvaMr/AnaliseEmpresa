import { generateUUID } from "./utils/uuid.js";
/**
 * GUIA DE LEITURA — src/DisecSettings.jsx
 * Função: Editor administrativo da metodologia DISEC, com simulação e ativação de versão.
 * Efeitos: Mantém rascunho local e solicita simulação ou gravação pela API.
 * Manutenção: Campos permitidos pelo validador compartilhado. Uma ativação cria versão; não reescreve
 *   avaliações antigas.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import React, { useState, useEffect } from "react";
import { api } from "./api";
import {
  pillars,
  validateMethod,
  displayScore,
} from "../shared/disec-method.mjs";
import DisecResult from "./DisecResult";
export default function DisecSettings({ onDirtyChange = () => {} }) {
  const [data, setData] = useState(null),
    [config, setConfig] = useState(null),
    [reason, setReason] = useState(""),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [preview, setPreview] = useState(null),
    [notes, setNotes] = useState({
      maturity: 75,
      alignment: 80,
      readiness: 90,
    });
  const dirty =
    !!data &&
    JSON.stringify(config) !==
      JSON.stringify(data.items[0]?.config ?? data.initial);
  useEffect(() => {
    onDirtyChange(dirty);
    return () => onDirtyChange(false);
  }, [dirty, onDirtyChange]);
  useEffect(() => {
    const f = (e) => {
      e.preventDefault();
      e.returnValue = "";
    };
    if (dirty) window.addEventListener("beforeunload", f);
    return () => window.removeEventListener("beforeunload", f);
  }, [dirty]);
  // Busca as metodologias e inicia a edição a partir da versão carregada.
  async function load() {
    try {
      const d = await api("/disec/methods");
      setData(d);
      setConfig(structuredClone(d.items[0]?.config ?? d.initial));
      setPreview(null);
      setReason("");
      setError("");
    } catch (e) {
      setError(e.message);
    }
  }
  useEffect(() => {
    load();
  }, []);
  // Atualiza o rascunho local e invalida a simulação anterior para exigir uma nova conferência.
  function edit(fn) {
    setConfig((c) => {
      const next = structuredClone(c);
      fn(next);
      return next;
    });
    setPreview(null);
    setNotice("");
  }
  // Envia configuração e notas de exemplo ao servidor sem ativar uma nova versão.
  async function simulate() {
    setBusy(true);
    setError("");
    try {
      validateMethod(config);
      setPreview(
        await api("/disec/simulate", {
          method: "POST",
          body: { config, notes },
        }),
      );
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  // Solicita nova versão após simulação e justificativa; não modifica a metodologia presa a avaliações
  // existentes.
  async function activate() {
    setBusy(true);
    setError("");
    try {
      validateMethod(config);
      await api("/disec/methods", {
        method: "POST",
        body: { config, reason, baseVersion: data.items[0]?.version ?? 0 },
      });
      await load();
      setNotice(
        "Nova versão ativada. Avaliações anteriores preservadas; novas avaliações usarão esta configuração.",
      );
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="disec-settings">
      <div className="card criteria-admin-intro">
        <div>
          <span className="section-kicker">METODOLOGIA DISEC</span>
          <h2>Configure a avaliação.</h2>
          <p>
            Pesos, critérios, escalas e cortes. Cada ativação cria uma versão;
            avaliações iniciadas conservam sua metodologia.
          </p>
        </div>
      </div>
      {error && (
        <div className="workflow-alert error" role="alert">
          {error}
          <button className="button secondary" onClick={load}>
            Recarregar
          </button>
        </div>
      )}
      {notice && (
        <p className="connection-banner" role="status">
          {notice}
        </p>
      )}
      {config && (
        <fieldset disabled={busy} className="disec-fieldset">
          <div className="card onboarding-form disec-body">
            <label>
              Nome da metodologia
              <input
                value={config.name}
                maxLength={120}
                onChange={(e) => edit((c) => (c.name = e.target.value))}
              />
            </label>
            <p>
              Versão ativa:{" "}
              {data.items[0]?.version ?? "Nenhuma — ative a versão inicial"}{" "}
              {dirty && "· Rascunho alterado"}
            </p>
            <h3>Pilares e cálculo da nota final</h3>
            <div className="onboarding-grid">
              {pillars.map(([p, label]) => (
                <fieldset key={p}>
                  <legend>{label}</legend>
                  <label>
                    Peso na nota final (%)
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.01"
                      value={config.weights[p]}
                      onChange={(e) =>
                        edit((c) => (c.weights[p] = Number(e.target.value)))
                      }
                    />
                  </label>
                  <label>
                    Cálculo do pilar
                    <select
                      value={config.aggregation[p]}
                      onChange={(e) =>
                        edit((c) => (c.aggregation[p] = e.target.value))
                      }
                    >
                      <option value="weighted">
                        Média ponderada pelos pesos internos
                      </option>
                      <option value="simple">
                        Média simples dos critérios
                      </option>
                    </select>
                  </label>
                  {p !== "readiness" && (
                    <label>
                      Corte para classificação (0–100)
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="0.01"
                        value={config.thresholds[p]}
                        onChange={(e) =>
                          edit(
                            (c) => (c.thresholds[p] = Number(e.target.value)),
                          )
                        }
                      />
                    </label>
                  )}
                </fieldset>
              ))}
            </div>
            <p>
              Pesos dos pilares:{" "}
              {Object.values(config.weights).reduce((a, b) => a + b, 0)}%. Devem
              somar 100%. Prontidão não altera a trilha.
            </p>
            <h3>Escala de pontuação</h3>
            {config.scale.map((s, i) => (
              <div className="onboarding-grid" key={i}>
                <label>
                  Nota
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    value={s.value}
                    onChange={(e) =>
                      edit((c) => (c.scale[i].value = Number(e.target.value)))
                    }
                  />
                </label>
                <label>
                  Significado
                  <input
                    value={s.label}
                    maxLength={250}
                    onChange={(e) =>
                      edit((c) => (c.scale[i].label = e.target.value))
                    }
                  />
                </label>
                <button
                  type="button"
                  className="button secondary"
                  disabled={config.scale.length <= 2}
                  onClick={() => edit((c) => c.scale.splice(i, 1))}
                >
                  Remover opção {s.value}
                </button>
              </div>
            ))}
            <button
              className="button secondary"
              type="button"
              disabled={config.scale.length >= 21}
              onClick={() =>
                edit((c) =>
                  c.scale.push({
                    value: c.scale.at(-1).value + 1,
                    label: "Nova opção",
                  }),
                )
              }
            >
              Adicionar opção à escala
            </button>
            <label>
              Casas decimais na apresentação
              <input
                type="number"
                min="0"
                max="4"
                value={config.decimals}
                onChange={(e) =>
                  edit((c) => (c.decimals = Number(e.target.value)))
                }
              />
            </label>
            {pillars.map(([p, name]) => (
              <fieldset key={p}>
                <legend>{name} — critérios e pesos internos</legend>
                <p>
                  Total:{" "}
                  {config.criteria
                    .filter((c) => c.pillar === p)
                    .reduce((a, c) => a + c.weight, 0)}
                  % (obrigatório: 100%). Na média simples, os pesos ficam
                  guardados, mas não são usados no cálculo.
                </p>
                {config.criteria.map(
                  (criterion, i) =>
                    criterion.pillar === p && (
                      <div className="assessment-criterion" key={criterion.id}>
                        <label>
                          Nome do critério
                          <input
                            maxLength={120}
                            value={criterion.name}
                            onChange={(e) =>
                              edit((c) => (c.criteria[i].name = e.target.value))
                            }
                          />
                        </label>
                        <label>
                          Orientação e evidências esperadas
                          <textarea
                            value={criterion.guidance}
                            maxLength={2000}
                            onChange={(e) =>
                              edit(
                                (c) =>
                                  (c.criteria[i].guidance = e.target.value),
                              )
                            }
                          />
                        </label>
                        <div className="onboarding-grid">
                          <label>
                            Peso interno (%)
                            <input
                              type="number"
                              min="0.01"
                              max="100"
                              step="0.01"
                              value={criterion.weight}
                              onChange={(e) =>
                                edit(
                                  (c) =>
                                    (c.criteria[i].weight = Number(
                                      e.target.value,
                                    )),
                                )
                              }
                            />
                          </label>
                          <label>
                            Pilar
                            <select
                              value={criterion.pillar}
                              onChange={(e) =>
                                edit(
                                  (c) =>
                                    (c.criteria[i].pillar = e.target.value),
                                )
                              }
                            >
                              {pillars.map(([v, n]) => (
                                <option key={v} value={v}>
                                  {n}
                                </option>
                              ))}
                            </select>
                          </label>
                        </div>
                        <label className="onboarding-auto">
                          <input
                            type="checkbox"
                            checked={criterion.required}
                            onChange={(e) =>
                              edit(
                                (c) =>
                                  (c.criteria[i].required = e.target.checked),
                              )
                            }
                          />
                          Obrigatório para concluir
                        </label>
                        <button
                          type="button"
                          className="button secondary"
                          onClick={() => edit((c) => c.criteria.splice(i, 1))}
                        >
                          Remover critério
                        </button>
                      </div>
                    ),
                )}
                <button
                  className="button secondary"
                  type="button"
                  onClick={() =>
                    edit((c) =>
                      c.criteria.push({
                        id:
                          "criterion_" +
                          generateUUID().replaceAll("-", ""),
                        pillar: p,
                        name: "Novo critério",
                        guidance: "",
                        weight: 1,
                        required: true,
                      }),
                    )
                  }
                >
                  Adicionar critério em {name}
                </button>
              </fieldset>
            ))}
            <p>
              Critérios opcionais pendentes não recebem zero: são excluídos da
              média e os pesos dos respondidos são proporcionalmente
              normalizados. Sem nenhum critério respondido em um pilar, a
              conclusão permanece bloqueada.
            </p>
            <h3>Classificação e encaminhamentos</h3>
            <p>
              Converter: ambos nos cortes; Desenvolver: só alinhamento no corte;
              Conectar: só maturidade no corte; Nutrir: ambos abaixo. Os cortes
              são configurados nos pilares.
            </p>
            {Object.entries(config.routes).map(([status, value]) => (
              <label key={status}>
                {status}
                <textarea
                  value={value}
                  maxLength={1000}
                  onChange={(e) =>
                    edit((c) => (c.routes[status] = e.target.value))
                  }
                />
              </label>
            ))}
            <h3>Ordem de abordagem dentro de cada trilha</h3>
            {config.order.map((r, i) => (
              <div key={i} className="onboarding-grid">
                <label>
                  {i + 1}º critério
                  <select
                    value={r.field}
                    onChange={(e) =>
                      edit((c) => (c.order[i].field = e.target.value))
                    }
                  >
                    <option value="readiness">Prontidão</option>
                    <option value="final">Nota final</option>
                    <option value="completedAt">Data da conclusão</option>
                  </select>
                </label>
                <label>
                  Sentido
                  <select
                    value={r.direction}
                    onChange={(e) =>
                      edit((c) => (c.order[i].direction = e.target.value))
                    }
                  >
                    <option value="desc">Maior / mais recente primeiro</option>
                    <option value="asc">Menor / mais antiga primeiro</option>
                  </select>
                </label>
              </div>
            ))}
            <h3>Simular antes de ativar</h3>
            <p>
              Teste os pesos e cortes com notas de pilares de 0 a 100. A
              simulação não grava avaliações.
            </p>
            <div className="onboarding-grid">
              {pillars.map(([p, n]) => (
                <label key={p}>
                  {n}
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    value={notes[p]}
                    onChange={(e) => {
                      setNotes({ ...notes, [p]: Number(e.target.value) });
                      setPreview(null);
                    }}
                  />
                </label>
              ))}
            </div>
            <button
              className="button secondary"
              type="button"
              onClick={simulate}
            >
              Simular cálculo no servidor
            </button>
            {preview && <DisecResult result={preview} method={config} />}
            <label>
              Justificativa da nova versão
              <textarea
                minLength={10}
                maxLength={2000}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </label>
            <div className="analysis-export-actions">
              <button
                type="button"
                className="button primary"
                disabled={
                  !preview ||
                  reason.trim().length < 10 ||
                  (!dirty && data.items.length > 0)
                }
                onClick={activate}
              >
                Ativar nova versão
              </button>
              {data.items.length > 0 && !dirty && (
                <p className="assessment-help" role="status">
                  A versão {data.items[0].version} já está ativa. Não é
                  necessário ativar outra igual. Para criar uma nova versão,
                  altere a configuração, simule e justifique.
                </p>
              )}
              <button
                type="button"
                className="button secondary"
                onClick={() => {
                  if (
                    !dirty ||
                    window.confirm("Descartar alterações da metodologia?")
                  )
                    load();
                }}
              >
                Descartar alterações
              </button>
            </div>
          </div>
          <details className="card disec-body">
            <summary>Histórico de metodologias</summary>
            {data.items.map((m) => (
              <details key={m.version}>
                <summary>
                  Versão {m.version} ·{" "}
                  {new Date(m.created_at).toLocaleString("pt-BR")} ·{" "}
                  {m.created_by}
                </summary>
                <p>{m.reason}</p>
                <pre className="disec-config">
                  {JSON.stringify(m.config, null, 2)}
                </pre>
              </details>
            ))}
          </details>
        </fieldset>
      )}
    </section>
  );
}
