/** Requisitos da versão 2026.12.3. Não modificam o cálculo das versões anteriores. */
import { forcaDaNota } from './disec-evidence-strength.mjs';

export const DECISION_POLICY_VERSION = '2026.12.3';
export const CHECK_LABELS = Object.freeze({
  technology: 'Tecnologia demonstrada no uso pretendido',
  regulatory: 'Situação regulatória compatível com o compromisso',
  execution: 'Responsável pela execução e compromissos definidos',
  funding: 'Recursos suficientes para a entrega',
  dataProtection: 'Proteção de dados pessoais no escopo avaliado',
});
export const CHECK_STATUS = Object.freeze({ pending: 'Pendente', compatible: 'Atendido', incompatible: 'Não atendido', not_applicable: 'Não se aplica' });
export const IP_STATUS = Object.freeze({ unknown: 'Não verificada', none: 'Sem proteção registrada', filed: 'Pedido depositado', granted: 'Proteção concedida' });
const FINALITIES = ['desenvolvimento','piloto','parceria'];
const ENVIRONMENTS = ['laboratorio','relevante','operacional'];
const CHECK_FIELDS = ['status','evidence','strength','verifiedBy','verifiedOn','nextAction'];
const TRL_FIELDS = ['solution','version','intendedUse','declaredLevel','supportedLevel','environment','evidence','assessedBy','assessedOn','nextStep'];
const scoreId = {technology:'technology',regulatory:'regulatory',funding:'capital'};
const object = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const text = (v,min=1,max=2000) => typeof v==='string' && v.trim().length>=min && v.length<=max;
const date = v => typeof v==='string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0,10)===v;
const noFuture = v => date(v) && v<=new Date().toISOString().slice(0,10);
export const hasDecisionPolicy = m => m?.decisionPolicy?.version === DECISION_POLICY_VERSION;

/** Entrada estrutural: rascunhos podem ter campos vazios; valores desconhecidos são recusados. */
export function validateDecisionDetails(p) {
  if(p.decision!==undefined){
    const d=p.decision;
    if(!object(d) || Object.keys(d).some(k=>![...Object.keys(CHECK_LABELS),'intellectualProperty','usesPersonalData','executionRole','deliveryDate'].includes(k))) return 'Verificações da decisão inválidas.';
    if(d.executionRole!==undefined&&!text(d.executionRole,0,120))return 'Responsável pela execução inválido.';
    if(d.deliveryDate!==undefined&&d.deliveryDate!==''&&!date(d.deliveryDate))return 'Prazo do compromisso inválido.';
    if(d.usesPersonalData!==undefined && d.usesPersonalData!==null && typeof d.usesPersonalData!=='boolean') return 'Informe se o compromisso envolve dados pessoais.';
    for(const id of Object.keys(CHECK_LABELS)){
      const c=d[id];if(c===undefined)continue;
      if(!object(c)||Object.keys(c).some(k=>!CHECK_FIELDS.includes(k)))return `Verificação inválida: ${CHECK_LABELS[id]}.`;
      if(c.status!==undefined && !Object.hasOwn(CHECK_STATUS,c.status))return 'Situação de requisito inválida.';
      if(c.strength!==undefined && c.strength!=='' && !['declarada','documento','fonte_oficial'].includes(c.strength))return 'Força da comprovação inválida.';
      for(const key of ['evidence','verifiedBy','nextAction']) if(c[key]!==undefined && !text(c[key],0,key==='verifiedBy'?120:2000))return 'Texto da verificação inválido.';
      if(c.verifiedOn!==undefined && c.verifiedOn!=='' && !noFuture(c.verifiedOn))return 'Data da verificação inválida ou futura.';
    }
    if(d.intellectualProperty!==undefined){
      const ip=d.intellectualProperty;
      if(!object(ip)||Object.keys(ip).some(k=>!['status','evidence'].includes(k)) || (ip.status!==undefined&&!Object.hasOwn(IP_STATUS,ip.status)) || (ip.evidence!==undefined&&!text(ip.evidence,0)))return 'Registro de propriedade intelectual inválido.';
    }
  }
  if(p.trl!==undefined){
    const t=p.trl;
    if(!object(t)||Object.keys(t).some(k=>!TRL_FIELDS.includes(k)))return 'Registro TRL inválido.';
    for(const key of ['declaredLevel','supportedLevel']) if(t[key]!==undefined&&t[key]!==null&&(!Number.isInteger(t[key])||t[key]<1||t[key]>9))return 'TRL deve ser inteiro de 1 a 9.';
    if(t.environment!==undefined&&t.environment!==''&&!ENVIRONMENTS.includes(t.environment))return 'Ambiente TRL inválido.';
    if(t.assessedOn!==undefined&&t.assessedOn!==''&&!noFuture(t.assessedOn))return 'Data TRL inválida ou futura.';
    for(const key of TRL_FIELDS.filter(k=>!['declaredLevel','supportedLevel','environment','assessedOn'].includes(k))) if(t[key]!==undefined&&!text(t[key],0,['solution','version','assessedBy'].includes(key)?120:2000))return 'Texto TRL inválido.';
  }
  return null;
}

/** A origem oficial ajuda a localizar a prova; a responsabilidade de verificar continua humana. */
export function decisionRequirements(p,m){
  if(!hasDecisionPolicy(m)||!['piloto','parceria'].includes(p.finalidade))return [];
  const d=p.decision||{};
  return Object.entries(CHECK_LABELS).map(([id,label])=>{
    const c=d[id]||{};
    const exemption=['regulatory','dataProtection'].includes(id)&&c.status==='not_applicable';
    const s=(p.scores||[]).find(s=>s.id===scoreId[id]);
    const scoreOk=!scoreId[id] || (exemption&&id==='regulatory' ? s?.value==null : s?.value>=4 && ['documento','fonte_oficial'].includes(forcaDaNota(s,p)));
    const privacyOk=id!=='dataProtection' || (typeof d.usesPersonalData==='boolean' && (d.usesPersonalData?c.status==='compatible':exemption));
    const executionOk=id!=='execution'||(text(d.executionRole,2,120)&&date(d.deliveryDate));
    const proofOk=['documento','fonte_oficial'].includes(c.strength)&&text(c.evidence,20)&&text(c.verifiedBy,2,120)&&noFuture(c.verifiedOn);
    const stateOk=c.status==='compatible'||exemption;
    const ok=scoreOk&&privacyOk&&executionOk&&proofOk&&stateOk;
    const why=!stateOk?'Registrar atendimento ou pendência.':!privacyOk?'Definir uso de dados pessoais e tratamento correspondente.':!executionOk?'Definir a função responsável pela execução e a data da entrega.':!scoreOk?(exemption?'Deixar A4 sem nota e justificar a dispensa com evidência.':'Confirmar nota mínima 4 e comprovação documental no critério associado.'):!proofOk?'Registrar documento ou fonte, responsável e data da verificação.':'';
    return {id,label,status:ok?'met':'pending',evidence:c.evidence||'',verifiedBy:c.verifiedBy||'',verifiedOn:c.verifiedOn||'',nextAction:c.nextAction||why};
  });
}

export function decisionPending(p,m){
  if(!hasDecisionPolicy(m))return [];
  const out=[];
  if(!FINALITIES.includes(p.finalidade))out.push('Declare a finalidade: desenvolvimento, piloto ou parceria.');
  for(const s of p.scores||[]){
    if(['technology','regulatory','capital'].includes(s.id)&&s.value>=4&&!['documento','fonte_oficial'].includes(forcaDaNota(s,p)))out.push(`${m.criteria.find(c=>c.id===s.id)?.code}: nota 4 ou 5 exige documento ou fonte oficial verificada.`);
  }
  for(const c of decisionRequirements(p,m))if(c.status==='pending')out.push(`${c.label}: ${c.nextAction}`);
  const t=p.trl;
  if(t&&Object.values(t).some(v=>v!==''&&v!==null&&v!==undefined)){
    const context=['solution','version','intendedUse','assessedBy','nextStep'].every(k=>text(t[k],2));
    const proof=Number.isInteger(t.declaredLevel)&&Number.isInteger(t.supportedLevel)&&text(t.evidence,20)&&noFuture(t.assessedOn)&&ENVIRONMENTS.includes(t.environment);
    const environmentOk=t.supportedLevel<7||t.environment==='operacional';
    const relevantOk=t.supportedLevel<5||['relevante','operacional'].includes(t.environment);
    if(!context||!proof||!environmentOk||!relevantOk)out.push('TRL informado: complete solução, versão, uso pretendido, níveis declarado e sustentado, ambiente compatível, evidência, avaliador, data e próximo avanço, ou remova o registro.');
  }
  return out;
}

/** Declaração administrativa rastreável; casos de teste nunca são calibração de campo. */
export function calibrationError(m){
  if(!hasDecisionPolicy(m))return null;
  const c=m.calibration;
  if(!object(c)||c.status!=='reviewed'||!Number.isInteger(c.caseCount)||c.caseCount<10||c.caseCount>15||!Number.isInteger(c.reviewerCount)||c.reviewerCount<2||c.reviewerCount>20||c.independent!==true||typeof c.averageExtraMinutes!=='number'||!Number.isFinite(c.averageExtraMinutes)||c.averageExtraMinutes<0||c.averageExtraMinutes>30||!text(c.report,20,4000)||!noFuture(c.reviewedOn))return 'Calibração pendente: registre 10–15 casos reais, ao menos dois avaliadores independentes, tempo adicional médio de até 30 minutos, relatório e data antes de ativar a nova régua.';
  return null;
}
