import { useCallback, useEffect, useState } from "react";
import { Send } from "lucide-react";
import {
  useAdminFetch,
  operationalDate,
  diagnosticJson,
  AdminPage,
  type AdminPageProps,
} from "./shared";

export default function EmailDeliveryPage(_props: AdminPageProps) {
  const [loading, setLoading] = useState(false);
  const [retryingEmails, setRetryingEmails] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const analyticsFetch = useAdminFetch(setError);
  // Email Center state
  const [emailOverview, setEmailOverview] = useState<any>(null);
  const [emailBrand, setEmailBrand] = useState("ADTIS");
  const [emailSupport, setEmailSupport] = useState("");
  const [emailReplyTo, setEmailReplyTo] = useState("");
  const [emailFooter, setEmailFooter] = useState(
    "Mensagem institucional automática · ADTIS",
  );
  const [emailProviderMode, setEmailProviderMode] = useState("auto");
  const [emailTemplates, setEmailTemplates] = useState<any[]>([]);
  const [selectedTplKey, setSelectedTplKey] = useState("INVITE");
  const [tplSubject, setTplSubject] = useState("");
  const [tplHeading, setTplHeading] = useState("");
  const [tplBody, setTplBody] = useState("");
  const [tplCta, setTplCta] = useState("");
  const [emailTestTo, setEmailTestTo] = useState("");

  const [emailPreview, setEmailPreview] = useState<{
    subject: string;
    html: string;
    text: string;
  } | null>(null);
  const [emailLogs, setEmailLogs] = useState<any[]>([]);
  const [emailNotice, setEmailNotice] = useState<string | null>(null);

  const syncTemplateDraft = useCallback((list: any[], key: string) => {
    const found = list.find((t) => t.template_key === key) || list[0];
    if (!found) return;
    setSelectedTplKey(found.template_key);
    setTplSubject(found.subject || "");
    setTplHeading(found.heading || "");
    setTplBody(found.body_intro || "");
    setTplCta(found.cta_label || "");
  }, []);

  const loadEmailCenter = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      try {
        const res = await analyticsFetch("/api/analytics/email/overview");
        if (!res.ok) {
          setError("Não foi possível consultar a Central de E-mail.");
          return;
        }
        const d = await res.json();
        setEmailOverview(d);
        if (d.settings) {
          setEmailBrand(d.settings.brand_name || "ADTIS");
          setEmailSupport(d.settings.support_email || "");
          setEmailReplyTo(d.settings.reply_to_email || "");
          setEmailFooter(d.settings.default_footer || "");
          setEmailProviderMode(d.settings.provider_mode || "auto");
        }
        const tpls = Array.isArray(d.templates) ? d.templates : [];
        setEmailTemplates(tpls);
        syncTemplateDraft(tpls, selectedTplKey);
        setEmailLogs(Array.isArray(d.logs) ? d.logs : []);
      } finally {
        setLoading(false);
      }
    } catch (failure: any) {
      if (failure?.name !== "AbortError")
        setError(failure?.message || "Não foi possível concluir a operação.");
    }
  }, [selectedTplKey, syncTemplateDraft]);

  const handleSaveEmailSettings = async (e: React.FormEvent) => {
    try {
      e.preventDefault();
      setEmailNotice(null);
      const res = await analyticsFetch("/api/analytics/email/settings", {
        method: "PUT",
        body: JSON.stringify({
          brand_name: emailBrand,
          support_email: emailSupport,
          reply_to_email: emailReplyTo,
          default_footer: emailFooter,
          provider_mode: emailProviderMode,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        setEmailNotice(
          d?.message || "Não foi possível salvar configurações de e-mail.",
        );
        return;
      }
      setEmailNotice("Identidade e política de e-mail salvas no PostgreSQL.");
      await loadEmailCenter();
    } catch (failure: any) {
      if (failure?.name !== "AbortError")
        setError(failure?.message || "Não foi possível concluir a operação.");
    }
  };

  const handleSaveTemplate = async (e: React.FormEvent) => {
    try {
      e.preventDefault();
      setEmailNotice(null);
      const res = await analyticsFetch(
        `/api/analytics/email/templates/${encodeURIComponent(selectedTplKey)}`,
        {
          method: "PUT",
          body: JSON.stringify({
            subject: tplSubject,
            heading: tplHeading,
            body_intro: tplBody,
            cta_label: tplCta,
          }),
        },
      );
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        setEmailNotice(d?.message || "Não foi possível salvar o template.");
        return;
      }
      setEmailNotice(`Template "${selectedTplKey}" atualizado no PostgreSQL.`);
      await loadEmailCenter();
    } catch (failure: any) {
      if (failure?.name !== "AbortError")
        setError(failure?.message || "Não foi possível concluir a operação.");
    }
  };

  const handleRunEmailTest = async (previewOnly: boolean) => {
    try {
      setEmailNotice(null);
      const res = await analyticsFetch("/api/analytics/email/test-send", {
        method: "POST",
        body: JSON.stringify({
          to: emailTestTo.trim() || "homologacao@adtis.local",
          templateKey: selectedTplKey,
          previewOnly,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (d?.preview) setEmailPreview(d.preview);
      if (!res.ok) {
        setEmailNotice(d?.message || "Falha no envio de teste.");
        await loadEmailCenter();
        return;
      }
      setEmailNotice(
        previewOnly
          ? "Pré-visualização renderizada abaixo."
          : d?.message || "Teste processado.",
      );
      if (!previewOnly) await loadEmailCenter();
    } catch (failure: any) {
      if (failure?.name !== "AbortError")
        setError(failure?.message || "Não foi possível concluir a operação.");
    }
  };

  const handleRetryFailedEmails = async () => {
    try {
      setEmailNotice(null);
      setRetryingEmails(true);
      try {
        const res = await analyticsFetch("/api/analytics/email/retry-failed", {
          method: "POST",
          body: JSON.stringify({}),
        });
        const d = await res.json().catch(() => ({}));
        if (!res.ok) {
          setEmailNotice(
            d?.message || "Não foi possível reprocessar as falhas.",
          );
          return;
        }
        setEmailNotice(
          d.retried === 0
            ? "Nenhum envio com status FAILED para reprocessar."
            : `Reprocessamento concluído: ${d.succeeded}/${d.retried} reenviado(s).`,
        );
        await loadEmailCenter();
      } finally {
        setRetryingEmails(false);
      }
    } catch (failure: any) {
      if (failure?.name !== "AbortError")
        setError(failure?.message || "Não foi possível concluir a operação.");
    }
  };

  useEffect(() => {
    void loadEmailCenter();
  }, [loadEmailCenter]);
  return (
    <AdminPage
      title="E-mails e Entregas"
      loading={loading}
      error={error}
      onRefresh={() => void loadEmailCenter()}
    >
      <div className="space-y-4 text-xs">
        {/* Status cards */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div className="bg-white border border-[#E1EAE6] rounded-lg p-3">
            <div className="text-[#4A6560]">Provedor Selecionado</div>
            <div className="text-sm font-bold text-[#0D2925] mt-1">
              {emailOverview?.integration?.provider ||
                emailOverview?.provider ||
                "Não informado"}
            </div>
            <div className="text-[11px] text-[#4A6560] mt-0.5">
              Modo banco: <span className="font-mono">{emailProviderMode}</span>
            </div>
          </div>
          <div className="bg-white border border-[#E1EAE6] rounded-lg p-3">
            <div className="text-[#4A6560]">Status de Configuração</div>
            <div className="text-sm font-bold mt-1">
              <span
                className={
                  emailOverview?.integration?.status === "CONFIG_PRESENT"
                    ? "text-emerald-700"
                    : "text-amber-700"
                }
              >
                {emailOverview?.integration?.status || "VERIFICANDO"}
              </span>
            </div>
            <div className="text-[11px] text-[#4A6560] mt-0.5">
              {emailOverview?.integration?.status === "CONFIG_PRESENT"
                ? "Credenciais completas detectadas"
                : "Use Sandbox/Homologação local ou configure .env"}
            </div>
          </div>
          <div className="bg-white border border-[#E1EAE6] rounded-lg p-3">
            <div className="text-[#4A6560]">Worker de Entrega</div>
            <div className="text-sm font-bold mt-1">
              <span
                className={
                  emailOverview?.delivery?.online
                    ? "text-emerald-700"
                    : "text-amber-700"
                }
              >
                {emailOverview?.delivery?.online
                  ? `ATIVO (${emailOverview?.delivery?.provider || emailOverview?.provider || "resend"})`
                  : emailOverview?.delivery
                    ? `STANDBY / PARADO (${emailOverview?.delivery?.provider || "worker"})`
                    : "Sem leitura v2 da fila"}
              </span>
            </div>
            <div className="text-[11px] text-[#4A6560] mt-0.5">
              Pendentes: {emailOverview?.delivery?.pending ?? "—"} ·
              Retentativas: {emailOverview?.delivery?.retrying ?? "—"} · Falhas
              8x: {emailOverview?.delivery?.failed ?? "—"}
            </div>
            {emailOverview?.delivery?.lastCheckAt && (
              <div className="text-[10px] text-[#4A6560] mt-0.5 font-mono">
                Heartbeat: {operationalDate(emailOverview.delivery.lastCheckAt)}
              </div>
            )}
          </div>
          <div className="bg-white border border-[#E1EAE6] rounded-lg p-3">
            <div className="text-[#4A6560]">
              Resend · Aceites / Entregas / Webhooks
            </div>
            <div className="text-sm font-bold text-[#0D2925] mt-1">
              {emailOverview?.delivery?.resendReceipts?.accepted ?? "—"} aceites
              · {emailOverview?.delivery?.resendReceipts?.delivered ?? "—"}{" "}
              entregues
            </div>
            <div className="text-[11px] text-[#4A6560] mt-0.5">
              Bounced: {emailOverview?.delivery?.resendReceipts?.bounced ?? "—"}{" "}
              · Falha prov.:{" "}
              {emailOverview?.delivery?.resendReceipts?.providerFailed ?? "—"} ·
              Webhooks 30d:{" "}
              {emailOverview?.delivery?.webhookHistory?.applied ?? "—"} aplic. /{" "}
              {emailOverview?.delivery?.webhookHistory?.pending ?? "—"} pend.
            </div>
          </div>
        </div>

        {Array.isArray(emailOverview?.delivery?.diagnostics) &&
          emailOverview.delivery.diagnostics.length > 0 && (
            <div className="bg-white border border-[#E1EAE6] rounded-lg p-3 space-y-1.5">
              <div className="font-bold text-[#0D2925]">
                Diagnóstico de Falhas na Fila PostgreSQL (30 dias)
              </div>
              <div className="flex flex-wrap gap-2">
                {emailOverview.delivery.diagnostics.map((d: any) => (
                  <span
                    key={d.category}
                    className={`px-2 py-1 rounded border font-mono text-[11px] ${
                      d.transient
                        ? "bg-amber-50 border-amber-200 text-amber-900"
                        : "bg-red-50 border-red-200 text-red-900"
                    }`}
                  >
                    {d.category}: {d.count}x{" "}
                    {d.transient ? "(retentável)" : "(definitiva)"} ·{" "}
                    {operationalDate(d.lastOccurredAt)}
                  </span>
                ))}
              </div>
            </div>
          )}

        {emailNotice && (
          <div className="bg-emerald-50 border border-emerald-200 text-[#0E3A34] rounded-lg px-4 py-2.5 font-medium">
            {emailNotice}
          </div>
        )}

        {/* Identidade + Templates */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <form
            onSubmit={handleSaveEmailSettings}
            className="lg:col-span-5 bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-2.5"
          >
            <h3 className="text-sm font-bold text-[#0D2925]">
              Identidade & Política de E-mail
            </h3>
            <label className="block space-y-1">
              <span className="font-semibold">Nome da marca nos e-mails</span>
              <input
                value={emailBrand}
                onChange={(e) => setEmailBrand(e.target.value)}
                required
                className="w-full px-2.5 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-semibold">E-mail de suporte / contato</span>
              <input
                type="email"
                value={emailSupport}
                onChange={(e) => setEmailSupport(e.target.value)}
                placeholder="suporte@instituicao.gov.br"
                className="w-full px-2.5 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-semibold">Reply-To</span>
              <input
                type="email"
                value={emailReplyTo}
                onChange={(e) => setEmailReplyTo(e.target.value)}
                placeholder="nao-responder@instituicao.gov.br"
                className="w-full px-2.5 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-semibold">Rodapé padrão</span>
              <input
                value={emailFooter}
                onChange={(e) => setEmailFooter(e.target.value)}
                required
                className="w-full px-2.5 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-semibold">Modo de entrega de teste</span>
              <select
                value={emailProviderMode}
                onChange={(e) => setEmailProviderMode(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
              >
                <option value="auto">
                  Automático (usa provedor do ambiente ou sandbox local)
                </option>
                <option value="sandbox_log">
                  Caixa de Homologação Local (sem envio externo)
                </option>
                <option value="smtp">SMTP Institucional</option>
                <option value="resend">Resend HTTPS</option>
                <option value="brevo">Brevo HTTPS</option>
              </select>
            </label>
            <button
              type="submit"
              className="px-3 py-1.5 bg-[#14574B] text-white rounded font-semibold"
            >
              Salvar Política de E-mail
            </button>

            {emailOverview?.integration?.preflight && (
              <div className="pt-2 border-t border-[#E1EAE6] space-y-1">
                <div className="font-semibold text-[#0D2925]">
                  Checklist Preflight (.env)
                </div>
                <pre className="bg-[#F1F5F3] border border-[#E1EAE6] rounded p-2 overflow-x-auto max-h-40 text-[11px]">
                  {diagnosticJson(emailOverview.integration.preflight)}
                </pre>
              </div>
            )}
          </form>

          <div className="lg:col-span-7 bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#0D2925]">
                Editor de Templates & Envio de Teste
              </h3>
              <select
                value={selectedTplKey}
                onChange={(e) =>
                  syncTemplateDraft(emailTemplates, e.target.value)
                }
                className="px-2.5 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3] font-semibold"
              >
                {emailTemplates.map((t) => (
                  <option key={t.template_key} value={t.template_key}>
                    {t.template_key} · {t.name}
                  </option>
                ))}
              </select>
            </div>

            <form onSubmit={handleSaveTemplate} className="space-y-2">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="font-semibold">Assunto do E-mail</span>
                  <input
                    value={tplSubject}
                    onChange={(e) => setTplSubject(e.target.value)}
                    required
                    className="w-full px-2.5 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold">Título do Cabeçalho</span>
                  <input
                    value={tplHeading}
                    onChange={(e) => setTplHeading(e.target.value)}
                    required
                    className="w-full px-2.5 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
                  />
                </label>
              </div>
              <label className="block space-y-1">
                <span className="font-semibold">Texto Principal</span>
                <textarea
                  rows={3}
                  value={tplBody}
                  onChange={(e) => setTplBody(e.target.value)}
                  required
                  className="w-full px-2.5 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
                />
              </label>
              <div className="flex flex-wrap items-end justify-between gap-2">
                <label className="space-y-1 flex-1 min-w-[180px]">
                  <span className="font-semibold">Rótulo do Botão (CTA)</span>
                  <input
                    value={tplCta}
                    onChange={(e) => setTplCta(e.target.value)}
                    required
                    className="w-full px-2.5 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
                  />
                </label>
                <button
                  type="submit"
                  className="px-3 py-1.5 bg-[#14574B] text-white rounded font-semibold"
                >
                  Salvar Template
                </button>
              </div>
            </form>

            <div className="pt-3 border-t border-[#E1EAE6] space-y-2">
              <div className="font-semibold text-[#0D2925]">
                Pré-visualizar ou Disparar Teste Real / Homologação
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="email"
                  value={emailTestTo}
                  onChange={(e) => setEmailTestTo(e.target.value)}
                  placeholder="destinatario@empresa.com.br"
                  className="flex-1 min-w-[200px] px-2.5 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
                />
                <button
                  type="button"
                  onClick={() => void handleRunEmailTest(true)}
                  className="px-3 py-1.5 border border-[#14574B] text-[#14574B] rounded font-semibold"
                >
                  Pré-visualizar HTML
                </button>
                <button
                  type="button"
                  onClick={() => void handleRunEmailTest(false)}
                  className="px-3 py-1.5 bg-[#14574B] text-white rounded font-semibold inline-flex items-center gap-1"
                >
                  <Send className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Enviar Teste</span>
                </button>
              </div>
            </div>

            {emailPreview && (
              <div className="border border-[#E1EAE6] rounded overflow-hidden">
                <div className="bg-[#F1F5F3] px-3 py-1.5 border-b border-[#E1EAE6] font-semibold">
                  Prévia: {emailPreview.subject}
                </div>
                <iframe
                  title="Pré-visualização de e-mail transacional"
                  sandbox=""
                  srcDoc={emailPreview.html}
                  className="w-full h-72 border-0 bg-white"
                />
              </div>
            )}
          </div>
        </div>

        {/* Logs de envio / caixa local */}
        <div className="bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#0D2925]">
              Histórico de Envios & Caixa de Homologação Local (
              {emailLogs.length})
            </h3>
            <button
              type="button"
              disabled={retryingEmails}
              onClick={() => void handleRetryFailedEmails()}
              className="px-2.5 py-1 border border-[#14574B] text-[#14574B] rounded font-semibold hover:bg-[#EEF3F1] disabled:opacity-50"
            >
              {retryingEmails ? "Reprocessando..." : "Reprocessar Falhas"}
            </button>
          </div>
          {emailLogs.length === 0 ? (
            <p className="text-[#4A6560]">
              Nenhum envio ou captura de teste registrado ainda.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-[#E1EAE6] text-left text-[#4A6560]">
                    <th className="py-1.5">Data</th>
                    <th className="py-1.5">Destinatário</th>
                    <th className="py-1.5">Template</th>
                    <th className="py-1.5">Provedor</th>
                    <th className="py-1.5">Status</th>
                    <th className="py-1.5">Detalhe</th>
                  </tr>
                </thead>
                <tbody>
                  {emailLogs.map((l) => (
                    <tr key={l.id} className="border-b border-[#F1F5F3]">
                      <td className="py-1.5 font-mono text-[11px]">
                        {operationalDate(l.created_at)}
                      </td>
                      <td className="py-1.5 font-semibold">
                        {l.recipient_email}
                      </td>
                      <td className="py-1.5 font-mono">{l.template_key}</td>
                      <td className="py-1.5">{l.provider}</td>
                      <td className="py-1.5">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[11px] font-semibold ${
                            l.status === "SENT"
                              ? "bg-emerald-100 text-emerald-900"
                              : l.status === "FAILED"
                                ? "bg-red-100 text-red-900"
                                : "bg-amber-100 text-amber-900"
                          }`}
                        >
                          {l.status === "SENT"
                            ? l.error_message?.includes("ACCEPTED_BY_PROVIDER")
                              ? "ACEITO PELO PROVEDOR"
                              : "SUBMETIDO"
                            : l.status}
                        </span>
                      </td>
                      <td className="py-1.5 text-[#4A6560]">
                        {l.error_message || l.subject}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </AdminPage>
  );
}
