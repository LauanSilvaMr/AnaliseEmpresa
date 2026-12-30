// Tipos de shared/disec-method.mjs (metodologia DISEC — Meta 4) para a Central de Análises.
import type { Calibration, DecisionDetails, DecisionRequirement, TrlDetails } from './disec-decision-policy.mjs';
import type { DeskResearch } from './disec-desk-research.mjs';
export type Pilar = 'maturity' | 'alignment' | 'readiness';
export type Fase = 'desk' | 'interview';
export type Origem = 'analyst' | 'startup';
export type Encaixe = 'direct' | 'complementary' | 'adjacent';
export interface CriterioDisec {
  id: string;
  code: string;
  name: string;
  pillar: Pilar;
  /** Participação no pilar (os critérios de cada pilar somam 100). */
  weight: number;
  required: boolean;
  question: string;
  anchors: Record<string, string>;
  guidance?: string;
  questions?: Array<{ id: string; text?: string; label?: string; required?: boolean }>;
  /** Pergunta-chave fechada (versão 2026.12.2): opções = âncoras 1 a 5 + "Não sei". */
  keyQuestion?: { text: string; phase: Fase; sources: string[]; why?: string };
}
export interface RegraB1 {
  verticals: string[];
  fits: Encaixe[];
  score: number;
  label: string;
}
export interface MetodoDisec {
  workflowPolicy?: { version: '2026.12.4'; [key:string]: unknown };
  release?: string;
  decisionPolicy?: { version: string };
  calibration?: Calibration;
  model: 'meta4';
  name: string;
  criteria: CriterioDisec[];
  scaleMin: number;
  scaleMax: number;
  scale: Array<{ value: number; label: string }>;
  weights: Record<Pilar, number>;
  thresholds: { maturity: number; alignment: number };
  evidenceAboveScore: number;
  blankPolicy: 'exclude';
  phases: Record<Fase, string[]>;
  b1Ruler: RegraB1[];
  routes?: Record<string, string>;
  /** Fração do peso do pilar que precisa estar respondida (versão 2026.12.2). */
  minCoverage?: number;
  /** Zona de revisão no corte: [mínimo, máximo] (versão 2026.12.2). */
  reviewBand?: [number, number];
  /** Meses de validade da trilha publicada (versão 2026.12.2). */
  validityMonths?: number;
  /** Roteiro da N2 (3.5/5.3): partes com minutos e códigos de critério (shared/n2-roteiro.mjs). */
  meetingScript?: Array<{ id: string; titulo: string; minutos: number; conteudo?: string; criterios: string[]; pontos?: boolean }>;
}
export interface NotaCriterio {
  deskResearch?: DeskResearch;
  id: string;
  value: number | null;
  filledBy: Origem | null;
  justification: string;
  evidence: string;
  answers?: Array<{ id: string; text: string }>;
  /** Força da evidência (2.4): declarada, documento ou fonte oficial. */
  forca?: 'declarada' | 'documento' | 'fonte_oficial' | null;
  /** Fontes consultadas na N1 (3.3), com a data da consulta. */
  consultas?: Array<{ fonte: string; url?: string; em: string }>;
  /** O que falta saber e como verificar (até 300 caracteres). */
  incerteza?: string;
  /** "Não se aplica" com justificativa (só critério não obrigatório, sem nota). */
  naoAplica?: { justificativa: string };
  /** Sugestão automática (regra versionada); mantida como histórico depois da confirmação. */
  suggested?: SugestaoNota;
}
export interface SugestaoNota {
  value: number;
  rule: string;
  version: string;
  source: string;
  at: string;
}
export interface PayloadDisec {
  pesquisa?: PesquisaCompleta;
  reuniao?: ReuniaoCompletaDados;
  decision?: DecisionDetails;
  trl?: TrlDetails;
  scores: NotaCriterio[];
  phase?: Fase;
  priority?: '' | 'A' | 'B' | 'C';
  primaryVertical: string;
  secondaryVerticals: string[];
  verticalFit?: '' | Encaixe;
  verticalReason: string;
  interviewDate: string;
  participants: string;
  strengths: string;
  limitations: string;
  evidenceValidations?: unknown[];
  /** Proposta revisada: finalidade declarada e plano do parecer curto (opcionais). */
  finalidade?: '' | 'desenvolvimento' | 'piloto' | 'parceria';
  plano?: Array<{ acao: string; entrega: string; evidencia: string; responsavel: string; prazo: string }>;
}
export interface PesquisaCompleta {
  indicios?: { scores?: NotaCriterio[]; primaryVertical?: string; verticalFit?: string; verticalReason?: string };
  riscos?: Array<{code:string;status:string;detail?:string;source?:string;url?:string;at?:string}>;
  snapshot?: unknown;
  adminReview?: {reviewerId:string;role:string;reason:string;at:string};
}
export interface ReuniaoCompletaDados {
  catalogRefs?: {anchor?:string;persona?:string};
  intention?: {request?:string;deadline?:string;owner?:string};
  schedule?: {date?:string;acceptanceId?:string};
  decisionMaker?: {present?:boolean;name?:string};
  alignmentReason?: string;
  minutes?: string;
  endedAt?: string;
  pendingDocuments?: Array<{id?:string;description?:string;criterionId?:string;requestedAt?:string;dueAt?:string;receivedAt?:string;evidence?:string}>;
  catalogs?: Array<{id:string;kind:string;name:string;area?:string;active:boolean}>;
  [key:string]:unknown;
}
export interface Preliminar {
  preliminary: true;
  notes: { maturity: number | null; alignment: number | null };
  route: string | null;
}
export interface ResultadoPreliminar extends Preliminar {
  complete: boolean;
  pending: string[];
  missingContext: string[];
  incompletePillars?: Pilar[];
  b1Suggestion: { score: number; label: string } | null;
}
export interface ResultadoDisec {
  decisionRequirements?: DecisionRequirement[];
  calibrationStatus?: string;
  complete: boolean;
  pending: string[];
  missingContext: string[];
  incompletePillars?: Pilar[];
  /** Pilares na zona de revisão: a trilha só é publicada depois de um segundo analista confirmar. */
  reviewBandPillars?: Pilar[];
  validityMonths?: number;
  notes: Record<Pilar, number | null>;
  preliminary?: Preliminar;
  final: number | null;
  status: string;
  route: string | null;
  requiredPending: string[];
}
export const pillars: ReadonlyArray<readonly [Pilar, string]>;
export const verticals: ReadonlyArray<readonly [string, string, string, string]>;
export const verticalChoices: ReadonlyArray<readonly [string, string]>;
export const verticalFits: ReadonlyArray<readonly [Encaixe, string]>;
export const fillers: ReadonlyArray<readonly [Origem, string]>;
export const priorities: ReadonlyArray<'A' | 'B' | 'C'>;
export const defaultMethod: MetodoDisec;
export function isMeta4(m: unknown): boolean;
export function criterionPoints(m: MetodoDisec, c: CriterioDisec): number;
export function phaseCriteria(m: MetodoDisec, phase: Fase): CriterioDisec[];
export function pillarNotes(scores: readonly NotaCriterio[], m: MetodoDisec, onlyIds?: string[] | null): Record<Pilar, number | null>;
export function pillarCoverage(scores: readonly NotaCriterio[], m: MetodoDisec, scopeIds?: string[] | null, answeredIds?: string[] | null): Record<Pilar, { ratio: number; missing: string[] } | null>;
export function incompletePillars(scores: readonly NotaCriterio[], m: MetodoDisec, scopeIds?: string[] | null, answeredIds?: string[] | null): Array<{ pillar: Pilar; ratio: number; missing: string[]; text: string }>;
export function reviewBandHits(notes: Partial<Record<Pilar, number | null>>, m: MetodoDisec): Pilar[];
export function b1FromVertical(primaryVertical: string, verticalFit: string, method?: MetodoDisec): { score: number; label: string } | null;
export function classify(maturity: number, alignment: number, thresholds?: { maturity: number; alignment: number }): string;
export function calculatePreliminary(input: PayloadDisec, method: MetodoDisec): ResultadoPreliminar;
export function calculateAssessment(input: PayloadDisec, method: MetodoDisec): ResultadoDisec;
export function displayScore(value: number | null | undefined, decimals?: number): string;
/** Perguntas de apoio por critério: N1 (mesa) 24 e N2 (entrevista) 20. */
export const QUESTION_BANK: Readonly<Record<string, ReadonlyArray<{ id: string; text: string; required: boolean }>>>;
