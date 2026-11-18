import React, { useState } from "react";
import { api, rows, useResource } from "./client";
import { Field, Notice, Empty, useAction } from "./ui";

export function Login({ onLogin }) {
  const [challenge, setChallenge] = useState(null),
    action = useAction();
  async function submit(e) {
    e.preventDefault();
    const fields = Object.fromEntries(new FormData(e.currentTarget));
    const result = await action.run(
      () =>
        api("/auth/login", {
          method: "POST",
          body: challenge
            ? { challengeToken: challenge, code: fields.code }
            : fields,
        }),
      "Sessão iniciada.",
    );
    if (result?.mfaRequired) setChallenge(result.challengeToken);
    else if (result?.actor) onLogin(result.actor);
  }
  return (
    <section className="v2-form">
      <h1>Acesso ADTIS 2.0</h1>
      <p className="v2-description">
        Entre para acessar as empresas e funções vinculadas à sua conta.
      </p>
      <form onSubmit={submit}>
        {challenge ? (
          <Field
            label="Código do autenticador ou de recuperação"
            name="code"
            autoComplete="one-time-code"
            required
          />
        ) : (
          <>
            <Field
              label="Usuário"
              name="username"
              autoComplete="username"
              required
            />
            <Field
              label="Senha"
              name="password"
              type="password"
              autoComplete="current-password"
              required
            />
          </>
        )}
        <button className="v2-primary" disabled={action.busy}>
          {action.busy ? "Validando…" : challenge ? "Validar código" : "Entrar"}
        </button>
      </form>
      <Notice {...action} />
      <p className="v2-spacer">
        <a href="/v2/recover">Esqueci minha senha</a>
      </p>
    </section>
  );
}

export function Recovery({ mode }) {
  const action = useAction();
  const query = new URLSearchParams(location.search);
  const token =
    query.get("token") || query.get("reset") || query.get("invitation") || "";
  return (
    <section className="v2-form">
      <h1>
        {mode === "recover"
          ? "Recuperar acesso"
          : mode === "reset"
            ? "Definir nova senha"
            : "Aceitar convite"}
      </h1>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const body = Object.fromEntries(new FormData(e.currentTarget));
          action.run(
            () =>
              api(
                `/auth/${mode === "invitation" ? "accept-invitation" : mode}`,
                { method: "POST", body },
              ),
            mode === "recover"
              ? "Solicitação recebida. Verifique seu e-mail."
              : "Senha definida. Entre com sua conta.",
          );
        }}
      >
        {mode === "recover" ? (
          <Field label="E-mail da conta" name="email" type="email" required />
        ) : (
          <>
            <Field
              label="Token recebido por e-mail"
              name="token"
              defaultValue={token}
              required
            />
            <Field
              label="Nova senha (mínimo 12 caracteres)"
              name="password"
              type="password"
              minLength={12}
              autoComplete="new-password"
              required
            />
          </>
        )}
        <button className="v2-primary" disabled={action.busy}>
          Confirmar
        </button>
      </form>
      <Notice {...action} />
      <p className="v2-spacer">
        <a href="/v2">Voltar ao acesso</a>
      </p>
    </section>
  );
}

export function Security() {
  const [enrollment, setEnrollment] = useState(null),
    [codes, setCodes] = useState([]),
    [code, setCode] = useState(""),
    [revoked, setRevoked] = useState(false),
    action = useAction();
  return (
    <section>
      <h1>Segurança da conta</h1>
      <p className="v2-description">
        Proteja o acesso com um aplicativo autenticador e guarde seus códigos de
        recuperação.
      </p>
      <div className="v2-form v2-panel">
        <h2>Autenticação em duas etapas</h2>
        <button
          disabled={action.busy || revoked}
          onClick={async () => {
            const data = await action.run(
              () => api("/auth/mfa/enroll", { method: "POST", body: {} }),
              "Chave gerada. Confirme o código para ativar.",
            );
            if (data) {
              setEnrollment(data);
              setCodes([]);
            }
          }}
        >
          Configurar autenticador
        </button>
        {enrollment && (
          <div className="v2-spacer">
            <p>Adicione esta chave ao seu autenticador:</p>
            <p className="v2-secret">{enrollment.secret}</p>
            <p className="v2-spacer">
              <a href={enrollment.otpauthUri}>Abrir aplicativo autenticador</a>
            </p>
          </div>
        )}
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const data = await action.run(
              () =>
                api("/auth/mfa/confirm", { method: "POST", body: { code } }),
              "Autenticação em duas etapas ativada.",
            );
            if (data) {
              setCodes(data.recoveryCodes || []);
              setRevoked(Boolean(data.sessionRevoked));
              setEnrollment(null);
              setCode("");
            }
          }}
          className="v2-spacer"
        >
          <Field
            label="Código do autenticador"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            autoComplete="one-time-code"
            required
          />
          <div className="v2-actions">
            {enrollment && (
              <button className="v2-primary" disabled={action.busy}>
                Confirmar ativação
              </button>
            )}
            <button
              className="v2-danger"
              type="button"
              disabled={action.busy || !code || revoked}
              onClick={async () => {
                const data = await action.run(
                  () =>
                    api("/auth/mfa/disable", {
                      method: "POST",
                      body: { code },
                    }),
                  "Autenticação em duas etapas desativada.",
                );
                if (data) setRevoked(Boolean(data.sessionRevoked));
              }}
            >
              Desativar com código
            </button>
          </div>
        </form>
        {codes.length > 0 && (
          <div>
            <h3>Códigos de recuperação</h3>
            <p>
              Copie agora para um lugar seguro. Cada código funciona uma vez.
            </p>
            <ul className="v2-secret">
              {codes.map((value) => (
                <li key={value}>{value}</li>
              ))}
            </ul>
            <button onClick={() => setCodes([])}>Já guardei os códigos</button>
          </div>
        )}
        <Notice {...action} />
        {revoked && (
          <p>
            A alteração encerrou sua sessão. Guarde os códigos e{" "}
            <a href="/v2">entre novamente</a>.
          </p>
        )}
      </div>
    </section>
  );
}

const permissions = [
  "accounts.manage",
  "questionnaires.manage",
  "submissions.review",
  "ranking.read",
  "portal.read",
  "portal.write",
  "questionnaires.submit",
];
const roles = ["SUPERADMIN", "ADMIN", "ANALYST", "MANAGER", "COLLABORATOR"];
export function Accounts({ actor }) {
  const resource = useResource("/accounts"),
    action = useAction(),
    [selected, setSelected] = useState(null),
    [grants, setGrants] = useState([]);
  const superUser = actor.permissions?.includes("*");
  const available = superUser
    ? permissions
    : permissions.filter((p) => actor.permissions.includes(p));
  async function save(e) {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.currentTarget));
    body.permissions = grants;
    body.organizationIds = body.organizationIds
      .split(",")
      .map((v) => v.trim())
      .filter(Boolean);
    if (selected) {
      body.active = body.active === "on";
      delete body.username;
    }
    const result = await action.run(
      () =>
        api(selected ? `/accounts/${selected.id}` : "/accounts", {
          method: selected ? "PATCH" : "POST",
          body,
        }),
      selected
        ? "Conta atualizada."
        : "Conta criada. Envie um convite para definir a senha.",
    );
    if (result) {
      resource.reload();
      if (!selected) {
        e.target.reset();
        setGrants([]);
      }
    }
  }
  return (
    <section>
      <h1>Contas e permissões</h1>
      <p className="v2-description">
        Gerencie acesso e vínculos empresariais dentro do seu escopo.
      </p>
      <Notice error={resource.error} loading={resource.loading} />
      <div className="v2-columns">
        <div>
          <div className="v2-list">
            {rows(resource.data, "accounts").map((account) => (
              <button
                key={account.id}
                onClick={() => {
                  setSelected(account);
                  setGrants(account.permissions || []);
                }}
              >
                {account.name}
                <br />
                <span className="v2-muted">
                  {account.accessRole} · {account.active ? "Ativa" : "Inativa"}
                </span>
              </button>
            ))}
          </div>
          {!resource.loading && !rows(resource.data, "accounts").length && (
            <Empty />
          )}
          <button
            className="v2-spacer"
            onClick={() => {
              setSelected(null);
              setGrants([]);
            }}
          >
            Nova conta
          </button>
        </div>
        <div className="v2-panel">
          <h2>{selected ? "Editar conta" : "Nova conta"}</h2>
          <form key={selected?.id || "new"} onSubmit={save}>
            <Field
              label="Nome"
              name="name"
              defaultValue={selected?.name || ""}
              required
            />
            {!selected && <Field label="Usuário" name="username" required />}
            <Field
              label="E-mail"
              name="email"
              type="email"
              defaultValue={selected?.email || ""}
              required
            />
            <Field label="Papel">
              <select
                name="accessRole"
                defaultValue={selected?.accessRole || "COLLABORATOR"}
              >
                {roles
                  .filter((role) => superUser || role !== "SUPERADMIN")
                  .map((role) => (
                    <option key={role}>{role}</option>
                  ))}
              </select>
            </Field>
            <Field
              label="Empresas vinculadas (IDs separados por vírgula)"
              name="organizationIds"
              defaultValue={(selected?.organizationIds || []).join(", ")}
            />
            <fieldset>
              <legend>Permissões</legend>
              {available.map((permission) => (
                <label className="v2-check" key={permission}>
                  <input
                    type="checkbox"
                    checked={grants.includes(permission)}
                    onChange={(e) =>
                      setGrants((current) =>
                        e.target.checked
                          ? [...current, permission]
                          : current.filter((p) => p !== permission),
                      )
                    }
                  />
                  {permission}
                </label>
              ))}
            </fieldset>
            {selected && (
              <label className="v2-check">
                <input
                  type="checkbox"
                  name="active"
                  defaultChecked={selected.active}
                />
                Conta ativa
              </label>
            )}
            <div className="v2-actions">
              <button className="v2-primary" disabled={action.busy}>
                Salvar conta
              </button>
              {selected && (
                <button
                  type="button"
                  disabled={action.busy}
                  onClick={() =>
                    action.run(
                      () =>
                        api("/invitations", {
                          method: "POST",
                          body: { userId: selected.id },
                        }),
                      "Convite adicionado à fila de e-mail.",
                    )
                  }
                >
                  Enviar convite
                </button>
              )}
            </div>
          </form>
          <Notice {...action} />
        </div>
      </div>
    </section>
  );
}

export function Mail() {
  const resource = useResource("/mail"),
    action = useAction();
  return (
    <section>
      <h1>Caixa de e-mails</h1>
      <p className="v2-description">
        Inspecione e entregue as mensagens da caixa local autorizada.
      </p>
      <Notice {...resource} />
      <Notice {...action} />
      <button onClick={resource.reload}>Atualizar mensagens</button>
      <div className="v2-list v2-spacer">
        {rows(resource.data, "messages").map((message) => (
          <article className="v2-panel" key={message.id}>
            <h2>{message.subject}</h2>
            <p>
              Para:{" "}
              {Array.isArray(message.to) ? message.to.join(", ") : message.to}
            </p>
            <p className="v2-muted">{message.status || message.state}</p>
            <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
              {message.text || message.body}
            </p>
            <button
              disabled={action.busy}
              onClick={async () => {
                await action.run(
                  () =>
                    api("/mail", { method: "POST", body: { id: message.id } }),
                  "Entrega solicitada.",
                );
                resource.reload();
              }}
            >
              Entregar mensagem
            </button>
          </article>
        ))}
      </div>
      {!resource.loading && !rows(resource.data, "messages").length && (
        <Empty>Nenhum e-mail na caixa local.</Empty>
      )}
    </section>
  );
}
