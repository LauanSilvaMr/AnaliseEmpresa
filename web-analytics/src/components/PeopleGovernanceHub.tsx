import { ACCESS_PROFILES } from '../../../frontend/src/access/profiles.js';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  FileCheck2,
  KeyRound,
  Lock,
  Mail,
  MessageSquarePlus,
  RefreshCw,
  RotateCcw,
  Shield,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Users,
  UsersRound,
  XCircle,
} from 'lucide-react';
import { useModuleFetch } from '../modules/shared/useModuleFetch';
import { hasInternalCapability } from '../../../shared/hub-access.mjs';
import { formatTimestamp } from '../utils/formatters';
import type { TimezoneOption } from '../../../shared/analyticsTypes';

type PeopleSubTab = 'accounts' | 'invite' | 'registrations' | 'teams' | 'permissions' | 'my_account';

interface PeopleGovernanceHubProps {
  timezone: TimezoneOption;
  session?: any;
}

interface PermissionOption {
  action: string;
  label: string;
  group: string;
  context: 'INTERNAL' | 'ENTERPRISE';
  scope: 'GLOBAL' | 'STARTUP';
  critical?: boolean;
}

const PERMISSION_CATALOG: PermissionOption[] = [
  // Empresas & Portfólio (INTERNAL)
  { action: 'startup.read', label: 'Consultar empresas e portfólio', group: 'Empresas & Portfólio', context: 'INTERNAL', scope: 'STARTUP' },
  { action: 'startup.create', label: 'Cadastrar nova empresa', group: 'Empresas & Portfólio', context: 'INTERNAL', scope: 'STARTUP' },
  { action: 'startup.analysis.create', label: 'Abrir análise inicial (Global)', group: 'Empresas & Portfólio', context: 'INTERNAL', scope: 'GLOBAL' },
  { action: 'startup.profile.write', label: 'Editar dados cadastrais da empresa', group: 'Empresas & Portfólio', context: 'INTERNAL', scope: 'STARTUP' },
  { action: 'registry.lookup', label: 'Consultar CNPJ / CEP externos', group: 'Empresas & Portfólio', context: 'INTERNAL', scope: 'STARTUP' },
  // Avaliação DISEC & Ranking (INTERNAL)
  { action: 'evaluation.read', label: 'Visualizar avaliações DISEC', group: 'DISEC & Ranking', context: 'INTERNAL', scope: 'STARTUP' },
  { action: 'evaluation.create', label: 'Iniciar avaliação DISEC', group: 'DISEC & Ranking', context: 'INTERNAL', scope: 'STARTUP' },
  { action: 'evaluation.triage', label: 'Executar triagem técnica', group: 'DISEC & Ranking', context: 'INTERNAL', scope: 'STARTUP' },
  { action: 'evaluation.edit', label: 'Editar critérios da análise', group: 'DISEC & Ranking', context: 'INTERNAL', scope: 'STARTUP' },
  { action: 'evaluation.disec.edit', label: 'Preencher pilares e evidências DISEC', group: 'DISEC & Ranking', context: 'INTERNAL', scope: 'STARTUP' },
  { action: 'evaluation.flag', label: 'Registrar alertas/red flags', group: 'DISEC & Ranking', context: 'INTERNAL', scope: 'STARTUP' },
  { action: 'evaluation.comment', label: 'Comentar parecer técnico', group: 'DISEC & Ranking', context: 'INTERNAL', scope: 'STARTUP' },
  { action: 'evaluation.submit_review', label: 'Enviar avaliação para revisão', group: 'DISEC & Ranking', context: 'INTERNAL', scope: 'STARTUP' },
  { action: 'evaluation.review', label: 'Revisar avaliação DISEC', group: 'DISEC & Ranking', context: 'INTERNAL', scope: 'STARTUP' },
  { action: 'evaluation.approve', label: 'Aprovar avaliação DISEC', group: 'DISEC & Ranking', context: 'INTERNAL', scope: 'STARTUP', critical: true },
  { action: 'evaluation.publish', label: 'Publicar resultado oficial DISEC', group: 'DISEC & Ranking', context: 'INTERNAL', scope: 'STARTUP', critical: true },
  { action: 'criteria.read', label: 'Ler critérios e metodologia', group: 'DISEC & Ranking', context: 'INTERNAL', scope: 'STARTUP' },
  { action: 'methodology.read', label: 'Consultar versões DISEC', group: 'DISEC & Ranking', context: 'INTERNAL', scope: 'STARTUP' },
  { action: 'methodology.simulate', label: 'Simular cenários DISEC', group: 'DISEC & Ranking', context: 'INTERNAL', scope: 'GLOBAL' },
  { action: 'ranking.read', label: 'Acessar Ranking Geral', group: 'DISEC & Ranking', context: 'INTERNAL', scope: 'STARTUP' },
  { action: 'reports.read', label: 'Gerar e ler relatórios', group: 'DISEC & Ranking', context: 'INTERNAL', scope: 'STARTUP' },
  // Captação, Acompanhamento & Documentos (INTERNAL)
  { action: 'captacao.read', label: 'Consultar captações e Sistema Filho', group: 'Captação & Acompanhamento', context: 'INTERNAL', scope: 'STARTUP' },
  { action: 'captacao.triage', label: 'Triar submissões de captação', group: 'Captação & Acompanhamento', context: 'INTERNAL', scope: 'STARTUP' },
  { action: 'captacao.assign', label: 'Atribuir responsáveis de captação', group: 'Captação & Acompanhamento', context: 'INTERNAL', scope: 'STARTUP', critical: true },
  { action: 'workflow.read', label: 'Consultar planos, metas e reuniões 360°', group: 'Captação & Acompanhamento', context: 'INTERNAL', scope: 'STARTUP' },
  { action: 'workflow.manage', label: 'Gerir planos, mentorias e interações', group: 'Captação & Acompanhamento', context: 'INTERNAL', scope: 'STARTUP' },
  { action: 'document.read', label: 'Consultar documentos da análise', group: 'Captação & Acompanhamento', context: 'INTERNAL', scope: 'STARTUP' },
  { action: 'document.request', label: 'Solicitar documentos à empresa', group: 'Captação & Acompanhamento', context: 'INTERNAL', scope: 'STARTUP' },
  { action: 'document.review', label: 'Aprovar/rejeitar documentos', group: 'Captação & Acompanhamento', context: 'INTERNAL', scope: 'STARTUP' },
  // Governança, Pessoas & Ambiente (INTERNAL)
  { action: 'account.read', label: 'Listar contas e solicitações', group: 'Pessoas & Governança', context: 'INTERNAL', scope: 'GLOBAL' },
  { action: 'account.status', label: 'Suspender/reativar contas', group: 'Pessoas & Governança', context: 'INTERNAL', scope: 'STARTUP', critical: true },
  { action: 'account.sessions.revoke', label: 'Revogar sessões de terceiros', group: 'Pessoas & Governança', context: 'INTERNAL', scope: 'STARTUP', critical: true },
  { action: 'invitation.create', label: 'Emitir convites de acesso', group: 'Pessoas & Governança', context: 'INTERNAL', scope: 'STARTUP', critical: true },
  { action: 'invitation.resend', label: 'Reenviar convites pendentes', group: 'Pessoas & Governança', context: 'INTERNAL', scope: 'STARTUP', critical: true },
  { action: 'invitation.revoke', label: 'Revogar convites pendentes', group: 'Pessoas & Governança', context: 'INTERNAL', scope: 'STARTUP', critical: true },
  { action: 'role.grant', label: 'Conceder papéis delegáveis', group: 'Pessoas & Governança', context: 'INTERNAL', scope: 'STARTUP', critical: true },
  { action: 'membership.manage', label: 'Vincular membros a empresas', group: 'Pessoas & Governança', context: 'INTERNAL', scope: 'STARTUP', critical: true },
  { action: 'team.manage', label: 'Gerir equipes internas', group: 'Pessoas & Governança', context: 'INTERNAL', scope: 'GLOBAL' },
  { action: 'audit.read', label: 'Consultar logs de auditoria', group: 'Pessoas & Governança', context: 'INTERNAL', scope: 'GLOBAL' },
  { action: 'environment.read', label: 'Inspecionar integrações e saúde', group: 'Pessoas & Governança', context: 'INTERNAL', scope: 'GLOBAL' },
  { action: 'analytics.access', label: 'Acessar Web Analytics', group: 'Monitoramento', context: 'INTERNAL', scope: 'GLOBAL' },
  { action: 'questionnaire.read', label: 'Consultar formulários', group: 'Formulários', context: 'INTERNAL', scope: 'GLOBAL' },
  { action: 'questionnaire.manage', label: 'Gerenciar formulários', group: 'Formulários', context: 'INTERNAL', scope: 'GLOBAL' },
  // Portal Empresa (ENTERPRISE)
  { action: 'enterprise.profile.read', label: 'Visualizar perfil da empresa', group: 'Portal Empresa', context: 'ENTERPRISE', scope: 'STARTUP' },
  { action: 'enterprise.profile.write', label: 'Atualizar dados cadastrais da empresa', group: 'Portal Empresa', context: 'ENTERPRISE', scope: 'STARTUP' },
  { action: 'enterprise.submission.read', label: 'Visualizar submissões de captação', group: 'Portal Empresa', context: 'ENTERPRISE', scope: 'STARTUP' },
  { action: 'enterprise.submission.write', label: 'Preencher e enviar formulários', group: 'Portal Empresa', context: 'ENTERPRISE', scope: 'STARTUP' },
  { action: 'enterprise.document.read', label: 'Consultar solicitações documentais', group: 'Portal Empresa', context: 'ENTERPRISE', scope: 'STARTUP' },
  { action: 'enterprise.document.write', label: 'Enviar evidências e documentos', group: 'Portal Empresa', context: 'ENTERPRISE', scope: 'STARTUP' },
  { action: 'enterprise.workflow.read', label: 'Acompanhar metas, plano e reuniões', group: 'Portal Empresa', context: 'ENTERPRISE', scope: 'STARTUP' },
  { action: 'enterprise.workflow.write', label: 'Interagir com equipe no plano 360°', group: 'Portal Empresa', context: 'ENTERPRISE', scope: 'STARTUP' },
  { action: 'enterprise.results.read', label: 'Consultar resultado DISEC publicado', group: 'Portal Empresa', context: 'ENTERPRISE', scope: 'STARTUP' },
  { action: 'enterprise.collaborator.manage', label: 'Gerir colaboradores da startup', group: 'Portal Empresa', context: 'ENTERPRISE', scope: 'STARTUP', critical: true },
  { action: 'enterprise.meeting.schedule', label: 'Agendar reuniões/mentorias', group: 'Portal Empresa', context: 'ENTERPRISE', scope: 'STARTUP' },
];

const INVITE_ROLE_OPTIONS = [
  {
    role: 'ANALISTA',
    context: 'INTERNAL' as const,
    label: 'Analista Geral (Interno)',
    defaultActions: [...ACCESS_PROFILES.ANALISTA.actions],
  },
  {
    role: 'ADMIN_DELEGADO',
    context: 'INTERNAL' as const,
    label: 'Administrador Delegado (Interno)',
    defaultActions: [...ACCESS_PROFILES.ADMIN_DELEGADO.actions],
  },
  {
    role: 'GESTOR_STARTUP',
    context: 'ENTERPRISE' as const,
    label: 'Usuário Empresa · Gestor da Startup (Portal Empresa)',
    defaultActions: [
      'enterprise.profile.read',
      'enterprise.profile.write',
      'enterprise.submission.read',
      'enterprise.submission.write',
      'enterprise.document.read',
      'enterprise.document.write',
      'enterprise.workflow.read',
      'enterprise.results.read',
      'enterprise.collaborator.manage',
    ],
  },
  {
    role: 'COLABORADOR',
    context: 'ENTERPRISE' as const,
    label: 'Usuário Empresa · Colaborador da Startup (Portal Empresa)',
    defaultActions: [
      'enterprise.profile.read',
      'enterprise.submission.read',
      'enterprise.submission.write',
      'enterprise.document.read',
      'enterprise.document.write',
      'enterprise.workflow.read',
    ],
  },
] as const;

export function PeopleGovernanceHub({ timezone, session }: PeopleGovernanceHubProps) {
  const analyticsFetch = useModuleFetch();
  const accountRequest = useRef<AbortController | null>(null);
  const can = (action: string) => hasInternalCapability(session, action);
  const canRead = can('account.read');
  const canInvite = can('invitation.create');
  const canResend = can('invitation.resend');
  const canRevokeInvite = can('invitation.revoke');
  const canReview = can('account.review');
  const canTeams = can('team.manage');
  const canStartups = can('startup.read');
  const canRecover = can('account.recovery.request');
  const canRevokeSessions = can('account.sessions.revoke');
  const [subTab, setSubTab] = useState<PeopleSubTab>('accounts');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const attempt = async (operation: Promise<unknown>) => {
    try { await operation; }
    catch (failure: any) { if (failure.name !== 'AbortError') setError(failure.message || 'Não foi possível concluir a operação.'); }
  };
  const [notice, setNotice] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [accounts, setAccounts] = useState<any[]>([]);
  const [accountSessionsMap, setAccountSessionsMap] = useState<Record<string, any[]>>({});
  const [registrations, setRegistrations] = useState<any[]>([]);
  const [regReasonMap, setRegReasonMap] = useState<Record<string, string>>({});
  const [teams, setTeams] = useState<any[]>([]);
  const [startupsList, setStartupsList] = useState<any[]>([]);
  const [startupFilter, setStartupFilter] = useState('');
  const [invitations, setInvitations] = useState<any[]>([]);
  const [permissionGroups, setPermissionGroups] = useState<any[]>([]);

  // Form: Convidar usuário
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteRole, setInviteRole] = useState<string>('ANALISTA');
  const [inviteActions, setInviteActions] = useState<string[]>([...INVITE_ROLE_OPTIONS[0].defaultActions]);
  const [inviteStartupId, setInviteStartupId] = useState('');
  const [inviteTeamId, setInviteTeamId] = useState('');
  const [inviteExpiresAt, setInviteExpiresAt] = useState('');
  const [inviteActivationPolicy, setInviteActivationPolicy] = useState<'SELF_SERVICE' | 'ADMIN_APPROVAL'>('SELF_SERVICE');
  const [inviteAdditionalVerif, setInviteAdditionalVerif] = useState(false);
  const [inviteNotes, setInviteNotes] = useState('');
  const [inviteSubmitting, setInviteSubmitting] = useState(false);

  // Form: Criar equipe
  const [teamName, setTeamName] = useState('');
  const [teamSubmitting, setTeamSubmitting] = useState(false);

  // Minha Conta & Segurança
  const [meInfo, setMeInfo] = useState<any>(null);
  const [mySessions, setMySessions] = useState<any[]>([]);
  const [mfaStatus, setMfaStatus] = useState<any>(null);
  const [mfaSetupSecret, setMfaSetupSecret] = useState<{ otpauthUri?: string; secret?: string } | null>(null);
  const [mfaCodeInput, setMfaCodeInput] = useState('');
  const [mfaPasswordConfirm, setMfaPasswordConfirm] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newPasswordConfirm, setNewPasswordConfirm] = useState('');
  const [revokeOthersOnPass, setRevokeOthersOnPass] = useState(true);
  const [pwSaving, setPwSaving] = useState(false);

  const loadAccounts = useCallback(async () => {
    if (!canRead) return;
    accountRequest.current?.abort();
    const controller = new AbortController();
    accountRequest.current = controller;
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        limit: '50',
        ...(searchQuery.trim() ? { q: searchQuery.trim() } : {}),
      });
      const res = await analyticsFetch(`/api/identity/accounts?${qs.toString()}`, { signal: controller.signal });
      if (!res.ok) {
        const b = await res.json().catch(() => ({}));
        setError(b?.detail || 'Não foi possível carregar contas.');
        return;
      }
      const d = await res.json();
      if (!controller.signal.aborted) setAccounts(Array.isArray(d.items) ? d.items : []);
    } catch {
      if (!controller.signal.aborted) setError('Falha de rede ao consultar contas.');
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [searchQuery, analyticsFetch, canRead]);

  const loadSecondary = useCallback(async () => {
    const resources = [
      [canRead, '/api/identity/registrations', setRegistrations, 'solicitações'],
      [canTeams, '/api/identity/teams', setTeams, 'equipes'],
      [canRead, '/api/identity/invitations', setInvitations, 'convites'],
      [canRead, '/api/identity/permission-groups', setPermissionGroups, 'grupos'],
      [canStartups, '/api/startups', setStartupsList, 'empresas'],
    ] as const;
    await Promise.all(resources.map(async ([allowed, path, update, title]) => {
      if (!allowed) { update([]); return; }
      try {
        const response = await analyticsFetch(path);
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data?.detail || data?.message || `Consulta de ${title} indisponível (HTTP ${response.status}).`);
        update(Array.isArray(data.items) ? data.items : Array.isArray(data) ? data : []);
      } catch (error: any) {
        if (error.name !== 'AbortError') setError(error.message || `Não foi possível consultar ${title}.`);
      }
    }));
  }, [analyticsFetch, canRead, canTeams, canStartups]);

  const loadMyAccount = useCallback(async () => {
    try {
      const [meRes, sessRes] = await Promise.all([
        analyticsFetch('/api/identity/me'),
        analyticsFetch('/api/identity/me/sessions'),
      ]);
      if (!meRes.ok || !sessRes.ok) throw new Error('Minha conta temporariamente indisponível.');
      if (meRes.ok) setMeInfo(await meRes.json());
      if (sessRes.ok) {
        const s = await sessRes.json();
        setMySessions(Array.isArray(s.items) ? s.items : []);
        setMfaStatus(s.mfa || null);
      }
    } catch {
      setError('Não foi possível consultar sua conta e sessões.');
    }
  }, [analyticsFetch]);

  useEffect(() => {
    void loadAccounts();
    void loadSecondary();
  }, [loadAccounts, loadSecondary]);

  useEffect(() => {
    if (subTab === 'my_account') void loadMyAccount();
  }, [subTab, loadMyAccount]);

  const handleRoleSelect = (roleValue: string) => {
    setInviteRole(roleValue);
    const meta = INVITE_ROLE_OPTIONS.find((r) => r.role === roleValue);
    if (meta) {
      setInviteActions([...meta.defaultActions]);
      if (meta.context === 'INTERNAL') {
        setInviteStartupId('');
      }
    }
  };

  const toggleInviteAction = (action: string) => {
    setInviteActions((prev) =>
      prev.includes(action) ? prev.filter((a) => a !== action) : [...prev, action],
    );
  };

  const handleSendInvite = async (e: FormEvent) => {
    e.preventDefault();
    if (!canInvite) return;
    setError(null);
    setNotice(null);
    const roleMeta = INVITE_ROLE_OPTIONS.find((r) => r.role === inviteRole) || INVITE_ROLE_OPTIONS[0];
    const scopedStartup = inviteStartupId.trim() || null;
    const validCatalogSet = new Set(
      PERMISSION_CATALOG.filter(
        (p) => p.context === roleMeta.context && !(p.scope === 'GLOBAL' && scopedStartup !== null),
      ).map((p) => p.action),
    );
    const actions = inviteActions.filter((a) => validCatalogSet.has(a));
    if (!inviteEmail.trim() || actions.length === 0) {
      setError('Informe um e-mail válido e selecione ao menos uma capacidade compatível.');
      return;
    }
    if (roleMeta.context === 'ENTERPRISE' && !scopedStartup) {
      setError('Selecione a empresa (Startup) vinculada para perfis do Portal Empresa.');
      return;
    }
    setInviteSubmitting(true);
    try {
      const expiresAtIso = inviteExpiresAt ? new Date(`${inviteExpiresAt}T23:59:59-03:00`).toISOString() : null;
      const res = await analyticsFetch('/api/identity/invitations', {
        method: 'POST',
        headers: { 'Idempotency-Key': crypto.randomUUID() },
        body: JSON.stringify({
          login: inviteEmail.trim(),
          fullName: inviteName.trim() || inviteEmail.trim(),
          role: roleMeta.role,
          context: roleMeta.context,
          startupId: scopedStartup,
          teamId: inviteTeamId || null,
          expiresAt: expiresAtIso,
          activationPolicy: inviteActivationPolicy,
          additionalVerification: inviteAdditionalVerif,
          actions,
          administrativeNotes: inviteNotes.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.detail || data?.message || 'Convite recusado pelo servidor.');
        return;
      }
      setNotice(
        data?.queued === true
          ? `Convite para ${inviteEmail.trim()} registrado e enfileirado (concessão parental validada pelo servidor).`
          : 'Convite registrado no PostgreSQL.',
      );
      setInviteEmail('');
      setInviteName('');
      setInviteNotes('');
      setInviteExpiresAt('');
      await loadSecondary();
    } catch {
      setError('Erro de rede ao enviar convite.');
    } finally {
      setInviteSubmitting(false);
    }
  };

  const handleInvitationAction = async (invId: string, action: 'resend' | 'revoke') => {
    if (action === 'resend' ? !canResend : !canRevokeInvite) return;
    setError(null);
    setNotice(null);
    const res = await analyticsFetch(`/api/identity/invitations/${encodeURIComponent(invId)}/${action}`, {
      method: 'POST',
      headers: { 'Idempotency-Key': crypto.randomUUID() },
      body: JSON.stringify({ phrase: null, confirmation: null, phraseExpiresAt: null }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(d?.detail || d?.message || `Falha ao ${action === 'resend' ? 'reenviar' : 'revogar'} convite.`);
      return;
    }
    setNotice(
      action === 'resend'
        ? 'Novo e-mail de convite com código de verificação enfileirado.'
        : 'Convite revogado com sucesso.',
    );
    await loadSecondary();
  };

  const handleInspectAccountSessions = async (accountId: string) => {
    if (!canRead) return;
    setError(null);
    const res = await analyticsFetch(`/api/identity/accounts/${encodeURIComponent(accountId)}/sessions`);
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(d?.detail || 'Não foi possível consultar sessões da conta.');
      return;
    }
    setAccountSessionsMap((prev) => ({ ...prev, [accountId]: Array.isArray(d.items) ? d.items : [] }));
  };

  const handleRevokeSessions = async (accountId: string) => {
    if (!canRevokeSessions) return;
    setError(null);
    setNotice(null);
    const res = await analyticsFetch(`/api/identity/accounts/${encodeURIComponent(accountId)}/sessions`, {
      method: 'POST',
      headers: { 'Idempotency-Key': crypto.randomUUID() },
      body: JSON.stringify({}),
    });
    if (res.ok) {
      setNotice(`Sessões da conta ${accountId} revogadas no servidor.`);
      await handleInspectAccountSessions(accountId);
    } else {
      const d = await res.json().catch(() => ({}));
      setError(d?.detail || 'Não foi possível revogar sessões (pode exigir reautenticação recente).');
    }
  };

  const handleAccountRecovery = async (accountId: string) => {
    if (!canRecover) return;
    setError(null);
    setNotice(null);
    const res = await analyticsFetch(`/api/identity/accounts/${encodeURIComponent(accountId)}/recovery`, {
      method: 'POST',
      headers: { 'Idempotency-Key': crypto.randomUUID() },
      body: JSON.stringify({ reason: 'Recuperação assistida pelo Superadmin' }),
    });
    const d = await res.json().catch(() => ({}));
    if (res.ok) {
      setNotice(`Link de recuperação por e-mail enfileirado para ${accountId}.`);
    } else {
      setError(d?.detail || 'Não foi possível emitir recuperação (verifique ADTIS_DELIVERY_KEY / reauth).');
    }
  };

  const handleAccountMfaReset = async (accountId: string) => {
    if (!canRecover) return;
    setError(null);
    setNotice(null);
    const res = await analyticsFetch(`/api/identity/accounts/${encodeURIComponent(accountId)}/mfa-reset`, {
      method: 'POST',
      headers: { 'Idempotency-Key': crypto.randomUUID() },
      body: JSON.stringify({ reason: 'Reset de dispositivo MFA autorizado pelo Superadmin' }),
    });
    const d = await res.json().catch(() => ({}));
    if (res.ok) {
      setNotice(`Dispositivo MFA da conta ${accountId} redefinido.`);
    } else {
      setError(d?.detail || 'Não foi possível redefinir MFA.');
    }
  };

  const handleReviewRegistration = async (reg: any, decision: 'APPROVED' | 'REJECTED') => {
    if (!canReview) return;
    setError(null);
    setNotice(null);
    const reason = (regReasonMap[reg.id] || '').trim() ||
      (decision === 'APPROVED'
        ? 'Solicitação validada e aprovada pela administração.'
        : 'Solicitação recusada após análise administrativa.');
    if (reason.length < 8) {
      setError('Informe uma justificativa com pelo menos 8 caracteres.');
      return;
    }
    const res = await analyticsFetch(`/api/identity/registrations/${encodeURIComponent(reg.id)}/review`, {
      method: 'POST',
      headers: { 'Idempotency-Key': crypto.randomUUID() },
      body: JSON.stringify({
        decision,
        revision: Number(reg.revision ?? 0),
        reason,
      }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(d?.detail || d?.message || 'Não foi possível concluir análise do cadastro.');
      return;
    }
    setNotice(
      decision === 'APPROVED'
        ? `Cadastro de ${reg.fullName || reg.login} aprovado.`
        : `Cadastro de ${reg.fullName || reg.login} rejeitado.`,
    );
    await Promise.all([loadAccounts(), loadSecondary()]);
  };

  const handleRequestComplement = async (reg: any) => {
    if (!canReview) return;
    setError(null);
    setNotice(null);
    const message = (regReasonMap[reg.id] || '').trim();
    if (message.length < 12) {
      setError('Para pedir complementação, digite uma mensagem de pelo menos 12 caracteres.');
      return;
    }
    const res = await analyticsFetch(`/api/identity/registrations/${encodeURIComponent(reg.id)}/complements`, {
      method: 'POST',
      headers: { 'Idempotency-Key': crypto.randomUUID() },
      body: JSON.stringify({
        revision: Number(reg.revision ?? 0),
        message,
      }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(d?.detail || d?.message || 'Não foi possível enviar pedido de complementação.');
      return;
    }
    setNotice(`Pedido de complementação enviado para ${reg.fullName || reg.login}.`);
    await loadSecondary();
  };

  const handleCreateTeam = async (e: FormEvent) => {
    e.preventDefault();
    if (!canTeams) return;
    if (!teamName.trim()) return;
    setError(null);
    setNotice(null);
    setTeamSubmitting(true);
    try {
      const res = await analyticsFetch('/api/identity/teams', {
        method: 'POST',
        headers: { 'Idempotency-Key': crypto.randomUUID() },
        body: JSON.stringify({ name: teamName.trim(), active: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.detail || 'Não foi possível criar a equipe.');
        return;
      }
      setNotice(`Equipe "${teamName.trim()}" salva no PostgreSQL.`);
      setTeamName('');
      await loadSecondary();
    } catch {
      setError('Falha de rede ao salvar equipe.');
    } finally {
      setTeamSubmitting(false);
    }
  };

  const handleRevokeMyOtherSessions = async () => {
    setError(null);
    setNotice(null);
    const res = await analyticsFetch('/api/identity/me/sessions/revoke-others', {
      method: 'POST',
      body: JSON.stringify({}),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(d?.detail || d?.message || 'Não foi possível encerrar outras sessões.');
      return;
    }
    setNotice(`${d.revoked ?? 0} outra(s) sessão(ões) encerrada(s) com segurança.`);
    await loadMyAccount();
  };

  const handleChangeOwnPassword = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (newPassword.length < 12) {
      setError('A nova senha deve ter pelo menos 12 caracteres.');
      return;
    }
    if (newPassword !== newPasswordConfirm) {
      setError('A confirmação da nova senha não confere.');
      return;
    }
    setPwSaving(true);
    try {
      const res = await analyticsFetch('/api/identity/me/password', {
        method: 'POST',
        body: JSON.stringify({
          currentPassword,
          newPassword,
          newPasswordConfirmation: newPasswordConfirm,
          revokeOthers: revokeOthersOnPass,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(d?.detail || d?.message || 'Não foi possível atualizar sua senha.');
        return;
      }
      setCurrentPassword('');
      setNewPassword('');
      setNewPasswordConfirm('');
      setNotice('Sua senha foi atualizada com sucesso no PostgreSQL.');
      await loadMyAccount();
    } finally {
      setPwSaving(false);
    }
  };

  const handleStartMfaSetup = async () => {
    setError(null);
    const res = await analyticsFetch('/api/auth/mfa/setup', {
      method: 'POST',
      body: JSON.stringify({}),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(d?.detail || d?.message || 'Não foi possível iniciar configuração MFA.');
      return;
    }
    setMfaSetupSecret(d);
  };

  const handleVerifyMfaSetup = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const res = await analyticsFetch('/api/auth/mfa/verify', {
      method: 'POST',
      body: JSON.stringify({ code: mfaCodeInput.trim(), password: mfaPasswordConfirm }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(d?.detail || d?.message || 'Código TOTP ou senha inválida.');
      return;
    }
    setMfaSetupSecret(null);
    setMfaCodeInput('');
    setMfaPasswordConfirm('');
    setNotice('Autenticador TOTP verificado e ativado na sessão atual.');
    await loadMyAccount();
  };

  return (
    <div className="space-y-4">
      {/* Abas horizontais internas (sem segunda sidebar) */}
      <div className="bg-white border border-[#E1EAE6] rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Gestão de Pessoas">
          {(
            [
              { id: 'accounts', label: `Contas (${accounts.length})`, icon: Users },
              { id: 'invite', label: `Convidar Usuário (${invitations.length})`, icon: UserPlus },
              { id: 'registrations', label: `Solicitações (${registrations.length})`, icon: FileCheck2 },
              { id: 'teams', label: `Equipes (${teams.length})`, icon: UsersRound },
              { id: 'permissions', label: `Grupos (${permissionGroups.length})`, icon: Shield },
              { id: 'my_account', label: 'Minha Conta & Segurança', icon: Lock },
            ] as const
          ).filter(t => t.id !== 'teams' || canTeams).map((t) => {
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

        <button
          type="button"
          onClick={() => {
            void loadAccounts();
            void loadSecondary();
            if (subTab === 'my_account') void loadMyAccount();
          }}
          className="px-2.5 py-1.5 text-xs font-medium bg-white border border-[#E1EAE6] hover:bg-[#F1F5F3] rounded-md inline-flex items-center gap-1"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>Atualizar</span>
        </button>
      </div>

      {error && (
        <div role="alert" className="bg-red-50 border border-red-200 text-red-900 rounded-lg px-4 py-3 text-xs">
          {error}
        </div>
      )}
      {notice && (
        <div className="bg-emerald-50 border border-emerald-200 text-[#0E3A34] rounded-lg px-4 py-3 text-xs font-medium">
          {notice}
        </div>
      )}

      {subTab === 'accounts' && (
        <div className="bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#0D2925]">Diretório Oficial de Contas</h3>
            <div className="flex gap-1.5">
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar por nome ou login..."
                className="px-2.5 py-1.5 text-xs border border-[#E1EAE6] rounded-md bg-[#F1F5F3]"
              />
              <button
                type="button"
                onClick={() => void loadAccounts()}
                className="px-3 py-1.5 text-xs font-semibold bg-[#14574B] text-white rounded-md"
              >
                Buscar
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#E1EAE6] text-left text-[#4A6560]">
                  <th className="py-2">Nome / ID</th>
                  <th className="py-2">Login</th>
                  <th className="py-2">Estado</th>
                  <th className="py-2">Atribuições</th>
                  <th className="py-2">Ações</th>
                </tr>
              </thead>
              <tbody>
                {accounts.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-4 text-center text-[#4A6560]">
                      Nenhuma conta retornada pela consulta atual.
                    </td>
                  </tr>
                ) : (
                  accounts.map((acc) => (
                    <tr key={acc.id} className="border-b border-[#F1F5F3] align-top">
                      <td className="py-2 font-semibold text-[#0D2925]">
                        <div>{acc.name || acc.id}</div>
                        <div className="text-[11px] font-mono text-[#4A6560]">
                          ID: {acc.id}
                          {acc.activeSessionCount !== undefined ? ` · ${acc.activeSessionCount} sessão(ões)` : ''}
                        </div>
                      </td>
                      <td className="py-2 font-mono text-[#4A6560]">{acc.login || '-'}</td>
                      <td className="py-2">
                        <span className="px-1.5 py-0.5 rounded bg-[#F1F5F3] font-semibold">
                          {acc.state || (acc.active ? 'ACTIVE' : 'SUSPENDED')}
                        </span>
                      </td>
                      <td className="py-2">
                        {Array.isArray(acc.assignments)
                          ? acc.assignments.map((a: any) => `${a.role}(${a.context})`).join(', ') || '-'
                          : '-'}
                      </td>
                      <td className="py-2 space-y-1">
                        <div className="flex flex-wrap gap-1">
                          <button
                            type="button"
                            onClick={() => void attempt(handleInspectAccountSessions(acc.id))}
                            className="px-2 py-1 text-[11px] border border-[#E1EAE6] rounded bg-white hover:bg-[#F1F5F3]"
                          >
                            Ver sessões
                          </button>
                          {acc.id !== 'lsnADMIN' && (
                            <>
                              <button
                                type="button"
                                disabled={!canRecover}
                                onClick={() => void attempt(handleAccountRecovery(acc.id))}
                                className="px-2 py-1 text-[11px] border border-[#E1EAE6] rounded bg-[#F1F5F3] hover:bg-[#E1EAE6] inline-flex items-center gap-1"
                              >
                                <Mail className="w-3 h-3" aria-hidden="true" />
                                <span>Recuperação</span>
                              </button>
                              <button
                                type="button"
                                disabled={!canRecover}
                                onClick={() => void attempt(handleAccountMfaReset(acc.id))}
                                className="px-2 py-1 text-[11px] border border-[#E1EAE6] rounded bg-[#F1F5F3] hover:bg-[#E1EAE6] inline-flex items-center gap-1"
                              >
                                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                                <span>Reset MFA</span>
                              </button>
                              <button
                                type="button"
                                disabled={!canRevokeSessions}
                                onClick={() => void attempt(handleRevokeSessions(acc.id))}
                                className="px-2 py-1 text-[11px] border border-red-200 text-red-900 rounded bg-red-50 hover:bg-red-100"
                              >
                                Revogar sessões
                              </button>
                            </>
                          )}
                        </div>
                        {Array.isArray(accountSessionsMap[acc.id]) && (
                          <div className="text-[11px] bg-[#F1F5F3] rounded px-2 py-1 text-[#4A6560]">
                            Sessões retornadas: {accountSessionsMap[acc.id].length}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'invite' && (() => {
        const selectedRoleMeta = INVITE_ROLE_OPTIONS.find((r) => r.role === inviteRole) || INVITE_ROLE_OPTIONS[0];
        const filteredStartups = startupsList.filter((st) => {
          const q = startupFilter.trim().toLowerCase();
          if (!q) return true;
          return `${st.name || ''} ${st.sector || ''} ${st.city || ''}`.toLowerCase().includes(q);
        });
        const scopedStartup = inviteStartupId.trim() || null;
        const availablePerms = PERMISSION_CATALOG.filter((p) => p.context === selectedRoleMeta.context);
        const groups = Array.from(new Set(availablePerms.map((p) => p.group)));
        const selectedValidCount = inviteActions.filter((a) =>
          availablePerms.some((p) => p.action === a && !(p.scope === 'GLOBAL' && scopedStartup !== null)),
        ).length;

        return (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <form onSubmit={event => void attempt(handleSendInvite(event))} className="lg:col-span-7 bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#0D2925]">Emitir Convite Oficial</h3>
                <span className="px-2 py-0.5 rounded bg-[#EEF3F1] text-[#14574B] font-semibold">
                  Contexto: {selectedRoleMeta.context}
                </span>
              </div>
              <p className="text-[#4A6560]">
                A concessão parental é resolvida e validada exclusivamente pelo servidor com base na sua autoridade efetiva. O acesso só é ativado após verificação de e-mail por código e definição de senha.
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label className="font-semibold">E-mail institucional / login (@adtis.org.br)</label>
                  <input
                    type="email"
                    required
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    placeholder="nome.sobrenome@adtis.org.br"
                    className="w-full px-2.5 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-semibold">Nome completo</label>
                  <input
                    type="text"
                    required
                    value={inviteName}
                    onChange={(e) => setInviteName(e.target.value)}
                    placeholder="Nome completo"
                    className="w-full px-2.5 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label className="font-semibold">Perfil e Contexto</label>
                  <select
                    aria-label="Perfil e Contexto do convite"
                    value={inviteRole}
                    onChange={(e) => handleRoleSelect(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
                  >
                    {INVITE_ROLE_OPTIONS.map((opt) => (
                      <option key={opt.role} value={opt.role}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="font-semibold">Equipe interna (opcional)</label>
                  <select
                    aria-label="Equipe interna"
                    value={inviteTeamId}
                    onChange={(e) => setInviteTeamId(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
                  >
                    <option value="">Sem equipe específica</option>
                    {teams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {(selectedRoleMeta.context === 'ENTERPRISE' || scopedStartup) && (
                <div className="border border-[#D5E2DD] bg-[#F7FAF8] rounded-md p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="font-semibold text-[#0D2925]">
                      Empresa Associada (Obrigatória para Usuário Empresa)
                    </label>
                    <input
                      type="search"
                      value={startupFilter}
                      onChange={(e) => setStartupFilter(e.target.value)}
                      placeholder="Buscar startup..."
                      className="px-2 py-1 border border-[#E1EAE6] rounded bg-white text-[11px]"
                    />
                  </div>
                  <select
                    aria-label="Empresa associada ao convite"
                    required={selectedRoleMeta.context === 'ENTERPRISE'}
                    value={inviteStartupId}
                    onChange={(e) => setInviteStartupId(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-[#E1EAE6] rounded bg-white"
                  >
                    <option value="">Selecione a empresa...</option>
                    {filteredStartups.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.name} {st.sector ? `(${st.sector})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                <div className="space-y-1">
                  <label className="font-semibold">Vigência (opcional)</label>
                  <input
                    type="date"
                    value={inviteExpiresAt}
                    onChange={(e) => setInviteExpiresAt(e.target.value)}
                    className="w-full px-2 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-semibold">Política de ativação</label>
                  <select
                    aria-label="Política de ativação"
                    value={inviteActivationPolicy}
                    onChange={(e) => setInviteActivationPolicy(e.target.value as 'SELF_SERVICE' | 'ADMIN_APPROVAL')}
                    className="w-full px-2 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
                  >
                    <option value="SELF_SERVICE">Autoativação após e-mail + senha</option>
                    <option value="ADMIN_APPROVAL">Aprovação administrativa prévia</option>
                  </select>
                </div>
                <label className="flex items-center gap-2 pt-5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={inviteAdditionalVerif}
                    onChange={(e) => setInviteAdditionalVerif(e.target.checked)}
                  />
                  <span className="font-semibold">Exigir verificação adicional</span>
                </label>
              </div>

              <div className="space-y-2 border border-[#E1EAE6] rounded-md p-3 bg-[#FAFCFB]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-[#0D2925]">
                    Editor de Permissões por Grupo ({selectedValidCount} selecionadas)
                  </span>
                  <button
                    type="button"
                    onClick={() => handleRoleSelect(inviteRole)}
                    className="px-2 py-0.5 border border-[#E1EAE6] rounded bg-white text-[11px]"
                  >
                    Restaurar padrão do perfil
                  </button>
                </div>
                <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                  {groups.map((grpName) => (
                    <div key={grpName} className="space-y-1">
                      <div className="font-semibold text-[#14574B] text-[11px] uppercase tracking-wide">{grpName}</div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-1">
                        {availablePerms
                          .filter((p) => p.group === grpName)
                          .map((perm) => {
                            const disabledByScope = perm.scope === 'GLOBAL' && scopedStartup !== null;
                            const checked = !disabledByScope && inviteActions.includes(perm.action);
                            return (
                              <label
                                key={perm.action}
                                className={`flex items-start gap-1.5 p-1.5 rounded border text-[11px] ${
                                  disabledByScope
                                    ? 'opacity-45 bg-gray-50 border-gray-200 cursor-not-allowed'
                                    : checked
                                      ? 'bg-[#EEF5F2] border-[#14574B]/40 cursor-pointer'
                                      : 'bg-white border-[#E1EAE6] cursor-pointer'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  disabled={disabledByScope}
                                  checked={checked}
                                  onChange={() => toggleInviteAction(perm.action)}
                                />
                                <span className="leading-tight">
                                  <span className="font-semibold text-[#0D2925] block">{perm.label}</span>
                                  <span className="font-mono text-[10px] text-[#4A6560]">
                                    {perm.action} · {perm.scope}
                                    {perm.critical ? ' · CRÍTICA' : ''}
                                  </span>
                                </span>
                              </label>
                            );
                          })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <label className="font-semibold">Justificativa administrativa</label>
                <input
                  type="text"
                  value={inviteNotes}
                  onChange={(e) => setInviteNotes(e.target.value)}
                  placeholder="Motivo institucional da concessão..."
                  className="w-full px-2.5 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
                />
              </div>

              <div className="rounded-md bg-[#F1F5F3] border border-[#E1EAE6] p-2.5 text-[11px] text-[#0D2925]">
                <strong>Resumo pré-envio:</strong> Perfil <code>{selectedRoleMeta.role}</code> ({selectedRoleMeta.context}) ·{' '}
                {scopedStartup ? 'Escopo restrito à startup selecionada' : 'Escopo institucional global'} ·{' '}
                {selectedValidCount} capacidade(s) · Concessão parental validada automaticamente pelo servidor.
              </div>

              <button
                type="submit"
                disabled={inviteSubmitting || !canInvite}
                className="px-4 py-2 bg-[#14574B] text-white font-semibold rounded-md disabled:opacity-50"
              >
                {inviteSubmitting ? 'Registrando convite...' : 'Registrar convite oficial'}
              </button>
            </form>

            <div className="lg:col-span-5 bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-2 text-xs">
            <h3 className="text-sm font-bold text-[#0D2925]">Convites Registrados ({invitations.length})</h3>
            <div className="max-h-96 overflow-y-auto space-y-2">
              {invitations.length === 0 ? (
                <p className="text-[#4A6560]">Nenhum convite listado.</p>
              ) : (
                invitations.map((inv) => {
                  const state = inv.state || inv.status;
                  const canMutate = !['CONSUMED', 'REVOKED', 'EXPIRED'].includes(String(state || '').toUpperCase());
                  return (
                    <div key={inv.id} className="border border-[#E1EAE6] rounded p-2.5 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="font-semibold text-[#0D2925]">
                          {inv.fullName || inv.login} · <span className="font-mono">{state}</span>
                        </div>
                        {canMutate && (
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              disabled={!canResend}
                                onClick={() => void attempt(handleInvitationAction(inv.id, 'resend'))}
                              className="px-2 py-0.5 text-[11px] bg-[#14574B] text-white rounded"
                            >
                              Reenviar
                            </button>
                            <button
                              type="button"
                              disabled={!canRevokeInvite}
                                onClick={() => void attempt(handleInvitationAction(inv.id, 'revoke'))}
                              className="px-2 py-0.5 text-[11px] border border-red-300 text-red-800 rounded"
                            >
                              Revogar
                            </button>
                          </div>
                        )}
                      </div>
                      <div className="text-[#4A6560]">
                        {inv.login} · {inv.role} ({inv.context})
                        {inv.createdAt ? ` · ${formatTimestamp(inv.createdAt, timezone)}` : ''}
                      </div>
                    </div>
                  );
                })
              )}
              </div>
            </div>
          </div>
        );
      })()}

      {subTab === 'registrations' && (
        <div className="bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#0D2925]">
              Fila de Solicitações de Cadastro ({registrations.length})
            </h3>
            <span className="text-[#4A6560]">Aprovação, recusa ou pedido de complementação</span>
          </div>
          {registrations.length === 0 ? (
            <p className="text-[#4A6560]">Nenhuma solicitação de cadastro encontrada.</p>
          ) : (
            <div className="space-y-3">
              {registrations.map((reg) => {
                const isPending = reg.state === 'PENDING_REVIEW';
                return (
                  <div key={reg.id} className="border border-[#E1EAE6] rounded-lg p-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-bold text-[#0D2925] text-sm">{reg.fullName || reg.login}</span>
                        <span className="ml-2 font-mono text-[#4A6560]">{reg.login}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        {reg.protocol && (
                          <span className="px-2 py-0.5 rounded bg-[#F1F5F3] font-mono">
                            Protocolo: {reg.protocol}
                          </span>
                        )}
                        <span
                          className={`px-2 py-0.5 rounded font-semibold ${
                            reg.state === 'APPROVED'
                              ? 'bg-emerald-100 text-emerald-900'
                              : reg.state === 'REJECTED'
                                ? 'bg-red-100 text-red-900'
                                : 'bg-amber-100 text-amber-900'
                          }`}
                        >
                          {reg.state}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-[#4A6560]">
                      <div>
                        <strong>Organização:</strong> {reg.organization || '-'}
                      </div>
                      <div>
                        <strong>Telefone:</strong> {reg.phone || '-'}
                      </div>
                      <div>
                        <strong>Origem:</strong> {reg.source || 'SELF'} (rev. {reg.revision ?? 0})
                      </div>
                    </div>
                    {reg.purpose && (
                      <div className="bg-[#F1F5F3] rounded p-2 text-[#0D2925]">
                        <strong>Finalidade:</strong> {reg.purpose}
                      </div>
                    )}

                    {isPending && (
                      <div className="pt-2 border-t border-[#E1EAE6] space-y-2">
                        <input
                          type="text"
                          value={regReasonMap[reg.id] || ''}
                          onChange={(e) =>
                            setRegReasonMap((prev) => ({ ...prev, [reg.id]: e.target.value }))
                          }
                          placeholder="Justificativa / mensagem ao solicitante (mínimo 8 caracteres para decisão, 12 para complementação)..."
                          className="w-full px-2.5 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
                        />
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={!canReview}
                                onClick={() => void attempt(handleReviewRegistration(reg, 'APPROVED'))}
                            className="px-3 py-1.5 bg-[#14574B] text-white rounded font-semibold inline-flex items-center gap-1"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Aprovar Cadastro</span>
                          </button>
                          <button
                            type="button"
                            disabled={!canReview}
                                onClick={() => void attempt(handleReviewRegistration(reg, 'REJECTED'))}
                            className="px-3 py-1.5 border border-red-300 text-red-800 rounded font-semibold inline-flex items-center gap-1"
                          >
                            <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Rejeitar</span>
                          </button>
                          {reg.canRequestComplement !== false && (
                            <button
                              type="button"
                              disabled={!canReview}
                                onClick={() => void attempt(handleRequestComplement(reg))}
                              className="px-3 py-1.5 border border-[#14574B] text-[#14574B] rounded font-semibold inline-flex items-center gap-1"
                            >
                              <MessageSquarePlus className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Pedir Complementação</span>
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {subTab === 'teams' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
          <form onSubmit={event => void attempt(handleCreateTeam(event))} className="bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-3">
            <h3 className="text-sm font-bold text-[#0D2925]">Criar Equipe</h3>
            <input
              type="text"
              value={teamName}
              onChange={(e) => setTeamName(e.target.value)}
              placeholder="Nome da equipe operacional..."
              className="w-full px-2.5 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
            />
            <button
              type="submit"
              disabled={teamSubmitting || !teamName.trim() || !canTeams}
              className="px-4 py-2 bg-[#14574B] text-white font-semibold rounded-md disabled:opacity-50"
            >
              {teamSubmitting ? 'Salvando...' : 'Criar equipe'}
            </button>
          </form>

          <div className="bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-2">
            <h3 className="text-sm font-bold text-[#0D2925]">Equipes Cadastradas ({teams.length})</h3>
            {teams.length === 0 ? (
              <p className="text-[#4A6560]">Nenhuma equipe cadastrada.</p>
            ) : (
              <ul className="space-y-1.5">
                {teams.map((t) => (
                  <li key={t.id} className="border border-[#E1EAE6] rounded p-2 flex justify-between">
                    <span className="font-semibold">{t.name}</span>
                    <span className="text-[#4A6560]">{t.active ? 'Ativa' : 'Inativa'}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {subTab === 'permissions' && (
        <div className="bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-3 text-xs">
          <h3 className="text-sm font-bold text-[#0D2925]">Grupos de Permissão ({permissionGroups.length})</h3>
          {permissionGroups.length === 0 ? (
            <p className="text-[#4A6560]">Nenhum grupo de permissão customizado cadastrado.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {permissionGroups.map((grp: any, idx: number) => (
                <div key={grp.id || grp.name || idx} className="border border-[#E1EAE6] rounded-lg p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#0D2925]">{grp.name || grp.label || grp.id}</span>
                    {grp.context && (
                      <span className="px-2 py-0.5 rounded bg-[#F1F5F3] font-mono text-[11px]">{grp.context}</span>
                    )}
                  </div>
                  {grp.description && <p className="text-[#4A6560]">{grp.description}</p>}
                  {Array.isArray(grp.actions) && (
                    <div className="flex flex-wrap gap-1">
                      {grp.actions.map((act: string) => (
                        <span key={act} className="px-1.5 py-0.5 rounded bg-[#F1F5F3] font-mono text-[11px]">
                          {act}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {subTab === 'my_account' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
          <div className="lg:col-span-6 space-y-4">
            <div className="bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-2">
              <div className="flex items-center gap-2 text-sm font-bold text-[#0D2925]">
                <UserCheck className="w-4 h-4 text-[#14574B]" aria-hidden="true" />
                <span>Identidade Conectada</span>
              </div>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <div>
                  <span className="text-[#4A6560]">Usuário:</span>{' '}
                  <strong>{meInfo?.actor?.name || meInfo?.actor?.id || '-'}</strong>
                </div>
                <div>
                  <span className="text-[#4A6560]">Login:</span>{' '}
                  <strong className="font-mono">{meInfo?.login || meInfo?.actor?.id || '-'}</strong>
                </div>
                <div>
                  <span className="text-[#4A6560]">Contexto Ativo:</span>{' '}
                  <strong>{meInfo?.activeContext?.type || meInfo?.actor?.role || '-'}</strong>
                </div>
                <div>
                  <span className="text-[#4A6560]">MFA Sessão:</span>{' '}
                  <strong>{meInfo?.actor?.mfaAuthenticated ? 'Verificado' : 'Fator 1'}</strong>
                </div>
              </div>
            </div>

            <div className="bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-bold text-[#0D2925]">
                  <ShieldCheck className="w-4 h-4 text-[#14574B]" aria-hidden="true" />
                  <span>Dispositivo Autenticador (MFA / TOTP)</span>
                </div>
                <span className="px-2 py-0.5 rounded bg-[#F1F5F3] font-semibold">
                  {mfaStatus?.enrolled ? 'TOTP Ativo' : mfaStatus?.required ? 'Pendente Setup' : 'Opcional'}
                </span>
              </div>
              {!mfaSetupSecret ? (
                <button
                  type="button"
                  onClick={() => void handleStartMfaSetup()}
                  className="px-3 py-1.5 border border-[#14574B] text-[#14574B] rounded font-semibold"
                >
                  Configurar / Renovar Autenticador TOTP
                </button>
              ) : (
                <form onSubmit={event => void attempt(handleVerifyMfaSetup(event))} className="space-y-2 border-t border-[#E1EAE6] pt-2">
                  {mfaSetupSecret.secret && (
                    <div className="bg-[#F1F5F3] p-2 rounded font-mono break-all">
                      Chave TOTP: {mfaSetupSecret.secret}
                    </div>
                  )}
                  <input
                    type="text"
                    required
                    value={mfaCodeInput}
                    onChange={(e) => setMfaCodeInput(e.target.value)}
                    placeholder="Código de 6 dígitos do aplicativo"
                    className="w-full px-2.5 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
                  />
                  <input
                    type="password"
                    value={mfaPasswordConfirm}
                    onChange={(e) => setMfaPasswordConfirm(e.target.value)}
                    placeholder="Senha atual (se solicitada)"
                    className="w-full px-2.5 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
                  />
                  <button type="submit" className="px-3 py-1.5 bg-[#14574B] text-white rounded font-semibold">
                    Confirmar Código TOTP
                  </button>
                </form>
              )}
            </div>

            <div className="bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#0D2925]">
                  Minhas Sessões Ativas ({mySessions.length})
                </h3>
                <button
                  type="button"
                  onClick={() => void handleRevokeMyOtherSessions()}
                  className="px-2.5 py-1 border border-red-300 text-red-800 rounded font-semibold"
                >
                  Encerrar outras sessões
                </button>
              </div>
              {mySessions.length === 0 ? (
                <p className="text-[#4A6560]">Nenhuma sessão listada no banco de autenticação.</p>
              ) : (
                <ul className="space-y-1.5">
                  {mySessions.map((s) => (
                    <li
                      key={s.id}
                      className="border border-[#E1EAE6] rounded px-2.5 py-2 flex items-center justify-between"
                    >
                      <div>
                        <span className="font-mono font-semibold">{s.id}...</span>
                        {s.isCurrent && (
                          <span className="ml-2 px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-900 font-semibold">
                            Sessão Atual
                          </span>
                        )}
                      </div>
                      <span className="text-[#4A6560]">
                        Expira: {formatTimestamp(s.expiresAt, timezone)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <form
            onSubmit={event => void attempt(handleChangeOwnPassword(event))}
            className="lg:col-span-6 bg-white border border-[#E1EAE6] rounded-lg p-4 space-y-3 h-fit"
          >
            <div className="flex items-center gap-2 text-sm font-bold text-[#0D2925]">
              <KeyRound className="w-4 h-4 text-[#14574B]" aria-hidden="true" />
              <span>Alterar Minha Senha</span>
            </div>
            <p className="text-[#4A6560]">
              Utilize ao menos 12 caracteres combinando letras maiúsculas, minúsculas, números e símbolos.
            </p>
            <label className="block space-y-1">
              <span className="font-semibold">Senha atual</span>
              <input
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-semibold">Nova senha (mínimo 12 caracteres)</span>
              <input
                type="password"
                required
                minLength={12}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-semibold">Confirmar nova senha</span>
              <input
                type="password"
                required
                minLength={12}
                value={newPasswordConfirm}
                onChange={(e) => setNewPasswordConfirm(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-[#E1EAE6] rounded bg-[#F1F5F3]"
              />
            </label>
            <label className="flex items-center gap-2 text-[#0D2925]">
              <input
                type="checkbox"
                checked={revokeOthersOnPass}
                onChange={(e) => setRevokeOthersOnPass(e.target.checked)}
              />
              <span>Encerrar automaticamente todas as outras sessões ativas ao trocar</span>
            </label>
            <button
              type="submit"
              disabled={pwSaving}
              className="px-4 py-2 bg-[#14574B] text-white rounded font-semibold disabled:opacity-50"
            >
              {pwSaving ? 'Atualizando senha...' : 'Atualizar Minha Senha'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
