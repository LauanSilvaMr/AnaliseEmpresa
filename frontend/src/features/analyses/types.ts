/**
 * Tipos da Central de Análises (fluxo em 8 etapas).
 * A fila é a projeção que live.js (analysisProjection) entrega por window.Analises.atualizarEmpresasReais;
 * o registro de cada etapa vem de GET /api/analysis-flow (db/095_analysis_flow.sql).
 */
import type { EstadoPonto, PontoConfirmar } from '../../../../shared/n2-roteiro.mjs';
import type { RegistroN2b } from '../../../../shared/n2b-gatilhos.mjs';
import type { Bloco, ChaveCampo, Campos, Coleta, Reuniao } from '../../../../shared/analysis-flow.mjs';

/** 1 Dados · 2 N1 · 3 Agenda · 4 N2 (DISEC) · 5 Revisão · 6 Validação · 7 Confirmação · 8 Publicação. */
export type EtapaId = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

export interface EtapaFluxo {
  id: EtapaId;
  nome: string;
  cor: string;
  descricao: string;
}

export type OrigemId = 'form' | 'manual' | 'import';

/** Uma empresa na fila, como live.js a entrega. Nomes curtos (n, s, o, dt) mantidos do contrato anterior. */
export interface Empresa {
  id: number;
  /** Nome. */
  n: string;
  /** Setor. */
  s: string;
  /** Chave do responsável oficial ('' = sem responsável). */
  o: string;
  /** Última atualização (YYYY-MM-DD; pode vir vazia). */
  dt: string;
  /** Entrada no estado atual da análise (ISO, histórico real do servidor); null quando desconhecida. */
  desde?: string | null;
  /** Nota DISEC da publicação válida; null sem publicação. */
  nota: number | null;
  dados: Record<string, unknown>;
  realId?: string;
  analysisId?: string | null;
  /** Estado da análise no servidor: EM_TRIAGEM, EM_AUDITORIA, EM_REVISAO, CONCLUIDA, PUBLICADA… */
  analysisState?: string | null;
  /** PUBLISHED, APPROVED_NOT_PUBLISHED ou NOT_PUBLISHED. */
  publicationStatus?: string;
  assignedTo?: string | null;
  ownerName?: string;
  revision?: number;
  /** Revisão de retenção (archive_revision): exigida para arquivar, mandar à Lixeira ou apagar. */
  archiveRevision?: number;
  evaluationLabel?: string;
  nextAction?: string;
  documentType?: string | null;
  /** Origem do cadastro (formulário, manual, importação…), quando registrada. */
  intakeOrigin?: string | null;
  k?: number;
  _real?: boolean;
  _adtisAdded?: boolean;
  [extra: string]: unknown;
}

/** Responsáveis por chave: [nome, cor] (contrato de live.js). */
export type Analistas = Record<string, [string, string]>;

/** Pessoa interna que pode ser analista de uma etapa (adtis.analysis_flow_analysts). */
export interface Analista {
  id: string;
  nome: string;
  papel: 'ADMIN' | 'ANALISTA';
}

/* ---------------------------------------------------- Registro do fluxo */

export interface DadosEtapa {
  campos: Campos;
  recebidos: ChaveCampo[];
  conferidos: ChaveCampo[];
}

export type PassoN2 = 0 | 1 | 2 | 3;

export interface N2Registro {
  /** Respostas obrigatórias do roteiro da entrevista, por critério e ordem da pergunta. */
  perguntas?: Record<string, string[]>;
  passo: PassoN2;
  convidados: string[];
  time: string;
  inicio: string;
  termino: string;
  coleta: Coleta;
  notas: Partial<Record<string, number>>;
  justificativa: string;
  /** Justificativa do enquadramento nas verticais (exigida pela avaliação DISEC). */
  enquadramento: string;
  /** Vertical principal quando a etapa Dados não a registrou (análises anteriores ao fluxo). */
  vertical?: string;
  /** Preenchidos pelo servidor ao concluir a N2: nota oficial e trilha DISEC. */
  nota?: number | null;
  rota?: string | null;
  avaliacao?: string;
  /** Maturidade geral: N1 40% + N2 (DISEC) 60%. */
  notaGeral?: number | null;
  /** Marca de cada ponto a confirmar da N1 (3.4). */
  pontos?: Partial<Record<string, EstadoPonto>>;
  /** Decisor presente na reunião, marcado no início (5.3). */
  decisor?: boolean;
}

export type Blocos = Partial<Record<number, Bloco>>;

export interface RevisaoRegistro {
  passo: number;
  blocos: Blocos;
  parecer: string;
  analistas?: string[];
  concluidaEm?: string;
}

export interface ValidacaoRegistro extends RevisaoRegistro {
  ciente: boolean;
}

export interface Decisao {
  ok: boolean;
  motivo?: string;
  por: string[];
  em: string;
  autor: string;
}

/** N1 · triagem de mesa: nota preliminar registrada pelo servidor ao concluir (sempre preliminar). */
export interface N1Registro {
  /** Avaliação DISEC de mesa (N1 antiga). Na N1 por questionário não existe. */
  avaliacao?: string;
  /** N1 por questionário (TRL + metodologia + prontidão): nota própria de 0 a 100 e pilares. */
  questionario?: boolean;
  versao?: string;
  nota?: number | null;
  pilares?: { maturidade: number | null; alinhamento: number | null; prontidao: number | null };
  trl?: number | null;
  /** Metodologia completa: retrato da pesquisa congelado ao concluir a N1 (notas, fontes, riscos, confiança, pontos). */
  pesquisa?: unknown;
  /** Metodologia completa: entradas da pesquisa (indícios, riscos) congeladas na conclusão da N1. */
  inputs?: { indicios?: { primaryVertical?: string } };
  preliminar: { maturidade: number | null; alinhamento: number | null; trilha: string | null };
  /** Lista "Confirmar na reunião" gerada ao concluir a N1 (3.4). */
  pontos?: PontoConfirmar[];
  em: string;
}

export interface DadosFluxo {
  entradaImportada?: number;
  triagem?: import("../../../../shared/triagem-pontos.mjs").Triagem;
  revisaoSancao?: { riscos: unknown; review: import('../../../../shared/disec-completo.mjs').RevisaoAdministrativaPesquisa };
  /** Metodologia completa: até três provas de alinhamento pedidas na Agenda. */
  provas?: Array<{ tipo: 'piloto_ou_contrato_sus' | 'contato_fiocruz_ou_sesa' | 'estudo_de_impacto'; descricao: string; url: string }>;
  /** Metodologia completa: opinião da startup sobre a reunião, registrada pelo analista. */
  opiniao?: { claro: 'sim' | 'em parte' | 'nao'; mostrou: 'sim' | 'em parte' | 'nao'; comentario: string; em: string };
  /** Rascunho e respostas concluídas da pesquisa de mesa (N1). */
  perguntasN1?: Record<string, string[]>;
  dados?: DadosEtapa;
  n1?: N1Registro;
  reuniao?: Reuniao;
  n2?: N2Registro;
  /** Rascunho do questionário da N1 (respostas por pergunta). */
  n1q?: { respostas: Record<string, string | string[]>; versao: string; atualizadoEm: string };
  /** 5.4 · N2b condicional: gatilhos, dispensas, pedido e registro da segunda reunião. */
  n2b?: RegistroN2b;
  /** 5.6 · Prazo com que a análise entrou (versão e dias úteis por grupo). */
  prazos?: { versao: number; dias: { DADOS: number; N1: number; N2: number; PUBLICACAO: number } };
  /** Versão da metodologia completa gravada na entrada: exige termo assinado em toda passagem de etapa. */
  workflow?: string;
  revisao?: RevisaoRegistro;
  validacao?: ValidacaoRegistro;
  confirmacao?: Decisao;
  recusas?: Decisao[];
}

export interface ProtocoloGerado {
  phase: string;
  protocol: string;
}

export interface ProtocoloResumo {
  protocol: string;
  createdAt: string;
}

export interface RegistroFluxo {
  summary?: boolean;
  analysisId: string;
  startupId: string;
  stage: EtapaId;
  analysts: string[];
  data: DadosFluxo;
  /** Data/hora (ISO) em que cada etapa foi concluída: { "1": "...", ... }. */
  stageLog: Partial<Record<string, string>>;
  /** null: ainda não há registro no servidor (a etapa vem do estado oficial). */
  revision: number | null;
  updatedAt?: string;
  /** Último protocolo emitido em cada fase vinculada à empresa. */
  protocols?: Partial<Record<string, ProtocoloResumo>>;
  /** Protocolos emitidos automaticamente na última conclusão de fase. */
  generatedProtocols?: ProtocoloGerado[];
}

/** Ação do botão de cada linha da fila, por etapa. */
export type AcaoLinha =
  | { tipo: 'dados'; rotulo: 'Dados' }
  | { tipo: 'n1'; rotulo: string }
  | { tipo: 'agendar'; rotulo: 'Agendar reunião →' }
  | { tipo: 'aguardar'; rotulo: string; liberaEm: number }
  | { tipo: 'iniciar-n2'; rotulo: 'Iniciar N2 →' }
  | { tipo: 'n2'; rotulo: string }
  | { tipo: 'revisao'; rotulo: string }
  | { tipo: 'validacao'; rotulo: string }
  | { tipo: 'confirmacao'; rotulo: 'Confirmar →' }
  | { tipo: 'devolutiva'; rotulo: 'Devolutiva →' }
  | { tipo: 'nenhuma' };

/** Janela aberta na Central: uma por vez, controlada pelo estado. */
export type ModalAberto =
  | { tipo: 'dados'; id: string }
  | { tipo: 'agendar'; id: string }
  | { tipo: 'n1'; id: string }
  | { tipo: 'n2'; id: string }
  | { tipo: 'registro'; id: string }
  | { tipo: 'revisao'; id: string }
  | { tipo: 'validacao'; id: string }
  | { tipo: 'confirmacao'; id: string }
  | { tipo: 'devolutiva'; id: string };

export interface Usuario {
  id: string;
  nome: string;
  /** 'sa' Superadmin; 'analista' opera a Central; 'leitor' só consulta (ou enquanto a sessão é verificada). */
  papel: 'sa' | 'analista' | 'leitor';
}

export type Ordem = 'atencao' | 'prazo' | 'tempo' | 'etapa' | 'nome' | 'vertical';
export type Atalho = 'atencao' | 'semAnalista' | 'minhaFila';

export interface Filtros {
  /** 0 = todas. */
  etapa: 0 | EtapaId;
  busca: string;
  atalhos: Atalho[];
  setor: string;
  /** '' = todos; '__sem' = sem analista; senão o id do analista. */
  responsavel: string;
  ordem: Ordem;
  porPagina: 5 | 10 | 20;
  pagina: number;
}

/** Linha pronta para a tabela: a empresa com o registro do fluxo e os indicadores calculados. */
export interface LinhaFila {
  e: Empresa;
  /** Chave estável (id da análise). */
  id: string;
  fluxo: RegistroFluxo;
  etapa: EtapaId;
  /** Horas na etapa atual; null quando não há registro da entrada. */
  horas: number | null;
  atencao: boolean;
  semAnalista: boolean;
}

/* -------------------------------------------------------------- Panorama */

/** Uma empresa autorizada, como live.js a entrega em window.ADTIS_PANORAMA_DADOS (datas do ritmo). */
export interface EmpresaPanorama {
  id: string;
  setor: string;
  etapa: number;
  criadaEm: string | null;
  publicadaEm: string | null;
  nota: number | null;
}

/* ------------------------------------------------ Contrato com o sistema */

export interface AnalisesApi {
  readonly empresas: Empresa[];
  definirSessao(o: { id: string; nome?: string; papel: string; permissoes?: string[] }): void;
  atualizar(): void;
  atualizarEmpresasReais(items: Empresa[], owners?: Record<string, [string, string?]>): void;
}

/** Cliente HTTP do sistema (live.js): mesma sessão, conta selecionada e chave de idempotência. */
export interface ApiReal {
  request<T>(path: string, options?: { method?: string; body?: unknown }): Promise<T>;
  getSession(): { actor?: { id: string; name?: string }; capabilities?: Array<{ action: string }> } | null;
  refresh(): unknown;
}

declare global {
  interface Window {
    Analises?: AnalisesApi;
    ADTIS_LIVE?: boolean;
    ADTIS_BRIDGE_STATUS?: string;
    ADTIS_PANORAMA_DADOS?: EmpresaPanorama[];
    adtisApiReal?: ApiReal;
  }
}
