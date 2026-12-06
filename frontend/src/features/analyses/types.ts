/** Etapa operacional: 0 Triagem, 1 Auditoria, 2 DISEC, 3 Publicada (mesma regra de stageOf em live.js). */
export type EtapaIndice = 0 | 1 | 2 | 3;

/* ------------------------------------------------------------------ Fila */

/**
 * Uma empresa na fila. Os nomes curtos (n, s, k, o, dt, f, lib, nota) são o contrato que
 * live.js (analysisProjection) já entrega via window.Analises.atualizarEmpresasReais.
 */
export interface Empresa {
  id: number;
  /** Nome. */
  n: string;
  /** Setor. */
  s: string;
  /** Etapa atual. */
  k: EtapaIndice;
  /** Chave do analista direcionado ('' = sem analista). */
  o: string;
  /** Última atualização (YYYY-MM-DD; pode vir vazia do servidor). */
  dt: string;
  /** Entrada na etapa atual (ISO, histórico real do servidor); null/ausente quando desconhecida. */
  desde?: string | null;
  /** Preenchimento concluído de Triagem, Auditoria e DISEC. */
  f: [number | boolean, number | boolean, number | boolean];
  /** DISEC liberado para preenchimento. */
  lib: number | boolean;
  /** Nota DISEC consolidada; null sem publicação. */
  nota: number | null;
  /** Rascunhos por etapa (prévia) ou dados do cadastro. */
  dados: Record<string, unknown>;
  /** Registro vindo do servidor (live.js). */
  _real?: boolean;
  /** Cadastro feito pelo botão Nova startup na prévia (guardado neste navegador). */
  _adtisAdded?: boolean;
  realId?: string;
  analysisId?: string | null;
  assignedTo?: string | null;
  ownerName?: string;
  evaluationLabel?: string;
  nextAction?: string;
  [extra: string]: unknown;
}

/** Analistas por chave: [nome, cor]. */
export type Analistas = Record<string, [string, string]>;

export type PapelId = 'sa' | 'admin' | 'analista' | 'leitor';

export interface Usuario {
  id: string;
  n: string;
  papel: PapelId;
  /** Iniciais. */
  i: string;
  /** Permissões explícitas devolvidas pelo servidor. */
  permissoes?: string[];
}

/** Matriz papel × funcionalidade (o Superadmin tem tudo e não aparece aqui). */
export type Matriz = Record<Exclude<PapelId, 'sa'>, Record<string, 0 | 1>>;

/** Código da situação da etapa. */
export type Situacao = 'pub' | 'lock' | 'dir' | 'ok' | 'lib' | 'pend';

export type AcaoTipo = 'view' | 'fill' | 'adv' | 'pubf';

export interface Acao {
  rotulo: string;
  tipo: AcaoTipo | null;
  /** Motivo quando a ação aparece bloqueada (sem permissão / outro analista). */
  bloqueio?: string;
}

export interface Filtros {
  etapa: number;
  busca: string;
  atencao: boolean;
  liberacao: boolean;
  semAnalista: boolean;
  bloqueadas: boolean;
  setor: string;
  situacao: '' | Situacao;
  /** '__' = todos; '' = sem responsável. */
  responsavel: string;
  ordem: 'prio' | 'rec' | 'mat' | 'nome';
  tamanho: number;
  pagina: number;
}

/* -------------------------------------------------------------- Panorama */

/** Uma empresa autorizada, como live.js a entrega em window.ADTIS_PANORAMA_DADOS. */
export interface EmpresaPanorama {
  id: string;
  setor: string;
  etapa: EtapaIndice;
  /** ISO de criação do cadastro. */
  criadaEm: string | null;
  /** ISO da última publicação DISEC válida; null sem publicação. */
  publicadaEm: string | null;
  /** Nota DISEC consolidada da última publicação válida. */
  nota: number | null;
}

export interface EtapaResumo {
  id: 'triagem' | 'auditoria' | 'disec' | 'publicada';
  nome: string;
  cor: string;
  total: number;
}

export interface SetorResumo {
  nome: string;
  total: number;
  cor: string;
}

export interface SemanaResumo {
  rotulo: string;
  /** Segunda-feira da semana (YYYY-MM-DD). */
  inicio: string;
  entradas: number;
  publicadas: number;
}

export interface Panorama {
  total: number;
  /** Empresas com publicação DISEC válida (o mesmo número de "Publicadas" na Visão Geral). */
  publicadas: number;
  notaMedia: number | null;
  etapas: EtapaResumo[];
  setores: SetorResumo[];
  semanas: SemanaResumo[];
}

/* ------------------------------------------------ Contrato com o sistema */

export interface AnalisesApi {
  readonly empresas: Empresa[];
  readonly etapas: unknown;
  readonly matriz: Matriz;
  regras: unknown;
  pode(p: string): boolean;
  liberarDisec(id: number): void;
  direcionar(id: number, analista: string): void;
  definirSessao(o: { id: string; nome?: string; papel: PapelId; permissoes?: string[] }): void;
  atualizar(): void;
  atualizarEmpresasReais(items: Empresa[], owners?: Analistas): void;
}

declare global {
  interface Window {
    Analises?: AnalisesApi;
    ADTIS_LIVE?: boolean;
    ADTIS_BRIDGE_STATUS?: string;
    ADTIS_PANORAMA_DADOS?: EmpresaPanorama[];
    adtisOpenAnalysisReal?: (e: Empresa) => unknown;
    adtisAssignAnalysisReal?: (e: Empresa) => unknown;
    adtisCanAssignAnalysis?: (e: Empresa) => boolean;
    adtisApiReal?: { getSession(): { capabilities?: Array<{ action: string }> } | null };
  }
}
