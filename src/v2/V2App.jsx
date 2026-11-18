import React, { useState } from "react";
import { allowed, api, useResource } from "./client";
import { Notice, useAction } from "./ui";
import { Login, Recovery, Security, Accounts, Mail } from "./Identity";
import Questionnaires, { PublicForm } from "./Questionnaires";
import Portal from "./Portal";
import Ranking from "./Ranking";
import "./v2.css";

const sections = [
  ["portal", "Portal da empresa", "portal.read"],
  ["questionnaires", "Questionários", "questionnaires.manage"],
  ["ranking", "Ranking interno", "ranking.read"],
  ["accounts", "Contas e permissões", "accounts.manage"],
  ["mail", "Caixa de e-mails", "accounts.manage"],
  ["security", "Segurança", null],
];
export default function V2App() {
  const session = useResource("/auth/session"),
    [loggedActor, setLoggedActor] = useState(null),
    [tab, setTab] = useState(""),
    action = useAction();
  const actor = loggedActor || session.data?.actor;
  const available = sections.filter(([id, , permission]) =>
    id === "mail"
      ? actor?.accessRole === "SUPERADMIN"
      : !permission || allowed(actor, permission),
  );
  const active = available.some(([id]) => id === tab) ? tab : available[0]?.[0];
  const publicToken = location.pathname.match(
    /^\/v2\/(?:public\/)?forms\/([^/]+)\/?$/,
  )?.[1];
  const legacyQuery = new URLSearchParams(location.search);
  const recovery =
    location.pathname.match(
      /^\/v2\/(recover|reset|accept-invitation)\/?$/,
    )?.[1] ||
    (legacyQuery.has("reset")
      ? "reset"
      : legacyQuery.has("invitation")
        ? "accept-invitation"
        : null);
  const publicPage = publicToken || recovery;
  return (
    <div className="v2-app" data-ui>
      <header className="v2-top">
        <a href="/v2" className="v2-brand">
          ADTIS 2.0
        </a>
        <div className="v2-actions">
          <a href="/">Voltar à aplicação</a>
          {actor && !publicPage && (
            <>
              <span className="v2-muted">
                {actor.name} · {actor.accessRole}
              </span>
              <button
                disabled={action.busy}
                onClick={async () => {
                  const data = await action.run(
                    () => api("/auth/logout", { method: "POST", body: {} }),
                    "Sessão encerrada.",
                  );
                  if (data) {
                    setLoggedActor(null);
                    session.reload();
                  }
                }}
              >
                Sair
              </button>
            </>
          )}
        </div>
      </header>
      {publicPage ? (
        <main className="v2-public v2-main">
          {publicToken ? (
            <PublicForm token={decodeURIComponent(publicToken)} />
          ) : (
            <Recovery
              mode={recovery === "accept-invitation" ? "invitation" : recovery}
            />
          )}
        </main>
      ) : session.loading && !actor ? (
        <main className="v2-main">
          <Notice loading />
        </main>
      ) : !actor ? (
        <main className="v2-public v2-main">
          <Login onLogin={setLoggedActor} />
          {session.error && (
            <p className="v2-muted v2-spacer">{session.error}</p>
          )}
        </main>
      ) : (
        <div className="v2-layout">
          <nav className="v2-nav" aria-label="Módulos ADTIS 2.0">
            {available.map(([id, label]) => (
              <button
                key={id}
                aria-current={active === id ? "page" : undefined}
                onClick={() => setTab(id)}
              >
                {label}
              </button>
            ))}
          </nav>
          <main className="v2-main">
            <Notice error={action.error} />
            {active === "portal" && <Portal actor={actor} />}
            {active === "questionnaires" && <Questionnaires />}
            {active === "ranking" && <Ranking />}
            {active === "accounts" && <Accounts actor={actor} />}
            {active === "mail" && <Mail />}
            {active === "security" && <Security />}
          </main>
        </div>
      )}
    </div>
  );
}
