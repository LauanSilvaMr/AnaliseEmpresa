import React, { useEffect, useRef, useState } from "react";
import { api } from "./api.js";
const names = {
  EMAIL_PENDING: "Aguardando confirmação do e-mail",
  PENDING_REVIEW: "Aguardando análise",
  APPROVED: "Aprovado",
  REJECTED: "Rejeitado",
};
export default function RegistrationReview({ session, onChange }) {
  const [items, setItems] = useState([]),
    [filter, setFilter] = useState(""),
    [reason, setReason] = useState(""),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const canReview = session.capabilities.some(
    (c) => c.action === "account.review",
  );
  const canActivate = session.capabilities.some(
    (c) => c.action === "account.status",
  );
  const allowed = session.capabilities.some(
    (c) => c.action === "superadmin.manage",
  );
  async function load() {
    const r = await api(
      "/identity/registrations" + (filter ? "?state=" + filter : ""),
    );
    setItems(r.items);
  }
  useEffect(() => {
    if (!allowed) return;
    let active = true;
    const read = () =>
      api("/identity/registrations" + (filter ? "?state=" + filter : ""))
        .then((r) => {
          if (active) {
            setItems(r.items);
            setError("");
          }
        })
        .catch((e) => active && setError(e.message));
    read();
    const timer = setInterval(read, 15000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [allowed, filter]);
  if (!allowed) return null;
  async function review(item, decision) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api("/identity/registrations/" + item.id + "/review", {
        method: "POST",
        body: { decision, revision: item.revision, reason },
      });
      setNotice(
        decision === "APPROVED"
          ? "Cadastro aprovado. Perfis e vínculos empresariais devem ser concedidos explicitamente na gestão de contas."
          : "Cadastro rejeitado. O motivo foi registrado na auditoria.",
      );
      await load();
      await onChange();
    } catch (e) {
      setError(e.message);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return (
    <section aria-labelledby="registration-title">
      <div className="card-heading">
        <h3 id="registration-title">Solicitações de cadastro</h3>
        <button
          type="button"
          className="button secondary"
          onClick={() => load().catch((e) => setError(e.message))}
          disabled={busy}
        >
          Atualizar solicitações
        </button>
      </div>
      <p>
        Pedidos aparecem antes da confirmação do e-mail. Somente cadastros
        verificados podem ser analisados. A aprovação não concede permissões. Em
        cadastros de captação, rejeitar a solicitação não revoga acessos
        empresariais já concedidos; para isso, use a gestão da conta.
      </p>
      <label>
        Situação do cadastro
        <select
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          disabled={busy}
        >
          <option value="">Todas</option>
          {Object.entries(names).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Motivo da análise
        <input
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          minLength={8}
          maxLength={500}
          placeholder="Justifique a aprovação ou rejeição"
          disabled={busy}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Solicitante</th>
              <th>Verificação</th>
              <th>Análise</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id}>
                <td>
                  <strong>{item.full_name}</strong>
                  <div>{item.login}</div>
                  <small>
                    Recebido em{" "}
                    {new Date(item.requested_at).toLocaleString("pt-BR")}
                  </small>
                </td>
                <td>
                  <span>{names[item.state]}</span>
                  {item.verified_at && (
                    <div>
                      <small>
                        E-mail confirmado em{" "}
                        {new Date(item.verified_at).toLocaleString("pt-BR")}
                      </small>
                    </div>
                  )}
                </td>
                <td>
                  {item.reason && (
                    <details>
                      <summary>Motivo da decisão</summary>
                      <p>{item.reason}</p>
                    </details>
                  )}
                  {item.state === "PENDING_REVIEW" && canReview && (
                    <>
                      <button
                        type="button"
                        className="button secondary"
                        disabled={
                          busy || reason.trim().length < 8 || !canActivate
                        }
                        onClick={() => review(item, "APPROVED")}
                      >
                        Aprovar cadastro
                      </button>
                      <button
                        type="button"
                        className="button secondary"
                        disabled={
                          busy || reason.trim().length < 8 || !canActivate
                        }
                        onClick={() => review(item, "REJECTED")}
                      >
                        Rejeitar cadastro
                      </button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!items.length && <p>Nenhuma solicitação corresponde ao filtro.</p>}
      <small>Exibindo até 100 solicitações recentes.</small>
    </section>
  );
}
