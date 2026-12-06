import { useEffect, useState, type FormEvent } from "react";

import {
  canAdminAction,
  AdminPage,
  Panel,
  Notice,
  Field,
  inputClass,
  buttonClass,
  adminRequest,
  reauthenticate,
  useResource,
  type AdminPageProps,
} from "./shared";
function InstitutionArea({
  revision,
  session,
}: {
  revision: number;
  session: any;
}) {
  const resource = useResource("/api/v2/institution", revision);
  const [name, setName] = useState(""),
    [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(""),
    [error, setError] = useState("");
  useEffect(() => {
    if (resource.data) {
      setName(resource.data.name || "");
      setEmail(resource.data.supportEmail || "");
    }
  }, [resource.data]);
  async function save(e: FormEvent) {
    e.preventDefault();
    if (busy || !canAdminAction(session, "superadmin.manage")) return;
    setBusy(true);
    setError("");
    setNotice("");
    const secret = password;
    setPassword("");
    try {
      await reauthenticate(secret);
      await adminRequest("/api/v2/institution", {
        revision: resource.data.revision,
        name: name.trim(),
        supportEmail: email.trim() || null,
      });
      setNotice("Configuração institucional salva.");
      resource.reload();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Panel title="Configuração institucional">
      <Notice {...resource} />
      <Notice error={error} />
      {notice && <p role="status">{notice}</p>}
      {resource.data && (
        <form onSubmit={save} className="space-y-3">
          <p>Revisão {resource.data.revision ?? 0}</p>
          <Field label="Nome da instituição">
            <input
              className={inputClass}
              disabled={!canAdminAction(session, "superadmin.manage")}
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              maxLength={120}
            />
          </Field>
          <Field label="E-mail de atendimento no Portal">
            <input
              className={inputClass}
              type="email"
              disabled={!canAdminAction(session, "superadmin.manage")}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </Field>
          {canAdminAction(session, "superadmin.manage") && (
            <>
              <Field label="Confirme sua senha">
                <input
                  className={inputClass}
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </Field>
              <button className={buttonClass} disabled={busy}>
                {busy ? "Salvando…" : "Salvar configuração"}
              </button>
            </>
          )}
        </form>
      )}
    </Panel>
  );
}

export default function InstitutionPage(props: AdminPageProps) {
  const [revision, setRevision] = useState(0);
  return (
    <AdminPage
      title="Gestão Institucional"
      onRefresh={() => setRevision((n) => n + 1)}
    >
      <InstitutionArea revision={revision} session={props.session} />
    </AdminPage>
  );
}
