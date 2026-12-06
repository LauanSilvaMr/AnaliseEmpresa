import { useCallback, useEffect, useState } from "react";

import {
  useAdminFetch,
  operationalDate,
  AdminPage,
  type AdminPageProps,
} from "./shared";

export default function WebhooksPage(_props: AdminPageProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const analyticsFetch = useAdminFetch(setError);
  // Webhooks state
  const [webhooksList, setWebhooksList] = useState<any[]>([]);
  const [deliveriesList, setDeliveriesList] = useState<any[]>([]);
  const [whName, setWhName] = useState("");
  const [whUrl, setWhUrl] = useState("");
  const [whEvents, setWhEvents] = useState(
    "diagnostic_completed, approval_decided",
  );
  const [whNotice, setWhNotice] = useState<string | null>(null);

  const loadWebhooks = useCallback(async () => {
    try {
      setError(null);
      setLoading(true);
      try {
        const [wRes, dRes] = await Promise.all([
          analyticsFetch("/api/analytics/webhooks"),
          analyticsFetch("/api/analytics/webhooks/deliveries?limit=25"),
        ]);
        if (wRes.ok) setWebhooksList((await wRes.json()).items || []);
        if (dRes.ok) setDeliveriesList((await dRes.json()).items || []);
      } finally {
        setLoading(false);
      }
    } catch (failure: any) {
      if (failure?.name !== "AbortError")
        setError(failure?.message || "Não foi possível concluir a operação.");
    }
  }, []);

  const handleCreateWebhook = async (e: React.FormEvent) => {
    try {
      e.preventDefault();
      setWhNotice(null);
      const res = await analyticsFetch("/api/analytics/webhooks", {
        method: "POST",
        body: JSON.stringify({
          name: whName.trim(),
          targetUrl: whUrl.trim(),
          events: whEvents
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        setWhNotice(d?.message || "Não foi possível criar webhook.");
        return;
      }
      setWhName("");
      setWhUrl("");
      setWhNotice(
        "Webhook criado. A credencial de assinatura é protegida pelo servidor.",
      );
      await loadWebhooks();
    } catch (failure: any) {
      if (failure?.name !== "AbortError")
        setError(failure?.message || "Não foi possível concluir a operação.");
    }
  };

  useEffect(() => {
    void loadWebhooks();
  }, [loadWebhooks]);
  return (
    <AdminPage
      title="Webhooks — HMAC"
      loading={loading}
      error={error}
      onRefresh={() => void loadWebhooks()}
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
        <form
          onSubmit={handleCreateWebhook}
          className="lg:col-span-5 bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-3"
        >
          <h3 className="text-sm font-bold text-[#0D2925]">
            Novo Webhook de Saída (HMAC-SHA256)
          </h3>
          <label className="block space-y-1">
            <span className="font-semibold text-[#4A6560]">Nome</span>
            <input
              value={whName}
              onChange={(e) => setWhName(e.target.value)}
              placeholder="Ex.: Integração CRM n8n"
              className="w-full px-2.5 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
            />
          </label>
          <label className="block space-y-1">
            <span className="font-semibold text-[#4A6560]">
              URL de destino (HTTPS em produção)
            </span>
            <input
              value={whUrl}
              onChange={(e) => setWhUrl(e.target.value)}
              placeholder="https://hooks.suaempresa.com.br/adtis"
              className="w-full px-2.5 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
            />
          </label>
          <label className="block space-y-1">
            <span className="font-semibold text-[#4A6560]">
              Eventos (vírgula)
            </span>
            <input
              value={whEvents}
              onChange={(e) => setWhEvents(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
            />
          </label>
          {whNotice && (
            <div className="p-2 rounded bg-[#F1F5F3] text-[#14574B] font-medium break-all">
              {whNotice}
            </div>
          )}
          <button
            type="submit"
            className="px-3 py-1.5 bg-[#14574B] text-white rounded font-semibold"
          >
            Cadastrar Webhook
          </button>
        </form>

        <div className="lg:col-span-7 bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-3">
          <h3 className="text-sm font-bold text-[#0D2925]">
            Webhooks Configurados ({webhooksList.length})
          </h3>
          {webhooksList.length === 0 ? (
            <p className="text-[#4A6560]">Nenhum webhook cadastrado ainda.</p>
          ) : (
            <div className="space-y-2">
              {webhooksList.map((w) => (
                <div
                  key={w.webhook_id}
                  className="border border-[#E1EAE6] rounded p-2.5 flex flex-wrap items-center justify-between gap-2"
                >
                  <div>
                    <div className="font-semibold">
                      {w.name} · {w.active ? "ATIVO" : "PAUSADO"}
                    </div>
                    <div className="text-[#4A6560] break-all">
                      {w.target_url} · Segredo {w.signing_secret_preview}
                    </div>
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await analyticsFetch(
                            `/api/analytics/webhooks/${w.webhook_id}/test`,
                            { method: "POST" },
                          );
                          await loadWebhooks();
                        } catch (failure: any) {
                          if (failure?.name !== "AbortError")
                            setError(
                              failure?.message ||
                                "Não foi possível concluir a operação.",
                            );
                        }
                      }}
                      className="px-2 py-1 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
                    >
                      Testar disparo
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await analyticsFetch(
                            `/api/analytics/webhooks/${w.webhook_id}`,
                            {
                              method: "PUT",
                              body: JSON.stringify({ active: !w.active }),
                            },
                          );
                          await loadWebhooks();
                        } catch (failure: any) {
                          if (failure?.name !== "AbortError")
                            setError(
                              failure?.message ||
                                "Não foi possível concluir a operação.",
                            );
                        }
                      }}
                      className="px-2 py-1 border border-[#E1EAE6] rounded bg-white"
                    >
                      {w.active ? "Pausar" : "Ativar"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
          <h4 className="font-bold text-[#0D2925] pt-2">
            Últimas Entregas ({deliveriesList.length})
          </h4>
          <div className="space-y-1 max-h-48 overflow-y-auto">
            {deliveriesList.map((d) => (
              <div
                key={d.delivery_id}
                className="flex justify-between bg-[#F1F5F3] px-2 py-1 rounded"
              >
                <span>
                  {d.event_type} ·{" "}
                  {d.success
                    ? `OK (${d.status_code})`
                    : `Falha (${d.error_message || d.status_code})`}
                </span>
                <span className="font-mono">
                  {operationalDate(d.delivered_at)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </AdminPage>
  );
}
