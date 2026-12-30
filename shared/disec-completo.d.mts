import type { MetodoDisec, NotaCriterio, Pilar } from './disec-method.mjs';
export const WORKFLOW_VERSION: '2026.12.4';
export type TrilhaCompleta = 'Converter' | 'Desenvolver' | 'Conectar' | 'Nutrir';
export interface WorkflowPolicyCompleta {
 version: '2026.12.4'; singleMeeting: true; documentBusinessDays: 5; closeWithinHours: 24;
 confidenceThresholds: {high: 0.6; medium: 0.3}; alignmentDelta: 20; fourEyes: true;
 contestDays: number; followupMonths: number[];
}
export type MetodoCompleto = Omit<MetodoDisec,'decisionPolicy'|'calibration'> & {
 release: '2026.12.4'; workflowPolicy: WorkflowPolicyCompleta;
 order: Array<{field:'readiness'|'final'|'completedAt'; direction:'asc'|'desc'}>;
};
export interface ConsultaCompleta { fonte: string; url?: string; em: string }
export type NotaCompleta = Omit<NotaCriterio,'consultas'> & {consultas?: ConsultaCompleta[]};
export interface RevisaoAdministrativaPesquisa {
 /** A API deve obter estes campos do ator autenticado, jamais da declaração do cliente. */
 reviewerId: string; role: 'admin'; reason: string; at: string;
}
export interface SinalRiscoPesquisa {code: string; status: string; detail?: string; source?: string; url?: string; at?: string}
export interface RiscosPesquisaLegado {
 situacaoCadastral?: string; sancao?: boolean; coerencia?: string | boolean;
 dependenciaRegulatoria?: string | boolean; concentracao?: string | boolean;
 adminReview?: RevisaoAdministrativaPesquisa;
}
export interface IndiciosPesquisa {
 scores?: NotaCompleta[]; primaryVertical?: string; verticalFit?: string; verticalReason?: string;
}
export interface DadosPesquisaCompleta {
 indicios?: IndiciosPesquisa; riscos?: SinalRiscoPesquisa[] | RiscosPesquisaLegado;
 adminReview?: RevisaoAdministrativaPesquisa;
}
export interface DocumentoPendenteCompleto {
 criterionId: string; description: string; dueDate: string; status: 'pending'|'received'|'waived'; reason?: string;
}
export interface ReuniaoCompletaDados {
 catalogRefs?: {anchor?: string; persona?: string};
 intention?: {request?: string; deadline?: string; owner?: string};
 schedule?: {date?: string; acceptanceId?: string}; decisionMaker?: {present?: boolean; name?: string};
 alignmentReason?: string; minutes?: string; endedAt?: string; delayReason?: string;
 pendingDocuments?: DocumentoPendenteCompleto[];
}
export interface PayloadCompleto extends DadosPesquisaCompleta {
 scores?: NotaCompleta[]; pesquisa?: DadosPesquisaCompleta; reuniao?: ReuniaoCompletaDados;
}
export interface PontoPesquisaCompleta {
 id: string; tipo: 'branco'|'declarada'|'incerteza'|'coerencia'; criterio: string|null;
 code?: string; criterionId?: string; texto: string; reason: string;
}
export interface ResultadoPesquisaCompleta {
 complete: boolean; pending: string[]; missingContext: string[];
 notas: {maturity:number|null; alignment:number|null}; coverage:{maturity:number; alignment:number};
 /** provenWeight usa pontos percentuais (0 a 100), nunca a cobertura dos respondidos. */
 confidence: {level:'alta'|'media'|'baixa'; provenWeight:number};
 riscos:{signals:SinalRiscoPesquisa[]; blocked:boolean; adminReviewRequired:boolean; adminReview:RevisaoAdministrativaPesquisa|null};
 pontos:PontoPesquisaCompleta[]; scores:NotaCompleta[];
 preliminar:{maturidade:number|null; alinhamento:number|null; trilha:TrilhaCompleta|null};
}
export interface CatalogoCompleto {id:string; kind:'anchor'|'persona'; name:string; area:string; active:boolean}
export type SnapshotPesquisaCompleta = ResultadoPesquisaCompleta | PayloadCompleto | {payload:PayloadCompleto};
export interface OpcoesReuniaoCompleta {n1?:SnapshotPesquisaCompleta; catalogs?:CatalogoCompleto[]; now?:string}
export interface ProximoPassoCompleto {
 id:string; code:string; pillar:Exclude<Pilar,'readiness'>; from:number; to:number;
 notes:{maturity:number; alignment:number}; route:TrilhaCompleta;
}
export function metodoCompleto(base:MetodoDisec):MetodoCompleto;
export function isMetodoCompleto(method:unknown):method is MetodoCompleto;
export function calcularPesquisa(payload:PayloadCompleto,method:MetodoDisec):ResultadoPesquisaCompleta;
export function pendenciasReuniao(payload:PayloadCompleto,method:MetodoDisec,options?:OpcoesReuniaoCompleta):string[];
export function validarMaturidadeN2(payload:PayloadCompleto,n1:SnapshotPesquisaCompleta,method:MetodoDisec):string[];
export function proximosPassos(payload:PayloadCompleto,method:MetodoDisec):ProximoPassoCompleto[];
