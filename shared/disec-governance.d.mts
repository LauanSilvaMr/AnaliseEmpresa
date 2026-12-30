export const GOVERNANCE_VERSION: string;
export function canonicalJSON(value: unknown): string;
export function stageSnapshot(stage: number, state?: { data?: Record<string, any>; evaluation?: Record<string, any> | null }): Record<string, any>;
export function validScheduleDate(value: unknown): boolean;
export interface OfficialCatalogInput {kind:'anchor'|'persona';name:string;area:string;description:string;active:boolean;}
export function validateCatalog(value: unknown): OfficialCatalogInput;
export interface FollowupInput {kind:'appeal'|'milestone'|'feedback';summary:string;evidence:string;month?:6|12|null;}
export function validateFollowup(value: unknown, context?: {releasedAt?:string|Date;now?:string|number|Date;appealDays?:number}): FollowupInput;
