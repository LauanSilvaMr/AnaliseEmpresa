/**
 * Constantes de exibição da Central de Análises (layout ADTIS-V4).
 *
 * As notas, os pesos e a trilha vêm da metodologia DISEC — Meta 4 (shared/disec-method.mjs). CORTE é
 * o corte padrão da trilha (Maturidade e Alinhamento) usado só para posicionar a régua nos gráficos.
 */
import type { ChaveCampo } from '../../../../shared/analysis-flow.mjs';
import { defaultMethod } from '../../../../shared/disec-method.mjs';
import type { EtapaFluxo, OrigemId } from './types';

/** Corte da trilha em Maturidade e Alinhamento (0–100), da metodologia Meta 4. */
export const CORTE = defaultMethod.thresholds.alignment;
/** Dias na mesma etapa antes de a startup "precisar de atenção". */
export const PRAZO_DIAS = 10;

export const ETAPAS: readonly EtapaFluxo[] = [
  { id: 1, nome: 'Dados', cor: '#64748b', descricao: 'Cadastro e documentos' },
  { id: 2, nome: 'N1', cor: '#5b3cc4', descricao: 'Triagem de mesa' },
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
    recebe: ['cnpj', 'nome', 'responsavel', 'data_dados', 'doc', 'contato', 'setor', 'segmento'],
  },
  manual: {
    curto: 'Cadastro manual',
    nome: 'Cadastro manual',
    desc: 'Cadastrada pela equipe com a consulta à Receita. Confira os dados que vieram do cadastro e preencha o que faltou.',
    // O cadastro manual traz CNPJ, consulta à Receita, responsável e contato: o que veio preenchido é só conferência.
    recebe: ['cnpj', 'nome', 'razao', 'responsavel', 'data_dados', 'doc', 'data_abertura', 'situacao', 'contato', 'setor', 'segmento', 'cep', 'endereco'],
  },
  import: {
    curto: 'Importação',
    nome: 'Importação de planilha',
    desc: 'Importada em lote. Confira os campos importados e complete contato, situação e verticais.',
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
  just: { l: 'Justificativa', ph: 'Justifique a situação cadastral informada (mín. 10 caracteres)', w: true },
  setor: { l: 'Setor' },
  segmento: { l: 'Segmento', ph: 'ex.: agricultura de precisão' },
  vert1: { l: 'Verticais DISEC · primária e secundária', w: true },
  vert2: { l: 'Vertical secundária' },
  cep: { l: 'CEP', ph: '00000-000' },
  endereco: { l: 'Endereço', ph: 'rua, número, bairro, cidade/UF', w: true },
  porte: { l: 'Porte' },
  natureza: { l: 'Natureza jurídica', ph: 'ex.: Sociedade empresária limitada' },
  municipio: { l: 'Município' },
  uf: { l: 'UF' },
  lgpd: { l: 'Confirmação LGPD', w: true },
};

export const GRUPOS_DADOS: ReadonlyArray<readonly [string, readonly ChaveCampo[]]> = [
  ['Identificação', ['cnpj', 'nome', 'razao', 'responsavel']],
  ['Contato', ['contato', 'contato_obs']],
  ['Registro e situação cadastral', ['data_dados', 'doc', 'data_abertura', 'situacao', 'setor', 'segmento', 'just']],
  ['Porte e natureza', ['porte', 'natureza']],
  ['Localização', ['cep', 'endereco', 'municipio', 'uf']],
  ['LGPD', ['lgpd']],
];

/**
 * Perguntas do formulário do Diagnóstico Empresarial (catálogo 2026.11.x, pelo índice) que apoiam cada
 * critério DISEC. Só referência para o analista: a resposta do formulário não vira nota sozinha e a Q12
 * (índice 11, persona) não alimenta o B1. O índice 16 é a pergunta de vertical do catálogo 2026.11.2 (flag).
 */
export const FORMULARIO_POR_CRITERIO: Readonly<Record<string, readonly number[]>> = {
  vertical: [16],
  technology: [2, 3, 4, 9],
  traction: [1, 10, 12],
  team: [0, 5, 6],
  regulatory: [7, 8],
  capital: [13, 14, 15],
  persona: [10, 11],
};

/** Horários padrão da agenda. */
export const HORARIOS_BASE = ['08:30', '09:00', '10:00', '10:30', '11:00', '13:30', '14:00', '15:00', '16:00', '16:30', '17:00'] as const;
export const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'] as const;
export const SEMANA_CURTA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'] as const;

/** Escala 1 a 5 dos critérios (índice = nota): cores e rótulos curtos. O índice 0 não é usado. */
export const CORES_ESCALA = ['#9aa9a4', '#b42318', '#d9622b', '#b7791f', '#3f8f5a', '#14574b'] as const;
export const ROTULOS_ESCALA = ['', 'Inicial', 'Parcial', 'Estruturado', 'Avançado', 'Consolidado'] as const;

/** Passos da N2 (Inicialização, depois Coleta, Perguntas e Dados). */
export const PASSOS_N2 = ['Inicialização', 'Coleta', 'Perguntas', 'Dados'] as const;
/** Dimensões das perguntas: pilares do método DISEC. */
export const DIMENSOES: ReadonlyArray<readonly ['maturity' | 'alignment' | 'readiness', string]> = [
  ['maturity', 'Maturidade'],
  ['alignment', 'Alinhamento'],
  ['readiness', 'Prontidão'],
];
export const PASSOS_CALCULO = [
  'Lendo os critérios da triagem de mesa (N1) e da entrevista (N2)',
  'Normalizando cada nota de 1 a 5: (nota − 1) / 4',
  'Calculando cada pilar só com os critérios preenchidos',
  'Somando Maturidade, Alinhamento e Prontidão pelos pesos dos pilares',
  'Definindo a trilha pelo quadrante (corte em Maturidade e Alinhamento)',
] as const;

export const BLOCOS_REVISAO_NOMES = ['Cadastro', 'Registro', 'Classificação', 'Reunião', 'Coleta', 'Perguntas', 'Resultado', 'Resumo'] as const;
export const BLOCOS_VALIDACAO_NOMES = ['Painel', 'Cadastro', 'Registro', 'Classificação', 'Reunião', 'Coleta', 'Perguntas', 'Resultado', 'Revisão', 'Resumo'] as const;
