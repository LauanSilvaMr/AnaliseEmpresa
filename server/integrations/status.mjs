// Process-local diagnostic counters; no secrets, personal data, raw errors or outbound probes.
import { inspectEmailConfiguration } from './email-preflight.mjs';
const registry = [
 {id:'cnpj',name:'BrasilAPI',purpose:'Consulta de CNPJ',perActor:10,perInstance:60},
 {id:'cep',name:'ViaCEP',purpose:'Consulta de endereço',perActor:10,perInstance:60},
 {id:'search',name:'Data Stone',purpose:'Pesquisa empresarial',perActor:5,perInstance:30}
];
export function selectedEmailProvider(env){
 return (env.EMAIL_PROVIDER?.trim()||(env.RESEND_API_KEY?.trim()?'resend':'smtp')).toLowerCase();
}
function emailConfig(env){
 const present=k=>typeof env[k]==='string'&&env[k].trim().length>0;
 const selected=selectedEmailProvider(env);
 const providers={resend:['Resend',['RESEND_API_KEY','RESEND_FROM']],brevo:['Brevo',['BREVO_API_KEY','BREVO_FROM_EMAIL']],smtp:['SMTP',['SMTP_HOST','SMTP_FROM']]};
 const entry=Object.hasOwn(providers,selected)?providers[selected]:null;
 const configured=!!entry&&[...entry[1],'ADTIS_DELIVERY_KEY','APP_ORIGIN'].every(present)&&!(selected==='smtp'&&present('SMTP_USER')&&!present('SMTP_PASSWORD'));
 const {transport,application,webhook,selection}=inspectEmailConfiguration(env);
 return {id:'email',name:'E-mail transacional',purpose:'Verificação, convites e recuperação de contas',provider:entry?.[0]||'Não reconhecido',status:configured?'CONFIG_PRESENT':'CONFIG_INCOMPLETE',requests:null,scope:'Configuração visível ao processo HTTP; não verifica o worker nem a entrega.',preflight:{transport,application,webhook,selection}};
}
export function createIntegrationMonitor({clock=Date.now,environment=process.env}={}){
 const since=new Date(clock()).toISOString(),counters=new Map(registry.map(r=>[r.id,{requests:0,success:0,rateLimited:0,failures:0,rejected:0,lastSuccessAt:null,lastFailureAt:null,status:'UNVERIFIED'}]));
 async function observe(id,operation){
  const c=counters.get(id);if(!c)throw Error('UNKNOWN_INTEGRATION');
  c.requests++;
  try{const result=await operation();c.success++;c.lastSuccessAt=new Date(clock()).toISOString();c.status='SUCCESS_OBSERVED';return result;}
  catch(e){
   if(e?.status===429)c.rateLimited++;
   else if(Number.isInteger(e?.status)&&e.status>=400&&e.status<500)c.rejected++;
   else {c.failures++;c.lastFailureAt=new Date(clock()).toISOString();c.status='ERROR_OBSERVED';}
   throw e;
  }
 }
 function snapshot(){
  return {since,scope:'HTTP_PROCESS',items:[
   ...registry.map(r=>({...r,...counters.get(r.id),scope:'Endpoints de cadastro desta instância; inclui consultas atendidas pelo cache. Limites locais por minuto, não cotas do provedor.'})),
   emailConfig(environment),
   ...[{id:'forms',name:'Google Forms / Microsoft Forms',purpose:'Captação externa'},{id:'drive',name:'Google Drive',purpose:'Documentos'},{id:'calendar',name:'Google Calendar',purpose:'Agenda'},{id:'ai',name:'Assistente de IA',purpose:'Apoio à análise e aos relatórios'}].map(r=>({...r,status:'NOT_IMPLEMENTED',requests:null,scope:'Integração ainda não implementada; nenhuma chamada externa realizada.'}))
  ]};
 }
 return {observe,snapshot};
}
