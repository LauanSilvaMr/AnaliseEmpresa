import React, { useEffect, useState } from "react";
import { Bell, CheckCheck } from "lucide-react";
import { api } from "./api.js";

export function NotificationBell({ onNavigate }) {
  const [open, setOpen] = useState(false),
    [items, setItems] = useState([]),
    [error, setError] = useState("");
  async function load() {
    try {
      setItems((await api("/notifications")).items);
      setError("");
    } catch (e) {
      setError(e.message);
    }
  }
  useEffect(() => {
    load();
    const timer = setInterval(load, 60000);
    return () => clearInterval(timer);
  }, []);
  async function read(item) {
    try {
      await api("/notifications/" + item.id + "/read", {
        method: "POST",
        body: {},
      });
      await load();
    } catch (e) {
      setError(e.message);
    }
  }
  const labels = {
    REGISTRATION: "Solicitação de cadastro",
    account: "Conta ativada",
    assignment: "Carteira atribuída",
    application: "Inscrição atualizada",
    task: "Atividade ou prazo atualizado",
    plan: "Plano atualizado",
    document: "Documento atualizado",
    revision: "Reavaliação atualizada",
    goal: "Meta atualizada",
    meeting: "Reunião ou mentoria atualizada",
    result: "Resultado publicado",
    profile: "Cadastro empresarial atualizado",
  };
  return (
    <div className="notification-wrap">
      <button
        className="icon-button notification"
        aria-label="Notificações"
        aria-expanded={open}
        onClick={() => {
          setOpen(!open);
          load();
        }}
      >
        <Bell size={19} />
        {items.some((i) => !i.read_at) && <i />}
      </button>
      {open && (
        <div className="notification-panel">
          <div className="panel-title">
            Notificações
            <button
              aria-label="Marcar todas como lidas"
              onClick={async () => {
                for (const i of items.filter((x) => !x.read_at)) await read(i);
              }}
            >
              <CheckCheck size={17} />
            </button>
          </div>
          {error && <p role="alert">{error}</p>}
          {!items.length && <p>Nenhuma notificação disponível.</p>}
          {items.map((i) => (
            <p key={i.id}>
              <button
                className="text-button"
                onClick={() => {
                  read(i);
                  setOpen(false);
                  onNavigate?.(i);
                }}
              >
                <b>
                  {labels[i.kind] || "Evento da plataforma"}
                  {i.priority === "HIGH" ? " · Prioridade alta" : ""}
                </b>
              </button>
              <span>
                {new Date(i.created_at).toLocaleString("pt-BR")}
                {i.read_at ? " · Lida" : " · Não lida"}
              </span>
            </p>
          ))}
        </div>
      )}
    </div>
  );
}

export function ExecutiveDashboard() {
  const [data, setData] = useState(null),
    [error, setError] = useState(""),
    [since, setSince] = useState(""),
    [until, setUntil] = useState("");
  async function load() {
    try {
      const params = new URLSearchParams();
      if (since)
        params.set("since", new Date(since + "T00:00:00").toISOString());
      if (until) {
        const d = new Date(until + "T00:00:00");
        d.setDate(d.getDate() + 1);
        params.set("until", d.toISOString());
      }
      setData(await api("/v2/dashboard?" + params));
      setError("");
    } catch (e) {
      setError(e.message);
    }
  }
  useEffect(() => {
    load();
  }, []);
  const names = {
    companies: "Empresas ativas",
    submissions: "Inscrições enviadas",
    admitted: "Inscrições admitidas",
    rejected: "Não admitidas",
    pending: "Inscrições em andamento",
    evaluations: "Avaliações registradas",
    published: "Resultados publicados",
    overdue: "Atividades com prazo vencido",
    mentorships: "Mentorias realizadas",
  };
  return (
    <section className="card criterion-editor">
      <div className="card-heading">
        <h2>Operação no meu escopo</h2>
        <button className="button secondary" onClick={load}>
          Atualizar indicadores
        </button>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          load();
        }}
      >
        <label>
          Inscrições desde
          <input
            type="date"
            value={since}
            onChange={(e) => setSince(e.target.value)}
          />
        </label>
        <label>
          Inscrições até
          <input
            type="date"
            value={until}
            onChange={(e) => setUntil(e.target.value)}
          />
        </label>
        <button className="button secondary">Aplicar período</button>
      </form>
      {error && <p role="alert">{error}</p>}
      {!data ? (
        <p>Carregando indicadores…</p>
      ) : (
        <>
          <dl>
            {Object.entries(names).map(([key, label]) => (
              <React.Fragment key={key}>
                <dt>{label}</dt>
                <dd>{data[key]}</dd>
              </React.Fragment>
            ))}
            <dt>Conversão em admissão</dt>
            <dd>
              {data.conversionRate === null
                ? "Sem inscrições no período"
                : data.conversionRate.toLocaleString("pt-BR", {
                    maximumFractionDigits: 2,
                  }) + "%"}
            </dd>
          </dl>
          <p>
            Período aplicado às inscrições, admissões e conversão. Demais
            indicadores mostram o estado atual autorizado.
          </p>
          {[
            ["sectors", "Empresas por setor"],
            ["routes", "Planos por trilha"],
            ["analysts", "Avaliações por responsável"],
            ["stages", "Funil de inscrições"],
            ["administrators", "Decisões por responsável"],
          ].map(([key, title]) => (
            <section key={key}>
              <h3>{title}</h3>
              {!data[key].length ? (
                <p>Sem registros neste escopo.</p>
              ) : (
                <table>
                  <thead>
                    <tr>
                      <th>Grupo</th>
                      <th>Quantidade</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data[key].map((row) => (
                      <tr key={row.name}>
                        <td>{row.name}</td>
                        <td>{row.total}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          ))}
          <h3>DISEC por versão metodológica</h3>
          {(data.methodMetrics || []).map((m) => (
            <p key={m.methodVersion}>
              Método v{m.methodVersion} · {m.total} avaliações calculáveis ·
              Maturidade {m.maturity ?? "—"} · Alinhamento {m.alignment ?? "—"}{" "}
              · Prontidão {m.readiness ?? "—"}
            </p>
          ))}
          <details>
            <summary>Evolução de avaliações aprovadas</summary>
            {(data.evolution || []).map((e, i) => (
              <p key={e.startupId + ":" + i}>
                {e.name} · Método v{e.methodVersion} ·{" "}
                {new Date(e.completedAt).toLocaleDateString("pt-BR")} · Nota{" "}
                {e.score}
              </p>
            ))}
          </details>
          <p>
            Atualizado em {new Date(data.generatedAt).toLocaleString("pt-BR")}
          </p>
        </>
      )}
    </section>
  );
}

export function CampaignManager({ session }) {
  const [items, setItems] = useState([]),
    [versions, setVersions] = useState([]),
    [responsibles, setResponsibles] = useState([
      { id: session.actor.id, name: session.actor.name },
    ]),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false);
  const publish = session.capabilities.some(
    (c) => c.action === "questionnaire.publish",
  );
  async function load() {
    const accountRequest = session.capabilities.some(
      (c) => c.action === "account.read",
    )
      ? api("/identity/accounts?limit=100")
      : Promise.resolve(null);
    const [p, q, accounts] = await Promise.all([
      api("/v2/campaigns"),
      api("/captacao/questionnaires"),
      accountRequest,
    ]);
    setItems(p.items);
    const all = await Promise.all(
      q.items.map((q) => api("/captacao/questionnaires/" + q.id + "/versions")),
    );
    setVersions(
      all.flatMap((r) => r.items).filter((v) => v.state === "PUBLISHED"),
    );
    if (accounts) {
      const activeAccounts = accounts.items.filter(
          (account) => account.active && account.state === "ACTIVE",
      );
      setResponsibles(
        activeAccounts.length
          ? activeAccounts
          : [{ id: session.actor.id, name: session.actor.name }],
      );
    }
  }
  useEffect(() => {
    load().catch((e) => setError(e.message));
  }, []);
  async function state(item, operation) {
    try {
      await api("/captacao/publications/" + item.id + "/" + operation, {
        method: "POST",
        body: {},
      });
      await load();
    } catch (e) {
      setError(e.message);
    }
  }
  async function create(e) {
    e.preventDefault();
    setBusy(true);
    try {
      const body = Object.fromEntries(new FormData(e.currentTarget));
      body.startsAt = body.startsAt
        ? new Date(body.startsAt).toISOString()
        : null;
      body.endsAt = body.endsAt ? new Date(body.endsAt).toISOString() : null;
      const r = await api("/v2/campaigns", { method: "POST", body });
      setNotice("Campanha criada: " + new URL(r.link, location.href).href);
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="card criterion-editor">
      <div className="card-heading">
        <h2>Campanhas e publicações</h2>
        <button
          className="button secondary"
          onClick={() => load().catch((e) => setError(e.message))}
        >
          Atualizar
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {!items.length && <p>Nenhuma publicação cadastrada.</p>}
      {items.map((p) => (
        <details key={p.id}>
          <summary>
            {p.name || p.title} · {p.state}
          </summary>
          <p>{p.objective}</p>
          <p>{p.description}</p>
          <p>
            {p.started} rascunhos iniciados · {p.submitted} inscrições enviadas
          </p>
          <p>
            <a href={"#captacao/" + p.slug}>Abrir formulário de inscrição</a>
          </p>
          <p>Link: {new URL("#captacao/" + p.slug, location.href).href}</p>
          {publish && p.audience === "INVITED" && p.state === "OPEN" && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const email = new FormData(e.currentTarget).get("email");
                try {
                  await api("/captacao/publications/" + p.id + "/invite", {
                    method: "POST",
                    body: { email },
                  });
                  setNotice("Convite de inscrição enfileirado.");
                } catch (e) {
                  setError(e.message);
                }
              }}
            >
              <label>
                E-mail do interessado
                <input name="email" required type="email" />
              </label>
              <button className="button secondary">
                Convidar para inscrição
              </button>
            </form>
          )}
          {publish && (
            <div className="modal-actions">
              {p.state === "OPEN" && (
                <button
                  className="button secondary"
                  onClick={() => state(p, "suspend")}
                >
                  Suspender
                </button>
              )}
              {["OPEN", "SUSPENDED"].includes(p.state) && (
                <button
                  className="button secondary"
                  onClick={() => state(p, "close")}
                >
                  Encerrar
                </button>
              )}
              {p.state !== "ARCHIVED" && (
                <button
                  className="button secondary"
                  onClick={() => state(p, "archive")}
                >
                  Arquivar
                </button>
              )}
            </div>
          )}
        </details>
      ))}
      {publish && (
        <details>
          <summary>Criar campanha a partir de versão publicada</summary>
          <form onSubmit={create}>
            <label>
              Questionário
              <select name="versionId" required>
                <option value="">Selecione uma versão publicada</option>
                {versions.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.definition.title} · v{v.number}
                  </option>
                ))}
              </select>
            </label>
            {[
              ["name", "Nome"],
              ["objective", "Objetivo"],
              ["description", "Descrição"],
              ["audience", "Público alvo"],
              ["criteria", "Critérios de elegibilidade"],
            ].map(([name, label]) => (
              <label key={name}>
                {label}
                <textarea
                  name={name}
                  required
                  minLength={name === "objective" ? 8 : 1}
                />
              </label>
            ))}
            <label>
              Responsável
              <select name="responsibleId" required defaultValue={session.actor.id}>
                {responsibles.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.name} · {account.role || "Equipe autorizada"}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Início
              <input type="datetime-local" name="startsAt" />
            </label>
            <label>
              Encerramento
              <input type="datetime-local" name="endsAt" />
            </label>
            <label>
              Acesso
              <select name="access">
                <option value="PUBLIC">
                  Público, com verificação de e-mail
                </option>
                <option value="AUTHENTICATED">Contas autenticadas</option>
                <option value="INVITED">Somente convidados</option>
              </select>
            </label>
            <button
              className="button primary"
              disabled={busy || !versions.length}
            >
              Publicar campanha
            </button>
          </form>
        </details>
      )}
    </section>
  );
}
