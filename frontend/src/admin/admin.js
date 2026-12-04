import {renderMailboxRequests} from './mailbox-requests.js';
import {adminAreas,adminTabs} from './navigation.js';
import {renderAdminPreview} from './preview.js';
import { internalDestination } from '../access/session-ui.js';
import { renderIntegrations } from './integrations.js';
import { renderChildAnalytics } from './child-analytics.js';
import { renderMethodologyEditor } from './methodology-editor.js';
export { prepareMethod } from './methodology-model.js';
export function hasGlobal(session,action){
 return session?.activeContext?.type==='INTERNAL'&&Array.isArray(session.capabilities)&&session.capabilities.some(c=>c.action===action&&c.context==='INTERNAL'&&c.scope?.type==='GLOBAL');
}
export function reportCompany(search){
 const value=new URLSearchParams(search).get('empresa');
 return typeof value==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value)?value.toLowerCase():null;
}
if(typeof document!=='undefined'){
 const embedded=window.parent!==window&&new URLSearchParams(location.search).get('embedded')==='1';
 if(embedded)document.documentElement.setAttribute('data-admin-embedded','');
 const $=id=>document.getElementById(id),content=$('content'),status=$('status');
 const rows=v=>Array.isArray(v)?v:[],node=(tag,text,cls)=>{const x=document.createElement(tag);if(text!==undefined)x.textContent=String(text??'');if(cls)x.className=cls;return x;};
 const requestedCompany=reportCompany(location.search);
 let session=null,tab=requestedCompany?'reports':adminAreas.find(a=>a.area===new URLSearchParams(location.search).get('area'))?.id||'methods',busy=false,generation=0,preview=false;
 const can=a=>hasGlobal(session,a),notify=(m,e=false)=>{status.textContent=m;status.dataset.error=String(e);};
 const accountSlot=()=>sessionStorage.getItem('adtis-account-tab-v1')??'legacy';
 const accountUrl=path=>path+(path.includes('?')?'&':'?')+'account='+encodeURIComponent(accountSlot());
 async function api(path,body){const r=await fetch(path,{method:body===undefined?'GET':'POST',credentials:'same-origin',cache:'no-store',headers:{'X-ADTIS-Account':accountSlot(),...(body===undefined?{}:{'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()})},...(body===undefined?{}:{body:JSON.stringify(body)})});const data=await r.json().catch(()=>null);if(!r.ok&&data?.code==='MFA_REAUTH_REQUIRED'&&path==='/api/auth/reauthenticate'){const {completeMfa}=await import('../access/mfa-dialog.js');await completeMfa((target,options={})=>api(target,options.body),{password:body?.password});return api(path,body);}if(!r.ok||!data){const e=Error(data?.message||data?.detail||'Operação indisponível.');e.status=r.status;e.code=data?.code;throw e;}return data;}
 function panel(title){const p=node('section',undefined,'panel');p.append(node('h2',title));content.append(p);return p;}
 function label(text,input){const w=node('label',text);input.setAttribute('aria-label',text);w.append(input);return w;}
 function input(value,type='text',max=120){const i=node('input');i.type=type;i.value=value??'';i.required=true;i.maxLength=max;return i;}
 function button(name,fn){const b=node('button',name,'secondary');b.type='button';b.onclick=fn;return b;}
 async function methods(){
  const currentGeneration=generation;
  const root=panel('Metodologia e versões');
  const data=await api('/api/disec/methods');
  if(currentGeneration!==generation)return;
  const editable=can('methodology.manage')&&can('criteria.manage');
  renderMethodologyEditor({
   root,
   initial:data.initial,
   versions:rows(data.items),
   editable,
   simulate:can('methodology.simulate')?(config,notes)=>api('/api/disec/simulate',{config,notes}):null,
   simulatePortfolio:can('methodology.simulate')&&can('methodology.read')&&can('reports.read')?body=>api('/api/disec/simulate-portfolio',body):null,
   activate:editable?async({config,baseVersion,reason,password})=>{
    await api('/api/auth/reauthenticate',{password});
    const result=await api('/api/disec/methods',{config,baseVersion,reason});
    notify('Versão '+result.version+' ativada.');
    await render();
   }:null,
   setBusy:state=>{busy=state;},
  });
 }
 async function audit(){const gen=generation,p=panel('Histórico de auditoria');if(!can('audit.read')){p.append(node('p','Sem autorização.'));return;}const data=await api('/api/audit-events');if(gen!==generation)return;const list=rows(data.items);if(!list.length)p.append(node('p','Nenhum registro disponível.'));for(const e of list){const a=node('article',undefined,'item');a.append(node('h3',e.action||e.event||'Evento'),node('p',[e.created_at||e.at,e.actor_name||e.actor_id||e.actor,e.target||e.entity_id].filter(Boolean).join(' · ')));p.append(a);}}
 async function reports(){
  const gen=generation,p=panel('Relatórios DISEC');
  const allowed=rows(session?.capabilities).some(c=>c.action==='reports.read'&&c.context==='INTERNAL');if(!allowed){p.append(node('p','Sem autorização de relatórios.'));return;}
  const form=node('form'),grid=node('div',undefined,'field-grid'),search=input('','search'),version=input('','number'),state=node('select'),route=node('select'),result=node('div');
  let selectedCompany=requestedCompany,requestSequence=0;
  const mode=node('select'),since=input('','date'),until=input('','date');since.required=false;until.required=false;
  for(const [v,l] of [['current','Resultado mais recente por versão'],['history','Histórico de todas as avaliações']]){const o=node('option',l);o.value=v;mode.append(o);}
  search.required=false;version.required=false;version.min='1';version.step='1';
  if(selectedCompany){const selection=node('div',undefined,'row');selection.append(node('p','Relatório individual: empresa selecionada no Ranking.'),button('Mostrar todas as empresas',()=>{selectedCompany=null;if(embedded){window.parent.postMessage({type:'adtis:admin-selected',tab,search:location.search,clearCompany:true},location.origin);const params=new URLSearchParams(location.search);params.delete('empresa');history.replaceState(null,'',location.pathname+'?'+params);}else history.replaceState(null,'',location.pathname);selection.remove();fetchRows();}));p.append(selection);}
  for(const [v,l] of [['','Todos os estados'],['PUBLISHED','Publicados'],['OFFICIAL','Aprovados'],['IN_REVIEW','Em revisão'],['INCOMPLETE','Incompletos'],['NOT_EVALUATED','Não avaliados'],['PRELIMINARY','Preliminares'],['PENDING','Pendentes']]){const o=node('option',l);o.value=v;state.append(o);}
  for(const v of ['','Converter','Desenvolver','Conectar','Nutrir']){const o=node('option',v||'Todas as trilhas');o.value=v;route.append(o);}
  grid.append(label('Empresa, setor ou município',search),label('Versão metodológica',version),label('Situação',state),label('Trilha',route),label('Exibição',mode),label('Criadas a partir de',since),label('Criadas até',until));
  const submit=node('button','Aplicar filtros');submit.type='submit';const exportLink=node('a','Exportar CSV (Excel / LibreOffice)','action secondary');exportLink.href=accountUrl('/api/v2/reports/export');const xlsxLink=node('a','Exportar Excel (.xlsx)','action secondary');const print=button('Imprimir / salvar PDF',()=>window.print());
  const controls=node('div',undefined,'row');controls.append(submit,xlsxLink,exportLink,print);form.append(grid,controls);p.append(form,result);
  const filters=()=>{const params=new URLSearchParams();if(selectedCompany)params.set('ids',selectedCompany);for(const [k,v] of [['q',search.value.trim()],['method',version.value],['status',state.value],['route',route.value],['mode',mode.value],['since',since.value],['until',until.value]])if(v)params.set(k,v);return params.toString();};
  async function fetchRows(){const seq=++requestSequence;const query=filters(),url='/api/v2/reports'+(query?'?'+query:'');submit.disabled=true;exportLink.removeAttribute('href');xlsxLink.removeAttribute('href');print.disabled=true;result.textContent='Consultando dados autorizados...';try{
   const data=await api(url);if(gen!==generation||seq!==requestSequence)return;result.replaceChildren();exportLink.href=accountUrl('/api/v2/reports/export'+(query?'?'+query:''));xlsxLink.href=accountUrl('/api/v2/reports/xlsx'+(query?'?'+query:''));print.disabled=false;
   result.append(node('p',rows(data.items).length+' registro(s) · notas de versões diferentes não são diretamente comparáveis.'));
   if(data.mode==='history')result.append(node('p','Evolução calculada apenas entre resultados publicados da mesma empresa e versão. Nenhuma posição é atribuída ao histórico.'));
   const status={PUBLISHED:'Publicado',OFFICIAL:'Aprovado',IN_REVIEW:'Em revisão',INCOMPLETE:'Incompleto',NOT_EVALUATED:'Não avaliado',PRELIMINARY:'Preliminar',PENDING:'Pendente'};
   for(const r of rows(data.items)){const a=node('article',undefined,'item');a.append(node('h3',r.name),node('p',[r.city,r.sector,'Versão '+(r.methodVersion??'não informada'),status[r.resultStatus]||r.resultStatus].filter(Boolean).join(' · ')));const show=v=>v==null?'Não informado':Number.isFinite(v)?v.toLocaleString('pt-BR',{maximumFractionDigits:4}):String(v);a.append(node('p','Nota: '+show(r.score)+' · Trilha: '+(r.route||'Não informada')),node('p','Maturidade: '+show(r.pillars?.maturity)+' · Alinhamento: '+show(r.pillars?.alignment)+' · Prontidão: '+show(r.pillars?.readiness)));if(data.mode==='history'){a.append(node('p','Avaliação: '+r.evaluationId+' · Criada em: '+String(r.createdAt||'Não informado').slice(0,10)),node('p','Publicação: '+(r.publicationAt?String(r.publicationAt).slice(0,10):'Não publicada')+' · Variação: '+(r.scoreDelta==null?'Não comparável':show(r.scoreDelta)+' pontos')));}result.append(a);}
   if(!rows(data.items).length)result.append(node('p','Nenhum registro corresponde aos filtros.'));
  }catch(e){if(gen===generation&&seq===requestSequence)result.textContent=e.message;}finally{if(seq===requestSequence)submit.disabled=false;}}
  form.onsubmit=e=>{e.preventDefault();fetchRows();};await fetchRows();
 }
 async function health(){
  const gen=generation,p=panel('Diagnóstico da aplicação');
  const d=await api('/api/health');
  if(gen!==generation)return;
  for(const [name,value] of [['API',d.status],['Banco de dados',d.database],['Conexão TLS',d.tlsVerified===true?'Verificada':'Não verificada'],['Modo de autenticação',d.mode]]){
   const item=node('article',undefined,'item');
   item.append(node('h3',name),node('p',value||'Não informado'));
   p.append(item);
  }
  if(can('environment.read')){
   const operations=await api('/api/environment/operations');
   if(gen!==generation)return;
   const operational=panel('Saúde operacional');
   const grid=node('dl',undefined,'integration-stats');
   const bytes=value=>Number.isFinite(value)?(value/1024/1024).toLocaleString('pt-BR',{maximumFractionDigits:1})+' MiB':null;
   const percentile=value=>value==null?(operations.latency.overTenSeconds?'Acima de 10 s ou sem amostra suficiente':null):value+' ms';
   for(const [label,value] of [
    ['Requisições nos últimos 60 minutos',operations.requests],
    ['Contas ativas em cinco minutos',operations.activeAccounts+(operations.activityCapped?'+':'')],
    ['Erros HTTP 5xx',operations.status.errors],['Falhas de autenticação',operations.authFailures],
    ['Limites atingidos',operations.throttled],['Conexões ao PostgreSQL',operations.database.connections],
    ['Rollbacks do PostgreSQL',operations.database.rollbacks],['Deadlocks do PostgreSQL',operations.database.deadlocks],
    ['Limite superior do p50',percentile(operations.latency.p50UpperBoundMs)],
    ['Limite superior do p95',percentile(operations.latency.p95UpperBoundMs)],
    ['Limite superior do p99',percentile(operations.latency.p99UpperBoundMs)],
    ['Memória do processo',bytes(operations.process.rssBytes)],
    ['CPU do processo (s)',((operations.process.cpuMicros.user+operations.process.cpuMicros.system)/1e6).toLocaleString('pt-BR',{maximumFractionDigits:1})],
    ['Worker de e-mail',operations.delivery.online?'Em execução':'Sem sinal recente'],
    ['E-mails aguardando envio',operations.delivery.pending],['Tentativas esgotadas',operations.delivery.failed],
   ]){
    const stat=node('div');stat.append(node('dt',label),node('dd',value??'Sem dados'));grid.append(stat);
   }
   operational.append(grid);
  }
  if(can('account.read')&&can('superadmin.manage')){
   const report=await api('/api/communication/operations');if(gen!==generation)return;
   const p=panel('Comunicações institucionais');p.append(node('p','Últimos 30 dias · retenção de '+report.retentionDays+' dias. Aceite do provedor e entrega ao destinatário são estados diferentes.'));
   if(!rows(report.items).length)p.append(node('p','Nenhum evento de comunicação registrado.'));
   for(const item of rows(report.items))p.append(node('p',item.kind+' · '+item.state+' · '+item.count));
  }
 }
 async function child(){
  const gen=generation;
  await renderChildAnalytics({api,panel,node,label,button,can,isCurrent:()=>gen===generation});
 }
 async function integrations(){
  const gen=generation;
  await renderIntegrations({api,panel,node,label,button,can,isCurrent:()=>gen===generation,
   refresh:render,notify,setBusy:value=>{busy=value;}});
 }
 async function mailboxes(){
  const gen=generation;
  await renderMailboxRequests({api,panel,node,label,button,can,isCurrent:()=>gen===generation,refresh:render,notify,setBusy:value=>{busy=value;}});
 }
 async function institution(){
  const gen=generation,p=panel('Configuração institucional');
  const data=await api('/api/v2/institution');if(gen!==generation)return;
  p.append(node('p',data.revision?'Revisão '+data.revision:'Configuração inicial'));
  const edit=can('superadmin.manage'),form=node('form'),grid=node('div',undefined,'field-grid');
  const name=input(data.name),email=input(data.supportEmail,'email');email.required=false;
  name.disabled=email.disabled=!edit;
  grid.append(label('Nome da instituição',name),label('E-mail de atendimento no Portal',email));
  form.append(grid);p.append(form);
  if(!edit)return;
  const password=input('','password'),save=node('button','Salvar configuração');
  password.autocomplete='current-password';save.type='submit';
  form.append(label('Confirme sua senha',password),save);
  form.onsubmit=async event=>{
   event.preventDefault();if(busy)return;
   busy=true;save.disabled=true;notify('');
   try{
    await api('/api/auth/reauthenticate',{password:password.value});
    await api('/api/v2/institution',{revision:data.revision,name:name.value,supportEmail:email.value.trim()||null});
    notify('Configuração institucional salva.');await render();
   }catch(error){notify(error.message,true);}
   finally{busy=false;save.disabled=false;password.value='';}
  };
 }
 async function render(){generation++;content.replaceChildren();document.body.dataset.adminTab=tab;for(const b of document.querySelectorAll('[data-tab]'))b.setAttribute('aria-current',b.dataset.tab===tab?'page':'false');if(embedded)window.parent.postMessage({type:'adtis:admin-selected',tab,search:location.search},location.origin);try{if(preview)renderAdminPreview({tab,panel,node});else await ({methods,audit,health,reports,institution,integrations,child,mailboxes})[tab]();}catch(e){notify(e.message,true);}}
 async function load(){
  session=await api('/api/session');
  const destination=internalDestination(session);
  if(destination){(embedded?window.parent:window).location.replace(destination);return;}
  const allowed=adminTabs(session),available=Object.fromEntries(adminAreas.map(a=>[a.id,allowed.some(v=>v.id===a.id)]));
  for(const control of document.querySelectorAll('[data-tab]'))control.hidden=!available[control.dataset.tab];
  if(!Object.values(available).some(Boolean)){
   content.replaceChildren(node('p','Acesso administrativo não autorizado.','panel'));
   document.body.dataset.adminState='denied';
   return;
  }
  if(!available[tab])tab=Object.keys(available).find(key=>available[key]);
  $('identity').textContent=session.actor?.name||'Conta administrativa';
  document.body.dataset.adminState='ready';
  await render();
 }
 for(const b of document.querySelectorAll('[data-tab]'))b.onclick=()=>{if(document.body.dataset.adminState==='ready'&&!busy){tab=b.dataset.tab;notify('');render();}};
 $('reload').onclick=()=>{if(!busy){if(preview)render();else load().catch(e=>notify(e.message,true));}};
 load().catch(e=>{
  if(e.status===404&&embedded&&window.parent.ADTIS_BRIDGE_STATUS==='preview'){
   preview=true;document.body.dataset.adminState='ready';$('identity').textContent='Prévia visual · dados fictícios · somente leitura';
   for(const control of document.querySelectorAll('[data-tab]'))control.hidden=false;
   render();return;
  }
  document.body.dataset.adminState='error';notify(e.message,true);if(e.status===401)(embedded?window.parent:window).location.replace('/');
 });
}
