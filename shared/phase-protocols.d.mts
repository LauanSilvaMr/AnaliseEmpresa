export type PhaseProtocolKey =
  | 'CADASTRO'
  | 'TRIAGEM'
  | 'DADOS'
  | 'N1'
  | 'AGENDA'
  | 'N2'
  | 'REVISAO'
  | 'VALIDACAO'
  | 'CONFIRMACAO'
  | 'PUBLICACAO'
  | 'ACOMPANHAMENTO';

export interface PhaseProtocolDef {
  readonly code: string;
  readonly label: string;
  readonly color: string;
  readonly manualAllowed: boolean;
}

export const PHASE_ORDER: readonly PhaseProtocolKey[];
export const PHASE_PROTOCOLS: Readonly<Record<PhaseProtocolKey, PhaseProtocolDef>>;
export const PHASE_PRESETS: Readonly<Record<string, readonly string[]>>;
export function phaseProtocolNumber(phase: PhaseProtocolKey | string, year: number, sequence: number): string;
export function manualPhaseList(): PhaseProtocolKey[];
export function suggestPhaseForCompany(status: string, existingPhases?: string[]): PhaseProtocolKey;
export function buildProtocolsCsv(
  companyName: string,
  protocols?: Array<{
    phase: string;
    protocol: string;
    origin?: string;
    summary?: string;
    metadata?: Record<string, any> | null;
    createdAt?: string;
    createdBy?: string | null;
    createdByName?: string | null;
  }>,
): string;
export function formatProtocolSummaryText(
  company: { name?: string | null; documentType?: string | null; document?: string | null } | null | undefined,
  protocol: {
    phase?: string;
    protocol?: string;
    summary?: string;
    metadata?: Record<string, any> | null;
    createdAt?: string;
    dateLabel?: string;
    createdBy?: string | null;
    createdByName?: string | null;
  },
): string;
export function elapsedBetweenProtocols(prevIso?: string | null, currIso?: string | null): string;
export function protocolSpecsForFlowTransition(
  action: string,
  prevStage: number,
  next: { stage: number; analysts?: string[]; data?: Record<string, any> },
  body?: Record<string, any>,
  ctx?: { evaluation?: { id?: string; result?: Record<string, any> } | null; actorId?: string },
): Array<{ phase: PhaseProtocolKey; summary: string; metadata: Record<string, any> }>;
