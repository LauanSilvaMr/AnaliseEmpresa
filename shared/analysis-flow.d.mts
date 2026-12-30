// Tipos de shared/analysis-flow.mjs para a tela React (TypeScript estrito).
export type ChaveCampo =
  | 'cnpj' | 'nome' | 'responsavel' | 'data_dados' | 'razao' | 'contato' | 'contato_obs' | 'doc'
  | 'data_abertura' | 'situacao' | 'score' | 'just' | 'setor' | 'segmento' | 'vert1' | 'vert2' | 'cep' | 'endereco'
  | 'porte' | 'natureza' | 'municipio' | 'uf' | 'lgpd';
export type TipoCampo = 'cnpj' | 'date' | 'sel' | 'num' | 'area' | 'vert' | 'cep' | 'lgpd';
export interface DefCampo { k: ChaveCampo; r: boolean; t?: TipoCampo }
export type Campos = Partial<Record<ChaveCampo, string>>;
export type EstadoColeta = 'ok' | 'pa' | 'no';
export interface ItemColeta { st?: EstadoColeta; tags?: string[]; obs?: string }
export type Coleta = Partial<Record<string, ItemColeta>>;
export interface N2Base { convidados?: string[]; notas?: Partial<Record<string, number>> }
export interface Bloco { st?: 'ok' | 'aj'; obs?: string }
export interface Reuniao { data: string; hora: string }

export const FLOW_STAGE_MIN: 1;
export const FLOW_STAGE_MAX: 8;
export const SITUACOES: readonly string[];
export const VERTICAIS: readonly string[];
export const PORTES: readonly string[];
export const UFS: readonly string[];
export const LGPD_CONFIRMADO: 'sim';
export const CAMPOS: readonly DefCampo[];
export const CHAVES_CAMPOS: readonly ChaveCampo[];
export function campoValido(k: ChaveCampo, valor: string | undefined, todos?: Campos, hoje?: Date): boolean;
export const MOTIVOS_JUSTIFICATIVA: ReadonlyArray<{ id: string; texto: string; complemento: boolean }>;
export function textoComPalavras(t: string | undefined, minPalavras?: number): boolean;
export function lerJustificativa(v: string | undefined): { motivo: string; complemento: string };
export function justificativaValida(v: string | undefined): boolean;
export function motivoInvalido(k: ChaveCampo, valor: string | undefined, todos?: Campos, hoje?: Date): string | null;
export function progressoDados(campos: Campos, recebidos: readonly ChaveCampo[], conferidos: readonly ChaveCampo[], hoje?: Date): {
  feitos: number; total: number; pct: number; invalidos: number; conferidos: number; aConferir: number; concluivel: boolean;
};
export const COLETA: ReadonlyArray<readonly [string, string, number]>;
export const COLETA_MARCAS: ReadonlyArray<readonly [string, number]>;
export const COLETA_ESTADOS: readonly EstadoColeta[];
export function descontoColeta(item: ItemColeta | undefined): number;
export function pontosItemColeta(coleta: Coleta, k: string, peso: number): number;
export function totalColeta(coleta: Coleta): number;
export function coletaCompleta(coleta: Coleta): boolean;
export function notaParticipante(n2: N2Base | null | undefined, id: string): number | null;
export function mediaParticipantes(n2: N2Base | null | undefined): number | null;
export function participantesCompletos(n2: N2Base | null | undefined): boolean;
export function totalParticipantes(n2: N2Base | null | undefined): number | null;
export function minutosDoDia(t: string | undefined | null): number | null;
export function duracaoMin(a: string | undefined | null, b: string | undefined | null): number | null;
export function formatarDuracao(m: number | null): string;
export const BLOCOS_REVISAO: 7;
export const BLOCOS_VALIDACAO: 9;
export function blocoOk(b: Bloco | undefined): boolean;
export function blocosCompletos(blocos: Partial<Record<number, Bloco>>, n: number): boolean;
export function liberacaoN2(reuniao: Reuniao | null | undefined): number | null;
export function etapaInicial(estado: string | null | undefined, publicada?: boolean): 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
export type AcaoFluxo = 'analistas' | 'dados' | 'n1' | 'n1q' | 'vincular-pesquisa' | 'pesquisa' | 'entrevista' | 'revisar-sancao' | 'opiniao' | 'provas' | 'agenda' | 'iniciar-n2' | 'n2' | 'n2a' | 'n2b' | 'revisao' | 'validacao' | 'confirmar' | 'nao-publicar';
export const FLOW_ACTIONS: Readonly<Record<AcaoFluxo, string>>;
