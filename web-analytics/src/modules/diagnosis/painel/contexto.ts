/** Contrato que o painel entrega a cada aba: dados reais do Sistema Filho e ações oficiais. */
import type { AlertaFilho, Analitica, DiagnosticoResumo, Filtros, LeadPontuado, Periodo } from './formato';

export type BuscarApi = (path: string, init?: RequestInit) => Promise<Response>;

export interface ContextoDiag {
  session: any;
  can: (acao: string) => boolean;
  api: BuscarApi;
  periodo: Periodo;
  filtros: Filtros;
  alterarFiltro: (chave: keyof Filtros, valor: string) => void;
  limparFiltros: () => void;
  analitica: Analitica | null;
  carregando: boolean;
  recarregar: () => void;
  /** Diagnósticos já carregados (página inicial + "carregar mais"). */
  diagnosticos: DiagnosticoResumo[];
  maisDiagnosticos: (() => void) | null;
  abrirLead: (d: { instancia: string; id: string }) => void;
  /** Conferência e encaminhamento ao sistema (triagem até "Em análise" e conversão em empresa). */
  abrirEncaminhar: (d: { instancia: string; id: string }) => void;
  /** "Ver por que": filtros F1/F3/F4 da empresa na Central. */
  abrirElegibilidade: (d: { instancia: string; id: string }) => void;
  /** Pontuação calculada pelo servidor, restrita ao Super Administrador (workbench). */
  pontuados: Map<string, LeadPontuado>;
  /** Estado real da oportunidade de cada diagnóstico (chave instância:pessoa). */
  estados: Map<string, string>;
  /** Os estados das oportunidades já foram consultados ao menos uma vez. */
  estadosProntos: boolean;
  /** Diagnóstico + pontuação + oportunidade, já combinados. */
  linhas: import('./dadosCaptacao').Linha[];
  alertas: AlertaFilho[];
  recarregarAlertas: (sincronizar?: boolean) => void;
  avisar: (mensagem: string, erro?: boolean) => void;
  irPara: (aba: import('./formato').Aba) => void;
  /** Exporta o CSV do período e filtros atuais (mesma ação do cabeçalho). */
  exportarCsv: () => void;
}
