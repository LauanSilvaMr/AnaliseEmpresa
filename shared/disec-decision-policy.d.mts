import type { MetodoDisec, PayloadDisec } from './disec-method.mjs';
export type CheckId = 'technology' | 'regulatory' | 'execution' | 'funding' | 'dataProtection';
export interface DecisionCheck { status?: 'pending'|'compatible'|'incompatible'|'not_applicable'; evidence?: string; strength?: ''|'declarada'|'documento'|'fonte_oficial'; verifiedBy?: string; verifiedOn?: string; nextAction?: string }
export interface DecisionDetails extends Partial<Record<CheckId, DecisionCheck>> { executionRole?:string;deliveryDate?:string;usesPersonalData?: boolean|null; intellectualProperty?: {status?: 'unknown'|'none'|'filed'|'granted';evidence?:string} }
export interface TrlDetails { solution?:string;version?:string;intendedUse?:string;declaredLevel?:number|null;supportedLevel?:number|null;environment?:''|'laboratorio'|'relevante'|'operacional';evidence?:string;assessedBy?:string;assessedOn?:string;nextStep?:string }
export interface DecisionRequirement {id:CheckId;label:string;status:'met'|'pending';evidence:string;verifiedBy:string;verifiedOn:string;nextAction:string}
export interface Calibration {status:'pending'|'reviewed';caseCount?:number;reviewerCount?:number;independent?:boolean;averageExtraMinutes?:number;report?:string;reviewedOn?:string}
export const DECISION_POLICY_VERSION: string;
export const CHECK_LABELS: Readonly<Record<CheckId,string>>;
export const CHECK_STATUS: Readonly<Record<NonNullable<DecisionCheck['status']>,string>>;
export const IP_STATUS: Readonly<Record<NonNullable<NonNullable<DecisionDetails['intellectualProperty']>['status']>,string>>;
export function hasDecisionPolicy(m: MetodoDisec): boolean;
export function validateDecisionDetails(p: Partial<PayloadDisec>, m?: MetodoDisec): string|null;
export function decisionRequirements(p: Partial<PayloadDisec>, m: MetodoDisec): DecisionRequirement[];
export function decisionPending(p: Partial<PayloadDisec>, m: MetodoDisec): string[];
export function calibrationError(m: MetodoDisec): string|null;
