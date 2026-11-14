import { accountRoleLabel, contextLabel } from "../shared/access-experience.mjs";
import AccessManager from "./AccessManager.jsx";
import StaffOperations from "./StaffOperations.jsx";
import { ExecutiveDashboard, CampaignManager } from "./GovernancePanels.jsx";
import RankingPanel from "./RankingPanel.jsx";
import EnterprisePortal from "./EnterprisePortal.jsx";
import FormFields from "./QuestionnaireFields.jsx";
import DisecSettings from "./DisecSettings.jsx";
import EnvironmentSettings from "./EnvironmentSettings.jsx";
import React, { useEffect, useState, useRef } from "react";
import { api } from "./api.js";
import {
  Building2,
  ChevronDown,
  ClipboardCheck,
  FileBarChart,
  LayoutDashboard,
  Menu,
  Megaphone,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import {
  questionTypes,
  visibleQuestions,
  validateAnswers,
} from "../shared/questionnaire.mjs";
const labels = {
  short: "Texto curto",
  long: "Texto longo",
  number: "Número",
  percentage: "Porcentagem",
  date: "Data",
  single: "Escolha única",
  multiple: "Escolha múltipla",
  scale: "Escala",
  contact: "Contato",
  upload: "Documento",
};
const id = () => "q" + crypto.randomUUID().replaceAll("-", "");
const initial = () => ({
  title: "Novo questionário",
  sections: [{ id: "section1", title: "Identificação", questions: [] }],
});
function ErrorMessage({ error }) {
  return error ? (
    <p role="alert" className="section-note">
      {error}
    </p>
  ) : null;
}
export function AccessAcceptance({ initialToken, onDone }) {
  const [publicationSlug, setPublicationSlug] = useState(null);
  const [activationStatus, setActivationStatus] = useState(null);
  const [activatedLogin, setActivatedLogin] = useState("");
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  async function perform(action) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    try { await action(); } catch (e) { setError(e.message); }
    finally { inFlight.current = false; setBusy(false); }
  }
  const [token, setToken] = useState(initialToken),
    [email, setEmail] = useState(""),
    [code, setCode] = useState(""),
    [phrase, setPhrase] = useState(""),
    [password, setPassword] = useState(""),
    [passwordConfirmation, setPasswordConfirmation] = useState(""),
    [name, setName] = useState(""),
    [error, setError] = useState(""),
    [accessInfo, setAccessInfo] = useState(null),
    [stage, setStage] = useState("loading");
  useEffect(() => {
    let active = true;
    api("/identity/access-info", { method: "POST", body: { token: initialToken } })
      .then((info) => {
        if (!active) return;
        setAccessInfo(info);
        setName(info.fullName || "");
        setStage(
          info.requiresEmailVerification && !info.emailVerified
            ? "verify"
            : info.requiresActivationPhrase && !info.activationPhraseVerified
              ? "phrase"
              : "password",
        );
      })
      .catch((e) => { if(active) { setError(e.message); setStage("invalid"); } });
    return () => { active = false; };
  }, [initialToken]);
  async function verifyEmail(e) {
    e.preventDefault();
    await perform(async () => {
      await api("/identity/verify-email", {
        method: "POST",
        body: { token, email, code },
      });
      setCode("");
      setError("");
      setStage(accessInfo?.requiresActivationPhrase && !accessInfo?.activationPhraseVerified ? "phrase" : "password");
    });
  }
  async function verifyPhrase(e) {
    e.preventDefault();
    await perform(async () => {
      await api("/identity/verify-phrase", {
        method: "POST",
        body: { token, phrase },
      });
      setPhrase("");
      setError("");
      setStage("password");
    });
  }
  async function submit(e) {
    e.preventDefault();
    await perform(async () => {
      if (!(accessInfo?.purpose === "INVITE" && accessInfo?.existingCredential) && password !== passwordConfirmation) {
        setError("A confirmação da senha não confere.");
        return;
      }
      const result = await api("/identity/accept", {
        method: "POST",
        body: { token, password, passwordConfirmation, name },
      });
      setPublicationSlug(result.publicationSlug);
      setActivationStatus(result.activationStatus);
      setActivatedLogin(result.login || email.trim().toLowerCase());
      setToken("");
      setPassword("");
      setPasswordConfirmation("");
      setStage("done");
    });
  }
  return (
    <section className="card criterion-editor">
      <div className="card-heading">
        <h2>Acesso à ADTIS</h2>
      </div>
      {stage === "done" ? (
        <>
          <p role="status">{activationStatus === "PENDING_APPROVAL" ? "Conta criada. Aguarde a aprovação administrativa antes de entrar." : activationStatus === "WAITING_START" ? "Conta criada. O login será liberado na data de início do acesso." : activationStatus === "PASSWORD_UPDATED" ? "Senha atualizada. Entre novamente com sua nova senha." : "Conta ativada. Entre com seu e-mail e senha."}</p>
          {activatedLogin && <p>Seu usuário de entrada é o e-mail: <strong>{activatedLogin}</strong>.</p>}
          <p>Você pode entrar nesta aba mantendo as outras contas abertas.</p>
          <ErrorMessage error={error} />
          <button
            className="button primary"
            disabled={busy}
            onClick={() => perform(() => onDone(publicationSlug, activatedLogin))}
          >
            Entrar
          </button>
        </>
      ) : stage === "invalid" ? (
        <><ErrorMessage error={error} /><p>Peça ao administrador um convite válido ou entre se já concluiu a ativação.</p><button className="button primary" disabled={busy} onClick={() => perform(() => onDone(null, ""))}>Voltar para entrar</button></>
      ) : stage === "loading" ? (
        <p>{error || "Validando convite…"}</p>
      ) : stage === "verify" ? (
        <form onSubmit={verifyEmail} aria-busy={busy}><fieldset disabled={busy}>
          <p>Confirme que você controla o endereço que recebeu este convite.</p>
          <label>
            E-mail do convite
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              required
              maxLength={100}
            />
          </label>
          <label>
            Código de 8 dígitos
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 8))}
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{8}"
              required
            />
          </label>
          <p>O código é de uso único e expira em poucos minutos.</p>
          <ErrorMessage error={error} />
          <button className="button primary">Verificar e-mail</button>
        </fieldset></form>
      ) : stage === "phrase" ? (
        <form onSubmit={verifyPhrase} aria-busy={busy}><fieldset disabled={busy}>
          <p>Informe a palavra-chave temporária combinada com o administrador.</p>
          <label>
            Palavra-chave de ativação
            <input
              type="password"
              value={phrase}
              onChange={(e) => setPhrase(e.target.value)}
              autoComplete="one-time-code"
              required
              minLength={16}
              maxLength={256}
            />
          </label>
          <p>Essa palavra-chave confirma apenas este convite e não será sua senha permanente.</p>
          <ErrorMessage error={error} />
          <button className="button primary">Confirmar palavra-chave</button>
        </fieldset></form>
      ) : (
        <form onSubmit={submit} aria-busy={busy}><fieldset disabled={busy}>
          <label>
            Nome
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={100}
            />
          </label>
          <label>
            Senha
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
              required
              minLength={12}
            />
          </label>
          {!(accessInfo?.purpose === "INVITE" && accessInfo?.existingCredential) && (
            <label>
              Confirmar senha
              <input
                type="password"
                value={passwordConfirmation}
                onChange={(e) => setPasswordConfirmation(e.target.value)}
                autoComplete="new-password"
                required
                minLength={12}
              />
            </label>
          )}
          <p>{accessInfo?.purpose === "RECOVERY" ? "Defina e confirme sua nova senha. A senha anterior deixará de funcionar." : accessInfo?.existingCredential ? "Confirme a senha atual da conta existente. Este convite não substitui sua senha." : "Defina e confirme sua senha própria, com pelo menos 12 caracteres."}</p>
          <ErrorMessage error={error} />
          <button className="button primary">Confirmar acesso</button>
        </fieldset></form>
      )}
    </section>
  );
}

export function QuestionnaireBuilder({ session }) {
  const [items, setItems] = useState([]),
    [versions, setVersions] = useState([]),
    [active, setActive] = useState(null),
    [form, setForm] = useState(initial),
    [preview, setPreview] = useState(false),
    [answers, setAnswers] = useState({}),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [library, setLibrary] = useState([]);
  async function load() {
    const [q, l] = await Promise.all([
      api("/captacao/questionnaires"),
      api("/captacao/library"),
    ]);
    setItems(q.items);
    setLibrary(l.items);
  }
  useEffect(() => {
    load().catch((e) => setError(e.message));
  }, []);
  async function choose(q) {
    const r = await api("/captacao/questionnaires/" + q + "/versions");
    setVersions(r.items);
    const v = r.items[0];
    setActive(v);
    setForm(v.definition);
    setPreview(false);
    setAnswers({});
  }
  function changeSection(si, key, value) {
    setForm((f) => ({
      ...f,
      sections: f.sections.map((s, i) =>
        i === si ? { ...s, [key]: value } : s,
      ),
    }));
  }
  function changeQuestion(si, qi, change) {
    changeSection(
      si,
      "questions",
      form.sections[si].questions.map((q, i) =>
        i === qi ? { ...q, ...change } : q,
      ),
    );
  }
  async function save(action = "save") {
    setError("");
    setMessage("");
    try {
      if (!active) {
        const r = await api("/captacao/questionnaires", {
          method: "POST",
          body: { definition: form },
        });
        await load();
        await choose(r.id);
        setMessage("Questionário criado.");
        return;
      }
      const r = await api("/captacao/versions/" + active.id + "/" + action, {
        method: "POST",
        body:
          action === "duplicate"
            ? {}
            : {
                revision: active.revision,
                ...(action === "save" ? { definition: form } : {}),
              },
      });
      await choose(active.questionnaire_id);
      setMessage(
        r.link
          ? "Link de captação autenticada: " + r.link
          : "Operação concluída.",
      );
    } catch (e) {
      setError(e.message);
    }
  }
  const frozen = active?.state === "PUBLISHED";
  const can = (a) => session.capabilities.some((c) => c.action === a);
  return (
    <section className="card criterion-editor">
      <div className="card-heading">
        <h2>Construtor de questionários</h2>
        <button
          className="button secondary"
          onClick={() => {
            setActive(null);
            setVersions([]);
            setForm(initial());
            setAnswers({});
          }}
        >
          Novo questionário
        </button>
      </div>
      <ErrorMessage error={error} />
      {message && <p role="status">{message}</p>}
      <label>
        Questionário
        <select
          value={active?.questionnaire_id || ""}
          onChange={(e) =>
            choose(e.target.value).catch((e) => setError(e.message))
          }
        >
          <option value="">Novo</option>
          {items.map((q) => (
            <option key={q.id} value={q.id}>
              {q.title}
            </option>
          ))}
        </select>
      </label>
      {versions.length > 0 && (
        <label>
          Versão
          <select
            value={active?.id || ""}
            onChange={(e) => {
              const v = versions.find((v) => v.id === e.target.value);
              setActive(v);
              setForm(v.definition);
            }}
          >
            {versions.map((v) => (
              <option key={v.id} value={v.id}>
                v{v.number} · {v.state}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        Título
        <input
          value={form.title}
          disabled={frozen}
          onChange={(e) => setForm({ ...form, title: e.target.value })}
        />
      </label>
      <button className="button secondary" onClick={() => setPreview(!preview)}>
        {preview ? "Voltar ao editor" : "Visualizar prévia"}
      </button>
      {preview ? (
        <>
          <FormFields
            definition={form}
            answers={answers}
            setAnswers={setAnswers}
          />
          <button
            className="button secondary"
            onClick={() => {
              try {
                validateAnswers(form, answers, true, []);
                setMessage(
                  "Simulação validada. Nenhuma resposta foi registrada.",
                );
                setError("");
              } catch (e) {
                setError("Simulação: " + e.message);
              }
            }}
          >
            Validar simulação
          </button>
        </>
      ) : (
        form.sections.map((s, si) => (
          <fieldset key={s.id} disabled={frozen}>
            <legend>Seção {si + 1}</legend>
            <label>
              Título da seção
              <input
                value={s.title}
                onChange={(e) => changeSection(si, "title", e.target.value)}
              />
            </label>
            {s.questions.map((q, qi) => (
              <fieldset key={q.id}>
                <legend>Pergunta {qi + 1}</legend>
                <label>
                  Pergunta
                  <input
                    value={q.label}
                    onChange={(e) =>
                      changeQuestion(si, qi, { label: e.target.value })
                    }
                  />
                </label>
                <label>
                  Tipo
                  <select
                    value={q.type}
                    onChange={(e) =>
                      changeQuestion(si, qi, {
                        type: e.target.value,
                        ...(["single", "multiple"].includes(e.target.value)
                          ? { options: ["Sim", "Não"] }
                          : {}),
                      })
                    }
                  >
                    {questionTypes.map((t) => (
                      <option key={t} value={t}>
                        {labels[t]}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <input
                    type="checkbox"
                    style={{ width: "auto" }}
                    checked={q.required}
                    onChange={(e) =>
                      changeQuestion(si, qi, { required: e.target.checked })
                    }
                  />
                  Obrigatória
                </label>
                {["single", "multiple"].includes(q.type) && (
                  <label>
                    Opções, uma por linha
                    <textarea
                      value={q.options.join("\n")}
                      onChange={(e) =>
                        changeQuestion(si, qi, {
                          options: e.target.value.split("\n"),
                        })
                      }
                    />
                  </label>
                )}
                {["number", "percentage", "scale"].includes(q.type) &&
                  ["min", "max"].map((key) => (
                    <label key={key}>
                      {key === "min" ? "Valor mínimo" : "Valor máximo"}
                      <input
                        type="number"
                        value={q[key] ?? ""}
                        onChange={(e) =>
                          changeQuestion(si, qi, {
                            [key]:
                              e.target.value === ""
                                ? undefined
                                : Number(e.target.value),
                          })
                        }
                      />
                    </label>
                  ))}
                <label>
                  Condição
                  <select
                    value={q.when?.question || ""}
                    onChange={(e) =>
                      changeQuestion(si, qi, {
                        when: e.target.value
                          ? {
                              question: e.target.value,
                              op:
                                form.sections
                                  .flatMap((s) => s.questions)
                                  .find((p) => p.id === e.target.value)
                                  ?.type === "multiple"
                                  ? "includes"
                                  : "equals",
                              value: "",
                            }
                          : undefined,
                      })
                    }
                  >
                    <option value="">Sempre visível</option>
                    {form.sections
                      .flatMap((s) => s.questions)
                      .filter(
                        (p) =>
                          p.id !== q.id &&
                          ["single", "multiple"].includes(p.type),
                      )
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label}
                        </option>
                      ))}
                  </select>
                </label>
                {q.when && (
                  <label>
                    Resposta esperada
                    <input
                      value={q.when.value}
                      onChange={(e) =>
                        changeQuestion(si, qi, {
                          when: { ...q.when, value: e.target.value },
                        })
                      }
                    />
                  </label>
                )}
                <button
                  className="button secondary"
                  onClick={() =>
                    changeSection(
                      si,
                      "questions",
                      s.questions.filter((p) => p.id !== q.id),
                    )
                  }
                >
                  Remover pergunta
                </button>
                <button
                  className="button secondary"
                  onClick={() => {
                    const a = [...s.questions];
                    if (qi > 0) {
                      [a[qi - 1], a[qi]] = [a[qi], a[qi - 1]];
                      changeSection(si, "questions", a);
                    }
                  }}
                >
                  Mover acima
                </button>
                <button
                  className="button secondary"
                  onClick={() =>
                    api("/captacao/library", {
                      method: "POST",
                      body: { question: q },
                    })
                      .then(load)
                      .catch((e) => setError(e.message))
                  }
                >
                  Adicionar à biblioteca
                </button>
              </fieldset>
            ))}
            <button
              className="button secondary"
              onClick={() =>
                changeSection(si, "questions", [
                  ...s.questions,
                  {
                    id: id(),
                    label: "Nova pergunta",
                    type: "short",
                    required: false,
                  },
                ])
              }
            >
              Adicionar pergunta
            </button>
            <label>
              Copiar da biblioteca
              <select
                value=""
                onChange={(e) => {
                  const q = library.find(
                    (l) => l.id === e.target.value,
                  ).definition;
                  changeSection(si, "questions", [
                    ...s.questions,
                    { ...q, id: id(), when: undefined },
                  ]);
                }}
              >
                <option value="">Selecione</option>
                {library.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.label}
                  </option>
                ))}
              </select>
            </label>
          </fieldset>
        ))
      )}
      {!frozen && (
        <>
          <button
            className="button secondary"
            onClick={() =>
              setForm({
                ...form,
                sections: [
                  ...form.sections,
                  { id: id(), title: "Nova seção", questions: [] },
                ],
              })
            }
          >
            Adicionar seção
          </button>
          <button className="button primary" onClick={() => save()}>
            Salvar rascunho
          </button>
          {active && (
            <button className="button secondary" onClick={() => save("review")}>
              Enviar à revisão
            </button>
          )}
          {active?.state === "REVIEW" && can("questionnaire.publish") && (
            <button className="button primary" onClick={() => save("publish")}>
              Publicar versão
            </button>
          )}
        </>
      )}
      {active && (
        <button className="button secondary" onClick={() => save("duplicate")}>
          Criar nova versão
        </button>
      )}
    </section>
  );
}
const workspaceGroups = [
  {
    id: "overview",
    label: "Visão geral",
    icon: LayoutDashboard,
    items: [
      ["dashboard", "Painel executivo", "dashboard", "reports.read"],
      ["indicators", "Indicadores", "dashboard", "captacao.metrics", "reports.read"],
      ["pending", "Pendências", "operations", "workflow.read", "document.read"],
      ["notifications", "Notificações", "notifications"],
    ],
  },
  {
    id: "people",
    label: "Gestão de pessoas",
    icon: Users,
    items: [
      ["administrators", "Administradores", "accounts", "account.read"],
      ["analysts", "Analistas", "accounts", "account.read"],
      ["managers", "Gestores empresariais", "accounts", "account.read"],
      ["collaborators", "Colaboradores", "accounts", "account.read"],
      ["accounts", "Contas", "accounts", "account.read"],
      ["teams", "Equipes", "accounts", "team.manage"],
      ["invitations", "Convites", "accounts", "invitation.create"],
      ["permissions", "Permissões", "accounts", "role.grant"],
      ["security", "Sessões e segurança", "accounts", "account.sessions.revoke"],
    ],
  },
  {
    id: "capture",
    label: "Captação",
    icon: Megaphone,
    items: [
      ["campaigns", "Campanhas", "campaigns", "questionnaire.read"],
      ["questionnaires", "Questionários", "builder", "questionnaire.read"],
      ["applications", "Inscrições", "operations", "captacao.read"],
      ["triage", "Triagem", "operations", "captacao.triage"],
      ["interviews", "Entrevistas", "operations", "captacao.triage"],
      ["decisions", "Decisões", "operations", "captacao.decide"],
    ],
  },
  {
    id: "companies",
    label: "Empresas",
    icon: Building2,
    items: [
      ["companies", "Todas as empresas", "operations", "startup.read"],
      ["registrations", "Cadastros", "operations", "startup.read"],
      ["documents", "Documentos", "operations", "document.read"],
      ["owners", "Responsáveis", "operations", "role.grant"],
      ["portfolios", "Carteiras", "operations", "role.grant"],
    ],
  },
  {
    id: "disec",
    label: "DISEC",
    icon: ClipboardCheck,
    items: [
      ["evaluations", "Avaliações", "operations", "evaluation.read"],
      ["reviews", "Revisões e aprovações", "operations", "evaluation.read"],
      ["official-results", "Resultados oficiais", "operations", "evaluation.publish"],
      ["ranking", "Ranking", "ranking", "ranking.read"],
      ["history", "Histórico", "reports", "reports.read"],
    ],
  },
  {
    id: "development",
    label: "Acompanhamento",
    icon: FileBarChart,
    items: [
      ["plans", "Planos", "operations", "workflow.read"],
      ["tasks", "Tarefas", "operations", "workflow.read"],
      ["deadlines", "Prazos", "operations", "workflow.read"],
      ["mentoring", "Mentorias", "operations", "workflow.read"],
      ["evolution", "Evolução", "operations", "workflow.read"],
    ],
  },
  {
    id: "governance",
    label: "Governança",
    icon: ShieldCheck,
    items: [
      ["reports", "Relatórios", "reports", "reports.read"],
      ["audit", "Auditoria", "audit", "audit.read"],
      ["methodology", "Metodologias", "methodology", "methodology.read"],
      ["settings", "Configurações", "settings", "environment.read"],
    ],
  },
];

const viewCopy = Object.fromEntries(
  workspaceGroups.flatMap((group) =>
    group.items.map(([id, label, module]) => [id, { label, module, group: group.label }]),
  ),
);

function hasAny(actions, ...required) {
  return required.length === 0 || required.some((action) => actions.has(action));
}

function AuditPanel() {
  const [items, setItems] = useState([]),
    [error, setError] = useState("");
  async function load() {
    try {
      setItems((await api("/audit-events")).items || []);
      setError("");
    } catch (e) {
      setError(e.message);
    }
  }
  useEffect(() => {
    load();
  }, []);
  return (
    <section className="card criterion-editor unified-list-panel">
      <div className="card-heading">
        <div>
          <h2>Trilha de auditoria</h2>
          <p>Eventos persistidos e protegidos contra alteração pela aplicação.</p>
        </div>
        <button className="button secondary" onClick={load}>Atualizar</button>
      </div>
      {error && <p role="alert">{error}</p>}
      {!error && items.length === 0 && <p>Nenhum evento autorizado neste escopo.</p>}
      <div className="unified-event-list">
        {items.map((item) => (
          <article key={item.id}>
            <div>
              <strong>{item.action}</strong>
              <span>{item.actor_id} · {item.target}</span>
            </div>
            <time>{new Date(item.created_at).toLocaleString("pt-BR")}</time>
          </article>
        ))}
      </div>
    </section>
  );
}

function NotificationCenter() {
  const [items, setItems] = useState([]),
    [error, setError] = useState("");
  async function load() {
    try {
      setItems((await api("/notifications")).items || []);
      setError("");
    } catch (e) {
      setError(e.message);
    }
  }
  useEffect(() => {
    load();
  }, []);
  async function mark(item) {
    await api("/notifications/" + item.id + "/read", { method: "POST", body: {} });
    await load();
  }
  return (
    <section className="card criterion-editor unified-list-panel">
      <div className="card-heading">
        <div>
          <h2>Central de notificações</h2>
          <p>Atribuições, prazos e eventos visíveis no contexto atual.</p>
        </div>
        <button className="button secondary" onClick={load}>Atualizar</button>
      </div>
      {error && <p role="alert">{error}</p>}
      {!error && items.length === 0 && <p>Nenhuma notificação disponível.</p>}
      <div className="unified-event-list">
        {items.map((item) => (
          <article key={item.id}>
            <div>
              <strong>{item.kind || "Evento da plataforma"}</strong>
              <span>{new Date(item.created_at).toLocaleString("pt-BR")}</span>
            </div>
            <button className="text-button" disabled={!!item.read_at} onClick={() => mark(item)}>
              {item.read_at ? "Lida" : "Marcar como lida"}
            </button>
          </article>
        ))}
      </div>
    </section>
  );
}

export default function V2Workspace({ session, onRefresh, onClose, target }) {
  const [view, setView] = useState(target?.kind === "REGISTRATION" ? "accounts" : target ? "applications" : "dashboard"),
    [error, setError] = useState(""),
    [navOpen, setNavOpen] = useState(false),
    [openGroups, setOpenGroups] = useState(() => new Set(workspaceGroups.map((g) => g.id)));
  useEffect(() => {if(target?.kind === "REGISTRATION") setView("accounts");},[target?.id,target?.target,target?.kind]);
  const actions = new Set(session.capabilities.map((c) => c.action));
  const groups = workspaceGroups
    .map((group) => ({
      ...group,
      items: group.items.filter(([, , , ...required]) => hasAny(actions, ...required)),
    }))
    .filter((group) => group.items.length);
  useEffect(() => {
    if (target) setView("applications");
  }, [target]);
  async function context(value) {
    if (value === "" || !session.contexts[Number(value)]) return;
    try {
      const c = session.contexts[Number(value)];
      await api("/identity/context", {
        method: "POST",
        body: { type: c.type, startupId: c.startupId },
      });
      await onRefresh();
    } catch (e) {
      setError(e.message);
    }
  }
  function navigate(id) {
    setView(id);
    setNavOpen(false);
    requestAnimationFrame(() => document.getElementById("unified-workspace-content")?.focus());
  }
  function toggleGroup(id) {
    setOpenGroups((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  const allowedViews = groups.flatMap(g => g.items.map(item => item[0]));
  const effectiveView = allowedViews.includes(view) ? view : allowedViews[0];
  const active = viewCopy[effectiveView] || {label:"Funções disponíveis",group:"Acesso",module:null};
  const module = active.module;
  if (session.activeContext.type === "NONE") return (
    <section className="card criterion-editor" aria-labelledby="context-title">
      <h1 id="context-title">Escolha sua área de trabalho</h1>
      <p>Você entrou como {session.actor?.name}. Perfil: {accountRoleLabel(session)}.</p>
      <p>Selecione uma das áreas concedidas à sua conta para abrir as funções disponíveis.</p>
      <ErrorMessage error={error} />
      {session.contexts.length ? <label>Contexto<select aria-label="Contexto" value="" onChange={e => context(e.target.value)}><option value="">Selecione sua área</option>{session.contexts.map((c,i) => <option key={i} value={i}>{contextLabel(c)}</option>)}</select></label> : <p role="status">Sua conta não tem uma área de trabalho disponível. Solicite ao administrador a revisão dos vínculos e permissões.</p>}
    </section>
  );
  if (session.activeContext.type === "ENTERPRISE")
    return <EnterprisePortal key={session.activeContext.startupId} session={session} />;
  return (
    <div className="unified-workspace" data-ui>
      <header className="unified-mobile-bar">
        <button className="icon-button" aria-label="Abrir navegação" onClick={() => setNavOpen(true)}><Menu size={20} /></button>
        <strong>{active.label}</strong>
        <span className="unified-mobile-mark" aria-hidden="true">A</span>
      </header>
      {navOpen && <button className="unified-nav-scrim" aria-label="Fechar navegação" onClick={() => setNavOpen(false)} />}
      <aside className={"unified-sidebar " + (navOpen ? "open" : "")} aria-label="Navegação administrativa">
        <div className="unified-brand">
          <span className="unified-brand-mark" aria-hidden="true">A</span>
          <div><strong>ADTIS 2.0</strong><span>Governança e operação</span></div>
          <button className="icon-button unified-nav-close" aria-label="Fechar navegação" onClick={() => setNavOpen(false)}><X size={18} /></button>
        </div>
        <nav>
          {groups.map((group) => {
            const Icon = group.icon;
            const expanded = openGroups.has(group.id);
            return (
              <section className="unified-nav-group" key={group.id}>
                <button className="unified-nav-group-button" aria-expanded={expanded} onClick={() => toggleGroup(group.id)}>
                  <Icon size={16} /><span>{group.label}</span><ChevronDown size={14} className={expanded ? "expanded" : ""} />
                </button>
                {expanded && group.items.map(([id, label]) => (
                  <button key={id} className={"unified-nav-item " + (effectiveView === id ? "active" : "")} aria-current={effectiveView === id ? "page" : undefined} onClick={() => navigate(id)}>{label}</button>
                ))}
              </section>
            );
          })}
        </nav>
        <div className="unified-sidebar-footer">
          <label>
            Contexto
            <select aria-label="Contexto" value="" onChange={(e) => context(e.target.value)}>
              <option value="">{session.activeContext.type}</option>
              {session.contexts.map((c, i) => <option key={i} value={i}>{c.type}{c.startupId ? " · " + c.startupId : ""}</option>)}
            </select>
          </label>
          <div><strong>{session.actor?.name}</strong><span>{accountRoleLabel(session)}</span></div>
        </div>
      </aside>
      <div className="unified-frame">
        <header className="unified-topbar">
          <div><span>{active.group}</span><strong>{active.label}</strong></div>
          <div className="unified-top-actions">
            {session.synthetic && <span className="unified-environment">Ambiente sintético descartável</span>}
            {onClose && <button className="text-button" onClick={onClose}>Visão histórica</button>}
          </div>
        </header>
        <main className="unified-sheet" id="unified-workspace-content" tabIndex={-1}>
          <div className="unified-title-row">
            <div><h1>{active.label}</h1><p>{active.group} · operações disponíveis conforme capacidade, escopo e contexto.</p></div>
            <span className="unified-scope">{session.activeContext.type}</span>
          </div>
          <ErrorMessage error={error} />
          {session.capabilities.length === 0 && <p>Selecione um contexto autorizado ou solicite uma concessão ao administrador.</p>}
          {module === "accounts" && <AccessManager session={session} onRefresh={onRefresh} />}
          {module === "operations" && <StaffOperations session={session} target={target} focus={view} />}
          {module === "dashboard" && <ExecutiveDashboard />}
          {module === "campaigns" && <CampaignManager session={session} />}
          {module === "builder" && <QuestionnaireBuilder session={session} />}
          {module === "reports" && <RankingPanel report />}
          {module === "ranking" && <RankingPanel />}
          {module === "audit" && <AuditPanel />}
          {module === "notifications" && <NotificationCenter />}
          {module === "methodology" && <DisecSettings />}
          {module === "settings" && <EnvironmentSettings />}
        </main>
      </div>
    </div>
  );
}
