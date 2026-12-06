import { useCallback, useEffect, useState } from "react";
import { Copy, ExternalLink, Trash2 } from "lucide-react";
import { useAdminFetch, AdminPage, type AdminPageProps } from "./shared";

export default function ClientPortalsPage(_props: AdminPageProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const analyticsFetch = useAdminFetch(setError);
  // Client Portals Builder state
  const [clientPortals, setClientPortals] = useState<any[]>([]);
  const [moduleCatalog, setModuleCatalog] = useState<any[]>([]);
  const [portalStartups, setPortalStartups] = useState<any[]>([]);
  const [editingPortalId, setEditingPortalId] = useState<string | null>(null);
  const [cpSlug, setCpSlug] = useState("");
  const [cpClientName, setCpClientName] = useState("");
  const [cpTitle, setCpTitle] = useState("");
  const [cpStartupId, setCpStartupId] = useState("");
  const [cpWelcome, setCpWelcome] = useState("");
  const [cpAccent, setCpAccent] = useState("#14574B");
  const [cpEmail, setCpEmail] = useState("");
  const [cpWhatsapp, setCpWhatsapp] = useState("");
  const [cpPublished, setCpPublished] = useState(true);
  const [cpAccessMode, setCpAccessMode] = useState<
    "PUBLIC" | "PIN" | "AUTHENTICATED"
  >("PUBLIC");
  const [cpAccessPin, setCpAccessPin] = useState("");
  const [cpModules, setCpModules] = useState<Record<string, boolean>>({
    journey: true,
    disec_score: true,
    sector_benchmark: true,
    action_plan: true,
    documents: true,
    meetings: true,
    opportunities: true,
    communications: true,
    export_report: true,
  });
  const [cpKpis, setCpKpis] = useState<
    Array<{ label: string; value: string; target: string; status: string }>
  >([
    {
      label: "Meta Maturidade",
      value: "4.0 / 5.0",
      target: "Trilha Converter",
      status: "meta",
    },
  ]);
  const [cpNotices, setCpNotices] = useState<
    Array<{ title: string; message: string; level: string }>
  >([
    {
      title: "Boas-vindas",
      message: "Acompanhe seus indicadores DISEC em tempo real.",
      level: "info",
    },
  ]);
  const [cpNotice, setCpNotice] = useState<string | null>(null);

  const loadClientPortals = useCallback(async () => {
    try {
      setError(null);
      setLoading(true);
      try {
        const [cpRes, stRes] = await Promise.all([
          analyticsFetch("/api/analytics/client-portals"),
          analyticsFetch("/api/analytics/evaluation/workbench"),
        ]);
        if (cpRes.ok) {
          const d = await cpRes.json();
          setClientPortals(Array.isArray(d.items) ? d.items : []);
          setModuleCatalog(
            Array.isArray(d.module_catalog) ? d.module_catalog : [],
          );
        }
        if (stRes.ok) {
          const s = await stRes.json();
          setPortalStartups(Array.isArray(s.startups) ? s.startups : []);
        }
      } finally {
        setLoading(false);
      }
    } catch (failure: any) {
      if (failure?.name !== "AbortError")
        setError(failure?.message || "Não foi possível concluir a operação.");
    }
  }, []);

  const resetPortalForm = () => {
    setEditingPortalId(null);
    setCpSlug("");
    setCpClientName("");
    setCpTitle("");
    setCpStartupId("");
    setCpWelcome("");
    setCpAccent("#14574B");
    setCpEmail("");
    setCpWhatsapp("");
    setCpPublished(true);
    setCpAccessMode("PUBLIC");
    setCpAccessPin("");
    setCpModules({
      journey: true,
      disec_score: true,
      sector_benchmark: true,
      action_plan: true,
      documents: true,
      meetings: true,
      opportunities: true,
      communications: true,
      export_report: true,
    });
    setCpKpis([
      {
        label: "Meta Maturidade",
        value: "4.0 / 5.0",
        target: "Trilha Converter",
        status: "meta",
      },
    ]);
    setCpNotices([
      {
        title: "Boas-vindas",
        message: "Acompanhe seus indicadores DISEC em tempo real.",
        level: "info",
      },
    ]);
  };

  const handleEditPortal = (portal: any) => {
    setEditingPortalId(portal.portal_id);
    setCpSlug(portal.slug || "");
    setCpClientName(portal.client_name || "");
    setCpTitle(portal.title || "");
    setCpStartupId(portal.startup_id || "");
    setCpWelcome(portal.welcome_message || "");
    setCpAccent(portal.accent_color || "#14574B");
    setCpEmail(portal.contact_email || "");
    setCpWhatsapp(portal.contact_whatsapp || "");
    setCpPublished(Boolean(portal.published));
    setCpAccessMode(portal.access_mode || "PUBLIC");
    setCpAccessPin("");
    if (portal.modules) setCpModules(portal.modules);
    setCpKpis(Array.isArray(portal.custom_kpis) ? portal.custom_kpis : []);
    setCpNotices(
      Array.isArray(portal.pinned_notices) ? portal.pinned_notices : [],
    );
    setCpNotice(`Editando painel "/cliente/${portal.slug}".`);
  };

  const handleSaveClientPortal = async (e: React.FormEvent) => {
    try {
      e.preventDefault();
      setCpNotice(null);
      const body = {
        slug: cpSlug.trim().toLowerCase(),
        startup_id: cpStartupId || null,
        client_name: cpClientName.trim(),
        title: cpTitle.trim(),
        welcome_message: cpWelcome.trim(),
        accent_color: cpAccent,
        contact_email: cpEmail.trim(),
        contact_whatsapp: cpWhatsapp.trim(),
        published: cpPublished,
        access_mode: cpAccessMode,
        ...(cpAccessPin.trim() ? { access_pin: cpAccessPin.trim() } : {}),
        modules: cpModules,
        custom_kpis: cpKpis.filter((k) => k.label.trim() && k.value.trim()),
        pinned_notices: cpNotices.filter(
          (n) => n.title.trim() && n.message.trim(),
        ),
      };
      const res = await analyticsFetch(
        editingPortalId
          ? `/api/analytics/client-portals/${encodeURIComponent(editingPortalId)}`
          : "/api/analytics/client-portals",
        {
          method: editingPortalId ? "PUT" : "POST",
          body: JSON.stringify(body),
        },
      );
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCpNotice(
          d?.message || "Não foi possível salvar o painel do cliente.",
        );
        return;
      }
      setCpNotice(
        `Painel "${d.portal?.title}" salvo em /cliente/${d.portal?.slug}.`,
      );
      resetPortalForm();
      await loadClientPortals();
    } catch (failure: any) {
      if (failure?.name !== "AbortError")
        setError(failure?.message || "Não foi possível concluir a operação.");
    }
  };

  const handleTogglePortalPublished = async (portal: any) => {
    try {
      setCpNotice(null);
      const res = await analyticsFetch(
        `/api/analytics/client-portals/${encodeURIComponent(portal.portal_id)}`,
        {
          method: "PUT",
          body: JSON.stringify({ published: !portal.published }),
        },
      );
      if (res.ok) {
        setCpNotice(
          `Painel "/cliente/${portal.slug}" ${!portal.published ? "publicado" : "pausado"}.`,
        );
        await loadClientPortals();
      }
    } catch (failure: any) {
      if (failure?.name !== "AbortError")
        setError(failure?.message || "Não foi possível concluir a operação.");
    }
  };

  const handleDeletePortal = async (portal: any) => {
    try {
      setCpNotice(null);
      const res = await analyticsFetch(
        `/api/analytics/client-portals/${encodeURIComponent(portal.portal_id)}`,
        {
          method: "DELETE",
        },
      );
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCpNotice(d?.message || "Não foi possível remover o painel.");
        return;
      }
      setCpNotice(`Painel "/cliente/${portal.slug}" removido.`);
      await loadClientPortals();
    } catch (failure: any) {
      if (failure?.name !== "AbortError")
        setError(failure?.message || "Não foi possível concluir a operação.");
    }
  };

  useEffect(() => {
    void loadClientPortals();
  }, [loadClientPortals]);
  return (
    <AdminPage
      title="Painéis de Clientes"
      loading={loading}
      error={error}
      onRefresh={() => void loadClientPortals()}
    >
      <div className="space-y-4 text-xs">
        {cpNotice && (
          <div className="bg-emerald-50 border border-emerald-200 text-[#0E3A34] rounded-lg px-4 py-2.5 font-medium">
            {cpNotice}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <form
            onSubmit={handleSaveClientPortal}
            className="lg:col-span-6 bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#0D2925]">
                {editingPortalId
                  ? "Editar Painel de Cliente"
                  : "Criar Novo Painel para Cliente"}
              </h3>
              {editingPortalId && (
                <button
                  type="button"
                  onClick={resetPortalForm}
                  className="px-2 py-1 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
                >
                  Cancelar edição
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="font-semibold">
                  Nome do Cliente / Organização
                </span>
                <input
                  required
                  value={cpClientName}
                  onChange={(e) => setCpClientName(e.target.value)}
                  placeholder="Ex: BioNova Saúde Digital"
                  className="w-full px-2.5 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
                />
              </label>
              <label className="space-y-1">
                <span className="font-semibold">
                  Slug da URL (/cliente/&lt;slug&gt;)
                </span>
                <input
                  required
                  disabled={Boolean(editingPortalId)}
                  value={cpSlug}
                  onChange={(e) => setCpSlug(e.target.value)}
                  placeholder="bionova-2026"
                  className="w-full px-2.5 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3] font-mono disabled:opacity-60"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
              <label className="md:col-span-2 space-y-1">
                <span className="font-semibold">Título Exibido no Painel</span>
                <input
                  required
                  value={cpTitle}
                  onChange={(e) => setCpTitle(e.target.value)}
                  placeholder="Portal Executivo · BioNova"
                  className="w-full px-2.5 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
                />
              </label>
              <label className="space-y-1">
                <span className="font-semibold">Cor de Destaque</span>
                <input
                  type="color"
                  value={cpAccent}
                  onChange={(e) => setCpAccent(e.target.value)}
                  className="w-full h-8 p-0.5 border border-[#E1EAE6] rounded bg-white"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
              <label className="space-y-1">
                <span className="font-semibold">
                  Vincular Startup (opcional)
                </span>
                <select
                  value={cpStartupId}
                  onChange={(e) => setCpStartupId(e.target.value)}
                  className="w-full px-2 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
                >
                  <option value="">Sem vínculo específico</option>
                  {portalStartups.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-semibold">E-mail de Atendimento</span>
                <input
                  type="email"
                  value={cpEmail}
                  onChange={(e) => setCpEmail(e.target.value)}
                  placeholder="consultor@adtis.gov.br"
                  className="w-full px-2.5 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
                />
              </label>
              <label className="space-y-1">
                <span className="font-semibold">WhatsApp Suporte</span>
                <input
                  value={cpWhatsapp}
                  onChange={(e) => setCpWhatsapp(e.target.value)}
                  placeholder="(85) 99999-0000"
                  className="w-full px-2.5 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="font-semibold">
                  Modo de Proteção do Painel
                </span>
                <select
                  aria-label="Modo de proteção do painel"
                  value={cpAccessMode}
                  onChange={(e) =>
                    setCpAccessMode(
                      e.target.value as "PUBLIC" | "PIN" | "AUTHENTICATED",
                    )
                  }
                  className="w-full px-2 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
                >
                  <option value="PUBLIC">Público (Link direto LGPD)</option>
                  <option value="PIN">
                    Protegido por Código PIN (4–24 caracteres)
                  </option>
                  <option value="AUTHENTICATED">
                    Exige Login no Portal Empresa
                  </option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-semibold">
                  {cpAccessMode === "PIN"
                    ? "Código PIN do Cliente"
                    : "Código PIN (opcional)"}
                </span>
                <input
                  type="password"
                  value={cpAccessPin}
                  onChange={(e) => setCpAccessPin(e.target.value)}
                  disabled={cpAccessMode !== "PIN"}
                  placeholder={
                    editingPortalId
                      ? "Deixe vazio para manter PIN atual"
                      : "Ex: 4829"
                  }
                  className="w-full px-2.5 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3] disabled:opacity-50"
                />
              </label>
            </div>

            <label className="block space-y-1">
              <span className="font-semibold">
                Mensagem de Boas-vindas / Orientação ao Cliente
              </span>
              <textarea
                rows={2}
                value={cpWelcome}
                onChange={(e) => setCpWelcome(e.target.value)}
                placeholder="Explique ao cliente como acompanhar evolução, documentos e metas..."
                className="w-full px-2.5 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
              />
            </label>

            <div className="space-y-2 border-t border-[#E1EAE6] pt-2">
              <div className="font-bold text-[#0D2925]">
                Blocos & Dados Disponibilizados ao Cliente (controle granular +
                LGPD)
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-1.5">
                {moduleCatalog.map((mod) => (
                  <label
                    key={mod.key}
                    className="border border-[#E1EAE6] rounded p-2 flex items-start gap-2 bg-[#F1F5F3]/50 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={cpModules[mod.key] !== false}
                      onChange={(e) =>
                        setCpModules((prev) => ({
                          ...prev,
                          [mod.key]: e.target.checked,
                        }))
                      }
                    />
                    <div>
                      <div className="font-semibold text-[#0D2925]">
                        {mod.label}
                      </div>
                      <div className="text-[11px] text-[#4A6560]">
                        {mod.description}
                      </div>
                    </div>
                  </label>
                ))}
              </div>
            </div>

            <div className="space-y-2 border-t border-[#E1EAE6] pt-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-[#0D2925]">
                  KPIs Customizados para o Cliente
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setCpKpis((prev) =>
                      prev.length < 6
                        ? [
                            ...prev,
                            {
                              label: "",
                              value: "",
                              target: "",
                              status: "info",
                            },
                          ]
                        : prev,
                    )
                  }
                  className="px-2 py-0.5 border border-[#14574B] text-[#14574B] rounded font-semibold"
                >
                  + KPI
                </button>
              </div>
              {cpKpis.map((kpi, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-12 gap-1.5 items-center"
                >
                  <input
                    value={kpi.label}
                    onChange={(e) =>
                      setCpKpis((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, label: e.target.value } : item,
                        ),
                      )
                    }
                    placeholder="Nome do indicador"
                    className="col-span-5 px-2 py-1 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
                  />
                  <input
                    value={kpi.value}
                    onChange={(e) =>
                      setCpKpis((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, value: e.target.value } : item,
                        ),
                      )
                    }
                    placeholder="Valor"
                    className="col-span-3 px-2 py-1 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
                  />
                  <input
                    value={kpi.target}
                    onChange={(e) =>
                      setCpKpis((prev) =>
                        prev.map((item, i) =>
                          i === idx
                            ? { ...item, target: e.target.value }
                            : item,
                        ),
                      )
                    }
                    placeholder="Meta"
                    className="col-span-3 px-2 py-1 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setCpKpis((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="col-span-1 text-red-700 font-bold"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>

            <label className="flex items-center gap-2 font-semibold text-[#0D2925]">
              <input
                type="checkbox"
                checked={cpPublished}
                onChange={(e) => setCpPublished(e.target.checked)}
              />
              <span>Painel publicado e acessível para o cliente</span>
            </label>

            <button
              type="submit"
              className="px-4 py-2 bg-[#14574B] text-white rounded font-semibold"
            >
              {editingPortalId
                ? "Atualizar Painel do Cliente"
                : "Criar Painel do Cliente"}
            </button>
          </form>

          <div className="lg:col-span-6 bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-3 h-fit">
            <h3 className="text-sm font-bold text-[#0D2925]">
              Painéis Configurados ({clientPortals.length})
            </h3>
            <div className="space-y-2.5">
              {clientPortals.map((p) => {
                const enabledCount = Object.values(p.modules || {}).filter(
                  Boolean,
                ).length;
                const url = `/cliente/${p.slug}`;
                return (
                  <div
                    key={p.portal_id}
                    className="border border-[#E1EAE6] rounded-lg p-3 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-bold text-[#0D2925]">
                          {p.title}
                        </div>
                        <div className="text-[#4A6560]">
                          Cliente: <strong>{p.client_name}</strong> · Rota:{" "}
                          <code className="font-mono">{url}</code>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded font-semibold bg-[#EEF3F1] text-[#0D2925]">
                          {p.access_mode === "PIN"
                            ? "PIN"
                            : p.access_mode === "AUTHENTICATED"
                              ? "LOGIN"
                              : "PÚBLICO"}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded font-semibold ${
                            p.published
                              ? "bg-emerald-100 text-emerald-900"
                              : "bg-gray-100 text-gray-700"
                          }`}
                        >
                          {p.published ? "PUBLICADO" : "PAUSADO"}
                        </span>
                      </div>
                    </div>
                    <div className="text-[#4A6560]">
                      {enabledCount}/9 módulos ativos ·{" "}
                      {Array.isArray(p.custom_kpis) ? p.custom_kpis.length : 0}{" "}
                      KPI(s) ·{" "}
                      {Array.isArray(p.pinned_notices)
                        ? p.pinned_notices.length
                        : 0}{" "}
                      aviso(s)
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <a
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1 bg-[#14574B] text-white rounded font-semibold inline-flex items-center gap-1"
                      >
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        <span>Abrir Painel</span>
                      </a>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            if (!navigator.clipboard)
                              throw new Error(
                                "Área de transferência indisponível.",
                              );
                            await navigator.clipboard.writeText(
                              `${window.location.origin}${url}`,
                            );
                            setCpNotice(
                              `Link copiado: ${window.location.origin}${url}`,
                            );
                          } catch {
                            setCpNotice(
                              "Não foi possível copiar o link. Abra o painel para copiar a URL.",
                            );
                          }
                        }}
                        className="px-2.5 py-1 border border-[#E1EAE6] rounded bg-[#F1F5F3] inline-flex items-center gap-1"
                      >
                        <Copy className="w-3 h-3" aria-hidden="true" />
                        <span>Copiar Link</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleEditPortal(p)}
                        className="px-2.5 py-1 border border-[#E1EAE6] rounded bg-white"
                      >
                        Editar
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleTogglePortalPublished(p)}
                        className="px-2.5 py-1 border border-[#E1EAE6] rounded bg-white"
                      >
                        {p.published ? "Pausar" : "Publicar"}
                      </button>
                      {p.slug !== "padrao-adtis" && (
                        <button
                          type="button"
                          onClick={() => void handleDeletePortal(p)}
                          className="px-2.5 py-1 border border-red-200 text-red-800 rounded inline-flex items-center gap-1"
                        >
                          <Trash2 className="w-3 h-3" aria-hidden="true" />
                          <span>Excluir</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </AdminPage>
  );
}
