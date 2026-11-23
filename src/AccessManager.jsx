import RegistrationReview from "./RegistrationReview.jsx";
import React, { useEffect, useState, useRef } from "react";
import { api } from "./api.js";
import { permissions, roleActions } from "../shared/permissions.mjs";

const roleNames = {
  SUPERADMIN: "Superadmin",
  ADMIN_DELEGADO: "Administrador subordinado",
  ANALISTA: "Analista",
  GESTOR_STARTUP: "Gestor empresarial",
  COLABORADOR: "Colaborador",
};
const adminDefault = [
  "account.read",
  "account.status",
  "account.sessions.revoke",
  "invitation.create",
  "invitation.resend",
  "invitation.revoke",
  "role.grant",
  "role.revoke",
  "membership.manage",
  "team.manage",
  "startup.read",
  "evaluation.read",
  "captacao.read",
  "captacao.triage",
  "captacao.assign",
  "captacao.decide",
  "workflow.read",
  "workflow.manage",
  "document.read",
  "document.request",
  "document.review",
  "ranking.read",
  "reports.read",
];
const resourceNames = {
  account: "Contas",
  invitation: "Convites",
  role: "Perfis e permissões",
  membership: "Vínculos empresariais",
  team: "Equipes",
  startup: "Empresas",
  captacao: "Captação",
  questionnaire: "Questionários",
  evaluation: "Avaliações DISEC",
  document: "Documentos",
  workflow: "Planos e tarefas",
  ranking: "Ranking",
  reports: "Relatórios",
  audit: "Auditoria",
  enterprise: "Portal empresarial",
};
const deliveryNames = {
  QUEUED: "envio na fila",
  SENDING: "envio em andamento",
  DELIVERED: "e-mail entregue",
  FAILED: "falha de entrega",
  EXPIRED: "código expirado",
  REVOKED: "código revogado",
};
const localDateTime = (value = new Date()) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
};
const readableDate = (value, fallback = "Não definida") => {
  const date = new Date(value);
  return value && !Number.isNaN(date.getTime())
    ? date.toLocaleString("pt-BR")
    : fallback;
};
const phraseNames = {
  NONE: "não exigida",
  ACTIVE: "ativa",
  VERIFIED: "confirmada",
  LOCKED: "bloqueada por tentativas",
  EXPIRED: "expirada",
  REVOKED: "revogada — ativação suspensa",
  USED: "utilizada",
  MISSING: "configuração incompleta",
};

function InvitationControls({ invitation, can, busy, run }) {
  const [invitationExpiry, setInvitationExpiry] = useState(() => localDateTime(invitation.expires_at));
  const [phrase, setPhrase] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [phraseExpiry, setPhraseExpiry] = useState(() =>
    localDateTime(Math.min(Date.now() + 60 * 60 * 1000, new Date(invitation.expires_at).getTime())),
  );
  const phraseRequired = invitation.template?.requiresActivationPhrase === true;
  const phraseValid = phrase.length >= 16 && phrase === confirmation && !!phraseExpiry;
  return (
    <details className="invitation-controls">
      <summary>Administrar ativação</summary>
      <p>
        Palavra-chave: {phraseNames[invitation.phraseState] || invitation.phraseState || "não exigida"}
        {invitation.phraseExpiresAt ? " · válida até " + readableDate(invitation.phraseExpiresAt) : ""}
        {invitation.phraseAttempts ? ` · ${invitation.phraseAttempts}/${invitation.phraseMaxAttempts} tentativas` : ""}
      </p>
      {can("invitation.resend") && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            run(() => api(`/identity/invitations/${invitation.id}/expiration`, {
              method: "POST",
              body: { expiresAt: new Date(invitationExpiry).toISOString() },
            }));
          }}
        >
          <label>
            Validade do convite
            <input type="datetime-local" required value={invitationExpiry} onChange={(e) => setInvitationExpiry(e.target.value)} />
          </label>
          <small>Não altera a validade da conta e nunca ultrapassa a autoridade concedente.</small>
          <button className="button secondary" disabled={busy}>Salvar validade</button>
        </form>
      )}
      {can("invitation.resend") && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            run(async () => {
              await api(`/identity/invitations/${invitation.id}/phrase`, {
                method: "POST",
                body: { phrase, confirmation, expiresAt: new Date(phraseExpiry).toISOString() },
              });
              setPhrase("");
              setConfirmation("");
              return "Palavra-chave de ativação configurada. O segredo anterior não é mais válido.";
            });
          }}
        >
          <label>
            {phraseRequired ? "Nova palavra-chave" : "Configurar palavra-chave"}
            <input type="password" minLength={16} maxLength={256} autoComplete="new-password" value={phrase} onChange={(e) => setPhrase(e.target.value)} />
          </label>
          <label>
            Confirmar palavra-chave
            <input type="password" minLength={16} maxLength={256} autoComplete="new-password" value={confirmation} onChange={(e) => setConfirmation(e.target.value)} />
          </label>
          <label>
            Validade própria da palavra-chave
            <input type="datetime-local" required value={phraseExpiry} onChange={(e) => setPhraseExpiry(e.target.value)} />
          </label>
          <p>O segredo será visível somente antes do envio. Depois, poderá apenas ser substituído ou revogado.</p>
          <button className="button secondary" disabled={busy || !phraseValid}>
            {phraseRequired ? "Substituir palavra-chave" : "Ativar palavra-chave"}
          </button>
        </form>
      )}
      {phraseRequired && can("invitation.resend") && invitation.phraseState !== "REVOKED" && (
        <button
          className="button secondary"
          disabled={busy}
          onClick={() => run(() => api(`/identity/invitations/${invitation.id}/phrase/revoke`, { method: "POST", body: {} }), "Palavra-chave revogada. Ativação suspensa até nova configuração.")}
        >
          Revogar palavra-chave e suspender ativação
        </button>
      )}
      {can("invitation.resend") && (
        <button
          className="button secondary"
          disabled={busy || (phraseRequired && !phraseValid)}
          onClick={() => run(() => api(`/identity/invitations/${invitation.id}/resend`, {
            method: "POST",
            body: phraseRequired
              ? { phrase, confirmation, phraseExpiresAt: new Date(phraseExpiry).toISOString() }
              : {},
          }), "Novo convite e código na fila. O link e o código anteriores foram invalidados.")}
        >
          {phraseRequired ? "Reenviar com nova palavra-chave" : "Reenviar código e convite"}
        </button>
      )}
    </details>
  );
}

export default function AccessManager({ session, onRefresh }) {
  const [accounts, setAccounts] = useState([]),
    [teams, setTeams] = useState([]),
    [invitations, setInvitations] = useState([]),
    [companies, setCompanies] = useState([]),
    [accountAudit, setAccountAudit] = useState([]),
    [accountSessions,setAccountSessions] = useState(null);
  const [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false);
  const mutationPending = useRef(false);
  const mounted = useRef(true);
  const [search, setSearch] = useState(""),
    [cursor, setCursor] = useState(null),
    [nextCursor, setNextCursor] = useState(null);
  const [email, setEmail] = useState(""),
    [fullName, setFullName] = useState(""),
    [role, setRole] = useState("ANALISTA"),
    [startupId, setStartupId] = useState("");
  const [rights, setRights] = useState(roleActions.ANALISTA),
    [userId, setUserId] = useState(""),
    [teamName, setTeamName] = useState("");
  const [password, setPassword] = useState(""),
    [newName, setNewName] = useState(""),
    [reason, setReason] = useState(""),
    [grantMode, setGrantMode] = useState(!session.capabilities.some(c => c.action === "invitation.create") && session.capabilities.some(c => c.action === "role.grant"));
  const [groups, setGroups] = useState([]),
    [groupName, setGroupName] = useState("");
  const [teamId, setTeamId] = useState(""),
    [startsAt, setStartsAt] = useState(localDateTime),
    [expiresAt, setExpiresAt] = useState(""),
    [activationPolicy, setActivationPolicy] = useState("SELF_SERVICE"),
    [additionalVerification, setAdditionalVerification] = useState(false),
    [administrativeNotes, setAdministrativeNotes] = useState(""),
    [invitationExpiresAt, setInvitationExpiresAt] = useState(() => localDateTime(Date.now() + 48 * 60 * 60 * 1000)),
    [requiresActivationPhrase, setRequiresActivationPhrase] = useState(false),
    [activationPhrase, setActivationPhrase] = useState(""),
    [activationPhraseConfirmation, setActivationPhraseConfirmation] = useState(""),
    [activationPhraseExpiresAt, setActivationPhraseExpiresAt] = useState(() => localDateTime(Date.now() + 60 * 60 * 1000)),
    [phraseConsent, setPhraseConsent] = useState(false);
  const can = (a) => session.capabilities.some((c) => c.action === a);
  const context = ["GESTOR_STARTUP", "COLABORADOR"].includes(role)
    ? "ENTERPRISE"
    : "INTERNAL";
  const parents = session.assignments.filter(
    (a) =>
      (a.role === "SUPERADMIN" || a.context === context) &&
      (!a.startupId || a.startupId === startupId),
  );
  const [parentId, setParentId] = useState("");
  const parent = parents.find((a) => a.id === parentId) || parents[0];
  const options = Object.values(permissions).filter(
    (p) =>
      p.context === context &&
      p.delegable &&
      parent?.actions.includes(p.action) &&
      (!startupId || p.scope !== "GLOBAL"),
  );
  const selectedRights = rights.filter((a) =>
    options.some((p) => p.action === a),
  );
  const resources = Object.entries(
    options.reduce((result, permission) => {
      const resource = permission.action.split(".")[0];
      (result[resource] ||= []).push(permission.action);
      return result;
    }, {}),
  );
  async function load(after = cursor) {
    const tasks = [
      [can("account.read"), "/identity/accounts?" + new URLSearchParams({q:search,limit:"50",...(after ? {after} : {})}), r => {setAccounts(r.items);setNextCursor(r.nextCursor);}],
      [can("account.read"), "/identity/permission-groups", r => setGroups(r.items)],
      [can("team.manage"), "/identity/teams", r => setTeams(r.items)],
      [can("startup.read"), "/startups", r => setCompanies(r.items || [])],
      [can("invitation.create"), "/identity/invitations", r => setInvitations(r.items)],
    ].filter(([allowed]) => allowed);
    const loaded = await Promise.allSettled(tasks.map(async ([,path,apply]) => { const data=await api(path); if(mounted.current) apply(data); }));
    const failed = loaded.find(r => r.status === "rejected");
    if (failed) throw failed.reason;
  }
  useEffect(() => {
    mounted.current = true;
    load().catch((e) => { if(mounted.current) setError(e.message); });
    return () => { mounted.current = false; };
  }, []);
  async function run(fn, success = "Dados atualizados.") {
    if (!mounted.current || mutationPending.current) return;
    mutationPending.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const outcome = await fn();
      if (!mounted.current) return;
      setNotice(typeof outcome === "string" ? outcome : success);
      try { await load(); } catch (e) { setError("A ação foi concluída, mas a atualização da lista falhou: " + e.message); }
    } catch (e) {
      setError(e.message);
    } finally {
      mutationPending.current = false;
      setBusy(false);
    }
  }
  useEffect(() => {
    if (!can("invitation.create") || !invitations.some(i => !i.consumed_at && !i.revoked_at && new Date(i.expires_at) > new Date())) return;
    let active = true;
    const timer = setInterval(() => api("/identity/invitations").then(r => active && setInvitations(r.items)).catch(e => active && setError(e.message)), 10000);
    return () => { active = false; clearInterval(timer); };
  }, [invitations]);
  function chooseRole(value) {
    setRole(value);
    setRights(
      value === "ADMIN_DELEGADO" ? adminDefault : roleActions[value] || [],
    );
    setParentId("");
  }
  function manageAccount(account) {
    const activeAssignment = account.assignments.find((a) => !a.revokedAt);
    setUserId(account.id);
    setNewName(account.name);
    setFullName(account.name);
    setTeamId(account.teams?.[0]?.id || "");
    setStartsAt(localDateTime(account.startsAt || new Date()));
    setExpiresAt(
      account.accessExpiresAt && account.accessExpiresAt !== "infinity"
        ? localDateTime(account.accessExpiresAt)
        : "",
    );
    setActivationPolicy(account.activationPolicy || "SELF_SERVICE");
    setAdditionalVerification(!!account.additionalVerification);
    setAdministrativeNotes(account.administrativeNotes || "");
    if (activeAssignment) {
      chooseRole(activeAssignment.role);
      setRights(activeAssignment.actions);
      setStartupId(activeAssignment.startupId || "");
      setParentId(activeAssignment.parentId || "");
    }
    setGrantMode(true);
    setAccountAudit([]);
  }
  async function submit(e) {
    e.preventDefault();
    await run(async () => {
      if (!parent || !selectedRights.length) throw Error("Selecione uma autoridade válida e pelo menos uma permissão.");
      if (grantMode && !can("role.grant")) throw Error("Seu acesso não permite conceder autoridade a contas existentes.");
      if (!grantMode && !can("invitation.create")) throw Error("Seu acesso não permite criar convites.");
      if (!startsAt || !Number.isFinite(new Date(startsAt).getTime())) throw Error("Informe um início de acesso válido.");
      if (expiresAt && (!Number.isFinite(new Date(expiresAt).getTime()) || new Date(expiresAt) <= new Date(startsAt))) throw Error("O vencimento do acesso deve ser posterior ao início.");
      if (!grantMode && (!invitationExpiresAt || !Number.isFinite(new Date(invitationExpiresAt).getTime()) || new Date(invitationExpiresAt) <= new Date())) throw Error("Informe uma validade futura para o convite.");
      if (!grantMode && requiresActivationPhrase && (!phraseConsent || activationPhrase !== activationPhraseConfirmation || !Number.isFinite(new Date(activationPhraseExpiresAt).getTime()) || new Date(activationPhraseExpiresAt) <= new Date() || new Date(activationPhraseExpiresAt) > new Date(invitationExpiresAt))) throw Error("Confira a palavra-chave e sua validade, que não pode ultrapassar a validade do convite.");
      const body = {
        role,
        actions: selectedRights,
        context,
        startupId: startupId || null,
        parentId: parent?.id,
        teamId: teamId || null,
        startsAt: startsAt ? new Date(startsAt).toISOString() : null,
        expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null,
        activationPolicy,
        additionalVerification,
        administrativeNotes,
      };
      if (grantMode)
        await api("/identity/grants", {
          method: "POST",
          body: {
            ...body,
            userId,
            name: fullName,
            expiresAt: body.expiresAt || parent?.expiresAt || "infinity",
            reason,
          },
        });
      else
        await api("/identity/invitations", {
          method: "POST",
          body: {
            ...body,
            login: email.trim().toLowerCase(),
            fullName,
            invitationExpiresAt: new Date(invitationExpiresAt).toISOString(),
            requiresActivationPhrase,
            ...(requiresActivationPhrase
              ? {
                  activationPhrase,
                  activationPhraseConfirmation,
                  activationPhraseExpiresAt: new Date(activationPhraseExpiresAt).toISOString(),
                }
              : {}),
          },
        });
      setEmail("");
      setFullName("");
      setActivationPhrase("");
      setActivationPhraseConfirmation("");
      setPhraseConsent(false);
      return grantMode ? "Acesso e permissões concedidos à conta existente." : "Convite criado e e-mail na fila. A conta ainda precisa concluir a ativação.";
    });
  }
  function status(u) {
    run(() =>
      api("/identity/accounts/" + encodeURIComponent(u.id) + "/state", {
        method: "POST",
        body: {
          state: u.active ? "SUSPENDED" : "ACTIVE",
          revision: u.revision,
          reason,
        },
      }),
      u.active ? "Conta suspensa. As sessões deixam de autorizar acesso." : u.activationPending ? "Ativação aprovada. O destinatário já pode entrar." : "Conta reativada. É necessário entrar novamente.",
    );
  }
  const lifecycleBody = (endNow = false) => ({
    name: newName || fullName,
    teamId: teamId || null,
    startsAt: startsAt ? new Date(startsAt).toISOString() : null,
    expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null,
    activationPolicy,
    additionalVerification,
    administrativeNotes,
    reason,
    endNow,
  });
  return (
    <section className="card criterion-editor">
      <div className="card-heading">
        <h2>Contas, equipes e permissões</h2>
        <button
          className="button secondary"
          disabled={busy}
          onClick={() => run(() => load())}
        >
          Atualizar
        </button>
      </div>
      <div id="adtis-people-registration" className="adtis-people-anchor"><RegistrationReview session={session} onChange={()=>load()} /></div>
      {session.syntheticMailboxUrl && <p>Ambiente sintético: <a href={session.syntheticMailboxUrl} target="_blank" rel="noopener noreferrer">Caixa de e-mail de testes</a>. Abra o convite e copie o código de oito dígitos. A caixa existe somente durante esta sessão local.</p>}
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            await api("/auth/reauthenticate", {
              method: "POST",
              body: { password },
            });
            setPassword("");
            await onRefresh();
            return "Acesso recente confirmado. Ações críticas liberadas por cinco minutos.";
          });
        }}
      >
        <label>
          Senha para confirmar ações críticas
          <input
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        <button className="button secondary" disabled={busy}>
          Confirmar acesso recente
        </button>
      </form>
      {can("account.read") && <>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setCursor(null);
          run(() => load(null));
        }}
      >
        <label>
          Buscar conta
          <input
            value={search}
            maxLength={100}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <button className="button secondary">Buscar</button>
      </form>
      </>}
      <label>
        Justificativa administrativa
        <input
          minLength={8}
          maxLength={500}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Motivo da suspensão ou reativação"
        />
      </label>
      {can("account.read") && <>
      <div className="table-scroll" id="adtis-people-accounts">
        <table>
          <thead>
            <tr>
              <th>Conta</th>
              <th>Situação</th>
              <th>Autoridade</th>
              <th>Ações</th>
            </tr>
          </thead>
          <tbody>
            {accounts.map((u) => (
              <tr key={u.id}>
                <td>
                  {u.name}
                  <small>{u.login || u.id}</small>
                  <small>{u.id}</small>
                  <small>
                    Equipe: {u.teams?.map((team) => team.name).join(", ") || "Não definida"}
                  </small>
                  <small>
                    Responsável: {u.responsibleName || "Não definido"}
                  </small>
                </td>
                <td>
                  {u.activationPending ? "Aguardando aprovação administrativa" : ({ACTIVE:"Ativa",SUSPENDED:"Suspensa",DISABLED:"Desativada"}[u.state] || u.state)}
                  <small>
                    Último login: {u.lastAccessAt ? new Date(u.lastAccessAt).toLocaleString("pt-BR") : "Nunca"}
                  </small>
                  <small>Sessões ativas: {u.activeSessionCount ?? 0}</small>
                  {u.emailVerifiedAt && <small>E-mail confirmado: {readableDate(u.emailVerifiedAt)}</small>}
                  {u.registrationState && <small>Cadastro: {({EMAIL_PENDING:"E-mail pendente",PENDING_REVIEW:"Em análise",APPROVED:"Aprovado",REJECTED:"Rejeitado"}[u.registrationState])}</small>}
                  {can("account.read") && <button type="button" className="text-button" disabled={busy} onClick={()=>run(async()=>{const data=await api("/identity/accounts/"+encodeURIComponent(u.id)+"/sessions");setAccountSessions({id:u.id,name:u.name,items:data.items});})}>Consultar sessões</button>}
                  {u.accessExpiresAt && u.accessExpiresAt !== "infinity" && (
                    <small>Válido até {new Date(u.accessExpiresAt).toLocaleString("pt-BR")}</small>
                  )}
                </td>
                <td>
                  {u.assignments.map((a) => (
                    <details key={a.id}>
                      <summary>
                        {roleNames[a.role]} · {a.startupId || "Escopo global"}
                        {a.revokedAt ? " · Revogada" : ""}
                      </summary>
                      <p>{a.actions.join(", ")}</p>
                      {can("role.revoke") &&
                        !a.revokedAt &&
                        u.id !== "lsnADMIN" && (
                          <button
                            className="button secondary"
                            disabled={busy}
                            onClick={() =>
                              run(() =>
                                api("/identity/grants/" + a.id + "/revoke", {
                                  method: "POST",
                                  body: {},
                                }),
                              )
                            }
                          >
                            Revogar autoridade
                          </button>
                        )}
                    </details>
                  ))}
                </td>
                <td>
                  {u.id === "lsnADMIN" ? (
                    "Conta protegida"
                  ) : (
                    <>
                      {can("account.status") && !(u.registrationSource === "SELF" && u.registrationState === "PENDING_REVIEW") && (
                        <button
                          className="button secondary"
                          disabled={busy || reason.trim().length < 8}
                          onClick={() => status(u)}
                        >
                          {u.active ? "Suspender" : u.activationPending ? "Aprovar ativação" : "Reativar"}
                        </button>
                      )}
                      {can("account.recovery.request") && u.login && u.active && <button type="button" className="button secondary" disabled={busy||reason.trim().length<8} onClick={()=>run(()=>api("/identity/accounts/"+encodeURIComponent(u.id)+"/recovery",{method:"POST",body:{reason}}),"Solicitação registrada. Se a conta estiver elegível, o link será enviado somente ao e-mail do titular. A senha atual permanece protegida.")}>Enviar recuperação ao titular</button>}
                      {can("account.sessions.revoke") && (
                        <button
                          className="button secondary"
                          disabled={busy}
                          onClick={() =>
                            run(() =>
                              api(
                                "/identity/accounts/" +
                                  encodeURIComponent(u.id) +
                                  "/sessions",
                                { method: "POST", body: {} },
                              ),
                            )
                          }
                        >
                          Revogar sessões
                        </button>
                      )}
                      {(can("account.status") || can("role.grant")) && <button
                        className="button secondary"
                        onClick={() => manageAccount(u)}
                      >
                        Gerenciar conta
                      </button>}
                      {can("audit.read") && (
                        <button
                          className="button secondary"
                          onClick={() =>
                            run(async () => {
                              manageAccount(u);
                              setAccountAudit(
                                (
                                  await api(
                                    "/identity/accounts/" +
                                      encodeURIComponent(u.id) +
                                      "/audit",
                                  )
                                ).items,
                              );
                            })
                          }
                        >
                          Consultar auditoria
                        </button>
                      )}
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {nextCursor && (
        <button
          className="button secondary"
          onClick={() => {
            setCursor(nextCursor);
            run(() => load(nextCursor));
          }}
        >
          Próxima página
        </button>
      )}
      {cursor && (
        <button
          className="button secondary"
          onClick={() => {
            setCursor(null);
            run(() => load(null));
          }}
        >
          Primeira página
        </button>
      )}
      </>}
      {accountSessions && <section aria-label="Sessões da conta"><div className="card-heading"><h3>Sessões de {accountSessions.name}</h3><button type="button" className="text-button" onClick={()=>setAccountSessions(null)}>Fechar sessões</button></div><p>Tokens e senhas não são exibidos. A expiração não é estendida ao consultar esta lista.</p>{accountSessions.items.length?accountSessions.items.map((item,index)=><p key={index}>Login: {readableDate(item.created_at)} · Expira em: {readableDate(item.expires_at)} · {item.active?"Ativa":item.revoked_at?"Revogada":"Expirada ou conta sem acesso"} · Contexto: {item.context}</p>):<p>Nenhum login registrado.</p>}</section>}
      {userId && can("account.status") && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            run(() =>
              api(
                "/identity/accounts/" + encodeURIComponent(userId) + "/access",
                { method: "POST", body: lifecycleBody() },
              ),
            );
          }}
        >
          <h3>Dados e vigência da conta</h3>
          <label>
            Nome completo
            <input
              required
              maxLength={100}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
            />
          </label>
          <label>
            Equipe
            <select value={teamId} onChange={(e) => setTeamId(e.target.value)}>
              <option value="">Sem equipe</option>
              {teams.filter((team) => team.active).map((team) => (
                <option key={team.id} value={team.id}>{team.name}</option>
              ))}
            </select>
          </label>
          <label>
            Início do acesso
            <input type="datetime-local" required value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
          </label>
          <label>
            Vencimento do acesso
            <input type="datetime-local" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} />
            <small>Vazio mantém o limite da autoridade concedente.</small>
          </label>
          <label>
            Política de ativação
            <select value={activationPolicy} onChange={(e) => setActivationPolicy(e.target.value)}>
              <option value="SELF_SERVICE">Ativação pelo convite</option>
              <option value="ADMIN_APPROVAL">Ativação após aprovação administrativa</option>
            </select>
          </label>
          <label className="access-inline-check">
            <input type="checkbox" checked={additionalVerification} onChange={(e) => setAdditionalVerification(e.target.checked)} />
            Exigir verificação adicional
          </label>
          <label>
            Observações administrativas
            <textarea maxLength={2000} value={administrativeNotes} onChange={(e) => setAdministrativeNotes(e.target.value)} />
          </label>
          <button className="button secondary" disabled={busy}>
            Salvar dados de acesso
          </button>
          <button
            type="button"
            className="button secondary"
            disabled={busy || reason.trim().length < 8}
            onClick={() =>
              run(() =>
                api(
                  "/identity/accounts/" + encodeURIComponent(userId) + "/access",
                  { method: "POST", body: lifecycleBody(true) },
                ),
              )
            }
          >
            Encerrar acesso temporário
          </button>
        </form>
      )}
      <span id="adtis-people-audit" className="adtis-scroll-anchor" />
      {accountAudit.length > 0 && (
        <section aria-label="Auditoria da conta">
          <h3>Auditoria da conta selecionada</h3>
          {accountAudit.map((item) => (
            <p key={item.id}>{item.action} · {new Date(item.created_at).toLocaleString("pt-BR")} · {item.actor_id}</p>
          ))}
        </section>
      )}
      {(can("invitation.create") || can("role.grant")) && (
        <form onSubmit={submit} id="adtis-people-invites">
          <h3>
            {grantMode
              ? "Delegar autoridade a uma conta"
              : "Criar conta por convite seguro"}
          </h3>
          <p>1. Identifique a pessoa e o perfil. 2. Defina permissões e prazos. 3. Crie o convite e acompanhe a entrega abaixo. Campos de nome, e-mail, perfil e validade do convite são obrigatórios.</p>
          {can("invitation.create") && can("role.grant") && <label className="access-inline-check">
            <input
              type="checkbox"
              checked={grantMode}
              onChange={(e) => setGrantMode(e.target.checked)}
            />
            Usar uma conta existente
          </label>}
          {grantMode ? (
            <label>
              Conta
              <select
                required
                value={userId}
                onChange={(e) => {
                  const account = accounts.find((item) => item.id === e.target.value);
                  if (account) manageAccount(account);
                  else setUserId("");
                }}
              >
                <option value="">Selecione</option>
                {accounts
                  .filter((a) => a.id !== "lsnADMIN")
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
              </select>
            </label>
          ) : (
            <>
              <label>
                Nome completo
                <input required maxLength={100} value={fullName} onChange={(e) => setFullName(e.target.value)} />
              </label>
              <label>
                E-mail
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
            </>
          )}
          <label>
            Perfil
            <select value={role} onChange={(e) => chooseRole(e.target.value)}>
              {Object.entries(roleNames)
                .filter(([r]) => r !== "SUPERADMIN")
                .map(([r, label]) => (
                  <option key={r} value={r}>
                    {label}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Empresa no escopo
            <select
              required={context === "ENTERPRISE"}
              value={startupId}
              onChange={(e) => setStartupId(e.target.value)}
            >
              <option value="">{context === "ENTERPRISE" ? "Selecione" : "Escopo global"}</option>
              {companies.map((company) => (
                <option key={company.id} value={company.id}>{company.name} · {company.id}</option>
              ))}
            </select>
          </label>
          <label>
            Administrador responsável e autoridade concedente
            <select
              required
              value={parent?.id || ""}
              onChange={(e) => setParentId(e.target.value)}
            >
              {parents.map((a) => (
                <option key={a.id} value={a.id}>
                  {roleNames[a.role]} · {a.startupId || "Global"}
                </option>
              ))}
            </select>
          </label>
          <label>
            Equipe
            <select value={teamId} onChange={(e) => setTeamId(e.target.value)}>
              <option value="">Sem equipe</option>
              {teams.filter((team) => team.active).map((team) => (
                <option key={team.id} value={team.id}>{team.name}</option>
              ))}
            </select>
          </label>
          <label>
            Início do acesso
            <input type="datetime-local" required value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
          </label>
          <label>
            Expiração do acesso
            <input type="datetime-local" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} />
            <small>Opcional; nunca ultrapassa a validade da autoridade concedente.</small>
          </label>
          <label>
            Política de ativação
            <select value={activationPolicy} onChange={(e) => setActivationPolicy(e.target.value)}>
              <option value="SELF_SERVICE">Link individual de ativação</option>
              <option value="ADMIN_APPROVAL">Link seguido de aprovação administrativa</option>
            </select>
          </label>
          {!grantMode && (
            <>
              <label>
                Validade do convite
                <input type="datetime-local" required value={invitationExpiresAt} onChange={(e) => setInvitationExpiresAt(e.target.value)} />
                <small>Prazo para concluir a ativação; separado da validade do acesso.</small>
              </label>
              <label className="access-inline-check">
                <input type="checkbox" checked={requiresActivationPhrase} onChange={(e) => { setRequiresActivationPhrase(e.target.checked); setPhraseConsent(false); }} />
                Exigir palavra-chave de ativação combinada com o destinatário
              </label>
              {requiresActivationPhrase && (
                <fieldset>
                  <legend>Palavra-chave temporária</legend>
                  <label>
                    Palavra-chave ou frase secreta
                    <input type="password" required minLength={16} maxLength={256} autoComplete="new-password" value={activationPhrase} onChange={(e) => setActivationPhrase(e.target.value)} />
                  </label>
                  <label>
                    Confirmar palavra-chave
                    <input type="password" required minLength={16} maxLength={256} autoComplete="new-password" value={activationPhraseConfirmation} onChange={(e) => setActivationPhraseConfirmation(e.target.value)} />
                  </label>
                  <label>
                    Validade da palavra-chave
                    <input type="datetime-local" required value={activationPhraseExpiresAt} onChange={(e) => setActivationPhraseExpiresAt(e.target.value)} />
                  </label>
                  <label className="access-inline-check">
                    <input type="checkbox" required checked={phraseConsent} onChange={(e) => setPhraseConsent(e.target.checked)} />
                    Confirmo que este segredo é temporário, exclusivo deste convite e não poderá ser recuperado depois do envio.
                  </label>
                </fieldset>
              )}
            </>
          )}
          <label className="access-inline-check">
            <input type="checkbox" checked={additionalVerification} onChange={(e) => setAdditionalVerification(e.target.checked)} />
            Exigir verificação adicional antes de liberar o acesso
          </label>
          <label>
            Observações administrativas
            <textarea maxLength={2000} value={administrativeNotes} onChange={(e) => setAdministrativeNotes(e.target.value)} />
          </label>
          <label>
            Grupo de permissões
            <select
              value=""
              onChange={(e) => {
                const g = groups.find((g) => g.id === e.target.value);
                if (g) setRights(g.actions);
              }}
            >
              <option value="">Selecionar grupo salvo</option>
              {groups
                .filter((g) => g.context === context)
                .map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
            </select>
          </label>
          <details>
            <summary>Recursos autorizados</summary>
            <fieldset>
              <legend>Selecione conjuntos de operações por recurso</legend>
              {resources.map(([resource, actions]) => {
                const checked = actions.every((action) => selectedRights.includes(action));
                return (
                  <label className="access-inline-check" key={resource}>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) =>
                        setRights(
                          e.target.checked
                            ? [...new Set([...rights, ...actions])]
                            : rights.filter((action) => !actions.includes(action)),
                        )
                      }
                    />
                    {resourceNames[resource] || resource} · {actions.length} operações
                  </label>
                );
              })}
            </fieldset>
          </details>
          <details>
            <summary>Permissões individuais ({selectedRights.length})</summary>
            <fieldset>
              <legend>Permissões dentro da autoridade selecionada</legend>
              {options.map((p) => (
                <label className="access-inline-check" key={p.action}>
                  <input
                    type="checkbox"
                    checked={selectedRights.includes(p.action)}
                    onChange={(e) =>
                      setRights(
                        e.target.checked
                          ? [...rights, p.action]
                          : rights.filter((a) => a !== p.action),
                      )
                    }
                  />
                  {p.action}
                </label>
              ))}
            </fieldset>
          </details>
          {!parent && <p role="alert">Você não possui uma autoridade concedente para este perfil e escopo. Escolha outro perfil ou solicite ao administrador a concessão correspondente.</p>}
          {!selectedRights.length && (
            <p role="alert">
              Selecione pelo menos uma permissão para continuar.
            </p>
          )}
          {grantMode && reason.trim().length < 8 && (
            <p role="alert">
              Informe uma justificativa com pelo menos 8 caracteres.
            </p>
          )}
          {!grantMode && requiresActivationPhrase && activationPhrase.length < 16 && (
            <p role="alert">
              A palavra-chave precisa ter pelo menos 16 caracteres.
            </p>
          )}
          {!grantMode && requiresActivationPhrase &&
            activationPhraseConfirmation &&
            activationPhrase !== activationPhraseConfirmation && (
              <p role="alert">
                A confirmação da palavra-chave não corresponde.
              </p>
          )}
          {!grantMode && requiresActivationPhrase && !phraseConsent && (
            <p role="alert">
              Confirme as condições de uso da palavra-chave temporária.
            </p>
          )}
          {!grantMode && <p role="status">Depois do convite, o destinatário confirma o e-mail e define a própria senha.{activationPolicy === "ADMIN_APPROVAL" || additionalVerification ? " A entrada ainda depende de aprovação administrativa." : " A entrada será liberada após a ativação e o início do acesso."}</p>}
          <button
            className="button primary"
            disabled={busy || !selectedRights.length || (grantMode && reason.trim().length < 8) || (!grantMode && requiresActivationPhrase && (!phraseConsent || activationPhrase.length < 16 || activationPhrase !== activationPhraseConfirmation))}
          >
            {grantMode ? "Conceder acesso e permissões" : "Criar usuário / Conceder acesso"}
          </button>
        </form>
      )}
      {can("role.grant") && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            run(() =>
              api("/identity/permission-groups", {
                method: "POST",
                body: { name: groupName, context, actions: selectedRights },
              }),
            );
          }}
        >
          <label>
            Salvar seleção como grupo
            <input
              required
              maxLength={100}
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
            />
          </label>
          <button
            className="button secondary"
            disabled={busy || !selectedRights.length}
          >
            Salvar grupo de permissões
          </button>
        </form>
      )}
      {can("membership.manage") && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            run(() =>
              api("/identity/memberships", {
                method: "POST",
                body: { userId, startupId, active: true },
              }),
            );
          }}
        >
          <h3>Vínculo empresarial</h3>
          <p>
            Selecione a conta e o ID da empresa acima antes de conceder um
            perfil empresarial.
          </p>
          <button
            className="button secondary"
            disabled={busy || !userId || !startupId}
          >
            Vincular conta à empresa
          </button>
        </form>
      )}
      {can("team.manage") && (
        <>
          <h3 id="adtis-people-teams">Equipes</h3>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              run(async () => {
                await api("/identity/teams", {
                  method: "POST",
                  body: { name: teamName },
                });
                setTeamName("");
              });
            }}
          >
            <label>
              Nome da equipe
              <input
                required
                maxLength={100}
                value={teamName}
                onChange={(e) => setTeamName(e.target.value)}
              />
            </label>
            <button className="button secondary" disabled={busy}>
              Criar equipe
            </button>
          </form>
          {teams.map((t) => (
            <details key={t.id}>
              <summary>{t.name}</summary>
              {t.members.map((u) => (
                <p key={u.id}>
                  {u.name}{" "}
                  <button
                    className="button secondary"
                    onClick={() =>
                      run(() =>
                        api("/identity/teams/" + t.id + "/members", {
                          method: "POST",
                          body: { userId: u.id, active: false },
                        }),
                      )
                    }
                  >
                    Remover da equipe
                  </button>
                </p>
              ))}
              <label>
                Adicionar integrante
                <select
                  value=""
                  onChange={(e) =>
                    run(() =>
                      api("/identity/teams/" + t.id + "/members", {
                        method: "POST",
                        body: { userId: e.target.value, active: true },
                      }),
                    )
                  }
                >
                  <option value="">Selecione</option>
                  {accounts.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </label>
            </details>
          ))}
        </>
      )}
      {invitations.length > 0 && (
        <>
          <h3>Convites e ativações</h3>
          {invitations.map((i) => (
            <div className="team-row" key={i.id}>
              <span>
                {i.template?.fullName || i.login} · {i.login} · {roleNames[i.template?.role] || i.template?.role} ·{" "}
                {i.consumed_at
                  ? ({ACTIVE:"Conta ativada",PENDING_APPROVAL:"Aguardando aprovação administrativa",WAITING_START:"Conta criada — aguarda início do acesso",EXPIRED:"Acesso expirado",SUSPENDED:"Conta suspensa"}[i.activationState] || "Convite aceito")
                  : i.revoked_at
                    ? "Cancelado"
                    : new Date(i.expires_at) < new Date()
                      ? "Expirado"
                      : "Pendente"}
                {i.template?.expiresAt && i.template.expiresAt !== "infinity"
                  ? " · acesso até " + new Date(i.template.expiresAt).toLocaleString("pt-BR")
                  : " · sem vencimento próprio"}
                {i.template?.activationPolicy === "ADMIN_APPROVAL" || i.template?.additionalVerification
                  ? " · requer aprovação/verificação"
                  : " · ativação pelo link"}
                {i.deliveryState ? " · " + (deliveryNames[i.deliveryState] || i.deliveryState) : ""}
                {i.verifiedAt ? " · e-mail verificado" : ""}
                {i.verificationAttempts ? ` · ${i.verificationAttempts}/${i.verificationMaxAttempts} tentativas` : ""}
              </span>
              {!i.consumed_at && !i.revoked_at && (
                <>
                  <InvitationControls invitation={i} can={can} busy={busy} run={(fn,message)=>run(fn,message || "Configuração do convite atualizada.")} />
                  {can("invitation.revoke") && (
                    <button
                      className="button secondary"
                      disabled={busy}
                      onClick={() =>
                        run(() =>
                          api("/identity/invitations/" + i.id + "/revoke", {
                            method: "POST",
                            body: {},
                          }),
                          "Convite cancelado. O link anterior não permite mais ativação.",
                        )
                      }
                    >
                      Cancelar convite
                    </button>
                  )}
                </>
              )}
            </div>
          ))}
        </>
      )}
    </section>
  );
}
