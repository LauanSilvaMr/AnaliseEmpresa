/**
 * Perfis e funcionalidades do ADTIS, lidos das mesmas fontes que o servidor e a navegação usam:
 * shared/permissions.json (catálogo de permissões), frontend/src/access/profiles.js (perfis operacionais) e
 * frontend/src/shell/dashboard-registry.js (painéis). Nada aqui concede acesso: o servidor e o banco autorizam.
 */
import catalogo from '../../../../shared/permissions.json';
import { ACCESS_PROFILES } from '../../../../frontend/src/access/profiles.js';
import { DASHBOARDS, canAccessDashboard } from '../../../../frontend/src/shell/dashboard-registry.js';

export type Permissao = { action: string; scope: string; context: string; critical: boolean; delegable: boolean };
export const PERMISSOES = catalogo as Permissao[];

export type PerfilId = 'SUPERADMIN' | 'ANALISTA' | 'ADMIN_DELEGADO' | 'GESTOR_STARTUP' | 'COLABORADOR';
export type Perfil = { id: PerfilId; nome: string; resumo: string; cor: string; concedivel: boolean; contexto: 'INTERNAL' | 'ENTERPRISE'; acoes: string[] };

const todas = PERMISSOES.map((p) => p.action);
export const PERFIS: Perfil[] = [
  { id: 'SUPERADMIN', nome: 'Superadmin', resumo: 'Acesso total: contas, perfis, metodologia, e-mail global e todos os painéis.', cor: '#0E3A34', concedivel: true, contexto: 'INTERNAL', acoes: todas.filter((a) => PERMISSOES.find((p) => p.action === a)?.context === 'INTERNAL') },
  { id: 'ANALISTA', nome: 'Analista', resumo: 'Opera a Central de Análises, a triagem, o cadastro e a liberação de empresas.', cor: '#1F4E79', concedivel: true, contexto: 'INTERNAL', acoes: [...ACCESS_PROFILES.ANALISTA.actions] },
  { id: 'ADMIN_DELEGADO', nome: 'Visualização', resumo: 'Somente leitura dos painéis operacionais (perfil histórico, não concedido mais).', cor: '#5B6472', concedivel: false, contexto: 'INTERNAL', acoes: [...ACCESS_PROFILES.ADMIN_DELEGADO.actions] },
  { id: 'GESTOR_STARTUP', nome: 'Gestor da empresa', resumo: 'Responsável pela empresa no portal: perfil, documentos e colaboradores.', cor: '#B8611A', concedivel: false, contexto: 'ENTERPRISE', acoes: todas.filter((a) => a.startsWith('enterprise.')) },
  { id: 'COLABORADOR', nome: 'Colaborador', resumo: 'Colabora com a empresa no portal dentro do que o gestor delegou.', cor: '#8A5A00', concedivel: false, contexto: 'ENTERPRISE', acoes: ['enterprise.workflow.read', 'enterprise.workflow.write', 'enterprise.fields.read', 'enterprise.fields.write'] },
];
export const perfilPorId = (id: string) => PERFIS.find((p) => p.id === id);

/** Áreas do catálogo de permissões, com nomes em português. */
export const AREAS: Record<string, string> = {
  startup: 'Empresas', evaluation: 'Avaliações', ranking: 'Ranking', reports: 'Relatórios', retention: 'Retenção e lixeira',
  workflow: 'Acompanhamento', document: 'Documentos', captacao: 'Captação e diagnóstico', registry: 'Consulta CNPJ/CEP',
  criteria: 'Critérios', methodology: 'Metodologia DISEC', audit: 'Auditoria', environment: 'Ambiente do servidor',
  account: 'Contas', team: 'Equipes', questionnaire: 'Questionários', invitation: 'Convites', role: 'Perfis',
  membership: 'Vínculos', superadmin: 'Superadmin', principal: 'Identidade de acesso', enterprise: 'Portal da empresa', analytics: 'Análise de acessos',
};
export const areaDe = (acao: string) => acao.split('.')[0];

/** Sessão sintética de um perfil, só para perguntar ao registro quais painéis ele abre. */
function sessaoDoPerfil(p: Perfil) {
  return {
    actor: { id: 'perfil:' + p.id },
    activeContext: { type: p.contexto },
    assignments: [{ role: p.id, context: p.contexto }],
    capabilities: p.acoes.map((action) => ({ action, context: p.contexto, scope: { type: 'GLOBAL' } })),
  };
}
export type LinhaPainel = { id: string; titulo: string; exige: string[]; acesso: Record<PerfilId, boolean> };
export function matrizPaineis(): LinhaPainel[] {
  return DASHBOARDS.map((d: any) => ({
    id: d.id,
    titulo: d.title,
    exige: [...d.allOf, ...d.anyOf],
    acesso: Object.fromEntries(PERFIS.map((p) => [p.id, canAccessDashboard(sessaoDoPerfil(p), d.id)])) as Record<PerfilId, boolean>,
  }));
}

export type Concessao = { id: string; role: string; actions: string[]; context: string; startupId: string | null; parentId: string | null; expiresAt: string | null; revokedAt: string | null };
export type Conta = { id: string; name: string; role: string; active: boolean; login: string | null; state: 'ACTIVE' | 'SUSPENDED' | 'DISABLED'; revision: number; assignments: Concessao[] };

/** Fim de uma concessão em ms: sem prazo (null ou o "infinity" do PostgreSQL) vale Infinity. */
export function fimDe(valor: string | null | undefined) {
  if (!valor || /^\+?infinity$/i.test(valor)) return Infinity;
  const t = Date.parse(valor);
  return Number.isNaN(t) ? -Infinity : t;
}
export const vigente = (a: Concessao, agora = Date.now()) => !a.revokedAt && fimDe(a.expiresAt) > agora;
export const perfisVigentes = (c: Conta) => [...new Set(c.assignments.filter((a) => vigente(a)).map((a) => a.role))];
export const ESTADOS: Record<Conta['state'], { rotulo: string; chip: string }> = {
  ACTIVE: { rotulo: 'Ativa', chip: 'g' },
  SUSPENDED: { rotulo: 'Suspensa', chip: 'a' },
  DISABLED: { rotulo: 'Desativada', chip: 'r' },
};
/** A conta original do Superadmin é protegida pelo banco: não muda de estado nem perde concessões. */
export const CONTA_PROTEGIDA = 'lsnADMIN';

/** Concessão Superadmin vigente de quem está logado: é ela que assina (parentId) os novos perfis. */
export function concessaoRaiz(session: any, ate: number) {
  const lista: any[] = Array.isArray(session?.assignments) ? session.assignments : [];
  return lista.find((a) => a?.id && a.role === 'SUPERADMIN' && a.context === 'INTERNAL' && !a.startupId && !a.revokedAt && fimDe(a.expiresAt) >= ate) || null;
}

export function dataCurta(valor: string | null | undefined) {
  if (fimDe(valor) === Infinity) return 'Sem prazo';
  const d = new Date(String(valor));
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('pt-BR', { timeZone: 'America/Fortaleza' });
}
export function dataHora(valor: string | null | undefined) {
  if (!valor) return '—';
  const d = new Date(valor);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('pt-BR', { timeZone: 'America/Fortaleza', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
