import type {Method,TechnicalDraft,PanelPillar,Pillar,PanelQuestion} from './types';
export const criteriaMap:Record<string,string>={
 'Tecnologia':'technology','Tração':'traction','Equipe':'team','Regulatório e PI':'regulatory','Capital':'capital',
 'Verticais estratégicas':'vertical','Sinergia com a âncora':'anchor','Impacto no SUS':'sus','Persona estratégica':'persona','Território':'territory',
 'Intenção declarada':'intention','Agenda':'availability','Decisor envolvido':'decision'
};
export const pillarMap:Record<PanelPillar,Pillar>={mat:'maturity',ali:'alignment',pro:'readiness'};
/** Build an official proposal without mutating current or historical versions. */
export function methodFromDraft(base:Method,draft:TechnicalDraft):Method{
 const config=structuredClone(base);
 for(const [panel,pillar] of Object.entries(pillarMap))config.weights[pillar]=draft.weights[panel as PanelPillar];
 // Meta 4: os pesos dos pilares são configuráveis; só precisam somar 100%.
 if(Math.abs(config.weights.maturity+config.weights.alignment+config.weights.readiness-100)>=1e-8)throw Error('Os pesos de Maturidade, Alinhamento e Prontidão devem somar 100%.');
 if(!Number.isFinite(draft.cut)||draft.cut<0||draft.cut>100)throw Error('A nota de corte deve estar entre 0 e 100.');
 config.thresholds={maturity:draft.cut,alignment:draft.cut};
 const recognized=new Set(Object.values(criteriaMap));
 for(const c of config.criteria){
  if(!recognized.has(c.id))continue;
  const alias=Object.keys(criteriaMap).find(key=>criteriaMap[key]===c.id)!;
  const total=Object.entries(criteriaMap).filter(([,id])=>config.criteria.find(item=>item.id===id)?.pillar===c.pillar).reduce((sum,[name])=>sum+(draft.criterionWeights[name]||0),0);
  if(!(total>0))throw Error('Revise os pesos dos critérios de '+c.pillar+'.');
  c.weight=draft.criterionWeights[alias]/total*100;
  const active=draft.questions.filter(q=>!q.a&&q.c===alias);
  c.questions=active.map(q=>({id:q.id||q.code.toLowerCase(),text:q.t,required:q.required!==false}));
 }
 for(const q of draft.questions.filter(q=>!q.a)){
  if(!config.criteria.some(c=>c.id===criteriaMap[q.c]))throw Error('O critério de '+q.code+' não existe na metodologia vigente.');
 }
 // Preserve archive and visual influence weights separately from the official criterion-level scoring.
 config.technicalPanel=structuredClone(draft);
 return config;
}
export function initialFromMethod(base:Method):TechnicalDraft|undefined{
 if(base.technicalPanel?.questions&&base.technicalPanel.weights)return structuredClone(base.technicalPanel);
 const questions:PanelQuestion[]=[];
 let n=0;
 for(const c of base.criteria){
  const alias=Object.keys(criteriaMap).find(key=>criteriaMap[key]===c.id);
  if(!alias)continue;
  const p=Object.keys(pillarMap).find(p=>pillarMap[p as PanelPillar]===c.pillar) as PanelPillar;
  for(const q of c.questions||[])questions.push({code:'Q'+String(++n).padStart(2,'0'),p,c:alias,oc:alias,t:q.text,ot:q.text,w:5,o:5,a:false,id:q.id,required:q.required});
 }
 // With no stored questions, the supplied model is an editable proposal, never silently activated.
 if(!questions.length)return undefined;
 const criterionWeights=Object.fromEntries(base.criteria.flatMap(c=>{
  const alias=Object.keys(criteriaMap).find(key=>criteriaMap[key]===c.id);
  return alias?[[alias,c.weight*base.weights[c.pillar]/100]]:[];
 }));
 return {weights:{mat:base.weights.maturity,ali:base.weights.alignment,pro:base.weights.readiness},questions,cut:base.thresholds.maturity,rules:{},criterionWeights};
}
