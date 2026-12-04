import { parseAdminHash } from '../utils/admin-deep-link.mjs';
import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  BookOpenCheck,
  Building2,
  CheckCircle2,
  Clock3,
  Copy,
  Database,
  ExternalLink,
  FileSpreadsheet,
  Inbox,
  LayoutGrid,
  Mail,
  Play,
  Plug,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Timer,
  Trash2,
  Upload,
  Webhook,
  XCircle,
} from 'lucide-react';
import { NativeAdminArea } from './NativeAdminAreas';
import { analyticsFetch } from '../utils/apiClient';

type AdminSubTab =
  | 'methods'
  | 'audit'
  | 'health'
  | 'integrations'
  | 'caixas'
  | 'institution'
  | 'reports'
  | 'filho'
  | 'client_portals'
  | 'email_center'
  | 'scheduler'
  | 'sla_benchmark'
  | 'webhooks'
  | 'bulk_import'
  | 'approvals'
  | 'inspect';

const EMBEDDED_AREAS: Record<
  'methods' | 'audit' | 'health' | 'integrations' | 'caixas' | 'institution' | 'reports' | 'filho',
  { label: string; area: string; icon: typeof BookOpenCheck }
> = {
  methods: { label: 'Metodologia DISEC', area: 'methods', icon: BookOpenCheck },
  audit: { label: 'Auditoria & Segurança', area: 'audit', icon: ShieldCheck },
  health: { label: 'Diagnóstico & Saúde', area: 'health', icon: Activity },
  integrations: { label: 'APIs e Integrações', area: 'integrations', icon: Plug },
  caixas: { label: 'Caixas Institucionais', area: 'caixas', icon: Inbox },
  institution: { label: 'Gestão Institucional', area: 'institution', icon: Building2 },
  reports: { label: 'Relatórios Oficiais', area: 'reports', icon: FileSpreadsheet },
  filho: { label: 'Sistema Filho (Analítica)', area: 'filho', icon: BarChart3 },
};

function parseCsvRows(raw: string) {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (!lines.length) return [];
  const start = /^nome[;,]/i.test(lines[0]) ? 1 : 0;
  return lines.slice(start, start + 50).map((line) => {
    const sep = line.includes(';') ? ';' : ',';
    const cols = line.split(sep).map((c) => c.trim());
    return {
      name: cols[0] || '',
      sector: cols[1] || 'Tecnologia',
      city: cols[2] || 'Fortaleza',
      documentType: (cols[3] || 'CNPJ').toUpperCase(),
      document: cols[4] || '',
      contactName: cols[5] || '',
      email: cols[6] || '',
      stage: cols[7] || 'Operacao',
    };
  });
}

function parentAdminRoute(){
  try{return parseAdminHash(window.parent.location.hash);}catch{return null;}
}

export function AdminGovernanceHub({session}:{session?:any}={}) {
  const [subTab, setSubTab] = useState<AdminSubTab>(()=>(parentAdminRoute()?.area || 'methods') as AdminSubTab);
  const [reportCompanyId, setReportCompanyId] = useState<string|null>(()=>parentAdminRoute()?.companyId ?? null);
  useEffect(()=>{
    const syncRoute=()=>{
      const route=parentAdminRoute();
      if(route){setSubTab(route.area as AdminSubTab);setReportCompanyId(route.companyId);}
    };
    try{
      window.parent.addEventListener('hashchange',syncRoute);
      return ()=>window.parent.removeEventListener('hashchange',syncRoute);
    }catch{return;}
  },[]);
  function clearReportCompany(){
    setReportCompanyId(null);
    try{window.parent.history.replaceState(null,'','#administracao-disec?area=reports');}catch{}
  }
  const [iframeRevision, setIframeRevision] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Inspect state
  const [methodsData, setMethodsData] = useState<unknown>(null);
  const [dbStatus, setDbStatus] = useState<unknown>(null);
  const [opsStatus, setOpsStatus] = useState<unknown>(null);
  const [integrationsData, setIntegrationsData] = useState<unknown>(null);
  const [regMetrics, setRegMetrics] = useState<unknown>(null);

  // SLA & Benchmark state
  const [slaSummary, setSlaSummary] = useState<any>(null);

  // Webhooks state
  const [webhooksList, setWebhooksList] = useState<any[]>([]);
  const [deliveriesList, setDeliveriesList] = useState<any[]>([]);
  const [whName, setWhName] = useState('');
  const [whUrl, setWhUrl] = useState('');
  const [whEvents, setWhEvents] = useState('diagnostic_completed, approval_decided');
  const [whNotice, setWhNotice] = useState<string | null>(null);

  // Bulk import state
  const [csvText, setCsvText] = useState(
    'Nome;Setor;Cidade;TipoDoc;Documento;Responsavel;Email;Estagio\nStartup Demo 1;Tecnologia;Fortaleza;CNPJ;11.222.333/0001-81;Ana Silva;ana@demo1.com.br;Operacao',
  );
  const [bulkReport, setBulkReport] = useState<any>(null);
  const [bulkNotice, setBulkNotice] = useState<string | null>(null);

  // Maker-Checker approvals state
  const [approvalsList, setApprovalsList] = useState<any[]>([]);
  const [appActionType, setAppActionType] = useState('INTEGRATION_SECRET_ROTATION');
  const [appResourceRef, setAppResourceRef] = useState('resend-production-key');
  const [appReason, setAppReason] = useState('');
  const [appNotice, setAppNotice] = useState<string | null>(null);

  // Email Center state
  const [emailOverview, setEmailOverview] = useState<any>(null);
  const [emailBrand, setEmailBrand] = useState('ADTIS');
  const [emailSupport, setEmailSupport] = useState('');
  const [emailReplyTo, setEmailReplyTo] = useState('');
  const [emailFooter, setEmailFooter] = useState('Mensagem institucional automática · ADTIS');
  const [emailProviderMode, setEmailProviderMode] = useState('auto');
  const [emailTemplates, setEmailTemplates] = useState<any[]>([]);
  const [selectedTplKey, setSelectedTplKey] = useState('INVITE');
  const [tplSubject, setTplSubject] = useState('');
  const [tplHeading, setTplHeading] = useState('');
  const [tplBody, setTplBody] = useState('');
  const [tplCta, setTplCta] = useState('');
  const [emailTestTo, setEmailTestTo] = useState('');

  const [emailPreview, setEmailPreview] = useState<{ subject: string; html: string; text: string } | null>(null);
  const [emailLogs, setEmailLogs] = useState<any[]>([]);
  const [emailNotice, setEmailNotice] = useState<string | null>(null);

  // Hourly Scheduler state
  const [jobsList, setJobsList] = useState<any[]>([]);
  const [jobRuns, setJobRuns] = useState<any[]>([]);
  const [jobsSummary, setJobsSummary] = useState<any>(null);
  const [jobNotice, setJobNotice] = useState<string | null>(null);
  const [runningJobKey, setRunningJobKey] = useState<string | null>(null);
  const [runningAllJobs, setRunningAllJobs] = useState(false);
  const [goRuntime, setGoRuntime] = useState<any>(null);
  const [schedulerCountdown, setSchedulerCountdown] = useState(15);
  const [retryingEmails, setRetryingEmails] = useState(false);

  // Client Portals Builder state
  const [clientPortals, setClientPortals] = useState<any[]>([]);
  const [moduleCatalog, setModuleCatalog] = useState<any[]>([]);
  const [portalStartups, setPortalStartups] = useState<any[]>([]);
  const [editingPortalId, setEditingPortalId] = useState<string | null>(null);
  const [cpSlug, setCpSlug] = useState('');
  const [cpClientName, setCpClientName] = useState('');
  const [cpTitle, setCpTitle] = useState('');
  const [cpStartupId, setCpStartupId] = useState('');
  const [cpWelcome, setCpWelcome] = useState('');
  const [cpAccent, setCpAccent] = useState('#14574B');
  const [cpEmail, setCpEmail] = useState('');
  const [cpWhatsapp, setCpWhatsapp] = useState('');
  const [cpPublished, setCpPublished] = useState(true);
  const [cpAccessMode, setCpAccessMode] = useState<'PUBLIC' | 'PIN' | 'AUTHENTICATED'>('PUBLIC');
  const [cpAccessPin, setCpAccessPin] = useState('');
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
  const [cpKpis, setCpKpis] = useState<Array<{ label: string; value: string; target: string; status: string }>>([
    { label: 'Meta Maturidade', value: '4.0 / 5.0', target: 'Trilha Converter', status: 'meta' },
  ]);
  const [cpNotices, setCpNotices] = useState<Array<{ title: string; message: string; level: string }>>([
    { title: 'Boas-vindas', message: 'Acompanhe seus indicadores DISEC em tempo real.', level: 'info' },
  ]);
  const [cpNotice, setCpNotice] = useState<string | null>(null);

  const loadInspectData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [mRes, dRes, oRes, iRes, rRes] = await Promise.all([
        analyticsFetch('/api/disec/methods'),
        analyticsFetch('/api/environment/database'),
        analyticsFetch('/api/environment/operations'),
        analyticsFetch('/api/environment/integrations'),
        analyticsFetch('/api/identity/registration-metrics'),
      ]);
      if (mRes.ok) setMethodsData(await mRes.json());
      if (dRes.ok) setDbStatus(await dRes.json());
      if (oRes.ok) setOpsStatus(await oRes.json());
      if (iRes.ok) setIntegrationsData(await iRes.json());
      if (rRes.ok) setRegMetrics(await rRes.json());
    } catch {
      setError('Falha ao consultar dados técnicos de governança e ambiente.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadSla = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await analyticsFetch('/api/analytics/sla-summary');
      if (res.ok) setSlaSummary(await res.json());
      else setError('Não foi possível calcular o painel de SLA e benchmarking.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadWebhooks = useCallback(async () => {
    setLoading(true);
    try {
      const [wRes, dRes] = await Promise.all([
        analyticsFetch('/api/analytics/webhooks'),
        analyticsFetch('/api/analytics/webhooks/deliveries?limit=25'),
      ]);
      if (wRes.ok) setWebhooksList((await wRes.json()).items || []);
      if (dRes.ok) setDeliveriesList((await dRes.json()).items || []);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadApprovals = useCallback(async () => {
    setLoading(true);
    try {
      const res = await analyticsFetch('/api/analytics/approvals');
      if (res.ok) setApprovalsList((await res.json()).items || []);
    } finally {
      setLoading(false);
    }
  }, []);

  const syncTemplateDraft = useCallback((list: any[], key: string) => {
    const found = list.find((t) => t.template_key === key) || list[0];
    if (!found) return;
    setSelectedTplKey(found.template_key);
    setTplSubject(found.subject || '');
    setTplHeading(found.heading || '');
    setTplBody(found.body_intro || '');
    setTplCta(found.cta_label || '');
  }, []);

  const loadEmailCenter = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await analyticsFetch('/api/analytics/email/overview');
      if (!res.ok) {
        setError('Não foi possível consultar a Central de E-mail.');
        return;
      }
      const d = await res.json();
      setEmailOverview(d);
      if (d.settings) {
        setEmailBrand(d.settings.brand_name || 'ADTIS');
        setEmailSupport(d.settings.support_email || '');
        setEmailReplyTo(d.settings.reply_to_email || '');
        setEmailFooter(d.settings.default_footer || '');
        setEmailProviderMode(d.settings.provider_mode || 'auto');
      }
      const tpls = Array.isArray(d.templates) ? d.templates : [];
      setEmailTemplates(tpls);
      syncTemplateDraft(tpls, selectedTplKey);
      setEmailLogs(Array.isArray(d.logs) ? d.logs : []);
    } finally {
      setLoading(false);
    }
  }, [selectedTplKey, syncTemplateDraft]);

  const loadJobs = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [jobsRes, goRes] = await Promise.all([
        analyticsFetch('/api/analytics/jobs'),
        analyticsFetch('/api/analytics/go-runtime'),
      ]);
      if (jobsRes.ok) {
        const d = await jobsRes.json();
        setJobsList(Array.isArray(d.jobs) ? d.jobs : []);
        setJobRuns(Array.isArray(d.runs) ? d.runs : []);
        setJobsSummary(d.summary || null);
      }
      if (goRes.ok) {
        setGoRuntime(await goRes.json());
      }
      setSchedulerCountdown(15);
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  const loadClientPortals = useCallback(async () => {
    setLoading(true);
    try {
      const [cpRes, stRes] = await Promise.all([
        analyticsFetch('/api/analytics/client-portals'),
        analyticsFetch('/api/analytics/evaluation/workbench'),
      ]);
      if (cpRes.ok) {
        const d = await cpRes.json();
        setClientPortals(Array.isArray(d.items) ? d.items : []);
        setModuleCatalog(Array.isArray(d.module_catalog) ? d.module_catalog : []);
      }
      if (stRes.ok) {
        const s = await stRes.json();
        setPortalStartups(Array.isArray(s.startups) ? s.startups : []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (subTab === 'inspect') void loadInspectData();
    if (subTab === 'sla_benchmark') void loadSla();
    if (subTab === 'webhooks') void loadWebhooks();
    if (subTab === 'approvals') void loadApprovals();
    if (subTab === 'email_center') void loadEmailCenter();
    if (subTab === 'scheduler') void loadJobs();
    if (subTab === 'client_portals') void loadClientPortals();
  }, [subTab, loadInspectData, loadSla, loadWebhooks, loadApprovals, loadEmailCenter, loadJobs, loadClientPortals]);

  useEffect(() => {
    if (subTab !== 'scheduler') return;
    const poll = setInterval(() => {
      void loadJobs(true);
    }, 15_000);
    const tick = setInterval(() => {
      setSchedulerCountdown((prev) => (prev <= 1 ? 15 : prev - 1));
    }, 1000);
    return () => {
      clearInterval(poll);
      clearInterval(tick);
    };
  }, [subTab, loadJobs]);

  const activeEmbedded = subTab in EMBEDDED_AREAS
    ? EMBEDDED_AREAS[subTab as keyof typeof EMBEDDED_AREAS]
    : null;
  const embeddedUrl = activeEmbedded
    ? `/pages/administracao-avancada.html?embedded=1&area=${encodeURIComponent(activeEmbedded.area)}&_r=${iframeRevision}`
    : null;
  const standaloneUrl = activeEmbedded
    ? `/pages/administracao-avancada.html?area=${encodeURIComponent(activeEmbedded.area)}`
    : null;

  const handleCreateWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    setWhNotice(null);
    const res = await analyticsFetch('/api/analytics/webhooks', {
      method: 'POST',
      body: JSON.stringify({
        name: whName.trim(),
        targetUrl: whUrl.trim(),
        events: whEvents.split(',').map((s) => s.trim()).filter(Boolean),
      }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      setWhNotice(d?.message || 'Não foi possível criar webhook.');
      return;
    }
    setWhName('');
    setWhUrl('');
    setWhNotice(`Webhook criado! Segredo HMAC (salve agora): ${d.webhook?.signing_secret}`);
    await loadWebhooks();
  };

  const handleBulkRun = async (importNow: boolean) => {
    setBulkNotice(null);
    setBulkReport(null);
    const rows = parseCsvRows(csvText);
    if (!rows.length) {
      setBulkNotice('Cole ou carregue ao menos 1 linha CSV.');
      return;
    }
    setLoading(true);
    try {
      const res = await analyticsFetch(
        importNow ? '/api/startups/bulk-import' : '/api/startups/bulk-validate',
        {
          method: 'POST',
          headers: { 'Idempotency-Key': crypto.randomUUID() },
          body: JSON.stringify({ rows }),
        },
      );
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBulkNotice(d?.detail || d?.message || 'Falha no processamento em lote.');
        return;
      }
      setBulkReport(d);
      setBulkNotice(
        importNow
          ? `Importação concluída: ${d.createdCount} criada(s), ${d.invalidCount} rejeitada(s).`
          : `Pré-validação concluída: ${d.validCount} válida(s), ${d.invalidCount} com pendência.`,
      );
    } finally {
      setLoading(false);
    }
  };

  const handleCreateApproval = async (e: React.FormEvent) => {
    e.preventDefault();
    setAppNotice(null);
    const res = await analyticsFetch('/api/analytics/approvals', {
      method: 'POST',
      body: JSON.stringify({
        actionType: appActionType,
        resourceRef: appResourceRef,
        reason: appReason,
      }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      setAppNotice(d?.message || 'Não foi possível registrar solicitação.');
      return;
    }
    setAppReason('');
    setAppNotice('Solicitação Maker-Checker criada. Um segundo Superadmin/Admin deve decidir.');
    await loadApprovals();
  };

  const handleDecideApproval = async (requestId: string, status: 'APPROVED' | 'REJECTED') => {
    setAppNotice(null);
    const res = await analyticsFetch(`/api/analytics/approvals/${encodeURIComponent(requestId)}/decide`, {
      method: 'POST',
      body: JSON.stringify({ status }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      setAppNotice(d?.message || 'Decisão bloqueada.');
      return;
    }
    await loadApprovals();
  };

  const handleSaveEmailSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmailNotice(null);
    const res = await analyticsFetch('/api/analytics/email/settings', {
      method: 'PUT',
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
      setEmailNotice(d?.message || 'Não foi possível salvar configurações de e-mail.');
      return;
    }
    setEmailNotice('Identidade e política de e-mail salvas no PostgreSQL.');
    await loadEmailCenter();
  };

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmailNotice(null);
    const res = await analyticsFetch(`/api/analytics/email/templates/${encodeURIComponent(selectedTplKey)}`, {
      method: 'PUT',
      body: JSON.stringify({
        subject: tplSubject,
        heading: tplHeading,
        body_intro: tplBody,
        cta_label: tplCta,
      }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      setEmailNotice(d?.message || 'Não foi possível salvar o template.');
      return;
    }
    setEmailNotice(`Template "${selectedTplKey}" atualizado no PostgreSQL.`);
    await loadEmailCenter();
  };

  const handleRunEmailTest = async (previewOnly: boolean) => {
    setEmailNotice(null);
    const res = await analyticsFetch('/api/analytics/email/test-send', {
      method: 'POST',
      body: JSON.stringify({
        to: emailTestTo.trim() || 'homologacao@adtis.local',
        templateKey: selectedTplKey,
        previewOnly,
      }),
    });
    const d = await res.json().catch(() => ({}));
    if (d?.preview) setEmailPreview(d.preview);
    if (!res.ok) {
      setEmailNotice(d?.message || 'Falha no envio de teste.');
      await loadEmailCenter();
      return;
    }
    setEmailNotice(previewOnly ? 'Pré-visualização renderizada abaixo.' : d?.message || 'Teste processado.');
    if (!previewOnly) await loadEmailCenter();
  };

  const handleRetryFailedEmails = async () => {
    setEmailNotice(null);
    setRetryingEmails(true);
    try {
      const res = await analyticsFetch('/api/analytics/email/retry-failed', {
        method: 'POST',
        body: JSON.stringify({}),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        setEmailNotice(d?.message || 'Não foi possível reprocessar as falhas.');
        return;
      }
      setEmailNotice(
        d.retried === 0
          ? 'Nenhum envio com status FAILED para reprocessar.'
          : `Reprocessamento concluído: ${d.succeeded}/${d.retried} reenviado(s).`,
      );
      await loadEmailCenter();
    } finally {
      setRetryingEmails(false);
    }
  };

  const handleRunAllJobs = async () => {
    setJobNotice(null);
    setRunningAllJobs(true);
    try {
      const res = await analyticsFetch('/api/analytics/jobs/run-all', {
        method: 'POST',
        body: JSON.stringify({}),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        setJobNotice(d?.message || 'Não foi possível disparar todas as rotinas.');
        return;
      }
      setJobNotice(`Execução completa: ${d.executed ?? 0} rotina(s) executada(s), ${d.failed ?? 0} falha(s).`);
      await loadJobs(true);
    } finally {
      setRunningAllJobs(false);
    }
  };

  const handleRunJobNow = async (jobKey: string) => {
    setJobNotice(null);
    setRunningJobKey(jobKey);
    try {
      const res = await analyticsFetch(`/api/analytics/jobs/${encodeURIComponent(jobKey)}/run`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        setJobNotice(d?.message || 'Não foi possível executar a rotina.');
        return;
      }
      setJobNotice(`Rotina "${jobKey}" executada (${d.run?.status}): ${d.run?.summary}`);
      await loadJobs();
    } finally {
      setRunningJobKey(null);
    }
  };

  const handleUpdateJob = async (jobKey: string, patch: { enabled?: boolean; interval_minutes?: number }) => {
    setJobNotice(null);
    const res = await analyticsFetch(`/api/analytics/jobs/${encodeURIComponent(jobKey)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      setJobNotice(d?.message || 'Não foi possível atualizar a rotina.');
      return;
    }
    setJobNotice(`Configuração da rotina "${jobKey}" atualizada.`);
    await loadJobs();
  };

  const resetPortalForm = () => {
    setEditingPortalId(null);
    setCpSlug('');
    setCpClientName('');
    setCpTitle('');
    setCpStartupId('');
    setCpWelcome('');
    setCpAccent('#14574B');
    setCpEmail('');
    setCpWhatsapp('');
    setCpPublished(true);
    setCpAccessMode('PUBLIC');
    setCpAccessPin('');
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
    setCpKpis([{ label: 'Meta Maturidade', value: '4.0 / 5.0', target: 'Trilha Converter', status: 'meta' }]);
    setCpNotices([{ title: 'Boas-vindas', message: 'Acompanhe seus indicadores DISEC em tempo real.', level: 'info' }]);
  };

  const handleEditPortal = (portal: any) => {
    setEditingPortalId(portal.portal_id);
    setCpSlug(portal.slug || '');
    setCpClientName(portal.client_name || '');
    setCpTitle(portal.title || '');
    setCpStartupId(portal.startup_id || '');
    setCpWelcome(portal.welcome_message || '');
    setCpAccent(portal.accent_color || '#14574B');
    setCpEmail(portal.contact_email || '');
    setCpWhatsapp(portal.contact_whatsapp || '');
    setCpPublished(Boolean(portal.published));
    setCpAccessMode(portal.access_mode || 'PUBLIC');
    setCpAccessPin('');
    if (portal.modules) setCpModules(portal.modules);
    setCpKpis(Array.isArray(portal.custom_kpis) ? portal.custom_kpis : []);
    setCpNotices(Array.isArray(portal.pinned_notices) ? portal.pinned_notices : []);
    setCpNotice(`Editando painel "/cliente/${portal.slug}".`);
  };

  const handleSaveClientPortal = async (e: React.FormEvent) => {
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
      pinned_notices: cpNotices.filter((n) => n.title.trim() && n.message.trim()),
    };
    const res = await analyticsFetch(
      editingPortalId
        ? `/api/analytics/client-portals/${encodeURIComponent(editingPortalId)}`
        : '/api/analytics/client-portals',
      {
        method: editingPortalId ? 'PUT' : 'POST',
        body: JSON.stringify(body),
      },
    );
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      setCpNotice(d?.message || 'Não foi possível salvar o painel do cliente.');
      return;
    }
    setCpNotice(`Painel "${d.portal?.title}" salvo em /cliente/${d.portal?.slug}.`);
    resetPortalForm();
    await loadClientPortals();
  };

  const handleTogglePortalPublished = async (portal: any) => {
    setCpNotice(null);
    const res = await analyticsFetch(`/api/analytics/client-portals/${encodeURIComponent(portal.portal_id)}`, {
      method: 'PUT',
      body: JSON.stringify({ published: !portal.published }),
    });
    if (res.ok) {
      setCpNotice(`Painel "/cliente/${portal.slug}" ${!portal.published ? 'publicado' : 'pausado'}.`);
      await loadClientPortals();
    }
  };

  const handleDeletePortal = async (portal: any) => {
    setCpNotice(null);
    const res = await analyticsFetch(`/api/analytics/client-portals/${encodeURIComponent(portal.portal_id)}`, {
      method: 'DELETE',
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      setCpNotice(d?.message || 'Não foi possível remover o painel.');
      return;
    }
    setCpNotice(`Painel "/cliente/${portal.slug}" removido.`);
    await loadClientPortals();
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-[#E1EAE6] rounded-lg px-4 py-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E1EAE6] pb-2">
          <div>
            <h3 className="text-sm font-bold text-[#0D2925]">
              Governança Metodológica DISEC & Controle Total (Superadmin)
            </h3>
            <p className="text-xs text-[#4A6560]">
              Pesos Oficiais: Maturidade 40% · Alinhamento 40% · Prontidão 20% · Trilhas: Converter, Desenvolver, Conectar, Nutrir
            </p>
          </div>
          <div className="flex items-center gap-2">
            {standaloneUrl && (
              <a
                href={standaloneUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-2.5 py-1.5 text-xs font-medium bg-white border border-[#E1EAE6] hover:bg-[#F1F5F3] text-[#0D2925] rounded-md inline-flex items-center gap-1"
              >
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Abrir em nova aba</span>
              </a>
            )}
            <button
              type="button"
              onClick={() => {
                if (subTab === 'inspect') void loadInspectData();
                else if (subTab === 'sla_benchmark') void loadSla();
                else if (subTab === 'webhooks') void loadWebhooks();
                else if (subTab === 'approvals') void loadApprovals();
                else if (subTab === 'email_center') void loadEmailCenter();
                else if (subTab === 'scheduler') void loadJobs();
                else if (subTab === 'client_portals') void loadClientPortals();
                else setIframeRevision((n) => n + 1);
              }}
              className="px-2.5 py-1.5 text-xs font-medium bg-white border border-[#E1EAE6] hover:bg-[#F1F5F3] rounded-md inline-flex items-center gap-1"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>Atualizar</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Administração e DISEC">
          {(Object.keys(EMBEDDED_AREAS) as Array<keyof typeof EMBEDDED_AREAS>).map((key) => {
            const item = EMBEDDED_AREAS[key];
            const Icon = item.icon;
            const active = subTab === key;
            return (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSubTab(key)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 ${
                  active ? 'bg-[#14574B] text-white' : 'bg-[#F1F5F3] text-[#0D2925] hover:bg-[#E1EAE6]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
          {(
            [
              { id: 'client_portals', label: 'Painéis de Clientes', icon: LayoutGrid },
              { id: 'email_center', label: 'E-mail & Entregas', icon: Mail },
              { id: 'scheduler', label: 'Automação (Hora a Hora)', icon: Timer },
              { id: 'sla_benchmark', label: 'SLA & Benchmarking', icon: Clock3 },
              { id: 'webhooks', label: 'Webhooks (HMAC)', icon: Webhook },
              { id: 'bulk_import', label: 'Importação em Lote (CSV)', icon: Upload },
              { id: 'approvals', label: 'Aprovações (Maker-Checker)', icon: ShieldAlert },
              { id: 'inspect', label: 'Inspeção Técnica (API)', icon: Terminal },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSubTab(t.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 ${
                  active ? 'bg-[#14574B] text-white' : 'bg-[#F1F5F3] text-[#0D2925] hover:bg-[#E1EAE6]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {error && (
        <div role="alert" className="bg-red-50 border border-red-200 text-red-900 rounded-lg px-4 py-3 text-xs">
          {error}
        </div>
      )}

      {activeEmbedded && <NativeAdminArea key={subTab+':'+(reportCompanyId??'')} area={subTab} revision={iframeRevision} session={session} reportCompanyId={reportCompanyId} onClearReportCompany={clearReportCompany}/>}

      {subTab === 'client_portals' && (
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
                  {editingPortalId ? 'Editar Painel de Cliente' : 'Criar Novo Painel para Cliente'}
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
                  <span className="font-semibold">Nome do Cliente / Organização</span>
                  <input
                    required
                    value={cpClientName}
                    onChange={(e) => setCpClientName(e.target.value)}
                    placeholder="Ex: BioNova Saúde Digital"
                    className="w-full px-2.5 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold">Slug da URL (/cliente/&lt;slug&gt;)</span>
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
                  <span className="font-semibold">Vincular Startup (opcional)</span>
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
                  <span className="font-semibold">Modo de Proteção do Painel</span>
                  <select
                    aria-label="Modo de proteção do painel"
                    value={cpAccessMode}
                    onChange={(e) => setCpAccessMode(e.target.value as 'PUBLIC' | 'PIN' | 'AUTHENTICATED')}
                    className="w-full px-2 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
                  >
                    <option value="PUBLIC">Público (Link direto LGPD)</option>
                    <option value="PIN">Protegido por Código PIN (4–24 caracteres)</option>
                    <option value="AUTHENTICATED">Exige Login no Portal Empresa</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="font-semibold">
                    {cpAccessMode === 'PIN' ? 'Código PIN do Cliente' : 'Código PIN (opcional)'}
                  </span>
                  <input
                    type="password"
                    value={cpAccessPin}
                    onChange={(e) => setCpAccessPin(e.target.value)}
                    disabled={cpAccessMode !== 'PIN'}
                    placeholder={editingPortalId ? 'Deixe vazio para manter PIN atual' : 'Ex: 4829'}
                    className="w-full px-2.5 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3] disabled:opacity-50"
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <span className="font-semibold">Mensagem de Boas-vindas / Orientação ao Cliente</span>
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
                  Blocos & Dados Disponibilizados ao Cliente (controle granular + LGPD)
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
                          setCpModules((prev) => ({ ...prev, [mod.key]: e.target.checked }))
                        }
                      />
                      <div>
                        <div className="font-semibold text-[#0D2925]">{mod.label}</div>
                        <div className="text-[11px] text-[#4A6560]">{mod.description}</div>
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              <div className="space-y-2 border-t border-[#E1EAE6] pt-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#0D2925]">KPIs Customizados para o Cliente</span>
                  <button
                    type="button"
                    onClick={() =>
                      setCpKpis((prev) =>
                        prev.length < 6 ? [...prev, { label: '', value: '', target: '', status: 'info' }] : prev,
                      )
                    }
                    className="px-2 py-0.5 border border-[#14574B] text-[#14574B] rounded font-semibold"
                  >
                    + KPI
                  </button>
                </div>
                {cpKpis.map((kpi, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-1.5 items-center">
                    <input
                      value={kpi.label}
                      onChange={(e) =>
                        setCpKpis((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, label: e.target.value } : item)),
                        )
                      }
                      placeholder="Nome do indicador"
                      className="col-span-5 px-2 py-1 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
                    />
                    <input
                      value={kpi.value}
                      onChange={(e) =>
                        setCpKpis((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, value: e.target.value } : item)),
                        )
                      }
                      placeholder="Valor"
                      className="col-span-3 px-2 py-1 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
                    />
                    <input
                      value={kpi.target}
                      onChange={(e) =>
                        setCpKpis((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, target: e.target.value } : item)),
                        )
                      }
                      placeholder="Meta"
                      className="col-span-3 px-2 py-1 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
                    />
                    <button
                      type="button"
                      onClick={() => setCpKpis((prev) => prev.filter((_, i) => i !== idx))}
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

              <button type="submit" className="px-4 py-2 bg-[#14574B] text-white rounded font-semibold">
                {editingPortalId ? 'Atualizar Painel do Cliente' : 'Criar Painel do Cliente'}
              </button>
            </form>

            <div className="lg:col-span-6 bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-3 h-fit">
              <h3 className="text-sm font-bold text-[#0D2925]">
                Painéis Configurados ({clientPortals.length})
              </h3>
              <div className="space-y-2.5">
                {clientPortals.map((p) => {
                  const enabledCount = Object.values(p.modules || {}).filter(Boolean).length;
                  const url = `/cliente/${p.slug}`;
                  return (
                    <div key={p.portal_id} className="border border-[#E1EAE6] rounded-lg p-3 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="font-bold text-[#0D2925]">{p.title}</div>
                          <div className="text-[#4A6560]">
                            Cliente: <strong>{p.client_name}</strong> · Rota:{' '}
                            <code className="font-mono">{url}</code>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded font-semibold bg-[#EEF3F1] text-[#0D2925]">
                            {p.access_mode === 'PIN' ? 'PIN' : p.access_mode === 'AUTHENTICATED' ? 'LOGIN' : 'PÚBLICO'}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded font-semibold ${
                              p.published ? 'bg-emerald-100 text-emerald-900' : 'bg-gray-100 text-gray-700'
                            }`}
                          >
                            {p.published ? 'PUBLICADO' : 'PAUSADO'}
                          </span>
                        </div>
                      </div>
                      <div className="text-[#4A6560]">
                        {enabledCount}/9 módulos ativos · {Array.isArray(p.custom_kpis) ? p.custom_kpis.length : 0} KPI(s) ·{' '}
                        {Array.isArray(p.pinned_notices) ? p.pinned_notices.length : 0} aviso(s)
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
                          onClick={() => {
                            void navigator.clipboard?.writeText(`${window.location.origin}${url}`);
                            setCpNotice(`Link copiado: ${window.location.origin}${url}`);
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
                          {p.published ? 'Pausar' : 'Publicar'}
                        </button>
                        {p.slug !== 'padrao-adtis' && (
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
      )}

      {subTab === 'email_center' && (
        <div className="space-y-4 text-xs">
          {/* Status cards */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div className="bg-white border border-[#E1EAE6] rounded-lg p-3">
              <div className="text-[#4A6560]">Provedor Selecionado</div>
              <div className="text-sm font-bold text-[#0D2925] mt-1">
                {emailOverview?.integration?.provider || emailOverview?.provider || 'SMTP'}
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
                    emailOverview?.integration?.status === 'CONFIG_PRESENT'
                      ? 'text-emerald-700'
                      : 'text-amber-700'
                  }
                >
                  {emailOverview?.integration?.status || 'VERIFICANDO'}
                </span>
              </div>
              <div className="text-[11px] text-[#4A6560] mt-0.5">
                {emailOverview?.integration?.status === 'CONFIG_PRESENT'
                  ? 'Credenciais completas detectadas'
                  : 'Use Sandbox/Homologação local ou configure .env'}
              </div>
            </div>
            <div className="bg-white border border-[#E1EAE6] rounded-lg p-3">
              <div className="text-[#4A6560]">Worker de Entrega</div>
              <div className="text-sm font-bold mt-1">
                <span className={emailOverview?.delivery?.online ? 'text-emerald-700' : 'text-amber-700'}>
                  {emailOverview?.delivery?.online
                    ? `ATIVO (${emailOverview?.delivery?.provider || emailOverview?.provider || 'resend'})`
                    : emailOverview?.delivery
                      ? `STANDBY / PARADO (${emailOverview?.delivery?.provider || 'worker'})`
                      : 'Sem leitura v2 da fila'}
                </span>
              </div>
              <div className="text-[11px] text-[#4A6560] mt-0.5">
                Pendentes: {emailOverview?.delivery?.pending ?? 0} · Retentativas: {emailOverview?.delivery?.retrying ?? 0} · Falhas 8x: {emailOverview?.delivery?.failed ?? 0}
              </div>
              {emailOverview?.delivery?.lastCheckAt && (
                <div className="text-[10px] text-[#4A6560] mt-0.5 font-mono">
                  Heartbeat: {String(emailOverview.delivery.lastCheckAt).slice(0, 19).replace('T', ' ')}
                </div>
              )}
            </div>
            <div className="bg-white border border-[#E1EAE6] rounded-lg p-3">
              <div className="text-[#4A6560]">Resend · Aceites / Entregas / Webhooks</div>
              <div className="text-sm font-bold text-[#0D2925] mt-1">
                {emailOverview?.delivery?.resendReceipts?.accepted ?? 0} aceites ·{' '}
                {emailOverview?.delivery?.resendReceipts?.delivered ?? 0} entregues
              </div>
              <div className="text-[11px] text-[#4A6560] mt-0.5">
                Bounced: {emailOverview?.delivery?.resendReceipts?.bounced ?? 0} · Falha prov.: {emailOverview?.delivery?.resendReceipts?.providerFailed ?? 0} · Webhooks 30d: {emailOverview?.delivery?.webhookHistory?.applied ?? 0} aplic. / {emailOverview?.delivery?.webhookHistory?.pending ?? 0} pend.
              </div>
            </div>
          </div>

          {Array.isArray(emailOverview?.delivery?.diagnostics) && emailOverview.delivery.diagnostics.length > 0 && (
            <div className="bg-white border border-[#E1EAE6] rounded-lg p-3 space-y-1.5">
              <div className="font-bold text-[#0D2925]">Diagnóstico de Falhas na Fila PostgreSQL (30 dias)</div>
              <div className="flex flex-wrap gap-2">
                {emailOverview.delivery.diagnostics.map((d: any) => (
                  <span
                    key={d.category}
                    className={`px-2 py-1 rounded border font-mono text-[11px] ${
                      d.transient ? 'bg-amber-50 border-amber-200 text-amber-900' : 'bg-red-50 border-red-200 text-red-900'
                    }`}
                  >
                    {d.category}: {d.count}x {d.transient ? '(retentável)' : '(definitiva)'} · {String(d.lastOccurredAt || '').slice(0, 19).replace('T', ' ')}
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
              <h3 className="text-sm font-bold text-[#0D2925]">Identidade & Política de E-mail</h3>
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
                  <option value="auto">Automático (usa provedor do ambiente ou sandbox local)</option>
                  <option value="sandbox_log">Caixa de Homologação Local (sem envio externo)</option>
                  <option value="smtp">SMTP Institucional</option>
                  <option value="resend">Resend HTTPS</option>
                  <option value="brevo">Brevo HTTPS</option>
                </select>
              </label>
              <button type="submit" className="px-3 py-1.5 bg-[#14574B] text-white rounded font-semibold">
                Salvar Política de E-mail
              </button>

              {emailOverview?.integration?.preflight && (
                <div className="pt-2 border-t border-[#E1EAE6] space-y-1">
                  <div className="font-semibold text-[#0D2925]">Checklist Preflight (.env)</div>
                  <pre className="bg-[#F1F5F3] border border-[#E1EAE6] rounded p-2 overflow-x-auto max-h-40 text-[11px]">
                    {JSON.stringify(emailOverview.integration.preflight, null, 2)}
                  </pre>
                </div>
              )}
            </form>

            <div className="lg:col-span-7 bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#0D2925]">Editor de Templates & Envio de Teste</h3>
                <select
                  value={selectedTplKey}
                  onChange={(e) => syncTemplateDraft(emailTemplates, e.target.value)}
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
                  <button type="submit" className="px-3 py-1.5 bg-[#14574B] text-white rounded font-semibold">
                    Salvar Template
                  </button>
                </div>
              </form>

              <div className="pt-3 border-t border-[#E1EAE6] space-y-2">
                <div className="font-semibold text-[#0D2925]">Pré-visualizar ou Disparar Teste Real / Homologação</div>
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
                Histórico de Envios & Caixa de Homologação Local ({emailLogs.length})
              </h3>
              <button
                type="button"
                disabled={retryingEmails}
                onClick={() => void handleRetryFailedEmails()}
                className="px-2.5 py-1 border border-[#14574B] text-[#14574B] rounded font-semibold hover:bg-[#EEF3F1] disabled:opacity-50"
              >
                {retryingEmails ? 'Reprocessando...' : 'Reprocessar Falhas'}
              </button>
            </div>
            {emailLogs.length === 0 ? (
              <p className="text-[#4A6560]">Nenhum envio ou captura de teste registrado ainda.</p>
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
                        <td className="py-1.5 font-mono text-[11px]">{l.created_at?.slice(0, 19).replace('T', ' ')}</td>
                        <td className="py-1.5 font-semibold">{l.recipient_email}</td>
                        <td className="py-1.5 font-mono">{l.template_key}</td>
                        <td className="py-1.5">{l.provider}</td>
                        <td className="py-1.5">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[11px] font-semibold ${
                              l.status === 'SENT'
                                ? 'bg-emerald-100 text-emerald-900'
                                : l.status === 'FAILED'
                                  ? 'bg-red-100 text-red-900'
                                  : 'bg-amber-100 text-amber-900'
                            }`}
                          >
                            {l.status === 'SENT'
                              ? l.error_message?.includes('ACCEPTED_BY_PROVIDER')
                                ? 'ACEITO PELO PROVEDOR'
                                : 'SUBMETIDO'
                              : l.status}
                          </span>
                        </td>
                        <td className="py-1.5 text-[#4A6560]">{l.error_message || l.subject}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {subTab === 'scheduler' && (
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div className="bg-white border border-[#E1EAE6] rounded-lg p-3">
              <div className="text-[#4A6560]">Rotinas Configuradas</div>
              <div className="text-lg font-bold text-[#0D2925] mt-1">{jobsSummary?.total ?? jobsList.length}</div>
            </div>
            <div className="bg-white border border-[#E1EAE6] rounded-lg p-3">
              <div className="text-[#4A6560]">Rotinas Ativas (Auto)</div>
              <div className="text-lg font-bold text-emerald-700 mt-1">{jobsSummary?.active ?? 0}</div>
            </div>
            <div className="bg-white border border-[#E1EAE6] rounded-lg p-3">
              <div className="text-[#4A6560]">Falhas na Última Execução</div>
              <div className="text-lg font-bold text-[#0D2925] mt-1">{jobsSummary?.failedLast ?? 0}</div>
            </div>
            <div className="bg-white border border-[#E1EAE6] rounded-lg p-3">
              <div className="text-[#4A6560]">Próximo Disparo Automático</div>
              <div className="text-sm font-bold text-[#0D2925] mt-1 font-mono">
                {jobsSummary?.nextRunAt ? jobsSummary.nextRunAt.slice(0, 19).replace('T', ' ') : '-'}
              </div>
            </div>
          </div>

          {jobNotice && (
            <div className="bg-emerald-50 border border-emerald-200 text-[#0E3A34] rounded-lg px-4 py-2.5 font-medium">
              {jobNotice}
            </div>
          )}

          <div className="bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[#0D2925]">
                  Agenda Operacional Contínua (Hora a Hora / Diária)
                </h3>
                <p className="text-[11px] text-[#4A6560]">
                  Atualização automática em tempo real a cada 15s (próximo refresh em {schedulerCountdown}s).
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void loadJobs(false)}
                  className="px-2.5 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3] font-semibold inline-flex items-center gap-1"
                >
                  <RefreshCw className="w-3 h-3" aria-hidden="true" />
                  <span>Atualizar</span>
                </button>
                <button
                  type="button"
                  disabled={runningAllJobs}
                  onClick={() => void handleRunAllJobs()}
                  className="px-3 py-1.5 bg-[#14574B] text-white rounded font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                >
                  <Play className="w-3 h-3" aria-hidden="true" />
                  <span>{runningAllJobs ? 'Executando Todas...' : 'Executar Todas Agora'}</span>
                </button>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-[#E1EAE6] text-left text-[#4A6560]">
                    <th className="py-2">Rotina</th>
                    <th className="py-2">Frequência</th>
                    <th className="py-2">Status</th>
                    <th className="py-2">Último Resumo</th>
                    <th className="py-2">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {jobsList.map((job) => (
                    <tr key={job.job_key} className="border-b border-[#F1F5F3] align-top">
                      <td className="py-2 pr-3">
                        <div className="font-bold text-[#0D2925]">{job.name}</div>
                        <div className="text-[#4A6560]">{job.description}</div>
                        <div className="text-[11px] font-mono text-[#4A6560] mt-0.5">
                          Chave: {job.job_key} · Próx: {job.next_run_at?.slice(0, 19).replace('T', ' ')}
                        </div>
                      </td>
                      <td className="py-2 pr-3">
                        <select
                          aria-label={`Frequência de ${job.name}`}
                          value={job.interval_minutes}
                          onChange={(e) =>
                            void handleUpdateJob(job.job_key, { interval_minutes: Number(e.target.value) })
                          }
                          className="px-2 py-1 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
                        >
                          <option value={15}>A cada 15 min</option>
                          <option value={30}>A cada 30 min</option>
                          <option value={60}>Hora a hora (60 min)</option>
                          <option value={360}>A cada 6 horas</option>
                          <option value={1440}>Diária (24 horas)</option>
                        </select>
                      </td>
                      <td className="py-2 pr-3">
                        <span
                          className={`px-2 py-0.5 rounded font-semibold ${
                            !job.enabled
                              ? 'bg-gray-100 text-gray-700'
                              : job.last_status === 'SUCCESS'
                                ? 'bg-emerald-100 text-emerald-900'
                                : job.last_status === 'FAILED'
                                  ? 'bg-red-100 text-red-900'
                                  : 'bg-amber-100 text-amber-900'
                          }`}
                        >
                          {job.enabled ? job.last_status : 'PAUSADA'}
                        </span>
                        {job.last_duration_ms ? (
                          <div className="text-[11px] font-mono text-[#4A6560] mt-0.5">{job.last_duration_ms}ms</div>
                        ) : null}
                      </td>
                      <td className="py-2 pr-3 text-[#0D2925]">{job.last_summary || '-'}</td>
                      <td className="py-2">
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            disabled={runningJobKey === job.job_key}
                            onClick={() => void handleRunJobNow(job.job_key)}
                            className="px-2.5 py-1 bg-[#14574B] text-white rounded font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                          >
                            <Play className="w-3 h-3" aria-hidden="true" />
                            <span>{runningJobKey === job.job_key ? 'Executando...' : 'Executar Agora'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleUpdateJob(job.job_key, { enabled: !job.enabled })}
                            className="px-2.5 py-1 border border-[#E1EAE6] rounded bg-white hover:bg-[#F1F5F3]"
                          >
                            {job.enabled ? 'Pausar' : 'Ativar'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[#0D2925]">
                  Motor Go de Alto Desempenho & Observabilidade (p50 / p95 / p99)
                </h3>
                <p className="text-[11px] text-[#4A6560]">
                  Pipeline concorrente em Go (`services/analytics-go`) com assinatura HMAC, backpressure, SSE e worker periódico.
                </p>
              </div>
              <span
                className={`px-2 py-0.5 rounded font-semibold ${
                  goRuntime?.available ? 'bg-emerald-100 text-emerald-900' : 'bg-amber-100 text-amber-900'
                }`}
              >
                {goRuntime?.available ? 'GO ONLINE' : 'NODE FALLBACK'}
              </span>
            </div>

            {goRuntime?.available && goRuntime.metrics ? (
              <div className="grid grid-cols-2 md:grid-cols-6 gap-2.5">
                <div className="bg-[#F1F5F3] rounded-md p-2.5">
                  <div className="text-[#4A6560]">RPS (10s)</div>
                  <div className="font-bold text-sm text-[#0D2925]">{goRuntime.metrics.rps ?? 0}/s</div>
                </div>
                <div className="bg-[#F1F5F3] rounded-md p-2.5">
                  <div className="text-[#4A6560]">Latência p50 / p95 / p99</div>
                  <div className="font-bold text-sm text-[#0D2925] font-mono">
                    {goRuntime.metrics.p50_ms ?? 0} / {goRuntime.metrics.p95_ms ?? 0} / {goRuntime.metrics.p99_ms ?? 0}ms
                  </div>
                </div>
                <div className="bg-[#F1F5F3] rounded-md p-2.5">
                  <div className="text-[#4A6560]">Eventos / Dedupe / Drop</div>
                  <div className="font-bold text-sm text-[#0D2925] font-mono">
                    {goRuntime.metrics.events_processed ?? 0} / {goRuntime.metrics.events_deduped ?? 0} / {goRuntime.metrics.events_dropped ?? 0}
                  </div>
                </div>
                <div className="bg-[#F1F5F3] rounded-md p-2.5">
                  <div className="text-[#4A6560]">Fila (Depth / Cap)</div>
                  <div className="font-bold text-sm text-[#0D2925] font-mono">
                    {goRuntime.metrics.queue_depth ?? 0} / {goRuntime.metrics.queue_capacity ?? 4096}
                  </div>
                </div>
                <div className="bg-[#F1F5F3] rounded-md p-2.5">
                  <div className="text-[#4A6560]">Goroutines / Heap</div>
                  <div className="font-bold text-sm text-[#0D2925] font-mono">
                    {goRuntime.metrics.goroutines ?? 0} · {goRuntime.metrics.heap_alloc_mb ?? 0}MB
                  </div>
                </div>
                <div className="bg-[#F1F5F3] rounded-md p-2.5">
                  <div className="text-[#4A6560]">Taxa de Erro / SSE</div>
                  <div className="font-bold text-sm text-[#0D2925] font-mono">
                    {goRuntime.metrics.error_rate_pct ?? 0}% · {goRuntime.metrics.active_sse_clients ?? 0} SSE
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-[#4A6560]">
                Serviço Go offline ou em standby; a camada Node.js + PostgreSQL 16 mantém coleta e stream SSE operacionais sem degradação.
              </p>
            )}
          </div>

          <div className="bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-2">
            <h3 className="text-sm font-bold text-[#0D2925]">Histórico Auditável de Execuções ({jobRuns.length})</h3>
            {jobRuns.length === 0 ? (
              <p className="text-[#4A6560]">Nenhuma execução registrada ainda.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-[#E1EAE6] text-left text-[#4A6560]">
                      <th className="py-1.5">Início</th>
                      <th className="py-1.5">Rotina</th>
                      <th className="py-1.5">Origem</th>
                      <th className="py-1.5">Duração</th>
                      <th className="py-1.5">Status</th>
                      <th className="py-1.5">Resumo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {jobRuns.map((r) => (
                      <tr key={r.run_id} className="border-b border-[#F1F5F3]">
                        <td className="py-1.5 font-mono text-[11px]">{r.started_at?.slice(0, 19).replace('T', ' ')}</td>
                        <td className="py-1.5 font-mono font-semibold">{r.job_key}</td>
                        <td className="py-1.5">{r.trigger_mode}</td>
                        <td className="py-1.5 font-mono">{r.duration_ms}ms</td>
                        <td className="py-1.5">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[11px] font-semibold ${
                              r.status === 'SUCCESS' ? 'bg-emerald-100 text-emerald-900' : 'bg-red-100 text-red-900'
                            }`}
                          >
                            {r.status}
                          </span>
                        </td>
                        <td className="py-1.5 text-[#0D2925]">{r.summary}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {subTab === 'sla_benchmark' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
          <div className="bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#0D2925]">Gargalos Operacionais (SLA ≥ 7 dias)</h3>
              <span className="px-2 py-0.5 rounded bg-[#F1F5F3] font-semibold">
                Acima SLA: {slaSummary?.over_sla_count ?? 0}
              </span>
            </div>
            {(slaSummary?.bottlenecks || []).length === 0 ? (
              <p className="text-[#4A6560]">Nenhuma startup parada em triagem/avaliação/revisão no momento.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#E1EAE6] text-[#4A6560]">
                      <th className="py-1.5 pr-2">Startup</th>
                      <th className="py-1.5 pr-2">Etapa</th>
                      <th className="py-1.5 pr-2">Responsável</th>
                      <th className="py-1.5">Dias</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(slaSummary?.bottlenecks || []).map((b: any) => (
                      <tr key={b.id} className="border-b border-[#F1F5F3]">
                        <td className="py-1.5 pr-2 font-medium">{b.name}</td>
                        <td className="py-1.5 pr-2">{b.state}</td>
                        <td className="py-1.5 pr-2">{b.assigned_to}</td>
                        <td className={`py-1.5 font-mono font-bold ${Number(b.days_in_state) >= 7 ? 'text-red-700' : 'text-[#14574B]'}`}>
                          {b.days_in_state}d
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-3">
            <h3 className="text-sm font-bold text-[#0D2925]">Benchmarking Agregado por Setor (DISEC + Filho)</h3>
            <div className="space-y-2">
              <div className="font-semibold text-[#4A6560]">Carteira DISEC</div>
              {(slaSummary?.sector_benchmark || []).length === 0 ? (
                <p className="text-[#4A6560]">Sem startups avaliadas por setor ainda.</p>
              ) : (
                <ul className="space-y-1">
                  {(slaSummary?.sector_benchmark || []).map((s: any) => (
                    <li key={s.sector} className="flex justify-between bg-[#F1F5F3] px-2.5 py-1.5 rounded">
                      <span>{s.sector} ({s.total_startups} startups)</span>
                      <span className="font-mono font-semibold">{s.avg_score != null ? `Média ${s.avg_score}` : 'Sem nota'}</span>
                    </li>
                  ))}
                </ul>
              )}
              <div className="font-semibold text-[#4A6560] pt-2">Diagnósticos Públicos (Sistema Filho)</div>
              {(slaSummary?.child_sector_benchmark || []).length === 0 ? (
                <p className="text-[#4A6560]">Sem diagnósticos agregados no período.</p>
              ) : (
                <ul className="space-y-1">
                  {(slaSummary?.child_sector_benchmark || []).map((c: any) => (
                    <li key={c.sector} className="flex justify-between bg-[#F1F5F3] px-2.5 py-1.5 rounded">
                      <span>{c.sector} ({c.total_diagnostics} diag.)</span>
                      <span className="font-mono font-semibold">{c.avg_percent != null ? `${c.avg_percent}%` : 'Incompleto'}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {subTab === 'webhooks' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
          <form onSubmit={handleCreateWebhook} className="lg:col-span-5 bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-3">
            <h3 className="text-sm font-bold text-[#0D2925]">Novo Webhook de Saída (HMAC-SHA256)</h3>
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
              <span className="font-semibold text-[#4A6560]">URL de destino (HTTPS em produção)</span>
              <input
                value={whUrl}
                onChange={(e) => setWhUrl(e.target.value)}
                placeholder="https://hooks.suaempresa.com.br/adtis"
                className="w-full px-2.5 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-semibold text-[#4A6560]">Eventos (vírgula)</span>
              <input
                value={whEvents}
                onChange={(e) => setWhEvents(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
              />
            </label>
            {whNotice && <div className="p-2 rounded bg-[#F1F5F3] text-[#14574B] font-medium break-all">{whNotice}</div>}
            <button type="submit" className="px-3 py-1.5 bg-[#14574B] text-white rounded font-semibold">
              Cadastrar Webhook
            </button>
          </form>

          <div className="lg:col-span-7 bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-3">
            <h3 className="text-sm font-bold text-[#0D2925]">Webhooks Configurados ({webhooksList.length})</h3>
            {webhooksList.length === 0 ? (
              <p className="text-[#4A6560]">Nenhum webhook cadastrado ainda.</p>
            ) : (
              <div className="space-y-2">
                {webhooksList.map((w) => (
                  <div key={w.webhook_id} className="border border-[#E1EAE6] rounded p-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold">{w.name} · {w.active ? 'ATIVO' : 'PAUSADO'}</div>
                      <div className="text-[#4A6560] break-all">{w.target_url} · Segredo {w.signing_secret_preview}</div>
                    </div>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={async () => {
                          await analyticsFetch(`/api/analytics/webhooks/${w.webhook_id}/test`, { method: 'POST' });
                          await loadWebhooks();
                        }}
                        className="px-2 py-1 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
                      >
                        Testar disparo
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await analyticsFetch(`/api/analytics/webhooks/${w.webhook_id}`, {
                            method: 'PUT',
                            body: JSON.stringify({ active: !w.active }),
                          });
                          await loadWebhooks();
                        }}
                        className="px-2 py-1 border border-[#E1EAE6] rounded bg-white"
                      >
                        {w.active ? 'Pausar' : 'Ativar'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <h4 className="font-bold text-[#0D2925] pt-2">Últimas Entregas ({deliveriesList.length})</h4>
            <div className="space-y-1 max-h-48 overflow-y-auto">
              {deliveriesList.map((d) => (
                <div key={d.delivery_id} className="flex justify-between bg-[#F1F5F3] px-2 py-1 rounded">
                  <span>{d.event_type} · {d.success ? `OK (${d.status_code})` : `Falha (${d.error_message || d.status_code})`}</span>
                  <span className="font-mono">{d.delivered_at.slice(0, 19).replace('T', ' ')}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {subTab === 'bulk_import' && (
        <div className="bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#0D2925]">Importação em Lote de Startups (CSV · até 50 linhas)</h3>
            <span className="text-[#4A6560]">Colunas: Nome;Setor;Cidade;TipoDoc;Documento;Responsavel;Email;Estagio</span>
          </div>
          <textarea
            rows={6}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            className="w-full font-mono p-2.5 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={loading}
              onClick={() => void handleBulkRun(false)}
              className="px-3 py-1.5 border border-[#14574B] text-[#14574B] bg-white rounded font-semibold"
            >
              Pré-validar linhas
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => void handleBulkRun(true)}
              className="px-3 py-1.5 bg-[#14574B] text-white rounded font-semibold"
            >
              Importar válidas para Triagem
            </button>
          </div>
          {bulkNotice && <div className="p-2 rounded bg-[#F1F5F3] font-semibold text-[#14574B]">{bulkNotice}</div>}
          {bulkReport?.items && (
            <div className="space-y-1 max-h-64 overflow-y-auto">
              {bulkReport.items.map((it: any) => (
                <div
                  key={it.index}
                  className={`px-2.5 py-1.5 rounded border ${it.valid ? 'border-emerald-200 bg-emerald-50/40' : 'border-red-200 bg-red-50/40'}`}
                >
                  <strong>#{it.index} {it.name}</strong>:{' '}
                  {it.created ? 'Importada ✓' : it.valid ? 'Válida para importação ✓' : it.errors.join(' · ')}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {subTab === 'approvals' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
          <form onSubmit={handleCreateApproval} className="lg:col-span-5 bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-3">
            <h3 className="text-sm font-bold text-[#0D2925]">Nova Solicitação Maker-Checker (Dupla Aprovação)</h3>
            <label className="block space-y-1">
              <span className="font-semibold text-[#4A6560]">Tipo de ação crítica</span>
              <select
                value={appActionType}
                onChange={(e) => setAppActionType(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
              >
                <option value="INTEGRATION_SECRET_ROTATION">Troca de credencial de integração</option>
                <option value="ADMIN_ROLE_ESCALATION">Concessão de perfil administrativo</option>
                <option value="MASS_LGPD_EXPORT">Exportação em massa de dados</option>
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
            {appNotice && <div className="p-2 rounded bg-[#F1F5F3] text-[#0D2925] font-medium">{appNotice}</div>}
            <button type="submit" className="px-3 py-1.5 bg-[#14574B] text-white rounded font-semibold">
              Registrar Solicitação
            </button>
          </form>

          <div className="lg:col-span-7 bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-2">
            <h3 className="text-sm font-bold text-[#0D2925]">Fila de Dupla Aprovação ({approvalsList.length})</h3>
            {approvalsList.length === 0 ? (
              <p className="text-[#4A6560]">Nenhuma solicitação Maker-Checker registrada.</p>
            ) : (
              approvalsList.map((a) => (
                <div key={a.request_id} className="border border-[#E1EAE6] rounded p-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold">{a.action_type} · {a.resource_ref}</div>
                    <div className="text-[#4A6560]">
                      Solicitante: {a.requested_by} · Status: <strong>{a.status}</strong>
                      {a.decided_by ? ` · Decidido por: ${a.decided_by}` : ''}
                    </div>
                  </div>
                  {a.status === 'PENDING' && (
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleDecideApproval(a.request_id, 'APPROVED')}
                        className="px-2 py-1 bg-[#14574B] text-white rounded inline-flex items-center gap-1"
                      >
                        <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                        <span>Aprovar</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDecideApproval(a.request_id, 'REJECTED')}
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
      )}

      {subTab === 'inspect' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
          <div className="bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-2 lg:col-span-2">
            <div className="flex items-center gap-2">
              <BookOpenCheck className="w-4 h-4 text-[#14574B]" aria-hidden="true" />
              <h3 className="text-sm font-bold text-[#0D2925]">Metodologias DISEC (/api/disec/methods)</h3>
            </div>
            <pre className="bg-[#F1F5F3] border border-[#E1EAE6] rounded p-3 overflow-x-auto max-h-80">
              {JSON.stringify(methodsData ?? { info: 'Carregando metodologias DISEC...' }, null, 2)}
            </pre>
          </div>
          <div className="bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-2">
            <div className="flex items-center gap-2">
              <Database className="w-4 h-4 text-[#14574B]" aria-hidden="true" />
              <h3 className="text-sm font-bold text-[#0D2925]">Banco PostgreSQL + TLS + RLS</h3>
            </div>
            <pre className="bg-[#F1F5F3] border border-[#E1EAE6] rounded p-3 overflow-x-auto max-h-80">
              {JSON.stringify(dbStatus ?? { info: 'Consultando /api/environment/database...' }, null, 2)}
            </pre>
          </div>
          <div className="bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-2">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#14574B]" aria-hidden="true" />
              <h3 className="text-sm font-bold text-[#0D2925]">Saúde Operacional (/api/environment/operations)</h3>
            </div>
            <pre className="bg-[#F1F5F3] border border-[#E1EAE6] rounded p-3 overflow-x-auto max-h-80">
              {JSON.stringify(opsStatus ?? { info: 'Consultando /api/environment/operations...' }, null, 2)}
            </pre>
          </div>
          <div className="bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-2">
            <div className="flex items-center gap-2">
              <Plug className="w-4 h-4 text-[#14574B]" aria-hidden="true" />
              <h3 className="text-sm font-bold text-[#0D2925]">APIs e Integrações Oficiais</h3>
            </div>
            <pre className="bg-[#F1F5F3] border border-[#E1EAE6] rounded p-3 overflow-x-auto max-h-80">
              {JSON.stringify(integrationsData ?? { info: 'Consultando /api/environment/integrations...' }, null, 2)}
            </pre>
          </div>
          <div className="bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-2">
            <div className="flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-[#14574B]" aria-hidden="true" />
              <h3 className="text-sm font-bold text-[#0D2925]">Indicadores de Cadastro & Ativação</h3>
            </div>
            <pre className="bg-[#F1F5F3] border border-[#E1EAE6] rounded p-3 overflow-x-auto max-h-80">
              {JSON.stringify(regMetrics ?? { info: 'Consultando /api/identity/registration-metrics...' }, null, 2)}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
