import { useEffect, useState, type FormEvent } from "react";

import {
  operationalDate,
  canAdminAction,
  AdminPage,
  Panel,
  Notice,
  Field,
  Facts,
  inputClass,
  buttonClass,
  adminRequest,
  reauthenticate,
  useResource,
  type AdminPageProps,
} from "./shared";
import { mailboxStateCopy } from "../../../../frontend/src/access/mailbox-copy.js";
const mailboxStates = [
  "RECEIVED",
  "UNDER_REVIEW",
  "COMPLEMENT_REQUIRED",
  "FORWARDED",
  "CLOSED_WITH_EXTERNAL_RECORD",
  "CLOSED_NOT_PROCEEDED",
  "WITHDRAWN",
];
function MailboxArea({
  revision,
  session,
  mailboxRequestId,
}: {
  revision: number;
  session: any;
  mailboxRequestId?: string | null;
}) {
  const [state, setState] = useState(""),
    [cursor, setCursor] = useState<any>(null),
    [detail, setDetail] = useState<any>(null),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false);
  const params = new URLSearchParams({
    limit: "50",
    ...(state ? { state } : {}),
    ...(cursor ? { cursor: JSON.stringify(cursor) } : {}),
  });
  const resource = useResource(
    "/api/identity/mailbox-requests?" + params,
    revision,
  );
  async function open(id: string) {
    setError("");
    try {
      setDetail(
        await adminRequest(
          "/api/identity/mailbox-requests/" + encodeURIComponent(id),
        ),
      );
    } catch (e: any) {
      setError(e.message);
    }
  }
  useEffect(() => {
    const id =
      mailboxRequestId ||
      (typeof location !== "undefined"
        ? new URLSearchParams(location.search).get("mailboxRequest")
        : null);
    if (id && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id))
      void open(id);
  }, [mailboxRequestId]);
  const actions: any[] = [];
  if (detail?.state === "RECEIVED")
    actions.push(["START_REVIEW", "Iniciar análise", []]);
  if (detail?.canRequestComplement)
    actions.push([
      "REQUEST_COMPLEMENT",
      "Solicitar informações",
      ["message", "internalNote"],
    ]);
  if (detail?.state === "COMPLEMENT_REQUIRED")
    actions.push([
      "CANCEL_COMPLEMENT",
      "Cancelar complemento",
      ["internalNote"],
    ]);
  if (detail?.state === "UNDER_REVIEW")
    actions.push([
      "FORWARD",
      "Encaminhar ao responsável",
      ["responsibleId", "publicMessage", "internalNote"],
    ]);
  if (detail?.state === "FORWARDED")
    actions.push([
      "RECORD_EXTERNAL_REPORT",
      "Registrar retorno externo manual",
      ["occurredAt", "reference", "publicMessage", "internalNote"],
    ]);
  if (["RECEIVED", "UNDER_REVIEW", "FORWARDED"].includes(detail?.state))
    actions.push([
      "CLOSE",
      "Encerrar sem prosseguimento",
      ["publicMessage", "internalNote"],
    ]);
  async function act(e: FormEvent<HTMLFormElement>, action: string) {
    e.preventDefault();
    if (busy || !canAdminAction(session, "account.review")) return;
    setBusy(true);
    setError("");
    const form = e.currentTarget;
    const values = Object.fromEntries(new FormData(form).entries()) as Record<
      string,
      string
    >;
    const password = values.password;
    delete values.password;
    for (const key of Object.keys(values))
      if (typeof values[key] === "string" && !values[key].trim())
        delete values[key];
    form.reset();
    try {
      await reauthenticate(password);
      if (values.occurredAt)
        values.occurredAt = new Date(values.occurredAt).toISOString();
      await adminRequest(
        "/api/identity/mailbox-requests/" + detail.id + "/action",
        { action, revision: detail.revision, ...values },
      );
      setNotice("Atendimento atualizado.");
      await open(detail.id);
      resource.reload();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Panel title="Pedidos de caixa institucional">
      <p>
        Atendimento operacional separado do cadastro. Nenhuma ação cria caixa
        postal nem concede acesso ao ADTIS.
      </p>
      <Field label="Situação do pedido">
        <select
          className={inputClass}
          value={state}
          onChange={(e) => {
            setState(e.target.value);
            setCursor(null);
            setDetail(null);
          }}
        >
          <option value="">Todas</option>
          {mailboxStates.map((s) => (
            <option key={s} value={s}>
              {mailboxStateCopy(s).label}
            </option>
          ))}
        </select>
      </Field>
      <Notice {...resource} />
      <Notice error={error} />
      {notice && <p role="status">{notice}</p>}
      {resource.data?.items?.map((item: any) => (
        <article className="rounded border p-3" key={item.id}>
          <h4>{item.protocol}</h4>
          <p>{mailboxStateCopy(item.state).label}</p>
          <p>Registrado em {operationalDate(item.requestedAt)}</p>
          {item.possibleDuplicate && (
            <p>
              Possível repetição declarada. Cada pedido mantém seu próprio
              histórico.
            </p>
          )}
          <button type="button" onClick={() => void open(item.id)}>
            Examinar pedido
          </button>
        </article>
      ))}
      {resource.data && !resource.data.items?.length && (
        <p>Nenhum pedido encontrado.</p>
      )}
      {resource.data?.nextCursor && (
        <button
          type="button"
          onClick={() => setCursor(resource.data.nextCursor)}
        >
          Próxima página
        </button>
      )}
      {cursor && (
        <button type="button" onClick={() => setCursor(null)}>
          Voltar ao início
        </button>
      )}
      {detail && (
        <section className="space-y-3" aria-label="Detalhe do pedido">
          <h4 className="font-semibold">{detail.protocol}</h4>
          <Facts value={detail} />
          {canAdminAction(session, "account.review") &&
            actions.map(([action, title, fields]) => (
              <details key={action}>
                <summary>{title}</summary>
                <form
                  onSubmit={(e) => void act(e, action)}
                  className="grid gap-2 p-2"
                >
                  {fields.map((field: string) => (
                    <Field
                      key={field}
                      label={
                        field === "responsibleId"
                          ? "Responsável interno"
                          : (
                              {
                                message: "Mensagem pública ao solicitante",
                                publicMessage:
                                  "Mensagem pública ao solicitante",
                                internalNote: "Justificativa interna",
                                reference: "Referência do registro externo",
                                occurredAt: "Data da ocorrência externa",
                              } as any
                            )[field]
                      }
                    >
                      {field === "responsibleId" ? (
                        <select name={field} className={inputClass} required>
                          <option value="">Selecione</option>
                          {(detail.responsibles || []).map((p: any) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                        </select>
                      ) : field === "occurredAt" ? (
                        <input
                          type="datetime-local"
                          name={field}
                          className={inputClass}
                          required
                        />
                      ) : (
                        <textarea
                          className={inputClass}
                          name={field}
                          minLength={12}
                          maxLength={
                            field === "message"
                              ? 2000
                              : field === "reference"
                                ? 200
                                : action === "RECORD_EXTERNAL_REPORT" &&
                                    field === "internalNote"
                                  ? 1000
                                  : 500
                          }
                          required={
                            !(
                              action === "REQUEST_COMPLEMENT" &&
                              field === "internalNote"
                            )
                          }
                        />
                      )}
                    </Field>
                  ))}
                  <Field label="Confirme sua senha para esta ação">
                    <input
                      className={inputClass}
                      name="password"
                      type="password"
                      autoComplete="current-password"
                      required
                    />
                  </Field>
                  <button className={buttonClass} disabled={busy}>
                    {title}
                  </button>
                </form>
              </details>
            ))}
        </section>
      )}
    </Panel>
  );
}

export default function InstitutionalMailboxPage(props: AdminPageProps) {
  const [revision, setRevision] = useState(0);
  return (
    <AdminPage
      title="Caixas Institucionais"
      onRefresh={() => setRevision((n) => n + 1)}
    >
      <MailboxArea
        revision={revision}
        session={props.session}
        mailboxRequestId={props.mailboxRequestId}
      />
    </AdminPage>
  );
}
