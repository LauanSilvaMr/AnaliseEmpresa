export type PanelPillar = 'mat'|'ali'|'pro';
export type Pillar = 'maturity'|'alignment'|'readiness';
export interface PanelQuestion {code:string;p:PanelPillar;c:string;oc:string;t:string;ot:string;w:number;o:number;a:boolean;id?:string;required?:boolean}
export interface TechnicalDraft {weights:Record<PanelPillar,number>;questions:PanelQuestion[];cut:number;rules:Record<string,string[]>;criterionWeights:Record<string,number>}
export interface ManualQuestion {id:string;text:string;required:boolean}
export interface Criterion {id:string;name:string;pillar:Pillar;weight:number;guidance:string;required:boolean;questions?:ManualQuestion[]}
export interface Method {name:string;weights:Record<Pillar,number>;thresholds:{maturity:number;alignment:number};criteria:Criterion[];technicalPanel?:TechnicalDraft;[key:string]:unknown}
export interface TechnicalHost {initial?:TechnicalDraft;editable?:boolean;publish?:(draft:TechnicalDraft,reason:string)=>Promise<number>;published?:(version:number)=>void}
export interface Session {actor?:{role?:string};activeContext?:{type:string};capabilities?:{action:string;context:string;scope?:{type:string}}[]}
