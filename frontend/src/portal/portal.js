import {renderCommunicationPreferences} from '../access/communication-preferences.js';
import {profileFields,profilePatch} from './profile-fields.js';
export {profilePatch} from './profile-fields.js';
import {mountCompanyChat} from './message-sync.js';
import {accessChanged} from '../access/session-ui.js';
export const rows=v=>Array.isArray(v)?v:[];
export function canCompany(session,action,id){
 return session?.activeContext?.type==='ENTERPRISE'&&session.activeContext.startupId===id&&rows(session.capabilities).some(c=>c.action===action&&c.context==='ENTERPRISE'&&c.scope?.type==='STARTUP'&&c.scope?.id===id);
}
export function visibleNotifications(items,id){return rows(items).filter(n=>!n.startup_reference||n.startup_reference===id);}
export function portalNotificationTab(n,session){
 const id=session?.activeContext?.startupId;
 if(!id||!n?.startup_reference||n.startup_reference!==id)return null;
 const destinations={document:['documents','enterprise.document.read'],task:['plans','enterprise.workflow.read'],goal:['plans','enterprise.workflow.read'],meeting:['plans','enterprise.workflow.read'],plan:['plans','enterprise.workflow.read'],result:['results','enterprise.results.read'],profile:['profile','enterprise.profile.read'],message:['messages','enterprise.workflow.read']};
 const target=destinations[n.kind];return target&&canCompany(session,target[1],id)?target[0]:null;
}
export function accountDownload(id,slot){
 return '/api/files/'+encodeURIComponent(id)+'?account='+encodeURIComponent(slot||'legacy');
}
// Only released results belonging to the active authorized company inform the overview.
const evaluationStages=Object.freeze({
 REGISTERED:'Cadastro recebido',
 IN_TRIAGE:'Em triagem cadastral',
 IN_EVALUATION:'Em avaliação',
 IN_REVIEW:'Em revisão',
 AWAITING_PUBLICATION:'Aguardando publicação',
 PUBLISHED:'Resultado publicado',
 TRIAGE_CLOSED:'Triagem encerrada',
});
function publishedRecommendation(snapshot){
 return typeof snapshot?.recommendation==='string'?snapshot.recommendation.trim()||null:null;
}
export function portalOverviewSummary(session,data,now=Date.now()){
 const id=session?.activeContext?.startupId;
 if(session?.activeContext?.type!=='ENTERPRISE'||!id||data?.company?.id!==id)return null;
 const allowed=action=>canCompany(session,action,id);
 const releases=allowed('enterprise.results.read')?rows(data.results).filter(r=>Number.isFinite(Date.parse(r.published_at))).slice().sort((a,b)=>Date.parse(b.published_at)-Date.parse(a.published_at)||String(b.id??'').localeCompare(String(a.id??''))):[];
 const release=releases[0],snapshot=release?.snapshot||{},result=snapshot.result||snapshot;
 const candidate=result.status??result.route??snapshot.route;
 const route=['Converter','Desenvolver','Conectar','Nutrir'].includes(candidate)?candidate:null;
 const value=result.final??result.score??snapshot.score;
 const score=route&&typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=100?value:null;
 const tasks=allowed('enterprise.workflow.read')?rows(data.plans).filter(p=>p.state==='ACTIVE').flatMap(p=>rows(p.tasks)).filter(t=>['OPEN','DOING','WAITING_EVIDENCE','REVIEW'].includes(t.state)):[];
 const documents=allowed('enterprise.document.read')?rows(data.documents).filter(d=>['REQUESTED','CORRECTION','REJECTED'].includes(d.state)):[];
 const evaluationStage=allowed('enterprise.results.read')&&Object.hasOwn(evaluationStages,data.evaluationStage)?data.evaluationStage:null;
 return {route,score,recommendation:publishedRecommendation(snapshot),evaluationStage,publishedAt:route?release.published_at:null,hasResultAccess:allowed('enterprise.results.read'),pendingDocuments:documents.length,openTasks:tasks.length,overdueTasks:tasks.filter(t=>Number.isFinite(Date.parse(t.due_at))&&Date.parse(t.due_at)<now).length};
}
export function documentActions(d,allowed){
 if(!allowed||!['REQUESTED','REJECTED','CORRECTION'].includes(d?.state))return [];
 return rows(d.evidence).length?['upload','SENT']:['upload'];
}
export function taskActions(plan,t,actor,allowed){
 if(!allowed||plan?.state!=='ACTIVE'||t?.assigned_to!==actor||!['OPEN','DOING','WAITING_EVIDENCE'].includes(t.state))return [];
 const actions=[];
 if(t.state!=='DOING')actions.push('DOING');
 if(t.requires_evidence){actions.push('upload');if(rows(t.evidence).length)actions.push('REVIEW');}
 else actions.push('DONE');
 return actions;
}
export function fieldGrantRequest({session,member,profile,fields,write,parentId,expiresAt},now=Date.now()){
 const id=session?.activeContext?.startupId;
 if(!canCompany(session,'enterprise.collaborator.manage',id)||!member?.active||member.id===session.actor?.id)throw Error('Selecione um colaborador ativo da empresa.');
 const parent=rows(session.assignments).find(a=>a.id===parentId&&a.role==='GESTOR_STARTUP'&&a.context==='ENTERPRISE'&&a.startupId===id&&rows(a.actions).includes('enterprise.collaborator.manage'));
 const end=Date.parse(expiresAt),limit=parent?.expiresAt==='infinity'?Infinity:Date.parse(parent?.expiresAt);
 if(!parent||!Number.isFinite(end)||end<=now||end>now+365*86400000||!(end<=limit))throw Error('Validade inválida: respeite o prazo da autorização de origem e o máximo de um ano.');
 const unique=[...new Set(rows(fields))];
 if(!unique.length||unique.some(k=>!Object.hasOwn(profileFields,k)||!profile.fields?.[k]?.read||(write&&!profile.fields[k].write)))throw Error('Selecione apenas campos que você pode delegar.');
 return {userId:member.id,resourceType:'PROFILE',resourceId:id,fields:unique,operations:write?['read','write']:['read'],parentId,expiresAt:new Date(end).toISOString()};
}
if(typeof document!=='undefined'){
 const $=id=>document.getElementById(id),content=$('content'),status=$('status');
 let session=null,portal=null,profile=null,sessionSlot=null,tab='overview',busy=false,poll=null,epoch=0,authorityEpoch=0,documentTrail=[null],documentQuery='',documentState='all',notificationTrail=[null],leaving=false,portalTelemetryStarted=false,portalHb=null;
 const portalSid=(()=>{try{let s=sessionStorage.getItem('adtis_portal_sid_v1');if(!s){s='psess_'+crypto.randomUUID().slice(0,12);sessionStorage.setItem('adtis_portal_sid_v1',s);}return s;}catch{return 'psess_'+crypto.randomUUID().slice(0,12);}})();
 function portalClientMeta(){
  try{
   const ua=navigator.userAgent||'';
   const os=ua.includes('Win')?'Windows':ua.includes('Mac')?'macOS':ua.includes('Linux')?'Linux':ua.includes('Android')?'Android':(ua.includes('iPhone')||ua.includes('iPad'))?'iOS':'';
   let browser='',bv='',m;
   if((m=ua.match(/Firefox\/([\d.]+)/))){browser='Firefox';bv=m[1];}
   else if((m=ua.match(/Edg\/([\d.]+)/))){browser='Edge';bv=m[1];}
   else if((m=ua.match(/Chrome\/([\d.]+)/))){browser='Chrome';bv=m[1];}
   else if((m=ua.match(/Version\/([\d.]+).*Safari/))){browser='Safari';bv=m[1];}
   else if(ua.includes('Safari')){browser='Safari';}
   const w=window.innerWidth||0,h=window.innerHeight||0;
   const device_type=w>0?(w<640?'mobile':w<1024?'tablet':'desktop'):'';
   const viewport=w>0&&h>0?`${w}x${h}`:'';
   let acquisition_source='direto';
   const qs=new URLSearchParams(location.search);
   if(qs.get('utm_source')||qs.get('utm_campaign'))acquisition_source='utm_campanha';
   else if(document.referrer){
    try{const ref=new URL(document.referrer);acquisition_source=ref.origin===location.origin?'interno':/google\.|bing\.|duckduckgo\.|yahoo\./i.test(ref.hostname)?'busca_organica':'referencia';}catch{acquisition_source='referencia';}
   }
   return {...(device_type?{device_type}:{}),...(os?{os}:{}),...(browser?{browser}:{}),...(bv?{browser_version:bv}:{}),...(viewport?{viewport}:{}),acquisition_source};
  }catch{return {};}
 }
 function sendPortalTelemetry(eventName,pageId,props={}){
  try{
   fetch('/api/analytics/events',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},keepalive:true,body:JSON.stringify({event_id:'evt_'+crypto.randomUUID(),event_name:eventName,schema_version:'1.0',occurred_at:new Date().toISOString(),system:'portal_empresa',service:'adtis-portal-web',environment:'production',session_id:portalSid,...(session?.actor?.id?{user_id:String(session.actor.id)}:{}),...(id()?{company_id:String(id())}:{}),page_id:pageId,trace_id:'tr_'+crypto.randomUUID().slice(0,10),origin:'real_telemetry',properties:{...portalClientMeta(),...props}})}).catch(()=>{});
  }catch{}
 }
 const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text??'');if(cls)n.className=cls;return n;};
 function setBusy(value){busy=value;for(const control of document.querySelectorAll('nav button,#reload,#logout,#contexts button'))control.disabled=value;}
 const notice=(text,error=false)=>{status.textContent=text||'';status.dataset.error=String(error);};
 const fmt=value=>{if(!value)return 'Não informado';const d=new Date(value);return Number.isNaN(+d)?String(value):d.toLocaleString('pt-BR');};
 const label=value=>({OPEN:'Aberta',DOING:'Em andamento',WAITING_EVIDENCE:'Aguardando evidência',SENT:'Enviado',REVIEWING:'Em análise',CORRECTION:'Correção solicitada',IN_PROGRESS:'Em andamento',REVIEW:'Em revisão',DONE:'Concluída',CANCELLED:'Cancelada',REQUESTED:'Solicitado',SUBMITTED:'Enviado',APPROVED:'Aprovado',REJECTED:'Rejeitado',ACTIVE:'Ativo',PUBLISHED:'Publicado',CLOSED:'Encerrado'})[value]||String(value||'Não informado');
 const id=()=>session?.activeContext?.startupId;
 const can=action=>canCompany(session,action,id());
 const path=area=>'/api/workflow/startups/'+encodeURIComponent(id())+'/'+area;
 // This selector identifies the HttpOnly session cookie for this browser tab.
 // It is not a credential and must also accompany native download requests.
 const accountSlot=()=>sessionStorage.getItem('adtis-account-tab-v1')??'legacy';
 function clearPrivate(){
  authorityEpoch++;epoch++;poll?.stop();poll=null;session=null;portal=null;profile=null;sessionSlot=null;content.replaceChildren();
  documentTrail=[null];documentQuery='';documentState='all';notificationTrail=[null];notice('');
  $('company').textContent='Portal da Empresa';$('identity').textContent='Verificando sua sessão...';$('contexts').replaceChildren();
  document.querySelector('[data-tab=members]').hidden=true;
 }
 function endSession(){
  if(leaving)return;leaving=true;clearPrivate();document.body.dataset.portalState='login';location.replace('/');
 }
 async function api(url,body,method=body===undefined?'GET':'POST',signal,key){
  const generation=authorityEpoch,slot=accountSlot();
  const response=await fetch(url,{method,signal,credentials:'same-origin',cache:'no-store',headers:{'X-ADTIS-Account':slot,...(body===undefined?{}:{'Content-Type':'application/json','Idempotency-Key':key||crypto.randomUUID()})},...(body===undefined?{}:{body:JSON.stringify(body)})});
  const value=await response.json().catch(()=>null);
  if(!response.ok||!value){if(response.status===401&&generation===authorityEpoch&&slot===accountSlot())endSession();const e=Error(value?.message||value?.detail||'Falha na comunicação com o servidor.');e.status=response.status;e.code=value?.code;throw e;}
  return value;
 }
 function panel(title){const p=node('section',undefined,'panel');p.append(node('h2',title));content.append(p);return p;}
 function empty(p,text){p.append(node('p',text,'empty'));}
 function button(text,fn,cls='secondary'){const b=node('button',text,cls);b.type='button';b.onclick=async()=>{if(busy)return;setBusy(true);b.disabled=true;notice('');try{await fn();}catch(e){notice(e.message,true);}finally{setBusy(false);b.disabled=false;}};return b;}
 function item(p,title,body,state){const a=node('article',undefined,'item'),r=node('div',undefined,'row');r.append(node('h3',title));if(state)r.append(node('span',label(state),'tag'));a.append(r);if(body)a.append(node('p',body));p.append(a);return a;}
 function evidence(p,files){for(const file of rows(files)){if(!/^[a-f0-9-]{36}$/i.test(file.id||''))continue;const a=node('a',file.name||'Baixar documento');a.href=accountDownload(file.id,accountSlot());a.rel='noopener';const line=node('p');line.append(a);p.append(line);}}
 async function renderMeeting(parent){
  const endpoint='/api/startups/'+encodeURIComponent(id())+'/disec-schedule-acceptances';
  const {analysisId,items}=await api(endpoint);
  if(!analysisId || !parent.isConnected)return;
  const box=item(parent,'Aceite de data DISEC','Confirme a data combinada com a equipe na reunião.');
  const date=node('input');
  date.type='date';date.required=true;date.setAttribute('aria-label','Data combinada com a equipe');
  const accepted=rows(items).filter(a=>a.analysisId===analysisId);
  if(accepted.length)box.append(node('p','Datas confirmadas: '+accepted.map(a=>a.date.split('-').reverse().join('/')).join(', ')));
  box.append(date,button('Confirmar data combinada',async()=>{
   if(!date.reportValidity())return;
   if(accepted.some(a=>a.date===date.value))return notice('Essa data já foi confirmada.');
   await api(endpoint,{analysisId,date:date.value});
   if(box.isConnected){box.replaceChildren(node('p','Data confirmada: '+date.value.split('-').reverse().join('/')));}
  }));
 }
 function renderOverview(){
  const p=panel('Acompanhamento da empresa'),g=node('div',undefined,'grid');
  const metrics=[['Resultados publicados',rows(portal.results).length,'enterprise.results.read'],['Documentos solicitados',portal.documentCount??rows(portal.documents).length,'enterprise.document.read'],['Planos de desenvolvimento',rows(portal.plans).length,'enterprise.workflow.read']];
  for(const [name,n,permission] of metrics){if(!can(permission))continue;const m=node('div',undefined,'metric');m.append(node('strong',n),node('small',name));g.append(m);}p.append(g);if(!g.children.length)empty(p,'Nenhum indicador disponível para suas permissões.');
  if(can('enterprise.workflow.write'))void renderMeeting(p).catch(e=>{if(p.isConnected)empty(p,e.message);});
  const summary=portalOverviewSummary(session,portal);
  if(summary?.hasResultAccess){
   const journeySteps=[
    {id:'REGISTERED',label:'Cadastro'},
    {id:'IN_TRIAGE',label:'Triagem'},
    {id:'IN_EVALUATION',label:'Avaliação DISEC'},
    {id:'PUBLISHED',label:'Publicado'},
    {id:'PLAN',label:'Desenvolvimento'},
   ];
   const activeStageIdx=rows(portal.plans).length>0?4:({REGISTERED:0,IN_TRIAGE:1,TRIAGE_CLOSED:1,IN_EVALUATION:2,IN_REVIEW:2,AWAITING_PUBLICATION:2,PUBLISHED:3}[summary.evaluationStage]??0);
   const progress=panel('Jornada da empresa na plataforma');
   const bar=node('div');bar.style.cssText='display:flex;flex-wrap:wrap;gap:8px;margin-top:6px';
   journeySteps.forEach((st,idx)=>{
    const pill=node('span',(idx<=activeStageIdx?'✓ ':'')+(idx+1)+'. '+st.label);
    pill.style.cssText='padding:6px 12px;border-radius:999px;font-size:12px;font-weight:700;'+(idx<activeStageIdx?'background:#dff1ea;color:#0f4a3f;':idx===activeStageIdx?'background:#14574b;color:#fff;':'background:#f1f5f3;color:#4a6560;');
    bar.append(pill);
   });
   progress.append(bar);
   if(summary.evaluationStage)progress.append(node('p',evaluationStages[summary.evaluationStage]));
   const released=panel('Classificação DISEC publicada');
   if(summary.route){
    released.append(node('h3',summary.route),node('p','Publicação: '+fmt(summary.publishedAt)+(summary.score===null?'':' · Nota '+summary.score)));
    if(summary.recommendation)released.append(node('p',summary.recommendation));
    released.append(button('Consultar resultados publicados',async()=>{tab='results';await render();}));
   }else empty(released,'Nenhuma classificação oficial publicada está disponível.');
  }
  const next=panel('Próximos passos');
  if(summary&&can('enterprise.document.read')){const a=item(next,'Documentos que exigem ação',summary.pendingDocuments+' na página consultada');a.append(button('Consultar documentos',async()=>{tab='documents';await render();}));}
  if(summary&&can('enterprise.workflow.read')){const a=item(next,'Atividades dos planos ativos',summary.openTasks+' em aberto · '+summary.overdueTasks+' vencida(s) nos planos exibidos');a.append(button('Consultar planos e atividades',async()=>{tab='plans';await render();}));}
  if(!can('enterprise.document.read')&&!can('enterprise.workflow.read'))empty(next,'Nenhuma ação operacional disponível para suas permissões.');
  if(portal.institution?.name&&portal.institution.supportEmail){
   const support=panel('Atendimento institucional'),link=node('a',portal.institution.supportEmail);
   link.href='mailto:'+portal.institution.supportEmail;
   support.append(node('p',portal.institution.name),link);
  }
  const gen=epoch;
  api('/api/portal/client-panel').then(cfg=>{
   if(gen!==epoch||tab!=='overview'||!cfg?.portal)return;
   const p=cfg.portal;
   if(p.welcome_message||rows(p.pinned_notices).length||rows(p.custom_kpis).length){
    const custom=panel(p.title||'Painel Executivo configurado');
    if(p.welcome_message)custom.append(node('p',p.welcome_message));
    rows(p.custom_kpis).forEach(k=>item(custom,k.label+': '+k.value,k.target||''));
    rows(p.pinned_notices).forEach(n=>item(custom,n.title,n.message));
   }
  }).catch(()=>{});
 }
 async function renderProfile(){
  const p=panel('Dados empresariais');if(!can('enterprise.profile.read')&&!can('enterprise.fields.read'))return empty(p,'Seu perfil não possui acesso aos dados empresariais.');
  const generation=epoch;const value=await api('/api/enterprise/startups/'+encodeURIComponent(id())+'/profile');
  if(generation!==epoch)return;profile=value;
  const f=node('form'),g=node('div',undefined,'field-grid');let editable=0;
  for(const [key,field] of Object.entries(profileFields)){
   if(!profile.fields?.[key]?.read)continue;const wrap=node('label',field.label,field.multiline?'full':'');
   let input;if(field.options){input=node('select');const opt=node('option','Selecione');opt.value='';input.append(opt);for(const x of field.options){const o=node('option',x);o.value=x;input.append(o);}}else{input=node(field.multiline?'textarea':'input');if(!field.multiline)input.type=field.type||'text';input.maxLength=field.max;}
   input.name=key;input.value=profile.data?.[key]??'';input.disabled=!profile.fields[key].write;input.required=Boolean(field.required&&!input.disabled&&String(input.value).trim());if(!input.disabled)editable++;wrap.append(input);g.append(wrap);
  }
  f.append(g);if(profile.identity){const legal=node('p','Identificação legal: '+(profile.identity.type||'')+' · '+(profile.identity.document||'Não informada'));f.append(legal);}
  if(editable){const save=node('button','Salvar alterações');save.type='submit';f.append(save);f.onsubmit=async e=>{e.preventDefault();if(busy)return;setBusy(true);save.disabled=true;try{const patch=profilePatch(profile,Object.fromEntries(new FormData(f)));if(!Object.keys(patch).length){notice('Nenhuma alteração para salvar.');return;}await api('/api/enterprise/startups/'+encodeURIComponent(id())+'/profile',{patch,revision:profile.revision});await load();notice('Perfil atualizado no servidor.');}catch(e){notice(e.message,true);}finally{setBusy(false);save.disabled=false;}};}
  p.append(f);if(!g.children.length)empty(p,'Nenhum campo autorizado.');
 }
 function renderResults(){const p=panel('Resultados DISEC publicados');if(!can('enterprise.results.read'))return empty(p,'Seu perfil não possui acesso aos resultados.');const list=rows(portal.results);if(!list.length)return empty(p,'Ainda não há resultados publicados para esta empresa.');if(can('enterprise.evaluation.request')){const box=node('div',undefined,'item'),reason=node('textarea');reason.maxLength=2000;reason.setAttribute('aria-label','Justificativa de reavaliação');box.append(node('h3','Solicitar reavaliação'),reason,button('Solicitar reavaliação',async()=>{if(reason.value.trim().length<10)throw Error('Informe pelo menos 10 caracteres de justificativa.');await api('/api/portal/startups/'+encodeURIComponent(id())+'/reevaluation',{reason:reason.value.trim()});reason.value='';notice('Solicitação de reavaliação registrada. Aguarde análise administrativa.');}));p.append(box);}for(const r of list){const s=r.snapshot||{},d=s.result||s;const a=item(p,s.title||'Avaliação DISEC','Publicação: '+fmt(r.published_at),'PUBLISHED');const grade=d.final??d.score??s.score;a.append(node('p','Nota final: '+(grade==null?'Não informada':String(grade))));const route=d.status??s.status??d.route??s.route;if(route)a.append(node('p','Trilha: '+String(route)));const recommendation=publishedRecommendation(s);if(recommendation)a.append(node('h4','Recomendação publicada'),node('p',recommendation));const notes=d.notes??d.pillars??s.notes;const names={maturity:'Maturidade',alignment:'Alinhamento',readiness:'Prontidão'};if(notes&&typeof notes==='object'){for(const [k,v] of Object.entries(notes))if(Object.hasOwn(names,k)&&typeof v==='number')a.append(node('p',names[k]+': '+v));}}}
 async function upload(target,file){if(!file||!file.size||file.size>10*1024*1024||!['application/pdf','image/png','image/jpeg'].includes(file.type))throw Error('Selecione um PDF, PNG ou JPEG de até 10 MB.');const data=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result).split(',')[1]);r.onerror=()=>reject(Error('Não foi possível ler o arquivo.'));r.readAsDataURL(file);});await api('/api/files',{...target,name:file.name,mime:file.type||'application/octet-stream',data});}
 function uploadControl(a,target){const input=node('input');input.type='file';input.accept='.pdf,.png,.jpg,.jpeg';input.setAttribute('aria-label','Selecionar evidência');const b=button('Enviar arquivo',async()=>{await upload(target,input.files[0]);await load();notice('Arquivo recebido pelo servidor.');});a.append(input,b);}
 function transition(a,kind,record,state,text){const reason=node('input');reason.placeholder='Justificativa (8 a 500 caracteres)';reason.setAttribute('aria-label','Justificativa');reason.maxLength=500;const b=button(text,async()=>{if(reason.value.trim().length<8)throw Error('Informe uma justificativa de pelo menos 8 caracteres.');await api('/api/workflow/'+kind+'/'+encodeURIComponent(record.id)+'/transition',{state,revision:record.revision,reason:reason.value.trim()});await load();notice('Atualização registrada.');});a.append(reason,b);}
 function renderPlans(){
  const p=panel('Planos, metas e atividades');if(!can('enterprise.workflow.read'))return empty(p,'Seu perfil não possui acesso aos planos.');const list=rows(portal.plans);if(!list.length)return empty(p,'Nenhum plano registrado.');
  for(const plan of list){const a=item(p,plan.title,plan.objectives||'',plan.state);if(plan.route)a.append(node('p','Trilha: '+plan.route));if(plan.next_evaluation_at)a.append(node('p','Próxima avaliação: '+fmt(plan.next_evaluation_at)));
   for(const goal of rows(plan.goals))item(a,goal.title||'Meta',goal.description||'',goal.state);
   for(const task of rows(plan.tasks)){const t=item(a,task.title,(task.description||'')+(task.due_at?' · Prazo: '+fmt(task.due_at):''),task.state);evidence(t,task.evidence);const actions=taskActions(plan,task,session.actor.id,can('enterprise.workflow.write'));if(actions.includes('upload'))uploadControl(t,{taskId:task.id});if(actions.includes('DOING'))transition(t,'tasks',task,'DOING','Iniciar atividade');if(actions.includes('REVIEW'))transition(t,'tasks',task,'REVIEW','Enviar para revisão');if(actions.includes('DONE'))transition(t,'tasks',task,'DONE','Concluir atividade');if(task.overdue)t.append(node('p','Prazo vencido','meta'));}
   for(const meeting of rows(plan.meetings)){const m=item(a,meeting.title||'Reunião',fmt(meeting.starts_at)+' · '+(meeting.objectives||''),meeting.state);if(meeting.recommendations)m.append(node('p',meeting.recommendations));}
  }
 }
 function renderDocuments(){
  const p=panel('Solicitações de documentos');if(!can('enterprise.document.read'))return empty(p,'Seu perfil não possui acesso aos documentos.');const search=node('div',undefined,'document-search');
  const q=node('input');q.type='search';q.maxLength=200;q.value=documentQuery;q.setAttribute('aria-label','Pesquisar documentos');q.placeholder='Título, motivo ou arquivo';q.style.cssText='min-width:0;max-width:100%';
  const s=node('select');s.setAttribute('aria-label','Situação documental');for(const v of ['all','REQUESTED','SENT','REVIEWING','APPROVED','REJECTED','CORRECTION','UNLINKED']){const o=node('option',v==='all'?'Todas as situações':label(v));o.value=v;s.append(o);}s.value=documentState;
  search.append(q,s,button('Pesquisar',()=>load([null],q.value.trim(),s.value)));p.append(search);
  const list=rows(portal.documents);if(!list.length)empty(p,'Nenhum documento solicitado nesta página.');
  for(const d of list){const a=item(p,d.title,(d.reason||'')+(d.due_at?' · Prazo: '+fmt(d.due_at):''),d.state);if(d.reviewFeedback)a.append(node('h4','Orientação da revisão'),node('p',d.reviewFeedback));a.append(node('p','Versão documental '+(d.document_version||1)+(d.superseded?' · Substituída':'')));if(d.state==='APPROVED'){const labels={UNKNOWN:'Sem validade informada',VALID:'Válido',EXPIRING:'Próximo do vencimento',EXPIRED:'Vencido'};a.append(node('p','Validade: '+(d.validity_date?d.validity_date.split('-').reverse().join('/')+' · ':'')+(labels[d.validity_status]||labels.UNKNOWN)));}for(const file of rows(d.evidence)){if(!/^[a-f0-9-]{36}$/i.test(file.id||''))continue;const line=node('p');const link=node('a',file.name||'Baixar documento');link.href=accountDownload(file.id,accountSlot());link.rel='noopener';line.append(link,node('span',file.created_at&&Number.isFinite(Date.parse(file.created_at))?' · Enviado em '+fmt(file.created_at):' · Data de envio não informada'));a.append(line);}const actions=documentActions(d,can('enterprise.document.write'));if(actions.includes('upload'))uploadControl(a,{documentId:d.id});if(actions.includes('SENT'))transition(a,'documents',d,'SENT','Enviar documento para análise');}
  if(documentTrail.length>1||portal.documentNextCursor){const nav=node('div');nav.style.cssText='display:flex;flex-wrap:wrap;gap:8px;align-items:center';if(documentTrail.length>1)nav.append(button('Página anterior',()=>load(documentTrail.slice(0,-1),documentQuery,documentState)));nav.append(node('span','Página '+documentTrail.length));if(portal.documentNextCursor)nav.append(button('Próxima página',()=>load([...documentTrail,portal.documentNextCursor],documentQuery,documentState)));p.append(nav);}
 }
 async function renderMessages(){
  const p=panel('Comunicação com a equipe ADTIS');if(!can('enterprise.workflow.read'))return empty(p,'Seu perfil não possui acesso às mensagens.');
  const endpoint=path('messages');
  poll=mountCompanyChat(p,{read:async signal=>(await api(endpoint,undefined,'GET',signal)).items,send:(body,key)=>api(endpoint,{body},'POST',undefined,key),canSend:can('enterprise.workflow.write'),actorId:session.actor?.id});
 }
 async function renderMembers(){
  const p=panel('Colaboradores e permissões por campo');
  if(!can('enterprise.collaborator.manage'))return empty(p,'Seu perfil não pode administrar colaboradores.');
  const gen=epoch,companyId=id(),base='/api/enterprise/startups/'+encodeURIComponent(companyId);
  const [current,delegations]=await Promise.all([api(base+'/profile'),api(base+'/delegations')]);if(gen!==epoch)return;
  const members=rows(portal.members);
  for(const m of members)item(p,m.name||m.id,m.login||'',m.active?'Ativo':'Inativo');
  if(!members.length)empty(p,'Nenhum colaborador vinculado.');
  const grants=panel('Autorizações de campos registradas');
  const profileGrants=rows(delegations.items).filter(d=>d.resourceType==='PROFILE'&&d.resourceId===companyId);
  if(!profileGrants.length)empty(grants,'Nenhuma autorização de perfil registrada por esta conta.');
  for(const d of profileGrants){const m=members.find(m=>m.id===d.userId);const a=item(grants,(m?.name||d.userId)+' · '+(profileFields[d.field]?.label||d.field),(d.operation==='write'?'Edição':'Leitura')+' · Validade: '+fmt(d.expiresAt),d.revoked?'Revogada':Date.parse(d.expiresAt)<=Date.now()?'Expirada':'Ativa');if(!d.revoked)a.append(button('Revogar autorização',async()=>{await api('/api/enterprise/delegations/'+encodeURIComponent(d.id)+'/revoke',{});await load();notice('Autorização revogada.');}));}
  const parents=rows(session.assignments).filter(a=>a.role==='GESTOR_STARTUP'&&a.context==='ENTERPRISE'&&a.startupId===companyId&&rows(a.actions).includes('enterprise.collaborator.manage'));
  const candidates=members.filter(m=>m.active&&m.id!==session.actor?.id);
  if(!parents.length||!candidates.length)return;
  const grant=panel('Delegar campos do perfil'),f=node('form');
  const field=(caption,control)=>{const l=node('label',caption);l.append(control);f.append(l);return control;};
  const member=node('select');for(const m of candidates){const o=node('option',m.name||m.id);o.value=m.id;member.append(o);}field('Colaborador',member);
  const parent=node('select');for(const a of parents){const o=node('option','Gestor · '+fmt(a.expiresAt));o.value=a.id;parent.append(o);}field('Autorização de origem',parent);
  const list=node('fieldset');list.append(node('legend','Campos autorizados'));const inputs=[];
  for(const [key,c] of Object.entries(profileFields)){if(!current.fields?.[key]?.read)continue;const box=node('input');box.type='checkbox';box.value=key;box.style.width='auto';const wrap=node('label');wrap.style.cssText='display:flex;align-items:center;gap:8px;margin:7px 0';wrap.append(box,node('span',c.label));list.append(wrap);inputs.push(box);}f.append(list);
  const mode=node('select');for(const [value,label] of [['read','Somente leitura'],['write','Leitura e edição']]){const o=node('option',label);o.value=value;mode.append(o);}field('Operações',mode);
  const expiry=node('input');expiry.type='datetime-local';expiry.required=true;field('Validade (horário local)',expiry);
  const save=node('button','Conceder autorização');save.type='submit';f.append(save);grant.append(f);
  f.onsubmit=async e=>{e.preventDefault();if(busy)return;setBusy(true);save.disabled=true;try{
   const spec=fieldGrantRequest({session,member:candidates.find(m=>m.id===member.value),profile:current,fields:inputs.filter(i=>i.checked).map(i=>i.value),write:mode.value==='write',parentId:parent.value,expiresAt:expiry.value});
   await api(base+'/delegations',spec);await load();notice('Permissões por campo registradas.');
  }catch(e){notice(e.message,true);}finally{setBusy(false);save.disabled=false;}};
 }
 async function renderNotifications(){
  const p=panel('Notificações'),generation=epoch,cursor=notificationTrail.at(-1);
  let data;try{data=await api('/api/notifications'+(cursor?'?cursor='+encodeURIComponent(cursor):''));}
  catch(e){if(generation!==epoch)return;if(cursor&&e.code==='INVALID_NOTIFICATION_CURSOR'){notificationTrail=[null];await render();notice('A página não está mais disponível. Exibindo o início das notificações.');return;}throw e;}
  if(generation!==epoch)return;
  const list=visibleNotifications(data.items,id());
  if(!list.length)empty(p,'Nenhuma notificação disponível.');
  for(const n of list){
   const names={task:'Atividade',goal:'Meta',meeting:'Reunião',document:'Documento',plan:'Plano de desenvolvimento',result:'Resultado DISEC',profile:'Perfil empresarial',account:'Conta',SECURITY:'Segurança da conta'};
   const a=item(p,n.communication_title||(n.event_type==='DOCUMENT_EXPIRING'?'Documento próximo do vencimento':n.event_type==='DOCUMENT_EXPIRED'?'Documento vencido':names[n.kind]||'Notificação'),fmt(n.created_at)+(n.priority==='HIGH'?' · Prioridade alta':''),n.resolved_at?'Resolvida':n.read_at?'Lida':'Não lida');
   const target=portalNotificationTab(n,session);
   if(target)a.append(button('Abrir área relacionada',async()=>{tab=target;await load();}));
   if(!n.read_at&&!n.resolved_at)a.append(button('Marcar como lida',async()=>{await api('/api/notifications/'+encodeURIComponent(n.id)+'/read',{});await render();}));
  }
  const nav=node('div');nav.style.cssText='display:flex;flex-wrap:wrap;gap:8px;align-items:center';
  if(notificationTrail.length>1)nav.append(button('Página anterior de notificações',async()=>{notificationTrail.pop();await render();}));
  nav.append(node('span','Página '+notificationTrail.length));
  if(data.nextCursor)nav.append(button('Próxima página de notificações',async()=>{notificationTrail.push(data.nextCursor);await render();}));
  p.append(nav);
  if(session?.login&&!/@adtis\.org\.br$/i.test(session.login)){const transition=node('a','Atualizar identidade legada','action secondary');transition.href='/pages/identity-continuity.html?mode=transition';p.append(transition);}
  await renderCommunicationPreferences({root:p,api,isCurrent:()=>!leaving&&generation===epoch});
 }
 async function render(){const generation=++epoch;poll?.stop();poll=null;content.replaceChildren();for(const b of document.querySelectorAll('[data-tab]'))b.setAttribute('aria-current',b.dataset.tab===tab?'page':'false');try{await ({overview:renderOverview,profile:renderProfile,results:renderResults,plans:renderPlans,documents:renderDocuments,members:renderMembers,messages:renderMessages,notifications:renderNotifications})[tab]();}catch(e){if(!leaving&&generation===epoch)notice(e.message,true);}}
 async function load(trail=[null],query='',state='all'){
  if(leaving)return;
  clearPrivate();const generation=epoch,slot=accountSlot();
  documentTrail=trail;documentQuery=query;documentState=state;notificationTrail=[null];
  document.body.dataset.portalState='loading';
  try{
  const current=await api('/api/session');
  if(leaving||generation!==epoch||slot!==accountSlot())return;
  session=current;sessionSlot=slot;
  $('identity').textContent=session.actor?.name||'Conta autenticada';
  $('contexts').replaceChildren();
  if(session.activeContext?.type==='INTERNAL'){
   $('contexts').append(button('Voltar ao ambiente interno',()=>location.replace('/')));
  }
  for(const c of rows(session.contexts)){
   if(c.type!=='INTERNAL'&&c.type!=='ENTERPRISE')continue;
   if(c.type===session.activeContext?.type&&(c.startupId||null)===(id()||null))continue;
   const caption=c.type==='INTERNAL'?'Ambiente interno':c.name||c.startupName||'Outra empresa';
   const control=button(caption,async()=>{await api('/api/identity/context',{type:c.type,startupId:c.startupId||null});if(c.type==='INTERNAL')location.replace('/');else{tab='overview';await load();}});control.disabled=busy;$('contexts').append(control);
  }
  if(session.activeContext?.type!=='ENTERPRISE'||!id()){const p=panel('Selecione seu ambiente');empty(p,'Escolha um contexto autorizado no menu. Caso não tenha nenhum, solicite acesso ao administrador.');document.body.dataset.portalState='context';return;}
  const params=new URLSearchParams({documentQuery:query,documentState:state});const cursor=trail[trail.length-1];if(cursor)params.set('documentCursor',cursor);
  let data;
  try{data=await api('/api/portal?'+params);}catch(e){if(generation!==epoch||leaving)return;if(e.code==='INVALID_DOCUMENT_CURSOR'&&cursor){await load([null],query,state);notice('A página não está mais disponível. Exibindo o início da consulta.');return;}throw e;}
  if(leaving||generation!==epoch||slot!==accountSlot())return;
  portal=data;
  document.querySelector('[data-tab=members]').hidden=!can('enterprise.collaborator.manage');if(tab==='members'&&!can('enterprise.collaborator.manage'))tab='overview';
  if(portal.company?.id!==id()){portal=null;throw Error('Contexto empresarial inconsistente.');}
  $('company').textContent=portal.company.name||'Minha empresa';
  await render();if(!leaving&&session===current&&slot===accountSlot()){
   document.body.dataset.portalState='ready';
   if(!portalTelemetryStarted){
    portalTelemetryStarted=true;
    sendPortalTelemetry('session_start','/portal/'+tab);
    sendPortalTelemetry('page_view','/portal/'+tab,{feature:'portal_'+tab});
    portalHb=window.setInterval(()=>{if(document.visibilityState==='visible'&&portal&&!leaving)sendPortalTelemetry('session_heartbeat','/portal/'+tab);},45000);
   }
  }
  }catch(error){if(!leaving&&generation===epoch&&slot===accountSlot())throw error;}
 }
 function showSessionError(error){if(leaving)return;document.body.dataset.portalState='error';notice(error.message,true);}
 async function revalidate(restored=false){
  if(leaving)return;
  const slot=accountSlot();
  if(restored||!session||sessionSlot!==slot)return load();
  const generation=authorityEpoch,current=session;
  let fresh;
  try{fresh=await api('/api/session');}
  catch(error){if(!leaving&&generation===authorityEpoch&&slot===accountSlot()&&session===current)throw error;return;}
  if(leaving||generation!==authorityEpoch||slot!==accountSlot()||session!==current)return;
  // Field delegations can change without changing the coarse capabilities.
  if(accessChanged(current,fresh)||current.authorizationVersion!==fresh.authorizationVersion)await load();
 }
 function sessionEvent(event){
  revalidate(event.type==='adtis:session-restored').then(()=>{if(typeof event.detail?.resolve==='function')event.detail.resolve();},error=>{showSessionError(error);if(typeof event.detail?.reject==='function')event.detail.reject(error);});
 }
 for(const b of document.querySelectorAll('[data-tab]'))b.onclick=()=>{if(!portal||busy)return;if(tab!==b.dataset.tab){notificationTrail=[null];tab=b.dataset.tab;sendPortalTelemetry('feature_use','/portal/'+tab,{feature:'portal_'+tab});sendPortalTelemetry('page_view','/portal/'+tab);}else{tab=b.dataset.tab;}notice('');render();};
 $('reload').onclick=async()=>{if(busy)return;setBusy(true);try{await load();notice('Dados atualizados.');}catch(e){document.body.dataset.portalState='error';notice(e.message,true);if(e.status===401)location.replace('/');}finally{setBusy(false);}};
 $('logout').onclick=async()=>{if(busy)return;setBusy(true);try{await api('/api/auth/logout',{});location.replace('/');}catch(e){notice(e.message,true);}finally{setBusy(false);}};
 window.addEventListener('adtis:session-restored',sessionEvent);
 window.addEventListener('adtis:authorization-changed',sessionEvent);
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')revalidate().catch(showSessionError);});
 window.addEventListener('pagehide',()=>{if(portalHb!==null){window.clearInterval(portalHb);portalHb=null;}if(portalTelemetryStarted)sendPortalTelemetry('page_exit','/portal/'+tab);clearPrivate();document.body.dataset.portalState='loading';});
 window.addEventListener('pageshow',event=>{if(event.persisted){leaving=false;load().catch(showSessionError);}});
 load().catch(showSessionError);
}
