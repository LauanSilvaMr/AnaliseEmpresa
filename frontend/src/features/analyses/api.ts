/**
 * Chamadas ao servidor da Central de Análises, sempre pelo cliente de live.js (window.adtisApiReal):
 * mesma sessão, conta selecionada e chave de idempotência.
 *
 *  - registro do fluxo: GET /api/analysis-flow, POST /api/analysis-flow/{analysisId};
 *  - operações oficiais reaproveitadas: análise (GET /api/analyses/{id}, POST …/transition),
 *    documento (POST /api/startups/{id}/identity), avaliação DISEC (GET/POST /api/disec/analyses/{id}),
 *    aprovação e publicação (POST /api/disec/evaluations/{id}/approve|publish) e reautenticação.
 */
import type { AcaoFluxo } from '../../../../shared/analysis-flow.mjs';
import type { MetodoDisec, PayloadDisec, ResultadoDisec } from '../../../../shared/disec-method.mjs';
import type { ConfigPrazos } from '../../../../shared/prazos.mjs';
import type { Analista, EtapaId, RegistroFluxo } from './types';

export class ErroApi extends Error {
  constructor(message: string, readonly code?: string) {
    super(message);
  }
}

function cliente() {
  const api = window.adtisApiReal;
  if (!api || typeof api.request !== 'function') throw new ErroApi('As etapas são registradas pelo servidor. Na prévia local a fila é só de consulta.', 'PREVIEW');
  return api;
}
async function pedir<T>(path: string, body?: unknown): Promise<T> {
  try {
    return await cliente().request<T>(path, body === undefined ? undefined : { method: 'POST', body });
  } catch (e) {
    if (e instanceof ErroApi) throw e;
    const x = e as { message?: string; code?: string };
    throw new ErroApi(x?.message || 'Falha ao falar com o servidor.', x?.code);
  }
}

/* ------------------------------------------------------- Registro do fluxo */

interface FluxoServidor {
  analysisId: string;
  startupId: string;
  stage: number;
  analysts: string[];
  data: RegistroFluxo['data'];
  stageLog: RegistroFluxo['stageLog'];
  revision: number;
  updatedAt: string;
  protocols?: Record<string, { protocol: string; createdAt: string }>;
  generatedProtocols?: Array<{ phase: string; protocol: string }>;
}
const etapaValida = (n: number): EtapaId => (n >= 1 && n <= 8 ? (n as EtapaId) : 1);
const converter = (r: FluxoServidor): RegistroFluxo => ({ ...r, stage: etapaValida(r.stage) });

export async function carregarDetalhe(id: string): Promise<RegistroFluxo> {
  return converter(await pedir<FluxoServidor>(`/api/analysis-flow/${encodeURIComponent(id)}`));
}

export interface PreCadastro {
  nome: string;
  solucao: string;
  obs?: string;
  fase: EtapaId;
  encontrado: boolean;
}

export async function carregarFluxos(): Promise<{ preCadastros: PreCadastro[]; registros: RegistroFluxo[]; analistas: Analista[]; ator: string }> {
  const r = await pedir<{ preCadastros?: PreCadastro[]; items: FluxoServidor[]; analysts: Array<{ id: string; name: string; role: string }>; actorId: string }>('/api/analysis-flow?view=summary');
  return {
    preCadastros: r.preCadastros ?? [],
    registros: r.items.map(converter),
    analistas: r.analysts.map((p) => ({ id: p.id, nome: p.name, papel: p.role === 'ADMIN' ? 'ADMIN' : 'ANALISTA' })),
    ator: r.actorId,
  };
}

/** Confirma a senha da sessão atual (autenticação recente exigida pelo banco para dar acesso). */
export async function reautenticar(senha: string): Promise<void> {
  await pedir('/api/auth/reauthenticate', { password: senha });
}

export async function enviarAcao(f: RegistroFluxo, action: AcaoFluxo, corpo: Record<string, unknown> = {}): Promise<RegistroFluxo> {
  return converter(await pedir<FluxoServidor>(`/api/analysis-flow/${encodeURIComponent(f.analysisId)}`, { action, revision: f.revision, ...corpo }));
}

/* ------------------------------------------------------- Análise oficial */

export interface AnaliseOficial {
  id: string;
  startup_id: string;
  state: string;
  revision: number;
  assigned_to: string;
  created_at: string;
  name: string;
  sector: string;
  city: string | null;
  legalIdentity: { registered: boolean };
  onboarding: {
    legalName?: string;
    contactName?: string;
    email?: string;
    phone?: string;
    postalCode?: string;
    address?: string;
    state?: string;
    foundationDate?: string;
    registry?: {
      municipioIbge?: string;
      status?: string; legalName?: string; cnae?: string; foundationDate?: string; postalCode?: string;
      streetType?: string; street?: string; streetNumber?: string; neighborhood?: string; city?: string; state?: string; queriedAt?: string;
      companySize?: string; legalNature?: string;
    } | null;
    /** Diagnóstico de origem (Sistema Filho), só para quem pode ler a captação. */
    childOrigin?: { respostas?: RespostaFormulario[]; resultado?: { percentual?: number; nivel?: string }; perfil?: { setor?: string } } | null;
    /** Segmento escolhido no cadastro "Adicionar startup". */
    businessModel?: string;
  };
  triage?: { companyStatus?: string; legalName?: string; cnae?: string } | null;
}
/** Resposta do formulário do Diagnóstico Empresarial copiada no encaminhamento. */
export interface RespostaFormulario { indice: number; etapa: number; dimensao: string; pergunta: string; tipo: string; valores: string[] }
export const lerAnalise = (id: string) => pedir<AnaliseOficial>(`/api/analyses/${encodeURIComponent(id)}`);

/** Dados: reconsulta a Receita pelo CNPJ registrado (rota oficial da triagem) e devolve a análise atualizada. */
export async function reconfirmarReceita(id: string): Promise<AnaliseOficial> {
  const a = await lerAnalise(id);
  await pedir(`/api/analyses/${encodeURIComponent(id)}/triage-refresh`, { revision: a.revision });
  return lerAnalise(id);
}

/** N1: registra o CNPJ (quando ainda falta) e aprova a triagem com os dados conferidos. */
export async function aprovarTriagem(id: string, d: { cnpj: string; situacao: string; razao: string; cnae: string; justificativa: string }): Promise<void> {
  let a = await lerAnalise(id);
  if (a.state !== 'EM_TRIAGEM') return;
  if (!a.legalIdentity.registered) {
    await pedir(`/api/startups/${encodeURIComponent(a.startup_id)}/identity`, { documentType: 'CNPJ', document: d.cnpj.replace(/\D/g, '') });
    a = await lerAnalise(id);
  }
  await pedir(`/api/analyses/${encodeURIComponent(id)}/transition`, {
    revision: a.revision,
    state: 'EM_AUDITORIA',
    justification: d.justificativa,
    triage: { companyStatus: d.situacao.toUpperCase(), legalName: d.razao, cnae: d.cnae },
  });
}

/* -------------------------------------------------------- Avaliação DISEC */

export interface AvaliacaoDisec {
  analysis_id: string;
  id: string;
  revision: number;
  evaluator: string;
  payload: PayloadDisec;
  result: ResultadoDisec;
  completed_at: string | null;
  approved_at: string | null;
  published_at: string | null;
  method_version: number;
  /** Configuração da metodologia usada nesta avaliação. */
  method?: MetodoDisec;
}
export interface HistoricoDisec {
  items: AvaliacaoDisec[];
  methods: Array<{ version: number; config: MetodoDisec }>;
  canCreate: boolean;
}
const caminhoDisec = (id: string) => `/api/disec/analyses/${encodeURIComponent(id)}`;
// A API fornece o histórico da empresa. Só o ciclo aberto pertence a este formulário.
async function cicloDisec(id: string, body?: unknown): Promise<HistoricoDisec> {
  const h = await pedir<HistoricoDisec>(caminhoDisec(id), body);
  return { ...h, items: h.items.filter(av => av.analysis_id === id) };
}
export const lerDisec = (id: string) => cicloDisec(id);

/** Avaliação em andamento da análise; cria o rascunho quando ainda não existe. */
export async function rascunhoDisec(id: string, esperado?: AvaliacaoDisec | null): Promise<{ avaliacao: AvaliacaoDisec; metodo: MetodoDisec }> {
  let h = await lerDisec(id);
  let atual = h.items[0];
  if (esperado !== undefined && (atual?.id !== esperado?.id || atual?.revision !== esperado?.revision)) {
    throw new ErroApi('A pesquisa mudou desde a abertura. Copie suas alterações e reabra a análise antes de salvar.', 'STALE_REVISION');
  }
  if (!atual) {
    const m = h.methods[0];
    if (!m) throw new ErroApi('O administrador precisa ativar a metodologia DISEC.');
    h = await cicloDisec(id, { action: 'create', methodVersion: m.version });
    atual = h.items[0];
  }
  if (!atual) throw new ErroApi('Avaliação DISEC não encontrada.');
  const versao = atual.method_version;
  const metodo = atual.method ?? h.methods.find((m) => m.version === versao)?.config ?? h.methods[0]?.config;
  if (!metodo) throw new ErroApi('Metodologia DISEC indisponível.');
  return { avaliacao: atual, metodo };
}

export async function salvarDisec(id: string, av: AvaliacaoDisec, payload: PayloadDisec, concluir: boolean, flowRevision?: number | null): Promise<AvaliacaoDisec> {
  const h = await cicloDisec(id, { action: concluir ? 'complete' : 'save', id: av.id, revision: av.revision, payload, ...(flowRevision === undefined ? {} : { flowRevision }) });
  const novo = h.items.find((x) => x.id === av.id);
  if (!novo) throw new ErroApi('Avaliação DISEC não encontrada após salvar.');
  return novo;
}

/** Confirmação: reautentica, aprova (quando ainda não aprovada) e publica a avaliação concluída. */
export async function aprovarEPublicar(id: string, senha: string, justificativa: string, publicarNaConfirmacao = false): Promise<void> {
  const h = await lerDisec(id);
  const av = h.items[0];
  if (!av?.completed_at) throw new ErroApi('Conclua a avaliação DISEC antes de aprovar.');
  if (!av.published_at) await pedir('/api/auth/reauthenticate', { password: senha });
  if (publicarNaConfirmacao) return;
  if (!av.approved_at) await pedir(`/api/disec/evaluations/${encodeURIComponent(av.id)}/approve`, { revision: av.revision, justification: justificativa });
  if (!av.published_at) await pedir(`/api/disec/evaluations/${encodeURIComponent(av.id)}/publish`, {});
}

export interface EvidenciaPublica {
  id: string;
  startup_id: string;
  source: 'ANVISA' | 'PNCP';
  source_name: string;
  identifier: string;
  title: string;
  summary: string;
  criteria: string[];
  data_date: string | null;
  consulted_at: string;
  source_url: string;
  rule_name: string;
  rule_version: string;
  state: 'SUGERIDA' | 'CONFIRMADA' | 'DESCARTADA';
  decision_note: string | null;
}

/** 5.1 · Pedidos de documento da startup (título e situação), para a lista "documentos a receber". */
export async function lerPedidosDocumento(startupId: string): Promise<Array<{ title: string; state: string }>> {
  const r = await pedir<{ items: Array<{ title: string; state: string }> }>(`/api/workflow/startups/${encodeURIComponent(startupId)}/documents`);
  return (r.items ?? []).map((x) => ({ title: x.title, state: x.state }));
}

export async function lerEvidenciasPublicas(startupId: string): Promise<EvidenciaPublica[]> {
  const r = await pedir<{ items: EvidenciaPublica[] }>(`/api/startups/${encodeURIComponent(startupId)}/public-evidences`);
  return r.items ?? [];
}

export async function decidirEvidenciaPublica(id: string, state: 'CONFIRMADA' | 'DESCARTADA', note = ''): Promise<EvidenciaPublica> {
  const r = await pedir<{ item: EvidenciaPublica }>(`/api/public-evidences/${encodeURIComponent(id)}/decide`, { state, note: note || null });
  return r.item;
}

export interface ConfigPrazosResposta {
  config: ConfigPrazos;
  pendingEvidencesByStartup: Record<string, number>;
}

export async function lerConfigPrazos(): Promise<ConfigPrazosResposta> {
  return pedir<ConfigPrazosResposta>('/api/analysis-flow/sla-config');
}

export async function salvarConfigPrazos(config: ConfigPrazos): Promise<ConfigPrazos> {
  const r = await cliente().request<{ config: ConfigPrazos }>('/api/analysis-flow/sla-config', { method: 'PUT', body: config });
  return r.config;
}

/* ---------------------------------------------- Devolutiva (aprovada por pessoa) */

/** Rascunho gravado em adtis.devolutiva_draft. */
export interface DevolutivaRascunho {
  analysis_id: string;
  title: string;
  sections: Array<{ id: string; titulo: string; itens: string[] }>;
  body_text: string;
  state: 'RASCUNHO' | 'APROVADA' | 'ENVIADA';
  prepared_by: string;
  approved_by: string | null;
  approved_at: string | null;
  queued_communication_id: string | null;
  revision: number;
  updated_at: string;
}
/** Prévia montada por modelos fixos (shared/devolutiva.mjs). */
export interface DevolutivaPrevia { versao: string; titulo: string; secoes: Array<{ id: string; titulo: string; itens: string[] }>; texto: string }

const caminhoDevolutiva = (id: string) => `/api/analyses/${encodeURIComponent(id)}/devolutiva`;
export const lerDevolutiva = (id: string) => pedir<{ draft: DevolutivaRascunho | null; preview: DevolutivaPrevia | null }>(caminhoDevolutiva(id));
export async function salvarDevolutiva(id: string, d: { title: string; bodyText: string }): Promise<DevolutivaRascunho> {
  return (await pedir<{ draft: DevolutivaRascunho }>(caminhoDevolutiva(id), d)).draft;
}
export async function aprovarDevolutiva(id: string): Promise<DevolutivaRascunho> {
  return (await pedir<{ draft: DevolutivaRascunho }>(`${caminhoDevolutiva(id)}/approve`, {})).draft;
}

/* ---------------------------------------------- Meta 4: previsão e mapa de lacunas */

export interface PrevisaoMeta4 {
  prazo: string;
  admissoesPorSemana: number[];
  admitidas: number;
  previsao: { ritmo: number; semanas: number; chegam: number; faltam: number | null; meta: number | null; atinge: boolean | null; explicacao: string[] };
  quadro: Array<{ vertical: string; porEtapa: Record<string, number>; total: number; meta: number | null; falta: number | null; destaque: boolean }>;
  etapas: string[];
  semVertical: number;
  metaDefinida: boolean;
}
export const lerPrevisaoMeta4 = () => pedir<PrevisaoMeta4>('/api/analytics/meta4-forecast');
export async function salvarMetasMeta4(targets: Record<string, unknown>): Promise<void> {
  await cliente().request('/api/analytics/meta4-targets', { method: 'PUT', body: { targets } });
}

/* ---------------------------------------------- Concordância entre analistas (2.6) */

export interface CriterioCego { id: string; code: string; name: string; question: string; anchors: Record<string, string> }
/** Segunda avaliação às cegas: só empresa e critérios; nunca as notas da primeira avaliação. */
export interface AvaliacaoCega { id: string; quarter: string; startupName: string; scores: Record<string, number | null>; submittedAt: string | null; scaleMin: number; scaleMax: number; criteria: CriterioCego[] }
export interface RelatorioConcordancia {
  quarter: string;
  total: number;
  enviadas: number;
  itens: Array<{ id: string; startupName: string; reviewer: string; submittedAt: string | null }>;
  relatorio: {
    pares: number;
    diferencaMediaGeral: number | null;
    criterios: Array<{ id: string; code: string; name: string; n: number; diferencaMedia: number | null; concordanciaExata: number | null; maiorDiferenca: number | null }>;
    maisDivergentes: string[];
  };
}
export const lerMinhasCegas = () => pedir<{ items: AvaliacaoCega[] }>('/api/analytics/disec-agreement/mine');
export const salvarCega = (id: string, scores: Record<string, number | null>, submit: boolean) =>
  pedir<{ id: string; scores: Record<string, number | null>; submittedAt: string | null }>(`/api/analytics/disec-agreement/${encodeURIComponent(id)}`, { scores, submit });
export const lerConcordancia = (quarter?: string) =>
  pedir<RelatorioConcordancia>('/api/analytics/disec-agreement' + (quarter ? `?quarter=${encodeURIComponent(quarter)}` : ''));
export const sortearConcordancia = (size: number, reviewers: string[]) =>
  pedir<{ quarter: string; seed: string; sampled: number; eligible: number }>('/api/analytics/disec-agreement/sample', { size, reviewers });

/* ---------------------------------------------- Marcos e equidade (2.7) */

export type Suprimido = { total: number | null; rotulo: string };
export interface AcompanhamentoDisec {
  geradoEm: string;
  cruzamento: Array<{ trilha: string; empresas: Suprimido; meses6: { elegiveis: Suprimido; comMarco: Suprimido }; meses12: { elegiveis: Suprimido; comMarco: Suprimido } }>;
  equidade: Record<'vertical' | 'municipio' | 'porte', Array<{ grupo: string; total: number | null; rotulo: string; notaMedia: number | null; porTrilha: Record<string, number> | null }>>;
}
export const lerAcompanhamento = () => pedir<AcompanhamentoDisec>('/api/analytics/disec-outcomes');

/** 5.7 · Saúde do fluxo (só contagens; grupos com menos de 5 como "menos de 5"). */
export const lerSaudeFluxo = () => pedir<import('../../../../shared/saude-fluxo.mjs').SaudeFluxo>('/api/analytics/flow-health');
export const registrarMarco = (startupId: string, m: { kind: string; occurredOn: string; source: string }) =>
  pedir<{ id: string }>(`/api/startups/${encodeURIComponent(startupId)}/milestones`, m);
