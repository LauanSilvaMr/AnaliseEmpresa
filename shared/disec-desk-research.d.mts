import type { MetodoDisec, NotaCriterio } from './disec-method.mjs';
export interface DeskResearch {status:'not_found'|'confirm_n2';note:string}
export const DESK_RESEARCH_GUIDE:Readonly<Record<string,{question:string;sources:readonly string[];meetingQuestion:string}>>;
export function deskResearchValid(value:unknown):boolean;
export function isDeferredDeskScore(score:Partial<NotaCriterio>|null|undefined):boolean;
export function deskResearchRecord(criterionId:string,status:DeskResearch['status'],previous?:DeskResearch):DeskResearch;
export function deferMissingDeskScores(scores:readonly NotaCriterio[],method:MetodoDisec):NotaCriterio[];
