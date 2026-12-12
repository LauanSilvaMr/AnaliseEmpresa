import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Archive,
  ArrowDown,
  ArrowUp,
  Bell,
  CheckCircle2,
  ClipboardList,
  Copy,
  Database,
  Download,
  ExternalLink,
  Eye,
  FileEdit,
  Link2,
  ListChecks,
  Pencil,
  Plus,
  RefreshCw,
  Rocket,
  RotateCcw,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import { hasInternalCapability } from '../../../shared/hub-access.mjs';
import { useModuleFetch } from '../modules/shared/useModuleFetch';
import { childPeriodQuery } from '../modules/diagnosis/child-period.mjs';
import { ChildAnalyticsReport } from '../modules/diagnosis/ChildAnalyticsReport';
import { reauthenticate } from '../modules/admin/shared';
import { cnpjValido, mascaraCnpj, soDigitos } from '../modules/diagnosis/painel/cnpj';
import { formatTimestamp } from '../utils/formatters';
import { EChartPanel } from './EChartPanel';
import type { TimezoneOption } from '../../../shared/analyticsTypes';

type ChildSubTab = 'resumo' | 'ao_vivo' | 'diagnosticos' | 'alertas' | 'acessar' | 'perguntas_crud' | 'lab_inovacao' | 'inteligencia';

const DIMENSION_LABELS = [
  'Estratégia e gestão',
  'Solução e tecnologia',
  'Processos e operação',
  'Público e relacionamento',
  'Finanças e captação de recursos',
];

interface ChildQuestionItem {
  question_id: string;
  sort_order: number;
  stage: 2 | 3 | 4;
  dimension_index: 0 | 1 | 2 | 3 | 4;
  kind: 'sn' | 'ck';
  prompt: string;
  action_no: string;
  options: [string, string][];
  target_types?: string[];
  target_sectors?: string[];
  active: boolean;
}

interface ChildQuestionVersionItem {
  version_id: string;
  version_number: number;
  actor_email: string;
  change_summary: string;
  created_at: string;
}

interface ChildAlertItem {
  alert_id: string;
  alert_type: 'DIAGNOSTICO_CONCLUIDO' | 'SOLICITACAO_CONTATO' | 'ABANDONO_DETECTADO';
  instance_id: string;
  person_id: string | null;
  organization_name: string | null;
  contact_channel: string | null;
  external_level: string | null;
  priority: string;
  status: 'NOVO' | 'LIDO' | 'EM_ATENDIMENTO' | 'RESOLVIDO';
  owner_id: string | null;
  notes: string;
  created_at: string;
  read_at: string | null;
}

interface DiagnosticSummaryRow {
  instancia: string;
  id: string;
  etapa: number;
  versao: string;
  atualizado_em: string;
  organizacao: string | null;
  setor: string | null;
  nivel: string | null;
}

interface ChildDiagnosticHubProps {
  timezone: TimezoneOption;
  session?: any;
}

export function ChildDiagnosticHub({ timezone, session }: ChildDiagnosticHubProps) {
  const analyticsFetch = useModuleFetch();
  const analyticsRequest = useRef<AbortController | null>(null);
  const liveRequest = useRef(false);
  const detailRequest = useRef<AbortController | null>(null);
  const can=(action:string)=>hasInternalCapability(session,action);
  const canQuestions=can('questionnaire.manage');
  const canTriage=can('captacao.triage');
  const canSeed=can('superadmin.manage');
  const canSimulate=can('superadmin.manage') && can('methodology.simulate');
  const canAssign=can('captacao.assign');
  const canDecide=can('captacao.decide');
  const canConvert=canDecide&&canAssign&&can('startup.analysis.create');
  const [subTab, setSubTab] = useState<ChildSubTab>('resumo');
  const [period, setPeriod] = useState<'24h' | '7d' | '30d'>('24h');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const attempt = async (operation: Promise<unknown>) => {
    try { await operation; }
    catch (failure: any) { if (failure.name !== 'AbortError') setError(failure.message || 'Não foi possível concluir a operação.'); }
  };
  const [analyticsData, setAnalyticsData] = useState<any>(null);
  const [liveData, setLiveData] = useState<any[]>([]);
  const [alerts, setAlerts] = useState<ChildAlertItem[]>([]);
  const [alertTypeFilter, setAlertTypeFilter] = useState<string>('ALL');
  const [alertStatusFilter, setAlertStatusFilter] = useState<string>('ALL');

  const [selectedDiag, setSelectedDiag] = useState<{ instance: string; person: string } | null>(null);
  const [diagDetail, setDiagDetail] = useState<any>(null);
  const [opportunityData, setOpportunityData] = useState<any>(null);
  const [opportunityPassword, setOpportunityPassword] = useState('');
  const [oppState, setOppState] = useState<string>('TRIAGE');
  const [oppReason, setOppReason] = useState<string>('');
  const [oppSaving, setOppSaving] = useState(false);
  const [oppNotice, setOppNotice] = useState<string | null>(null);
  const [seedNotice, setSeedNotice] = useState<string | null>(null);
  const [seedingLocal, setSeedingLocal] = useState(false);
  const [formRevision, setFormRevision] = useState(0);

  // Gerador de campanha UTM para /diagnostico
  const [utmSource, setUtmSource] = useState('instagram');
  const [utmCampaign, setUtmCampaign] = useState('captacao_2026');
  const [utmCopied, setUtmCopied] = useState(false);

  // Conversão Diagnóstico -> Startup na Triagem
  const [convertCity, setConvertCity] = useState('');
  const [convertDoc, setConvertDoc] = useState('');
  const [convertEmail, setConvertEmail] = useState('');
  const [convertStage, setConvertStage] = useState('Operação');
  const [converting, setConverting] = useState(false);
  const [convertNotice, setConvertNotice] = useState<string | null>(null);

  // CRUD de perguntas do Sistema Filho
  const [questionsList, setQuestionsList] = useState<ChildQuestionItem[]>([]);
  const [questionVersions, setQuestionVersions] = useState<ChildQuestionVersionItem[]>([]);
  const [showArchivedQ, setShowArchivedQ] = useState(false);
  const [editingQId, setEditingQId] = useState<string | null>(null);
  const [qStage, setQStage] = useState<2 | 3 | 4>(2);
  const [qDim, setQDim] = useState<0 | 1 | 2 | 3 | 4>(0);
  const [qKind, setQKind] = useState<'sn' | 'ck'>('sn');
  const [qOrder, setQOrder] = useState<number>(17);
  const [qPrompt, setQPrompt] = useState('');
  const [qActionNo, setQActionNo] = useState('');
  const [qTargetTypes, setQTargetTypes] = useState('');
  const [qTargetSectors, setQTargetSectors] = useState('');
  const [qOptions, setQOptions] = useState<[string, string][]>([
    ['Item 1', 'Implementar prática 1.'],
    ['Item 2', 'Implementar prática 2.'],
  ]);
  const [qSaving, setQSaving] = useState(false);
  const [qNotice, setQNotice] = useState<string | null>(null);

  // Laboratório DISEC & Captação Inovadora
  const [workbenchData, setWorkbenchData] = useState<any>(null);
  const [simCompany, setSimCompany] = useState('BioNova Saúde Digital');
  const [simVertical, setSimVertical] = useState('V4');
  const [simMaturity, setSimMaturity] = useState(4.1);
  const [simAlignment, setSimAlignment] = useState(3.8);
  const [simReadiness, setSimReadiness] = useState(3.4);
  const [simResult, setSimResult] = useState<any>(null);
  const [compareStartupId, setCompareStartupId] = useState('');
  const [labNotice, setLabNotice] = useState<string | null>(null);
  const [copiedOpinion, setCopiedOpinion] = useState(false);

  const loadAnalytics = useCallback(async () => {
    analyticsRequest.current?.abort();
    const controller = new AbortController();
    analyticsRequest.current = controller;
    setLoading(true);
    setError(null);
    try {
      const res = await analyticsFetch(`/api/filho/analitica?${childPeriodQuery(period)}`, { signal: controller.signal });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setError(body?.detail || 'Não foi possível consultar a analítica do Sistema Filho.');
        return;
      }
      const data = await res.json();
      if (!controller.signal.aborted) setAnalyticsData(data);
    } catch {
      if (!controller.signal.aborted) setError('Falha de rede ao consultar a analítica empresarial.');
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [period, analyticsFetch]);

  const loadLive = useCallback(async () => {
    if (liveRequest.current || document.hidden) return;
    liveRequest.current = true;
    try {
      const res = await analyticsFetch(`/api/filho/analitica?${childPeriodQuery(period)}&formato=ao-vivo`);
      if (!res.ok) throw new Error('Monitoramento temporariamente indisponível.');
      if (res.ok) {
        const d = await res.json();
        setLiveData(Array.isArray(d.ao_vivo) ? d.ao_vivo : []);
      }
    } catch {
      setError('Monitoramento ao vivo temporariamente indisponível.');
    } finally { liveRequest.current = false; }
  }, [period, analyticsFetch]);

  const loadAlerts = useCallback(
    async (sync = false) => {
      try {
        if(sync && canTriage) await analyticsFetch('/api/analytics/child-alerts/sync',{method:'POST'});
        const qs = new URLSearchParams({
          type: alertTypeFilter,
          status: alertStatusFilter,
        });
        const res = await analyticsFetch(`/api/analytics/child-alerts?${qs.toString()}`);
        if (res.ok) {
          const d = await res.json();
          setAlerts(Array.isArray(d.items) ? d.items : []);
        }
        else setError('Não foi possível consultar os alertas (HTTP ' + res.status + ').');
      } catch {
        setError('Falha de rede ao consultar alertas.');
      }
    },
    [alertTypeFilter, alertStatusFilter, canTriage, analyticsFetch],
  );

  useEffect(() => {
    void loadAnalytics();
    void loadAlerts(can('captacao.triage'));
  }, [loadAnalytics, loadAlerts]);

  const loadQuestions = useCallback(async () => {
    try {
      const [res, verRes] = await Promise.all([
        analyticsFetch('/api/analytics/child-questions?includeInactive=1'),
        analyticsFetch('/api/analytics/child-questions/versions?limit=15'),
      ]);
      if (res.ok) {
        const d = await res.json();
        setQuestionsList(Array.isArray(d.items) ? d.items : []);
      }
      if (verRes.ok) {
        const vd = await verRes.json();
        setQuestionVersions(Array.isArray(vd.items) ? vd.items : []);
      }
    } catch {
      setQNotice('Não foi possível consultar perguntas e versões.');
    }
  }, [analyticsFetch]);

  useEffect(() => {
    if(canQuestions)void loadQuestions();
  }, [loadQuestions, canQuestions]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as { type?: string } | null;
      if (data?.type === 'adtis:child-diagnostic-saved') {
        void loadAnalytics();
        void loadLive();
        void loadAlerts(can('captacao.triage'));
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [loadAnalytics, loadLive, loadAlerts]);

  useEffect(() => {
    if (subTab !== 'ao_vivo') return;
    void loadLive();
    const timer = window.setInterval(() => void loadLive(), 10000);
    return () => window.clearInterval(timer);
  }, [subTab, loadLive]);

  const loadWorkbench = useCallback(async () => {
    setLoading(true);
    try {
      const res = await analyticsFetch('/api/analytics/evaluation/workbench');
      if (!res.ok) throw new Error("Laboratório indisponível (HTTP " + res.status + ").");
      const d = await res.json();
      setWorkbenchData(d);
    } catch (error: any) {
      setWorkbenchData(null);
      setLabNotice(error.message || "Laboratório indisponível.");
    } finally {
      setLoading(false);
    }
  }, []);

  const runServerSimulation = useCallback(async () => {
    setLabNotice(null);
    if (!canSimulate) return;
    try {
    const res = await analyticsFetch('/api/analytics/evaluation/simulate', {
      method: 'POST',
      body: JSON.stringify({
        companyName: simCompany,
        vertical: simVertical,
        maturity: simMaturity,
        alignment: simAlignment,
        readiness: simReadiness,
      }),
    });
    const d = await res.json().catch(() => ({}));
    if (res.ok && d?.simulation) {
      setSimResult(d.simulation);
      setLabNotice(`Simulação validada e registrada: ${d.simulation.weighted_score}/5 (${d.simulation.track}).`);
    } else setLabNotice(d?.message || d?.detail || 'Não foi possível executar a simulação.');
    } catch { setLabNotice('Falha de rede ao executar a simulação.'); }
  }, [simCompany, simVertical, simMaturity, simAlignment, simReadiness, canSimulate, analyticsFetch]);

  useEffect(() => {
    if (subTab === 'lab_inovacao' && canSimulate) void loadWorkbench();
  }, [subTab, loadWorkbench, canSimulate]);

  const openDiagnosticDetail = async (instance: string, person: string) => {
    detailRequest.current?.abort();
    const controller = new AbortController();
    detailRequest.current = controller;
    setOpportunityPassword('');
    setSelectedDiag({ instance, person });
    setDiagDetail(null);
    setOpportunityData(null);
    setOppNotice(null);
    setConvertNotice(null);
    setConvertDoc('');
    try {
      const [dRes, oRes] = await Promise.all([
        analyticsFetch(`/api/filho/diagnosticos/${encodeURIComponent(instance)}/${encodeURIComponent(person)}`, { signal: controller.signal }),
        analyticsFetch(`/api/filho/oportunidades/${encodeURIComponent(instance)}/${encodeURIComponent(person)}`, { signal: controller.signal }),
      ]);
      if (!dRes.ok) throw new Error('Diagnóstico indisponível.');
      if (controller.signal.aborted) return;
      if (dRes.ok) {
        const detail = await dRes.json();
        setDiagDetail(detail);
        const s1 = detail?.etapas?.['1']?.dados || {};
        setConvertEmail(detail?.identificacao?.email || s1.email || '');
        setConvertCity(s1.cidade || detail?.identificacao?.cidade || '');
      }
      if (oRes.ok) {
        const opp = await oRes.json();
        setOpportunityData(opp);
        if (opp?.state) setOppState(opp.state);
      }
    } catch {
      if (!controller.signal.aborted) setError('Falha ao carregar detalhe do diagnóstico.');
    }
  };

  const handleSaveOpportunity = async () => {
    if (!canAssign || !selectedDiag || !opportunityData) return;
    if (!opportunityPassword) { setOppNotice('Confirme sua senha para registrar a triagem.'); return; }
    if (oppReason.trim().length < 8) {
      setOppNotice('Informe uma justificativa de pelo menos 8 caracteres.');
      return;
    }
    setOppSaving(true);
    setOppNotice(null);
    try {
      await reauthenticate(opportunityPassword);
      const res = await analyticsFetch(
        `/api/filho/oportunidades/${encodeURIComponent(selectedDiag.instance)}/${encodeURIComponent(selectedDiag.person)}`,
        {
          method: 'POST',
          headers: { 'Idempotency-Key': crypto.randomUUID() },
          body: JSON.stringify({
            revision: Number(opportunityData.revision || 1),
            state: oppState,
            reason: oppReason.trim(),
          }),
        },
      );
      const data = await res.json();
      if (!res.ok) {
        setOppNotice(data?.detail || 'Não foi possível atualizar a oportunidade.');
        return;
      }
      setOpportunityData(data);
      setOppReason('');
      setOppNotice(`Oportunidade atualizada para ${data.state}.`);
      await loadAnalytics();
    } catch {
      setOppNotice('Erro de rede ao salvar triagem.');
    } finally {
      setOpportunityPassword('');
      setOppSaving(false);
    }
  };

  const handleExportCsv = async () => {
    const res = await analyticsFetch(`/api/filho/analitica?${childPeriodQuery(period)}&formato=csv`);
    if (!res.ok) { setError('Não foi possível exportar os diagnósticos.'); return; }
    const data = await res.json();
    if (!data?.csv) return;
    const blob = new Blob([data.csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = data.filename || 'adtis-analitica-do-sistema-filho.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleMarkAlertRead = async (alertId: string) => {
    if (!canTriage) return;
    const res = await analyticsFetch(`/api/analytics/child-alerts/${encodeURIComponent(alertId)}/read`, {
      method: 'POST',
    });
    if (res.ok) await loadAlerts(false);
  };

  const handleUpdateAlertStatus = async (alertId: string, status: ChildAlertItem['status']) => {
    if (!canTriage) return;
    const res = await analyticsFetch(`/api/analytics/child-alerts/${encodeURIComponent(alertId)}/status`, {
      method: 'POST',
      body: JSON.stringify({ status }),
    });
    if (res.ok) await loadAlerts(false);
  };

  const resetQuestionForm = () => {
    setEditingQId(null);
    setQStage(2);
    setQDim(0);
    setQKind('sn');
    setQOrder((questionsList.filter((x) => x.active).length || 16) + 1);
    setQPrompt('');
    setQActionNo('');
    setQTargetTypes('');
    setQTargetSectors('');
    setQOptions([
      ['Opção 1', 'Executar ação recomendada 1.'],
      ['Opção 2', 'Executar ação recomendada 2.'],
    ]);
  };

  const startEditQuestion = (item: ChildQuestionItem) => {
    setEditingQId(item.question_id);
    setQStage(item.stage);
    setQDim(item.dimension_index);
    setQKind(item.kind);
    setQOrder(item.sort_order);
    setQPrompt(item.prompt);
    setQActionNo(item.action_no);
    setQTargetTypes((item.target_types || []).join(', '));
    setQTargetSectors((item.target_sectors || []).join(', '));
    setQOptions(
      item.options.length > 0
        ? item.options.map((p) => [...p] as [string, string])
        : [['Opção 1', 'Executar ação recomendada 1.']],
    );
    setQNotice(null);
  };

  const handleSaveQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (qPrompt.trim().length < 3) {
      setQNotice('Informe o texto da pergunta (mínimo 3 caracteres).');
      return;
    }
    setQSaving(true);
    setQNotice(null);
    try {
      const payload = {
        sort_order: Number(qOrder) || 100,
        stage: qStage,
        dimension_index: qDim,
        kind: qKind,
        prompt: qPrompt.trim(),
        action_no: qKind === 'sn' ? qActionNo.trim() : '',
        options: qKind === 'ck' ? qOptions.filter((o) => o[0].trim()) : [],
        target_types: qTargetTypes,
        target_sectors: qTargetSectors,
      };
      const url = editingQId
        ? `/api/analytics/child-questions/${encodeURIComponent(editingQId)}`
        : '/api/analytics/child-questions';
      const res = await analyticsFetch(url, {
        method: editingQId ? 'PUT' : 'POST',
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setQNotice(data?.message || 'Não foi possível salvar a pergunta.');
        return;
      }
      setQNotice(editingQId ? 'Pergunta atualizada no PostgreSQL ✓' : 'Nova pergunta criada no PostgreSQL ✓');
      resetQuestionForm();
      setFormRevision((n) => n + 1);
      await loadQuestions();
    } catch {
      setQNotice('Falha de rede ao salvar pergunta.');
    } finally {
      setQSaving(false);
    }
  };

  const handleToggleQuestionActive = async (item: ChildQuestionItem) => {
    const res = item.active
      ? await analyticsFetch(`/api/analytics/child-questions/${encodeURIComponent(item.question_id)}`, {
          method: 'DELETE',
        })
      : await analyticsFetch(`/api/analytics/child-questions/${encodeURIComponent(item.question_id)}`, {
          method: 'PUT',
          body: JSON.stringify({ active: true }),
        });
    if (res.ok) {
      setFormRevision((n) => n + 1);
      await loadQuestions();
    }
  };

  const handleResetDefaults = async () => {
    setQSaving(true);
    setQNotice(null);
    try {
      const res = await analyticsFetch('/api/analytics/child-questions/reset', { method: 'POST' });
      if (res.ok) {
        setQNotice('16 perguntas oficiais restauradas no PostgreSQL ✓');
        resetQuestionForm();
        setFormRevision((n) => n + 1);
        await loadQuestions();
      }
    } finally {
      setQSaving(false);
    }
  };

  const handleSeedLocal = async () => {
    if (!canSeed) return;
    setSeedingLocal(true);
    setSeedNotice(null);
    try {
      const res = await analyticsFetch('/api/analytics/child-seed-local', { method: 'POST' });
      const d = await res.json().catch(() => ({}));
      if (res.ok) {
        setSeedNotice(`Dados locais populados (${d.seeded ?? 0} organizações) ✓`);
        await Promise.all([loadAnalytics(), loadLive(), loadAlerts(true)]);
      } else {
        setSeedNotice(d?.message || 'Não foi possível popular dados locais.');
      }
    } finally {
      setSeedingLocal(false);
    }
  };

  const handleDuplicateQuestion = async (item: ChildQuestionItem) => {
    setQSaving(true);
    setQNotice(null);
    try {
      const res = await analyticsFetch('/api/analytics/child-questions', {
        method: 'POST',
        body: JSON.stringify({
          sort_order: item.sort_order + 1,
          stage: item.stage,
          dimension_index: item.dimension_index,
          kind: item.kind,
          prompt: `${item.prompt} (cópia)`.slice(0, 350),
          action_no: item.action_no,
          options: item.options,
        }),
      });
      if (res.ok) {
        setQNotice('Pergunta duplicada com sucesso ✓');
        setFormRevision((n) => n + 1);
        await loadQuestions();
      }
    } finally {
      setQSaving(false);
    }
  };

  const handleMoveQuestion = async (item: ChildQuestionItem, delta: -1 | 1) => {
    const siblings = questionsList.filter((q) => (showArchivedQ || q.active) && q.stage === item.stage);
    const idx = siblings.findIndex((q) => q.question_id === item.question_id);
    const swap = siblings[idx + delta];
    if (!swap) return;
    setQSaving(true);
    try {
      const orderA = swap.sort_order === item.sort_order ? item.sort_order + delta : swap.sort_order;
      const orderB = item.sort_order;
      await Promise.all([
        analyticsFetch(`/api/analytics/child-questions/${encodeURIComponent(item.question_id)}`, {
          method: 'PUT',
          body: JSON.stringify({ sort_order: Math.max(1, orderA) }),
        }),
        analyticsFetch(`/api/analytics/child-questions/${encodeURIComponent(swap.question_id)}`, {
          method: 'PUT',
          body: JSON.stringify({ sort_order: Math.max(1, orderB) }),
        }),
      ]);
      setFormRevision((n) => n + 1);
      await loadQuestions();
    } finally {
      setQSaving(false);
    }
  };

  const handleConvertToStartup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canConvert || !selectedDiag || !diagDetail) return;
    const s1 = diagDetail?.etapas?.['1']?.dados || {};
    const orgName = String(diagDetail?.identificacao?.organizacao || s1.organizacao || '').trim();
    const contactName = String(diagDetail?.identificacao?.nome || s1.responsavel || '').trim();
    const sector = String(s1.setor || 'Tecnologia').trim();
    if (convertDoc.trim() && !cnpjValido(convertDoc)) {
      setConvertNotice('CNPJ inválido. Confira os números ou deixe em branco para informar depois.');
      return;
    }
    if (!orgName || !contactName || !convertEmail.trim() || !convertCity.trim()) {
      setConvertNotice('Preencha e-mail e cidade para enviar à triagem. O CNPJ é opcional; CPF não é aceito.');
      return;
    }
    setConverting(true);
    setConvertNotice(null);
    try {
      const res = await analyticsFetch('/api/filho/convert-to-startup', {
        method: 'POST', headers: { 'Idempotency-Key': crypto.randomUUID() },
        body: JSON.stringify({instanceId:selectedDiag.instance,personId:selectedDiag.person,revision:opportunityData?.revision,reason:`Conversão autorizada do diagnóstico ${orgName}.`,name:orgName,sector,city:convertCity.trim(),documentType:convertDoc.trim()?'CNPJ':'',document:soDigitos(convertDoc),contactName,email:convertEmail.trim(),stage:convertStage}),
      });
      const data=await res.json().catch(()=>({}));
      if(!res.ok){setConvertNotice(data.detail || data.message || 'Não foi possível converter.');return;}
      setOpportunityData(data.opportunity);
      setConvertNotice(`Startup "${orgName}" criada e vinculada à oportunidade.`);
      await loadAnalytics();
    } catch {
      setConvertNotice('Erro de rede ao converter diagnóstico em startup.');
    } finally {
      setConverting(false);
    }
  };

  // Metodologia DISEC Meta 4: média 1–5 por pilar normalizada por (n−1)/4; nota 0,4M+0,4A+0,2P;
  // trilha pelo quadrante (corte 60 em Maturidade e Alinhamento). Prontidão só ordena.
  const pilar100 = (v: number) => Math.max(0, Math.min(100, ((v - 1) / 4) * 100));
  const liveScore = Number((pilar100(simMaturity) * 0.4 + pilar100(simAlignment) * 0.4 + pilar100(simReadiness) * 0.2).toFixed(2));
  const liveTrack =
    pilar100(simMaturity) >= 60
      ? pilar100(simAlignment) >= 60 ? 'CONVERTER' : 'CONECTAR'
      : pilar100(simAlignment) >= 60 ? 'DESENVOLVER' : 'NUTRIR';
  const publishedStartups = (workbenchData?.startups || []).filter((startup: any) => startup.overall != null);
  const compareStartup = publishedStartups.find((startup: any) => startup.id === compareStartupId);
  const baseline = workbenchData?.portfolio_baseline || null;
  const reference = compareStartup?.pillars ?? baseline;
  const referenceName = compareStartup?.name ?? 'Média dos resultados publicados';
  const referenceValues = [reference?.maturity, reference?.alignment, reference?.readiness]
    .map((value) => typeof value === 'number' ? Number((value / 20).toFixed(2)) : null);

  const radarOption = {
    tooltip: { trigger: 'item' as const },
    legend: {
      bottom: 0,
      textStyle: { fontSize: 11, color: '#0D2925' },
      data: [
        simCompany || 'Simulação Atual',
        'Meta Trilha CONVERTER (4.0)',
        ...(referenceValues.every((value) => value !== null) ? [referenceName] : []),
      ],
    },
    radar: {
      indicator: [
        { name: 'Maturidade (40%)', max: 5 },
        { name: 'Alinhamento DISEC (40%)', max: 5 },
        { name: 'Prontidão (20%)', max: 5 },
      ],
      radius: '62%',
    },
    series: [
      {
        type: 'radar' as const,
        data: [
          {
            value: [simMaturity, simAlignment, simReadiness],
            name: simCompany || 'Simulação Atual',
            itemStyle: { color: '#14574B' },
            areaStyle: { color: 'rgba(20, 87, 75, 0.22)' },
          },
          {
            value: [4, 4, 4],
            name: 'Meta Trilha CONVERTER (4.0)',
            itemStyle: { color: '#2F9B83' },
            lineStyle: { type: 'dashed' as const },
          },
          ...(referenceValues.every((value) => value !== null) ? [{
            value: referenceValues,
            name: referenceName,
            itemStyle: { color: '#D97706' },
          }] : []),
        ],
      },
    ],
  };

  const radarTableRows = [
    {
      pilar: 'Maturidade (40%)',
      simulacao: simMaturity,
      meta_converter: 4.0,
      comparativo: referenceValues[0],
    },
    {
      pilar: 'Alinhamento DISEC (40%)',
      simulacao: simAlignment,
      meta_converter: 4.0,
      comparativo: referenceValues[1],
    },
    {
      pilar: 'Prontidão (20%)',
      simulacao: simReadiness,
      meta_converter: 4.0,
      comparativo: referenceValues[2],
    },
  ];

  const metrics = analyticsData?.metricas || {};
  const funnel: any[] = Array.isArray(analyticsData?.funil) ? analyticsData.funil : [];
  const questions: any[] = Array.isArray(analyticsData?.perguntas) ? analyticsData.perguntas : [];
  const diags: DiagnosticSummaryRow[] = Array.isArray(analyticsData?.diagnosticos?.items)
    ? analyticsData.diagnosticos.items
    : [];

  return (
    <div className="space-y-4">
      {/* Barra horizontal contextual (sem segunda sidebar) */}
      <div className="bg-white border border-[#E1EAE6] rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Áreas do Diagnóstico Empresarial">
          {(
            [
              { id: 'inteligencia', label: 'Inteligência analítica e histórico', icon: Database },
              { id: 'resumo', label: 'Resumo & Funil', icon: Activity },
              { id: 'lab_inovacao', label: 'Laboratório DISEC & Captação', icon: Sparkles },
              { id: 'ao_vivo', label: `Ao Vivo (${liveData.length})`, icon: Users },
              { id: 'diagnosticos', label: `Diagnósticos & Oportunidades (${diags.length})`, icon: ClipboardList },
              { id: 'alertas', label: `Alertas (${alerts.filter((a) => a.status === 'NOVO').length} novos)`, icon: Bell },
              { id: 'perguntas_crud', label: `Gerenciar Perguntas (${questionsList.filter((q) => q.active).length})`, icon: ListChecks },
              { id: 'acessar', label: 'Acessar Sistema Filho (Formulário)', icon: FileEdit },
            ] as const
          ).filter(tab => tab.id !== 'perguntas_crud' || canQuestions).filter(tab => tab.id !== 'lab_inovacao' || canSimulate).map((tab) => {
            const Icon = tab.icon;
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSubTab(tab.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                  active
                    ? 'bg-[#14574B] text-white'
                    : 'bg-[#F1F5F3] text-[#0D2925] hover:bg-[#E1EAE6]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={period}
            onChange={(e) => setPeriod(e.target.value as '24h' | '7d' | '30d')}
            aria-label="Período do diagnóstico"
            className="px-2.5 py-1.5 text-xs bg-[#F1F5F3] border border-[#E1EAE6] rounded-md text-[#0D2925]"
          >
            <option value="24h">Hoje (America/Fortaleza)</option>
            <option value="7d">Últimos 7 dias de calendário</option>
            <option value="30d">Últimos 30 dias de calendário</option>
          </select>
          <button
            type="button"
            onClick={() => {
              void loadAnalytics();
              void loadAlerts(can('captacao.triage'));
            }}
            className="px-2.5 py-1.5 text-xs font-medium bg-white border border-[#E1EAE6] hover:bg-[#F1F5F3] rounded-md inline-flex items-center gap-1"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Atualizar</span>
          </button>
          <button
            type="button"
            onClick={() => void handleExportCsv()}
            className="px-2.5 py-1.5 text-xs font-semibold bg-[#14574B] text-white hover:bg-[#0E3A34] rounded-md inline-flex items-center gap-1"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            disabled={seedingLocal || !canSeed}
            onClick={() => void handleSeedLocal()}
            className="px-2.5 py-1.5 text-xs font-medium bg-[#F1F5F3] border border-[#E1EAE6] hover:border-[#14574B] text-[#0D2925] rounded-md inline-flex items-center gap-1 disabled:opacity-60"
          >
            <Database className="w-3.5 h-3.5 text-[#14574B]" aria-hidden="true" />
            <span>{seedingLocal ? 'Populando...' : 'Popular Dados Locais'}</span>
          </button>
          <a
            href="/diagnostico"
            target="_blank"
            rel="noopener noreferrer"
            className="px-2.5 py-1.5 text-xs font-semibold bg-white border border-[#14574B] text-[#14574B] hover:bg-[#F1F5F3] rounded-md inline-flex items-center gap-1"
          >
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Abrir Sistema Filho (/diagnostico)</span>
          </a>
        </div>
      </div>

      {seedNotice && (
        <div role="status" className="bg-[#F1F5F3] border border-[#14574B]/30 text-[#0D2925] rounded-lg px-4 py-2 text-xs">
          {seedNotice}
        </div>
      )}

      {error && (
        <div role="alert" className="bg-red-50 border border-red-200 text-red-900 rounded-lg px-4 py-3 text-xs">
          {error}
        </div>
      )}

      {subTab === 'inteligencia' && <ChildAnalyticsReport session={session} />}

      {subTab === 'acessar' && (
        <div className="space-y-3">
          <div className="bg-white border border-[#E1EAE6] rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <Link2 className="w-4 h-4 text-[#14574B]" aria-hidden="true" />
              <span className="font-semibold text-[#0D2925]">Link de Campanha (UTM):</span>
              <select
                value={utmSource}
                onChange={(e) => {
                  setUtmSource(e.target.value);
                  setUtmCopied(false);
                }}
                aria-label="Origem UTM"
                className="px-2 py-1 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
              >
                <option value="instagram">Instagram</option>
                <option value="whatsapp">WhatsApp</option>
                <option value="linkedin">LinkedIn</option>
                <option value="email">E-mail</option>
                <option value="evento">Evento</option>
              </select>
              <input
                type="text"
                value={utmCampaign}
                onChange={(e) => {
                  setUtmCampaign(e.target.value);
                  setUtmCopied(false);
                }}
                placeholder="Nome da campanha"
                aria-label="Campanha UTM"
                className="px-2 py-1 border border-[#E1EAE6] rounded bg-[#F1F5F3] w-40"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <code className="px-2 py-1 bg-[#F1F5F3] border border-[#E1EAE6] rounded text-[11px] text-[#0D2925]">
                {`/diagnostico?utm_source=${encodeURIComponent(utmSource)}&utm_campaign=${encodeURIComponent(utmCampaign || 'geral')}`}
              </code>
              <button
                type="button"
                onClick={() => {
                  const full = `${window.location.origin}/diagnostico?utm_source=${encodeURIComponent(utmSource)}&utm_campaign=${encodeURIComponent(utmCampaign || 'geral')}`;
                  void navigator.clipboard?.writeText(full);
                  setUtmCopied(true);
                }}
                className="px-2.5 py-1 bg-[#14574B] text-white rounded font-semibold inline-flex items-center gap-1"
              >
                <Copy className="w-3 h-3" aria-hidden="true" />
                <span>{utmCopied ? 'Link copiado ✓' : 'Copiar link'}</span>
              </button>
            </div>
          </div>
          <div className="bg-white border border-[#E1EAE6] rounded-lg overflow-hidden">
            <iframe
              key={formRevision}
              src={`/pages/sistema-filho.html?_rev=${formRevision}`}
              title="Sistema Filho — Diagnóstico Empresarial"
              className="w-full min-h-[780px] h-[calc(100vh-210px)] border-0 bg-white"
            />
          </div>
        </div>
      )}

      {subTab === 'perguntas_crud' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <form
            onSubmit={event => void attempt(handleSaveQuestion(event))}
            className="lg:col-span-5 bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-3 text-xs"
          >
            <div className="flex items-center justify-between border-b border-[#E1EAE6] pb-2">
              <h3 className="text-sm font-bold text-[#0D2925]">
                {editingQId ? 'Editar Pergunta' : 'Nova Pergunta no Diagnóstico'}
              </h3>
              {editingQId && (
                <button
                  type="button"
                  onClick={resetQuestionForm}
                  className="text-xs text-[#14574B] underline"
                >
                  Cancelar edição
                </button>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2">
              <label className="space-y-1">
                <span className="font-semibold text-[#4A6560]">Etapa</span>
                <select
                  value={qStage}
                  onChange={(e) => setQStage(Number(e.target.value) as 2 | 3 | 4)}
                  className="w-full px-2 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
                >
                  <option value={2}>Etapa 2 (Parte 1)</option>
                  <option value={3}>Etapa 3 (Parte 2)</option>
                  <option value={4}>Etapa 4 (Parte 3)</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="font-semibold text-[#4A6560]">Tipo</span>
                <select
                  value={qKind}
                  onChange={(e) => setQKind(e.target.value as 'sn' | 'ck')}
                  className="w-full px-2 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
                >
                  <option value="sn">Sim / Não</option>
                  <option value="ck">Múltipla escolha</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="font-semibold text-[#4A6560]">Ordem</span>
                <input
                  type="number"
                  min={1}
                  max={999}
                  value={qOrder}
                  onChange={(e) => setQOrder(Number(e.target.value) || 1)}
                  className="w-full px-2 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
                />
              </label>
            </div>

            <label className="block space-y-1">
              <span className="font-semibold text-[#4A6560]">Dimensão</span>
              <select
                value={qDim}
                onChange={(e) => setQDim(Number(e.target.value) as 0 | 1 | 2 | 3 | 4)}
                className="w-full px-2 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
              >
                {DIMENSION_LABELS.map((label, idx) => (
                  <option key={label} value={idx}>
                    {label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="font-semibold text-[#4A6560]">Enunciado da pergunta</span>
              <textarea
                rows={2}
                value={qPrompt}
                onChange={(e) => setQPrompt(e.target.value)}
                placeholder="Ex.: A organização acompanha indicadores mensais de satisfação?"
                className="w-full px-2.5 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
              />
            </label>

            {qKind === 'sn' ? (
              <label className="block space-y-1">
                <span className="font-semibold text-[#4A6560]">Ação recomendada (se responder Não)</span>
                <textarea
                  rows={2}
                  value={qActionNo}
                  onChange={(e) => setQActionNo(e.target.value)}
                  placeholder="Ex.: Defina uma pesquisa mensal simples de satisfação."
                  className="w-full px-2.5 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
                />
              </label>
            ) : (
              <div className="space-y-2 border border-[#E1EAE6] rounded p-2.5 bg-[#F1F5F3]/50">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#0D2925]">Opções de múltipla escolha</span>
                  <button
                    type="button"
                    onClick={() => setQOptions([...qOptions, ['', '']])}
                    className="px-2 py-0.5 bg-white border border-[#E1EAE6] rounded inline-flex items-center gap-1"
                  >
                    <Plus className="w-3 h-3" aria-hidden="true" />
                    <span>Opção</span>
                  </button>
                </div>
                {qOptions.map((pair, idx) => (
                  <div key={idx} className="grid grid-cols-11 gap-1.5 items-center">
                    <input
                      value={pair[0]}
                      onChange={(e) => {
                        const next = qOptions.map((x, j) => (j === idx ? ([e.target.value, x[1]] as [string, string]) : x));
                        setQOptions(next);
                      }}
                      placeholder="Rótulo da opção"
                      className="col-span-5 px-2 py-1 border border-[#E1EAE6] rounded bg-white"
                    />
                    <input
                      value={pair[1]}
                      onChange={(e) => {
                        const next = qOptions.map((x, j) => (j === idx ? ([x[0], e.target.value] as [string, string]) : x));
                        setQOptions(next);
                      }}
                      placeholder="Ação recomendada"
                      className="col-span-5 px-2 py-1 border border-[#E1EAE6] rounded bg-white"
                    />
                    <button
                      type="button"
                      disabled={qOptions.length <= 1}
                      onClick={() => setQOptions(qOptions.filter((_, j) => j !== idx))}
                      className="col-span-1 p-1 text-red-700 hover:bg-red-50 rounded disabled:opacity-30"
                      aria-label="Remover opção"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <label className="block space-y-1">
                <span className="font-semibold text-[#4A6560]">Tipos alvo (opcional, vírgula)</span>
                <input
                  type="text"
                  value={qTargetTypes}
                  onChange={(e) => setQTargetTypes(e.target.value)}
                  placeholder="Ex.: Startup, ONG ou OSC"
                  className="w-full px-2 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-semibold text-[#4A6560]">Setores alvo (opcional, vírgula)</span>
                <input
                  type="text"
                  value={qTargetSectors}
                  onChange={(e) => setQTargetSectors(e.target.value)}
                  placeholder="Ex.: Tecnologia, Saúde"
                  className="w-full px-2 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
                />
              </label>
            </div>

            {qNotice && (
              <p className="text-xs font-medium text-[#14574B]" role="status">
                {qNotice}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="submit"
                disabled={qSaving}
                className="px-3 py-1.5 bg-[#14574B] text-white rounded font-semibold hover:bg-[#0E3A34] disabled:opacity-50"
              >
                {qSaving ? 'Salvando...' : editingQId ? 'Salvar Alterações' : 'Criar Pergunta'}
              </button>
              <button
                type="button"
                disabled={qSaving}
                onClick={() => void handleResetDefaults()}
                className="px-2.5 py-1.5 bg-white border border-[#E1EAE6] text-[#4A6560] hover:text-[#0D2925] rounded inline-flex items-center gap-1"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                <span>Restaurar 16 Padrão</span>
              </button>
            </div>
          </form>

          <div className="lg:col-span-7 bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#0D2925]">
                Catálogo de Perguntas ({questionsList.filter((q) => showArchivedQ || q.active).length})
              </h3>
              <label className="inline-flex items-center gap-1.5 text-xs text-[#4A6560] cursor-pointer">
                <input
                  type="checkbox"
                  checked={showArchivedQ}
                  onChange={(e) => setShowArchivedQ(e.target.checked)}
                  className="accent-[#14574B]"
                />
                <span>Mostrar arquivadas</span>
              </label>
            </div>

            <div className="space-y-2 max-h-[640px] overflow-y-auto pr-1">
              {questionsList
                .filter((q) => showArchivedQ || q.active)
                .map((item, idx) => (
                  <div
                    key={item.question_id}
                    className={`border rounded-md p-2.5 flex flex-wrap items-start justify-between gap-2 ${
                      item.active ? 'border-[#E1EAE6] bg-white' : 'border-dashed border-gray-300 bg-gray-50 opacity-75'
                    }`}
                  >
                    <div className="space-y-0.5 max-w-[75%]">
                      <div className="font-semibold text-[#0D2925]">
                        #{idx + 1} · {item.prompt}
                      </div>
                      <div className="text-[#4A6560]">
                        Etapa {item.stage} · {DIMENSION_LABELS[item.dimension_index]} ·{' '}
                        <strong>{item.kind === 'ck' ? `Múltipla escolha (${item.options.length})` : 'Sim/Não'}</strong>
                        {' · '}Ordem {item.sort_order}
                        {!item.active && ' · ARQUIVADA'}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      <button
                        type="button"
                        disabled={qSaving}
                        onClick={() => void attempt(handleMoveQuestion(item, -1))}
                        title="Mover para cima"
                        aria-label="Mover pergunta para cima"
                        className="p-1 border border-[#E1EAE6] rounded bg-white hover:bg-[#F1F5F3] disabled:opacity-40"
                      >
                        <ArrowUp className="w-3 h-3" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={qSaving}
                        onClick={() => void attempt(handleMoveQuestion(item, 1))}
                        title="Mover para baixo"
                        aria-label="Mover pergunta para baixo"
                        className="p-1 border border-[#E1EAE6] rounded bg-white hover:bg-[#F1F5F3] disabled:opacity-40"
                      >
                        <ArrowDown className="w-3 h-3" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={qSaving}
                        onClick={() => void attempt(handleDuplicateQuestion(item))}
                        className="px-2 py-1 border border-[#E1EAE6] rounded bg-white hover:bg-[#F1F5F3] inline-flex items-center gap-1"
                      >
                        <Copy className="w-3 h-3" aria-hidden="true" />
                        <span>Duplicar</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => startEditQuestion(item)}
                        className="px-2 py-1 border border-[#E1EAE6] rounded bg-[#F1F5F3] hover:bg-[#E1EAE6] inline-flex items-center gap-1"
                      >
                        <Pencil className="w-3 h-3" aria-hidden="true" />
                        <span>Editar</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void attempt(handleToggleQuestionActive(item))}
                        className="px-2 py-1 border border-[#E1EAE6] rounded bg-white hover:bg-[#F1F5F3] inline-flex items-center gap-1"
                      >
                        <Archive className="w-3 h-3" aria-hidden="true" />
                        <span>{item.active ? 'Arquivar' : 'Reativar'}</span>
                      </button>
                    </div>
                  </div>
                ))}
            </div>

            {questionVersions.length > 0 && (
              <div className="pt-3 border-t border-[#E1EAE6] space-y-1.5">
                <div className="font-bold text-[#0D2925]">Histórico de Versões do Catálogo</div>
                <div className="space-y-1 max-h-36 overflow-y-auto">
                  {questionVersions.map((v) => (
                    <div key={v.version_id} className="flex items-center justify-between text-[11px] text-[#4A6560] bg-[#F1F5F3] rounded px-2 py-1">
                      <span>
                        <strong>v{v.version_number}</strong> · {v.change_summary}
                      </span>
                      <span>
                        {v.actor_email} · {formatTimestamp(v.created_at, timezone)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {subTab === 'resumo' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
            {[
              { label: `Online agora (${analyticsData?.janela_presenca ?? '—'}s)`, value: metrics.online ?? 0 },
              { label: 'Sessões totais', value: metrics.sessoes ?? 0 },
              { label: 'Iniciados', value: metrics.iniciados ?? 0 },
              { label: 'Concluídos', value: metrics.concluidos ?? 0 },
              { label: 'Conclusão (%)', value: `${metrics.taxa_conclusao ?? 0}%` },
              { label: 'Desistência (%)', value: `${metrics.taxa_desistencia ?? 0}%` },
              { label: 'Tempo médio (s)', value: metrics.tempo_medio ?? 0 },
              { label: 'Tempo mediano (s)', value: metrics.tempo_mediano ?? 0 },
              { label: 'Contatos solicitados', value: metrics.contatos ?? 0 },
              { label: 'Oportunidades', value: metrics.oportunidades ?? 0 },
              { label: 'Identificados', value: metrics.identificados ?? 0 },
              { label: 'Retornos', value: metrics.retornos ?? 0 },
            ].map((kpi) => (
              <div key={kpi.label} className="bg-white border border-[#E1EAE6] rounded-lg p-3">
                <div className="text-[11px] text-[#4A6560]">{kpi.label}</div>
                <div className="text-lg font-bold font-mono tabular-nums text-[#0D2925] mt-1">{kpi.value}</div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-2">
              <h3 className="text-sm font-bold text-[#0D2925]">Funil por Etapa (Sistema Filho)</h3>
              {funnel.length === 0 ? (
                <p className="text-xs text-[#4A6560]">Nenhum evento de etapa registrado neste período.</p>
              ) : (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[#E1EAE6] text-left text-[#4A6560]">
                      <th className="py-1.5">Etapa</th>
                      <th className="py-1.5">Entradas</th>
                      <th className="py-1.5">Conclusões</th>
                      <th className="py-1.5">Conversão</th>
                    </tr>
                  </thead>
                  <tbody>
                    {funnel.map((f) => (
                      <tr key={f.etapa} className="border-b border-[#F1F5F3]">
                        <td className="py-1.5 font-semibold">Etapa {f.etapa}</td>
                        <td className="py-1.5 font-mono">{f.entradas}</td>
                        <td className="py-1.5 font-mono">{f.conclusoes}</td>
                        <td className="py-1.5 font-mono">{f.conversao ?? 0}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-2">
              <h3 className="text-sm font-bold text-[#0D2925]">Perguntas com Maior Atrito / Tempo</h3>
              {questions.length === 0 ? (
                <p className="text-xs text-[#4A6560]">Sem métricas de tempo por pergunta neste período.</p>
              ) : (
                <div className="max-h-60 overflow-y-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-[#E1EAE6] text-left text-[#4A6560]">
                        <th className="py-1.5">Questão</th>
                        <th className="py-1.5">Média (s)</th>
                        <th className="py-1.5">Em branco</th>
                        <th className="py-1.5">Sinal</th>
                      </tr>
                    </thead>
                    <tbody>
                      {questions.slice(0, 12).map((q, idx) => (
                        <tr key={`${q.versao}-${q.indice}-${idx}`} className="border-b border-[#F1F5F3]">
                          <td className="py-1.5">#{q.indice} · {q.versao}</td>
                          <td className="py-1.5 font-mono">{q.media ?? 0}s</td>
                          <td className="py-1.5 font-mono">{q.em_branco_pct ?? 0}%</td>
                          <td className="py-1.5">
                            {q.trava ? (
                              <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-semibold">
                                Trava
                              </span>
                            ) : (
                              <span className="text-[#4A6560]">Normal</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {subTab === 'ao_vivo' && (
        <div className="bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#0D2925]">Visitantes em Preenchimento (Ao Vivo · 10s)</h3>
            <button
              type="button"
              onClick={() => void loadLive()}
              className="px-2.5 py-1 text-xs border border-[#E1EAE6] rounded bg-[#F1F5F3]"
            >
              Recarregar agora
            </button>
          </div>
          {liveData.length === 0 ? (
            <p className="text-xs text-[#4A6560]">Nenhuma sessão ativa no Sistema Filho nos últimos 15 segundos.</p>
          ) : (
            <pre className="text-xs bg-[#F1F5F3] p-3 rounded border border-[#E1EAE6] overflow-x-auto">
              {JSON.stringify(liveData, null, 2)}
            </pre>
          )}
        </div>
      )}

      {subTab === 'diagnosticos' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-2">
            <h3 className="text-sm font-bold text-[#0D2925]">Diagnósticos Recebidos do Sistema Filho</h3>
            {diags.length === 0 ? (
              <p className="text-xs text-[#4A6560]">Nenhum diagnóstico recebido no período.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[#E1EAE6] text-left text-[#4A6560]">
                      <th className="py-1.5">Organização</th>
                      <th className="py-1.5">Etapa</th>
                      <th className="py-1.5">Nível</th>
                      <th className="py-1.5">Ação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {diags.map((row) => (
                      <tr key={`${row.instancia}-${row.id}`} className="border-b border-[#F1F5F3]">
                        <td className="py-1.5 font-medium">{row.organizacao || row.id.slice(0, 8)}</td>
                        <td className="py-1.5 font-mono">{row.etapa}/5</td>
                        <td className="py-1.5">{row.nivel || 'Em andamento'}</td>
                        <td className="py-1.5">
                          <button
                            type="button"
                            onClick={() => void openDiagnosticDetail(row.instancia, row.id)}
                            className="px-2 py-0.5 text-[11px] bg-[#F1F5F3] hover:bg-[#E1EAE6] border border-[#E1EAE6] rounded inline-flex items-center gap-1"
                          >
                            <Eye className="w-3 h-3" aria-hidden="true" />
                            <span>Abrir</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-3">
            <h3 className="text-sm font-bold text-[#0D2925]">Detalhe & Triagem de Oportunidade</h3>
            {!selectedDiag ? (
              <p className="text-xs text-[#4A6560]">Selecione um diagnóstico ao lado para ver detalhes e triar a oportunidade.</p>
            ) : (
              <div className="space-y-3 text-xs">
                <div className="bg-[#F1F5F3] border border-[#E1EAE6] rounded p-2.5 space-y-1">
                  <div>
                    <strong>Instância:</strong> {selectedDiag.instance} · <strong>Etapa:</strong> {diagDetail?.etapa ?? '-'}
                  </div>
                  <div>
                    <strong>Resultado externo:</strong>{' '}
                    {diagDetail?.resultado ? `${diagDetail.resultado.nivel || ''} (${diagDetail.resultado.percentual ?? 0}%)` : 'Incompleto'}
                  </div>
                  <div>
                    <strong>Atualizado:</strong>{' '}
                    {diagDetail?.atualizado_em ? formatTimestamp(diagDetail.atualizado_em, timezone) : '-'}
                  </div>
                </div>

                {opportunityData && (
                  <div className="border border-[#E1EAE6] rounded p-3 space-y-2">
                    <div className="font-semibold text-[#14574B]">
                      Oportunidade atual: {opportunityData.state} (Rev. {opportunityData.revision})
                    </div>
                    <select
                      value={oppState}
                      disabled={!canAssign}
                      onChange={(e) => setOppState(e.target.value)}
                      className="w-full px-2.5 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
                    >
                      <option value="IDENTIFIED">IDENTIFIED</option>
                      <option value="TRIAGE">TRIAGE</option>
                      <option value="CONTACT">CONTACT</option>
                      <option value="ANALYSIS">ANALYSIS</option>
                      {canDecide && <option value="CONVERTED">CONVERTED</option>}
                      {canDecide && <option value="DISCARDED">DISCARDED</option>}
                    </select>
                    <input
                      type="text"
                      value={oppReason}
                      onChange={(e) => setOppReason(e.target.value)}
                      placeholder="Justificativa da triagem (mín. 8 caracteres)..."
                      className="w-full px-2.5 py-1.5 border border-[#E1EAE6] rounded"
                    />
                    <label className="grid gap-1">Confirme sua senha para triagem<input type="password" autoComplete="current-password" value={opportunityPassword} onChange={e => setOpportunityPassword(e.target.value)} disabled={!canAssign} className="w-full border rounded p-2" /></label>
                    <button
                      type="button"
                      disabled={oppSaving || !canAssign}
                      onClick={() => void handleSaveOpportunity()}
                      className="px-3 py-1.5 bg-[#14574B] text-white rounded font-semibold disabled:opacity-50"
                    >
                      {oppSaving ? 'Salvando...' : 'Salvar triagem (PostgreSQL)'}
                    </button>
                    {oppNotice && <div className="text-[#14574B] font-medium">{oppNotice}</div>}
                  </div>
                )}

                {diagDetail && canConvert && opportunityData?.state === "ANALYSIS" && !opportunityData?.companyId && (
                  <form onSubmit={event => void attempt(handleConvertToStartup(event))} className="border border-[#14574B]/30 bg-[#F1F5F3]/50 rounded p-3 space-y-2">
                    <div className="font-semibold text-[#0D2925] flex items-center gap-1.5">
                      <Rocket className="w-3.5 h-3.5 text-[#14574B]" aria-hidden="true" />
                      <span>Converter Diagnóstico em Startup na Triagem</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={convertDoc}
                        onChange={(e) => setConvertDoc(mascaraCnpj(e.target.value))}
                        aria-label="CNPJ (opcional)"
                        aria-invalid={Boolean(convertDoc.trim()) && !cnpjValido(convertDoc)}
                        placeholder="CNPJ (opcional) 00.000.000/0000-00"
                        className="col-span-2 px-2 py-1.5 border border-[#E1EAE6] rounded bg-white"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="email"
                        value={convertEmail}
                        onChange={(e) => setConvertEmail(e.target.value)}
                        placeholder="E-mail da startup"
                        className="px-2 py-1.5 border border-[#E1EAE6] rounded bg-white"
                      />
                      <input
                        type="text"
                        value={convertCity}
                        onChange={(e) => setConvertCity(e.target.value)}
                        placeholder="Cidade"
                        className="px-2 py-1.5 border border-[#E1EAE6] rounded bg-white"
                      />
                    </div>
                    <select
                      value={convertStage}
                      onChange={(e) => setConvertStage(e.target.value)}
                      aria-label="Estágio da startup"
                      className="w-full px-2 py-1.5 border border-[#E1EAE6] rounded bg-white"
                    >
                      <option value="Ideação">Ideação</option>
                      <option value="Validação">Validação</option>
                      <option value="Operação">Operação</option>
                      <option value="Tração">Tração</option>
                      <option value="Escala">Escala</option>
                    </select>
                    <button
                      type="submit"
                      disabled={converting}
                      className="px-3 py-1.5 bg-[#0D2925] text-white rounded font-semibold hover:bg-[#14574B] disabled:opacity-50"
                    >
                      {converting ? 'Enviando para Triagem...' : 'Enviar para Central de Análise'}
                    </button>
                    {convertNotice && <div className="text-[#14574B] font-medium">{convertNotice}</div>}
                  </form>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {subTab === 'alertas' && (
        <div className="bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#0D2925] flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-[#14574B]" aria-hidden="true" />
              <span>Alertas do Sistema Filho (Conclusão · Contato · Abandono)</span>
            </h3>
            <div className="flex flex-wrap gap-2 text-xs">
              <select
                value={alertTypeFilter}
                onChange={(e) => setAlertTypeFilter(e.target.value)}
                className="px-2 py-1 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
              >
                <option value="ALL">Todos os tipos</option>
                <option value="DIAGNOSTICO_CONCLUIDO">Diagnóstico concluído</option>
                <option value="SOLICITACAO_CONTATO">Solicitação de contato</option>
                <option value="ABANDONO_DETECTADO">Abandono detectado</option>
              </select>
              <select
                value={alertStatusFilter}
                onChange={(e) => setAlertStatusFilter(e.target.value)}
                className="px-2 py-1 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
              >
                <option value="ALL">Todos os status</option>
                <option value="NOVO">Novo</option>
                <option value="LIDO">Lido</option>
                <option value="EM_ATENDIMENTO">Em atendimento</option>
                <option value="RESOLVIDO">Resolvido</option>
              </select>
              <button
                type="button"
                disabled={!can('captacao.triage')}
                onClick={() => void loadAlerts(true)}
                className="px-2.5 py-1 bg-[#14574B] text-white rounded font-semibold"
              >
                Sincronizar
              </button>
            </div>
          </div>

          {alerts.length === 0 ? (
            <p className="text-xs text-[#4A6560]">Nenhum alerta registrado com os filtros atuais.</p>
          ) : (
            <div className="space-y-2">
              {alerts.map((al) => (
                <div
                  key={al.alert_id}
                  className="border border-[#E1EAE6] rounded-md p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="space-y-0.5">
                    <div className="font-semibold text-[#0D2925]">
                      [{al.alert_type}] {al.organization_name || al.instance_id}
                      {al.contact_channel ? ` · Canal: ${al.contact_channel}` : ''}
                    </div>
                    <div className="text-[#4A6560]">
                      Status: <strong>{al.status}</strong> · Prioridade: {al.priority}
                      {al.owner_id ? ` · Resp: ${al.owner_id}` : ''} · {formatTimestamp(al.created_at, timezone)}
                    </div>
                    {al.notes && <div className="text-[#0D2925]">{al.notes}</div>}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {can('captacao.triage') && al.status === 'NOVO' && (
                      <button
                        type="button"
                        disabled={!canTriage}
                            onClick={() => void attempt(handleMarkAlertRead(al.alert_id))}
                        className="px-2 py-1 border border-[#E1EAE6] rounded bg-[#F1F5F3] hover:bg-[#E1EAE6]"
                      >
                        Marcar lido
                      </button>
                    )}
                    {can('captacao.triage') && al.status !== 'EM_ATENDIMENTO' && al.status !== 'RESOLVIDO' && (
                      <button
                        type="button"
                        onClick={() => void attempt(handleUpdateAlertStatus(al.alert_id, 'EM_ATENDIMENTO'))}
                        className="px-2 py-1 border border-[#E1EAE6] rounded bg-white hover:bg-[#F1F5F3]"
                      >
                        Assumir
                      </button>
                    )}
                    {can('captacao.triage') && al.status !== 'RESOLVIDO' && (
                      <button
                        type="button"
                        onClick={() => void attempt(handleUpdateAlertStatus(al.alert_id, 'RESOLVIDO'))}
                        className="px-2 py-1 bg-[#14574B] text-white rounded inline-flex items-center gap-1"
                      >
                        <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                        <span>Resolver</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {subTab === 'lab_inovacao' && canSimulate && (
        <div className="space-y-4 text-xs">
          <p role="status" className="rounded border border-amber-300 bg-amber-50 p-3 text-amber-900">Cenário de simulação. Os valores editáveis não representam um diagnóstico recebido nem uma publicação oficial. A simulação só é registrada ao gerar o parecer.</p>
          {/* Bloco 1: Funil Inteligente de Captação & Análise */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            <div className="bg-white border border-[#E1EAE6] rounded-lg p-3">
              <div className="text-[#4A6560]">Diagnósticos Totais</div>
              <div className="text-lg font-bold text-[#0D2925] mt-1">
                {workbenchData?.funnel?.total_diagnostics ?? diags.length}
              </div>
            </div>
            <div className="bg-white border border-[#E1EAE6] rounded-lg p-3">
              <div className="text-[#4A6560]">Diagnósticos Concluídos</div>
              <div className="text-lg font-bold text-emerald-700 mt-1">
                {workbenchData?.funnel?.completed_diagnostics ?? 0}
              </div>
            </div>
            <div className="bg-white border border-[#E1EAE6] rounded-lg p-3">
              <div className="text-[#4A6560]">Leads Prioridade ALTA</div>
              <div className="text-lg font-bold text-amber-700 mt-1">
                {workbenchData?.funnel?.high_priority_leads ?? 0}
              </div>
            </div>
            <div className="bg-white border border-[#E1EAE6] rounded-lg p-3">
              <div className="text-[#4A6560]">Startups no Funil</div>
              <div className="text-lg font-bold text-[#0D2925] mt-1">
                {workbenchData?.funnel?.total_startups ?? 0}
              </div>
            </div>
            <div className="bg-white border border-[#E1EAE6] rounded-lg p-3">
              <div className="text-[#4A6560]">Avaliações Publicadas</div>
              <div className="text-lg font-bold text-[#14574B] mt-1">
                {workbenchData?.funnel?.published_evaluations ?? 0}
              </div>
            </div>
          </div>

          {labNotice && (
            <div className="bg-emerald-50 border border-emerald-200 text-[#0E3A34] rounded-lg px-4 py-2.5 font-medium">
              {labNotice}
            </div>
          )}

          {/* Bloco 2: Simulador DISEC "E Se?" + Radar + Copiloto */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-5 bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#0D2925]">Simulador DISEC "E Se?" & Comparador</h3>
                <span className="px-2 py-0.5 rounded bg-[#14574B] text-white font-bold">
                  {liveScore.toFixed(1)}/100 · {liveTrack}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="font-semibold">Empresa / Cenário</span>
                  <input
                    value={simCompany}
                    onChange={(e) => setSimCompany(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold">Vertical DISEC</span>
                  <select
                    value={simVertical}
                    onChange={(e) => setSimVertical(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
                  >
                    {(workbenchData?.verticals || [
                      { code: 'V1', name: 'V1 — IFA' },
                      { code: 'V2', name: 'V2 — Reativos Diagnóstico' },
                      { code: 'V3', name: 'V3 — Insumos Médico-Hospitalares' },
                      { code: 'V4', name: 'V4 — Soluções Digitais' },
                      { code: 'V5', name: 'V5 — Inovação Social' },
                      { code: 'V6', name: 'V6 — Ciência de Fronteira' },
                    ]).map((v: any) => (
                      <option key={v.code} value={v.code}>
                        {v.code} · {v.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="space-y-2.5 pt-1">
                <label className="block">
                  <div className="flex justify-between font-semibold">
                    <span>Maturidade (peso 40%)</span>
                    <span className="font-mono">{simMaturity.toFixed(1)} / 5.0</span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={5}
                    step={0.1}
                    value={simMaturity}
                    onChange={(e) => setSimMaturity(Number(e.target.value))}
                    className="w-full accent-[#14574B]"
                  />
                </label>
                <label className="block">
                  <div className="flex justify-between font-semibold">
                    <span>Alinhamento DISEC (peso 40%)</span>
                    <span className="font-mono">{simAlignment.toFixed(1)} / 5.0</span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={5}
                    step={0.1}
                    value={simAlignment}
                    onChange={(e) => setSimAlignment(Number(e.target.value))}
                    className="w-full accent-[#14574B]"
                  />
                </label>
                <label className="block">
                  <div className="flex justify-between font-semibold">
                    <span>Prontidão Operacional (peso 20%)</span>
                    <span className="font-mono">{simReadiness.toFixed(1)} / 5.0</span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={5}
                    step={0.1}
                    value={simReadiness}
                    onChange={(e) => setSimReadiness(Number(e.target.value))}
                    className="w-full accent-[#14574B]"
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <span className="font-semibold">Comparar no Radar com Empresa do Portfólio (opcional)</span>
                <select
                  value={compareStartupId}
                  onChange={(e) => setCompareStartupId(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
                >
                  <option value="">Média dos resultados publicados</option>
                  {publishedStartups.map((st: any) => (
                    <option key={st.id} value={st.id}>
                      {st.name} ({st.sector})
                    </option>
                  ))}
                </select>
              </label>

              <button
                type="button"
                onClick={() => void runServerSimulation()}
                className="w-full px-3 py-2 bg-[#14574B] text-white rounded font-semibold"
              >
                Gerar Parecer & Plano 30/60/90 (Auditar Simulação)
              </button>
            </div>

            <div className="lg:col-span-7 space-y-4">
              <EChartPanel
                title="Radar de Competitividade DISEC"
                subtitle="Comparação em tempo real entre o cenário simulado, a meta CONVERTER (4.0) e a referência comparativa"
                option={radarOption}
                height={270}
                tableColumns={[
                  { key: 'pilar', label: 'Pilar DISEC' },
                  { key: 'simulacao', label: 'Simulação', align: 'right' },
                  { key: 'meta_converter', label: 'Meta CONVERTER', align: 'right' },
                  { key: 'comparativo', label: 'Comparativo', align: 'right' },
                ]}
                tableRows={radarTableRows}
                csvFilename="adtis-radar-disec.csv"
                ariaSummary="Gráfico Radar comparando Maturidade, Alinhamento e Prontidão DISEC"
              />

              {simResult && (
                <div className="bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="font-bold text-[#0D2925]">
                      Copiloto de Parecer Técnico · {simResult.vertical} ({simResult.score_100}/100)
                    </h4>
                    <button
                      type="button"
                      onClick={() => {
                        const text = [
                          simResult.executive_opinion,
                          '',
                          ...(simResult.action_plan_30_60_90 || []).map(
                            (p: any) => `- ${p.horizon} (${p.focus}): ${p.deliverable}`,
                          ),
                        ].join('\n');
                        void navigator.clipboard?.writeText(text);
                        setCopiedOpinion(true);
                        setTimeout(() => setCopiedOpinion(false), 2000);
                      }}
                      className="px-2.5 py-1 border border-[#14574B] text-[#14574B] rounded font-semibold inline-flex items-center gap-1"
                    >
                      <Copy className="w-3 h-3" aria-hidden="true" />
                      <span>{copiedOpinion ? 'Copiado!' : 'Copiar Parecer + Plano'}</span>
                    </button>
                  </div>
                  <p className="text-[#2D4742] bg-[#F1F5F3] rounded p-2.5 leading-relaxed">
                    {simResult.executive_opinion}
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                    {(simResult.action_plan_30_60_90 || []).map((step: any) => (
                      <div key={step.horizon} className="border border-[#E1EAE6] rounded p-2.5 space-y-1">
                        <div className="font-bold text-[#14574B]">{step.horizon}</div>
                        <div className="font-semibold text-[#0D2925]">{step.focus}</div>
                        <div className="text-[#4A6560]">{step.deliverable}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Bloco 3: Pipeline de Leads Priorizados (Sistema Filho) + Conversão 1-Clique */}
          <div className="bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#0D2925]">
                Pipeline de Leads Priorizados por Score ({workbenchData?.leads?.length ?? 0})
              </h3>
              <span className="text-[#4A6560]">
                Lead Score automático (0–100), sugestão de Vertical V1–V6 e conversão direta para Startup
              </span>
            </div>

            {!workbenchData?.leads?.length ? (
              <p className="text-[#4A6560]">
                Nenhum diagnóstico captado ainda. Clique em <strong>Gerar dados demo no Postgres</strong> acima ou responda em <code>/diagnostico</code>.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-[#E1EAE6] text-left text-[#4A6560]">
                      <th className="py-2">Organização / Setor</th>
                      <th className="py-2">Lead Score</th>
                      <th className="py-2">Prioridade</th>
                      <th className="py-2">Vertical / Trilha Proj.</th>
                      <th className="py-2">Próxima Ação Recomendada</th>
                      <th className="py-2">Ações</th>
                    </tr>
                  </thead>
                  <tbody>
                    {workbenchData.leads.map((lead: any) => (
                      <tr key={`${lead.instance_id}:${lead.person_id}`} className="border-b border-[#F1F5F3] align-top">
                        <td className="py-2 pr-2">
                          <div className="font-bold text-[#0D2925]">{lead.organizacao}</div>
                          <div className="text-[#4A6560]">
                            {lead.setor} · Etapa {lead.stage}/5 ({lead.percentual}%)
                          </div>
                        </td>
                        <td className="py-2 pr-2 font-mono font-bold text-[#14574B]">{lead.lead_score}/100</td>
                        <td className="py-2 pr-2">
                          <span
                            className={`px-2 py-0.5 rounded font-semibold ${
                              lead.priority === 'ALTA'
                                ? 'bg-emerald-100 text-emerald-900'
                                : lead.priority === 'MEDIA'
                                  ? 'bg-amber-100 text-amber-900'
                                  : 'bg-gray-100 text-gray-800'
                            }`}
                          >
                            {lead.priority}
                          </span>
                        </td>
                        <td className="py-2 pr-2 font-mono">
                          {lead.suggested_vertical} · {lead.projected_track ?? (lead.probable_track ? `provável ${lead.probable_track}` : 'trilha após a N1')}
                        </td>
                        <td className="py-2 pr-2 text-[#4A6560]">{lead.recommended_next_step}</td>
                        <td className="py-2">
                          <div className="flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setSimCompany(lead.organizacao);
                                setSimVertical(lead.suggested_vertical);
                                const base = Number(((lead.percentual / 100) * 5).toFixed(1));
                                setSimMaturity(base || 3.0);
                                setSimAlignment(base ? Math.min(5, Number((base + 0.3).toFixed(1))) : 3.4);
                                setSimReadiness(base ? Math.max(0, Number((base - 0.2).toFixed(1))) : 2.8);
                              }}
                              className="px-2 py-1 border border-[#E1EAE6] rounded bg-[#F1F5F3] hover:bg-[#E1EAE6]"
                            >
                              Simular
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setSubTab('diagnosticos');
                                void openDiagnosticDetail(lead.instance_id,lead.person_id);
                              }}
                              className="px-2 py-1 bg-[#14574B] text-white rounded font-semibold"
                            >
                              Abrir oportunidade
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
