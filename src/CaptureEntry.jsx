import { accountURL } from "./api.js";
import React, { useEffect, useState } from "react";
import { api } from "./api.js";
import FormFields from "./QuestionnaireFields.jsx";
import { useSubmissionDraft } from "./useSubmissionDraft.js";
import { stages } from "./AdmissionPanel.jsx";
import { uploadPrivate } from "./DevelopmentPlan.jsx";
export default function CaptureEntry({ slug, session, onBack }) {
  const [form, setForm] = useState(null),
    [error, setError] = useState(""),
    [email, setEmail] = useState(""),
    [notice, setNotice] = useState("");
  const [tracking, setTracking] = useState([]),
    [supplement, setSupplement] = useState("");
  async function track() {
    if (!session?.actor) return;
    const r = await api("/captacao/my-submissions");
    const mine = r.items.filter(
      (s) => s.slug === slug && s.state === "SUBMITTED",
    );
    setTracking(
      await Promise.all(
        mine.map((s) => api("/journey/submissions/" + s.id + "/status")),
      ),
    );
  }
  const draft = useSubmissionDraft("/captacao/drafts", track);
  useEffect(() => {
    api("/captacao/forms/" + slug)
      .then(setForm)
      .catch((e) => setError(e.message));
  }, [slug, session?.actor?.id]);
  useEffect(() => {
    track().catch((e) => setError(e.message));
  }, [slug, session?.actor?.id]);
  async function register(e) {
    e.preventDefault();
    try {
      await api("/captacao/register", {
        method: "POST",
        body: { slug, email },
      });
      setNotice(
        "Solicitação recebida. Confira o link de verificação no seu e-mail.",
      );
    } catch (e) {
      setError(e.message);
    }
  }
  async function start() {
    try {
      draft.open(
        await api("/captacao/forms/" + slug + "/draft", {
          method: "POST",
          body: {},
        }),
      );
    } catch (e) {
      setError(e.message);
    }
  }
  return (
    <main className="auth-page">
      <section className="card criterion-editor">
        <div className="card-heading">
          <h2>{form?.definition.title || "Captação ADTIS"}</h2>
          <button className="button secondary" onClick={onBack}>
            Voltar
          </button>
        </div>
        {(error || draft.error) && <p role="alert">{error || draft.error}</p>}
        {(notice || draft.notice) && (
          <p role="status">{notice || draft.notice}</p>
        )}
        {!session?.actor ? (
          <>
            <p>Confirme seu e-mail para salvar e acompanhar a inscrição.</p>
            {form?.audience === "PUBLIC" && (
              <form onSubmit={register}>
                <label>
                  E-mail
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </label>
                <button className="button primary">Receber acesso</button>
              </form>
            )}
            <button
              className="button secondary"
              onClick={() =>
                dispatchEvent(new CustomEvent("adtis:session-required"))
              }
            >
              Já tenho acesso: entrar
            </button>
          </>
        ) : !draft.active ? (
          <>
            <p>
              As respostas permanecem vinculadas a esta versão do questionário.
            </p>
            <button className="button primary" onClick={start}>
              Abrir meu rascunho
            </button>
          </>
        ) : (
          <>
            <FormFields
              definition={draft.active.definition}
              submissionId={draft.active.id}
              answers={draft.answers}
              setAnswers={draft.setAnswers}
              disabled={draft.active.state !== "DRAFT"}
            />
            {draft.active.state === "DRAFT" ? (
              <div className="modal-actions">
                <button
                  className="button secondary"
                  disabled={draft.busy}
                  onClick={() => draft.save().catch(() => {})}
                >
                  Salvar rascunho
                </button>
                <button
                  className="button primary"
                  disabled={draft.busy}
                  onClick={() => draft.save(true).catch(() => {})}
                >
                  Enviar respostas
                </button>
              </div>
            ) : (
              <p>
                Inscrição enviada e preservada. A equipe realizará a triagem.
              </p>
            )}
          </>
        )}
        {tracking.map((s) => (
          <section key={s.id}>
            <h3>Acompanhamento da inscrição</h3>
            <p>Protocolo: {s.protocol}</p>
            <p>{stages[s.stage]}</p>
            {s.justification && <p>{s.justification}</p>}
            {s.requests.map((r, i) => (
              <p key={i}>Solicitação: {r.reason}</p>
            ))}
            {s.interviews.map((i, n) => (
              <p key={n}>
                Entrevista: {new Date(i.startsAt).toLocaleString("pt-BR")} ·{" "}
                {i.agenda}
              </p>
            ))}
            {s.supplements.map((x) => (
              <section key={x.id}>
                <p>Complementação enviada: {x.body}</p>
                {(x.evidence || []).map((a) => (
                  <p key={a.id}>
                    <a
                      href={accountURL("/api/files/" + a.id)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {a.name}
                    </a>
                  </p>
                ))}
                {s.stage === "COMPLEMENT_REQUIRED" && (
                  <label>
                    Anexar documento complementar
                    <input
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg"
                      onChange={async (e) => {
                        const file = e.target.files[0];
                        if (!file) return;
                        try {
                          await uploadPrivate(file, { supplementId: x.id });
                          await track();
                        } catch (e) {
                          setError(e.message);
                        }
                      }}
                    />
                  </label>
                )}
              </section>
            ))}
            {s.stage === "COMPLEMENT_REQUIRED" && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    await api("/journey/submissions/" + s.id + "/supplements", {
                      method: "POST",
                      body: { body: supplement },
                    });
                    setSupplement("");
                    await track();
                    setNotice("Complementação registrada.");
                  } catch (e) {
                    setError(e.message);
                  }
                }}
              >
                <label>
                  Informações complementares
                  <textarea
                    minLength={8}
                    maxLength={10000}
                    required
                    value={supplement}
                    onChange={(e) => setSupplement(e.target.value)}
                  />
                </label>
                <button className="button primary">
                  Enviar complementação
                </button>
              </form>
            )}
          </section>
        ))}
      </section>
    </main>
  );
}
