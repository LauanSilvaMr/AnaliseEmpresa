/**
 * Constantes de exibição da Central de Análises (layout ADTIS-V4).
 *
 * CORTE e PESOS_EXIBICAO são ilustrativos (Opção B): só posicionam a régua e montam o quadro
 * "Composição da nota" no layout. A nota oficial e a regra de aprovação são as do método DISEC vigente
 * (shared/disec-method.mjs, calculadas no servidor). Para trocar, altere apenas estes valores.
 */
import type { ChaveCampo } from '../../../../shared/analysis-flow.mjs';
import type { EtapaFluxo, OrigemId } from './types';

/** Régua de corte exibida na nota (0–100). */
export const CORTE = 60;
/** Pesos de exibição da composição: Nota da N1, Coleta, Perguntas, Participantes (somam 100). */
export const PESOS_EXIBICAO = { n1: 25, coleta: 15, perguntas: 40, participantes: 20 } as const;
/** Dias na mesma etapa antes de a startup "precisar de atenção". */
export const PRAZO_DIAS = 10;

export const ETAPAS: readonly EtapaFluxo[] = [
  { id: 1, nome: 'Dados', cor: '#64748b', descricao: 'Cadastro e documentos' },
  { id: 2, nome: 'N1', cor: '#5b3cc4', descricao: 'Triagem inicial' },
  { id: 3, nome: 'Agenda', cor: '#0b7ea8', descricao: 'Agendar a reunião' },
  { id: 4, nome: 'N2 · DISEC', cor: '#c2650a', descricao: 'Liberada 1 h antes da reunião' },
  { id: 5, nome: 'Revisão', cor: '#a16207', descricao: 'Revisão da análise' },
  { id: 6, nome: 'Validação', cor: '#0f766e', descricao: 'Validação técnica' },
  { id: 7, nome: 'Confirmação', cor: '#be185d', descricao: 'Confirmação da nota' },
  { id: 8, nome: 'Publicação', cor: '#15803d', descricao: 'Resultado publicado' },
];

export interface Origem {
  curto: string;
  nome: string;
  desc: string;
  /** Campos que vêm da origem e precisam ser conferidos. */
  recebe: readonly ChaveCampo[];
}
export const ORIGENS: Record<OrigemId, Origem> = {
  form: {
    curto: 'Formulário',
    nome: 'Formulário · Diagnóstico Empresarial',
    desc: 'A própria startup enviou parte destes dados pelo site de captação. Confira o que chegou e preencha o que faltou.',
    recebe: ['cnpj', 'nome', 'responsavel', 'data_dados', 'contato', 'setor', 'segmento'],
  },
  manual: {
    curto: 'Cadastro manual',
    nome: 'Cadastro manual',
    desc: 'Cadastrada por um analista. Só o nome e a data vieram de origem: confira-os e preencha o restante.',
    recebe: ['nome', 'data_dados'],
  },
  import: {
    curto: 'Importação',
    nome: 'Importação de planilha',
    desc: 'Importada em lote. Confira os campos importados e complete contato, situação, verticais e score.',
    recebe: ['cnpj', 'nome', 'razao', 'data_dados', 'setor', 'cep', 'endereco'],
  },
};

export const SETORES = [
  'Agricultura e agronegócio', 'Biotecnologia', 'Economia circular e reciclagem', 'Educação e capacitação',
  'Energias renováveis', 'Finanças e pagamentos', 'Indústria', 'Logística', 'Pesca e aquicultura',
  'Saúde digital', 'Tecnologia', 'Turismo',
] as const;

export interface Vertical {
  c: string;
  n: string;
  full: string;
  mk: string;
  tag: string;
  col: string;
  top?: boolean;
}
export const VERTICAIS: readonly Vertical[] = [
  { c: 'V1', n: 'IFA', full: 'Insumos Farmacêuticos Ativos, a matéria-prima dos medicamentos', mk: 'De 90% a 95% é importado; as importações farmacêuticas somaram cerca de US$ 12,35 bi em 2024', tag: 'Estratégica · soberania', col: '#4f5fb8' },
  { c: 'V2', n: 'Reativos de Diagnóstico', full: 'Kits e reagentes de exames laboratoriais (IVD)', mk: 'Mercado de cerca de US$ 2,25 bi (2025), mais de 50% importado, com alta aderência à Fiocruz', tag: 'Máxima · a prioritária', col: '#14574b', top: true },
  { c: 'V3', n: 'Insumos Médico-Hospitalares', full: 'Dispositivos, equipamentos e materiais médicos', mk: 'Produção de cerca de R$ 26,1 bi e déficit de US$ 8,62 bi; 2/3 do consumo é importado', tag: 'Alta · alta complexidade', col: '#0b7ea8' },
  { c: 'V4', n: 'Soluções Digitais', full: 'Telessaúde, IA, plataformas e prontuários', mk: 'Cerca de R$ 2,1 bi em aportes em 2024; encaixa no modelo físico e digital do Distrito', tag: 'Média-alta', col: '#7c4dbd' },
  { c: 'V5', n: 'Inovação Social', full: 'Soluções para a Atenção Primária e o território', mk: 'Cerca de 51,6 mil equipes de Saúde da Família e R$ 35 bi em 2024', tag: 'Média · social e territorial', col: '#c2650a' },
  { c: 'V6', n: 'Ciência de Fronteira', full: 'Terapias avançadas, como as células CAR-T', mk: 'Alto valor e horizonte longo; mais de 40 ensaios de CAR-T no Brasil, alta aderência à âncora', tag: 'Fronteira · longo prazo', col: '#8a5a44' },
];

/** Rótulos dos campos de Dados. */
export const ROTULOS: Record<ChaveCampo, { l: string; ph?: string; w?: boolean }> = {
  cnpj: { l: 'CNPJ', ph: '00.000.000/0001-00' },
  nome: { l: 'Nome' },
  responsavel: { l: 'Responsável' },
  data_dados: { l: 'Data dos dados' },
  razao: { l: 'Razão social' },
  contato: { l: 'Contato (e-mail ou número)', ph: 'e-mail ou (00) 00000-0000' },
  contato_obs: { l: 'Obs. do contato', ph: 'ex.: prefere WhatsApp' },
  doc: { l: 'Documento / protocolo', ph: 'ex.: ADTIS-DOC-2026-000123' },
  data_abertura: { l: 'Data de abertura' },
  situacao: { l: 'Situação cadastral' },
  score: { l: 'Score (0 a 100)', ph: '0 a 100' },
  just: { l: 'Justificativa', ph: 'Justifique o score e a situação cadastral informados (mín. 10 caracteres)', w: true },
  setor: { l: 'Setor' },
  segmento: { l: 'Segmento', ph: 'ex.: agricultura de precisão' },
  vert1: { l: 'Verticais DISEC · primária e secundária', w: true },
  vert2: { l: 'Vertical secundária' },
  cep: { l: 'CEP', ph: '00000-000' },
  endereco: { l: 'Endereço', ph: 'rua, número, bairro, cidade/UF', w: true },
};

export const GRUPOS_DADOS: ReadonlyArray<readonly [string, readonly ChaveCampo[]]> = [
  ['Identificação', ['cnpj', 'nome', 'razao', 'responsavel']],
  ['Contato', ['contato', 'contato_obs']],
  ['Registro e situação cadastral', ['data_dados', 'doc', 'data_abertura', 'situacao', 'score', 'just']],
  ['Classificação', ['setor', 'segmento', 'vert1', 'vert2']],
  ['Localização', ['cep', 'endereco']],
];

/** Horários padrão da agenda. */
export const HORARIOS_BASE = ['08:30', '09:00', '10:00', '10:30', '11:00', '13:30', '14:00', '15:00', '16:00', '16:30', '17:00'] as const;
export const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'] as const;
export const SEMANA_CURTA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'] as const;

/** Escala 0–5 das perguntas: cores e rótulos curtos. */
export const CORES_ESCALA = ['#b42318', '#d9622b', '#b7791f', '#8a9a2b', '#3f8f5a', '#14574b'] as const;
export const ROTULOS_ESCALA = ['Inexistente', 'Muito baixo', 'Baixo', 'Médio', 'Alto', 'Excelente'] as const;

/** Passos da N2 (Inicialização, depois Coleta, Perguntas e Dados). */
export const PASSOS_N2 = ['Inicialização', 'Coleta', 'Perguntas', 'Dados'] as const;
/** Dimensões das perguntas: pilares do método DISEC. */
export const DIMENSOES: ReadonlyArray<readonly ['maturity' | 'alignment' | 'readiness', string]> = [
  ['maturity', 'Maturidade'],
  ['alignment', 'Alinhamento'],
  ['readiness', 'Prontidão'],
];
export const PASSOS_CALCULO = [
  'Puxando os dados de N1 (cadastro, conferência e score)',
  'Aplicando as regras de coleta',
  'Aplicando as regras das perguntas e os pesos das dimensões',
  'Consolidando as notas dos participantes',
  'Calculando a média geral de maturidade',
  'Gerando a nota de maturidade final',
] as const;

export const BLOCOS_REVISAO_NOMES = ['Cadastro', 'Registro', 'Classificação', 'Reunião', 'Coleta', 'Perguntas', 'Resultado', 'Resumo'] as const;
export const BLOCOS_VALIDACAO_NOMES = ['Painel', 'Cadastro', 'Registro', 'Classificação', 'Reunião', 'Coleta', 'Perguntas', 'Resultado', 'Revisão', 'Resumo'] as const;
