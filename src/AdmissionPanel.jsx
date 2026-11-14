import { accountURL } from "./api.js";
import React, { useEffect, useState } from "react";
import { api } from "./api.js";
export const stages = {
  RECEIVED: "Inscrição recebida",
  IN_TRIAGE: "Em triagem",
  COMPLEMENT_REQUIRED: "Complementação solicitada",
  READY_FOR_INTERVIEW: "Pronta para entrevista",
  INTERVIEW_SCHEDULED: "Entrevista agendada",
  INTERVIEW_DONE: "Entrevista realizada",
  AWAITING_DECISION: "Aguardando decisão",
  ADMITTED: "Admitida",
  NOT_ADMITTED: "Não admitida",
  CLOSED: "Encerrada",
};
const surveyFields = {
  technology: "Tecnologia",
  traction: "Tração",
  team: "Equipe",
  capital: "Capital",
  regulatory: "Regulatório",
  ip: "Propriedade intelectual",
  vertical: "Vertical estratégica",
  synergy: "Sinergia institucional",
  susImpact: "Impacto no SUS",
  persona: "Persona",
  territory: "Território",
  intention: "Intenção",
  agenda: "Agenda",
  decisionMaker: "Decisor envolvido",
};
export default function AdmissionPanel({
  submission,
  session,
  onChange,
  onAdmit,
}) {
  const [data, setData] = useState(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [reason, setReason] = useState(""),
    [userId, setUserId] = useState("");
  const [startsAt, setStartsAt] = useState(""),
    [participants, setParticipants] = useState(""),
    [agenda, setAgenda] = useState("");
  const [survey, setSurvey] = useState({}),
    [minutes, setMinutes] = useState(""),
    [opinion, setOpinion] = useState(""),
    [evidence, setEvidence] = useState(""),
    [outcome, setOutcome] = useState("ADMIT");
  const base = "/journey/submissions/" + submission.id;
  const can = (a) =>
    session.capabilities.some(
      (c) =>
        c.action === a &&
        (!submission.startup_id ||
          c.scope.type === "GLOBAL" ||
          c.scope.id === submission.startup_id),
    );
  async function load() {
    setData(await api(base));
  }
  useEffect(() => {
    load().catch((e) => setError(e.message));
  }, [submission.id]);
  async function run(path, body) {
    setBusy(true);
    setError("");
    try {
      await api(path, { method: "POST", body });
      await load();
      await onChange?.();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  if (!data)
    return (
      <p role={error ? "alert" : "status"}>{error || "Carregando jornada…"}</p>
    );
  const p = data.process;
  const next =
    {
      RECEIVED: ["IN_TRIAGE"],
      IN_TRIAGE: ["COMPLEMENT_REQUIRED", "READY_FOR_INTERVIEW"],
      COMPLEMENT_REQUIRED: ["IN_TRIAGE"],
      INTERVIEW_DONE: ["AWAITING_DECISION"],
    }[p.stage] || [];
  return (
    <section>
      <h4>{stages[p.stage]}</h4>
      <p>Protocolo: {submission.id}</p>
      <p>Responsável: {p.responsible_id || "Aguardando atribuição"}</p>
      {error && <p role="alert">{error}</p>}
      <label>
        Justificativa ou pedido de complementação
        <textarea
          minLength={8}
          maxLength={2000}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </label>
      {can("captacao.assign") && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            run(base + "/assign", { userId, revision: p.revision, reason });
          }}
        >
          <label>
            ID do responsável pela inscrição
            <input
              required
              value={userId}
              onChange={(e) => setUserId(e.target.value)}
            />
          </label>
          <button
            className="button secondary"
            disabled={busy || reason.trim().length < 8}
          >
            Atribuir inscrição
          </button>
        </form>
      )}
      {can("captacao.triage") &&
        next.map((stage) => (
          <button
            key={stage}
            className="button secondary"
            disabled={busy || reason.trim().length < 8}
            onClick={() =>
              run(base + "/advance", { stage, revision: p.revision, reason })
            }
          >
            {stages[stage]}
          </button>
        ))}
      {can("captacao.triage") && p.stage === "READY_FOR_INTERVIEW" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            run(base + "/interviews", {
              startsAt: new Date(startsAt).toISOString(),
              participants,
              agenda,
              revision: p.revision,
            });
          }}
        >
          <h4>Agendar entrevista</h4>
          <label>
            Data e hora
            <input
              required
              type="datetime-local"
              value={startsAt}
              onChange={(e) => setStartsAt(e.target.value)}
            />
          </label>
          <label>
            Participantes
            <input
              required
              minLength={3}
              value={participants}
              onChange={(e) => setParticipants(e.target.value)}
            />
          </label>
          <label>
            Pauta
            <textarea
              required
              minLength={8}
              value={agenda}
              onChange={(e) => setAgenda(e.target.value)}
            />
          </label>
          <button className="button primary" disabled={busy}>
            Agendar entrevista
          </button>
        </form>
      )}
      {data.interviews.map((i) => (
        <details key={i.id} open={!i.completed_at}>
          <summary>
            Entrevista · {new Date(i.starts_at).toLocaleString("pt-BR")}
          </summary>
          <p>
            {i.participants} · {i.agenda}
          </p>
          {i.completed_at ? (
            <>
              <p>{i.minutes}</p>
              <p>{i.opinion}</p>
              <dl>
                {Object.entries(i.survey || {}).map(([key, value]) => (
                  <React.Fragment key={key}>
                    <dt>{surveyFields[key] || key}</dt>
                    <dd>{value}</dd>
                  </React.Fragment>
                ))}
              </dl>
            </>
          ) : (
            can("captacao.triage") && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  run("/journey/interviews/" + i.id + "/complete", {
                    minutes,
                    survey,
                    opinion,
                    evidence,
                    revision: p.revision,
                  });
                }}
              >
                <h4>Levantamento DISEC</h4>
                {Object.entries(surveyFields).map(([key, label]) => (
                  <label key={key}>
                    {label}
                    <textarea
                      required
                      maxLength={2000}
                      value={survey[key] || ""}
                      onChange={(e) =>
                        setSurvey({ ...survey, [key]: e.target.value })
                      }
                    />
                  </label>
                ))}
                <label>
                  Ata
                  <textarea
                    required
                    minLength={8}
                    maxLength={10000}
                    value={minutes}
                    onChange={(e) => setMinutes(e.target.value)}
                  />
                </label>
                <label>
                  Parecer técnico
                  <textarea
                    required
                    minLength={8}
                    maxLength={2000}
                    value={opinion}
                    onChange={(e) => setOpinion(e.target.value)}
                  />
                </label>
                <label>
                  Referências das evidências
                  <textarea
                    value={evidence}
                    onChange={(e) => setEvidence(e.target.value)}
                  />
                </label>
                <button className="button primary" disabled={busy}>
                  Concluir entrevista e parecer
                </button>
              </form>
            )
          )}
        </details>
      ))}
      {can("captacao.decide") && p.stage === "AWAITING_DECISION" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            run(base + "/decision", { outcome, reason, revision: p.revision });
          }}
        >
          <label>
            Decisão administrativa
            <select
              value={outcome}
              onChange={(e) => setOutcome(e.target.value)}
            >
              {Object.entries({
                ADMIT: "Admitir",
                COMPLEMENT: "Solicitar complementação",
                DEFER: "Adiar",
                REJECT: "Não admitir",
                REFER: "Encaminhar para outra iniciativa",
              }).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <button
            className="button primary"
            disabled={busy || reason.trim().length < 8}
          >
            Registrar decisão
          </button>
        </form>
      )}
      {p.justification && <p>Decisão: {p.justification}</p>}
      {p.stage === "ADMITTED" &&
        submission.triage_state !== "LINKED" &&
        can("captacao.decide") && (
          <button className="button primary" onClick={onAdmit}>
            Criar ou vincular cadastro empresarial
          </button>
        )}
      {data.supplements.map((s) => (
        <section key={s.id}>
          <p>
            Complementação: {s.body} ·{" "}
            {new Date(s.created_at).toLocaleString("pt-BR")}
          </p>
          {(s.evidence || []).map((a) => (
            <p key={a.id}>
              <a href={accountURL("/api/files/" + a.id)} target="_blank" rel="noreferrer">
                {a.name}
              </a>
            </p>
          ))}
        </section>
      ))}
      <details>
        <summary>Histórico da inscrição</summary>
        {data.events.map((e) => (
          <p key={e.id}>
            {new Date(e.created_at).toLocaleString("pt-BR")} · {e.actor_id} ·{" "}
            {stages[e.next_stage] || e.kind}: {e.reason}
          </p>
        ))}
      </details>
    </section>
  );
}
