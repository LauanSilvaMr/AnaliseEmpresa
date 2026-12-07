// Tipos mínimos de shared/disec-method.mjs para a Central de Análises (TypeScript estrito).
export type Pilar = 'maturity' | 'alignment' | 'readiness';
export interface CriterioDisec {
  id: string;
  name: string;
  pillar: Pilar;
  weight: number;
  guidance?: string;
  required: boolean;
  questions?: Array<{ id: string; text?: string; label?: string; required?: boolean }>;
}
export interface MetodoDisec {
  criteria: CriterioDisec[];
  scale: Array<{ value: number; label: string }>;
  weights: Record<Pilar, number>;
  thresholds: { maturity: number; alignment: number };
  aggregation?: Partial<Record<Pilar, 'simple' | 'weighted'>>;
  routes?: Record<string, string>;
}
export interface NotaCriterio {
  id: string;
  value: number | null;
  justification: string;
  evidence: string;
  answers?: Array<{ id: string; text: string }>;
}
export interface PayloadDisec {
  scores: NotaCriterio[];
  primaryVertical: string;
  secondaryVerticals: string[];
  verticalReason: string;
  interviewDate: string;
  participants: string;
  strengths: string;
  limitations: string;
  evidenceValidations?: unknown[];
}
export interface ResultadoDisec {
  complete: boolean;
  pending: string[];
  missingContext: string[];
  notes: Record<Pilar, number | null>;
  final: number | null;
  status: string;
  route: string | null;
  requiredPending: string[];
}
export const pillars: ReadonlyArray<readonly [Pilar, string]>;
export function calculateAssessment(input: PayloadDisec, method: MetodoDisec): ResultadoDisec;
export function displayScore(value: number | null | undefined, decimals?: number): string;
