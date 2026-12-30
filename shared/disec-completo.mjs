/** Motor puro da metodologia completa. Não consulta serviços nem autentica atores.
 * Revisões administrativas e aceites referenciados aqui devem ser autenticados na API.
 * Importa somente módulos folhas: o motor legado pode consumir estes helpers sem ciclos.
 */
import { metodoComAncorasCompletas } from './disec-anchors.mjs';
export const WORKFLOW_VERSION = '2026.12.4';
const text = value => typeof value === 'string' ? value.trim() : '';
const numericScore = value => typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 5;
const safeUrl = value => { try { const u = new URL(value); return ['https:','http:'].includes(u.protocol) && Boolean(u.hostname) && !u.username && !u.password; } catch { return false; } };
// Date.parse alone normalizes impossible dates (e.g. February 30).
const dateOnly = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value;
const instant = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value) && dateOnly(value.slice(0,10)) && Number.isFinite(Date.parse(value)) && Number(value.slice(11,13)) < 24 && Number(value.slice(14,16)) < 60 && Number(value.slice(17,19)) < 60;
const consultationValid = c => c && text(c.fonte) && safeUrl(c.url) && (dateOnly(c.em) || instant(c.em));
const strong = s => ['documento','fonte_oficial'].includes(s?.forca);
const scoreIssues = (s,c,research=true) => {
  const out=[];
  if (!numericScore(s?.value)) return [`${c.code}: informe nota inteira de 1 a 5.`];
  if (s.filledBy !== 'analyst') out.push(`${c.code}: a nota precisa ser confirmada pelo analista.`);
  if ((research || s.value > 3) && (!Array.isArray(s.consultas) || !s.consultas.length || !s.consultas.every(consultationValid))) out.push(`${c.code}: registre fonte, link HTTP(S) e data válida em cada consulta.`);
  if (!['declarada','documento','fonte_oficial'].includes(s.forca)) out.push(`${c.code}: registre a força da evidência.`);
  if (s.value > 3 && (!strong(s) || !text(s.evidence))) out.push(`${c.code}: nota acima de 3 exige documento ou fonte oficial e evidência verificável.`);
  return out;
};
const scoresOf = p => Array.isArray(p?.scores) ? p.scores : [];
const scoreFor = (scores,id) => scores.find(s=>s?.id===id);
const uniqueIssues = scores => {
 const seen = new Set(), out=[];
 for (const s of scores) { if (!s || !text(s.id)) {out.push('Registro de nota inválido.');continue;} if(seen.has(s.id))out.push(`Nota repetida: ${s.id}.`);seen.add(s.id); }
 return out;
};
function pillar(scores,method,name,ids=null,research=true) {
 const cs=method.criteria.filter(c=>c.pillar===name&&(!ids||ids.includes(c.id)));
 const total=method.criteria.filter(c=>c.pillar===name).reduce((n,c)=>n+c.weight,0);
 let answered=0,sum=0;
 for(const c of cs){const s=scoreFor(scores,c.id);if(numericScore(s?.value)&&!scoreIssues(s,c,research).length){answered+=c.weight;sum+=((s.value-1)/4)*c.weight;}}
 return {value:answered>0 && answered / total + Number.EPSILON >= (method.minCoverage??.7) ? 100*sum/answered : null, coverage:total?answered/total:0};
}
const route = (m,a,method) => m===null||a===null ? null : a>=method.thresholds.alignment ? (m>=method.thresholds.maturity?'Converter':'Desenvolver') : (m>=method.thresholds.maturity?'Conectar':'Nutrir');
export function isMetodoCompleto(method){return method?.workflowPolicy?.version===WORKFLOW_VERSION;}
export function metodoCompleto(base){
 const m=metodoComAncorasCompletas(base);
 m.name='DISEC — Meta 4 · metodologia completa 2026.12.4';m.release=WORKFLOW_VERSION;
 delete m.decisionPolicy;delete m.calibration;
 m.workflowPolicy={version:WORKFLOW_VERSION,singleMeeting:true,documentBusinessDays:5,closeWithinHours:24,confidenceThresholds:{high:.6,medium:.3},alignmentDelta:20,fourEyes:true,contestDays:15,followupMonths:[6,12]};
 m.scaleMin=1;m.scaleMax=5;m.scale=[1,2,3,4,5].map(value=>({value,label:String(value)}));m.evidenceAboveScore=3;m.blankPolicy='exclude';
 m.weights={maturity:40,alignment:40,readiness:20};m.thresholds={maturity:60,alignment:60};m.minCoverage=.7;m.reviewBand=[55,65];m.validityMonths=12;
 m.phases={desk:m.criteria.filter(c=>c.pillar==='maturity').map(c=>c.id),interview:m.criteria.filter(c=>c.pillar!=='maturity').map(c=>c.id)};
 const normativeWeights={technology:25,traction:25,team:17.5,regulatory:20,capital:12.5,vertical:30,anchor:25,sus:20,persona:12.5,territory:12.5,intention:50,availability:25,decision:25};
 for(const c of m.criteria){if(normativeWeights[c.id]!==undefined)c.weight=normativeWeights[c.id];if(c.keyQuestion)c.keyQuestion.phase=c.pillar==='maturity'?'desk':'interview';}
 m.order=[{field:'readiness',direction:'desc'},{field:'final',direction:'desc'},{field:'completedAt',direction:'asc'}];
 const regulatory=m.criteria.find(c=>c.id==='regulatory');if(regulatory){regulatory.name='Regulatório e PI';regulatory.question='Qual a situação regulatória e de PI (ANVISA, INPI, patente)?';regulatory.guidance='Verifique exigências aplicáveis, protocolo, registro e propriedade intelectual nas fontes consultadas.';if(regulatory.keyQuestion)regulatory.keyQuestion.text=regulatory.question;}
 const capital=m.criteria.find(c=>c.id==='capital');if(capital){capital.name='Capital e sustentabilidade';capital.question='Qual o capital captado ou fomento recebido?';capital.guidance='Registre capital captado ou fomento recebido com comprovação documental ou fonte oficial.';if(capital.keyQuestion)capital.keyQuestion.text=capital.question;}
 m.meetingScript=[{id:'pontos',titulo:'Pontos a confirmar da N1',minutos:10,criterios:[],pontos:true},{id:'alinhamento',titulo:'Alinhamento',minutos:35,criterios:['B1','B2','B3','B4','B5']},{id:'prontidao',titulo:'Prontidão',minutos:15,criterios:['C1','C2','C3']},{id:'fechamento',titulo:'Fechamento',minutos:5,criterios:[]}];
 return m;
}
function riskResult(raw,review){
 const rows=Array.isArray(raw)?structuredClone(raw):[];
 if(raw && !Array.isArray(raw)){
  if(raw.situacaoCadastral)rows.push({code:'situacao_cadastral',status:raw.situacaoCadastral});
  if(raw.sancao)rows.push({code:'sancao',status:'positive'});
  for(const key of ['coerencia','dependenciaRegulatoria','concentracao'])if(raw[key])rows.push({code:key,status:'alert',detail:typeof raw[key]==='string'?raw[key]:key});
  review??=raw.adminReview;
 }
 const blocking=rows.filter(r=>{
  const code=text(r.code).toLowerCase(),status=String(r.status??'').trim().toLowerCase();
  if(/cadast|cnpj/.test(code))return !['','ativo','ativa','active','ok','clear','regular'].includes(status);
  if(/san[cç]|ceis|cnep/.test(code))return !['','negative','negativo','false','clear','none','ausente','não encontrado','nao encontrado','ok'].includes(status);
  return false;
 });
 const reviewed=review?.role==='admin'&&text(review.reviewerId)&&text(review.reason).length>=10&&instant(review.at);
 const cadastralBlocked=blocking.some(r=>/cadast|cnpj/i.test(r.code??''));const sanctionPending=blocking.some(r=>/san[cç]|ceis|cnep/i.test(r.code??''))&&!reviewed;
 return {signals:rows,blocked:cadastralBlocked||sanctionPending,adminReviewRequired:sanctionPending,adminReview:reviewed?structuredClone(review):null};
}
export function calcularPesquisa(payload,method){
 const input=payload?.pesquisa??payload??{};const scores=scoresOf(payload);const pending=uniqueIssues(scores),pontos=[];
 const add=(c,tipo,reason)=>pontos.push({id:`${tipo}:${c.code}`,tipo,criterio:c.code,code:c.code,criterionId:c.id,texto:reason,reason});
 for(const c of method.criteria.filter(c=>c.pillar==='maturity')){
  const s=scoreFor(scores,c.id);
  if(s?.value==null){const reason=text(s?.incerteza)||text(s?.deskResearch?.note);add(c,'branco',reason||'Sem informação suficiente; confirmar na reunião.');if(reason.length<10)pending.push(`${c.code}: documente a lacuna da pesquisa para confirmar na reunião.`);continue;}
  const issues=scoreIssues(s,c);pending.push(...issues);
  if(s.forca==='declarada')add(c,'declarada','Confirmar a declaração com evidência.');
  if(text(s.incerteza))add(c,'incerteza',text(s.incerteza));
  if(issues.length&&!pontos.some(p=>p.criterio===c.code))add(c,'incerteza',issues.join(' '));
 }
 const clues=input.indicios??{};
 // Never read B scores from the official scores array for the preliminary alignment.
 const clueScores=scoresOf(clues);const clueIssues=uniqueIssues(clueScores);pending.push(...clueIssues);
 const clueIds=['vertical','anchor','sus','territory'];
 for(const c of method.criteria.filter(c=>clueIds.includes(c.id))){const s=scoreFor(clueScores,c.id);if(s?.value!=null)pending.push(...scoreIssues(s,c));}
 const maturity=pillar(scores,method,'maturity'),alignment=pillar(clueScores,method,'alignment',clueIds);
 const risks=riskResult(input.riscos,input.adminReview);
 for(const signal of risks.signals){if(signal.status!=='clear'&&!/cadast|cnpj|san[cç]|ceis|cnep/i.test(signal.code??''))pontos.push({id:`coerencia:${signal.code}`,tipo:'coerencia',criterio:null,texto:text(signal.detail)||String(signal.code),reason:text(signal.detail)||String(signal.code)});}
 if(risks.blocked)pending.push('Risco cadastral ou de sanção bloqueia a pesquisa até revisão administrativa válida.');
 const cs=method.criteria.filter(c=>c.pillar==='maturity'),total=cs.reduce((n,c)=>n+c.weight,0);
 const provenWeight=100*cs.reduce((n,c)=>{const s=scoreFor(scores,c.id);return n+(strong(s)&&!scoreIssues(s,c).length?c.weight:0);},0)/total;
 return {complete:pending.length===0,pending,missingContext:pending,notas:{maturity:maturity.value,alignment:alignment.value},coverage:{maturity:maturity.coverage,alignment:alignment.coverage},confidence:{level:provenWeight>=60?'alta':provenWeight>=30?'media':'baixa',provenWeight},riscos:risks,pontos,scores:structuredClone(scores.filter(s=>cs.some(c=>c.id===s.id))),preliminar:{maturidade:maturity.value,alinhamento:alignment.value,trilha:route(maturity.value,alignment.value,method)}};
}
function snapshot(n1,method){
 if(n1?.pontos&&Array.isArray(n1.scores))return n1;
 if(n1?.payload)return calcularPesquisa(n1.payload,method);
 return calcularPesquisa(n1??{},method);
}
export function validarMaturidadeN2(payload,n1,method){
 if(!isMetodoCompleto(method))return [];
 const baseline=snapshot(n1,method),scores=scoresOf(payload),out=uniqueIssues(scores);
 for(const c of method.criteria.filter(c=>c.pillar==='maturity')){
  const before=scoreFor(baseline.scores,c.id),after=scoreFor(scores,c.id);
  if(!after){out.push(`${c.code}: preserve a nota ou lacuna registrada na N1.`);continue;}
  const proof = s => JSON.stringify({value:s?.value??null,forca:s?.forca??null,evidence:s?.evidence??'',consultas:(s?.consultas??[]).map(c=>({fonte:c.fonte??'',url:c.url??'',em:c.em??''}))});
  if(proof(before)===proof(after))continue;
  const point=baseline.pontos.some(p=>p.criterionId===c.id||p.criterio===c.code||p.id?.endsWith(`:${c.code}`));
  if(!point)out.push(`${c.code}: Maturidade só pode mudar se constar nos pontos a confirmar da N1.`);
  if(text(after.justification).length<10)out.push(`${c.code}: justifique a alteração de Maturidade.`);
  if(after.value!=null)out.push(...scoreIssues(after,c,false));
 }
 return out;
}
const businessDeadline=(date,days)=>{const d=new Date(`${date}T12:00:00Z`);let n=0;while(n<days){d.setUTCDate(d.getUTCDate()+1);if(![0,6].includes(d.getUTCDay()))n++;}return d.toISOString().slice(0,10);};
export function pendenciasReuniao(payload,method,{n1,catalogs=[],now=new Date().toISOString()}={}){
 if(!isMetodoCompleto(method))return [];
 const scores=scoresOf(payload),r=payload?.reuniao??{},out=uniqueIssues(scores);
 for(const c of method.criteria){const s=scoreFor(scores,c.id);if(s?.value!=null)out.push(...scoreIssues(s,c,false));}
 if(n1)out.push(...validarMaturidadeN2(payload,n1,method));
 const rows=Array.isArray(catalogs)?catalogs:[];
 for(const [id,kind,code] of [['anchor','anchor','B2'],['persona','persona','B4']]){
  if(scoreFor(scores,id)?.value>3){const ref=r.catalogRefs?.[id];if(!rows.some(c=>c.id===ref&&c.kind===kind&&c.active===true&&text(c.name)&&text(c.area)))out.push(`${code}: vincule a referência ativa do catálogo com nome da área.`);}
 }
 if(scoreFor(scores,'intention')?.value===5&&(!text(r.intention?.request)||!dateOnly(r.intention?.deadline)||!text(r.intention?.owner)))out.push('C1: nota 5 exige pedido, prazo válido e responsável.');
 if(scoreFor(scores,'availability')?.value>3&&(!(dateOnly(r.schedule?.date)||instant(r.schedule?.date))||!text(r.schedule?.acceptanceId)))out.push('C2: nota acima de 3 exige data válida e aceite verificável da empresa.');
 if(scoreFor(scores,'decision')?.value>3&&(r.decisionMaker?.present!==true||!text(r.decisionMaker?.name)))out.push('C3: nota acima de 3 exige decisor presente e identificado na ata.');
 if(text(r.minutes).length<10)out.push('Registre a ata da única reunião.');
 if(!instant(r.endedAt))out.push('Registre a data e hora válidas de encerramento da reunião.');
 if(!instant(now))out.push('Data de fechamento inválida.');
 if(instant(r.endedAt)&&instant(now)){
  if(Date.parse(r.endedAt)>Date.parse(now))out.push('O encerramento da reunião não pode estar no futuro.');
  if(Date.parse(now)-Date.parse(r.endedAt)>24*60*60*1000&&text(r.delayReason).length<10)out.push('Fechamento após 24 horas exige justificativa explícita do atraso.');
 }
 if(n1){const initial=snapshot(n1,method).notas?.alignment;const current=pillar(scores,method,'alignment',null,false).value;if(initial!=null&&current!=null&&Math.abs(current-initial)>20&&text(r.alignmentReason).length<10)out.push('Diferença de Alinhamento acima de 20 pontos exige justificativa.');}
 if(r.pendingDocuments!==undefined&&!Array.isArray(r.pendingDocuments))out.push('Lista de pendências documentais inválida.');
 for(const doc of Array.isArray(r.pendingDocuments)?r.pendingDocuments:[]){
  if(!text(doc.description)||!method.criteria.some(c=>c.id===doc.criterionId))out.push('Identifique o critério e o documento da pendência.');
  if(!dateOnly(doc.dueDate)||!instant(r.endedAt)||doc.dueDate!==businessDeadline(r.endedAt.slice(0,10),5))out.push('A pendência documental deve vencer em 5 dias úteis após a reunião.');
  if(doc.status!=='received'&&doc.status!=='waived')out.push(`Resolver pendência documental: ${text(doc.description)||'documento'}.`);
  if(doc.status==='waived'&&text(doc.reason).length<10)out.push('Dispensa de pendência documental exige justificativa.');
 }
 return [...new Set(out)];
}
export function proximosPassos(payload,method){
 const scores=scoresOf(payload),notes={maturity:pillar(scores,method,'maturity',null,false).value,alignment:pillar(scores,method,'alignment',null,false).value};
 const current=route(notes.maturity,notes.alignment,method);if(!current)return [];
 const out=[];
 for(const c of method.criteria.filter(c=>c.pillar!=='readiness')){const s=scoreFor(scores,c.id);if(!numericScore(s?.value)||s.value===5||scoreIssues(s,c,false).length)continue;
  // A simulation shows the required criterion, without fabricating an evidence record.
  const cs=method.criteria.filter(x=>x.pillar===c.pillar);const answeredWeight=cs.reduce((n,x)=>n+(numericScore(scoreFor(scores,x.id)?.value)&&!scoreIssues(scoreFor(scores,x.id),x,false).length?x.weight:0),0);
  const nextNotes={...notes,[c.pillar]:notes[c.pillar]+25*c.weight/answeredWeight};const nextRoute=route(nextNotes.maturity,nextNotes.alignment,method);
  if(nextRoute!==current)out.push({id:c.id,code:c.code,pillar:c.pillar,from:s.value,to:s.value+1,notes:nextNotes,route:nextRoute});
 }
 return out;
}
