/**
 * Contrato de dados da Visão Geral DISEC.
 * Os dados entram por `window.DISEC.setDados`, `window.DISEC_DADOS` ou postMessage
 * `{tipo:'disec:dados', dados}`; o adaptador real fica em `src/integrations/live.js`.
 * Campos ausentes são exibidos como "—" e nunca são inventados.
 */

export interface Variacao {
  valor: number | null;
  variacao: number | null;
}

export interface Indicadores {
  startups?: Variacao;
  emAnalise?: number | null;
  publicadas?: number | null;
  metaPublicadas?: number | null;
  indiceMedio?: Variacao;
}

export interface PontoSerie {
  mes: string; // AAAA-MM
  media: number;
  p25?: number | null;
  p75?: number | null;
  anterior?: number | null;
}

export interface Trilha {
  id: string;
  nome: string;
  cor: string;
}

export interface PontoTrilha {
  mes: string;
  valores: Record<string, number>;
}

export interface Dimensao {
  id: string;
  nome: string;
  valor: number;
  anterior?: number | null;
}

export interface Etapa {
  id: string;
  nome: string;
  /** Tempo médio na etapa; `null` quando o sistema ainda não registra a duração. */
  diasMedios: number | null;
  /** Startups que entraram na etapa. */
  entraram?: number | null;
  /** Startups que avançaram para a etapa seguinte. */
  avancaram?: number | null;
}

export interface AvaliacaoPendente {
  id: string;
  startup: string;
  concluidaEm: string;
}

export interface ItemRanking {
  startupId?: string;
  nome: string;
  indice: number;
  variacao6m?: number | null;
  trilhaId?: string;
  position?: number | null;
}

/** Linha do mapa "Trilha por faixa de índice": contagens nas faixas 0–25, 26–50, 51–75, 76–100. */
export interface FaixaTrilha {
  id: string;
  nome: string;
  valores: [number, number, number, number] | number[];
}

export interface Atividade {
  titulo: string;
  detalhe: string;
  quando: string;
  tipo?: 'ok' | 'alerta' | string;
}

export interface RegrasOndeAgir {
  aprovacaoPendente: { ativa: boolean; horas: number };
  gargaloEtapa: { ativa: boolean; fator: number };
  dimensaoFraca: { ativa: boolean; tolerancia: number };
}

export type RegrasParciais = {
  [K in keyof RegrasOndeAgir]?: Partial<RegrasOndeAgir[K]>;
};

export interface DadosVisaoGeral {
  versao?: string;
  meta?: number;
  indicadores?: Indicadores;
  serie?: PontoSerie[];
  trilhas?: Trilha[];
  trilhaSerie?: PontoTrilha[];
  dimensoes?: Dimensao[];
  etapas?: Etapa[];
  avaliacoesPendentes?: AvaliacaoPendente[];
  ranking?: ItemRanking[];
  faixas?: FaixaTrilha[];
  atividades?: Atividade[];
  configuracao?: { regras?: RegrasParciais; dispensadas?: string[] };
}

export interface DetalheAcao {
  rotulo: string;
  valor: string;
  percentual: number;
  destaque: boolean;
}

export interface AcaoOndeAgir {
  id: 'aprovacaoPendente' | 'gargaloEtapa' | 'dimensaoFraca';
  tipo: AcaoOndeAgir['id'];
  prioridade: number;
  severidade: 'alta' | 'media' | 'baixa';
  etiqueta: string;
  titulo: string;
  texto: string;
  regra: string;
  detalhes: DetalheAcao[];
  acao: { tipo: 'aprovar' | 'detalhar' | 'filtrarStartups'; rotulo: string; alvos: string[] };
}

export type Periodo = '3m' | '6m' | '12m';
