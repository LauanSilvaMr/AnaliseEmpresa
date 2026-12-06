import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, XCircle } from "lucide-react";
import { useAdminFetch, AdminPage, type AdminPageProps } from "./shared";

export default function ApprovalsPage(_props: AdminPageProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const analyticsFetch = useAdminFetch(setError);
  // Maker-Checker approvals state
  const [approvalsList, setApprovalsList] = useState<any[]>([]);
  const [appActionType, setAppActionType] = useState(
    "INTEGRATION_SECRET_ROTATION",
  );
  const [appResourceRef, setAppResourceRef] = useState("resend-production-key");
  const [appReason, setAppReason] = useState("");
  const [appNotice, setAppNotice] = useState<string | null>(null);

  const loadApprovals = useCallback(async () => {
    try {
      setError(null);
      setLoading(true);
      try {
        const res = await analyticsFetch("/api/analytics/approvals");
        if (res.ok) setApprovalsList((await res.json()).items || []);
      } finally {
        setLoading(false);
      }
    } catch (failure: any) {
      if (failure?.name !== "AbortError")
        setError(failure?.message || "Não foi possível concluir a operação.");
    }
  }, []);

  const handleCreateApproval = async (e: React.FormEvent) => {
    try {
      e.preventDefault();
      setAppNotice(null);
      const res = await analyticsFetch("/api/analytics/approvals", {
        method: "POST",
        body: JSON.stringify({
          actionType: appActionType,
          resourceRef: appResourceRef,
          reason: appReason,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAppNotice(d?.message || "Não foi possível registrar solicitação.");
        return;
      }
      setAppReason("");
      setAppNotice(
        "Solicitação Maker-Checker criada. Um segundo Superadmin/Admin deve decidir.",
      );
      await loadApprovals();
    } catch (failure: any) {
      if (failure?.name !== "AbortError")
        setError(failure?.message || "Não foi possível concluir a operação.");
    }
  };

  const handleDecideApproval = async (
    requestId: string,
    status: "APPROVED" | "REJECTED",
  ) => {
    try {
      setAppNotice(null);
      const res = await analyticsFetch(
        `/api/analytics/approvals/${encodeURIComponent(requestId)}/decide`,
        {
          method: "POST",
          body: JSON.stringify({ status }),
        },
      );
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAppNotice(d?.message || "Decisão bloqueada.");
        return;
      }
      await loadApprovals();
    } catch (failure: any) {
      if (failure?.name !== "AbortError")
        setError(failure?.message || "Não foi possível concluir a operação.");
    }
  };

  useEffect(() => {
    void loadApprovals();
  }, [loadApprovals]);
  return (
    <AdminPage
      title="Aprovações — Maker-Checker"
      loading={loading}
      error={error}
      onRefresh={() => void loadApprovals()}
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
        <form
          onSubmit={handleCreateApproval}
          className="lg:col-span-5 bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-3"
        >
          <h3 className="text-sm font-bold text-[#0D2925]">
            Nova Solicitação Maker-Checker (Dupla Aprovação)
          </h3>
          <label className="block space-y-1">
            <span className="font-semibold text-[#4A6560]">
              Tipo de ação crítica
            </span>
            <select
              value={appActionType}
              onChange={(e) => setAppActionType(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
            >
              <option value="INTEGRATION_SECRET_ROTATION">
                Troca de credencial de integração
              </option>
              <option value="ADMIN_ROLE_ESCALATION">
                Concessão de perfil administrativo
              </option>
              <option value="MASS_LGPD_EXPORT">
                Exportação em massa de dados
              </option>
            </select>
          </label>
          <label className="block space-y-1">
            <span className="font-semibold text-[#4A6560]">Recurso alvo</span>
            <input
              value={appResourceRef}
              onChange={(e) => setAppResourceRef(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
            />
          </label>
          <label className="block space-y-1">
            <span className="font-semibold text-[#4A6560]">Justificativa</span>
            <textarea
              rows={2}
              value={appReason}
              onChange={(e) => setAppReason(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
            />
          </label>
          {appNotice && (
            <div className="p-2 rounded bg-[#F1F5F3] text-[#0D2925] font-medium">
              {appNotice}
            </div>
          )}
          <button
            type="submit"
            className="px-3 py-1.5 bg-[#14574B] text-white rounded font-semibold"
          >
            Registrar Solicitação
          </button>
        </form>

        <div className="lg:col-span-7 bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-2">
          <h3 className="text-sm font-bold text-[#0D2925]">
            Fila de Dupla Aprovação ({approvalsList.length})
          </h3>
          {approvalsList.length === 0 ? (
            <p className="text-[#4A6560]">
              Nenhuma solicitação Maker-Checker registrada.
            </p>
          ) : (
            approvalsList.map((a) => (
              <div
                key={a.request_id}
                className="border border-[#E1EAE6] rounded p-2.5 flex flex-wrap items-center justify-between gap-2"
              >
                <div>
                  <div className="font-semibold">
                    {a.action_type} · {a.resource_ref}
                  </div>
                  <div className="text-[#4A6560]">
                    Solicitante: {a.requested_by} · Status:{" "}
                    <strong>{a.status}</strong>
                    {a.decided_by ? ` · Decidido por: ${a.decided_by}` : ""}
                  </div>
                </div>
                {a.status === "PENDING" && (
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        void handleDecideApproval(a.request_id, "APPROVED")
                      }
                      className="px-2 py-1 bg-[#14574B] text-white rounded inline-flex items-center gap-1"
                    >
                      <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                      <span>Aprovar</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void handleDecideApproval(a.request_id, "REJECTED")
                      }
                      className="px-2 py-1 border border-red-300 text-red-800 rounded inline-flex items-center gap-1"
                    >
                      <XCircle className="w-3 h-3" aria-hidden="true" />
                      <span>Rejeitar</span>
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </AdminPage>
  );
}
