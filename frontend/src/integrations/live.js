/* ADTIS 2.0 — live adapter for the user's approved ZIP layout.
 * Reuses the existing authorized PostgreSQL API; never uses demo state in live mode.
 * The ZIP's shapes are presentation-only; all writes go through the backend.
 */
(function(){
'use strict';
const page=location.pathname;
const root=page==='/' || page.endsWith('/index.html');
const standalone=window.top===window;
const accessPolicy=()=>import('../access/session-ui.js');
const section=root?'overview':page.includes('analises')?'analyses':page.includes('ranking')?'ranking':page.includes('gestao-pessoas')?'people':page.includes('acompanhamento-360')?'portfolio':'unknown';
let session=null,live=false,loading=false,refreshPending=false,leaving=false;
const gatedElements=new Map();
let syntheticEventsRegistered=false,portfolioEventsRegistered=false;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const date=v=>v?String(v).slice(0,10):'';
const number=v=>v===null||v===undefined||!Number.isFinite(Number(v))?null:Number(v);
const list=v=>Array.isArray(v)?v:[];
const isPublished=v=>v?.disecPublished?.result?.complete===true && typeof v.disecPublished.result.final==='number' && Number.isFinite(v.disecPublished.result.final) && v.disecPublished.result.final>=0 && v.disecPublished.result.final<=100;
const status=s=>s==='PUBLICADA'?'Publicada':s==='EM_REVISAO'?'Em revisão':s==='EM_AUDITORIA'?'Em análise':s==='EM_TRIAGEM'?'Triagem':s==='CONCLUIDA'?'Aguardando publicação':'Sem avaliação';
function label(message,type='info'){
 if(!root)return;
 let el=document.getElementById('adtis-live-status');
 if(!el){el=document.createElement('div');el.id='adtis-live-status';
 el.style.cssText='position:fixed;right:12px;bottom:8px;z-index:99997;max-width:min(420px,calc(100% - 24px));box-sizing:border-box;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;border:1px solid #cce2d7;border-radius:999px;padding:4px 10px;background:rgba(255,255,255,.94);backdrop-filter:blur(6px);color:#14574b;font:600 11px/1.3 "Plus Jakarta Sans",system-ui;box-shadow:0 2px 10px rgba(16,47,41,.10);pointer-events:none';
 document.body.append(el);}
 el.textContent=message;el.title=message;el.style.color=type==='error'?'#9a2e2e':'#14574b';
}
// Browser tabs select an opaque session slot; the server still enforces HttpOnly cookies.
const accountTabKey='adtis-account-tab-v1';
const accountSlotPattern=/^[a-f0-9]{32}$/;
function selectedAccountSlot(){
 const slot=sessionStorage.getItem(accountTabKey);
 // Missing selectors retain legacy compatibility; a malformed stored selector must never fall back to another cookie.
 return slot===null?null:slot==='legacy'||accountSlotPattern.test(slot)?slot:'invalid';
}
function sessionButton(label,click){
 const button=document.createElement('button');button.type='button';button.textContent=label;
 button.style.cssText='padding:10px 12px;border:1px solid #b7d6ca;background:#fff;color:#14574b;border-radius:9px;text-align:left;cursor:pointer;font:inherit';
 button.addEventListener('click',click);return button;
}
function securityControl(){
 return sessionButton('Segurança da minha conta',async()=>{
  try{const {manageMfa}=await import('../access/mfa-dialog.js');await manageMfa(request);}
  catch(err){label(err.message||'Não foi possível consultar a segurança da conta.','error');}
 });
}
// Rodapé fixo da barra lateral: "Trocar ambiente" (quando houver) e "Sair", logo acima de "Recolher menu".
// A segurança da conta (MFA) continua no próprio fluxo de login, não na barra lateral.
function sidebarControl(button,icon,text){
 button.style.cssText='';button.className='adtis-sidebar-action';button.title=text;button.setAttribute('aria-label',text);
 button.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">'+icon+'</svg><span class="adtis-sidebar-action-text"></span>';
 button.querySelector('span').textContent=text;return button;
}
function mountSessionControls(){
 if(!root||document.getElementById('adtis-session-controls'))return;
 const sidebar=document.getElementById('adtis-sidebar-foot')||document.getElementById('adtis-menu')||document.querySelector('.adtis-navigation');
 if(!sidebar)return;
 const controls=document.createElement('div');controls.id='adtis-session-controls';controls.className='adtis-session-controls';
 if(session?.activeContext?.type==='INTERNAL'&&list(session.contexts).some(c=>c.type==='ENTERPRISE')){
  controls.append(sidebarControl(sessionButton('Trocar ambiente',()=>location.assign('/pages/portal-empresa.html')),'<path d="M7 7h11l-3-3M17 17H6l3 3"/>','Trocar ambiente'));
 }
 const logout=sidebarControl(logoutControl(),'<path d="M14.5 4.5h3a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2h-3"/><path d="M10 16.5 5.5 12 10 7.5M5.5 12H15"/>','Sair');logout.id='adtis-logout-control';controls.append(logout);sidebar.append(controls);
}
async function finishLoginMfa(result,slot){
 if(!result.mfaRequired)return;
 const scoped=(path,options={})=>request(path,{...options,headers:{...options.headers,'X-ADTIS-Account':slot}});
 try{const {completeMfa}=await import('../access/mfa-dialog.js');await completeMfa(scoped,{setupRequired:result.setupRequired});}
 catch(error){await scoped('/api/auth/logout',{method:'POST',body:{}}).catch(()=>{});throw error;}
}
function logoutControl(){
 const logout=sessionButton('Sair',async()=>{
  logout.disabled=true;
  try{await request('/api/auth/logout',{method:'POST',body:{}});reloadAuthorization();}
  catch(err){logout.disabled=false;label('Não foi possível sair: '+err.message,'error');}
 });
 return logout;
}
let accessLoadingStepTimer=null,accessLoadingSlowTimer=null;
function clearAccessLoadingTimers(){
 if(accessLoadingStepTimer){clearInterval(accessLoadingStepTimer);accessLoadingStepTimer=null;}
 if(accessLoadingSlowTimer){clearTimeout(accessLoadingSlowTimer);accessLoadingSlowTimer=null;}
}
function ensureAccessLoadingStyle(){
 if(!document?.head||typeof document.head.append!=='function'||document.getElementById('adtis-access-loading-style'))return;
 const style=document.createElement('style');
 style.id='adtis-access-loading-style';
 style.textContent=`.al{position:fixed;inset:0;z-index:2147483640;display:grid;place-items:center;padding:24px;overflow:hidden;background:radial-gradient(1200px 600px at 15% -10%,#d9ece5 0,transparent 60%),radial-gradient(900px 500px at 100% 110%,#cfe5dc 0,transparent 55%),#f1f5f3;font-family:'Plus Jakarta Sans',Inter,system-ui,sans-serif;color:#0e3a34}.al::before{content:"";position:absolute;inset:0;background-image:linear-gradient(#14574b0d 1px,transparent 1px),linear-gradient(90deg,#14574b0d 1px,transparent 1px);background-size:44px 44px;mask-image:radial-gradient(circle at 50% 50%,#000 0,transparent 70%);-webkit-mask-image:radial-gradient(circle at 50% 50%,#000 0,transparent 70%)}.al-card{position:relative;width:min(460px,100%);background:#fff;border-radius:22px;padding:36px 36px 28px;box-shadow:0 30px 80px -30px #0e3a3459,0 2px 0 #fff inset;border:1px solid #e1ebe7;animation:al-in .5s cubic-bezier(.2,.8,.2,1) both}.al-kick{display:flex;align-items:center;gap:8px;font-size:12px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:#14574b}.al-kick i{width:8px;height:8px;border-radius:50%;background:#1f9d6b;box-shadow:0 0 0 0 #1f9d6b80;animation:al-ping 1.8s infinite}.al-hero{display:flex;align-items:center;gap:20px;margin:22px 0 6px}.al-orb{position:relative;flex:none;width:76px;height:76px}.al-orb svg{position:absolute;inset:0;width:100%;height:100%}.al-orb .tr{stroke:#e3ece8}.al-orb .sp{stroke:url(#al-g);stroke-linecap:round;transform-origin:50% 50%;animation:al-spin 1.4s linear infinite}.al-orb .in{position:absolute;inset:12px;border-radius:50%;background:linear-gradient(145deg,#14574b,#0e3a34);display:grid;place-items:center;color:#fff;font-weight:800;font-size:15px;letter-spacing:.02em;box-shadow:0 8px 20px -8px #0e3a34}.al h1{margin:0;font-size:25px;line-height:1.15;font-weight:800;letter-spacing:-.01em}.al-sub{margin:6px 0 0;font-size:14.5px;color:#5b6f68;min-height:21px;transition:opacity .25s}.al-bar{height:6px;border-radius:99px;background:#e3ece8;overflow:hidden;margin:24px 0 18px}.al-bar i{display:block;height:100%;width:40%;border-radius:99px;background:linear-gradient(90deg,#14574b,#1f9d6b);animation:al-slide 1.5s ease-in-out infinite}.al-steps{list-style:none;margin:0;padding:0;display:grid;gap:9px}.al-steps li{display:flex;align-items:center;gap:10px;font-size:13.5px;font-weight:600;color:#8aa098;transition:color .3s}.al-steps li b{flex:none;width:20px;height:20px;border-radius:50%;border:2px solid #cfdcd6;display:grid;place-items:center;font-size:11px;color:#fff;transition:all .3s}.al-steps li.on{color:#0e3a34}.al-steps li.on b{border-color:#14574b;border-top-color:transparent;animation:al-spin .9s linear infinite}.al-steps li.ok{color:#14574b}.al-steps li.ok b{background:#14574b;border-color:#14574b}.al-foot{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:22px;padding-top:16px;border-top:1px dashed #d6e3dd;font-size:12.5px;color:#7a8f87}.al-foot svg{width:14px;height:14px;vertical-align:-2px;margin-right:6px}.al-slow{margin-top:14px;background:#fff8e8;border:1px solid #f0d9a4;border-radius:12px;padding:10px 14px;font-size:13px;font-weight:600;color:#7a4a00;display:flex;align-items:center;justify-content:space-between;gap:12px;animation:al-in .3s both}.al-slow button{font:inherit;font-weight:800;border:1px solid #14574b;background:#fff;color:#14574b;border-radius:9px;padding:6px 12px;cursor:pointer}.al-slow button:hover{background:#14574b;color:#fff}.al-orb .ck{position:absolute;inset:0;display:grid;place-items:center;opacity:0;transform:scale(.6);transition:all .35s .15s}@keyframes al-spin{to{transform:rotate(360deg)}}@keyframes al-slide{0%{transform:translateX(-110%)}100%{transform:translateX(260%)}}@keyframes al-in{from{opacity:0;transform:translateY(14px) scale(.98)}to{opacity:1;transform:none}}@keyframes al-ping{70%{box-shadow:0 0 0 9px #1f9d6b00}100%{box-shadow:0 0 0 0 #1f9d6b00}}@media(prefers-reduced-motion:reduce){.al *,.al-card{animation-duration:.01ms!important;animation-iteration-count:1!important}}`;
 document.head.append(style);
}
function accessLoadingSectionLabel(){
 return ({overview:'Preparando a Visão Geral',analyses:'Preparando a Central de Análises',ranking:'Preparando o Ranking Geral',people:'Preparando a Gestão de Pessoas',portfolio:'Preparando o Acompanhamento 360°'})[section]||'Preparando o painel';
}
function clearVeil(){
 clearAccessLoadingTimers();
 document.getElementById('adtis-live-veil')?.remove();
 for(const [element,ariaHidden] of gatedElements){
  element.inert=false;
  if(ariaHidden===null)element.removeAttribute('aria-hidden');
  else element.setAttribute('aria-hidden',ariaHidden);
 }
 gatedElements.clear();
}
function reloadAuthorization(){
 if(leaving)return;
 leaving=true;session=null;
 window.adtisRevalidateNavigation?.([]);
 window.ADTIS_BRIDGE_STATUS='loading';
 for(const dialog of document.querySelectorAll('dialog[open]'))dialog.close();
 veil('Verificando acesso','Aguarde a atualização da sua sessão.');
 location.reload();
}
function gateBackground(veil){
 for(const element of document.body.children){
  if(element===veil||element.inert)continue;
  gatedElements.set(element,element.getAttribute('aria-hidden'));
  element.inert=true;element.setAttribute('aria-hidden','true');
 }
}
window.addEventListener?.('adtis:shell-mounted',()=>{
 const gate=document.getElementById('adtis-live-veil');
 if(gate)gateBackground(gate);
});
function veil(title,detail,signIn=false){
 clearAccessLoadingTimers();
 let el=document.getElementById('adtis-live-veil');
 if(!el){el=document.createElement('section');el.id='adtis-live-veil';el.setAttribute('role','dialog');el.setAttribute('aria-modal','true');el.setAttribute('aria-labelledby','adtis-access-heading');
 document.body.append(el);}
 gateBackground(el);
 if(!signIn&&title==='Verificando acesso'){
  ensureAccessLoadingStyle();
  el.className='al';el.removeAttribute?.('style');el.setAttribute('role','status');el.setAttribute('aria-live','polite');el.setAttribute('aria-busy','true');
  const steps=['Verificando sua sessão','Confirmando permissões de acesso','Carregando dados do painel',accessLoadingSectionLabel()];
  let stepIdx=0;
  const renderSteps=(cur)=>steps.map((s,k)=>'<li class="'+(k<cur?'ok':k===cur?'on':'')+'"><b>'+(k<cur?'✓':'')+'</b>'+esc(s)+'</li>').join('');
  el.innerHTML='<div class="al-card"><div class="al-kick"><i></i>Acesso protegido</div><div class="al-hero"><div class="al-orb" aria-hidden="true"><svg viewBox="0 0 76 76" fill="none" stroke-width="6"><defs><linearGradient id="al-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#14574b"/><stop offset="1" stop-color="#3fc08d"/></linearGradient></defs><circle class="tr" cx="38" cy="38" r="34"/><circle class="sp" cx="38" cy="38" r="34" stroke-dasharray="70 144"/></svg><div class="in"><span>AD</span></div></div><div><h1 id="adtis-access-heading">'+esc(title)+'</h1><p class="al-sub" id="adtis-al-sub">'+esc(steps[0])+'…</p></div></div><div class="al-bar" aria-hidden="true"><i></i></div><ul class="al-steps" id="adtis-al-steps">'+renderSteps(0)+'</ul><div id="adtis-al-slow"></div><div class="al-foot"><span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>Conexão segura</span><span>Isso leva poucos segundos</span></div></div>';
  accessLoadingStepTimer=setInterval(()=>{
   if(!document.getElementById('adtis-live-veil')){clearAccessLoadingTimers();return;}
   if(stepIdx<steps.length-1){
    stepIdx++;
    const sub=el.querySelector?.('#adtis-al-sub'),listEl=el.querySelector?.('#adtis-al-steps');
    if(sub)sub.textContent=steps[stepIdx]+'…';
    if(listEl)listEl.innerHTML=renderSteps(stepIdx);
   }
  },1000);
  if(typeof setTimeout==='function'){
   accessLoadingSlowTimer=setTimeout(()=>{
    const slowHost=el.querySelector?.('#adtis-al-slow');
    if(slowHost&&document.getElementById('adtis-live-veil')){
     slowHost.innerHTML='<div class="al-slow"><span>Está demorando mais que o normal.</span><button type="button" id="adtis-al-retry">Tentar novamente</button></div>';
     const btn=slowHost.querySelector?.('#adtis-al-retry');
     if(btn)btn.onclick=()=>location.reload();
    }
   },8000);
  }
  return el;
 }
 el.className='';el.setAttribute('role','dialog');el.setAttribute('aria-modal','true');el.removeAttribute?.('aria-busy');
 el.style.cssText='position:fixed;inset:0;background:#f1f5f3;z-index:2147483640;display:flex;align-items:center;justify-content:center;padding:20px;font:15px "Plus Jakarta Sans",system-ui;color:#0d2925';
 el.innerHTML='<div style="background:white;border:1px solid #dce9e1;box-shadow:0 14px 35px #0e3a3421;border-radius:18px;max-width:460px;width:100%;padding:30px"><strong style="font-size:13px;color:#14574b">ADTIS 2.0 · Acesso protegido</strong><h2 id="adtis-access-heading" style="font-size:25px;margin:12px 0">'+esc(title)+'</h2><p style="line-height:1.6;color:#4a625d">'+esc(detail)+'</p>'+(
 signIn?'<form id="adtis-live-login" style="display:grid;gap:12px;margin-top:20px"><label>E-mail ou identificação de acesso<span style="display:flex;align-items:center;border:1px solid #c6ddd3;border-radius:9px;min-width:0"><input name="username" autocomplete="username" autocapitalize="none" spellcheck="false" aria-label="E-mail ou identificação de acesso" required style="display:block;min-width:0;flex:1;width:0;box-sizing:border-box;padding:12px;border:0;border-radius:9px"><span id="adtis-login-domain" hidden aria-hidden="true" style="padding-right:12px;white-space:nowrap;color:#14574b">@adtis.org.br</span></span></label><label style="display:flex;gap:8px;align-items:center"><input name="legacy" type="checkbox">Usar identificação de uma conta anterior</label><label>Senha<input type="password" name="password" autocomplete="current-password" required style="display:block;width:100%;box-sizing:border-box;padding:12px;border:1px solid #c6ddd3;border-radius:9px"></label><button style="background:#14574b;color:white;padding:13px;border:0;border-radius:9px;cursor:pointer">Entrar no sistema</button><p role="alert" id="adtis-login-error" style="color:#9a2e2e;margin:0"></p><p role="status" id="adtis-login-guidance" hidden style="color:#4a625d;margin:0"></p></form><nav style="display:flex;flex-wrap:wrap;gap:16px;margin-top:16px"><a style="color:#14574b" href="/pages/acesso.html?mode=recovery">Esqueci minha senha</a><a style="color:#14574b" href="/pages/acesso.html?mode=status">Acompanhar solicitação</a><a style="color:#14574b" href="/pages/caixa-institucional.html">Solicitar caixa institucional</a></nav>':'')+'</div>';
 if(signIn){
  const loginForm=el.querySelector('form'),domain=el.querySelector('#adtis-login-domain');
  loginForm.legacy.onchange=()=>{domain.hidden=true;};
  loginForm.username.oninput=()=>{domain.hidden=true;};
  loginForm.onsubmit=async e=>{
   e.preventDefault();const form=e.currentTarget;
   const button=form.querySelector('button'),error=form.querySelector('#adtis-login-error');
   if(button.disabled)return;
   const guidance=form.querySelector('#adtis-login-guidance');
   button.disabled=true;error.textContent='';guidance.hidden=true;guidance.textContent='';
   try {
    const {loginIdentity}=await import('../access/login-identity.js');
    const slot='legacy';
    const result=await request('/api/auth/login',{method:'POST',headers:{'X-ADTIS-Account':slot},body:{username:loginIdentity(form.username.value,form.legacy.checked),password:form.password.value}});
    form.password.value='';await finishLoginMfa(result,slot);
    sessionStorage.removeItem(accountTabKey);
    location.reload();
   } catch(ex){
    form.password.value='';error.textContent=ex.message;
    const policy=await accessPolicy().catch(()=>null);
    guidance.textContent=policy?.loginGuidance(ex.code)||'';guidance.hidden=!guidance.textContent;
    button.disabled=false;
   }
  };
 }
 return el;
}
// Signal only committed business changes; receivers re-fetch with their own authorization.
function notifyBusinessMutation(path,method){
 if(!live||session?.activeContext?.type!=='INTERNAL'||!['POST','PUT','PATCH','DELETE'].includes(String(method||'GET').toUpperCase()))return;
 if(!/^\/api\/(?:startups|analyses|disec|workflow|captacao|journey|v2|identity|files|development|notifications|enterprise)(?:\/|$)/.test(path)||['/api/identity/context','/api/disec/simulate'].includes(path))return;
 try{
  if(root)window.adtisInvalidatePanels?.(window);
  else if(window.parent&&window.parent!==window)window.parent.postMessage({tipo:'adtis:records-changed'},location.origin);
 }catch{/* Refresh is secondary; never misreport a successful server write as failed. */}
}
async function request(path, options={}){
 const slot=selectedAccountSlot();
 const {responseType,...fetchOptions}=options;
 const opts={credentials:'same-origin',cache:'no-store',...fetchOptions};
 if(!options.headers?.['X-ADTIS-Account']&&slot)opts.headers={...opts.headers,'X-ADTIS-Account':slot};
 if(options.body!==undefined && typeof options.body!=='string'){
  opts.body=JSON.stringify(options.body);
  opts.headers={...opts.headers,'Content-Type':'application/json'};
 }
 if(opts.method && !['GET','HEAD'].includes(opts.method.toUpperCase())){
  opts.headers={...opts.headers,'Idempotency-Key':opts.headers?.['Idempotency-Key']||crypto.randomUUID()};
 }
 let res;
 try{res=await fetch(path,opts);}catch{throw Error('Não foi possível conectar à API do ADTIS.');}
 if(res.ok&&responseType==='blob')return res.blob();
 let value;try{value=await res.json();}catch{value={};}
 if(!res.ok){
  if(value.code==='MFA_REAUTH_REQUIRED'&&path==='/api/auth/reauthenticate'){
   const {completeMfa}=await import('../access/mfa-dialog.js');
   await completeMfa(request,{password:options.body?.password});
   return request(path,options);
  }
  const error=new Error(value.message || value.detail || value.error || 'A API retornou HTTP '+res.status);
  error.status=res.status;error.code=value.code;throw error;
 }
 notifyBusinessMutation(path,opts.method);
 return value;
}
window.adtisApiReal={request,getSession:()=>session,refresh:()=>start(true)};
async function optional(path){try{return await request(path);}catch(e){if(e.status===403||e.status===404)return null;throw e;}}
const verticalAliases=Object.freeze({
 'ifa':'V1','reativos de diagnostico':'V2','insumos medico-hospitalares':'V3',
 'solucoes digitais':'V4','inovacao social':'V5','outras tecnologias':'V6'
});
function verticalOf(...records){
 for(const record of records){
  if(!record||typeof record!=='object')continue;
  for(const value of [record.vertical,record.verticalCode,record.profile?.vertical,record.sector]){
   if(typeof value!=='string')continue;
   const text=value.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
   if(/^v[1-6]$/.test(text))return text.toUpperCase();
   if(Object.hasOwn(verticalAliases,text))return verticalAliases[text];
  }
 }
 return '';
}
function sourcesFor(view){
 return {
  metrics:view==='overview',
  ranking:view==='overview'||view==='ranking',
  people:view==='people'
 };
}
const n=v=>number(v)??0;
function approved(r){return r?.resultStatus==='PUBLISHED' && number(r.score)!==null;}
function publishedRows(companies){
 // The company projection carries the last actually published snapshot, even during re-evaluation.
 const unique=new Map(companies.filter(isPublished).map(s=>[s.id,s]));
 return [...unique.values()].map(s=>({
  startupId:s.id,name:s.name,sector:s.sector,city:s.city,
  score:s.disecPublished.result.final,
  pillars:s.disecPublished.result.notes,route:s.disecPublished.result.status,
  resultStatus:'PUBLISHED',publicationAt:s.disecPublished.publishedAt,
  responsible:s.responsible
 }));
}
function overviewRanking(companies,ranked){
 const published=new Map(companies.filter(isPublished).map(s=>[s.id,s.disecPublished.evaluationId]));
 return list(ranked).filter(r=>approved(r)&&published.has(r.startupId)&&published.get(r.startupId)===r.evaluationId&&Number.isInteger(r.position)&&r.position>0)
  .slice(0,8).map(r=>({startupId:r.startupId,nome:r.name,indice:Number(r.score),position:r.position,methodVersion:r.methodVersion,variacao6m:null,trilhaId:(r.route||'').toLowerCase()}));
}
// Etapa operacional única (0 Triagem, 1 Auditoria, 2 DISEC, 3 Publicada), usada pela fila e pelo
// panorama da Central e pelo funil da Visão Geral, para que as duas telas mostrem os mesmos números.
// CONCLUIDA = aprovada aguardando publicação: continua em DISEC até a publicação do DISEC atual.
function stageOf(s){
 if(s?.publicationStatus==='PUBLISHED'||(!s?.publicationStatus&&s?.disecPublished?.currentAnalysis===true))return 3;
 return ({EM_TRIAGEM:0,EM_AUDITORIA:1,EM_REVISAO:2,CONCLUIDA:2,PUBLICADA:3})[s?.currentAnalysisState||s?.evaluationStatus]??0;
}
const STAGE_OF_STATE={EM_TRIAGEM:0,EM_AUDITORIA:1,EM_REVISAO:2,CONCLUIDA:2,PUBLICADA:3};
// Tempo por etapa a partir das datas reais de entrada (stageHistory, db/089) e da publicação do
// DISEC atual. Estados seguidos da mesma etapa viram um só trecho. `desde` = entrada na etapa
// atual (null se o histórico não confirma a etapa); `concluidas` = dias gastos em etapas já deixadas.
function stageTiming(s){
 const at=v=>{const t=Date.parse(v);return Number.isFinite(t)?t:null;};
 const marks=list(s?.stageHistory).map(h=>({stage:STAGE_OF_STATE[h?.state]??0,t:at(h?.at)})).filter(h=>h.t!==null);
 const current=stageOf(s);
 if(current===3&&at(s?.currentPublishedAt)!==null)marks.push({stage:3,t:at(s.currentPublishedAt)});
 const segments=[];
 for(const m of marks.sort((a,b)=>a.t-b.t))if(segments.at(-1)?.stage!==m.stage)segments.push(m);
 const last=segments.at(-1);
 return {desde:last&&last.stage===current?new Date(last.t).toISOString():null,
  concluidas:segments.slice(0,-1).map((m,i)=>({etapa:m.stage,dias:(segments[i+1].t-m.t)/864e5}))};
}
// Projeção mínima entregue ao panorama React da Central (src/features/analyses).
function panoramaEntries(companies){
 return list(companies).map(s=>({id:String(s.id),setor:s.sector||'Setor não informado',etapa:stageOf(s),
  criadaEm:s.createdAt||s.created_at||null,desde:stageTiming(s).desde,
  publicadaEm:isPublished(s)?s.disecPublished.publishedAt||null:null,
  nota:isPublished(s)?s.disecPublished.result.final:null}));
}
// Funil real: quem está numa etapa já passou pelas anteriores. Tempo médio = média dos dias
// gastos nas passagens já concluídas pela etapa (histórico real); sem passagem concluída, null.
function funnelStages(companies){
 const at=list(companies).map(stageOf);
 if(!at.length)return [];
 const count=min=>at.filter(p=>p>=min).length;
 const done=list(companies).flatMap(s=>stageTiming(s).concluidas);
 const average=i=>{const d=done.filter(x=>x.etapa===i).map(x=>x.dias);return d.length?Math.round(d.reduce((a,b)=>a+b,0)/d.length*10)/10:null;};
 return [['triagem','Triagem'],['auditoria','Auditoria'],['disec','DISEC']]
  .map(([id,nome],i)=>({id,nome,diasMedios:average(i),entraram:count(i),avancaram:count(i+1)}));
}
function makeOverview(companies,metrics,ranked){
 const pub=publishedRows(companies);
 const months=new Map();
 for(const p of pub){
  const month=date(p.publicationAt).slice(0,7),val=p.pillars?.maturity;
  if(month.length===7 && typeof val==='number'&&Number.isFinite(val)&&val>=0&&val<=100){if(!months.has(month))months.set(month,[]);months.get(month).push(val);}
 }
 const latestMonths=[...months.entries()].sort((a,b)=>a[0].localeCompare(b[0])).map(([mes,values])=>{
  const sorted=[...values].sort((a,b)=>a-b);
  const mean=values.reduce((a,b)=>a+b,0)/values.length;
  const result={mes,media:mean,p25:sorted[Math.floor((sorted.length-1)*.25)],p75:sorted[Math.floor((sorted.length-1)*.75)],anterior:null};
  return result;
 });
 const releaseMonths=Array.isArray(metrics?.publishedMonths)?metrics.publishedMonths:latestMonths.map(row=>({...row,total:months.get(row.mes).length}));
 const serie=releaseMonths.filter(row=>Number.isFinite(row.media)).map(row=>({...row,anterior:null}));
 const createdMonths=new Map();
 for(const company of companies){
  if(!Number.isFinite(Date.parse(company.createdAt)))continue;
  const mes=date(company.createdAt).slice(0,7);
  createdMonths.set(mes,(createdMonths.get(mes)||0)+1);
 }
 const cadastrosMensais=[...createdMonths].sort(([a],[b])=>a.localeCompare(b)).slice(-12)
  .map(([mes,total])=>({mes,total}));
 const dim=[['maturity','Maturidade'],['alignment','Alinhamento ao DISEC'],['readiness','Prontidão']].flatMap(([id,nome])=>{
  const values=pub.map(r=>r.pillars?.[id]).filter(v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=100);
  return values.length?[{id,nome,valor:values.reduce((a,b)=>a+b,0)/values.length}]:[];
 });
 const trailNames=['Converter','Desenvolver','Conectar','Nutrir'];
 const trailColors=['#14574b','#2f9b83','#8fdcc6','#e0a63f'];
 const trilhas=trailNames.map((nome,i)=>({id:nome.toLowerCase(),nome,cor:trailColors[i]}));
 const faixas=trilhas.map(({id,nome})=>({id,nome,valores:[0,0,0,0]}));
 const verticais=new Map();
 const pendentes=companies.filter(c=>list(c.pendingItems).length>0);
 for(const c of companies){
  const vertical=verticalOf(c)||'Sem vertical';
  verticais.set(vertical,(verticais.get(vertical)||0)+1);
 }
 for(const r of pub){
  const faixa=faixas.find(f=>f.nome===r.route);
  if(faixa)faixa.valores[r.score<=25?0:r.score<=50?1:r.score<=75?2:3]++;
 }
 const trailMonths=new Map();
 for(const r of pub){
  const month=date(r.publicationAt).slice(0,7);
  const name=trailNames.indexOf(r.route);
  if(month.length!==7||name<0)continue;
  if(!trailMonths.has(month))trailMonths.set(month,{converter:0,desenvolver:0,conectar:0,nutrir:0});
  trailMonths.get(month)[trilhas[name].id]++;
 }
 const trilhaSerie=[...trailMonths.entries()].sort((a,b)=>a[0].localeCompare(b[0]))
  .map(([mes,val])=>({mes,valores:val}));
 const pend=companies.flatMap(s=>list(s.pendingItems)
  .filter(p=>p.type==='APPROVAL').map(p=>({id:p.id,startup:s.name,concluidaEm:p.createdAt||s.date})));
 const ranking=overviewRanking(companies,ranked);
 return {
  versao:'1.0',meta:70,indicadores:{
   startups:{valor:companies.length,variacao:null},emAnalise:companies.filter(c=>stageOf(c)<3).length,
   publicadas:pub.length,metaPublicadas:null,
   indiceGeral:pub.length?pub.reduce((sum,r)=>sum+r.score,0)/pub.length:null,
   triagem:companies.filter(c=>stageOf(c)===0).length,
   emAvaliacao:companies.filter(c=>[1,2].includes(stageOf(c))).length,
   comPendencias:pendentes.length,
   criticas:pendentes.filter(c=>c.pendingItems.some(p=>p.severity==='HIGH')).length,
   emAcompanhamento:companies.filter(c=>c.activePlans>0).length,
   indiceMedio:{valor:dim.find(d=>d.id==='maturity')?.valor??null,variacao:null}
  },
  serie,trilhas,trilhaSerie,dimensoes:dim,etapas:funnelStages(companies),avaliacoesPendentes:pend,ranking,faixas,cadastrosMensais,publicacoesMensais:releaseMonths,
  verticais:[...verticais].sort(([a],[b])=>a.localeCompare(b,'pt-BR')).map(([nome,total])=>({nome,total})),
  atividades:[
   ...companies.map(c=>({titulo:c.name,detalhe:'Cadastro empresarial',timestamp:c.createdAt})),
   ...pub.map(r=>({titulo:r.name,detalhe:'Publicação DISEC · '+(r.route||'Classificação indisponível'),timestamp:r.publicationAt}))
  ].filter(a=>Number.isFinite(Date.parse(a.timestamp))).sort((a,b)=>Date.parse(b.timestamp)-Date.parse(a.timestamp)).slice(0,6)
   .map(a=>({...a,quando:date(a.timestamp),tipo:'ok'})),
  configuracao:{regras:{},dispensadas:[]}
 };
}
// Resolve only against the current authorized server projection, never a URL-provided record.
function companyFromHash(companies,hash){
 if(typeof hash!=='string'||!hash.startsWith('#empresa/'))return null;
 let id;try{id=decodeURIComponent(hash.slice(9));}catch{return null;}
 if(!id)return null;
 return list(companies).find(c=>c.id===id)||list(companies).find(c=>'CAD-'+c.id===id)||null;
}
function portfolioSearchTab(search){
 const tab=new URLSearchParams(search||'').get('tab');
 return ['documentos','plano','relacionamento','projetos'].includes(tab)?tab:'resumo';
}
let analysisRouteOpened=null;
function searchCompanies(companies,query){
 const normalize=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR');
 const terms=normalize(query).trim().split(/\s+/).filter(Boolean);
 if(!terms.length)return [];
 return list(companies).filter(c=>terms.every(term=>normalize([c.name,c.id,c.city,c.sector,c.responsible,c.evaluationLabel].join(' ')).includes(term))).slice(0,50);
}
function mountGlobalSearch(companies){
 const input=document.querySelector('input[type="search"][aria-label="Buscar"]');
 if(!input)return;input.placeholder='Buscar empresas e registros…';
 if(input.dataset.realSearch)return;input.dataset.realSearch='true';
 input.addEventListener('keydown',e=>{
  if(e.key!=='Enter')return;e.preventDefault();e.stopImmediatePropagation();
  if(document.getElementById('adtis-global-search'))return;
  const d=document.createElement('dialog');d.id='adtis-global-search';d.setAttribute('aria-label','Busca de empresas');d.style.cssText='width:min(620px,calc(100% - 24px));max-height:80vh;overflow:auto;border:1px solid #c5d9d0;border-radius:14px;padding:24px;color:#0d2925;background:#fff;font:15px "Plus Jakarta Sans",system-ui;box-sizing:border-box';
  const h=document.createElement('h2');h.textContent='Resultados da busca';
  const form=document.createElement('form');form.style.cssText='display:grid;gap:10px';
  const query=document.createElement('input');query.type='search';query.value=input.value;query.setAttribute('aria-label','Buscar registros');query.maxLength=120;query.style.cssText='width:100%;padding:12px;border:1px solid #b9cec5;border-radius:8px;font:inherit;box-sizing:border-box';
  const kind=document.createElement('select');kind.setAttribute('aria-label','Categoria de busca');kind.style.cssText='padding:10px;border:1px solid #b9cec5;border-radius:8px;font:inherit;background:white;color:#0d2925';
  const labels={all:'Todas as categorias',company:'Empresa',analysis:'Análise',document:'Documento',plan:'Plano',task:'Atividade',goal:'Meta',meeting:'Reunião',opportunity:'Oportunidade'};
  for(const [value,label] of Object.entries(labels)){const option=document.createElement('option');option.value=value;option.textContent=label;kind.append(option);}
  const body=document.createElement('div');body.setAttribute('aria-live','polite');
  const search=document.createElement('button');search.type='submit';search.textContent='Pesquisar';search.style.cssText='padding:10px 16px;background:#14574b;color:white;border:0;border-radius:8px;font:inherit;cursor:pointer';
  const close=document.createElement('button');close.type='button';close.textContent='Fechar';close.style.cssText='margin-top:12px;padding:10px 16px;border:1px solid #b9cec5;border-radius:8px;background:white;color:#14574b;font:inherit';close.onclick=()=>d.close();
  let generation=0,activeQuery='',activeKind='all';
  const tabs={document:'documentos',plan:'plano',task:'plano',goal:'plano',meeting:'relacionamento',opportunity:'projetos'};
  async function render(offset=0){
   const g=++generation;body.textContent='Consultando registros autorizados…';
   if(activeQuery.length<2){body.textContent='Digite pelo menos dois caracteres.';return;}
   try{
    const params=new URLSearchParams({q:activeQuery,kind:activeKind,offset:String(offset)});
    const data=await request('/api/search?'+params);if(!d.open||g!==generation)return;
    body.replaceChildren();
    if(!list(data.items).length)body.textContent='Nenhum registro autorizado corresponde à busca.';
    for(const c of list(data.items)){
     const row=document.createElement('div');row.style.cssText='padding:13px 0;border-bottom:1px solid #e1eae6;overflow-wrap:anywhere';
     const title=document.createElement('strong');title.textContent=c.title;
     const meta=document.createElement('p');meta.textContent=[labels[c.kind],c.kind!=='company'?c.company_name:''].filter(Boolean).join(' · ');meta.style.cssText='margin:5px 0;color:#4a625d';row.append(title,meta);
     let href=null,caption='Abrir área relacionada';
     if(c.kind==='analysis'&&analysisCan(session,'evaluation.read',c.startup_id)){href='/pages/analises.html#empresa/'+encodeURIComponent(c.startup_id);caption='Abrir análise';}
     else if(analysisCan(session,'workflow.read',c.startup_id)){href='/pages/acompanhamento-360.html'+(tabs[c.kind]?'?tab='+encodeURIComponent(tabs[c.kind]):'')+'#empresa/'+encodeURIComponent('CAD-'+c.startup_id);if(c.kind==='company')caption='Abrir acompanhamento';}
     if(href){const a=document.createElement('a');a.href=href;a.textContent=caption;a.style.color='#14574b';row.append(a);}
     body.append(row);
    }
    const nav=document.createElement('div');nav.style.cssText='display:flex;flex-wrap:wrap;gap:8px;margin-top:12px;align-items:center';
    const go=(label,next)=>{const a=document.createElement('button');a.type='button';a.textContent=label;a.onclick=()=>render(next);nav.append(a);};
    if(offset>0)go('Página anterior',offset-50);
    const p=document.createElement('span');p.textContent='Página '+(offset/50+1);nav.append(p);
    if(data.nextOffset!==null&&data.nextOffset!==undefined)go('Próxima página',data.nextOffset);
    body.append(nav);
   }catch(err){if(d.open&&g===generation)body.textContent=err.message||'Busca indisponível.';}
  }
  const submit=()=>{activeQuery=query.value.trim();activeKind=kind.value;render();};
  form.onsubmit=e=>{e.preventDefault();submit();};kind.onchange=submit;
  form.append(query,kind,search);d.append(h,form,body,close);document.body.append(d);d.addEventListener('close',()=>{generation++;d.remove();input.focus();},{once:true});d.showModal();submit();query.focus();
 },true);
}

function applyOverview(companies,metrics,ranked){
 for(const button of document.querySelectorAll('button'))if(button.textContent.trim()==='Redefinir demonstração')button.hidden=true;
 mountGlobalSearch(companies);
 const source=makeOverview(companies,metrics,ranked);
 window.DISEC_DADOS=source;
 const update=()=>{if(window.DISEC?.setDados){window.DISEC.setDados(source);return true;}return false;};
 if(!update()){let times=0;const timer=setInterval(()=>{if(update()||++times>70)clearInterval(timer)},100);}
 // The original wizard calls the live API directly instead of synthetic iframe registration.
 window.adtisCriarStartupReal=async v=>request('/api/startups',{method:'POST',body:startupPayload(v)});
 window.adtisConcluirCadastroReal=showRegistrationNextSteps;
}
function showRegistrationNextSteps(created,draft){
 const region=document.getElementById('adtis-registration-completion');
 if(!region||!session||!identityUuid.test(created?.id)||!identityUuid.test(created?.analysisId))return;
 const startupId=created.id,can=action=>analysisCan(session,action,startupId);
 const analysis={id:created.analysisId,startup_id:startupId,state:'EM_TRIAGEM'};
 region.className='card';
 region.innerHTML='<h2 class="h2">Empresa cadastrada</h2><p class="sub">'+esc(draft.nome)+'</p>'+
  '<div style="display:flex;align-items:center;flex-wrap:wrap;gap:8px">'+
  (can('document.request')&&can('document.read')?'<button class="adtis-wizard-btn soft" type="button" data-next="document">Solicitar documento</button>':'')+
  (can('role.grant')?'<button class="adtis-wizard-btn soft" type="button" data-next="assign">Atribuir analista</button>':'')+
  '<a class="adtis-wizard-btn" href="/#dash-geral?empresa='+encodeURIComponent(startupId)+'" style="text-decoration:none">Abrir no Dash Geral</a>'+
  (can('workflow.read')?'<a class="adtis-wizard-btn soft" href="/pages/acompanhamento-360.html#empresa/'+encodeURIComponent(startupId)+'" style="text-decoration:none">Abrir cadastro no Acompanhamento</a>':'')+
  '<button class="adtis-wizard-btn ghost" type="button" data-next="close">Concluir</button></div>';
 region.onclick=event=>{
  const action=event.target.closest('button[data-next]')?.dataset.next;
  if(action==='close'){region.hidden=true;region.replaceChildren();return;}
  if(action==='document'&&can('document.request')&&can('document.read'))openAnalysisRecordAction(analysis,'documentRequest');
  if(action==='assign'&&can('role.grant'))analysisAssign({realId:startupId,analysisId:analysis.id,revision:analysis.revision,n:draft.nome,assignedTo:session.actor?.id});
 };
 region.hidden=false;
 // Ao concluir o cadastro, a empresa abre direto no Dash Geral de Empresas (quando a conta pode vê-lo).
 const views=window.ADTIS_ALLOWED_VIEWS;
 if(!Array.isArray(views)||views.includes('empresas'))location.hash='#dash-geral?empresa='+encodeURIComponent(startupId);
}
function startupPayload(v){

  if(v.analista||v.logo||v.logoEscolha==='now')throw Error('A atribuição de outro analista e o envio da logo não estão disponíveis nesta etapa do cadastro real.');
  const stage=startupStage(v.estagio);if(!stage)throw Error('Selecione um estágio válido.');
  const cnpj=String(v.cnpj||'').replace(/\D/g,'');
  const cpf=String(v.cpf||'').replace(/\D/g,'');
  if(cnpj&&cnpj.length!==14)throw Error('Informe um CNPJ com 14 dígitos.');
  if(!cnpj&&cpf.length!==11)throw Error('Informe o CNPJ da empresa ou o CPF do responsável legal.');
  if(!v.nome?.trim() || !v.setor?.trim() || !v.cidade?.trim())throw Error('Nome, setor e cidade são obrigatórios.');
  if(!v.contato?.trim()||!v.email?.trim()||!v.estagio?.trim())throw Error('Informe responsável, e-mail e estágio.');
  const summary=String(v.resumo||'').trim();
  if(summary.length>0 && summary.length<30)throw Error('Descreva a solução com pelo menos 30 caracteres ou deixe a descrição em branco.');
  const payload={
   name:v.nome.trim(),sector:v.setor.trim(),city:v.cidade.trim(),documentType:cnpj?'CNPJ':'CPF',document:cnpj||cpf,
   profile:{
    contactName:v.contato.trim(),email:v.email.trim(),phone:v.telefone||'',
    website:v.site||'',summary:summary,stage,
    legalName:v.legalName||'',state:v.state||'',postalCode:v.postalCode||'',address:v.address||'',
    ...(typeof v.technology==='string'&&v.technology.trim()?{technology:v.technology.trim()}:{}),
    ...(/^V[1-6]$/.test(v.vertical||'')?{verticals:v.vertical}:{}),
    ...Object.fromEntries(Object.entries({"fundacao":"foundationYear","modelo":"businessModel","publico":"market","problema":"problemStatement","cargo":"contactRole","canal":"preferredChannel","decisor":"contactDecisionAuthority","periodoContato":"contactWindow","piloto":"pilotStatus","prazo":"followupTiming","necessidade":"primaryNeed","prioridade":"intakePriority","origem":"intakeOrigin","objetivo":"intakeGoal","observacoes":"intakeNotes"}).filter(([key])=>v[key]!==undefined).map(([key,field])=>[field,String(v[key]??'').trim()])),
    ...(summary?{summaryMode:'DESCRIBED'}:{summaryMode:'OMITTED'})
   }
  };
  if(v.evidence?.length){
   if(v.evidence.some(row=>row.title.length<3||row.reference.length<3))throw Error('Informe o título e a origem da referência documental.');
   payload.evidence=v.evidence;
  }
  if(cnpj&&v.lookupToken)payload.lookupToken=v.lookupToken;
  return payload;
}

function startupStage(value){
 const mapping={'Ideia / concepção':'Ideação','MVP':'Validação','Piloto':'Validação','Operação inicial':'Operação','Escala / tração':'Tração'};
 return mapping[value]||(['Ideação','Validação','Operação','Tração','Escala'].includes(value)?value:null);
}

function analysisProjection(s,i){
 const analysisState=s.currentAnalysisState||s.evaluationStatus||null;
 const progress=stageOf(s);
 const score=isPublished(s)?s.disecPublished.result.final:null;
 const assignedTo=s.assignedTo||null;
 return {id:i,realId:s.id,analysisId:s.analysisId||null,analysisState,assignedTo,revision:s.revision,
  publicationStatus:s.publicationStatus||'NOT_PUBLISHED',currentEvaluationId:s.currentEvaluationId||null,
  documentType:s.documentType||null,intakeOrigin:s.intakeOrigin||null,
  n:s.name,s:s.sector||'Não informado',k:progress,o:assignedTo?'u:'+assignedTo:'',ownerName:s.assignedName||(s.responsibleId===assignedTo?s.responsible:null)||assignedTo||'',evaluationLabel:s.evaluationLabel||'',nextAction:s.nextAction||'',
  desde:stageTiming(s).desde,dt:date(s.date)||date(s.created_at)||'',f:[progress>0?1:0,progress>1?1:0,progress>2?1:0],
  lib:analysisState==='EM_AUDITORIA'||analysisState==='EM_REVISAO'||analysisState==='CONCLUIDA',nota:score,
  dados:{cidade:s.city||'',contato:'',email:'',cnpj:''},_real:true};
}
async function applyAnalyses(companies,actor){
 if(typeof window.Analises?.atualizarEmpresasReais!=='function')throw Error('Central de Análises não disponibilizou o adaptador de dados reais.');
 const owners={},entries=companies.map((s,i)=>analysisProjection(s,i));
 for(const e of entries)if(e.o)owners[e.o]=[e.ownerName,'#14574b'];
 window.Analises.atualizarEmpresasReais(entries,owners);
 // Panorama React (src/features/analyses → panels/analises/analises-app.js) lê esta projeção.
 const panorama=document.getElementById('adtis-analysis-panorama');if(panorama)panorama.hidden=false;
 window.ADTIS_PANORAMA_DADOS=panoramaEntries(companies);
 window.dispatchEvent(new Event('adtis:panorama-dados'));
 document.getElementById('adtis-analysis-load-error')?.remove();
 const caps=list(session?.capabilities),can=a=>caps.some(c=>c.action===a);
 const role=can('superadmin.manage')?'sa':can('role.grant')?'admin':can('evaluation.disec.edit')?'analista':'leitor';
 const rights=[...(can('evaluation.read')?['ver_analitico']:[]),...(can('role.grant')?['direcionar']:[])];
 window.Analises.definirSessao?.({id:actor.id,nome:actor.name||actor.id,papel:role,permissoes:rights});
}
function analysisCan(snapshot,action,startupId){
 return snapshot?.activeContext?.type==='INTERNAL'&&list(snapshot.capabilities).some(c=>c.context==='INTERNAL'&&c.action===action&&(c.scope?.type==='GLOBAL'||c.scope?.type==='STARTUP'&&!!startupId&&c.scope.id===startupId));
}
function analysisOperations(company,history,snapshot){
 const out=[],can=a=>analysisCan(snapshot,a,company.realId);
 if(!company.analysisId||!can('evaluation.read'))return out;
 const latest=list(history?.items)[0],same=latest?.analysis_id===company.analysisId;
 const owns=company.assignedTo===snapshot?.actor?.id&&company.analysisState==='EM_AUDITORIA';
 if(can('role.grant'))out.push('assign');
 if(company.analysisState==='EM_TRIAGEM'&&company.assignedTo===snapshot?.actor?.id&&can('evaluation.triage'))out.push('triage');
 if(owns&&can('evaluation.disec.edit')){
  if(!same||latest.completed_at){
   if(history?.canCreate&&list(history.methods).length&&(!latest||latest.completed_at))out.push('create');
  }else if(latest.evaluator===snapshot?.actor?.id){out.push('save','complete');}
 }
 if(same&&latest.completed_at&&latest.result?.complete===true){
  if(!latest.approved_at&&latest.evaluator!==snapshot?.actor?.id&&can('evaluation.approve'))out.push('approve');
  if(latest.approved_at&&company.publicationStatus!=='PUBLISHED'&&can('evaluation.publish'))out.push('publish');
 }
 return out;
}
function disecPayload(method,fields){
 const value=k=>String(fields.get(k)??'');
 if(!Array.isArray(method?.criteria)||!Array.isArray(method?.scale))throw Error('Metodologia não disponível.');
 return {scores:method.criteria.map(c=>{
   const raw=value('score:'+c.id).trim();
   const option=method.scale.find(x=>String(x.value)===raw);
   if(raw&&!option)throw Error('Nota fora da escala: '+c.id);
   const n=raw?option.value:null;
   return {id:c.id,value:n,justification:value('justification:'+c.id),evidence:value('evidence:'+c.id),...(c.questions?.length?{answers:c.questions.map(q=>({id:q.id,text:value('answer:'+c.id+':'+q.id)}))}:{})};
  }),primaryVertical:value('primaryVertical'),secondaryVerticals:fields.getAll('secondaryVerticals').map(String),
  verticalReason:value('verticalReason'),interviewDate:value('interviewDate'),participants:value('participants'),
  strengths:value('strengths'),limitations:value('limitations')};
}
function disecHistorySummary(row){
 const result=row.result||{},value=result.final;
 const decimals=Number.isInteger(row.method?.decimals)&&row.method.decimals>=0&&row.method.decimals<=4?row.method.decimals:2;
 let score='Pendente';
 if(result.complete===true&&typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=100){
  const n=10**decimals,scaled=value*n,nearest=Math.round(scaled);
  const corrected=Math.abs(scaled-nearest)<=Number.EPSILON*Math.max(1,Math.abs(scaled))*2?nearest:scaled;
  score=(Math.floor(corrected)/n).toLocaleString('pt-BR',{minimumFractionDigits:decimals,maximumFractionDigits:decimals});
 }
 return {state:row.published_at?'Publicada':row.approved_at?'Aprovada':row.completed_at?'Concluída':'Rascunho',score,pending:(Array.isArray(result.requiredPending)?result.requiredPending.length:0)+(Array.isArray(result.missingContext)?result.missingContext.length:0)};
}
function disecCoverageHtml(row){
 const x=row.evidenceCoverage;
 if(!x||x.status==='UNAVAILABLE'||!Number.isFinite(x.coverage))return '<p>Cobertura de evidências: indisponível.</p>';
 const labels={maturity:'Maturidade',alignment:'Alinhamento',readiness:'Prontidão'},fields={score:'nota',justification:'justificativa',evidence:'evidência'};
 const gaps=list(x.gaps).map(g=>'<li>'+esc(list(row.method?.criteria).find(c=>c.id===g.id)?.name||g.id)+' · '+(g.required?'Obrigatório':'Opcional')+' · '+esc(list(g.missing).map(k=>fields[k]||k).join(', '))+'</li>').join('');
 const context=[!x.context?.vertical?'Enquadramento em vertical':null,!x.context?.interview?'Entrevista':null,...list(x.emptyPillars).map(k=>'Sem critério utilizável: '+(labels[k]||k))].filter(Boolean);
 return '<details><summary>Cobertura de evidências: '+esc(x.coverage)+'% (não é a nota DISEC)</summary><p>Critérios obrigatórios: '+esc(x.requiredCoverage==null?'Não se aplica':x.requiredCoverage+'%')+'. Mede apenas o preenchimento de nota, justificativa e referência de evidência; não confirma autenticidade ou validação documental.</p><p>'+Object.entries(labels).map(([k,v])=>esc(v)+': '+esc(x.pillars?.[k]?.coverage??'—')+'%').join(' · ')+'</p>'+(context.length?'<p>Pendências de contexto: '+esc(context.join(' · '))+'</p>':'')+(gaps?'<ul>'+gaps+'</ul>':'<p>Nenhuma lacuna de preenchimento identificada.</p>')+'</details>';
}
const analysisPath=id=>'/api/disec/analyses/'+encodeURIComponent(id);
const disecStates={EM_TRIAGEM:'Triagem',EM_AUDITORIA:'Auditoria e DISEC',EM_REVISAO:'Em revisão',CONCLUIDA:'Concluída',PUBLICADA:'Publicada',REPROVADA_TRIAGEM:'Reprovada na triagem',SUBSTITUIDA:'Substituída'};
const disecVerticals=[['V1','IFA'],['V2','Reativos de Diagnóstico'],['V3','Insumos Médico-Hospitalares'],['V4','Soluções Digitais'],['V5','Inovação Social'],['V6','Ciência de Fronteira']];
const analysisText=(key,value='',max=2000)=>'<textarea class="control" name="'+esc(key)+'" maxlength="'+max+'" rows="2" style="width:100%;box-sizing:border-box;border:1px solid #cde1d6;border-radius:8px;padding:9px;font:inherit">'+esc(value)+'</textarea>';
async function analysisAssign(company){
 if(!company?.analysisId||!analysisCan(session,'role.grant',company.realId)){window.alert('Atribuição não autorizada para esta empresa.');return;}
 try{
  const data=await request('/api/workflow/startups/'+encodeURIComponent(company.realId)+'/people');
  const people=list(data.items).filter(person=>person.canEvaluate===true);
  identityDialog('Direcionar análise · '+company.n,
   identityField('Responsável',identitySelect('userId',identityOption('','Selecione')+people.map(u=>identityOption(u.id,u.name,u.id===company.assignedTo)).join('')))+
   identityField('Justificativa',analysisText('reason'))+identityPassword(),async values=>{
    const id=values.get('userId'),reason=String(values.get('reason')||'').trim();
    if(!people.some(p=>p.id===id)||reason.length<10)throw Error('Selecione o responsável e informe uma justificativa de pelo menos 10 caracteres.');
    await identityReauth(values.get('password'));
    await request('/api/identity/analyses/'+encodeURIComponent(company.analysisId)+'/assign',{method:'POST',body:{userId:id,reason,revision:company.revision}});
    window.alert('Responsável registrado no servidor.');
   });
 }catch(e){window.alert(e.message);}
}
const childOptions2026111 = {
 'Marque o que a organização faz para acompanhar resultados:': ['Tem metas escritas','Faz reunião periódica de acompanhamento','Registra as decisões importantes','Revisa o plano a cada trimestre'],
 'Marque o que existe sobre o que a organização oferece:': ['Descrição escrita de como funciona','Nome ou marca registrados','Cuidado com dados pessoais (LGPD)','Feedback de usuários registrado'],
 'Marque os controles que existem hoje:': ['Controle de qualidade','Controle de fornecedores ou parceiros','Controle de estoque ou agenda','Acompanhamento de prazo e custo'],
 'Marque como a organização divulga o trabalho:': ['Tem site ou perfil em rede social','Recebe indicações de quem já atendeu','Tem parceiros que divulgam','Registra os contatos que recebe'],
 'Marque o que existe sobre o orçamento:': ['Orçamento anual escrito','Custo de cada serviço ou produto calculado','Lista de editais ou fontes de recurso','Previsão de receitas do próximo ano'],
};
function childEvidenceHtml(sources){
 return list(sources).map(source=>{
  const answers=list(source.questions).map(question=>{
   const options=source.formVersion==='2026.11.1'
    ? (question.tipo==='sn'?['Não','Sim']:childOptions2026111[question.texto])
    : undefined;
   const response=list(question.values).map(value=>options?.[Number(value)]??value).join('; ');
   return '<li><strong>'+esc(question.dimensao)+'</strong> · '+esc(question.texto)+'<br>'+esc(response||'Nenhuma opção marcada')+'</li>';
  }).join('');
  return '<details><summary>Respostas originais do Sistema Filho · '+esc(source.formVersion)+' · revisão '+esc(source.revision)+'</summary>'+
   '<p>Proveniência: '+esc(source.instanceId)+' / '+esc(source.personId)+'. Use a entrevista para validar as declarações antes de pontuar os critérios DISEC.</p>'+
   '<ol>'+answers+'</ol></details>';
 }).join('');
}
function evidenceValidationRows(row){
 return list(row.evidenceSources).flatMap(source=>{
  const saved=list(row.payload?.evidenceValidations).filter(v=>v.sourceRef===source.sourceRef);
  return (saved.length?saved:[{}]).map(validation=>({source,...validation}));
 });
}
function evidenceValidationEditor(row,method){
 const rows=evidenceValidationRows(row);
 if(!rows.length)return '<p>Sem fontes versionadas vinculadas a esta avaliação. As referências manuais devem ser justificadas.</p>';
 return '<details><summary>Validar fontes originais e registrar complementos ('+rows.length+')</summary><p>As respostas originais são imutáveis. Registre abaixo o que foi confirmado, contestado ou complementado na entrevista.</p>'+rows.map((v,i)=>
  '<section style="border-top:1px solid #dce7e1;padding:12px 0;min-width:0"><strong style="overflow-wrap:anywhere">'+esc(v.source.type)+' · '+esc(v.source.sourceRef)+'</strong><details><summary>Ver evidência original preservada</summary><pre style="white-space:pre-wrap;overflow-wrap:anywhere">'+esc(JSON.stringify(v.source.data,null,2))+'</pre></details>'+
  identityField('Critério vinculado',identitySelect('validationCriterion:'+i,identityOption('','Selecione')+method.criteria.map(c=>identityOption(c.id,c.name||c.id,c.id===v.criterionId)).join('')))+
  identityField('Estado de validação',identitySelect('validationState:'+i,identityOption('','Pendente',!v.state)+[['CONFIRMED','Confirmado'],['CONTESTED','Contestado'],['COMPLEMENTED','Complementado']].map(([k,l])=>identityOption(k,l,k===v.state)).join('')))+
  identityField('Justificativa ou complemento',analysisText('validationNotes:'+i,v.notes||''))+'</section>').join('')+'</details>';
}
async function openDisecEditor(company,row,childEvidence){
 const method=row.method,p=row.payload||{},scores=list(p.scores);
 if(!method?.criteria?.length){window.alert('Metodologia versionada não disponível.');return;}
 const html='<p>Metodologia v'+esc(row.method_version)+' · revisão '+esc(row.revision)+'. Sem nota não significa zero.</p>'+
 evidenceValidationEditor(row,method)+
 method.criteria.map(c=>{
  const r=scores.find(x=>x.id===c.id)||{};
  return '<section style="border:1px solid #e1eae6;border-radius:9px;padding:12px;display:grid;gap:8px"><strong>'+esc(c.name||c.id)+'</strong><small>'+esc(c.guidance||'')+'</small>'+
   (c.questions||[]).map(q=>identityField(q.text+(q.required?' · obrigatória':''),analysisText('answer:'+c.id+':'+q.id,list(r.answers).find(a=>a.id===q.id)?.text||'',1000))).join('')+
   identityField('Nota',identitySelect('score:'+c.id,identityOption('','Pendente',r.value==null)+method.scale.map(v=>identityOption(v.value,v.value+' — '+v.label,r.value===v.value)).join('')))+
   identityField('Justificativa',analysisText('justification:'+c.id,r.justification))+
   identityField('Evidência',analysisText('evidence:'+c.id,r.evidence,4000))+'</section>';
 }).join('')+
 identityField('Vertical principal',identitySelect('primaryVertical',identityOption('','Selecione')+disecVerticals.map(([k,l])=>identityOption(k,l,k===p.primaryVertical)).join('')))+
 '<fieldset><legend>Verticais secundárias</legend>'+disecVerticals.map(([k,l])=>'<label style="display:block"><input type="checkbox" name="secondaryVerticals" value="'+esc(k)+'"'+(list(p.secondaryVerticals).includes(k)?' checked':'')+'> '+esc(l)+'</label>').join('')+'</fieldset>'+
 identityField('Justificativa das verticais',analysisText('verticalReason',p.verticalReason))+
 identityField('Data da entrevista',identityInput('interviewDate',p.interviewDate||'','date',false))+
 identityField('Participantes',analysisText('participants',p.participants,1000))+
 identityField('Pontos fortes',analysisText('strengths',p.strengths,4000))+
 identityField('Limitações',analysisText('limitations',p.limitations,4000))+
 identityField('Operação',identitySelect('action',identityOption('save','Salvar rascunho')+identityOption('complete','Concluir avaliação DISEC')));
 identityDialog('Avaliação DISEC · '+company.n,html,async values=>{
  const action=values.get('action');
  if(!['save','complete'].includes(action))throw Error('Operação inválida.');
  const payload=disecPayload(method,values);
  payload.evidenceValidations=evidenceValidationRows(row).flatMap((v,i)=>{
   const state=String(values.get('validationState:'+i)||'');
   return state?[{criterionId:String(values.get('validationCriterion:'+i)||''),sourceRef:v.source.sourceRef,state,notes:String(values.get('validationNotes:'+i)||'')}]:[];
  });
  await request(analysisPath(company.analysisId),{method:'POST',body:{action,id:row.id,revision:row.revision,payload}});
  window.alert(action==='save'?'Rascunho salvo no PostgreSQL.':'Avaliação concluída; a aprovação administrativa é uma operação separada.');
 },'Salvar no servidor');
}

async function openTriage(company){
 try{
  const a=await request('/api/analyses/'+encodeURIComponent(company.analysisId));
  if(a.state!=='EM_TRIAGEM'||a.assigned_to!==session.actor.id)throw Error('A triagem não está editável por esta conta.');
  const profile=a.onboarding||{},triage=a.triage||{},reg=profile.registry||{};
  const html='<p>Identidade cadastrada: '+esc(a.legalIdentity?.registered?'Sim':'Não')+'. O servidor valida os dados e eventuais impedimentos cadastrais.</p>'+
   identityField('Situação cadastral',identitySelect('companyStatus',['ATIVA','BAIXADA','INAPTA','SUSPENSA','NULA','NÃO INFORMADA'].map(x=>identityOption(x,x,x===(triage.companyStatus||reg.status))).join('')))+
   identityField('Razão social',identityInput('legalName',triage.legalName||profile.legalName||reg.legalName||''))+
   identityField('CNAE',identityInput('cnae',triage.cnae||reg.cnae||profile.cnae||''))+
   identityField('Decisão',identitySelect('state',identityOption('EM_AUDITORIA','Aprovar triagem e iniciar auditoria')+identityOption('REPROVADA_TRIAGEM','Reprovar triagem')))+
   identityField('Justificativa',analysisText('reason'));
  identityDialog('Triagem · '+company.n,html,async values=>{
   const reason=String(values.get('reason')||'').trim();
   if(reason.length<10)throw Error('Informe justificativa de pelo menos 10 caracteres.');
   await request('/api/analyses/'+encodeURIComponent(company.analysisId)+'/transition',{method:'POST',body:{
    revision:a.revision,state:values.get('state'),justification:reason,
    triage:{companyStatus:values.get('companyStatus'),legalName:values.get('legalName'),cnae:values.get('cnae')}
   }});
   window.alert('Decisão de triagem registrada no servidor.');
  });
 }catch(e){window.alert(e.message);}
}
function revisionOperations(company,history,revisions,snapshot){
 const can=a=>analysisCan(snapshot,a,company.realId),out=[];
 if(!can('evaluation.read')||!Array.isArray(revisions))return out;
 const evaluations=list(history?.items);
 const completed=evaluations.find(r=>r.analysis_id===company.analysisId&&r.completed_at&&r.result?.complete===true);
 if(completed&&can('evaluation.reopen')&&!revisions.some(r=>r.original_id===completed.id&&['REQUESTED','AUTHORIZED'].includes(r.state)))out.push({key:'revision:new',label:completed.published_at?'Solicitar reavaliação DISEC':'Solicitar devolução para correção',originalId:completed.id});
 if(can('evaluation.approve'))for(const r of revisions){
  if(!r.id||!Number.isInteger(r.revision))continue;
  const original=evaluations.find(e=>e.id===r.original_id);
  const subject=original&&!original.published_at?'devolução para correção':'reavaliação';
  if(r.state==='REQUESTED')for(const state of ['AUTHORIZED','REJECTED'])out.push({key:'revision:'+r.id+':'+state,label:(state==='AUTHORIZED'?'Autorizar ':'Recusar ')+subject+' · '+date(r.created_at),row:r,state});
  if(r.state==='AUTHORIZED'&&evaluations.some(e=>e.id===r.replacement_id&&e.completed_at&&e.approved_at))out.push({key:'revision:'+r.id+':COMPLETED',label:'Encerrar '+subject+' · '+date(r.created_at),row:r,state:'COMPLETED'});
 }
 return out;
}
function openRevisionAction(company,op){
 const label=op.label;
 identityDialog(label,'<p>O histórico da avaliação original será preservado. A decisão será registrada no servidor.</p>'+identityField('Justificativa (mínimo de 10 caracteres)',analysisText('reason'))+(op.row?identityPassword():''),
 async values=>{
  const reason=String(values.get('reason')||'').trim();
  if(reason.length<10)throw Error('Informe uma justificativa de pelo menos 10 caracteres.');
  if(op.row){
   await identityReauth(values.get('password'));
   await request('/api/workflow/revisions/'+encodeURIComponent(op.row.id)+'/transition',{method:'POST',body:{state:op.state,revision:op.row.revision,reason}});
  }else await request('/api/workflow/startups/'+encodeURIComponent(company.realId)+'/revisions',{method:'POST',body:{originalId:op.originalId,reason}});
  window.alert('Operação de reavaliação registrada.');
 });
}
function analysisRecordActions(a,snapshot){
 if(!a||a.archived_at||a.state==='SUBSTITUIDA'||!a.id)return [];
 const can=action=>analysisCan(snapshot,action,a.startup_id),out=[];
 if(can('evaluation.comment'))out.push('comment');
 if(can('document.read')&&can('document.request'))out.push('documentRequest');
 if(a.state==='EM_AUDITORIA'&&a.assigned_to===snapshot?.actor?.id&&can('evaluation.flag')){
  out.push('flag');
  if(list(a.flags).some(f=>!f.resolved))out.push('resolveFlag');
 }
 return out;
}
function openAnalysisRecordAction(a,op){
 if(op==='documentRequest'){
  const fields=identityField('Título da solicitação',identityInput('title'))+
   identityField('Informação ou documento necessário',analysisText('reason'))+
   identityField('Prazo',identityInput('due','','date',false));
  identityDialog('Solicitar complemento à empresa',fields,async values=>{
   if(!analysisRecordActions(a,session).includes(op))throw Error('Operação não autorizada.');
   const operation=documentCreate(a.startup_id,session,Object.fromEntries(values));
   await request(operation.path,{method:'POST',body:{...operation.body,analysisId:a.id}});
  },'Enviar solicitação');
  return;
 }
 const path='/api/analyses/'+encodeURIComponent(a.id);
 const comment=op==='comment',resolve=op==='resolveFlag';
 const fields=comment?identityField('Comentário interno','<textarea class="control" name="body" required maxlength="2000" rows="5"></textarea>'):resolve?identityField('Alerta em aberto',identitySelect('id',list(a.flags).filter(f=>!f.resolved).map(f=>identityOption(f.id,f.title)).join('')))+identityField('Justificativa da resolução','<textarea class="control" name="resolution" required minlength="10" maxlength="2000" rows="4"></textarea>'):identityField('Título',identityInput('title',''))+identityField('Severidade',identitySelect('severity',identityOption('MEDIO','Média')+identityOption('ALTO','Alta')+identityOption('CRITICO','Crítica')));
 identityDialog(comment?'Registrar comentário':resolve?'Resolver alerta':'Registrar alerta',fields,async values=>{
  if(!analysisRecordActions(a,session).includes(op))throw Error('Operação não autorizada.');
  let body;
  if(comment){body={body:String(values.get('body')||'').trim()};if(!body.body||body.body.length>2000)throw Error('Informe um comentário de até 2000 caracteres.');}
  else if(resolve){body={revision:a.revision,id:values.get('id'),resolution:String(values.get('resolution')||'').trim()};if(body.resolution.length<10)throw Error('Informe pelo menos 10 caracteres de justificativa.');}
  else{body={revision:a.revision,title:String(values.get('title')||'').trim(),severity:values.get('severity')};if(!body.title||body.title.length>200)throw Error('Informe um título de até 200 caracteres.');}
  await request(path+(comment?'/comments':'/flags'),{method:'POST',body});
 });
}

async function openAnalysisReal(company){
 if(!company?.analysisId){window.alert('A empresa ainda não possui análise registrada.');return;}
 try{
  const history=await request(analysisPath(company.analysisId));
  const record=await optional('/api/analyses/'+encodeURIComponent(company.analysisId)),recordOps=analysisRecordActions(record,session);
  const rows=list(history.items),row=rows[0],ops=analysisOperations(company,history,session);
  const revisionData=await optional('/api/workflow/startups/'+encodeURIComponent(company.realId)+'/revisions');
  const revOps=revisionOperations(company,history,revisionData?.items,session);
  const labels={triage:'Decidir triagem cadastral',assign:'Atribuir responsável',create:'Iniciar avaliação DISEC',save:'Preencher / salvar / concluir avaliação',approve:'Aprovar avaliação concluída',publish:'Publicar resultado aprovado'};
  const options=ops.filter(x=>x!=='complete').map(x=>identityOption(x,labels[x])).join('')+revOps.map(x=>identityOption(x.key,x.label)).join('')+recordOps.map(x=>identityOption(x,({comment:'Registrar comentário interno',flag:'Registrar alerta',resolveFlag:'Resolver alerta',documentRequest:'Solicitar informação ou documento'})[x])).join('');
  const html='<p><strong>'+esc(company.n)+'</strong> · '+esc(disecStates[company.analysisState]||company.analysisState||'Sem estado')+'</p>'+
   '<p>Responsável: '+esc(company.ownerName||'Não informado')+'</p>'+
   '<h3>Captação e entrevista vinculadas</h3>'+list(history.captureSubmissions).map(c=>'<p>Submissão '+esc(c.id)+' · revisão '+esc(c.revision)+' · '+esc(c.stage)+' · Entrevista: '+(c.interview_completed?'Concluída':'Pendente')+'</p>').join('')+
   (list(history.captureSubmissions).length?'<button type="button" class="btn" data-open-linked-capture>Abrir captação e entrevista</button>':'')+
   (rows.map(r=>'<section style="border:1px solid #e1eae6;border-radius:9px;padding:10px"><strong>DISEC v'+esc(r.method_version)+'</strong> · '+esc(disecHistorySummary(r).state)+
    '<p style="margin:5px 0">Avaliador: '+esc(r.evaluator_name||'Não informado')+' · Nota: '+esc(disecHistorySummary(r).score)+(r.result?.complete===false?' · Pendências obrigatórias: '+esc(disecHistorySummary(r).pending):'')+'</p><small>'+esc(date(r.created_at))+' · revisão '+esc(r.revision)+'</small>'+
    '<p>Trilha DISEC: '+esc(r.result?.route||'Pendente')+' · Maturidade: '+esc(r.result?.notes?.maturity??'Pendente')+' · Alinhamento: '+esc(r.result?.notes?.alignment??'Pendente')+' · Prontidão: '+esc(r.result?.notes?.readiness??'Pendente')+'</p>'+disecCoverageHtml(r)+'<details><summary>Critérios e evidências registrados</summary>'+list(r.payload?.scores).map(sc=>'<p style="overflow-wrap:anywhere"><b>'+esc(list(r.method?.criteria).find(c=>c.id===sc.id)?.name||sc.id)+'</b> · '+esc(sc.value??'Pendente')+'<br>'+esc(sc.justification||'')+'<br>'+esc(sc.evidence||'')+'<br>Validação: '+esc(list(r.payload?.evidenceValidations).filter(v=>v.criterionId===sc.id).map(v=>({CONFIRMED:'Confirmado',CONTESTED:'Contestado',COMPLEMENTED:'Complementado'})[v.state]+' · '+v.sourceRef+(v.notes?' · '+v.notes:'')).join('; ')||'Pendente')+list(sc.answers).map(a=>'<br><small>'+esc(list(list(r.method?.criteria).find(c=>c.id===sc.id)?.questions).find(q=>q.id===a.id)?.text||a.id)+': '+esc(a.text)+'</small>').join('')+'</p>').join('')+'</details></section>').join('')||'<p>Nenhuma avaliação DISEC registrada.</p>')+
   (record?'<h3>Comentários internos</h3>'+(list(record.comments).map(c=>'<p style="overflow-wrap:anywhere"><strong>'+esc(c.actor_name||'Equipe')+'</strong> · '+esc(date(c.created_at))+'<br>'+esc(c.body)+'</p>').join('')||'<p>Nenhum comentário.</p>')+'<h3>Alertas da análise</h3>'+(list(record.flags).map(f=>'<p style="overflow-wrap:anywhere"><strong>'+esc(f.title)+'</strong> · '+esc(f.severity)+' · '+(f.resolved?'Resolvido':'Aberto')+(f.resolution?'<br>'+esc(f.resolution):'')+'</p>').join('')||'<p>Nenhum alerta registrado.</p>'):'')+
   (revisionData?'<h3>Histórico de reavaliações</h3>'+(list(revisionData.items).map(r=>'<p style="overflow-wrap:anywhere"><strong>'+esc(({REQUESTED:'Solicitada',AUTHORIZED:'Autorizada',REJECTED:'Recusada',COMPLETED:'Encerrada'})[r.state]||r.state)+'</strong> · '+esc(date(r.created_at))+'<br>'+esc(r.reason||'')+'</p>').join('')||'<p>Nenhuma solicitação registrada.</p>'):'')+
   (options?identityField('Operação disponível',identitySelect('operation',options)):'<p>Nenhuma alteração disponível para seu perfil ou estado da análise.</p>');
  const analysisDialog=identityDialog('Central de Análises · '+company.n,html,async values=>{
   const op=values.get('operation');
   if(!options)return false;
   const revOp=revOps.find(x=>x.key===op);
   if(revOp){setTimeout(()=>openRevisionAction(company,revOp),100);return false;}
   if(recordOps.includes(op)){setTimeout(()=>openAnalysisRecordAction(record,op),100);return false;}
   if(!ops.includes(op))throw Error('Operação não autorizada.');
   if(op==='triage'){setTimeout(()=>openTriage(company),100);return false;}
   if(op==='assign'){setTimeout(()=>analysisAssign(company),100);return false;}
   if(op==='save'){setTimeout(()=>openDisecEditor(company,row,history.childEvidence),100);return false;}
   if(op==='create'){
    await request(analysisPath(company.analysisId),{method:'POST',body:{action:'create',methodVersion:history.methods[0].version}});
    window.alert('Avaliação criada no servidor. Reabra para preencher.');
    return;
   }
   setTimeout(()=>identityDialog(op==='approve'?'Aprovar avaliação DISEC':'Publicar resultado DISEC',
    '<p>Confirme a operação oficial referente à avaliação '+esc(row.id)+'.</p>'+
    (op==='approve'?identityField('Justificativa da aprovação',analysisText('reason')):'')+identityPassword(),
    async form=>{
     const reason=String(form.get('reason')||'').trim();
     if(op==='approve'&&reason.length<10)throw Error('Informe uma justificativa de pelo menos 10 caracteres.');
     await identityReauth(form.get('password'));
     await request('/api/disec/evaluations/'+encodeURIComponent(row.id)+'/'+(op==='approve'?'approve':'publish'),{method:'POST',body:op==='approve'?{revision:row.revision,justification:reason}:{}});
     window.alert(op==='approve'?'Aprovação registrada.':'Resultado publicado no servidor.');
    }),100);
   return false;
  },options?'Continuar':'Fechar');
  const captureButton=analysisDialog.querySelector('[data-open-linked-capture]');if(captureButton)captureButton.onclick=()=>{analysisDialog.close();openLinkedDiagnosticSubmissions(company.realId,list(history.captureSubmissions).map(item=>item.id));};
 }catch(e){window.alert(e.message);}
}
window.adtisCanAssignAnalysis=e=>analysisCan(session,'role.grant',e.realId);
window.adtisOpenAnalysisReal=openAnalysisReal;
window.adtisAssignAnalysisReal=analysisAssign;

function applyRanking(companies,rows){
 if(typeof demoCompanies==='undefined')return;
 const catalog=list(rows);
 const byId=new Map(companies.map(s=>[s.id,s]));
 const models=catalog.map((r,i)=>{
  const s=byId.get(r.startupId)||{};
  const notes=r.pillars||{};
  const pub=approved(r);
  const pend=list(s.pendingItems).map(p=>({
   category:p.type||'Pendente',title:p.label||'Pendência',owner:p.responsible||'Equipe',
   priority:p.severity==='HIGH'?'Alta':'Média',due:date(p.dueAt),reason:p.label||'',status:'Aguardando'
  }));
  return {
   id:r.startupId,realId:r.startupId,methodVersion:r.methodVersion??null,
   name:r.name||s.name||'Empresa',sector:r.sector||s.sector||'',vertical:verticalOf(s,r),city:r.city||s.city||'Não informado',
   analyst:r.responsible||s.responsible||'Não atribuído',registered:date(s.createdAt||s.created_at)||'',
   evaluation:pub?'Publicada':s.currentAnalysisState==='EM_TRIAGEM'?'Em triagem':
    ({NOT_EVALUATED:'Sem avaliação',IN_REVIEW:'Em revisão',OFFICIAL:'Aguardando publicação',INCOMPLETE:'Em avaliação',PENDING:'Com pendências',PRELIMINARY:'Aguardando revisão'})[r.resultStatus]||'Sem publicação',
   currentEvaluationStatus:r.currentEvaluationStatus||null,
   scoreDelta:pub?number(r.scoreDelta):null,
   mat:number(notes.maturity),align:number(notes.alignment),ready:number(notes.readiness),
   trl:null,coverage:null,documents:null,docPending:pend.filter(p=>p.category==='DOCUMENT').length,
   evidence:null,overdue:pend.filter(p=>p.due && p.due<new Date().toISOString().slice(0,10)).length,activities:null,
   follow:'Não informado',last:date(s.date),next:s.nextAction||'Não informado',
   projects:null,history:[],pendings:pend,pendingCount:pend.length,
   published:pub,classification:pub?(r.route||null):null,
   score:pub?Number(r.score):null,rank:pub?(r.position??null):null,
   evaluatedAt:date(r.publicationAt),_real:true
  };
 });
 demoCompanies.splice(0,demoCompanies.length,...models);
 // All dimensions not explicitly evaluated remain unknown; never fabricate radar/matrix scores.
 if(typeof refreshRankingFilters==='function')refreshRankingFilters();
 if(typeof buildKpis==='function')buildKpis();
 if(typeof renderCharts==='function')renderCharts();
 const allCountEl=document.getElementById('allCount');if(allCountEl)allCountEl.textContent=String(demoCompanies.length);
 const pendingCountEl=document.getElementById('pendingCount');if(pendingCountEl)pendingCountEl.textContent=String(typeof allPending==='function'?allPending().length:demoCompanies.reduce((n,c)=>n+(c.pendingCount||0),0));
 if(typeof switchTab==='function')switchTab(state.tab);
}

// Único perfil concedível (shared/permissions.mjs GRANTABLE_ROLES). Os nomes antigos servem só para exibir o histórico.
const identityRoles={SUPERADMIN:'Superadmin'};
const identityRoleNames={ANALISTA:'Analista Geral',ADMIN_DELEGADO:'Administrador',GESTOR_STARTUP:'Usuário Empresa/Startup',COLABORADOR:'Usuário Empresa/Startup'};
const identityUuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const identityEnd=v=>v==='infinity'?Infinity:Date.parse(v);
let identityCompanies=[],identityInvitations=[],identityInvitationAccess=false,peopleInitialized=false;
function projectRegistrations(rows){
 const states={PENDING_REVIEW:'Pendente',COMPLEMENT_REQUIRED:'Complemento pendente',APPROVED:'Aprovada',REJECTED:'Rejeitada',EMAIL_PENDING:'E-mail pendente'};
 return list(rows).filter(r=>Object.hasOwn(states,r.state)).map(r=>({
 id:r.id,person:r.full_name||r.login,email:r.login,team:'Cadastro público',ask:'Solicitação de cadastro',
 reason:r.reason||(r.state==='EMAIL_PENDING'?(r.emailVerification?.state==='VERIFIED'?'Aguardando senha e consentimento':'Aguardando verificação do e-mail'):r.state==='PENDING_REVIEW'?'Aguardando decisão administrativa':r.state==='COMPLEMENT_REQUIRED'?'Aguardando esclarecimentos do solicitante':'Decisão registrada'),
 level:'Conta de usuário',requestedPermissionIds:[],requestKind:'registration',
 status:r.state==='EMAIL_PENDING'&&r.emailVerification?.state==='VERIFIED'?'Segurança pendente':states[r.state],
 revision:r.revision,date:date(r.requested_at),canRequestComplement:r.canRequestComplement===true,
 registration:{protocol:r.protocol,source:r.source,requestedAt:r.requested_at,completedAt:r.verified_at,reviewedAt:r.reviewed_at,
  reviewedBy:r.reviewed_by,reason:r.reason,userId:r.user_id,profile:r.declaredProfile,consentAt:r.consentAt,
  termsVersion:r.termsVersion,privacyVersion:r.privacyVersion,emailVerification:r.emailVerification,complements:r.complements,trackingExpiresAt:r.trackingExpiresAt},_real:true
 }));
}
async function loadAccounts(){
 const items=[],seen=new Set();let cursor=null;
 do{
  const page=await request('/api/identity/accounts?limit=100'+(cursor?'&after='+encodeURIComponent(cursor):''));
  items.push(...list(page.items));cursor=page.nextCursor||null;
  if(cursor&&seen.has(cursor))throw Error('Cursor de contas repetido.');
  if(cursor)seen.add(cursor);
 }while(cursor);
 return {items};
}
function identityPayload(input,snapshot,now=Date.now(),mode='invite'){
 // Só existe o perfil Superadmin: escopo global interno e as mesmas capacidades do Superadmin que concede.
 const role='SUPERADMIN',context='INTERNAL',startupId=null;
 if(input.role&&input.role!==role)throw Error('Somente o perfil Superadmin pode ser concedido.');
 const expiry=Date.parse(input.expiresAt);
 if(!Number.isFinite(expiry)||expiry<=now)throw Error('Informe uma validade futura para o acesso.');
 const parent=list(snapshot?.assignments).find(a=>a.id&&a.role==='SUPERADMIN'&&a.context==='INTERNAL'&&!a.startupId&&!a.revokedAt&&identityEnd(a.expiresAt)>=expiry);
 if(!parent)throw Error('Somente um Superadmin com acesso vigente até essa data pode conceder o perfil Superadmin.');
 const actions=[...list(parent.actions)];
 const payload={role,actions,context,startupId,parentId:parent.id,expiresAt:new Date(expiry).toISOString()};
 if(mode==='grant'){
  if(!input.userId||input.userId==='lsnADMIN')throw Error('Selecione uma conta administrável.');
  return {...payload,userId:input.userId};
 }
 const login=String(input.login||'').trim().toLowerCase(),fullName=String(input.fullName||'').trim();
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(login)||login.length>100||!fullName||fullName.length>100)throw Error('Informe nome e e-mail válidos.');
 const hours=Number(input.invitationHours);
 if(![24,48,72,168,336].includes(hours))throw Error('Selecione a validade do link de ativação.');
 const inviteEnd=now+hours*3600000;
 if(inviteEnd>expiry||inviteEnd>identityEnd(parent.expiresAt))throw Error('O link de ativação deve expirar antes do fim do acesso.');
 const reason=String(input.reason||'').trim();
 if(reason.length<8||reason.length>500)throw Error('Informe justificativa de 8 a 500 caracteres.');
 const teamId=input.teamId||null;
 if(teamId&&!identityUuid.test(teamId))throw Error('Equipe inválida.');
 const result={...payload,login,fullName,teamId,activationPolicy:'ADMIN_APPROVAL',administrativeNotes:reason,additionalVerification:input.additionalVerification===true,invitationExpiresAt:new Date(inviteEnd).toISOString()};
 if(input.phrase||input.confirmation){
  if(String(input.phrase).trim().length<16||String(input.phrase).length>256||input.phrase!==input.confirmation)throw Error('Confira a palavra-chave e sua confirmação.');
  Object.assign(result,{requiresActivationPhrase:true,activationPhrase:input.phrase,activationPhraseConfirmation:input.confirmation,activationPhraseExpiresAt:result.invitationExpiresAt});
 }
 return result;
}
function teamChange(id,fields){
 if(id&&!identityUuid.test(id))throw Error('Identificador de equipe inválido.');
 const body={};
 if(fields.name!==undefined){const name=String(fields.name).trim();if(name.length<3||name.length>100)throw Error('Informe nome de equipe com 3 a 100 caracteres.');body.name=name;}
 if(fields.userId!==undefined){if(!fields.userId)throw Error('Selecione a pessoa.');body.userId=fields.userId;}
 if(typeof fields.active==='boolean')body.active=fields.active;
 if(!id&&!body.name)throw Error('Informe o nome da equipe.');
 if(!Object.keys(body).length)throw Error('Nenhuma operação selecionada.');
 return {path:id?'/api/identity/teams/'+encodeURIComponent(id)+'/members':'/api/identity/teams',body};
}


const identityField=(label,html)=>'<label style="display:grid;gap:5px;font-weight:650">'+esc(label)+html+'</label>';
const identityInput=(name,value='',type='text',required=true)=>'<input class="control" name="'+esc(name)+'" type="'+esc(type)+'" '+(type==='password'?'autocomplete="'+(name==='password'?'current-password':'new-password')+'"':'value="'+esc(value)+'"')+(required?' required':'')+'>';
const identityOption=(value,label,selected=false)=>'<option value="'+esc(value)+'"'+(selected?' selected':'')+'>'+esc(label)+'</option>';
const identitySelect=(name,options)=>'<select class="control" name="'+esc(name)+'">'+options+'</select>';
const identityPassword=()=>identityField('Confirme sua senha administrativa',identityInput('password','','password'));
async function identityReauth(password){if(!password)throw Error('Confirme sua senha.');await request('/api/auth/reauthenticate',{method:'POST',body:{password}});}
function identityDialog(title,html,onSubmit,caption='Confirmar no servidor',refresh=()=>start(true)){
 const dlg=document.createElement('dialog');dlg.setAttribute('aria-label',title);
 dlg.style.cssText='border:1px solid #cde1d6;border-radius:15px;padding:0;max-width:660px;width:calc(100% - 30px);max-height:90vh;overflow:auto;box-shadow:0 18px 45px #0d292545;color:#0d2925;font:14px "Plus Jakarta Sans",system-ui';
 dlg.innerHTML='<form style="padding:24px;display:grid;gap:14px"><h2 style="margin:0;color:#14574b;font-size:21px">'+esc(title)+'</h2>'+html+
 '<p role="alert" class="adtis-identity-error" style="color:#a12e2e;margin:0"></p><div style="display:flex;justify-content:flex-end;gap:10px"><button class="btn" type="button" data-identity-cancel>Cancelar</button><button class="btn primary" type="submit">'+esc(caption)+'</button></div></form>';
 document.body.append(dlg);dlg.addEventListener('close',()=>dlg.remove(),{once:true});
 dlg.querySelector('[data-identity-cancel]').onclick=()=>dlg.close();
 dlg.querySelector('form').onsubmit=async ev=>{
  ev.preventDefault();const form=ev.currentTarget,btn=form.querySelector('[type=submit]'),err=form.querySelector('[role=alert]');
  if(btn.disabled)return;btn.disabled=true;err.textContent='';
  try{const result=await onSubmit(new FormData(form));dlg.close();if(result!==false)await refresh();}
  catch(e){err.textContent=e.message||'Operação recusada pelo servidor.';btn.disabled=false;}
 };
 dlg.showModal();return dlg;
}
function identityForm(person){
 const invite=!person;
 if(!session)return;
 if(person?.id==='lsnADMIN'){toast('A conta original do Superadmin é protegida.');return;}
 const draft=invite&&typeof data==='function'?data():{};
 const team=typeof TEAMS!=='undefined'?TEAMS.find(t=>t.name===draft.equipe&&t.active):null;
 // O sistema tem um único perfil: Superadmin (acesso total, escopo global interno).
 const info='<p style="color:#4a625d;margin:0">O único perfil do sistema é o <strong>Superadmin</strong>: acesso total à equipe interna, com as mesmas permissões de quem concede. '+(invite?'A conta exige aprovação administrativa após a verificação. MFA por aplicativo e inatividade não são configurados por este formulário.':'Esta operação acrescenta o perfil Superadmin; não revoga as concessões anteriores.')+'</p>';
 const html=info+(invite?identityField('Nome completo',identityInput('fullName',draft.nome||''))+identityField('E-mail',identityInput('login',draft.email||'','email')):'<p>Conta: <strong>'+esc(person.name)+'</strong></p>')+
 identityField('Perfil',identitySelect('role',identityOption('SUPERADMIN','Superadmin',true)))+
 identityField('Validade do acesso',identityInput('expiresAt',draft.fim||'','date'))+
 (invite?identityField('Equipe',identitySelect('teamId',identityOption('','Sem equipe')+list(typeof TEAMS!=='undefined'?TEAMS:[]).filter(t=>t.active).map(t=>identityOption(t.id,t.name,t.id===team?.id)).join('')))+
 identityField('Validade do link de ativação',identitySelect('invitationHours',[[24,'24 horas'],[48,'48 horas'],[72,'3 dias'],[168,'7 dias'],[336,'14 dias']].map(([h,l])=>identityOption(h,l,h===24)).join('')))+
 identityField('Justificativa administrativa',identityInput('reason',draft.motivo||''))+
 '<details><summary>Palavra-chave adicional (opcional)</summary>'+identityField('Palavra-chave',identityInput('phrase','','password',false))+identityField('Confirmação',identityInput('confirmation','','password',false))+'</details>':'')+identityPassword();
 identityDialog(invite?'Adicionar pessoa':'Conceder perfil Superadmin',html,async values=>{
  const args=Object.fromEntries(values.entries());
  args.expiresAt=args.expiresAt?args.expiresAt+'T23:59:59-03:00':'';
  args.userId=person?.id;
  const body=identityPayload(args,session,Date.now(),invite?'invite':'grant');
  await identityReauth(args.password);
  const result=await request(invite?'/api/identity/invitations':'/api/identity/grants',{method:'POST',body});
  if(invite&&result.queued!==true)throw Error('O servidor não confirmou o enfileiramento.');
  toast(invite?'Pessoa adicionada como Superadmin. O link de ativação foi enfileirado; a entrega depende do serviço de e-mail.':'Perfil Superadmin concedido no servidor.');
 },invite?'Adicionar pessoa':'Conceder acesso');
}
function grantManager(person){
 if(!person?._real)return;
 if(person.id==='lsnADMIN'){toast('A conta original do Superadmin é protegida.');return;}
 const rows=list(person.assignments);
 const html='<p>Conta: <strong>'+esc(person.name)+'</strong>. Atribuições registradas, inclusive históricas. O servidor determina a efetividade.</p>'+
 rows.map(a=>'<div style="border:1px solid #e1eae6;border-radius:8px;padding:9px"><strong>'+esc(a.role)+'</strong> · '+esc(a.context)+'<p style="margin:6px 0;overflow-wrap:anywhere">'+esc(list(a.actions).join(', '))+'</p><small>'+esc(a.revokedAt?'Revogada':identityEnd(a.expiresAt)<=Date.now()?'Expirada':'Registrada')+' · '+esc(a.expiresAt||'Sem prazo')+'</small></div>').join('')+
 identityField('Operação',identitySelect('operation',identityOption('grant','Conceder perfil Superadmin')+rows.filter(a=>!a.revokedAt&&a.role!=='SUPERADMIN').map(a=>identityOption(a.id,'Revogar '+a.role+' · '+a.id)).join('')))+identityPassword();
 identityDialog('Gerenciar permissões reais',html,async values=>{
  const op=values.get('operation');
  if(op==='grant'){setTimeout(()=>identityForm(person),100);return false;}
  if(!rows.some(a=>a.id===op&&!a.revokedAt&&a.role!=='SUPERADMIN'))throw Error('Concessão inválida.');
  await identityReauth(values.get('password'));await request('/api/identity/grants/'+encodeURIComponent(op)+'/revoke',{method:'POST',body:{}});
  toast('Concessão revogada no servidor.');
 });
}
function teamDialog(team,mode){
 const members=list(team?.members),eligible=list(typeof USERS!=='undefined'?USERS:[]).filter(u=>u.status==='Ativo'&&!members.some(m=>m.id===u.id));
 const html=mode==='create'?identityField('Nome da equipe',identityInput('name')):mode==='status'?
  '<p>Confirme '+(team.active?'a desativação':'a reativação')+' da equipe <strong>'+esc(team.name)+'</strong>. Nenhuma pessoa será excluída; vínculos e permissões não serão automaticamente revogados.</p>':
  '<p>Equipe: <strong>'+esc(team.name)+'</strong>. Membros: '+esc(members.map(m=>m.name).join(', ')||'Nenhum')+'</p>'+
  identityField('Operação',identitySelect('operation',identityOption('rename','Renomear equipe')+(team.active?identityOption('add','Incluir membro')+identityOption('remove','Remover membro'):'')))+
  identityField('Nome',identityInput('name',team.name,'text',false))+
  identityField('Pessoa a incluir',identitySelect('add',identityOption('','Selecione')+eligible.map(u=>identityOption(u.id,u.name)).join('')))+
  identityField('Pessoa a remover',identitySelect('remove',identityOption('','Selecione')+members.map(m=>identityOption(m.id,m.name)).join('')));
 identityDialog(mode==='create'?'Criar equipe real':mode==='status'?'Alterar situação da equipe':'Gerenciar equipe real',html+identityPassword(),async values=>{
  let change;
  if(mode==='create')change=teamChange(null,{name:values.get('name')});
  else if(mode==='status')change=teamChange(team.id,{active:!team.active});
  else if(values.get('operation')==='rename')change=teamChange(team.id,{name:values.get('name'),active:team.active});
  else {const add=values.get('operation')==='add',id=values.get(add?'add':'remove');if(!(add?eligible:members).some(m=>m.id===id))throw Error('Selecione um membro válido.');change=teamChange(team.id,{userId:id,active:add});}
  await identityReauth(values.get('password'));await request(change.path,{method:'POST',body:change.body});
  toast('Equipe atualizada no servidor.');
 });
}
function invitationOperations(invite,now=Date.now()){
 if(!invite?.id||!identityUuid.test(invite.id)||invite.revoked_at||invite.consumed_at)return [];
 const expiry=Date.parse(invite.expires_at);
 if(!Number.isFinite(expiry))return [];
 const operations=['revoke'];
 const accessEnd=identityEnd(invite.template?.expiresAt||'infinity');
 if(accessEnd>now)operations.push('resend');
 if(expiry>now){
  operations.push('expiration','phrase');
  if(['ACTIVE','VERIFIED','LOCKED','EXPIRED'].includes(invite.phraseState))operations.push('phrase/revoke');
 }
 return operations;
}
function invitationActionRequest(invite,operation,input={},now=Date.now()){
 if(!invitationOperations(invite,now).includes(operation))throw Error('Este convite não permite a operação selecionada.');
 const base='/api/identity/invitations/'+encodeURIComponent(invite.id);
 const path=base+'/'+operation;
 const expiry=Date.parse(input.expiresAt);
 const currentExpiry=Date.parse(invite.expires_at);
 const accessEnd=identityEnd(invite.template?.expiresAt||'infinity');
 if(operation==='expiration'){
  if(!Number.isFinite(expiry)||expiry<=now||expiry>accessEnd||expiry>Date.parse(invite.created_at)+48*3600000)throw Error('A validade deve ser futura, respeitar o acesso e o limite de 48 horas após a emissão.');
  return {path,body:{expiresAt:new Date(expiry).toISOString()}};
 }
 if(operation==='phrase'||operation==='resend'&&invite.template?.requiresActivationPhrase===true){
  const phrase=String(input.phrase||''),normalized=phrase.normalize('NFC').trim();
  if(normalized.length<16||normalized.length>256||phrase!==input.confirmation||new TextEncoder().encode(normalized).length>512)throw Error('Confira a palavra-chave e a confirmação (16 a 256 caracteres).');
  const limit=operation==='phrase'?currentExpiry:Math.min(accessEnd,now+48*3600000);
  if(!Number.isFinite(expiry)||expiry<=now||expiry>limit)throw Error('A validade da palavra-chave deve respeitar o prazo do convite.');
  return {path,body:{phrase,confirmation:input.confirmation,[operation==='phrase'?'expiresAt':'phraseExpiresAt']:new Date(expiry).toISOString()}};
 }
 return {path,body:{}};
}
const inviteOperationLabels={revoke:'Revogar link de ativação',resend:'Reenviar link de ativação','expiration':'Alterar validade',phrase:'Configurar ou substituir palavra-chave','phrase/revoke':'Revogar palavra-chave'};
function invitationMutation(invite,operation){
 const title=inviteOperationLabels[operation];
 if(!invitationOperations(invite).includes(operation))return;
 const phraseRequired=operation==='phrase'||operation==='resend'&&invite.template?.requiresActivationPhrase===true;
 let fields='';
 if(operation==='expiration'||phraseRequired)fields+=identityField('Nova validade (horário local)',identityInput('expiresAt','','datetime-local'));
 if(phraseRequired)fields+=identityField('Nova palavra-chave (16 a 256 caracteres)',identityInput('phrase','','password'))+identityField('Confirmar palavra-chave',identityInput('confirmation','','password'));
 const warning=operation==='resend'?'Um novo link de ativação será enfileirado para o e-mail indicado. Enfileirado não significa entregue.':operation==='phrase/revoke'?'A ativação ficará bloqueada até a substituição da palavra-chave ou cancelamento do convite.':operation==='revoke'?'O link não poderá mais ser utilizado.':'A alteração será registrada no servidor.';
 identityDialog(title,'<p style="overflow-wrap:anywhere">Destinatário: <strong>'+esc(invite.login)+'</strong></p><p>'+esc(warning)+'</p>'+fields+identityPassword(),async values=>{
  const input=Object.fromEntries(values),spec=invitationActionRequest(invite,operation,input);
  await identityReauth(input.password);
  const response=await request(spec.path,{method:'POST',body:spec.body});
  toast(operation==='resend'&&response?.queued?'Novo link de ativação enfileirado.':'Alteração registrada no servidor.');
 },title);
}
const emailDeliveryLabels = Object.freeze({
 QUEUED:'Aguardando processamento', SENDING:'Em envio', RETRYING:'Aguardando nova tentativa',
 ACCEPTED:'Aceito pelo provedor', DEFERRED:'Entrega adiada', DELIVERED:'Entregue ao servidor destinatário',
 BOUNCED:'Devolvido', COMPLAINED:'Reclamação recebida', SUPPRESSED:'Suprimido',
 FAILED:'Falha de envio', EXPIRED:'Expirado', REVOKED:'Revogado',
});
function inviteManager(){
 if(!identityInvitationAccess){toast('A lista de links de ativação não está disponível para este perfil.');return;}
 const items=identityInvitations;
 const content=items.map(i=>{
  const state=i.revoked_at?'Revogado':i.consumed_at?'Aceito':Date.parse(i.expires_at)<=Date.now()?'Expirado':(emailDeliveryLabels[i.deliveryState] || 'Aguardando processamento');
  return '<div style="padding:12px;border-bottom:1px solid #e1eae6;overflow-wrap:anywhere"><strong>'+esc(i.login)+'</strong><p style="margin:5px 0">'+esc(state)+' · '+esc(accountDateTime(i.expires_at))+'</p><p class="n-help">Verificação: '+esc(i.verifiedAt?'Confirmada':i.verificationExpiresAt?'Pendente':'Não registrada')+' · Palavra-chave: '+esc(i.phraseState||'Não informada')+'</p><div class="n-inline-actions" style="flex-wrap:wrap">'+invitationOperations(i).map(op=>'<button class="btn" type="button" data-identity-invite="'+esc(i.id)+'" data-invite-op="'+esc(op)+'">'+esc(inviteOperationLabels[op])+'</button>').join('')+'</div></div>';
 }).join('');
 modal('Links de ativação','<p class="n-sub">Consulte os links de ativação das pessoas adicionadas. A aceitação da API de e-mail não confirma a entrega na caixa do destinatário.</p>'+(content||'<p class="n-sub">Nenhum link de ativação pendente.</p>'),null);
 document.getElementById('editBody').querySelectorAll('[data-identity-invite]').forEach(btn=>btn.onclick=()=>{
  const invite=items.find(i=>i.id===btn.dataset.identityInvite);if(!invite)return;closeModal();invitationMutation(invite,btn.dataset.inviteOp);
 });
}
function preparePeopleControls(doc,auditAvailable){
 // Keep the existing layout. Disabled actions are explicit, not local simulations.
 for(const [id,label,reason] of [
  ['downloadPeople','Exportação indisponível','A exportação de contas ainda não possui integração autorizada.'],
  ['downloadAudit','Exportação indisponível','A exportação de auditoria ainda não possui integração autorizada.'],
  ['requestNew','Simulação indisponível','Solicitações reais são iniciadas no fluxo de cadastro e acesso.'],
  ['pgSave','Aplicação direta indisponível','Use Pessoas para abrir as permissões reais da conta.']
 ]){
  const el=doc.getElementById(id);if(!el)continue;
  el.disabled=true;el.setAttribute('aria-disabled','true');el.title=reason;el.textContent=label;
 }
 const copy=(selector,value)=>{const el=doc.querySelector(selector);if(el)el.textContent=value;};
 copy('.footer span:first-child','ADTIS 2.0 · Gestão de acessos');
 copy('.footer span:last-child','Modo autenticado · Operações validadas pelo servidor');
 copy('#pageAudit .n-hero-panel p','Consulte os eventos de auditoria disponibilizados ao seu perfil.');
 copy('#pageAudit .n-directory-heading .n-sub',auditAvailable?'Eventos retornados pelo servidor, dentro do acesso autorizado.':'Histórico indisponível neste momento ou para este perfil; não significa ausência de eventos.');
 copy('#pageGrants .pg-savebox .pg-note','Para alterar permissões reais, abra a conta em Pessoas e utilize o gerenciador de concessões. Esta prévia não grava alterações.');
 copy('#pageGrants .pg-caption','Prévia local. As permissões efetivas são gerenciadas na conta em Pessoas.');
}

function internalCapability(s,action){
 return !s.capabilities||list(s.capabilities).some(c=>c.context==='INTERNAL'&&c.action===action);
}
function preparePeopleLive(s,role,{accounts,registrations,teams,audit}){
 preparePeopleControls(document,audit);
 if(!peopleInitialized){
  peopleInitialized=true;
  for(const id of ['nome','email']){
   const field=document.getElementById(id);
   if(field){field.value='';field.removeAttribute('value');}
  }
 }
 // Adicionar pessoas da equipe interna é exclusivo do Superadmin (o servidor também exige).
 const invite=internalCapability(s,'invitation.create')&&internalCapability(s,'superadmin.manage');
 const grants=accounts&&internalCapability(s,'role.grant');
 const tabAccess={tabNew:invite,tabPeople:accounts,tabGrants:grants,tabRequests:registrations,tabTeams:teams,tabAudit:audit};
 for(const element of document.querySelectorAll('[role=tab],[data-go],[data-open-tab]')){
  const id=element.dataset.go||element.dataset.openTab||element.id;
  if(Object.hasOwn(tabAccess,id)){element.hidden=!tabAccess[id];element.inert=!tabAccess[id];}
 }
 const current=document.querySelector('.tabs [aria-selected=true]')?.id;
 const first=Object.keys(tabAccess).find(id=>tabAccess[id]);
 if(!first)throw Object.assign(Error('Seu perfil não possui acesso a uma seção de Gestão de Pessoas.'),{status:403});
 if(!tabAccess[current]&&typeof setTab==='function')setTab(first);
 for(const [selector,visible] of [['#gpNew',invite],['#gpManage',accounts],['#adtis-invites-list',identityInvitationAccess]]){
  const element=document.querySelector(selector);if(element){element.hidden=!visible;element.inert=!visible;}
 }
 const chip=document.querySelector('.gp-chip');if(chip)chip.textContent=role;
 const refreshHost=document.querySelector('#pageRequests .n-hero-panel .n-actions');
 if(refreshHost&&!document.getElementById('adtis-refresh-registrations')){const button=sessionButton('Atualizar solicitações',()=>start(true));button.id='adtis-refresh-registrations';button.className='btn';refreshHost.prepend(button);}
 if(typeof syncTeamChoices==='function')syncTeamChoices();
 // Só existe o perfil Superadmin: os perfis sugeridos do protótipo (Analista, Administrador, Gestor, Colaborador) saem da tela.
 for(const id of ['role','pgRole']){
  const field=document.getElementById(id);
  if(field){field.innerHTML='<option value="SUPERADMIN">Superadmin</option>';field.value='SUPERADMIN';field.disabled=true;}
 }
 const roleHint=document.querySelector('label[for=role]')?.parentElement?.querySelector('.hint');if(roleHint)roleHint.textContent='Toda pessoa adicionada entra como Superadmin.';
 const presets=document.querySelector('#pageCreate .presets');if(presets){presets.hidden=true;presets.inert=true;}
 const presetDesc=document.getElementById('presetDesc');if(presetDesc)presetDesc.textContent='Superadmin: único perfil disponível. As permissões são as mesmas de quem concede o acesso.';
 const pgTemplate=document.getElementById('pgTemplate');if(pgTemplate){pgTemplate.hidden=true;pgTemplate.inert=true;}
 const b=document.getElementById('makeInvite');if(b)b.textContent='Adicionar pessoa';
 const note=document.querySelector('#pageCreate .summary .smallnote');if(note)note.textContent='Ao adicionar, você revisa as permissões oficiais e confirma com a sua senha. A pessoa recebe um link de ativação e cria a própria senha.';
 const hero=document.querySelector('#pagePeople .n-actions');
 if(hero&&!document.getElementById('adtis-invites-list')){
  const button=document.createElement('button');button.id='adtis-invites-list';button.type='button';button.className='btn';button.textContent='Links de ativação';button.hidden=!identityInvitationAccess;button.inert=!identityInvitationAccess;button.onclick=inviteManager;hero.prepend(button);
 }
 const desc=document.querySelector('#pagePeople .n-directory-heading .n-sub');if(desc)desc.textContent='Consulte contas reais, vínculos e situações retornadas pelo servidor.';
 const hint=document.querySelector('#pagePeople .n-callout');if(hint)hint.textContent='Segurança de acesso: alterações de estado e permissões são validadas pelo servidor.';
}

function applyPeople(accounts,registrations,teams,audit){
 if(typeof USERS==='undefined')return;
 USERS.splice(0,USERS.length,...list(accounts?.items).map(a=>({
  id:a.id,name:a.name||'Sem nome',email:a.login||'',role:a.role==='SUPERADMIN'?'Super Administrador':identityRoleNames[a.role]||a.role||'Usuário',
  team:list(a.teams).map(t=>t.name).join(', ')||'Sem equipe',
  org:list(a.assignments).some(x=>x.context==='ENTERPRISE')?'Empresa vinculada':'ADTIS',status:a.activationPending?'Pendente':a.state==='ACTIVE'&&a.active===true?'Ativo':a.state==='SUSPENDED'?'Suspenso':a.state==='DISABLED'?'Revogado':'Pendente',
  expires:date(a.accessExpiresAt)||'Sem prazo',expiryAt:a.accessExpiresAt||null,rights:a.activationPending||a.state!=='ACTIVE'||a.active!==true?0:list(a.assignments).length,
  permissions:[],assignments:list(a.assignments),accountApproved:a.registrationState==='APPROVED'||(!a.registrationState&&a.state==='ACTIVE'),accessReleased:!a.activationPending&&a.state==='ACTIVE'&&a.active===true,
  teamRecords:list(a.teams),startsAt:a.startsAt||null,lastAccessAt:a.lastAccessAt||null,activeSessionCount:a.activeSessionCount??null,mfaRequired:a.mfaRequired,mfaEnrolled:a.mfaEnrolled,
  scope:'Conforme permissões no servidor',revision:a.revision,_real:true
 })));
 REQUESTS.splice(0,REQUESTS.length,...projectRegistrations(registrations?.items));
 TEAMS.splice(0,TEAMS.length,...list(teams?.items).map(t=>({
  id:t.id,name:t.name||'Equipe',leader:'Não definido no cadastro',desc:t.active===false?'Equipe desativada':'Equipe cadastrada no servidor',icon:'◈',active:t.active!==false,members:list(t.members),_real:true
 })));
 AUDIT.splice(0,AUDIT.length,...list(audit?.items).map(x=>({
  kind:'conta',title:x.action||'Evento',detail:String(x.target||''),
  who:x.actor_name||x.actor_id||'Sistema',
  at:date(x.created_at),_real:true
 })));
 for(const fn of ['renderPeople','renderRequests','renderTeams','renderAudit']){
  if(typeof window[fn]==='function')try{window[fn]();}catch{}
 }
 // The global functions are top-level declarations, not always window properties.
 try{renderPeople();renderRequests();renderTeams();renderAudit();}catch{}
}
function projectCompanyProfile(view){
 const read=k=>view?.fields?.[k]?.read===true&&typeof view.data?.[k]==='string'&&view.data[k].trim()?view.data[k]:'Não informado';
 return {legal:read('legalName'),rep:read('contactName'),cnpj:view?.fields?.legalName?.read===true&&view.identity?.type==='CNPJ'&&typeof view.identity.document==='string'?view.identity.document:'Não informado'};
}
function applyPortfolio(items){
 if(typeof SEED==='undefined'||typeof normalizeRecords!=='function')return;
 const previous=typeof state!=='undefined'&&state.view==='detail'?state.selectedId:null;
 if(typeof VERTICALS!=='undefined'&&!VERTICALS.V0)
  VERTICALS.V0=['A classificar','Setor ainda sem classificação nas verticais DISEC.'];
 const models=items.map(s=>{
  const r=s.disecPublished?.result;
  const notes=r?.notes||{};
  const hasResult=isPublished(s);
  return {
   id:'CAD-'+s.id,realId:s.id,analysisId:s.analysisId||null,name:s.name,legal:'Não informado',cnpj:'Não informado',
   vertical:verticalOf(s)||'V0',city:s.city||'Não informado',rep:'Não informado',
   analyst:s.responsible||'Não atribuído',joined:date(s.createdAt||s.created_at)||'',
   origin:s.campaignOrigin||'Cadastro no ADTIS',completeness:null,
   status:'Não informado',evalStatus:hasResult?'Publicada':status(s.state),
   evals:hasResult&&[notes.maturity,notes.alignment,notes.readiness].every(Number.isFinite)
    ?[{id:s.disecPublished.evaluationId,publishedAt:s.disecPublished.publishedAt,date:date(s.disecPublished.publishedAt),maturity:notes.maturity,
       align:notes.alignment,ready:notes.readiness,score:number(r.final),route:r.status,explanation:r.explanation,version:'DISEC v'+s.disecPublished.methodVersion,status:'Publicada',_real:true}]:[],
   tasks:[],docs:[],meetings:[],projects:[],issues:list(s.pendingItems).map(p=>({
    id:p.id,title:p.label,category:p.type,priority:p.severity==='HIGH'?'Alta':'Média',
    owner:p.responsible||'Equipe ADTIS',due:date(p.dueAt),mandatory:p.blocking===true,resolved:false
   })),notes:[],access:[],events:[],messages:[],auditTrail:[],
   plans:[],statusHistory:[],analystHistory:[],evidenceRecords:[],_real:true
  };
 });
 companies.splice(0,companies.length,...normalizeRecords(models));
 if(previous&&typeof company==='function'){
  if(company(previous)?._real){if(typeof renderDetail==='function')renderDetail();return;}
  // Authorization or archiving may remove the previously selected company.
  if(typeof goGeneral==='function')goGeneral();
  if(!models.length)emptyReal('Nenhuma empresa cadastrada disponível para o acompanhamento.');
  return;
 }
 if(!models.length){emptyReal('Nenhuma empresa cadastrada disponível para o acompanhamento.');return;}
 if(typeof renderGeneral==='function')renderGeneral();
}


const taskLabels={OPEN:'Pendente',DOING:'Em andamento',WAITING_EVIDENCE:'Aguardando evidência',REVIEW:'Em validação',DONE:'Concluída',CANCELLED:'Cancelada'};
const docLabels={REQUESTED:'Solicitado',SENT:'Recebido',REVIEWING:'Em análise',APPROVED:'Validado',REJECTED:'Recusado',CORRECTION:'Correção solicitada',UNLINKED:'Desvinculado'};
const goalLabels={ACTIVE:'Em andamento',COMPLETED:'Concluído',CANCELLED:'Cancelado'};
const meetingLabels={SCHEDULED:'Agendada',COMPLETED:'Realizada',CANCELLED:'Cancelada'};
const planLabels={ACTIVE:'Ativo',COMPLETED:'Concluído',UNLINKED:'Desvinculado'};
const workflowLabels={...taskLabels,...docLabels,...goalLabels,...meetingLabels,...planLabels};
function projectWorkflow(planData,docData,timelineData,people){
 const source=list(planData?.items),byId=new Map(list(people).map(p=>[p.id,p.name]));
 const owner=id=>byId.get(id)||id||'Não informado';
 const tasks=source.flatMap(p=>list(p.tasks).map(t=>({
  id:t.id,planId:p.id,revision:t.revision,serverState:t.state,title:t.title,owner:owner(t.assigned_to),ownerId:t.assigned_to,
  due:date(t.due_at),status:taskLabels[t.state]||t.state,detail:t.description||'',evidence:list(t.evidence),
  requiresEvidence:t.requires_evidence===true,visibility:t.visibility,created:date(t.created_at),_real:true
 })));
 const plans=source.map(p=>({
  id:p.id,title:p.title,objective:p.objectives||p.reason||'',owner:owner(p.owner_id),ownerId:p.owner_id,
  revision:p.revision,serverState:p.state,route:p.route,risks:p.risks||'',created:date(p.created_at),due:date(p.next_evaluation_at),
  origin:'Plano registrado no ADTIS',archived:p.state!=='ACTIVE',_real:true,
  milestones:list(p.goals).map(g=>({
   id:g.id,revision:g.revision,serverState:g.state,title:g.title,owner:owner(g.created_by),due:date(g.due_at),
   status:goalLabels[g.state]||g.state,indicator:g.indicator,unit:g.unit,baseline:number(g.baseline),target:number(g.target),currentValue:number(g.current_value),
   evidence:'',_real:true
  }))
 }));
 const docs=list(docData?.items).map(d=>({
  id:d.id,name:d.title,category:'Solicitação documental',date:date(d.created_at),due:date(d.due_at),
  revision:d.revision,serverState:d.state,status:docLabels[d.state]||d.state,version:'Rev. '+d.revision,
  detail:d.reason||'',evidence:list(d.evidence),_real:true
 }));
 const meetings=source.flatMap(p=>list(p.meetings).map(m=>({
  id:m.id,planId:p.id,revision:m.revision,serverState:m.state,date:date(m.starts_at),startsAt:m.starts_at,endsAt:m.ends_at,
  type:m.kind==='MENTORING'?'Mentoria':'Reunião',subject:m.title,people:m.participants||'',notes:m.minutes||m.objectives||'',
  recommendations:m.recommendations||'',deliverables:m.deliverables||'',status:meetingLabels[m.state]||m.state,_real:true
 })));
 const interactions=source.flatMap(p=>list(p.interactions));
 const notes=interactions.filter(i=>['NOTE','RECOMMENDATION','REFERRAL'].includes(i.kind)).map(i=>({
  id:i.id,date:date(i.created_at),category:({NOTE:'Observação',RECOMMENDATION:'Recomendação',REFERRAL:'Encaminhamento'})[i.kind],
  text:i.body,author:owner(i.actor_id),_real:true
 }));
 const events=list(timelineData?.items).map(t=>({
  id:String(t.id),date:date(t.created_at),title:({task:'Atividade',plan:'Plano',document:'Documento',revision:'Reavaliação',goal:'Meta'})[t.kind]||t.kind,
  type:t.kind,detail:t.reason,author:owner(t.actor_id),source:'PostgreSQL · transição',status:workflowLabels[t.next_state]||t.next_state,_real:true
 }));
 // Include only actual creation timestamps and events; don't synthesize historical activity.
 for(const p of source)if(p.created_at)events.push({id:'plan:'+p.id,date:date(p.created_at),title:p.title,type:'Plano',detail:p.reason||'',author:owner(p.owner_id),source:'Plano registrado',status:planLabels[p.state]||p.state,_real:true});
 for(const i of interactions)if(i.created_at)events.push({id:'interaction:'+i.id,date:date(i.created_at),title:i.kind,type:'Interação',detail:i.body,author:owner(i.actor_id),source:'Registro de relacionamento',status:'Registrada',_real:true});
 const evidenceRecords=[...docs.flatMap(d=>d.evidence.map(a=>({id:a.id,name:a.name,category:'Documento',status:d.status,date:date(a.created_at)||d.date,version:d.version,parentId:d.id,_real:true}))),...tasks.flatMap(t=>t.evidence.map(a=>({id:a.id,name:a.name,category:'Atividade',status:t.status,date:t.created,version:'Arquivo registrado',parentId:t.id,_real:true})))];
 return {plans,tasks,docs,meetings,notes,events,evidenceRecords,status:!planData?'Não informado':source.some(p=>p.state==='ACTIVE')?'Ativo':source.length?'Encerrado':'Sem acompanhamento iniciado'};
}
function projectPublishedHistory(rows){
 return list(rows).filter(r=>r.published_at&&r.result?.complete===true&&number(r.result.final)!==null&&['maturity','alignment','readiness'].every(k=>number(r.result.notes?.[k])!==null)).map(r=>({
  id:r.id,publishedAt:r.published_at,date:date(r.published_at),maturity:number(r.result.notes.maturity),align:number(r.result.notes.alignment),ready:number(r.result.notes.readiness),
  score:number(r.result.final),route:r.result.status,explanation:r.result.explanation,version:'DISEC v'+r.method_version,status:'Publicada',
  approvedAt:r.approved_at,evaluator:r.evaluator_name,approver:r.approver_name,weights:r.method?.weights,
  criteria:list(r.method?.criteria).map(c=>{
   const result=list(r.payload?.scores).find(sc=>sc.id===c.id);
   return {id:c.id,name:c.name,pillar:c.pillar,weight:c.weight,score:number(result?.value),
    justification:result?.justification||'',evidence:result?.evidence||''};
  }),_real:true
 }));
}
function workflowStates(kind,current){
 if(kind==='tasks')return ({OPEN:['DOING','WAITING_EVIDENCE','REVIEW','DONE','CANCELLED'],DOING:['WAITING_EVIDENCE','REVIEW','DONE','CANCELLED'],WAITING_EVIDENCE:['DOING','REVIEW','DONE','CANCELLED'],REVIEW:['DONE','WAITING_EVIDENCE','CANCELLED']})[current]||[];
 if(kind==='documents')return ({SENT:['REVIEWING'],REVIEWING:['APPROVED','REJECTED','CORRECTION']})[current]||[];
 if(kind==='plans')return current==='ACTIVE'?['COMPLETED']:[];
 return [];
}
function workflowChange(kind,record,next,reason){
 if(!record?.id||!Number.isInteger(record.revision)||!workflowStates(kind,record.serverState).includes(next))throw Error('Transição inválida para o estado atual.');
 const why=String(reason||'').trim();
 if(why.length<8||why.length>2000)throw Error('Informe justificativa de 8 a 2.000 caracteres.');
 return {path:'/api/workflow/'+kind+'/'+encodeURIComponent(record.id)+'/transition',body:{state:next,revision:record.revision,reason:why}};
}

/** Company-specific screens use server-side PostgreSQL permissions and never local mock writes. */
const stageLabel={IDENTIFIED:'Apresentado',CONTACT:'Encaminhado',NEGOTIATION:'Em negociação',WON:'Formalizado',LOST:'Encerrado'};
const stageValue=Object.fromEntries(Object.entries(stageLabel).map(([k,v])=>[v,k]));
let selectedGeneration=0;
async function loadCompanyRelationship(){
 if(section!=='portfolio'||typeof company!=='function')return;
 const selected=company(),generation=++selectedGeneration;
 if(!selected?._real||!selected.realId)return;
 const base='/api/workflow/startups/'+encodeURIComponent(selected.realId);
 const [messages,opportunities,engagement,plans,docs,timeline,people,history,profile,rankHistory]=await Promise.all([
  optional(base+'/messages'),optional(base+'/opportunities'),optional(base+'/engagement'),
  optional(base+'/plans'),optional(base+'/documents'),optional(base+'/timeline'),optional(base+'/people'),
  selected.analysisId?optional(analysisPath(selected.analysisId)):null,
  optional('/api/enterprise/startups/'+encodeURIComponent(selected.realId)+'/profile'),
  analysisCan(session,'ranking.read',selected.realId)
   ?optional('/api/v2/ranking/history?startupId='+encodeURIComponent(selected.realId)).catch(()=>null):null,
 ]);
 if(generation!==selectedGeneration||company()!==selected)return;
 selected.messages=list(messages?.items).map(m=>({
  id:m.id,date:date(m.created_at),author:m.author_name||'Usuário',visibility:'Compartilhada com empresa',
  subject:'Mensagem da empresa',text:m.body,status:'Registrada',recipient:'Representantes autorizados',replies:[],_real:true
 }));
 selected.projects=list(opportunities?.items).map(o=>({
  id:o.id,realId:o.id,revision:o.revision,name:o.title,detail:o.description||'',partner:o.partner||'',
  status:stageLabel[o.stage]||o.stage,owner:o.owner_name||'Não atribuído',date:date(o.created_at),due:date(o.due_on),category:o.category,priority:o.priority,history:list(o.history),_real:true
 }));
 selected._opportunityMetrics=opportunities?.metrics??null;
 selected._legacyIntelligence=session?.testLegacyNavigation===true;
 const model=projectWorkflow(plans,docs,timeline,people?.items);
 Object.assign(selected,model,projectCompanyProfile(profile));
 if(profile){
  selected._profileEditable=Object.values(profile.fields||{}).some(field=>field.read&&field.write);
  selected.events.push(...list(profile.history).filter(event=>event.created_at).map(event=>({
   id:'profile:'+event.id,date:date(event.created_at),title:'Cadastro atualizado',type:'Cadastro',
   detail:'Campos alterados: '+list(event.fields).join(', '),author:event.actor_id||'Não informado',
   source:'Histórico cadastral',status:'Registrada',_real:true
  })));
 }
 if(selected.joined)selected.events.push({id:'registration:'+selected.realId,date:selected.joined,title:'Empresa cadastrada',
  type:'Cadastro',detail:'Entrada na carteira empresarial',source:'Cadastro empresarial',status:'Registrada',_real:true});
 selected._people=list(people?.items);
 selected._engagement=engagement||null;
 selected._workflowLoaded=true;selected._workflowError=null;
 selected._readAccess={plans:Boolean(plans),docs:Boolean(docs),timeline:Boolean(timeline),history:Boolean(history),messages:Boolean(messages),projects:Boolean(opportunities),engagement:Boolean(engagement)};
 if(history){
  selected.evals=projectPublishedHistory(history.items);
  for(const row of selected.evals){
   if(row.approvedAt)selected.events.push({id:'approval:'+row.id,date:date(row.approvedAt),timestamp:row.approvedAt,title:'Avaliação aprovada',
    type:'Avaliação',detail:row.version,author:row.approver||'Não informado',source:'Aprovação DISEC',status:'Registrada',_real:true});
   selected.events.push({id:'release:'+row.id,date:row.date,timestamp:row.publishedAt,title:'Resultado DISEC publicado',
    type:'Avaliação',detail:[row.version,row.route].filter(Boolean).join(' · '),source:'Publicação DISEC',status:'Publicada',_real:true});
  }
 }
 selected._profileRead=Boolean(profile);
 selected._rankHistory=rankHistory?.items??null;
 if(typeof renderDetail==='function')renderDetail();else if(typeof renderTab==='function')renderTab();
}
async function refreshSelected(){
 const c=typeof company==='function'?company():null;
 try{await loadCompanyRelationship();}
 catch(ex){if(c?._real&&company()===c){c._workflowError=ex.message;if(typeof renderTab==='function')renderTab();}if(typeof toast==='function')toast(ex.message,'warn');}
}
function editRealRecord(title,fields,action){
 const dlg=document.createElement('dialog');dlg.setAttribute('aria-label',title);
 dlg.style.cssText='border:1px solid #cde1d6;border-radius:15px;padding:0;max-width:520px;width:calc(100% - 30px);box-shadow:0 18px 45px #0d292545;color:#0d2925;font:14px system-ui';
 const inputs=fields.map(({key,label,value='',kind='input',required=true,max=2000})=>'<label style="display:grid;gap:6px;color:#34554a;font-weight:700">'+esc(label)+(kind==='textarea'?'<textarea name="'+esc(key)+'" maxlength="'+max+'" '+(required?'required':'')+' style="min-height:105px;box-sizing:border-box;width:100%;padding:10px;border:1px solid #cde1d6;border-radius:8px;font:inherit">'+esc(value)+'</textarea>':'<input name="'+esc(key)+'" value="'+esc(value)+'" maxlength="'+max+'" '+(required?'required':'')+' style="box-sizing:border-box;width:100%;padding:10px;border:1px solid #cde1d6;border-radius:8px;font:inherit">')+'</label>').join('');
 dlg.innerHTML='<form style="padding:24px;display:grid;gap:15px"><h2 style="font-size:20px;margin:0">'+esc(title)+'</h2>'+inputs+'<p class="adtis-live-error" role="alert" style="color:#a12e2e;margin:0"></p><div style="display:flex;gap:12px;justify-content:flex-end"><button type="button" class="cancel" style="padding:10px 15px;border:1px solid #cde1d6;border-radius:8px;background:white">Cancelar</button><button type="submit" style="padding:10px 15px;border:0;border-radius:8px;background:#14574b;color:white">Salvar no servidor</button></div></form>';
 document.body.append(dlg);dlg.showModal();
 dlg.querySelector('button.cancel').onclick=()=>{dlg.close();dlg.remove()};
 dlg.querySelector('form').onsubmit=async ev=>{
  ev.preventDefault();const data=new FormData(ev.currentTarget),values=Object.fromEntries(data.entries()),b=dlg.querySelector('button[type="submit"]');b.disabled=true;
  try{await action(values);dlg.close();dlg.remove();await refreshSelected();}
  catch(ex){dlg.querySelector('.adtis-live-error').textContent=ex.message;b.disabled=false;}
 };
}

const portfolioPost=(path,body)=>request(path,{method:'POST',body});
const portfolioDialog=(title,body,save,caption)=>identityDialog(title,body,save,caption,refreshSelected);
const portfolioText=(f,k)=>String(f.get(k)||'').trim();
function portfolioDate(value){
 if(!value)return null;
 const parsed=new Date(value.length===10?value+'T23:59:59-03:00':value+'-03:00');
 if(!Number.isFinite(parsed.getTime()))throw Error('Data inválida.');
 return parsed.toISOString();
}
const pField=(label,key,value='',type='text',required=true)=>identityField(label,identityInput(key,value,type,required));
const pText=(label,key,value='',max=2000)=>identityField(label,analysisText(key,value,max));
const pSelect=(label,key,items)=>identityField(label,identitySelect(key,items.map(([v,l,selected])=>identityOption(v,l,selected)).join('')));
const pPlanPath=id=>'/api/workflow/plans/'+encodeURIComponent(id);
const pDevelopment=id=>'/api/development/plans/'+encodeURIComponent(id);
const pPlanSelect=c=>pSelect('Plano ativo','planId',list(c.plans).filter(p=>p.serverState==='ACTIVE').map(p=>[p.id,p.title]));
const pReason=()=>pText('Justificativa (8 a 2.000 caracteres)','reason');
const pRequired=(f,k,min=1,max=2000)=>{const t=portfolioText(f,k);if(t.length<min||t.length>max)throw Error('Confira o campo '+k+' ('+min+' a '+max+' caracteres).');return t;};
function chooseActivePlan(c,id){
 const p=list(c.plans).find(x=>x.id===id&&x.serverState==='ACTIVE');
 if(!p)throw Error('Selecione um plano ativo.');
 return p;
}
async function pTransition(kind,record,values){
 const change=workflowChange(kind,record,values.get('state'),values.get('reason'));
 return portfolioPost(change.path,change.body);
}
const pFiles=items=>list(items).map(a=>'<p><a href="/api/files/'+encodeURIComponent(a.id)+'?account='+encodeURIComponent(selectedAccountSlot()||'legacy')+'" target="_blank" rel="noopener noreferrer">'+esc(a.name)+'</a></p>').join('')||'<p>Nenhum arquivo recebido.</p>';
async function uploadEvidence(file,link){
 if(!file?.size||file.size>10*1024*1024)throw Error('Selecione um arquivo de até 10 MB.');
 if(!['application/pdf','image/png','image/jpeg'].includes(file.type))throw Error('Selecione PDF, PNG ou JPEG.');
 const raw=new Uint8Array(await file.arrayBuffer());
 let binary='';for(let i=0;i<raw.length;i+=32768)binary+=String.fromCharCode(...raw.subarray(i,i+32768));
 await portfolioPost('/api/files',{...link,name:file.name,mime:file.type,data:btoa(binary)});
}
function portfolioTask(c,t){
 const states=workflowStates('tasks',t.serverState);
 const html='<p>'+esc(t.title)+' · '+esc(t.status)+' · revisão '+esc(t.revision)+'</p><p>'+esc(t.detail)+'</p><h3>Arquivos recebidos</h3>'+pFiles(t.evidence)+
  (states.length?pSelect('Nova situação','state',states.map(v=>[v,taskLabels[v]]))+pReason():'<p>Tarefa finalizada; consulta disponível.</p>')+
  (['OPEN','DOING','WAITING_EVIDENCE'].includes(t.serverState)?'<label>Anexar evidência em PDF, PNG ou JPEG<input type="file" name="file" accept=".pdf,.png,.jpg,.jpeg"></label>'+pSelect('Operação','operation',[['state','Alterar situação'],['upload','Anexar arquivo sem alterar situação']]):'');
 portfolioDialog('Gerenciar atividade',html,async f=>{
  if(f.get('operation')==='upload'){await uploadEvidence(f.get('file'),{taskId:t.id});return;}
  if(!states.length)return false;
  await pTransition('tasks',t,f);
 },states.length?'Confirmar no servidor':'Fechar');
}
function portfolioDocument(c,d){
 const states=workflowStates('documents',d.serverState);
 const html='<p>'+esc(d.name)+' · '+esc(d.status)+' · '+esc(d.detail)+'</p><h3>Arquivos disponíveis</h3>'+pFiles(d.evidence)+
 (states.length?pSelect('Decisão','state',states.map(v=>[v,docLabels[v]]))+pReason():'<p>Aguarde o envio pela empresa ou consulte o documento já validado.</p>');
 portfolioDialog('Gerenciar documento',html,async f=>{if(!states.length)return false;await pTransition('documents',d,f);},states.length?'Registrar decisão':'Fechar');
}
function portfolioPlan(c,p){
 const html='<p>Plano: <strong>'+esc(p.title)+'</strong> · '+esc(p.route)+'</p>'+
 pSelect('Operação','operation',[['details','Editar objetivos e riscos'],['complete','Concluir plano']])+
 pText('Objetivos','objectives',p.objective,10000)+pText('Riscos','risks',p.risks,10000)+pField('Próxima avaliação','date',p.due,'date',false)+pReason();
 portfolioDialog('Gerenciar plano',html,async f=>{
  if(f.get('operation')==='complete'){const change=workflowChange('plans',p,'COMPLETED',f.get('reason'));await portfolioPost(change.path,change.body);}
  else await portfolioPost(pDevelopment(p.id)+'/details',{revision:p.revision,objectives:portfolioText(f,'objectives'),risks:portfolioText(f,'risks'),nextEvaluationAt:portfolioDate(portfolioText(f,'date'))});
 });
}
function portfolioGoal(c,p,g){
 const html=g?'<p>'+esc(g.title)+' · '+esc(g.indicator)+' · '+esc(g.unit)+' | Meta: '+esc(g.target)+'</p>'+
 pField('Valor atual','value',g.currentValue,'number')+
 pSelect('Situação','state',[['ACTIVE','Em andamento'],['COMPLETED','Concluído'],['CANCELLED','Cancelado']])+pReason():
 pField('Título da meta','title')+pField('Indicador','indicator')+pField('Unidade de medida','unit')+
 pField('Valor inicial','baseline','','number')+pField('Valor pretendido','target','','number')+pField('Prazo','due','','date',false);
 portfolioDialog(g?'Atualizar meta':'Criar meta mensurável',html,async f=>{
  if(g){
   const raw=pRequired(f,'value'),value=Number(raw);if(!Number.isFinite(value))throw Error('Informe um valor numérico.');
   if(g.serverState!=='ACTIVE')throw Error('Meta finalizada.');
   await portfolioPost('/api/development/goals/'+encodeURIComponent(g.id)+'/update',{revision:g.revision,value,state:f.get('state'),reason:pRequired(f,'reason',8)});
  }else{
   const baseline=Number(pRequired(f,'baseline')),target=Number(pRequired(f,'target'));
   if(!Number.isFinite(baseline)||!Number.isFinite(target))throw Error('Valores inválidos.');
   await portfolioPost(pDevelopment(p.id)+'/goals',{title:pRequired(f,'title',1,200),indicator:pRequired(f,'indicator',1,200),unit:pRequired(f,'unit',1,40),baseline,target,dueAt:portfolioDate(portfolioText(f,'due'))});
  }
 });
}
function portfolioMeeting(c,m){
 const html=m?'<p>'+esc(m.subject)+' · '+esc(m.status)+'</p>'+
 pSelect('Decisão','state',[['COMPLETED','Registrar realização'],['CANCELLED','Cancelar']])+pText('Ata','minutes',m.notes)+pText('Recomendações','recommendations',m.recommendations)+pText('Entregas','deliverables',m.deliverables):
 pPlanSelect(c)+pField('Assunto','title')+pField('Início','startsAt','','datetime-local')+pField('Término','endsAt','','datetime-local')+pText('Objetivos','objectives')+pText('Participantes','participants');
 portfolioDialog(m?'Registrar reunião realizada ou cancelada':'Agendar reunião real',html,async f=>{
  if(m){if(m.serverState!=='SCHEDULED')throw Error('Reunião já finalizada.');await portfolioPost('/api/development/meetings/'+encodeURIComponent(m.id)+'/update',{revision:m.revision,state:f.get('state'),minutes:portfolioText(f,'minutes'),recommendations:portfolioText(f,'recommendations'),deliverables:portfolioText(f,'deliverables')});}
  else{
   const p=chooseActivePlan(c,f.get('planId')),startsAt=portfolioDate(pRequired(f,'startsAt')),endsAt=portfolioDate(pRequired(f,'endsAt'));
   if(endsAt<=startsAt)throw Error('O término deve ser posterior ao início.');
   await portfolioPost(pDevelopment(p.id)+'/meetings',{title:pRequired(f,'title',1,200),startsAt,endsAt,objectives:pRequired(f,'objectives',8),participants:pRequired(f,'participants',3)});
  }
 });
}
async function editCompanyProfile(c){
 const path='/api/enterprise/startups/'+encodeURIComponent(c.realId)+'/profile';
 const [profile,{profileFields,profilePatch}]=await Promise.all([
  request(path),import('/src/portal/profile-fields.js')
 ]);
 if(company()?.realId!==c.realId)return;
 const editable=Object.entries(profileFields).filter(([key])=>profile.fields?.[key]?.read&&profile.fields[key].write);
 if(!editable.length){toast('Seu perfil não tem campos cadastrais editáveis.','warn');return;}
 const fields=editable.map(([key,field])=>{
  const value=profile.data?.[key]??'';
  if(field.options)return pSelect(field.label,key,[['','Selecione',!value],...field.options.map(option=>[
   option,({DESCRIBED:'Descrição informada',OMITTED:'Descrição omitida'})[option]||option,option===value
  ])]);
  if(field.multiline)return pText(field.label,key,value,field.max);
  return identityField(field.label,identityInput(key,value,field.type||'text',Boolean(field.required&&value))
   .replace('>', ' maxlength="'+field.max+'">'));
 }).join('');
 portfolioDialog('Editar cadastro empresarial',fields,async form=>{
  const patch=profilePatch(profile,Object.fromEntries(form));
  if(!Object.keys(patch).length)throw Error('Nenhuma alteração para salvar.');
  if(patch.summary===''&&profile.fields?.summaryMode?.write)patch.summaryMode='OMITTED';
  if(patch.summary&&profile.fields?.summaryMode?.write)patch.summaryMode='DESCRIBED';
  await portfolioPost(path,{patch,revision:profile.revision});
  const selected=company();
  if(selected?.realId===c.realId){
   if(patch.name)selected.name=patch.name;
   if(patch.city)selected.city=patch.city;
  }
 },'Salvar alterações');
}
function portfolioWorkflowAction(target,c){
 const d=target.dataset,base='/api/workflow/startups/'+encodeURIComponent(c.realId),modal=d.modal,ext=d.ext;
 if(modal==='edit-company'){
  editCompanyProfile(c).catch(error=>toast(error.message,'warn'));return true;
 }
 if(ext==='open-intelligence'){if(session?.testLegacyNavigation===true)openIntelligenceCenter(c.realId);return true;}
 const noPlan=()=>{if(!list(c.plans).some(p=>p.serverState==='ACTIVE')){toast('Crie um plano ativo para esta empresa antes de continuar.','warn');return true;}return false;};
 if(d.complete||d.editTask){const t=list(c.tasks).find(t=>t.id===(d.complete||d.editTask));if(t)portfolioTask(c,t);return true;}
 if(d.doc||ext==='review-evidence'){
  const id=d.doc||d.id,evidence=list(c.evidenceRecords).find(x=>x.id===id),record=list(c.docs).find(x=>x.id===id||x.id===evidence?.parentId);
  if(record)portfolioDocument(c,record);else {const task=list(c.tasks).find(x=>x.id===evidence?.parentId);if(task)portfolioTask(c,task);else toast('Abra a solicitação documental vinculada.','warn');}return true;
 }
 if(ext==='edit-meeting'){const m=list(c.meetings).find(x=>x.id===d.id);if(m)portfolioMeeting(c,m);return true;}
 if(modal==='new-plan'){
  portfolioDialog('Criar plano de desenvolvimento',pField('Título do plano','title')+
   pSelect('Trilha operacional do plano','route',['Converter','Desenvolver','Conectar','Nutrir'].map(x=>[x,x,x===c.evals?.find(e=>e.status==='Publicada')?.route]))+
   pReason(),async f=>{await portfolioPost(base+'/plans',{title:pRequired(f,'title',1,200),route:f.get('route'),reason:pRequired(f,'reason',8)});});return true;
 }
 if(modal==='archive-plan'||modal==='edit-plan'){
  const p=list(c.plans).find(x=>x.id===d.planId);if(p)portfolioPlan(c,p);return true;
 }
 if(modal==='new-milestone'||modal==='edit-milestone'){
  const p=list(c.plans).find(x=>x.id===d.planId),g=p?.milestones.find(x=>x.id===d.milestoneId);
  if(p&&(!d.milestoneId||g))portfolioGoal(c,p,g);return true;
 }
 if(modal==='activity'||modal==='issue'){
  if(noPlan())return true;
  const users=list(c._people);
  portfolioDialog(modal==='issue'?'Registrar pendência como atividade':'Criar atividade',pPlanSelect(c)+pField('Título','title')+
   pSelect('Responsável','assignedTo',users.map(u=>[u.id,u.name]))+pField('Prazo','due','','date',false)+
   pSelect('Visibilidade','visibility',[['INTERNAL','Interna'],['ENTERPRISE','Compartilhada com empresa']])+
   pText('Descrição','description')+'<label><input type="checkbox" name="requiresEvidence"> Exigir evidência antes da conclusão</label>',async f=>{
    const p=chooseActivePlan(c,f.get('planId')),assignedTo=f.get('assignedTo');
    if(!users.some(u=>u.id===assignedTo))throw Error('Selecione uma pessoa vinculada à empresa.');
    await portfolioPost(pPlanPath(p.id)+'/tasks',{title:pRequired(f,'title',1,200),assignedTo,dueAt:portfolioDate(portfolioText(f,'due')),visibility:f.get('visibility'),description:portfolioText(f,'description'),requiresEvidence:f.has('requiresEvidence')});
   });return true;
 }
 if(modal==='document'){
  portfolioDialog('Solicitar documento',pField('Nome','title')+pField('Prazo','due','','date',false)+pText('Orientações e motivo','reason'),async f=>{
   await portfolioPost(base+'/documents',{title:pRequired(f,'title',1,200),dueAt:portfolioDate(portfolioText(f,'due')),reason:pRequired(f,'reason',8),analysisId:c.analysisId||null});
  });return true;
 }
 if(modal==='meeting'){if(!noPlan())portfolioMeeting(c,null);return true;}
 if(modal==='note'||modal==='contact'){
  if(noPlan())return true;
  portfolioDialog(modal==='note'?'Registrar anotação interna':'Registrar atendimento',pPlanSelect(c)+
   pSelect('Tipo de registro','kind',[['NOTE','Observação'],['RECOMMENDATION','Recomendação'],['REFERRAL','Encaminhamento'],['MEETING','Registro de atendimento']])+
   pText('Descrição','body'),async f=>{
    const p=chooseActivePlan(c,f.get('planId'));
    await portfolioPost(pPlanPath(p.id)+'/interactions',{kind:f.get('kind'),body:pRequired(f,'body',1,2000),visibility:'INTERNAL'});
   });return true;
 }
 if(modal==='assign-owner'){
  portfolioDialog('Transferir acompanhamento',pSelect('Responsável','userId',list(c._people).map(u=>[u.id,u.name]))+pReason()+identityPassword(),async f=>{
   const id=f.get('userId');if(!list(c._people).some(u=>u.id===id))throw Error('Selecione um responsável.');
   await identityReauth(f.get('password'));await portfolioPost('/api/identity/startups/'+encodeURIComponent(c.realId)+'/portfolio',{userId:id,reason:pRequired(f,'reason',8)});await start(true);
  });return true;
 }
 if(ext==='new-evidence'){
  const eligible=list(c.tasks).filter(t=>['OPEN','DOING','WAITING_EVIDENCE'].includes(t.serverState));
  portfolioDialog('Adicionar evidência a uma atividade',pSelect('Atividade','taskId',eligible.map(t=>[t.id,t.title]))+'<label>Arquivo<input required type="file" name="file" accept=".pdf,.png,.jpg,.jpeg"></label>',async f=>{
   const id=f.get('taskId');if(!eligible.some(t=>t.id===id))throw Error('Selecione uma atividade em aberto.');
   await uploadEvidence(f.get('file'),{taskId:id});
  });return true;
 }
 return false;
}

function onPortfolioAction(target){
 if(typeof company!=='function')return;
 const selected=company(),base=selected?.realId&&'/api/workflow/startups/'+encodeURIComponent(selected.realId);
 if(!base)return;
 if(portfolioWorkflowAction(target,selected))return true;
 const ext=target.dataset.ext,modal=target.dataset.modal;
 if(ext==='new-message'||ext==='reply-message'){
  editRealRecord('Enviar mensagem real à empresa',
   [{key:'body',label:'Mensagem compartilhada com a empresa (até 3.000 caracteres)',kind:'textarea',max:3000}],
   async values=>{if(!values.body.trim()||values.body.length>3000)throw Error('Informe até 3.000 caracteres.');
    await request(base+'/messages',{method:'POST',body:{body:values.body.trim()}});});
 }else if(modal==='project'){
  editRealRecord('Criar oportunidade real',[
   {key:'title',label:'Título (3 a 180 caracteres)',max:180},
   {key:'partner',label:'Parceiro (opcional)',required:false,max:140},
   {key:'description',label:'Descrição',kind:'textarea',required:false,max:2000},
   {key:'dueOn',label:'Prazo (AAAA-MM-DD)',required:false,max:10}
  ], async values=>{
   if(values.title.trim().length<3)throw Error('Informe título com pelo menos três caracteres.');
   await request(base+'/opportunities',{method:'POST',body:{title:values.title.trim(),partner:values.partner.trim(),description:values.description.trim(),dueOn:values.dueOn.trim()}});
  });
 }else if(ext==='edit-project'){
  const o=selected.projects[Number(target.dataset.id)];
  if(!o?._real)return;
  editRealRecord('Avançar oportunidade (com auditoria)',[
   {key:'stage',label:'Nova etapa: IDENTIFIED, CONTACT, NEGOTIATION, WON ou LOST',value:stageValue[o.status]||'CONTACT',max:15},
   {key:'reason',label:'Justificativa para alteração',kind:'textarea',max:1000},
  ],async values=>{
   const stage=values.stage.trim().toUpperCase();
   if(!Object.hasOwn(stageLabel,stage))throw Error('Informe uma das etapas permitidas.');
   if(values.reason.trim().length<8)throw Error('Justificativa precisa de pelo menos oito caracteres.');
   await request(base+'/opportunities/'+encodeURIComponent(o.realId)+'/state',{method:'POST',
    body:{stage,revision:o.revision,reason:values.reason.trim()}});
  });
 }
}

function emptyReal(message){
 // Never layer multiple empty-state screens on top of the official layout.
 const old=document.getElementById('adtis-real-empty');
 if(old)return old;
 const box=document.createElement('div');
 box.id='adtis-real-empty';box.style.cssText='position:fixed;inset:0;z-index:99998;background:#f1f5f3;display:grid;place-items:center;padding:25px;font:15px system-ui;color:#14574b;text-align:center';
 box.innerHTML='<div style="background:white;border:1px solid #dce9e1;padding:30px;border-radius:14px;max-width:500px"><h2 style="margin:0 0 12px">ADTIS 2.0 · Dados reais</h2><p>'+esc(message)+'</p><p style="color:#6a7a73;font-size:12px">Não serão exibidas empresas fictícias em ambiente autenticado.</p></div>';
 document.body.append(box);
}

function liveDialog(title,description,onSave,labelText='Confirmar no servidor'){
 const dlg=document.createElement('dialog');dlg.setAttribute('aria-label',title);
 dlg.style.cssText='border:1px solid #cde1d6;border-radius:15px;padding:0;max-width:470px;width:calc(100% - 30px);box-shadow:0 18px 45px #0d292545;color:#0d2925;font:14px system-ui';
 dlg.innerHTML='<form method="dialog" style="padding:26px;display:grid;gap:14px"><h2 style="font-size:21px;margin:0">'+esc(title)+'</h2><p style="color:#4a625d;line-height:1.55;margin:0">'+esc(description)+'</p><label>Justificativa obrigatória (8 a 500 caracteres)<textarea name="reason" minlength="8" maxlength="500" required style="width:100%;min-height:95px;box-sizing:border-box;display:block;padding:12px;border:1px solid #cde1d6;border-radius:9px;margin-top:7px;font:inherit"></textarea></label><p role="alert" style="margin:0;color:#a22c2c" class="adtis-real-dialog-error"></p><div style="display:flex;gap:10px;justify-content:flex-end"><button value="cancel" type="button" style="padding:10px 15px;border:1px solid #cde1d6;background:white;border-radius:8px;cursor:pointer">Cancelar</button><button type="submit" style="padding:10px 15px;border:0;background:#14574b;color:white;border-radius:8px;cursor:pointer">'+esc(labelText)+'</button></div></form>';
 document.body.append(dlg);dlg.showModal();
 dlg.querySelector('button[value="cancel"]').onclick=()=>{dlg.close();dlg.remove()};
 dlg.querySelector('form').onsubmit=async ev=>{
  ev.preventDefault();
  const reason=dlg.querySelector('textarea').value.trim();
  const error=dlg.querySelector('.adtis-real-dialog-error');
  if(reason.length<8){error.textContent='Escreva uma justificativa de pelo menos 8 caracteres.';return;}
  const btn=dlg.querySelector('button[type="submit"]');btn.disabled=true;
  try{await onSave(reason);dlg.close();dlg.remove();await start(true);}
  catch(e){error.textContent=e.message;btn.disabled=false;}
 };
}
function accountActionRequest(person,operation,input={},now=Date.now()){
 if(!person?._real||!person.id||person.id==='lsnADMIN')throw Error('Conta protegida ou indisponível.');
 const base='/api/identity/accounts/'+encodeURIComponent(person.id);
 const reason=String(input.reason||'').trim();
 const needReason=()=>{if(reason.length<8||reason.length>500)throw Error('Informe uma justificativa de 8 a 500 caracteres.');};
 if(operation==='edit'){
  const name=String(input.name||'').trim();if(!name||name.length>100)throw Error('Informe o nome (até 100 caracteres).');
  return {path:base+'/edit',body:{name}};
 }
 if(operation==='state'){
  needReason();
  const state=person.status==='Ativo'?'SUSPENDED':person.status==='Suspenso'&&person.accountApproved?'ACTIVE':null;
  if(!state||!Number.isInteger(Number(person.revision)))throw Error('A conta ainda não está disponível para esta alteração.');
  return {path:base+'/state',body:{state,revision:person.revision,reason}};
 }
 if(operation==='recovery'){
  needReason();if(person.status!=='Ativo')throw Error('A recuperação exige conta ativa.');
  return {path:base+'/recovery',body:{reason}};
 }
 if(operation==='revokeSessions')return {path:base+'/sessions',body:{}};
 if(operation==='mfaReset'){needReason();if(reason.length<12)throw Error('Informe justificativa de pelo menos 12 caracteres.');return {path:base+'/mfa-reset',body:{reason}};}
 if(operation==='validity'){
  needReason();
  const teams=list(person.teamRecords);
  if(teams.length>1)throw Error('Esta conta tem vários vínculos. A validade precisa de revisão administrativa específica para preservar as equipes.');
  const expiry=Date.parse(input.expiresAt),start=Date.parse(person.startsAt);
  if(!Number.isFinite(expiry)||expiry<=now||(Number.isFinite(start)&&expiry<=start))throw Error('Informe uma validade futura, posterior ao início do acesso.');
  const grants=list(person.assignments).filter(a=>!a.revokedAt);
  if(grants.some(a=>identityEnd(a.expiresAt)<expiry))throw Error('O prazo solicitado ampliaria uma autorização individual. Revise as concessões separadamente.');
  return {path:base+'/access',body:{name:person.name,teamId:teams[0]?.id||null,expiresAt:new Date(expiry).toISOString(),reason}};
 }
 throw Error('Operação administrativa inválida.');
}
function registrationDecision(value){
 if(value==='Aprovada')return 'APPROVED';
 if(value==='Rejeitada')return 'REJECTED';
 throw Error('Selecione uma decisão válida.');
}
const accountReasonField=()=>identityField('Justificativa administrativa','<textarea class="control" name="reason" rows="3" minlength="8" maxlength="500" required></textarea>');
const accountDateTime=v=>{const d=new Date(v);return v&&Number.isFinite(d.getTime())?d.toLocaleString('pt-BR'):v==='infinity'?'Sem prazo':'Não registrado';};
function accountMutation(person,operation){
 if(!person?._real||person.id==='lsnADMIN'){toast('A conta original do Superadmin é protegida.');return;}
 const names={edit:'Editar nome',state:person.status==='Ativo'?'Suspender acesso':'Reativar acesso',recovery:'Solicitar recuperação',revokeSessions:'Revogar sessões',validity:'Alterar validade',mfaReset:'Redefinir autenticador'};
 if(!Object.hasOwn(names,operation))return;
 const info='<p style="margin:0;overflow-wrap:anywhere">Conta: <strong>'+esc(person.name)+'</strong> · '+esc(person.email)+'</p>';
 let fields='';
 if(operation==='edit')fields=identityField('Nome completo',identityInput('name',person.name));
 else if(operation==='validity')fields='<p>O prazo também limita as concessões registradas. Uma ampliação de permissão individual não será feita nesta operação.</p>'+identityField('Nova validade (horário local)',identityInput('expiresAt','','datetime-local'))+accountReasonField();
 else if(operation==='state')fields='<p>A mudança será registrada e poderá interromper sessões. A reativação não concede novas permissões.</p>'+accountReasonField();
 else if(operation==='recovery')fields='<p>Será solicitada recuperação por e-mail pela fila de entrega. Enfileiramento não confirma envio.</p>'+accountReasonField();
 else if(operation==='mfaReset')fields='<p>As sessões serão revogadas. A pessoa deverá cadastrar outro autenticador no próximo login. Exige sua senha, MFA recente e justificativa com pelo menos 12 caracteres.</p>'+accountReasonField();
 else fields='<p>Todas as sessões desta identidade serão revogadas. A pessoa precisará entrar novamente.</p>';
 identityDialog(names[operation],info+fields+identityPassword(),async values=>{
  const input=Object.fromEntries(values);
  const spec=accountActionRequest(person,operation,input);
  await identityReauth(input.password);
  const result=await request(spec.path,{method:'POST',body:spec.body});
  toast(operation==='recovery'?(result?.queued?'Recuperação enfileirada.':'Solicitação registrada.'):'Operação registrada no servidor.');
 },names[operation]);
}
async function accountRead(person,operation){
 const suffix=operation==='sessions'?'sessions':'audit';
 const heading=operation==='sessions'?'Sessões da conta':'Histórico administrativo';
 try{
  const result=await request('/api/identity/accounts/'+encodeURIComponent(person.id)+'/'+suffix);
  const rows=list(result?.items);
  const content=rows.map(r=>'<div class="n-viewgrid" style="margin-bottom:10px"><div><strong>'+esc(operation==='sessions'?'Contexto':'Evento')+'</strong><span style="overflow-wrap:anywhere">'+esc(operation==='sessions'?r.context:r.action)+'</span></div><div><strong>'+esc(operation==='sessions'?'Situação':'Responsável')+'</strong><span>'+esc(operation==='sessions'?(r.active?'Ativa':r.revoked_at?'Revogada':'Encerrada'):r.actor_id||'Sistema')+'</span></div><div><strong>Registro</strong><span>'+esc(accountDateTime(r.created_at))+'</span></div><div><strong>'+esc(operation==='sessions'?'Validade':'Alvo')+'</strong><span style="overflow-wrap:anywhere">'+esc(operation==='sessions'?accountDateTime(r.expires_at):r.target||'Não informado')+'</span></div>'+(operation==='sessions'?'<div><strong>Segundo fator</strong><span>'+esc(r.mfaVerified?'Autenticador verificado':'Sem confirmação de autenticador')+'</span></div>':r.reason?'<div><strong>Justificativa</strong><span style="overflow-wrap:anywhere">'+esc(r.reason)+'</span></div>':'')+'</div>').join('');
  modal(heading+' · '+person.name,content||'<p class="n-sub">Nenhum registro disponível.</p>',null);
 }catch(e){modal(heading,'<p role="alert" class="n-sub">'+esc(e.message||'Não foi possível consultar os registros.')+'</p>',null);}
}
window.adtisOpenAccountReal=function(person){
 if(!person?._real)return;
 const protectedAccount=person.id==='lsnADMIN';
 const can=action=>session?.actor?.id==='lsnADMIN'||list(session?.capabilities).some(c=>c.action===action);
 const button=(op,label)=>'<button type="button" class="btn" data-identity-account="'+op+'">'+esc(label)+'</button>';
 const fields=[['Nome',person.name],['Perfil',person.role],['E-mail',person.email],['Situação',person.status],['Equipe',person.team],['Vínculo',person.org],['Validade',accountDateTime(person.expiryAt)],['MFA',person.mfaEnrolled?'Autenticador cadastrado':person.mfaRequired?'Cadastro obrigatório no próximo acesso':'Adesão disponível'],['Sessões ativas',person.activeSessionCount??'Não informado'],['Atribuições registradas',list(person.assignments).length],['Último acesso',accountDateTime(person.lastAccessAt)]];
 const controls=button('sessions','Consultar sessões')+(can('audit.read')?button('audit','Consultar histórico'):'')+(!protectedAccount?((can('account.status')?button('edit','Editar nome')+(['Ativo','Suspenso'].includes(person.status)?button('state',person.status==='Ativo'?'Suspender acesso':'Reativar acesso'):'')+button('validity','Alterar validade'):'')+(can('role.grant')&&person.status==='Ativo'?button('grants','Editar permissões'):'')+(can('account.sessions.revoke')?button('revokeSessions','Revogar sessões'):'')+(can('account.recovery.request')&&person.status==='Ativo'?button('recovery','Solicitar recuperação')+(person.mfaEnrolled&&person.id!==session?.actor?.id?button('mfaReset','Redefinir autenticador'):''):'')):'');
 modal('Conta e permissões', '<div class="n-viewgrid">'+fields.map(([label,value])=>'<div><strong>'+esc(label)+'</strong><span style="overflow-wrap:anywhere">'+esc(value)+'</span></div>').join('')+'</div><div class="n-inline-actions" style="flex-wrap:wrap">'+controls+'</div><p class="n-help">'+(protectedAccount?'A conta original do Superadmin é protegida contra alterações administrativas.':'Ações administrativas exigem autorização e confirmação da senha. Atribuições registradas não significam permissões efetivas.')+'</p>',null);
 document.getElementById('editBody').querySelectorAll('[data-identity-account]').forEach(button=>{
  button.onclick=()=>{const op=button.dataset.identityAccount;closeModal();if(op==='sessions'||op==='audit')accountRead(person,op);else if(op==='grants')grantManager(person);else accountMutation(person,op);};
 });
};
window.adtisChangeUserStateReal=person=>accountMutation(person,'state');
function registrationDetails(row){
 const r=row.registration||{},profile=r.profile||{},proof=r.emailVerification||{};
 const proofStates={PENDING:'Aguardando código',VERIFIED:'Verificada; aguardando conclusão do cadastro',CONSUMED:'Verificação utilizada no cadastro',EXPIRED:'Prova expirada',REVOKED:'Prova revogada',NOT_RECORDED:'Sem prova registrada'};
 const deliveryStates={QUEUED:'Na fila',SENDING:'Em envio',ACCEPTED:'Aceita pelo transporte',DEFERRED:'Entrega adiada',DELIVERED:'Entregue ao servidor destinatário',BOUNCED:'Devolvida pelo servidor destinatário',COMPLAINED:'Reclamação registrada',SUPPRESSED:'Envio suprimido',RETRYING:'Nova tentativa agendada',FAILED:'Falha definitiva',EXPIRED:'Expirada',REVOKED:'Revogada'};
 const sources={SELF:'Cadastro institucional',CAPTURE:'Chamada de captação',INVITATION:'Convite administrativo'};
 const fields=[['Solicitante',row.person],['Identidade de acesso',row.email],['Protocolo',r.protocol],['Origem',sources[r.source]],
  ['Situação administrativa',row.status],['Solicitação registrada em',accountDateTime(r.requestedAt)],
  ['Telefone declarado',profile.phone],['Instituição ou organização',profile.organization],['Finalidade declarada',profile.purpose],
  ['Verificação de e-mail',proofStates[proof.state]],['Verificação registrada em',accountDateTime(proof.verifiedAt)],
  ['Validade da prova',accountDateTime(proof.expiresAt)],['Mensagem de verificação',deliveryStates[proof.deliveryState]],
  ['Última falha de envio',accountDateTime(proof.lastFailureAt)],['Cadastro concluído em',accountDateTime(r.completedAt)],
  ['Consentimento registrado em',accountDateTime(r.consentAt)],['Versão dos termos',r.termsVersion],['Versão da privacidade',r.privacyVersion],
  ['Conta vinculada',r.userId],['Decisão registrada em',accountDateTime(r.reviewedAt)],['Responsável pela decisão',r.reviewedBy],['Justificativa da decisão',r.reason]];
 return '<p>Os dados de telefone, organização e finalidade são declarações do solicitante. A aprovação e a concessão de permissões são etapas separadas.</p>'+
  '<div class="n-viewgrid">'+fields.map(([label,value])=>'<div><strong>'+esc(label)+'</strong><span style="overflow-wrap:anywhere">'+esc(value||'Não registrado')+'</span></div>').join('')+'</div>'+
  '<h3>Complementos do cadastro</h3><p>Validade do acompanhamento: '+esc(accountDateTime(r.trackingExpiresAt))+'. Após expirar, um pedido aberto pode ser encerrado com justificativa; isso não aprova o cadastro.</p>'+
  (list(r.complements).map(c=>'<section><p style="white-space:pre-wrap;overflow-wrap:anywhere"><strong>Pedido:</strong> '+esc(c.message)+'</p><p>Solicitado em '+esc(accountDateTime(c.requestedAt))+' por '+esc(c.requestedBy)+'</p>'+
   (c.response?'<p style="white-space:pre-wrap;overflow-wrap:anywhere"><strong>Resposta:</strong> '+esc(c.response)+'</p><p>Respondido em '+esc(accountDateTime(c.respondedAt))+'</p>':'')+
   (c.cancelledAt?'<p>Encerrado em '+esc(accountDateTime(c.cancelledAt))+' por '+esc(c.cancelledBy)+'</p><p style="overflow-wrap:anywhere">Justificativa interna: '+esc(c.cancellationReason)+'</p>':'')+'</section>').join('')||'<p>Nenhum complemento solicitado.</p>')+
  '<p class="n-help">Aceite pelo transporte não comprova recebimento na caixa postal. Códigos e segredos não são disponibilizados nesta consulta.</p>';
}
let registrationOpening=0;
async function peopleLiveAction(target){
 const requestButton=target.closest('[data-request],[data-registration-details]');
 if(!requestButton?.isConnected)return;
 const id=requestButton.dataset.request||requestButton.dataset.registrationDetails;
 if(!REQUESTS.some(item=>String(item.id)===String(id)&&item._real))return;
 const generation=++registrationOpening,snapshot=session,slot=selectedAccountSlot(),requestsPage=document.getElementById('pageRequests');
 // Uma atualização da mesma identidade pode trocar o objeto de sessão durante a consulta.
 const authorized=()=>session?.actor?.id===snapshot?.actor?.id&&['account.read','superadmin.manage'].every(action=>list(session?.capabilities).some(c=>c.context==='INTERNAL'&&c.action===action));
 const active=()=>generation===registrationOpening&&!leaving&&live&&authorized()&&session?.activeContext?.type==='INTERNAL'&&selectedAccountSlot()===slot&&requestsPage?.isConnected&&!requestsPage.hidden&&REQUESTS.some(item=>String(item.id)===String(id)&&item._real);
 if(!active())return;
 let row;
 try{
  const result=await request('/api/identity/registrations');
  if(!active())return;
  row=projectRegistrations(result.items).find(item=>String(item.id)===String(id));
  if(!row)throw Error('Solicitação indisponível. Atualize a lista.');
 }catch(error){if(active())toast(error.message||'Não foi possível consultar a solicitação.');return;}
 if(requestButton.hasAttribute('data-registration-details')){modal('Detalhes do cadastro',registrationDetails(row),null);return;}
 const complementAction=requestButton.dataset.decision;
 if(complementAction==='Complemento'||complementAction==='Encerrar complemento'){
  const cancel=complementAction==='Encerrar complemento';
  if(cancel?row.status!=='Complemento pendente':!row.canRequestComplement){toast('Atualize a solicitação e confira a validade do acompanhamento.');return;}
  const title=cancel?'Encerrar pedido de complemento':'Solicitar complemento cadastral';
  const field=cancel?identityField('Justificativa interna do encerramento','<textarea class="control" name="reason" rows="3" minlength="12" maxlength="500" required></textarea>'):identityField('Mensagem ao solicitante','<textarea class="control" name="message" rows="4" minlength="12" maxlength="2000" required></textarea>');
  identityDialog(title,registrationDetails(row)+'<p>'+(cancel?'O pedido ficará no histórico e o cadastro voltará à análise, sem aprovação automática.':'O solicitante verá esta mensagem pelo link privado, dentro da validade informada. Não inclua informações internas.')+'</p>'+field+identityPassword(),async values=>{
   const value=String(values.get(cancel?'reason':'message')||'').trim();if(value.length<12||value.length>(cancel?500:2000))throw Error('Confira o texto e tente novamente.');
   await identityReauth(values.get('password'));
   if(leaving||session!==snapshot||selectedAccountSlot()!==slot||requestsPage.hidden)throw Error('O contexto mudou. Atualize a solicitação.');
   await request('/api/identity/registrations/'+encodeURIComponent(row.id)+'/complements'+(cancel?'/cancel':''),{method:'POST',body:cancel?{revision:row.revision,reason:value}:{revision:row.revision,message:value}});
   toast(cancel?'Pedido encerrado; cadastro devolvido à análise.':'Complemento solicitado no servidor.');
  },cancel?'Encerrar pedido':'Solicitar complemento');return;
 }
 if(row.status!=='Pendente'){toast('Esta solicitação ainda não permite decisão ou já foi analisada. Atualize a lista.');return;}
 let decision;try{decision=registrationDecision(requestButton.dataset.decision);}catch(e){toast(e.message);return;}
 const title=decision==='APPROVED'?'Aprovar cadastro':'Recusar cadastro';
 identityDialog(title,registrationDetails(row)+accountReasonField()+identityPassword(),async values=>{
  const reason=String(values.get('reason')||'').trim();if(reason.length<8||reason.length>500)throw Error('Informe uma justificativa de 8 a 500 caracteres.');
  await identityReauth(values.get('password'));
  await request('/api/identity/registrations/'+encodeURIComponent(row.id)+'/review',{method:'POST',body:{decision,revision:row.revision,reason}});
  toast('Decisão registrada no servidor.');
 },title);
}

window.adtisPortfolioActionReal=dataset=>{const c=typeof company==='function'?company():null;if(!c?._real)return false;return Boolean(portfolioWorkflowAction({dataset},c));};
window.adtisRefreshPortfolioReal=refreshSelected;
function blockSyntheticWrites(){
 if(section==='overview'||syntheticEventsRegistered)return;
 syntheticEventsRegistered=true;
 document.addEventListener('click',event=>{
  const target=event.target instanceof Element?event.target.closest('button,[data-action],[data-dir],[data-act],[data-ext],[data-modal],[data-complete],[data-resolve-issue],[data-edit-task],[data-doc],[data-report],[data-account-action]'):null;
  if(!target)return;
  if(section==='people')registrationOpening++;
  const action=String(target.dataset.action||target.dataset.act||'');
  let block=false;
  if(section==='analyses')block=Boolean(target.closest('[data-act],#sv,#cc,#bperm,#bacc,#bout'));
  else if(section==='people'){
   block=Boolean(target.closest('[data-request],[data-registration-details],[data-account-action],[data-grants-user],[data-adtis-create-invite],#dialogConfirm,#teamNew,#downloadPeople,#downloadAudit,#teamDelete,#inviteSend,#sendInvite,#makeInvite,[data-team],[data-delete-team],#actGrant,#requestNew,#pgSave'))
    ||/(approve|reject|delete|send|create|edit|change|revoke|permission|grant|state)/i.test(action);
  }
  else if(section==='portfolio'){
   const ext=target.dataset.ext,modal=target.dataset.modal;
   const safeExt=/^(hub|filter-message|filter-portfolio|filter-notifications|alert-severity|toggle-alerts|filter-view)$/;
   const safeModal=/^(undefined|)$/;
   block=Boolean((ext&&!safeExt.test(ext))||(modal&&!safeModal.test(modal))||
     target.hasAttribute('data-complete')||target.hasAttribute('data-resolve-issue')||
     target.hasAttribute('data-edit-task')||target.hasAttribute('data-doc')||target.hasAttribute('data-report')||
     (action&&!/^(go-general|jump-list|refresh|queue-more|extra-filters|reset-filters|clear-filters|page-prev|page-next|class-help|vertical-help|source|show-evaluations|show-reports|go-back|close-modal|filter-message|filter)$/i.test(action)));
  }
  if(!block)return;
  event.preventDefault();event.stopImmediatePropagation();
  if(section==='people'){
   if(target.closest('[data-request],[data-registration-details]')){peopleLiveAction(target);return;}
   if(session){
    if(target.id==='makeInvite'){identityForm();return;}
    if(target.id==='teamNew'){teamDialog(null,'create');return;}
    const tb=target.closest('[data-team],[data-delete-team]');
    if(tb){const id=tb.dataset.team||tb.dataset.deleteTeam,t=TEAMS.find(x=>String(x.id)===String(id)&&x._real);if(t)teamDialog(t,tb.dataset.deleteTeam?'status':'manage');return;}
    const gb=target.closest('[data-grants-user]');
    if(gb){grantManager(USERS.find(x=>String(x.id)===String(gb.dataset.grantsUser)));return;}
   }
  }
  if(section==='portfolio'){
   const c=typeof company==='function'?company():null;
   if(c?._real&&portfolioWorkflowAction(target,c))return;
   if((['new-message','reply-message','edit-project'].includes(target.dataset.ext))||target.dataset.modal==='project'){onPortfolioAction(target);return;}
  }
  const m='Esta ação visual pertence ao protótipo do ZIP. Nenhuma alteração foi gravada. Use somente operações reais disponibilizadas pela API.';
  if(typeof toast==='function')try{toast(m,'warn');return;}catch{}
  window.alert(m);
 },true);
}


function workQueue(companies,snapshot,now=Date.now()){
 const order={OVERDUE:0,UPCOMING:1,LATER:2,NONE:3},severity={HIGH:0,ATTENTION:1,NORMAL:2};
 const analysisTypes=['EVALUATION','TRIAGE','REVIEW','APPROVAL','PUBLICATION','REEVALUATION'];
 const portfolioTypes=['TASK','DOCUMENT','PLAN','MENTORING'];
 const seen=new Set(),rows=[];
 for(const c of list(companies)){
  if(!c?.id)continue;
  for(const p of list(c.pendingItems)){
   if(!p?.id||!p.label)continue;
   const key=JSON.stringify([c.id,p.type,p.id]);if(seen.has(key))continue;seen.add(key);
   const due=p.dueAt?Date.parse(p.dueAt):NaN;
   const deadline=!Number.isFinite(due)?'NONE':due<now?'OVERDUE':due<=now+2*86400000?'UPCOMING':'LATER';
   const href=analysisTypes.includes(p.type)&&analysisCan(snapshot,'evaluation.read',c.id)?'/pages/analises.html#empresa/'+encodeURIComponent(c.id):portfolioTypes.includes(p.type)&&analysisCan(snapshot,'workflow.read',c.id)?'/pages/acompanhamento-360.html#empresa/'+encodeURIComponent('CAD-'+c.id):null;
   rows.push({id:p.id,company:c.name||'Empresa',companyId:c.id,type:p.type,title:p.label,owner:p.responsible||'Não atribuído',ownerId:p.responsibleId||null,dueAt:Number.isFinite(due)?p.dueAt:null,deadline,severity:p.severity||'NORMAL',blocking:p.blocking===true,href});
  }
 }
 return rows.sort((a,b)=>order[a.deadline]-order[b.deadline]||(severity[a.severity]??2)-(severity[b.severity]??2)||Number(b.blocking)-Number(a.blocking)||(a.dueAt?Date.parse(a.dueAt):Infinity)-(b.dueAt?Date.parse(b.dueAt):Infinity)||a.company.localeCompare(b.company,'pt-BR'));
}
function filterWorkQueue(rows,owner,deadline,query,actorId){
 const fold=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR');
 return rows.filter(r=>(owner==='all'||owner==='mine'&&!!actorId&&r.ownerId===actorId||owner==='unassigned'&&!r.ownerId)&&(deadline==='all'||r.deadline===deadline)&&fold([r.company,r.title,r.owner].join(' ')).includes(fold(query).trim()));
}
function workTaskModel(planData,peopleData,now=Date.now()){
 const people=Array.isArray(peopleData?.items)?peopleData.items.filter(x=>x?.id).map(x=>({id:x.id,name:x.name||x.id})):null;
 if(!Array.isArray(planData?.items))return {plans:null,tasks:null,people};
 const owners=new Map(list(people).map(x=>[x.id,x.name])),seen=new Set(),tasks=[];
 for(const p of planData.items){if(!p?.id)continue;for(const t of list(p.tasks)){
  if(!t?.id||seen.has(t.id))continue;seen.add(t.id);
  const due=t.due_at&&Number.isFinite(Date.parse(t.due_at))?t.due_at:null;
  tasks.push({id:t.id,planId:p.id,plan:p.title||'Plano',title:t.title||'Atividade',serverState:t.state,revision:t.revision,ownerId:t.assigned_to,owner:owners.get(t.assigned_to)||t.assigned_to||'Não informado',dueAt:due,overdue:!!due&&['OPEN','DOING','WAITING_EVIDENCE','REVIEW'].includes(t.state)&&Date.parse(due)<now,visibility:t.visibility,requiresEvidence:t.requires_evidence===true,evidenceCount:list(t.evidence).length,description:t.description||''});
 }}
 tasks.sort((a,b)=>Number(b.overdue)-Number(a.overdue)||(a.dueAt?Date.parse(a.dueAt):Infinity)-(b.dueAt?Date.parse(b.dueAt):Infinity)||a.title.localeCompare(b.title,'pt-BR'));
 return {plans:planData.items.filter(p=>p?.id&&p.state==='ACTIVE').map(p=>({id:p.id,title:p.title||'Plano'})),tasks,people};
}
function workTaskCreate(companyId,model,s,input){
 if(!analysisCan(s,'workflow.manage',companyId)||!list(model.plans).some(p=>p.id===input.planId)||!list(model.people).some(p=>p.id===input.assignedTo))throw Error('Selecione plano ativo e responsável autorizado.');
 const title=String(input.title||'').trim(),description=String(input.description||'').trim();
 if(!title||title.length>200||description.length>2000||!['INTERNAL','ENTERPRISE'].includes(input.visibility))throw Error('Confira título, descrição e visibilidade.');
 let dueAt=null;
 if(input.due){const raw=input.due;if(!/^\d{4}-\d{2}-\d{2}$/.test(raw))throw Error('Prazo inválido.');const date=new Date(raw+'T00:00:00Z');if(!Number.isFinite(+date)||date.toISOString().slice(0,10)!==raw)throw Error('Prazo inválido.');dueAt=new Date(raw+'T23:59:59-03:00').toISOString();}
 return {path:'/api/workflow/plans/'+encodeURIComponent(input.planId)+'/tasks',body:{title,description,assignedTo:input.assignedTo,dueAt,visibility:input.visibility,requiresEvidence:input.requiresEvidence===true}};
}
function openWorkTasks(){
 if(document.getElementById('adtis-work-tasks'))return;
 const d=document.createElement('dialog');d.id='adtis-work-tasks';d.setAttribute('aria-label','Tarefas individuais');
 d.style.cssText='width:min(960px,calc(100% - 32px));max-height:85vh;overflow:auto;box-sizing:border-box;border:1px solid #c5d9d0;border-radius:14px;padding:24px;color:#0d2925;background:white;font:15px "Plus Jakarta Sans",system-ui';
 const node=(tag,value)=>{const el=document.createElement(tag);if(value!==undefined)el.textContent=value;return el;};
 const label=(name,el)=>{const l=node('label',name);el.setAttribute('aria-label',name);l.style.cssText='display:grid;gap:6px;min-width:0';el.style.cssText='box-sizing:border-box;width:100%;min-width:0;padding:10px;border:1px solid #b9cec5;border-radius:8px;background:white;color:#0d2925;font:inherit';l.append(el);return l;};
 const option=(el,value,text)=>{const o=node('option',text);o.value=value;el.append(o);};
 const button=(text,fn)=>{const b=node('button',text);b.type='button';b.style.cssText='padding:10px 14px;border:1px solid #b9cec5;border-radius:8px;background:white;color:#14574b;font:inherit;cursor:pointer';b.onclick=fn;return b;};
 const title=node('h2','Tarefas individuais'),intro=node('p','Consulte atividades reais dos planos de uma empresa. A atribuição é registrada na criação, com responsável vinculado, prazo e visibilidade. Contagens não são indicadores de produtividade individual.');
 const company=node('select'),status=node('select'),owner=node('select'),query=node('input');query.type='search';
 for(const [v,t] of [['all','Todas'],['OPEN','Pendentes'],['DOING','Em andamento'],['WAITING_EVIDENCE','Aguardando evidência'],['REVIEW','Em validação'],['DONE','Concluídas'],['CANCELLED','Canceladas'],['overdue','Vencidas']])option(status,v,t);
 for(const [v,t] of [['all','Todos os responsáveis'],['mine','Minhas atividades']])option(owner,v,t);
 const bar=node('div');bar.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,180px),1fr));gap:12px;margin:16px 0';bar.append(label('Empresa',company),label('Situação da atividade',status),label('Responsável da atividade',owner),label('Buscar atividade',query));
 const notice=node('p');notice.setAttribute('role','status');notice.style.color='#14574b';
 const area=node('div'),creation=node('div'),actions=node('div');actions.style.cssText='display:flex;gap:10px;flex-wrap:wrap;justify-content:flex-end;margin-top:16px';
 let companies=[],model=null,generation=0,controller=null,closed=false,busy=false;
 const current=()=>companies.find(c=>c.id===company.value);
 const format=v=>v?new Date(v).toLocaleString('pt-BR',{timeZone:'America/Fortaleza'}):'Sem prazo';
 function render(){
  area.replaceChildren();if(!model)return;
  if(model.tasks===null){area.append(node('p','Atividades indisponíveis ou sem autorização.'));return;}
  const filtered=model.tasks.filter(t=>(status.value==='all'||status.value==='overdue'&&t.overdue||t.serverState===status.value)&&(owner.value==='all'||t.ownerId===session?.actor?.id)&&[t.title,t.plan,t.owner].join(' ').toLocaleLowerCase('pt-BR').includes(query.value.trim().toLocaleLowerCase('pt-BR')));
  notice.textContent=filtered.length+' atividade(s) visível(is) · '+filtered.filter(t=>t.overdue).length+' vencida(s) · '+filtered.filter(t=>t.serverState==='DONE').length+' concluída(s)';
  if(!filtered.length)area.append(node('p','Nenhuma atividade corresponde aos filtros.'));
  for(const t of filtered){
   const row=node('section');row.style.cssText='border-top:1px solid #e1eae6;padding:14px 0;overflow-wrap:anywhere';
   row.append(node('h3',t.title),node('p',[t.plan,taskLabels[t.serverState]||'Situação não informada',t.owner,format(t.dueAt),t.overdue?'Prazo vencido':'',t.visibility==='ENTERPRISE'?'Compartilhada com empresa':'Interna',t.requiresEvidence?'Exige evidência':'',t.evidenceCount+' evidência(s)'].filter(Boolean).join(' · ')));
   if(t.description)row.append(node('p',t.description));
   const c=current(),states=workflowStates('tasks',t.serverState);
   if(c&&analysisCan(session,'workflow.manage',c.id)&&states.length&&Number.isInteger(t.revision)){
    const details=node('details');details.append(node('summary','Alterar situação da atividade'));const form=node('form');form.style.cssText='display:grid;gap:10px;padding:10px 0';
    const next=node('select'),reason=node('textarea'),message=node('p'),save=node('button','Registrar situação');option(next,'','Selecione');for(const s of states)option(next,s,taskLabels[s]||s);next.required=true;reason.required=true;reason.minLength=8;reason.maxLength=2000;message.setAttribute('role','alert');save.type='submit';
    form.append(label('Nova situação',next),label('Justificativa da atividade',reason),message,save);details.append(form);row.append(details);
    form.onsubmit=async e=>{e.preventDefault();if(busy||closed||!form.isConnected)return;try{const change=workflowChange('tasks',t,next.value,reason.value);busy=true;save.disabled=true;company.disabled=true;await request(change.path,{method:'POST',body:change.body});if(!closed)await load();}catch(e){if(form.isConnected)message.textContent=e.message;}finally{busy=false;company.disabled=false;save.disabled=false;}};
   }
   area.append(row);
  }
 }
 function drawCreate(){
  creation.replaceChildren();const c=current();
  if(!c||!model||!analysisCan(session,'workflow.manage',c.id))return;
  if(!model.plans?.length||!model.people?.length){creation.append(node('p','Criação indisponível: é necessário um plano ativo e responsáveis autorizados.'));return;}
  const details=node('details');details.append(node('summary','Criar e atribuir atividade'));const f=node('form');f.style.cssText='display:grid;gap:10px;margin:12px 0;padding:12px;border:1px solid #e1eae6;border-radius:10px';
  const plan=node('select'),person=node('select'),name=node('input'),desc=node('textarea'),due=node('input'),visibility=node('select'),evidence=node('input'),message=node('p'),save=node('button','Criar atividade no servidor');
  option(plan,'','Selecione o plano');for(const p of model.plans)option(plan,p.id,p.title);
  option(person,'','Selecione o responsável');for(const p of model.people)option(person,p.id,p.name);
  plan.required=person.required=name.required=true;name.maxLength=200;desc.maxLength=2000;due.type='date';evidence.type='checkbox';
  option(visibility,'INTERNAL','Interna');option(visibility,'ENTERPRISE','Compartilhada com empresa');
  const check=node('label','Exigir evidência antes da conclusão ');check.append(evidence);message.setAttribute('role','alert');save.type='submit';
  f.append(label('Plano ativo',plan),label('Título da atividade',name),label('Responsável pela atividade',person),label('Descrição da atividade',desc),label('Prazo da atividade (Fortaleza)',due),label('Visibilidade da atividade',visibility),check,message,save);details.append(f);creation.append(details);
  f.onsubmit=async e=>{e.preventDefault();if(busy||closed||!f.isConnected)return;try{const change=workTaskCreate(c.id,model,session,{planId:plan.value,assignedTo:person.value,title:name.value,description:desc.value,due:due.value,visibility:visibility.value,requiresEvidence:evidence.checked});busy=true;save.disabled=true;company.disabled=true;await request(change.path,{method:'POST',body:change.body});if(!closed)await load();}catch(e){if(f.isConnected)message.textContent=e.message;}finally{busy=false;company.disabled=false;save.disabled=false;}};
 }
 async function load(){
  const g=++generation;controller?.abort();const ac=new AbortController();controller=ac;model=null;area.replaceChildren();creation.replaceChildren();
  const c=current();if(!c){notice.textContent='Selecione uma empresa autorizada.';return;}
  notice.textContent='Consultando planos e atividades…';const base='/api/workflow/startups/'+encodeURIComponent(c.id);
  const results=await Promise.allSettled(['plans','people'].map(k=>request(base+'/'+k,{signal:ac.signal})));
  if(closed||g!==generation)return;
  model=workTaskModel(...results.map(x=>x.status==='fulfilled'?x.value:null));if(model.tasks===null)notice.textContent='Não foi possível consultar as atividades.';render();drawCreate();
 }
 actions.append(button('Atualizar',()=>{if(!busy)load();}),button('Fechar',()=>d.close()));
 company.onchange=load;for(const el of [owner,status,query])el.oninput=render;
 const cleanup=()=>{closed=true;generation++;controller?.abort();};
 d.addEventListener('close',()=>{cleanup();window.removeEventListener('pagehide',cleanup);d.remove();document.getElementById('adtis-work-link')?.focus();},{once:true});window.addEventListener('pagehide',cleanup,{once:true});
 d.append(title,intro,bar,notice,creation,area,actions);document.body.append(d);d.showModal();
 request('/api/startups').then(data=>{if(closed)return;companies=list(data.items).filter(c=>analysisCan(session,'workflow.read',c.id));option(company,'','Selecione uma empresa');for(const c of companies)option(company,c.id,c.name||c.id);notice.textContent=companies.length?'Selecione uma empresa autorizada.':'Nenhuma empresa com atividades autorizadas.';}).catch(()=>{if(!closed)notice.textContent='Não foi possível carregar as empresas.';});
}
function openWorkCenter(){
 if(document.getElementById('adtis-work-center'))return;
 const d=document.createElement('dialog');d.id='adtis-work-center';d.setAttribute('aria-labelledby','adtis-work-title');
 d.style.cssText='width:min(960px,calc(100% - 32px));max-height:85vh;box-sizing:border-box;overflow:auto;border:1px solid #c5d9d0;border-radius:14px;padding:24px;color:#0d2925;background:#fff;font:15px "Plus Jakarta Sans",system-ui';
 const title=document.createElement('h2');title.id='adtis-work-title';title.textContent='Central de Trabalho';title.style.margin='0 0 8px';
 const intro=document.createElement('p');intro.textContent='Pendências consolidadas das empresas autorizadas. Cada registro pode representar várias tarefas ou documentos; abra o módulo responsável para executar a atividade.';
 const bar=document.createElement('div');bar.style.cssText='display:flex;flex-wrap:wrap;gap:12px;align-items:end;margin:16px 0';
 const field=(name,el)=>{const label=document.createElement('label');label.textContent=name;el.setAttribute('aria-label',name);label.style.cssText='display:grid;gap:6px;flex:1 1 180px';el.style.cssText='min-width:0;width:100%;box-sizing:border-box;padding:10px;border:1px solid #b9cec5;border-radius:8px;background:white;color:#0d2925;font:inherit';label.append(el);bar.append(label);return el;};
 const select=(name,options)=>{const el=document.createElement('select');for(const [value,label] of options){const option=document.createElement('option');option.value=value;option.textContent=label;el.append(option);}return field(name,el);};
 const query=document.createElement('input');query.type='search';field('Buscar empresa ou pendência',query);
 const owner=select('Responsável',[['mine','Minhas pendências'],['all','Todas as autorizadas'],['unassigned','Sem responsável']]);owner.value='mine';
 const deadline=select('Prazo',[['all','Todos'],['OVERDUE','Vencidos'],['UPCOMING','Próximas 48 horas'],['LATER','Futuros'],['NONE','Sem prazo']]);
 const summary=document.createElement('p');summary.setAttribute('role','status');summary.style.cssText='font-weight:700;color:#14574b;line-height:1.6';
 const body=document.createElement('div');body.style.cssText='border-top:1px solid #e1eae6';
 const footer=document.createElement('p');footer.textContent='Lembretes de prazos: a automação existente gera notificações quando o serviço de prazos está em execução. As regras personalizadas ainda não estão disponíveis.';footer.style.color='#4a625d';
 const buttons=document.createElement('div');buttons.style.cssText='display:flex;gap:12px;flex-wrap:wrap;justify-content:flex-end;margin-top:16px';
 function button(text,fn){const b=document.createElement('button');b.type='button';b.textContent=text;b.style.cssText='padding:10px 16px;border:1px solid #b9cec5;border-radius:8px;background:white;color:#14574b;font:inherit;cursor:pointer';b.onclick=fn;buttons.append(b);return b;}
 let rows=[],loaded=false;
 const render=()=>{
  if(!loaded)return;
  const filtered=filterWorkQueue(rows,owner.value,deadline.value,query.value,session?.actor?.id);
  summary.textContent=filtered.length+' pendência(s) · '+filtered.filter(r=>r.deadline==='OVERDUE').length+' vencida(s) · '+filtered.filter(r=>r.blocking).length+' bloqueante(s)';
  body.replaceChildren();
  if(!filtered.length){const empty=document.createElement('p');empty.textContent='Nenhuma pendência corresponde aos filtros selecionados.';body.append(empty);return;}
  for(const r of filtered){
   const row=document.createElement('section');row.style.cssText='padding:14px 0;border-bottom:1px solid #e1eae6;overflow-wrap:anywhere';
   const h=document.createElement('strong');h.textContent=r.title+' · '+r.company;
   const meta=document.createElement('p');meta.style.cssText='margin:6px 0;color:#4a625d';
   const dueLabels={OVERDUE:'Vencido',UPCOMING:'Próximas 48 horas',LATER:'Prazo futuro',NONE:'Sem prazo'};
   meta.textContent=[r.owner,dueLabels[r.deadline],r.dueAt?new Date(r.dueAt).toLocaleString('pt-BR'):'',r.severity==='HIGH'?'Prioridade alta':'',r.blocking?'Bloqueante':''].filter(Boolean).join(' · ');
   row.append(h,meta);
   if(r.href){const a=document.createElement('a');a.href=r.href;a.textContent='Abrir módulo responsável';a.style.color='#14574b';row.append(a);}body.append(row);
  }
 };
 const refresh=button('Atualizar',async()=>{await load();});
 if(session?.activeContext?.type==='INTERNAL'&&list(session.capabilities).some(c=>c.context==='INTERNAL'&&c.action==='workflow.read'))button('Tarefas individuais',()=>{d.close();openWorkTasks();});
 button('Fechar',()=>d.close());
 async function load(){
  refresh.disabled=true;loaded=false;summary.textContent='Consultando pendências no servidor…';body.replaceChildren();
  try{const data=await request('/api/startups');if(!Array.isArray(data.items))throw Error('Resposta de pendências inválida.');rows=workQueue(data.items,session);loaded=true;render();}
  catch(e){rows=[];summary.textContent='Não foi possível carregar as pendências: '+e.message;}
  finally{refresh.disabled=false;}
 }
 for(const el of [query,owner,deadline])el.addEventListener('input',render);
 d.append(title,intro,bar,summary,body,footer,buttons);document.body.append(d);
 const trigger=document.getElementById('adtis-work-link');d.addEventListener('close',()=>{d.remove();trigger?.focus();},{once:true});d.showModal();load();
}

function internalNotesModel(data){
 if(!Array.isArray(data?.items))return {notes:null,plans:null};
 const seen=new Set(),notes=[];
 for(const p of data.items){if(!p?.id)continue;for(const i of list(p.interactions)){
  if(!i?.id||seen.has(i.id)||i.kind!=='NOTE'||i.visibility!=='INTERNAL'||typeof i.body!=='string')continue;
  seen.add(i.id);notes.push({id:i.id,planId:p.id,plan:p.title||'Plano',body:i.body,authorId:i.actor_id||'Não informado',createdAt:i.created_at||null});
 }}
 notes.sort((a,b)=>(Date.parse(a.createdAt)||0)-(Date.parse(b.createdAt)||0)||String(a.id).localeCompare(String(b.id)));
 return {notes,plans:data.items.filter(p=>p?.id&&p.state==='ACTIVE').map(p=>({id:p.id,title:p.title||'Plano'}))};
}
function internalNoteRequest(companyId,model,s,input){
 const body=typeof input.body==='string'?input.body.trim():'';
 if(!analysisCan(s,'workflow.manage',companyId)||!list(model?.plans).some(p=>p.id===input.planId)||!body||body.length>2000)throw Error('Selecione um plano ativo autorizado e informe um registro de até 2.000 caracteres.');
 return {path:'/api/workflow/plans/'+encodeURIComponent(input.planId)+'/interactions',body:{kind:'NOTE',body,visibility:'INTERNAL'}};
}
function mountInternalNotes(host,companyId,canSend){
 const node=(tag,value)=>{const el=document.createElement(tag);if(value!==undefined)el.textContent=value;return el;};
 const label=(name,el)=>{const l=node('label',name);el.setAttribute('aria-label',name);l.style.cssText='display:grid;gap:6px';el.style.cssText='box-sizing:border-box;width:100%;padding:10px;border:1px solid #b9cec5;border-radius:8px;background:white;color:#0d2925;font:inherit';l.append(el);return l;};
 const heading=node('h3','Registros internos da equipe'),intro=node('p','Registros vinculados aos planos desta empresa, visíveis à equipe interna autorizada. Não são mensagens privadas entre funcionários e não são enviados à empresa.');
 const state=node('p');state.setAttribute('role','status');const history=node('div');history.setAttribute('role','log');history.setAttribute('aria-label','Histórico de registros internos');history.style.cssText='max-height:42vh;overflow:auto;display:grid;gap:10px;overflow-wrap:anywhere';
 const form=node('form');const plan=node('select'),area=node('textarea'),send=node('button','Registrar nota interna'),error=node('p'),refresh=node('button','Atualizar registros');
 form.style.cssText='display:none;gap:10px;margin-top:12px';form.hidden=true;area.required=true;area.maxLength=2000;area.rows=4;plan.required=true;send.type='submit';refresh.type='button';error.setAttribute('role','alert');
 send.style.cssText='justify-self:end;background:#14574b;color:white;border:0;border-radius:8px;padding:10px 16px;font:inherit';
 refresh.style.cssText='padding:10px 14px;border:1px solid #b9cec5;border-radius:8px;background:white;color:#14574b;font:inherit';
 form.append(label('Plano do registro',plan),label('Nota interna',area),error,send);host.append(heading,intro,refresh,state,history,form);
 let stopped=false,generation=0,controller=null,model=null,writing=false,pending=null;
 const showForm=enabled=>{form.hidden=!enabled;form.style.display=enabled?'grid':'none';send.disabled=!enabled;};
 async function load(){
  const g=++generation;controller?.abort();const ac=new AbortController();controller=ac;refresh.disabled=true;send.disabled=true;state.textContent='Consultando registros autorizados…';
  try{
   const result=await request('/api/workflow/startups/'+encodeURIComponent(companyId)+'/plans',{signal:ac.signal});if(stopped||g!==generation)return;
   model=internalNotesModel(result);history.replaceChildren();if(model.notes===null)throw Error('Registros indisponíveis.');
   if(!model.notes.length)history.append(node('p','Nenhum registro interno.'));
   for(const n of model.notes){const row=node('article');row.style.cssText='padding:12px;border:1px solid #e1eae6;border-radius:10px';const text=node('p',n.body);text.style.whiteSpace='pre-wrap';row.append(node('strong',n.plan+' · '+n.authorId),text,node('small',n.createdAt&&Number.isFinite(Date.parse(n.createdAt))?new Date(n.createdAt).toLocaleString('pt-BR',{timeZone:'America/Fortaleza'}):'Data não informada'));history.append(row);}
   const previous=plan.value;plan.replaceChildren();for(const p of model.plans){const o=node('option',p.title);o.value=p.id;plan.append(o);}if(model.plans.some(p=>p.id===previous))plan.value=previous;
   showForm(canSend&&model.plans.length>0);state.textContent=model.notes.length+' registro(s) interno(s) nos planos retornados. Atualização manual.';
  }catch(e){if(!stopped&&g===generation){model=null;history.replaceChildren();showForm(false);state.textContent='Não foi possível consultar registros internos ou o acesso foi revogado.';}}
  finally{if(!stopped&&g===generation)refresh.disabled=false;}
 }
 refresh.onclick=()=>{if(!writing)load();};
 form.onsubmit=async e=>{
  e.preventDefault();if(stopped||writing||!model)return;
  try{
   const change=internalNoteRequest(companyId,model,session,{planId:plan.value,body:area.value}),signature=JSON.stringify(change);
   if(pending?.signature!==signature)pending={signature,key:crypto.randomUUID()};
   writing=true;send.disabled=true;refresh.disabled=true;plan.disabled=true;area.readOnly=true;error.textContent='';
   await request(change.path,{method:'POST',body:change.body,headers:{'Idempotency-Key':pending.key}});pending=null;
   if(!stopped){area.value='';await load();}
  }catch(e){if(!stopped){error.textContent=e.message||'Envio não confirmado.';if([401,403,404].includes(e.status)){history.replaceChildren();model=null;showForm(false);state.textContent='Acesso indisponível.';}}}
  finally{writing=false;if(!stopped){refresh.disabled=false;send.disabled=!model||!canSend||!model.plans?.length;plan.disabled=false;area.readOnly=false;}}
 };
 load();return {stop(){stopped=true;generation++;controller?.abort();send.disabled=true;refresh.disabled=true;}};
}
async function openCompanyCommunication(){
 if(document.getElementById('adtis-company-chat'))return;
 const d=document.createElement('dialog');d.id='adtis-company-chat';d.setAttribute('aria-label','Comunicação empresarial');
 d.style.cssText='width:min(820px,calc(100% - 32px));max-height:88vh;overflow:auto;border:1px solid #c5d9d0;border-radius:14px;padding:24px;background:white;color:#0d2925;font:15px "Plus Jakarta Sans",system-ui;box-sizing:border-box';
 const title=document.createElement('h2');title.textContent='Comunicação empresarial';title.style.margin='0 0 14px';
 const label=document.createElement('label');label.textContent='Empresa';label.style.cssText='display:grid;gap:6px;font-weight:650';
 const select=document.createElement('select');select.setAttribute('aria-label','Empresa');select.style.cssText='padding:10px;width:100%;font:inherit;border:1px solid #b9cec5;border-radius:8px;background:white;color:#0d2925';label.append(select);
 const channelLabel=document.createElement('label');channelLabel.textContent='Canal';channelLabel.style.cssText='display:grid;gap:6px;margin:12px 0;font-weight:650';
 const channel=document.createElement('select');channel.setAttribute('aria-label','Canal');channel.style.cssText=select.style.cssText;
 for(const [value,text] of [['shared','Conversa compartilhada com empresa'],['internal','Registros internos da equipe']]){const o=document.createElement('option');o.value=value;o.textContent=text;channel.append(o);}channelLabel.append(channel);
 const body=document.createElement('div');body.textContent='Consultando empresas autorizadas…';
 const close=document.createElement('button');close.type='button';close.textContent='Fechar';close.style.cssText='margin-top:16px;padding:10px 16px;background:white;color:#14574b;border:1px solid #b9cec5;border-radius:8px;font:inherit;cursor:pointer';close.onclick=()=>d.close();
 let chat=null,closed=false;
 const cleanup=()=>{closed=true;chat?.stop();};
 d.addEventListener('close',()=>{cleanup();window.removeEventListener('pagehide',cleanup);d.remove();document.getElementById('adtis-communication-link')?.focus();},{once:true});
 window.addEventListener('pagehide',cleanup,{once:true});
 d.append(title,label,channelLabel,body,close);document.body.append(d);d.showModal();
 try{
  const [data,mod]=await Promise.all([request('/api/startups'),import('/src/portal/message-sync.js')]);if(closed)return;
  const can=(action,id)=>session?.activeContext?.type==='INTERNAL'&&list(session.capabilities).some(c=>c.context==='INTERNAL'&&c.action===action&&(c.scope?.type==='GLOBAL'||c.scope?.type==='STARTUP'&&c.scope.id===id));
  const companies=list(data.items).filter(c=>can('workflow.read',c.id));const placeholder=document.createElement('option');placeholder.value='';placeholder.textContent='Selecione uma empresa';select.append(placeholder);
  for(const c of companies){const option=document.createElement('option');option.value=c.id;option.textContent=c.name;select.append(option);}
  body.textContent=companies.length?'Selecione uma empresa para abrir a conversa.':'Nenhuma empresa com comunicação autorizada.';
  const openChannel=()=>{chat?.stop();chat=null;body.replaceChildren();const company=companies.find(c=>c.id===select.value);if(!company){body.textContent='Selecione uma empresa para abrir a conversa.';return;}
   if(channel.value==='internal'){chat=mountInternalNotes(body,company.id,can('workflow.manage',company.id));return;}
   const endpoint='/api/workflow/startups/'+encodeURIComponent(company.id)+'/messages';
   chat=mod.mountCompanyChat(body,{read:async signal=>(await request(endpoint,{signal})).items,send:(body,key)=>request(endpoint,{method:'POST',body:{body},headers:{'Idempotency-Key':key}}),canSend:can('workflow.manage',company.id),visible:()=>d.open&&!document.hidden,actorId:session.actor?.id});
  };
  select.onchange=channel.onchange=openChannel;
 }catch(e){if(!closed)body.textContent=e.message||'Comunicação indisponível.';}
}

function institutionalAccess(snapshot,mode,id){
 const action=mode==='agenda'?'workflow.read':'document.read';
 return snapshot?.activeContext?.type==='INTERNAL'&&list(snapshot.capabilities).some(c=>c.context==='INTERNAL'&&c.action===action&&(c.scope?.type==='GLOBAL'||c.scope?.type==='STARTUP'&&c.scope.id===id));
}
function institutionalMonth(value){
 const d=new Date(value);if(!value||!Number.isFinite(+d))return '';
 const parts=new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Fortaleza',year:'numeric',month:'2-digit'}).formatToParts(d);
 return parts.find(p=>p.type==='year').value+'-'+parts.find(p=>p.type==='month').value;
}
function documentEvidenceHistory(items){
 const seen=new Set(),out=[];
 for(const a of list(items)){
  if(!a||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(a.id||'')||typeof a.name!=='string'||seen.has(a.id))continue;
  seen.add(a.id);out.push({id:a.id,name:a.name,created_at:a.created_at&&Number.isFinite(Date.parse(a.created_at))?a.created_at:null});
 }
 return out.sort((a,b)=>(b.created_at?Date.parse(b.created_at):-Infinity)-(a.created_at?Date.parse(a.created_at):-Infinity)||a.id.localeCompare(b.id));
}
function institutionalRecords(mode,data,now=Date.now()){
 const stamp=v=>v&&Number.isFinite(Date.parse(v))?v:null;
 const records=[];
 if(mode==='agenda'){
  for(const p of list(data?.items)){
   for(const m of list(p.meetings)){
    const when=stamp(m.starts_at);if(!m.id||!when)continue;
    records.push({id:'meeting:'+m.id,meetingId:m.id,planId:p.id,revision:m.revision,title:m.title||'Reunião',kind:m.kind==='MENTORING'?'Mentoria':'Reunião',when,end:stamp(m.ends_at),status:m.state,detail:m.mentor_name||'',overdue:m.state==='SCHEDULED'&&Date.parse(when)<now});
   }
   for(const t of list(p.tasks)){
    const when=stamp(t.due_at);if(!t.id||!when)continue;
    records.push({id:'task:'+t.id,title:t.title||'Atividade',kind:'Prazo de atividade',when,status:t.state,detail:t.assigned_to?'Responsável: '+t.assigned_to:'',overdue:p.state==='ACTIVE'&&['OPEN','DOING','WAITING_EVIDENCE','REVIEW'].includes(t.state)&&Date.parse(when)<now});
   }
   for(const g of list(p.goals)){
    const when=stamp(g.due_at);if(!g.id||!when)continue;
    records.push({id:'goal:'+g.id,title:g.title||'Meta',kind:'Prazo de meta',when,status:g.state,detail:'Meta do plano '+(p.title||''),overdue:p.state==='ACTIVE'&&g.state==='ACTIVE'&&Date.parse(when)<now});
   }
   const when=stamp(p.next_evaluation_at);
   if(p.id&&p.state==='ACTIVE'&&when)records.push({id:'plan:'+p.id,title:p.title||'Plano de desenvolvimento',kind:'Reavaliação',when,status:'SCHEDULED',detail:'Próxima avaliação prevista no plano',overdue:Date.parse(when)<now});
  }
 }else{
  for(const d of list(data?.items)){
   if(!d.id)continue;
   const when=stamp(d.due_at);
   records.push({id:d.id,title:d.title||'Documento',kind:'Solicitação documental',when,status:d.state,revision:Number.isInteger(d.revision)?d.revision:null,detail:d.reason||'',documentVersion:d.document_version||1,hasSuccessor:d.has_successor,superseded:d.superseded===true,validityDate:d.validity_date||null,validityStatus:d.validity_status||'UNKNOWN',evidence:documentEvidenceHistory(d.evidence),files:documentEvidenceHistory(d.evidence).map(a=>a.name),overdue:!!when&&['REQUESTED','SENT','REVIEWING','REJECTED','CORRECTION'].includes(d.state)&&Date.parse(when)<now});
  }
 }
 return records.sort((a,b)=>(a.when?Date.parse(a.when):Infinity)-(b.when?Date.parse(b.when):Infinity)||a.title.localeCompare(b.title,'pt-BR'));
}
function filterInstitutionalRecords(records,month,status,query){
 const fold=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR');
 return records.filter(r=>(!month||institutionalMonth(r.when)===month)&&(status==='all'||r.status===status)&&fold([r.title,r.kind,r.detail,...list(r.files)].join(' ')).includes(fold(query).trim()));
}
function agendaCalendar(month,records){
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month||''))return {offset:0,days:[]};
 const first=new Date(month+'-01T00:00:00Z'),next=new Date(first);next.setUTCMonth(next.getUTCMonth()+1);
 const count=Math.round((next-first)/86400000),counts=new Map();
 for(const r of list(records)){if(!r?.when||!Number.isFinite(Date.parse(r.when)))continue;
  const date=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Fortaleza',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(r.when));
  const part=k=>date.find(p=>p.type===k)?.value,key=part('year')+'-'+part('month')+'-'+part('day');
  counts.set(key,(counts.get(key)||0)+1);
 }
 return {offset:first.getUTCDay(),days:Array.from({length:count},(_,i)=>{const day=i+1,key=month+'-'+String(day).padStart(2,'0');return {day,key,count:counts.get(key)||0};})};
}
function agendaText(value,label,min,max){const v=typeof value==='string'?value.trim():'';if(v.length<min||v.length>max)throw Error('Confira '+label+' ('+min+' a '+max+' caracteres).');return v;}
function agendaTime(value){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value))throw Error('Informe data e hora válidas.');
 const d=new Date(value+'-03:00');if(!Number.isFinite(+d)||new Date(+d-10800000).toISOString().slice(0,16)!==value)throw Error('Data ou hora inválida.');return d.toISOString();
}
function agendaCreate(companyId,plans,mentors,s,input){
 if(!analysisCan(s,'workflow.manage',companyId)||!list(plans).some(p=>p.id===input.planId&&p.state==='ACTIVE'))throw Error('Selecione um plano ativo autorizado.');
 if(input.mentorId&&!list(mentors).some(m=>m.id===input.mentorId&&m.active===true))throw Error('Mentor indisponível.');
 const startsAt=agendaTime(input.startsAt),endsAt=agendaTime(input.endsAt);if(endsAt<=startsAt)throw Error('O término deve ser posterior ao início.');
 return {path:'/api/development/plans/'+encodeURIComponent(input.planId)+'/meetings',body:{title:agendaText(input.title,'assunto',1,200),startsAt,endsAt,objectives:agendaText(input.objectives,'objetivos',8,2000),participants:agendaText(input.participants,'participantes',3,2000),...(input.mentorId?{mentorId:input.mentorId}:{})}};
}
function agendaUpdate(companyId,r,s,input){
 if(!analysisCan(s,'workflow.manage',companyId)||!r?.meetingId||r.status!=='SCHEDULED'||!Number.isInteger(r.revision)||r.revision<1||!['COMPLETED','CANCELLED'].includes(input.state))throw Error('Operação indisponível para este compromisso.');
 const completed=input.state==='COMPLETED';
 return {path:'/api/development/meetings/'+encodeURIComponent(r.meetingId)+'/update',body:{state:input.state,revision:r.revision,minutes:agendaText(input.minutes,completed?'ata':'justificativa',8,1500),recommendations:agendaText(input.recommendations,'recomendações',completed?8:0,2000),deliverables:agendaText(input.deliverables,'entregas',completed?3:0,2000)}};
}
function documentCreate(companyId,s,input){
 if(!companyId||!analysisCan(s,'document.read',companyId)||!analysisCan(s,'document.request',companyId))throw Error('Sem autorização para solicitar documentos desta empresa.');
 const title=typeof input.title==='string'?input.title.trim():'',reason=typeof input.reason==='string'?input.reason.trim():'';
 if(!title||title.length>200||reason.length<8||reason.length>2000)throw Error('Informe título e motivo de 8 a 2.000 caracteres.');
 let dueAt=null;
 if(input.due){const raw=input.due;if(typeof raw!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(raw))throw Error('Prazo inválido.');const d=new Date(raw+'T00:00:00Z');if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==raw)throw Error('Prazo inválido.');dueAt=new Date(raw+'T23:59:59-03:00').toISOString();}
 return {path:'/api/workflow/startups/'+encodeURIComponent(companyId)+'/documents',body:{title,reason,dueAt}};
}
function documentOperations(companyId,r,s){
 if(!companyId||!analysisCan(s,'document.read',companyId)||!analysisCan(s,'document.review',companyId)||!r?.id||!Number.isInteger(r.revision)||r.revision<1)return [];
 return workflowStates('documents',r.status);
}
function documentValidityDate(value){
 if(value===''||value==null)return null;
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))throw Error('Informe uma data de validade válida.');
 const d=new Date(value+'T00:00:00Z');
 if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==value||value.slice(0,4)==='0000')throw Error('Informe uma data de validade válida.');
 return value;
}
function canRenew(companyId,r,s){return !!(companyId&&r?.id&&r.status==='APPROVED'&&r.hasSuccessor===false&&Number.isInteger(r.revision)&&r.revision>0&&analysisCan(s,'document.read',companyId)&&analysisCan(s,'document.request',companyId));}
function documentRenew(companyId,r,s,input){if(!canRenew(companyId,r,s))throw Error('Renovação indisponível.');const change=documentCreate(companyId,s,{title:r.title,reason:input.reason,due:input.due});return {path:'/api/workflow/documents/'+encodeURIComponent(r.id)+'/renew',body:{revision:r.revision,reason:change.body.reason,dueAt:change.body.dueAt}};}
function documentDecision(companyId,r,s,input){
 if(!documentOperations(companyId,r,s).includes(input.state))throw Error('Decisão indisponível para este documento.');
 const change=workflowChange('documents',{id:r.id,revision:r.revision,serverState:r.status},input.state,input.reason);
 if(input.state==='APPROVED')change.body.validUntil=documentValidityDate(input.validUntil);
 return change;
}
async function openInstitutionalRecords(){
 if(document.getElementById('adtis-institutional-records'))return;
 const d=document.createElement('dialog');d.id='adtis-institutional-records';d.setAttribute('aria-label','Agenda e Documentos');
 d.style.cssText='width:min(980px,calc(100% - 32px));max-height:86vh;overflow:auto;box-sizing:border-box;border:1px solid #c5d9d0;border-radius:14px;padding:24px;color:#0d2925;background:white;font:15px "Plus Jakarta Sans",system-ui';
 const node=(tag,text)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;return el;};
 const heading=node('h2','Agenda e Documentos');heading.style.margin='0 0 8px';
 const intro=node('p','Consulte os compromissos e as solicitações documentais por empresa. Horários apresentados no fuso de Fortaleza.');
 const bar=node('div');bar.style.cssText='display:flex;flex-wrap:wrap;gap:12px;margin:16px 0;align-items:end';
 const field=(name,el)=>{const l=node('label',name);l.style.cssText='display:grid;gap:5px;flex:1 1 180px;min-width:0';el.setAttribute('aria-label',name);el.style.cssText='width:100%;min-width:0;box-sizing:border-box;padding:10px;border:1px solid #b9cec5;border-radius:8px;background:white;color:#0d2925;font:inherit';l.append(el);bar.append(l);return el;};
 const select=(name)=>field(name,node('select'));
 const opt=(el,value,text)=>{const o=node('option',text);o.value=value;el.append(o);};
 const area=select('Área');opt(area,'agenda','Agenda');opt(area,'documents','Documentos');
 const company=select('Empresa');
 const month=field('Mês',node('input'));month.type='month';month.value=institutionalMonth(Date.now());
 const state=select('Situação');
 const query=field('Pesquisar',node('input'));query.type='search';
 const summary=node('p');summary.setAttribute('role','status');summary.style.cssText='color:#14574b;font-weight:700';
 const calendar=node('div'),editor=node('div');calendar.style.cssText='margin:12px 0';editor.style.cssText='margin:12px 0';
 const body=node('div');body.style.cssText='border-top:1px solid #e1eae6';
 const actions=node('div');actions.style.cssText='display:flex;flex-wrap:wrap;gap:10px;justify-content:flex-end;margin-top:16px';
 const button=(name,fn)=>{const b=node('button',name);b.type='button';b.style.cssText='padding:10px 16px;border:1px solid #b9cec5;border-radius:8px;background:white;color:#14574b;font:inherit;cursor:pointer';b.onclick=fn;actions.append(b);return b;};
 let companies=[],records=[],plans=[],generation=0,loaded=false,closed=false,controller=null,day='',busy=false,documentTrail=[null],nextDocumentCursor=null,searchTimer=null;
 const formField=(name,el)=>{const l=node('label',name);el.setAttribute('aria-label',name);l.style.cssText='display:grid;gap:6px;min-width:0';el.style.cssText='box-sizing:border-box;width:100%;min-width:0;padding:10px;border:1px solid #b9cec5;border-radius:8px;background:white;color:#0d2925;font:inherit';l.append(el);return l;};
 const control=(name,fn)=>{const b=node('button',name);b.type='button';b.style.cssText='padding:9px 12px;border:1px solid #b9cec5;border-radius:8px;color:#14574b;background:white;font:inherit;cursor:pointer';b.onclick=fn;return b;};
 const dayKey=value=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Fortaleza',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(value)).filter(p=>p.type!=='literal').sort((a,b)=>['year','month','day'].indexOf(a.type)-['year','month','day'].indexOf(b.type)).map(p=>p.value).join('-');
 const canManage=()=>area.value==='agenda'&&analysisCan(session,'workflow.manage',company.value);
 function drawCalendar(filtered){
  calendar.replaceChildren();if(area.value!=='agenda'||!month.value)return;
  const cal=agendaCalendar(month.value,filtered);if(!cal.days.length)return;
  const grid=node('div');grid.style.cssText='display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px';
  const header=node('div');header.style.cssText='display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:8px';header.append(node('strong','Calendário mensal'),control('Mostrar mês inteiro',()=>{day='';render();}));calendar.append(header);
  for(const w of ['Dom','Seg','Ter','Qua','Qui','Sex','Sáb']){const t=node('small',w);t.style.textAlign='center';grid.append(t);}
  for(let i=0;i<cal.offset;i++)grid.append(node('span'));
  for(const item of cal.days){const b=control(String(item.day)+(item.count?' · '+item.count:''),()=>{day=day===item.key?'':item.key;render();});b.setAttribute('aria-label',item.key+' — '+item.count+' compromisso(s)');b.setAttribute('aria-pressed',String(day===item.key));b.style.cssText+=';min-height:44px;padding:4px;font-size:13px;overflow-wrap:anywhere;'+(day===item.key?'background:#14574b;color:white':item.count?'background:#e6f3ee':'');grid.append(b);}
  calendar.append(grid,node('p',day?'Dia selecionado: '+day.split('-').reverse().join('/'):'Selecione um dia para filtrar os compromissos.'));
 }
 function meetingEditor(record=null){
  if(!canManage()||busy)return;
  editor.replaceChildren();const g=generation,companyId=company.value,active=()=>!closed&&g===generation&&company.value===companyId&&area.value==='agenda'&&f.isConnected;
  const f=node('form');f.style.cssText='display:grid;gap:10px;padding:16px;border:1px solid #e1eae6;border-radius:10px';const values={};
  const add=(key,name,type='text',options=null)=>{const el=node(options?'select':type==='textarea'?'textarea':'input');if(options)for(const [v,t] of options)opt(el,v,t);else if(type!=='textarea')el.type=type;else el.rows=3;values[key]=el;f.append(formField(name,el));return el;};
  const message=node('p');message.setAttribute('role','alert');let mentors=[];
  f.append(node('h3',record?'Registrar resultado do compromisso':'Agendar compromisso'));
  if(record){
   const choice=add('state','Resultado','select',[['COMPLETED','Realizada'],['CANCELLED','Cancelada']]);add('minutes','Ata ou justificativa','textarea').maxLength=1500;add('recommendations','Recomendações','textarea').maxLength=2000;add('deliverables','Entregas','textarea').maxLength=2000;
   f.append(node('p','A ata da reunião é compartilhada com a empresa. Registre informações internas somente no canal interno da equipe. Para cancelar, informe a justificativa.'));
  }else{
   const activePlans=plans.filter(p=>p.state==='ACTIVE');if(!activePlans.length){editor.append(node('p','Crie um plano ativo antes de agendar.'));return;}
   add('planId','Plano do compromisso','select',activePlans.map(p=>[p.id,p.title||'Plano']));add('title','Assunto do compromisso').maxLength=200;
   add('startsAt','Início do compromisso','datetime-local');add('endsAt','Término do compromisso','datetime-local');
   add('objectives','Objetivos do compromisso','textarea').maxLength=2000;add('participants','Participantes do compromisso','textarea').maxLength=2000;
   const mentor=add('mentorId','Mentor (opcional)','select',[['','Sem mentor — reunião']]);const availability=node('p','Consultando mentores…');f.append(availability);
   const show=()=>{const m=mentors.find(x=>x.id===mentor.value);if(!m){availability.textContent='Reunião sem mentor. O servidor valida as regras do compromisso.';return;}const slots=list(m.slots).map(w=>['','Seg','Ter','Qua','Qui','Sex','Sáb','Dom'][w.weekday]+' '+String(w.start).slice(0,5)+'–'+String(w.end).slice(0,5));availability.textContent='Disponibilidade cadastrada ('+(m.timezone||'fuso não informado')+'): '+(slots.length?slots.join('; '):m.availability||'Sem janelas informadas')+'. Não confirma horário livre; conflitos são verificados no servidor.';};
   mentor.onchange=show;request('/api/development/mentors',{signal:controller?.signal}).then(data=>{if(!active())return;mentors=list(data.items).filter(m=>m.active===true);for(const m of mentors)opt(mentor,m.id,m.name);show();}).catch(()=>{if(active())availability.textContent='Mentores indisponíveis. Ainda é possível agendar reunião sem mentor.';});
   f.append(node('p','Datas no horário de Fortaleza (UTC−3). Não envia convite externo.'));
  }
  const save=node('button',record?'Salvar resultado':'Agendar no servidor');save.type='submit';save.style.cssText='justify-self:start;padding:10px 16px;background:#14574b;color:white;border:0;border-radius:8px;font:inherit';
  f.append(message,save,control('Cancelar edição',()=>{if(!busy)editor.replaceChildren();}));editor.append(f);
  f.onsubmit=async e=>{e.preventDefault();if(busy||!active())return;
   try{const input=Object.fromEntries(Object.entries(values).map(([k,v])=>[k,v.value]));const change=record?agendaUpdate(companyId,record,session,input):agendaCreate(companyId,plans,mentors,session,input);
    busy=true;save.disabled=true;company.disabled=true;area.disabled=true;message.textContent='';await request(change.path,{method:'POST',body:change.body});
    if(active()){if(!record){month.value=institutionalMonth(change.body.startsAt);day='';state.value='all';query.value='';}await load();}
   }catch(e){if(active())message.textContent=e.message+' Confira os dados e atualize se necessário.';}
   finally{busy=false;company.disabled=false;area.disabled=false;save.disabled=false;}
  };
 }

 function documentEditor(record=null,renew=false){
  if(busy||area.value!=='documents')return;
  const companyId=company.value,g=generation,allowed=record?documentOperations(companyId,record,session):[];
  if(renew?!canRenew(companyId,record,session):record?!allowed.length:!analysisCan(session,'document.request',companyId))return;
  editor.replaceChildren();const f=node('form');f.style.cssText='display:grid;gap:10px;padding:16px;border:1px solid #e1eae6;border-radius:10px';
  const active=()=>!closed&&g===generation&&company.value===companyId&&area.value==='documents'&&f.isConnected;
  const values={},add=(key,label,tag,type)=>{const el=node(tag);if(type)el.type=type;values[key]=el;f.append(formField(label,el));return el;};
  f.append(node('h3',renew?'Renovar documento: '+record.title:record?'Analisar documento: '+record.title:'Solicitar documento'));
  if(renew){add('due','Prazo de envio (opcional)','input','date');f.append(node('p','A versão anterior e suas evidências serão preservadas.'));}
  else if(record){const choice=add('state','Decisão documental','select');for(const v of allowed)opt(choice,v,docLabels[v]);if(allowed.includes('APPROVED')){const validity=add('validUntil','Validade do documento (opcional)','input','date');const sync=()=>{validity.disabled=choice.value!=='APPROVED';validity.parentElement.hidden=validity.disabled;if(validity.disabled)validity.value='';};choice.onchange=sync;sync();}}
  else{const title=add('title','Título do documento','input','text');title.required=true;title.maxLength=200;add('due','Prazo de envio (opcional)','input','date');}
  const reason=add('reason',renew?'Motivo da renovação':record?'Justificativa da decisão':'Motivo da solicitação','textarea');reason.required=true;reason.minLength=8;reason.maxLength=2000;reason.rows=3;
  if(allowed.includes('CORRECTION')||allowed.includes('REJECTED'))f.append(node('p','O motivo de devolução ou recusa fica disponível à empresa no Portal.'));
  const message=node('p');message.setAttribute('role','alert');const save=node('button',renew?'Solicitar renovação':record?'Registrar decisão':'Solicitar no servidor');save.type='submit';save.style.cssText='justify-self:start;padding:10px 16px;background:#14574b;color:white;border:0;border-radius:8px;font:inherit';
  f.append(message,save,control('Cancelar edição',()=>{if(!busy){editor.replaceChildren();if(analysisCan(session,'document.request',companyId))editor.append(control('Solicitar documento',()=>documentEditor()));}}));editor.append(f);
  f.onsubmit=async e=>{e.preventDefault();if(busy||!active())return;
   try{const input=Object.fromEntries(Object.entries(values).map(([k,v])=>[k,v.value]));const change=renew?documentRenew(companyId,record,session,input):record?documentDecision(companyId,record,session,input):documentCreate(companyId,session,input);
    busy=true;save.disabled=true;company.disabled=true;area.disabled=true;message.textContent='';await request(change.path,{method:'POST',body:change.body});if(active()){state.value='all';query.value='';await load();}
   }catch(e){if(active())message.textContent=e.message+' Confira os dados e atualize se necessário.';}
   finally{busy=false;save.disabled=false;company.disabled=false;area.disabled=false;}
  };
 }
 const labels={...taskLabels,...goalLabels,SCHEDULED:'Agendada',COMPLETED:'Concluída',CANCELLED:'Cancelada',REQUESTED:'Solicitado',SENT:'Recebido',REVIEWING:'Em análise',APPROVED:'Validado',REJECTED:'Recusado',CORRECTION:'Correção solicitada',UNLINKED:'Desvinculado'};
 const fmt=v=>v?new Date(v).toLocaleString('pt-BR',{timeZone:'America/Fortaleza'}):'Sem prazo';
 function render(){
  if(!loaded)return;
  const monthRecords=area.value==='documents'?records:filterInstitutionalRecords(records,month.value,state.value,query.value);drawCalendar(monthRecords);
  const filtered=day&&area.value==='agenda'?monthRecords.filter(r=>r.when&&dayKey(r.when)===day):monthRecords;
  summary.textContent=filtered.length+' registro(s) · '+filtered.filter(r=>r.overdue).length+' com prazo vencido';
  body.replaceChildren();
  if(!filtered.length)body.append(node('p','Nenhum registro corresponde aos filtros selecionados.'));
  for(const r of filtered){
   const row=node('section');row.style.cssText='padding:14px 0;border-bottom:1px solid #e1eae6;overflow-wrap:anywhere';
   const title=node('strong',r.title);const meta=node('p',[r.kind,labels[r.status]||r.status||'Não informado',fmt(r.when),r.end?'Até '+fmt(r.end):'',r.revision!==null&&r.revision!==undefined?'Revisão '+r.revision:'',r.overdue?'Prazo vencido':''].filter(Boolean).join(' · '));meta.style.cssText='margin:5px 0;color:#4a625d';
   row.append(title,meta);if(r.detail)row.append(node('p',r.detail));
   if(canManage()&&r.meetingId&&r.status==='SCHEDULED'&&Number.isInteger(r.revision))row.append(control('Registrar resultado',()=>meetingEditor(r)));
   if(r.files){row.append(node('p','Versão documental '+r.documentVersion+(r.superseded?' · Substituída':r.hasSuccessor?' · Renovação solicitada':'')));if(r.status==='APPROVED'){const labels={UNKNOWN:'Sem validade informada',VALID:'Válido',EXPIRING:'Próximo do vencimento',EXPIRED:'Vencido'};row.append(node('p','Validade: '+(r.validityDate?r.validityDate.split('-').reverse().join('/')+' · ':'')+(labels[r.validityStatus]||labels.UNKNOWN)));}row.append(node('p',r.files.length?'Arquivos registrados: '+r.files.length:'Nenhum arquivo registrado.'));
    for(const a of list(r.evidence)){const link=node('a',a.name);link.href='/api/files/'+encodeURIComponent(a.id)+'?account='+encodeURIComponent(selectedAccountSlot()||'legacy');link.target='_blank';link.rel='noopener noreferrer';const line=node('p');line.append(link,node('span',a.created_at?' · Enviado em '+fmt(a.created_at):' · Data de envio não informada'));row.append(line);}
    if(documentOperations(company.value,r,session).length)row.append(control('Analisar documento',()=>documentEditor(r)));if(canRenew(company.value,r,session))row.append(control('Renovar documento',()=>documentEditor(r,true)));
   }
   body.append(row);
  }
  if(area.value==='documents'){const nav=node('div');nav.style.cssText='display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:12px 0';if(documentTrail.length>1)nav.append(control('Página anterior',()=>{if(!busy)load(documentTrail.slice(0,-1));}));nav.append(node('span','Página '+documentTrail.length+' · Busca em todo o histórico'));if(nextDocumentCursor)nav.append(control('Próxima página',()=>{if(!busy)load([...documentTrail,nextDocumentCursor]);}));body.append(nav);}
  const link=node('a','Abrir Acompanhamento Empresarial 360°');link.href='/pages/acompanhamento-360.html#empresa/'+encodeURIComponent('CAD-'+company.value);link.style.cssText='display:inline-block;margin-top:12px;color:#14574b';body.append(link);
 }
 async function load(trail=[null]){
  clearTimeout(searchTimer);documentTrail=trail;nextDocumentCursor=null;
  const g=++generation;controller?.abort();controller=null;records=[];plans=[];loaded=false;body.replaceChildren();calendar.replaceChildren();editor.replaceChildren();
  const selected=companies.find(c=>c.id===company.value&&institutionalAccess(session,area.value,c.id));
  if(!selected){summary.textContent=company.options.length>1?'Selecione uma empresa para consultar os registros.':'Nenhuma empresa autorizada nesta área.';return;}
  const mode=area.value,ac=new AbortController();controller=ac;summary.textContent='Consultando registros no servidor…';
  try{
   const params=new URLSearchParams({documentState:state.value,documentQuery:query.value.trim()});const cursor=trail[trail.length-1];if(cursor)params.set('documentCursor',cursor);
   const data=await request('/api/workflow/startups/'+encodeURIComponent(selected.id)+'/'+(mode==='agenda'?'plans':'documents?'+params),{signal:ac.signal});
   if(closed||g!==generation)return;
   if(!Array.isArray(data.items))throw Error('Resposta de registros inválida.');
   nextDocumentCursor=mode==='documents'&&typeof data.nextCursor==='string'?data.nextCursor:null;
   records=institutionalRecords(mode,data);plans=mode==='agenda'?data.items:[];loaded=true;render();if(canManage())editor.append(control('Agendar compromisso',()=>meetingEditor()));if(mode==='documents'&&analysisCan(session,'document.request',selected.id))editor.append(control('Solicitar documento',()=>documentEditor()));
  }catch(e){if(!closed&&g===generation){if(e.code==='INVALID_DOCUMENT_CURSOR'&&trail.length>1){await load();if(!closed&&generation===g+1)summary.textContent+=' · A página anterior não está mais disponível.';}else summary.textContent='Não foi possível consultar os registros: '+e.message;}}
 }
 function configure(){
  const previous=company.value;company.replaceChildren();opt(company,'','Selecione uma empresa');
  for(const c of companies.filter(c=>institutionalAccess(session,area.value,c.id)))opt(company,c.id,c.name||'Empresa');
  if([...company.options].some(o=>o.value===previous))company.value=previous;
  month.disabled=area.value!=='agenda';state.replaceChildren();opt(state,'all','Todas');
  for(const key of area.value==='agenda'?['SCHEDULED','OPEN','DOING','WAITING_EVIDENCE','REVIEW','ACTIVE','DONE','COMPLETED','CANCELLED']:['REQUESTED','SENT','REVIEWING','APPROVED','REJECTED','CORRECTION','UNLINKED'])opt(state,key,labels[key]);
  load();
 }
 button('Atualizar',()=>{if(!busy)load();});button('Fechar',()=>d.close());area.onchange=()=>{day='';configure();};company.onchange=()=>{day='';load();};
 month.addEventListener('input',()=>{day='';render();});query.maxLength=200;state.addEventListener('input',()=>{if(area.value==='documents'){if(!busy)load();}else render();});query.addEventListener('input',()=>{if(area.value!=='documents'){render();return;}clearTimeout(searchTimer);searchTimer=setTimeout(()=>{if(!busy&&!closed)load();},300);});
 const cleanup=()=>{closed=true;clearTimeout(searchTimer);generation++;controller?.abort();};
 d.addEventListener('close',()=>{cleanup();window.removeEventListener('pagehide',cleanup);d.remove();document.getElementById('adtis-institutional-link')?.focus();},{once:true});window.addEventListener('pagehide',cleanup,{once:true});
 d.append(heading,intro,bar,summary,calendar,editor,body,actions);document.body.append(d);d.showModal();summary.textContent='Consultando empresas autorizadas…';
 try{const data=await request('/api/startups');if(closed)return;if(!Array.isArray(data.items))throw Error('Resposta de empresas inválida.');companies=data.items;configure();}
 catch(e){if(!closed)summary.textContent=e.message||'Consulta indisponível.';}
}


function diagnosticSubmissionRows(items){
 return list(items).filter(r=>r?.id).map(r=>{
  const submitted=r.state==='SUBMITTED',answers=[];
  if(submitted&&r.answers&&typeof r.answers==='object'){
   for(const q of list(r.definition?.sections).flatMap(s=>list(s.questions))){
    if(!q?.id||!Object.hasOwn(r.answers,q.id))continue;
    const value=r.answers[q.id];
    if(q.type==='upload'){answers.push({label:q.label,value:'Evidência registrada; consulte a gestão documental autorizada.'});continue;}
    if(value===null||value===undefined)continue;
    answers.push({label:q.label||q.id,value:Array.isArray(value)?value.join(', '):typeof value==='object'?JSON.stringify(value):String(value)});
   }
  }
  return {id:r.id,title:r.definition?.title||'Resposta',status:submitted?r.triage_state||'RECEIVED':'DRAFT',author:r.author_id,publication:r.publication_id,submittedAt:r.submitted_at,linked:r.startup_id||null,revision:r.revision,submitted,answers,detail:submitted?'Resposta enviada':'Rascunho ainda não enviado'};
 });
}
function filterDiagnosticSubmissions(rows,status,query){
 const fold=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR');
 return rows.filter(r=>(status==='all'||r.status===status)&&fold([r.title,r.id,r.author,r.publication,r.linked].join(' ')).includes(fold(query).trim()));
}
function captureTransitions(row,data,s){
 const p=data?.process;
 if(!row?.submitted||!p||p.submission_id!==row.id||!Number.isInteger(p.revision)||p.revision<1||s?.activeContext?.type!=='INTERNAL')return [];
 if(!list(s.capabilities).some(c=>c.action==='captacao.triage'&&c.context==='INTERNAL'&&(c.scope?.type==='GLOBAL'||c.scope?.type==='STARTUP'&&!!row.linked&&c.scope.id===row.linked)))return [];
 return p.stage==='RECEIVED'?['IN_TRIAGE']:p.stage==='IN_TRIAGE'?['COMPLEMENT_REQUIRED','READY_FOR_INTERVIEW']:p.stage==='COMPLEMENT_REQUIRED'&&list(data.supplements).length?['IN_TRIAGE']:p.stage==='INTERVIEW_DONE'?['AWAITING_DECISION']:[];
}
const captureSurveyFields=[
 ['technology','Tecnologia'],['traction','Tração'],['team','Equipe'],['capital','Capital'],
 ['regulatory','Regulatório'],['ip','Propriedade intelectual'],['vertical','Vertical DISEC'],
 ['synergy','Sinergia com âncora'],['susImpact','Impacto no SUS'],['persona','Persona'],
 ['territory','Território'],['intention','Intenção'],['agenda','Agenda'],['decisionMaker','Decisor']
];
const captureDecisionLabels={ADMIT:'Admitir',COMPLEMENT:'Solicitar complementação',DEFER:'Retornar à triagem',REJECT:'Não admitir',REFER:'Encaminhar e encerrar'};
const bookingStates={SCHEDULED:'Agendada',CONFIRMED:'Confirmada',RESCHEDULED:'Reagendada',CANCELLED:'Cancelada',NO_SHOW:'Ausência registrada'};
const bookingActions={confirm:'Confirmar entrevista',reschedule:'Reagendar entrevista',cancel:'Cancelar entrevista',noShow:'Registrar ausência'};
function activeCaptureInterview(row,data){
 const active=list(data.interviews).filter(i=>i?.id&&i.submission_id===row.id&&!i.completed_at&&['SCHEDULED','CONFIRMED'].includes(i.booking_state??'SCHEDULED'));
 return active.length===1?active[0]:null;
}
function captureCapability(s,action,id){
 return s?.activeContext?.type==='INTERNAL'&&list(s.capabilities).some(c=>c.context==='INTERNAL'&&c.action===action&&(c.scope?.type==='GLOBAL'||c.scope?.type==='STARTUP'&&!!id&&c.scope.id===id));
}
function captureAdmissionActions(row,data,s){
 const p=data?.process;
 if(!row?.submitted||!p||p.submission_id!==row.id||!Number.isInteger(p.revision)||p.revision<1||s?.activeContext?.type!=='INTERNAL')return [];
 const triage=captureCapability(s,'captacao.triage',row.linked);
 if(p.stage==='READY_FOR_INTERVIEW'&&triage)return ['schedule'];
 if(p.stage==='INTERVIEW_SCHEDULED'&&triage){
  const interview=activeCaptureInterview(row,data);
  if(interview)return ['complete',...(interview.booking_state==='CONFIRMED'?[]:['confirm']),'reschedule','cancel',...(Date.parse(interview.starts_at)<=Date.now()?['noShow']:[])];
 }
 if(p.stage==='AWAITING_DECISION'&&captureCapability(s,'captacao.decide',row.linked))return ['decision'];
 if(p.stage==='ADMITTED'&&triage&&!row.linked&&Number.isInteger(row.revision)&&row.revision>0)return [
  ...(captureCapability(s,'startup.analysis.create')?['convertNew']:[]),
  ...(list(s.capabilities).some(c=>c.context==='INTERNAL'&&c.action==='startup.read'&&(c.scope?.type==='GLOBAL'||c.scope?.type==='STARTUP'&&!!c.scope.id))?['convertExisting']:[])
 ];
 return [];
}
function captureAdmissionRequest(action,row,data,s,input){
 if(!captureAdmissionActions(row,data,s).includes(action))throw Error('Operação indisponível nesta etapa ou perfil.');
 const p=data.process,base='/api/journey/submissions/'+encodeURIComponent(row.id);
 const required=(v,label,min,max)=>{const x=typeof v==='string'?v.trim():'';if(x.length<min||x.length>max)throw Error('Confira '+label+' ('+min+' a '+max+' caracteres).');return x;};
 const bookingTime=value=>{
  const local=required(value,'data e hora',16,16);
  if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local))throw Error('Data inválida.');
  const time=new Date(local+'-03:00');
  if(!Number.isFinite(time.getTime())||new Date(time.getTime()-10800000).toISOString().slice(0,16)!==local)throw Error('Data inválida.');
  return time.toISOString();
 };
 if(action==='schedule'){
  return {path:base+'/interviews',body:{revision:p.revision,startsAt:bookingTime(input.startsAt),participants:required(input.participants,'participantes',3,2000),agenda:required(input.agenda,'pauta',8,2000)}};
 }
 if(Object.hasOwn(bookingActions,action)){
  const interview=activeCaptureInterview(row,data);
  return {path:base+'/interviews',body:{action,interviewId:interview.id,revision:p.revision,reason:required(input.reason,'justificativa',8,2000),...(action==='reschedule'?{startsAt:bookingTime(input.startsAt)}:{})}};
 }
 if(action==='complete'){
  const interview=activeCaptureInterview(row,data);
  const survey=Object.fromEntries(captureSurveyFields.map(([key,label])=>[key,required(input.survey?.[key],label,1,2000)]));
  const evidence=typeof input.evidence==='string'?input.evidence.trim():'';
  if(evidence.length>2000)throw Error('Referência de evidências muito longa.');
  return {path:'/api/journey/interviews/'+encodeURIComponent(interview.id)+'/complete',body:{revision:p.revision,minutes:required(input.minutes,'ata',8,10000),opinion:required(input.opinion,'parecer',8,2000),survey,evidence}};
 }
 if(action==='decision'){
  if(!Object.hasOwn(captureDecisionLabels,input.outcome))throw Error('Selecione uma decisão.');
  return {path:base+'/decision',body:{revision:p.revision,outcome:input.outcome,reason:required(input.reason,'justificativa',8,2000)}};
 }
 const body={revision:row.revision,reason:required(input.reason,'justificativa',8,2000),grantManager:false};
 if(action==='convertExisting'){
  const id=required(input.startupId,'empresa',36,36);
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)||!captureCapability(s,'startup.read',id)||!captureCapability(s,'captacao.triage',id))throw Error('Empresa fora do escopo autorizado.');
  body.startupId=id;
 }else{
  if(!['CNPJ','CPF'].includes(input.documentType))throw Error('Selecione o tipo de documento.');
  body.startup={name:required(input.name,'nome',1,80),sector:required(input.sector,'setor',1,80),city:required(input.city,'cidade',1,80),documentType:input.documentType,document:required(input.document,'documento',1,30)};
 }
 return {path:'/api/captacao/submissions/'+encodeURIComponent(row.id)+'/convert',body};
}
function openLinkedDiagnosticSubmissions(startupId,submissionIds){
 if(document.getElementById('adtis-linked-diagnostics'))return;
 if(!startupId||!Array.isArray(submissionIds)||!submissionIds.length||!captureCapability(session,'captacao.read',startupId))return;
 const linkedIds=new Set(submissionIds),snapshot=session,slot=selectedAccountSlot();
 const sameSession=()=>!leaving&&session===snapshot&&selectedAccountSlot()===slot&&captureCapability(session,'captacao.read',startupId);
 const d=document.createElement('dialog');d.id='adtis-linked-diagnostics';d.setAttribute('aria-label','Diagnósticos e entrevistas vinculados');
 d.style.cssText='width:min(1000px,calc(100% - 32px));max-height:86vh;overflow:auto;box-sizing:border-box;border:1px solid #c5d9d0;border-radius:14px;padding:24px;color:#0d2925;background:white;font:15px "Plus Jakarta Sans",system-ui';
 const node=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e;};
 const title=node('h2','Diagnósticos e entrevistas vinculados');title.style.margin='0 0 8px';
 const intro=node('p','Consulte as respostas e a jornada de diagnósticos vinculados a esta análise.');
 const bar=node('div');bar.style.cssText='display:flex;flex-wrap:wrap;gap:12px;margin:16px 0';
 const field=(name,el)=>{const l=node('label',name);l.style.cssText='display:grid;gap:6px;flex:1 1 180px;min-width:0';el.setAttribute('aria-label',name);el.style.cssText='width:100%;box-sizing:border-box;min-width:0;padding:10px;border:1px solid #b9cec5;border-radius:8px;color:#0d2925;background:white;font:inherit';l.append(el);bar.append(l);return el;};
 const option=(el,v,label)=>{const o=node('option',label);o.value=v;el.append(o);};
 const state=field('Situação',node('select')),query=field('Pesquisar',node('input'));query.type='search';
 const labels={OPEN:'Aberta',SCHEDULED:'Programada',EXPIRED:'Prazo encerrado',SUSPENDED:'Suspensa',CLOSED:'Encerrada',ARCHIVED:'Arquivada',CATALOG:'Cadastrado',DRAFT:'Rascunho',RECEIVED:'Recebida',INCOMPLETE:'Incompleta',DOCUMENTS:'Documentos pendentes',VERIFYING:'Em verificação',VALIDATED:'Validada',INELIGIBLE:'Inelegível',LINKED:'Vinculada',UNLINKED:'Desvinculada'};
 const summary=node('p');summary.setAttribute('role','status');summary.style.cssText='font-weight:700;color:#14574b';
 const body=node('div');body.style.cssText='border-top:1px solid #e1eae6';
 const footer=node('p','Os registros históricos mantêm as permissões e a rastreabilidade da análise de origem.');footer.style.color='#4a625d';
 const actions=node('div');actions.style.cssText='display:flex;gap:12px;justify-content:flex-end;flex-wrap:wrap';
 const button=(label,fn)=>{const b=node('button',label);b.type='button';b.style.cssText='padding:10px 16px;border:1px solid #b9cec5;border-radius:8px;color:#14574b;background:white;font:inherit;cursor:pointer';b.onclick=fn;actions.append(b);return b;};
 let records=[],generation=0,controller=null,closed=false,loaded=false;
 const processLabels={RECEIVED:'Recebida',IN_TRIAGE:'Em triagem',COMPLEMENT_REQUIRED:'Complementação solicitada',READY_FOR_INTERVIEW:'Pronta para entrevista',INTERVIEW_SCHEDULED:'Entrevista agendada',INTERVIEW_DONE:'Entrevista concluída',AWAITING_DECISION:'Aguardando decisão',ADMITTED:'Admitida',NOT_ADMITTED:'Não admitida',CLOSED:'Encerrada'};
 async function processDetail(r,host,trigger){
  const g=generation;trigger.disabled=true;host.replaceChildren(node('p','Consultando jornada…'));
  const path='/api/journey/submissions/'+encodeURIComponent(r.id);
  const active=()=>!closed&&sameSession()&&generation===g&&host.isConnected;
  try{
   const data=await request(path,{signal:controller?.signal});if(!active())return;
   host.replaceChildren();const p=data.process;
   if(!p){host.append(node('p','Jornada não disponível para esta resposta.'));return;}
   host.append(node('h3','Jornada de captação'),node('p','Etapa atual: '+(processLabels[p.stage]||'Não informada')),node('p','Responsável (ID): '+(p.responsible_id||'Não atribuído')+' · Revisão '+p.revision));
   const events=list(data.events).slice(-10);
   if(events.length){const history=node('details');history.append(node('summary','Últimos eventos da jornada'));for(const e of events)history.append(node('p',[fmt(e.created_at),processLabels[e.next_stage]||e.kind,e.reason].filter(Boolean).join(' · ')));host.append(history);}
   const interviews=list(data.interviews);
   const activeInterview=activeCaptureInterview(r,data);
   if(activeInterview)host.append(node('p','Situação da entrevista: '+(bookingStates[activeInterview.booking_state]||'Agendada')));
   if(interviews.length){const history=node('details');history.append(node('summary','Entrevistas registradas'));for(const i of interviews){const entry=node('section');entry.append(node('p',fmt(i.starts_at)+' · '+(i.completed_at?'Realizada':bookingStates[i.booking_state]||'Agendada')),node('p','Participantes: '+(i.participants||'Não informado')),node('p','Pauta: '+(i.agenda||'Não informada')));if(i.completed_at){entry.append(node('p','Ata: '+(i.minutes||'Não informada')),node('p','Parecer: '+(i.opinion||'Não informado')));for(const [k,label] of captureSurveyFields)if(i.survey?.[k])entry.append(node('p',label+': '+i.survey[k]));if(i.evidence)entry.append(node('p','Referências: '+i.evidence));}history.append(entry);}host.append(history);}
   if(p.decision)host.append(node('p','Decisão registrada: '+(captureDecisionLabels[p.decision]||p.decision)),node('p','Justificativa: '+(p.justification||'Não informada')));
   const available=captureAdmissionActions(r,data,session);
   if(available.length){
    const names={schedule:'Agendar entrevista',complete:'Concluir entrevista',...bookingActions,decision:'Registrar decisão de admissão',convertNew:'Criar cadastro após admissão',convertExisting:'Vincular empresa existente'};
    const form=node('form');form.style.cssText='display:grid;gap:12px;margin:16px 0;padding:16px;border:1px solid #e1eae6;border-radius:10px;min-width:0';
    const action=node('select'),fields=node('div'),message=node('p'),save=node('button','Confirmar operação');
    fields.style.cssText='display:grid;gap:10px';message.setAttribute('role','alert');save.type='submit';save.style.cssText='justify-self:start;padding:10px 16px;background:#14574b;color:white;border:0;border-radius:8px;font:inherit';
    const label=(name,el)=>{const l=node('label',name);el.setAttribute('aria-label',name);l.style.cssText='display:grid;gap:6px';el.style.cssText='box-sizing:border-box;width:100%;padding:10px;border:1px solid #b9cec5;border-radius:8px;color:#0d2925;background:white;font:inherit';l.append(el);return l;};
    for(const key of available)option(action,key,names[key]);form.append(node('h4','Operação da jornada'),label('Operação',action),fields,message,save);host.append(form);
    const controls={};
    const add=(key,name,type='text',min=1,max=2000,options=null,required=true)=>{
     const el=node(options?'select':type==='textarea'?'textarea':'input');el.name=key;el.required=required;
     if(options){option(el,'','Selecione');for(const [value,text] of options)option(el,value,text);}
     else {if(type!=='textarea')el.type=type;else el.rows=3;if(type==='text'||type==='textarea'){el.minLength=min;el.maxLength=max;}}
     controls[key]=el;fields.append(label(name,el));return el;
    };
    const draw=()=>{
     fields.replaceChildren();for(const k of Object.keys(controls))delete controls[k];message.textContent='';const a=action.value;save.textContent=names[a];
     if(a==='schedule'){fields.append(node('p','Horário de Fortaleza (UTC−3). Este registro não envia convite externo.'));add('startsAt','Data e hora','datetime-local');add('participants','Participantes','textarea',3);add('agenda','Pauta','textarea',8);}
     if(Object.hasOwn(bookingActions,a)){
      add('reason','Justificativa da alteração','textarea',8);
      if(a==='reschedule'){fields.append(node('p','Horário de Fortaleza (UTC−3).'));add('startsAt','Nova data e hora','datetime-local');}
     }
     if(a==='complete'){add('minutes','Ata da entrevista','textarea',8,10000);const heading=node('h4','Levantamento DISEC — informações declaradas');fields.append(heading);for(const [key,name] of captureSurveyFields)add('survey.'+key,name,'textarea');add('opinion','Parecer técnico','textarea',8);add('evidence','Referências de evidências (opcional)','textarea',0,2000,null,false);fields.append(node('p','O levantamento não calcula nota nem publica avaliação DISEC.'));}
     if(a==='decision'){add('outcome','Decisão','select',1,2000,Object.entries(captureDecisionLabels));add('reason','Justificativa da decisão','textarea',8);fields.append(node('p','A decisão não cria automaticamente conta, cadastro ou avaliação.'));}
     if(a==='convertNew'){add('name','Nome empresarial','text',1,80);add('sector','Setor','text',1,80);add('city','Cidade','text',1,80);add('documentType','Tipo de documento','select',1,30,[['CNPJ','CNPJ'],['CPF','CPF']]);add('document','Documento','text',1,30);add('reason','Justificativa da vinculação','textarea',8);fields.append(node('p','Cria cadastro e análise pelo fluxo oficial, sem conceder acesso ao respondente. Complete os demais dados no perfil empresarial.'));}
     if(a==='convertExisting'){const select=add('startupId','Empresa existente','select',1,36,[]);add('reason','Justificativa da vinculação','textarea',8);fields.append(node('p','Vincula à empresa selecionada; não concede acesso ao respondente.'));request('/api/startups',{signal:controller?.signal}).then(result=>{if(active()&&select.isConnected)for(const c of list(result.items))if(c?.id&&captureCapability(session,'startup.read',c.id)&&captureCapability(session,'captacao.triage',c.id))option(select,c.id,c.name||c.id);}).catch(()=>{if(active()&&select.isConnected)message.textContent='Não foi possível consultar empresas autorizadas.';});}
    };
    action.onchange=draw;draw();
    form.onsubmit=async e=>{
     e.preventDefault();if(save.disabled||!active())return;
     const a=action.value,input=Object.fromEntries(Object.entries(controls).map(([k,v])=>[k,v.value]));input.survey=Object.fromEntries(captureSurveyFields.map(([k])=>[k,input['survey.'+k]]));
     try{
      const change=captureAdmissionRequest(a,r,data,session,input);save.disabled=true;action.disabled=true;trigger.disabled=true;message.textContent='';
      const result=await request(change.path,{method:'POST',body:change.body});
      if(!active())return;
      if(a.startsWith('convert')){if(!result?.startupId)throw Error('Vinculação não confirmada. Atualize antes de repetir.');r.linked=result.startupId;r.revision=result.revision;r.status='LINKED';}
      await processDetail(r,host,trigger);
     }catch(e){if(active()){message.textContent=e.message+' Atualize a jornada se o registro tiver mudado.';save.disabled=false;action.disabled=false;trigger.disabled=false;}}
    };
   }
   const transitions=captureTransitions(r,data,session);
   if(!transitions.length){if(!available.length)host.append(node('p',r.linked?'Empresa vinculada: '+r.linked:'Nenhuma operação disponível nesta etapa ou perfil.'));return;}
   const f=node('form');f.style.cssText='display:grid;gap:10px;margin:12px 0;max-width:100%';
   const stage=node('select'),reason=node('textarea'),message=node('p'),save=node('button','Registrar etapa no servidor');
   const label=(name,el)=>{const l=node('label',name);el.setAttribute('aria-label',name);l.style.cssText='display:grid;gap:6px';el.style.cssText='box-sizing:border-box;width:100%;padding:10px;border:1px solid #b9cec5;border-radius:8px;color:#0d2925;background:white;font:inherit';l.append(el);return l;};
   stage.required=true;option(stage,'','Selecione a próxima etapa');for(const t of transitions)option(stage,t,processLabels[t]);
   reason.required=true;reason.minLength=8;reason.maxLength=2000;reason.rows=3;message.setAttribute('role','alert');save.type='submit';save.style.cssText='justify-self:start;padding:10px 16px;background:#14574b;color:white;border:0;border-radius:8px;font:inherit';
   f.append(label('Próxima etapa',stage),label('Justificativa da triagem',reason),message,save);host.append(f);
   f.onsubmit=async e=>{
    e.preventDefault();if(save.disabled||!active())return;
    const value=stage.value,why=reason.value.trim();if(!transitions.includes(value)||why.length<8||why.length>2000){message.textContent='Selecione a etapa e informe uma justificativa de 8 a 2.000 caracteres.';return;}
    save.disabled=true;message.textContent='';
    try{await request(path+'/advance',{method:'POST',body:{stage:value,revision:p.revision,reason:why}});if(active())await processDetail(r,host,trigger);}
    catch(e){if(active()){message.textContent='Não foi possível registrar a etapa. Atualize a jornada antes de tentar novamente. '+e.message;save.disabled=false;}}
   };
  }catch(e){if(active())host.replaceChildren(node('p','Jornada indisponível ou sem autorização.'));}
  finally{if(active()){trigger.disabled=false;trigger.textContent='Atualizar jornada';}}
 }
 const fmt=v=>v&&Number.isFinite(Date.parse(v))?new Date(v).toLocaleString('pt-BR',{timeZone:'America/Fortaleza'}):'Não informado';
 function render(){
  if(!loaded)return;
  const filtered=filterDiagnosticSubmissions(records,state.value,query.value);summary.textContent=filtered.length+' registro(s) visível(is)';body.replaceChildren();
  if(!filtered.length){body.append(node('p','Nenhum registro corresponde aos filtros selecionados.'));return;}
  for(const r of filtered){
   const row=node('section');row.style.cssText='padding:15px 0;border-bottom:1px solid #e1eae6;overflow-wrap:anywhere';
   row.append(node('strong',r.title));const meta=node('p',labels[r.status]||r.status||'Não informado');meta.style.cssText='margin:6px 0;color:#4a625d';row.append(meta);
    row.append(node('p','Respondente (ID): '+(r.author||'Não informado')+' · Envio: '+fmt(r.submittedAt)),node('p',r.linked?'Empresa vinculada: '+r.linked:'Sem empresa vinculada'));
    if(r.submitted){const trigger=node('button','Consultar jornada');trigger.type='button';trigger.style.cssText='padding:9px 12px;border:1px solid #b9cec5;border-radius:8px;color:#14574b;background:white;font:inherit';const host=node('div');host.setAttribute('aria-live','polite');trigger.onclick=()=>processDetail(r,host,trigger);row.append(trigger,host);}
    if(r.answers.length){const details=node('details');details.append(node('summary','Consultar respostas enviadas'));for(const answer of r.answers){const question=node('p');question.append(node('strong',answer.label),node('br'),node('span',answer.value));details.append(question);}row.append(details);}
   if(r.detail)row.append(node('p',r.detail));body.append(row);
  }
 }
 async function load(){
  const g=++generation;controller?.abort();records=[];loaded=false;body.replaceChildren();summary.textContent='Consultando registros no servidor…';state.replaceChildren();option(state,'all','Todas');
  if(!sameSession()){summary.textContent='A sessão mudou. Reabra os registros pela análise.';return;}
  const ac=new AbortController();controller=ac;
  try{
   const data=await request('/api/captacao/submissions?startupId='+encodeURIComponent(startupId),{signal:ac.signal});
   if(closed||!sameSession()||g!==generation)return;if(!Array.isArray(data.items))throw Error('Resposta de captação inválida.');
   records=diagnosticSubmissionRows(data.items.filter(item=>item.startup_id===startupId&&linkedIds.has(item.id)));for(const status of [...new Set(records.map(r=>r.status).filter(Boolean))])option(state,status,labels[status]||status);loaded=true;render();
  }catch(e){if(!closed&&sameSession()&&g===generation)summary.textContent='Não foi possível carregar os registros: '+e.message;}
 }
 button('Atualizar',load);button('Fechar',()=>d.close());state.onchange=render;query.oninput=render;
 const cleanup=()=>{closed=true;generation++;controller?.abort();};
 d.addEventListener('close',()=>{cleanup();window.removeEventListener('pagehide',cleanup);d.remove();},{once:true});window.addEventListener('pagehide',cleanup,{once:true});
 d.append(title,intro,bar,summary,body,footer,actions);document.body.append(d);d.showModal();load();
}


function intelligenceAccess(s,action,id){
 return s?.activeContext?.type==='INTERNAL'&&list(s.capabilities).some(c=>c.context==='INTERNAL'&&c.action===action&&(c.scope?.type==='GLOBAL'||c.scope?.type==='STARTUP'&&(!id||c.scope.id===id)));
}
function intelligenceFold(v){return String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLocaleLowerCase('pt-BR');}
function intelligenceRows(items,snapshot,now=Date.now()){
 const rows=[],seen=new Set(),routes=['Converter','Desenvolver','Conectar','Nutrir'];
 const validScore=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=100?v:null;
 for(const s of list(items)){
  if(!s?.id||seen.has(s.id)||!intelligenceAccess(snapshot,'startup.read',s.id))continue;
  seen.add(s.id);
  const canEvaluate=intelligenceAccess(snapshot,'evaluation.read',s.id)||intelligenceAccess(snapshot,'ranking.read',s.id);
  const pub=canEvaluate&&isPublished(s)&&s.disecPublished.evaluationId&&Number.isFinite(Date.parse(s.disecPublished.publishedAt))?s.disecPublished:null;
  const result=pub?.result,route=routes.includes(result?.status)?result.status:null;
  const hasPending=Array.isArray(s.pendingItems),alerts=[],ids=new Set();
  for(const p of list(s.pendingItems)){
   if(!p?.id||ids.has(p.id)||['DONE','COMPLETED','CANCELLED','RESOLVED'].includes(p.status))continue;
   ids.add(p.id);
   const overdue=!!p.dueAt&&Number.isFinite(Date.parse(p.dueAt))&&Date.parse(p.dueAt)<now;
   const blocking=p.blocking===true;
   if(overdue||blocking||p.severity==='HIGH')alerts.push({label:p.label||'Pendência registrada',overdue,blocking,high:p.severity==='HIGH'});
  }
  const overdue=alerts.filter(x=>x.overdue).length,blocking=alerts.filter(x=>x.blocking).length;
  const alertState=alerts.length?'ATTENTION':hasPending?'CLEAR':'UNKNOWN';
  rows.push({id:s.id,name:s.name||'Empresa',vertical:verticalOf(s)||'Não informada',city:typeof s.city==='string'&&s.city.trim()||'Não informado',sector:typeof s.sector==='string'&&s.sector.trim()||'Não informado',score:pub?result.final:null,route,version:pub?.methodVersion??null,publishedAt:pub?.publishedAt??null,current:pub?.currentAnalysis===true,
   maturity:validScore(result?.notes?.maturity),alignment:validScore(result?.notes?.alignment),readiness:validScore(result?.notes?.readiness),alerts,overdue,blocking,alertState,
   candidate:route==='Converter'&&pub?.currentAnalysis===true&&alertState==='CLEAR'});
 }
 return rows.sort((a,b)=>b.overdue-a.overdue||b.blocking-a.blocking||Number(b.candidate)-Number(a.candidate)||a.name.localeCompare(b.name,'pt-BR'));
}
function intelligenceRecommendation(r){
 if(r.score===null||!r.route)return 'Confirmar uma publicação DISEC antes de propor encaminhamento baseado na avaliação.';
 if(!r.current)return 'Revisar a avaliação atual antes de usar a publicação anterior para decisão.';
 if(r.alertState==='ATTENTION')return 'Resolver ou revisar as pendências operacionais antes de formalizar encaminhamento.';
 if(r.alertState!=='CLEAR')return 'Confirmar os dados de pendências antes de recomendar um encaminhamento.';
 return ({Converter:'Avaliar piloto ou negociação direta, confirmando interesse, capacidade e evidências.',Desenvolver:'Avaliar mentoria e plano de desenvolvimento para os pontos identificados.',Conectar:'Avaliar parcerias estratégicas e conexões com organizações alinhadas.',Nutrir:'Acompanhar a evolução do MVP e manter contato proporcional às necessidades.'})[r.route]||'Validar o encaminhamento com a equipe responsável.';
}
function intelligenceFilter(rows,mode,city,sector,query){
 return rows.filter(r=>(mode==='all'||mode==='candidate'&&r.candidate||mode==='attention'&&r.alertState==='ATTENTION'||mode==='unpublished'&&r.score===null)&&(!city||intelligenceFold(r.city)===city)&&(!sector||intelligenceFold(r.sector)===sector)&&intelligenceFold([r.name,r.city,r.sector,r.route].join(' ')).includes(intelligenceFold(query)));
}
function intelligenceSummary(rows){
 const group=key=>{const map=new Map();for(const r of rows){const label=r[key]||'Não informada';const k=intelligenceFold(label);const old=map.get(k);if(old)old.count++;else map.set(k,{key:k,label,count:1});}return [...map.values()].sort((a,b)=>b.count-a.count||a.label.localeCompare(b.label,'pt-BR'));};
 return {total:rows.length,published:rows.filter(r=>r.score!==null).length,candidates:rows.filter(r=>r.candidate).length,attention:rows.filter(r=>r.alertState==='ATTENTION').length,unknown:rows.filter(r=>r.alertState==='UNKNOWN').length,cities:group('city'),sectors:group('sector'),verticals:group('vertical'),routes:group('route')};
}
function intelligenceRelationships(engagement,opportunities){
 const keys=['openTasks','completedTasks','overdueTasks','messages30','interactions30','meetings30','activeOpportunities'];
 const metrics=engagement&&typeof engagement==='object'&&!Array.isArray(engagement)?Object.fromEntries(keys.map(k=>[k,Number.isSafeInteger(engagement[k])&&engagement[k]>=0?engagement[k]:null])):null;
 const seen=new Set(),stages=['IDENTIFIED','CONTACT','NEGOTIATION','WON','LOST'];
 const items=Array.isArray(opportunities?.items)?opportunities.items.filter(o=>{
  if(!o?.id||seen.has(o.id))return false;seen.add(o.id);return true;
 }).map(o=>({id:o.id,title:typeof o.title==='string'&&o.title.trim()||'Oportunidade sem título',partner:typeof o.partner==='string'?o.partner:'',stage:stages.includes(o.stage)?o.stage:null,category:o.category,priority:o.priority,description:typeof o.description==='string'?o.description:'',objective:o.objective||'',nextAction:o.next_action||'',result:o.result||'',ownerId:o.owner_id||'',ownerName:o.owner_name||'',revision:Number.isSafeInteger(o.revision)?o.revision:null,history:list(o.history),dueOn:typeof o.due_on==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(o.due_on)&&Number.isFinite(Date.parse(o.due_on))&&new Date(o.due_on).toISOString().slice(0,10)===o.due_on?o.due_on:null})):null;
 return {metrics,opportunities:items,opportunityMetrics:opportunities?.metrics??null,nextCursor:opportunities?.nextCursor??null,nextOffset:opportunities?.nextOffset??null,offset:opportunities?.offset??0,filteredCount:opportunities?.filteredCount??null};
}
function openIntelligenceCenter(focusCompanyId=null){
 if(document.getElementById('adtis-intelligence-center')||!intelligenceAccess(session,'startup.read'))return;
 const d=document.createElement('dialog');d.id='adtis-intelligence-center';d.setAttribute('aria-labelledby','adtis-intelligence-title');
 d.style.cssText='width:min(1360px,calc(100% - 24px));max-height:92dvh;overflow:auto;box-sizing:border-box;border:1px solid #c5d9d0;border-radius:14px;padding:clamp(12px,2vw,24px);color:#0d2925;background:white;font:15px "Plus Jakarta Sans",system-ui';
 const node=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e;};
 const title=node('h2','Inteligência Empresarial');title.id='adtis-intelligence-title';title.style.margin='0 0 8px';
 const header=node('div');header.style.cssText='display:flex;justify-content:space-between;gap:12px;align-items:flex-start;flex-wrap:wrap';const closeTop=node('button','Fechar');closeTop.type='button';closeTop.setAttribute('aria-label','Fechar radar empresarial');closeTop.style.cssText='font:inherit;border:1px solid #b9cec5;border-radius:8px;padding:8px 12px;background:white;color:#14574b;cursor:pointer';closeTop.onclick=()=>d.close();header.append(title,closeTop);
 const intro=node('p','Radar de apoio à decisão: últimas avaliações publicadas, alertas operacionais e distribuição por município informado. Não é uma nova nota DISEC nem uma previsão de risco.');
 const bar=node('div');bar.style.cssText='display:flex;flex-wrap:wrap;gap:12px;margin:20px 0;align-items:end';
 const field=(name,e)=>{const l=node('label',name);l.style.cssText='display:grid;gap:6px;flex:1 1 180px;min-width:0';e.setAttribute('aria-label',name);e.style.cssText='padding:10px;min-width:0;width:100%;box-sizing:border-box;border:1px solid #b9cec5;border-radius:8px;background:white;color:#0d2925;font:inherit';l.append(e);bar.append(l);return e;};
 const opt=(el,v,label)=>{const o=node('option',label);o.value=v;el.append(o);};
 const mode=field('Visualização',node('select'));for(const [v,label] of [['all','Todas as empresas'],['candidate','Candidatas a oportunidades'],['attention','Alertas operacionais'],['unpublished','Sem resultado publicado acessível']])opt(mode,v,label);
 const city=field('Município',node('select')),sector=field('Setor',node('select')),companyFilter=field('Empresa do radar',node('select')),query=field('Pesquisar',node('input'));query.type='search';
 const summary=node('p');summary.setAttribute('role','status');summary.style.cssText='color:#14574b;font-weight:700;line-height:1.6';
 const territory=node('div');territory.style.cssText='display:grid;gap:8px;margin:12px 0 18px';
 const portfolioStats=node('section');portfolioStats.setAttribute('aria-label','Indicadores da carteira');portfolioStats.tabIndex=-1;portfolioStats.style.cssText='border:1px solid #e1eae6;border-radius:10px;padding:12px;margin:12px 0;background:#f5f9f7;overflow-wrap:anywhere';
 const directory=node('details');directory.style.cssText='border:1px solid #e1eae6;border-radius:10px;padding:12px;margin:12px 0;overflow-wrap:anywhere';directory.append(node('summary','Diretório institucional de parceiros'));const directoryBody=node('div');directory.append(directoryBody);
 const body=node('div');body.style.cssText='border-top:1px solid #e1eae6';
 const note=node('p','Candidata: trilha Converter da análise atual publicada, sem alerta identificado no resumo. A decisão sobre piloto permanece humana. Ausência de alertas não certifica ausência de risco. Compare notas considerando a versão DISEC; os dados são limitados ao retorno autorizado da API.');note.style.cssText='color:#4a625d;line-height:1.5';
 const actions=node('div');actions.style.cssText='display:flex;gap:12px;flex-wrap:wrap;justify-content:flex-end;margin-top:16px';
 function button(label,fn){const b=node('button',label);b.type='button';b.style.cssText='padding:10px 16px;border:1px solid #b9cec5;border-radius:8px;background:white;color:#14574b;font:inherit;cursor:pointer';b.onclick=fn;actions.append(b);}
 let records=[],loaded=false,closed=false,generation=0,controller=null,detailController=null;
 const cancelDetails=()=>{detailController?.abort();detailController=null;};
 const detailLoads=new WeakMap();
 let portfolioGeneration=0,directoryGeneration=0,portfolioFilters={};
  const exportButton=(name,path,params={})=>{const wrap=node('div'),status=node('p');status.setAttribute('role','status');wrap.style.cssText='display:flex;flex-wrap:wrap;gap:8px;align-items:center';for(const format of ['csv','xlsx']){const b=partnerButton(format==='csv'?name:name.replace(/CSV$/,'XLSX'),async()=>{b.disabled=true;status.textContent='Preparando '+format.toUpperCase()+'…';try{const x=await request(path+'?'+new URLSearchParams({...params,format}));const bytes=format==='xlsx'?Uint8Array.from(atob(x.base64),c=>c.charCodeAt(0)):x.csv;const url=URL.createObjectURL(new Blob([bytes],{type:format==='xlsx'?'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':'text/csv;charset=utf-8'}));const a=node('a');a.href=url;a.download=x.filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);status.textContent=x.count+' registro(s) exportado(s).';}catch(err){status.textContent=err.message;}finally{b.disabled=false;}});wrap.append(b);}wrap.append(status);return wrap;};
 const partnerLabels={area:'Área de atuação',sectors:'Setores',verticals:'Verticais',city:'Município',territory:'Território',competencies:'Competências',specialties:'Especialidades',technology:'Capacidade tecnológica',infrastructure:'Infraestrutura',services:'Serviços',interests:'Interesses',availability:'Disponibilidade declarada',evidenceReference:'Referência documental interna'};
 const partnerButton=(name,fn)=>{const b=node('button',name);b.type='button';b.style.cssText='padding:9px 12px;border:1px solid #b9cec5;border-radius:8px;background:white;color:#14574b;font:inherit;cursor:pointer';b.onclick=fn;return b;};
 const partnerField=(f,label,key,value='',type='text')=>{const l=node('label',label),e=node('input');e.name=key;e.type=type;e.value=value;e.setAttribute('aria-label',label);e.style.cssText='display:block;width:100%;min-width:0;box-sizing:border-box;padding:9px;border:1px solid #b9cec5;border-radius:8px;font:inherit';l.style.cssText='display:grid;gap:5px;min-width:0';l.append(e);f.append(l);return e;};
 async function loadDirectory(query='',trail=[null]){
  const gen=++directoryGeneration;directoryBody.replaceChildren(node('p','Consultando diretório…'));
  try{
   const p=new URLSearchParams({query});if(trail.at(-1))p.set('cursor',trail.at(-1));
   const data=await request('/api/workflow/partners?'+p);if(closed||gen!==directoryGeneration)return;
   directoryBody.replaceChildren(node('p','Instituições cadastradas não equivalem a parcerias formalizadas. Contatos privados são restritos à administração.'));
   const toolbar=node('form');toolbar.style.cssText='display:grid;gap:8px;margin:12px 0';const q=partnerField(toolbar,'Buscar parceiro institucional','query',query,'search');q.maxLength=200;const search=partnerButton('Buscar parceiro',()=>{});search.type='submit';toolbar.append(search);toolbar.onsubmit=e=>{e.preventDefault();void loadDirectory(q.value.trim());};directoryBody.append(toolbar,exportButton('Exportar diretório CSV','/api/workflow/intelligence-export',{kind:'DIRECTORY',query}));
   function edit(parent,o={}){
    const f=node('form');f.setAttribute('aria-label',o.id?'Editar instituição':'Cadastrar instituição');f.style.cssText='display:grid;gap:10px;margin:12px 0;padding:12px;border:1px solid #e1eae6;border-radius:8px';parent.append(f);
    partnerField(f,'Nome institucional','name',o.name||'').required=true;partnerField(f,'CNPJ (opcional, numérico ou alfanumérico)','legalId',o.legal_id||'').maxLength=32;partnerField(f,'Categoria institucional','category',o.category||'').required=true;partnerField(f,'Categorias atendidas (separadas por ponto e vírgula)','tags',list(o.tags).join('; '));
    const profile=node('details');profile.append(node('summary','Perfil, serviços e infraestrutura'));for(const [key,label] of Object.entries(partnerLabels))partnerField(profile,label,key,o.profile?.[key]||'').maxLength=2000;f.append(profile);
    partnerField(f,'Contato privado da administração','privateContact',o.private_contact||'').maxLength=2000;
    if(o.id){const l=node('label','Instituição ativa'),check=node('input');check.type='checkbox';check.name='active';check.checked=o.active;l.append(check);f.append(l);partnerField(f,'Justificativa da alteração','reason').required=true;}
    const status=node('p');status.setAttribute('role','alert');const save=partnerButton('Salvar instituição',()=>{});save.type='submit';f.append(status,save);
    f.onsubmit=async e=>{e.preventDefault();save.disabled=true;status.textContent='Salvando…';try{const v=Object.fromEntries(new FormData(f)),profile=Object.fromEntries(Object.keys(partnerLabels).map(k=>[k,v[k]||'']));const payload={name:v.name,legalId:v.legalId,category:v.category,profile,tags:v.tags.split(';').map(x=>x.trim()).filter(Boolean),privateContact:v.privateContact};if(o.id)Object.assign(payload,{revision:o.revision,reason:v.reason,active:f.elements.active.checked});await request('/api/workflow/partners'+(o.id?'/'+encodeURIComponent(o.id):''),{method:'POST',body:payload});await loadDirectory(query);void refreshPortfolio();}catch(err){status.textContent=err.message;save.disabled=false;}};
   }
   if(data.canManage){const holder=node('div');directoryBody.append(partnerButton('Cadastrar parceiro institucional',()=>{if(holder.childElementCount)holder.replaceChildren();else edit(holder);}),holder);}
   for(const p of list(data.items)){const article=node('article');article.style.cssText='border-top:1px solid #e1eae6;padding:10px 0';article.append(node('h4',p.name),node('p',p.category+' · '+(p.active?'Ativa':'Arquivada')+(p.legal_id?' · CNPJ '+p.legal_id:'')),node('p','Categorias atendidas: '+(list(p.tags).join(', ')||'Não informadas')));if(p.legalIdValid===false)article.append(node('p','CNPJ legado inválido. Corrija antes de salvar alterações.'));if(p.possibleDuplicate)article.append(node('p','Possível duplicidade de nome. Confirme a identidade antes de vincular.'));const detail=node('details');detail.append(node('summary','Perfil institucional'));for(const [k,label] of Object.entries(partnerLabels))if(p.profile?.[k])detail.append(node('p',label+': '+p.profile[k]));if(p.private_contact)detail.append(node('p','Contato privado: '+p.private_contact));article.append(detail);if(list(p.history).length){const history=node('details');history.append(node('summary','Histórico institucional'));for(const e of p.history)history.append(node('p',new Date(e.at).toLocaleString('pt-BR')+' · '+e.reason+' · '+e.actor_id));article.append(history);}if(data.canManage){const holder=node('div');article.append(partnerButton('Editar instituição',()=>{if(holder.childElementCount)holder.replaceChildren();else edit(holder,p);}),holder);}directoryBody.append(article);}
   if(!list(data.items).length)directoryBody.append(node('p','Nenhuma instituição encontrada.'));
   const nav=node('div');nav.style.cssText='display:flex;flex-wrap:wrap;gap:8px;align-items:center';if(trail.length>1)nav.append(partnerButton('Instituições anteriores',()=>loadDirectory(query,trail.slice(0,-1))));nav.append(node('span','Página '+trail.length+' · '+data.count+' instituições'));if(data.nextCursor)nav.append(partnerButton('Próximas instituições',()=>loadDirectory(query,[...trail,data.nextCursor])));directoryBody.append(nav);
  }catch(e){if(!closed&&gen===directoryGeneration)directoryBody.replaceChildren(node('p','Diretório indisponível: '+e.message),partnerButton('Tentar novamente',()=>loadDirectory(query)));}
 }
 directory.addEventListener('toggle',()=>{if(directory.open)void loadDirectory();});
 async function refreshPortfolio(restoreFocus=false){
  const pg=++portfolioGeneration;
  portfolioStats.replaceChildren(node('h3','Carteira autorizada'));
  if(!intelligenceAccess(session,'workflow.read')){portfolioStats.append(node('p','Sem autorização para indicadores operacionais.'));return;}
  const loading=node('p','Consultando indicadores…');loading.setAttribute('role','status');portfolioStats.append(loading);
  try{
   const x=await request('/api/workflow/intelligence?'+new URLSearchParams(portfolioFilters),{signal:controller?.signal});
   if(closed||pg!==portfolioGeneration)return;
   const m=x.opportunities||{},s=x.strategic||{},fmt=v=>v==null?'Não calculável':Number(v).toLocaleString('pt-BR',{maximumFractionDigits:2});
   portfolioStats.replaceChildren(node('h3','Carteira autorizada'),node('p','Empresas no escopo operacional: '+fmt(x.companies)+' · Atualização '+new Date(x.asOf).toLocaleString('pt-BR')));
   const filterBox=node('details');filterBox.open=Object.values(portfolioFilters).some(Boolean);filterBox.append(node('summary','Filtros dos indicadores consolidados'),node('p','Filtros de município, setor, vertical, DISEC e TRL delimitam empresas; categoria, responsável, etapa, prioridade e datas filtram registros pela criação. A visão individual do radar mantém filtros próprios.'));
   const filterForm=node('form');filterForm.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(min(170px,100%),1fr));gap:8px;align-items:end;margin:10px 0';
   for(const [k,label,type] of [['city','Município da carteira','text'],['sector','Setor da carteira','text'],['vertical','Vertical declarada (texto exato)','text'],['category','Categoria (código ou texto exato)','text'],['owner','Identificador do responsável','text'],['from','Criado a partir de','date'],['to','Criado até','date']])partnerField(filterForm,label,k,portfolioFilters[k]||'',type);
   for(const [k,label,options] of [['route','Trilha DISEC',['','Converter','Desenvolver','Conectar','Nutrir','UNKNOWN']],['trl','TRL atual',['','1','2','3','4','5','6','7','8','9','UNKNOWN']],['priority','Prioridade dos registros',['','LOW','NORMAL','HIGH']],['stage','Situação dos registros',['','IDENTIFIED','CONTACT','NEGOTIATION','WON','LOST','OPEN','FORMALIZED','RESOLVED','CLOSED']]]){
    const l=node('label',label),e=node('select');e.name=k;e.setAttribute('aria-label',label);e.style.cssText='display:block;width:100%;min-width:0;padding:9px;border:1px solid #b9cec5;border-radius:8px;font:inherit';const names={UNKNOWN:'Não informado',LOW:'Baixa',NORMAL:'Normal',HIGH:'Alta',IDENTIFIED:'Identificada',CONTACT:'Contato',NEGOTIATION:'Negociação',WON:'Ganha',LOST:'Perdida',OPEN:'Em aberto',FORMALIZED:'Formalizada',RESOLVED:'Resolvida',CLOSED:'Encerrada'};for(const v of options)opt(e,v,v?(names[v]||v):'Todos');e.value=portfolioFilters[k]||'';l.append(e);filterForm.append(l);}
   const apply=partnerButton('Aplicar filtros da carteira',()=>{});apply.type='submit';filterForm.append(apply,partnerButton('Limpar filtros da carteira',()=>{portfolioFilters={};void refreshPortfolio(true);}));filterForm.onsubmit=e=>{e.preventDefault();portfolioFilters=Object.fromEntries(new FormData(filterForm));void refreshPortfolio(true);};filterBox.append(filterForm);portfolioStats.append(filterBox);
   const cards=node('dl');cards.className='adtis-intelligence-primary';cards.setAttribute('aria-label','Indicadores prioritários');cards.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(min(124px,100%),1fr));gap:8px;margin:12px 0';
   for(const [label,v] of [['Empresas avaliadas',x.evaluated],['Oportunidades',m.total],['Vencidas',m.overdue],['Necessidades críticas',s.criticalNeeds],['Parcerias formalizadas',s.formalizedPartners],['Conversão',x.conversion==null?null:fmt(x.conversion)+'%']]){const item=node('div');item.style.cssText='border:1px solid #e1eae6;background:white;border-radius:8px;padding:12px;min-width:0';const dt=node('dt',label),dd=node('dd',typeof v==='string'?v:fmt(v));dt.style.cssText='font-size:14px;line-height:1.4;color:#4a625d';dd.style.cssText='font-size:22px;font-weight:700;line-height:1.3;margin:6px 0 0;font-variant-numeric:tabular-nums';item.append(dt,dd);cards.append(item);}
   const secondary=node('details');secondary.append(node('summary','Indicadores detalhados por grupo'));
   for(const [label,metrics] of [['Avaliação',['Sem publicação',x.unpublished,'Publicação sem acesso',x.publicationUnknown,'Converter atual (revisar condições)',x.currentConverter]],['Oportunidades',['Identificadas',m.identified,'Contato',m.contact,'Negociação',m.negotiation,'Ganhas',m.won,'Perdidas',m.lost,'Sem prazo',m.without_deadline,'Sem responsável',m.unassigned,'Prioridade alta',m.high_priority]],['Necessidades e potencialidades',['Necessidades abertas',s.openNeeds,'Necessidades resolvidas',s.resolvedNeeds,'Potencialidades',s.potential]],['Parcerias',['Parcerias potenciais',s.potentialPartners,'Parcerias em negociação',s.negotiatingPartners,'Instituições vinculadas',s.linkedInstitutions,'Diretório: instituições ativas',x.registeredPartners]]]){const section=node('section');section.style.cssText='padding:10px 0;border-top:1px solid #e1eae6';section.append(node('h4',label));const dl=node('dl');dl.style.cssText='display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px 16px;margin:8px 0';for(let i=0;i<metrics.length;i+=2){const dd=node('dd',fmt(metrics[i+1]));dd.style.cssText='margin:0;font-variant-numeric:tabular-nums;font-weight:600';dl.append(node('dt',metrics[i]),dd);}section.append(dl);secondary.append(section);}

   portfolioStats.append(exportButton('Exportar indicadores CSV','/api/workflow/intelligence-export',{kind:'METRICS',...portfolioFilters}));
   portfolioStats.append(cards,secondary,node('p','Conversão entre oportunidades encerradas: '+(x.conversion==null?'Não calculável':fmt(x.conversion)+'%')+' · Média até contato: '+(x.avgContactDays==null?'Não calculável':fmt(x.avgContactDays)+' dias')+' · Média até negociação: '+(x.avgNegotiationDays==null?'Não calculável':fmt(x.avgNegotiationDays)+' dias')+' · Média até ganho: '+(x.avgWonDays==null?'Não calculável':fmt(x.avgWonDays)+' dias')));
   if(Array.isArray(x.monthly)){const details=node('details');details.append(node('summary','Evolução mensal — últimos 12 meses'));const max=Math.max(1,...x.monthly.map(m=>Math.max(m.created,m.won)));for(const m of x.monthly){const line=node('div');line.style.cssText='display:grid;gap:4px;margin:8px 0';line.append(node('span',m.month+' · '+m.created+' abertas · '+m.won+' ganhas'));for(const [value,color] of [[m.created,'#14574b'],[m.won,'#7fd4bd']]){const bar=node('div');bar.style.cssText='height:7px;border-radius:4px;background:'+color+';width:'+(100*value/max)+'%';line.append(bar);}details.append(line);}portfolioStats.append(details);}
   for(const [label,values] of [['Municípios',x.cities],['Setores',x.sectors],['Verticais declaradas',x.verticals],['Trilhas DISEC',x.routes],['TRL vigente',x.trl],['Categorias de oportunidade',m.categories],['Prioridades de oportunidade',m.priorities],['Categorias de necessidade',x.needCategories]]){const details=node('details');details.append(node('summary',label));for(const [k,v] of Object.entries(values||{}).sort((a,b)=>b[1]-a[1]))details.append(node('p',(k==='UNKNOWN'?'Não informado / sem acesso':k)+' · '+fmt(v)));portfolioStats.append(details);}
   if(x.previousPeriod)portfolioStats.append(node('p','Período anterior de igual duração: '+x.previousPeriod.from+' a '+x.previousPeriod.to+' · '+fmt(x.previousPeriod.opportunities)+' oportunidades · '+fmt(x.previousPeriod.strategic)+' registros estratégicos.'));
   portfolioStats.append(node('p','Conversão = ganhas ÷ (ganhas + perdidas). Tempos médios usam a primeira transição registrada e excluem registros sem data de transição. A série usa a coorte de registros filtrada, limitada aos 12 meses terminados no período selecionado ou mês atual. Instituições ativas são o total global do diretório, não das empresas filtradas. Converter atual não confirma candidatura a piloto.'));
   if(restoreFocus)portfolioStats.focus({preventScroll:true});
  }catch(e){if(!closed&&pg===portfolioGeneration)portfolioStats.replaceChildren(node('h3','Carteira autorizada'),node('p','Indicadores indisponíveis: '+e.message),partnerButton('Limpar filtros da carteira',()=>{portfolioFilters={};void refreshPortfolio();}));}
 }
 async function loadRelationships(r,host,trigger,filters={},oppTrail=[null],strategicFilters={},strategyTrail=[null]){
  if(!intelligenceAccess(session,'workflow.read',r.id))return;
  cancelDetails();const ac=new AbortController();detailController=ac;detailLoads.set(host,ac);
  trigger.disabled=true;host.replaceChildren(node('p','Consultando relacionamento empresarial…'));
  const base='/api/workflow/startups/'+encodeURIComponent(r.id);
  try{
   const params=new URLSearchParams(filters),sp=new URLSearchParams(strategicFilters);if(oppTrail.at(-1))params.set('cursor',oppTrail.at(-1));if(strategyTrail.at(-1))sp.set('cursor',strategyTrail.at(-1));const results=await Promise.allSettled([...['engagement','opportunities?'+params,'intelligence?'+sp].map(k=>request(base+'/'+k,{signal:ac.signal})),intelligenceAccess(session,'document.read',r.id)?request(base+'/documents?documentState=APPROVED',{signal:ac.signal}):Promise.resolve(null),intelligenceAccess(session,'workflow.manage',r.id)?request(base+'/intelligence-owners',{signal:ac.signal}):Promise.resolve(null),request(base+'/insights',{signal:ac.signal})]);
   if(closed||ac.signal.aborted||!host.isConnected)return;
   const data=intelligenceRelationships(...results.map(x=>x.status==='fulfilled'?x.value:null));const strategy=results[2].status==='fulfilled'?results[2].value:null;const documents=results[3]?.status==='fulfilled'?list(results[3].value?.items):[];const owners=results[4]?.status==='fulfilled'?list(results[4].value?.items):[];const insights=results[5]?.status==='fulfilled'?results[5].value:null;
   host.replaceChildren();
   const labels={openTasks:'Tarefas abertas',completedTasks:'Tarefas concluídas',overdueTasks:'Tarefas vencidas',messages30:'Mensagens registradas (30 dias)',interactions30:'Interações registradas (30 dias)',meetings30:'Reuniões concluídas registradas (30 dias)',activeOpportunities:'Oportunidades ativas'};
   host.append(node('h4','Engajamento registrado'));
   if(data.metrics){const dl=node('dl');dl.style.cssText='display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px 16px;margin:8px 0 14px';for(const [key,label] of Object.entries(labels)){const dt=node('dt',label),dd=node('dd',data.metrics[key]===null?'Não informado':String(data.metrics[key]));dd.style.margin='0';dl.append(dt,dd);}host.append(dl);}
   else host.append(node('p','Indicadores indisponíveis ou sem autorização.'));
   host.append(node('h4','Oportunidades registradas'));
   const stages={IDENTIFIED:'Identificada',CONTACT:'Contato',NEGOTIATION:'Negociação',WON:'Concluída com sucesso',LOST:'Encerrada sem sucesso'};
   const categories={UNCLASSIFIED:'Não classificada',PILOT:'Piloto',PARTNERSHIP:'Parceria',FUNDING:'Captação de recursos',MARKET:'Mercado',TECHNICAL_SUPPORT:'Apoio técnico',OTHER:'Outra'};
   const priorities={LOW:'Baixa',NORMAL:'Normal',HIGH:'Alta'};
   const canManage=intelligenceAccess(session,'workflow.manage',r.id);
   const ownerChoices=Object.fromEntries(owners.map(o=>[o.id,o.name]));
   const btn=(label,fn)=>{const b=node('button',label);b.type='button';b.style.cssText='padding:9px 12px;border:1px solid #b9cec5;border-radius:8px;background:white;color:#14574b;font:inherit;cursor:pointer';b.onclick=fn;return b;};
   const group=()=>{const g=node('div');g.style.cssText='display:flex;flex-wrap:wrap;align-items:end;gap:8px;margin:10px 0';return g;};
   const field=(parent,label,key,choices,value='',type='text',max=200)=>{const l=node('label',label);l.style.cssText='display:grid;gap:4px;flex:1 1 150px;min-width:0';const e=node(choices?'select':'input');e.name=key;e.setAttribute('aria-label',label);if(choices){for(const [v,t] of Object.entries(choices))opt(e,v,t);}else{e.type=type;e.maxLength=max;}e.value=value;e.style.cssText='min-width:0;width:100%;box-sizing:border-box;padding:9px;border:1px solid #b9cec5;border-radius:8px;background:white;color:#0d2925;font:inherit';l.append(e);parent.append(l);return e;};
   const form=(name,parent)=>{const f=node('form');f.setAttribute('aria-label',name);f.style.cssText='display:grid;gap:8px;border:1px solid #e1eae6;border-radius:8px;padding:12px;margin:10px 0';parent.append(f);return f;};
   const submit=(f,label,action)=>{const status=node('p');status.setAttribute('role','alert');const b=btn(label,()=>{});b.type='submit';f.append(status,b);f.onsubmit=async e=>{e.preventDefault();b.disabled=true;status.textContent='Salvando…';try{await action(Object.fromEntries(new FormData(f)));if(!closed&&host.isConnected){await loadRelationships(r,host,trigger,{});void refreshPortfolio();}}catch(err){status.textContent=err.message;b.disabled=false;}};};
   if(data.opportunityMetrics){const m=data.opportunityMetrics;host.append(node('p','Total '+m.total+' · Identificadas '+m.identified+' · Contato '+m.contact+' · Negociação '+m.negotiation+' · Ganhas '+m.won+' · Perdidas '+m.lost+' · Vencidas '+m.overdue+' · Prioridade alta '+m.highPriority+' · Sem prazo '+m.withoutDeadline));}
   if(data.opportunities!==null){
    const toolbar=group();const q=field(toolbar,'Buscar oportunidades','query',null,filters.query||'','search');
    const st=field(toolbar,'Etapa da oportunidade','stage',{'':'Todas',...stages},filters.stage||'');
    const cat=field(toolbar,'Categoria da oportunidade','category',{'':'Todas',...categories},filters.category||'');
    const pr=field(toolbar,'Prioridade da oportunidade','priority',{'':'Todas',...priorities},filters.priority||'');
    toolbar.append(btn('Filtrar oportunidades',()=>loadRelationships(r,host,trigger,{query:q.value,stage:st.value,category:cat.value,priority:pr.value},[null],strategicFilters,strategyTrail)));host.append(toolbar,exportButton('Exportar oportunidades CSV',base+'/intelligence-export',{kind:'OPPORTUNITIES',query:filters.query||'',stage:filters.stage||'',category:filters.category||'',priority:filters.priority||''}));
    if(canManage){const editor=node('div');host.append(btn('Registrar oportunidade',()=>{if(editor.childElementCount){editor.replaceChildren();return;}const f=form('Nova oportunidade',editor),fields=group();f.append(fields);field(fields,'Título','title',null,'','text',180).required=true;field(fields,'Parceiro','partner',null,'','text',140);field(fields,'Categoria','category',categories,'UNCLASSIFIED');field(fields,'Prioridade','priority',priorities,'NORMAL');field(fields,'Prazo','dueOn',null,'','date');field(fields,'Responsável','ownerId',{'':'Eu (criador)',...ownerChoices},'');field(fields,'Objetivo','objective',null,'','text',2000);field(fields,'Próxima ação','nextAction',null,'','text',2000);const label=node('label','Descrição');const desc=node('textarea');desc.name='description';desc.maxLength=2000;desc.style.cssText='display:block;width:100%;box-sizing:border-box;min-height:72px';label.append(desc);f.append(label);submit(f,'Salvar oportunidade',body=>request(base+'/opportunities',{method:'POST',body}));}));host.append(editor);}
   }
   if(data.opportunities===null)host.append(node('p','Oportunidades indisponíveis ou sem autorização.'));
   else if(!data.opportunities.length)host.append(node('p','Nenhuma oportunidade registrada para estes filtros.'));
   else for(const o of data.opportunities){const a=node('article');a.style.cssText='border-top:1px solid #e1eae6;padding:12px 0;overflow-wrap:anywhere';a.append(node('h5',o.title),node('p',[stages[o.stage]||'Etapa não informada',categories[o.category]||'Não classificada',priorities[o.priority]?'Prioridade '+priorities[o.priority]:'',o.partner,o.dueOn?'Prazo '+o.dueOn.split('-').reverse().join('/'):'Sem prazo'].filter(Boolean).join(' · ')));a.append(node('p','Responsável: '+(o.ownerName||'Não atribuído')));if(o.description)a.append(node('p',o.description));if(o.nextAction)a.append(node('p','Próxima ação: '+o.nextAction));if(o.objective)a.append(node('p','Objetivo: '+o.objective));if(o.result)a.append(node('p','Resultado: '+o.result));for(const e of o.history)a.append(node('p',(stages[e.before]||e.before)+' → '+(stages[e.after]||e.after)+' · '+e.reason+' · '+(e.at?new Date(e.at).toLocaleString('pt-BR'):'Data não informada')));
    if(canManage&&o.revision&&o.stage&&!['WON','LOST'].includes(o.stage)){const editor=node('div');a.append(btn('Alterar etapa',()=>{if(editor.childElementCount){editor.replaceChildren();return;}const f=form('Alteração da etapa',editor);const options=Object.fromEntries(Object.entries(stages).filter(([v])=>v!==o.stage));field(f,'Nova etapa','stage',options,Object.keys(options)[0]);field(f,'Justificativa','reason',null,'','text',1000).required=true;submit(f,'Salvar etapa',body=>request(base+'/opportunities/'+encodeURIComponent(o.id)+'/state',{method:'POST',body:{...body,revision:o.revision}}));}),editor);}
    if(canManage&&o.revision&&o.stage&&!['WON','LOST'].includes(o.stage)){const editor=node('div');a.append(btn('Editar oportunidade',()=>{if(editor.childElementCount){editor.replaceChildren();return;}const f=form('Editar detalhes',editor);field(f,'Título','title',null,o.title,'text',180);field(f,'Parceiro','partner',null,o.partner,'text',140);field(f,'Categoria','category',categories,o.category||'UNCLASSIFIED');field(f,'Prioridade','priority',priorities,o.priority||'NORMAL');field(f,'Prazo','dueOn',null,o.dueOn||'','date');field(f,'Responsável','ownerId',{'':'Não atribuído',...ownerChoices},Object.hasOwn(ownerChoices,o.ownerId)?o.ownerId:'');field(f,'Descrição','description',null,o.description,'text',2000);field(f,'Objetivo','objective',null,o.objective,'text',2000);field(f,'Próxima ação','nextAction',null,o.nextAction,'text',2000);field(f,'Resultado','result',null,o.result,'text',2000);field(f,'Motivo da edição','reason',null,'','text',1000).required=true;submit(f,'Salvar detalhes',body=>request(base+'/opportunities/'+encodeURIComponent(o.id)+'/details',{method:'POST',body:{...body,revision:o.revision}}));}),editor);}
    const refHolder=node('div'),refPath=base+'/opportunities/'+encodeURIComponent(o.id)+'/references';
    a.append(btn('Vínculos e evidências',async()=>{if(refHolder.childElementCount){refHolder.replaceChildren();return;}
      const loading=node('p','Consultando vínculos autorizados…');loading.setAttribute('role','status');refHolder.append(loading);
      try{const refs=await request(refPath);if(!loading.isConnected)return;refHolder.replaceChildren();
        const labels={INSTITUTION:'Instituição',DOCUMENT:'Documento',REFERRAL:'Encaminhamento'};
        refHolder.append(node('h6','Vínculos e evidências da oportunidade'));
        if(!refs.links.length)refHolder.append(node('p','Nenhum vínculo disponível.'));
        for(const l of refs.links){const row=node('div');row.append(node('p',labels[l.kind]+' · '+l.title+' · '+(!l.active?'Desvinculado':l.valid?'Ativo':'Revisão necessária')+' — '+l.link_reason));if(l.unlink_reason)row.append(node('p','Desvinculação: '+l.unlink_reason));
          if(canManage&&l.active){const edit=node('div');row.append(btn('Desvincular '+l.title,()=>{if(edit.childElementCount){edit.replaceChildren();return;}const f=form('Justificar desvinculação',edit);field(f,'Justificativa','reason',null,'','text',1000).required=true;submit(f,'Confirmar desvinculação',body=>request(refPath,{method:'POST',body:{kind:l.kind,referenceId:l.referenceId,action:'UNLINK',revision:refs.revision,reason:body.reason}}));}),edit);}refHolder.append(row);}
        if(refs.strategicRecords.length){refHolder.append(node('h6','Registros estratégicos relacionados'));for(const l of refs.strategicRecords)refHolder.append(node('p',l.title+' · '+l.kind+' · '+l.state));}
        if(canManage){const f=form('Adicionar vínculo',refHolder),allowed=refs.canReadDocuments?labels:{INSTITUTION:labels.INSTITUTION,REFERRAL:labels.REFERRAL};
          const kind=field(f,'Tipo de referência','kind',allowed,'INSTITUTION'),q=field(f,'Pesquisar referência','query',null,'','search',200),choice=field(f,'Referência','referenceId',{'':'Consulte as referências'},'');choice.required=true;choice.disabled=true;
          const status=node('p');status.setAttribute('role','status');let epoch=0;const reset=()=>{epoch++;choice.replaceChildren(new Option('Consulte as referências',''));choice.disabled=true;};kind.addEventListener('change',reset);q.addEventListener('input',reset);
          f.append(btn('Consultar referências',async()=>{const ticket=++epoch;choice.disabled=true;status.textContent='Consultando…';try{const v=await request(refPath+'?kind='+encodeURIComponent(kind.value)+'&query='+encodeURIComponent(q.value));if(ticket!==epoch||!choice.isConnected)return;choice.replaceChildren(new Option('Selecione',''),...v.choices.slice(0,50).map(x=>new Option(x.title,x.id)));choice.disabled=!v.choices.length;status.textContent=v.moreChoices?'Há mais resultados. Refine a pesquisa.':v.choices.length+' referência(s).';}catch(e){if(ticket===epoch)status.textContent=e.message;}}),status);
          field(f,'Justificativa do vínculo','reason',null,'','text',1000).required=true;submit(f,'Salvar vínculo',body=>{if(!body.referenceId)throw Error('Selecione uma referência.');return request(refPath,{method:'POST',body:{kind:body.kind,referenceId:body.referenceId,action:'LINK',revision:refs.revision,reason:body.reason}});});}
      }catch(e){if(loading.isConnected)loading.textContent='Não foi possível consultar os vínculos: '+e.message;}}),refHolder);
    host.append(a);}
   if(data.opportunities!==null){const nav=group();if(oppTrail.length>1)nav.append(btn('Página anterior',()=>loadRelationships(r,host,trigger,filters,oppTrail.slice(0,-1),strategicFilters,strategyTrail)));nav.append(node('span','Página '+oppTrail.length+' · '+(data.filteredCount??data.opportunities.length)+' resultado(s)'));if(data.nextCursor)nav.append(btn('Próxima página',()=>loadRelationships(r,host,trigger,filters,[...oppTrail,data.nextCursor],strategicFilters,strategyTrail)));host.append(nav);}
   host.append(node('h4','Necessidades, potencialidades, parcerias e TRL'));
   if(!strategy||!Array.isArray(strategy.items))host.append(node('p','Registros estratégicos indisponíveis ou sem autorização.'));
   else{
    const kinds={NEED:'Necessidade',POTENTIAL:'Potencialidade',PARTNER:'Parceria',TRL:'TRL'};
    const states={OPEN:'Em aberto / potencial',CONTACT:'Contato',NEGOTIATION:'Negociação',FORMALIZED:'Formalizada',RESOLVED:'Resolvida',CLOSED:'Encerrada'};
    const assessments={DECLARED:'Declarada',ANALYZED:'Analisada',VALIDATED:'Validada com evidência'};
    if(strategy.declaredNeed)host.append(node('p','Necessidade declarada no cadastro (não validada): '+strategy.declaredNeed));
    const strategyBar=group(),sq=field(strategyBar,'Buscar registros estratégicos','query',null,strategicFilters.query||'','search'),sk=field(strategyBar,'Tipo de registro','kind',{'':'Todos',...kinds},strategicFilters.kind||'');strategyBar.append(btn('Filtrar registros estratégicos',()=>loadRelationships(r,host,trigger,filters,oppTrail,{query:sq.value,kind:sk.value},[null])));host.append(strategyBar,exportButton('Exportar registros estratégicos CSV',base+'/intelligence-export',{kind:strategicFilters.kind||'ALL',query:strategicFilters.query||''}),exportButton('Exportar histórico CSV',base+'/intelligence-export',{kind:'HISTORY'}));
    const m=strategy.metrics||{};host.append(node('p','Necessidades em aberto: '+(m.openNeeds??'—')+' · Resolvidas: '+(m.resolvedNeeds??'—')+' · Parcerias formalizadas: '+(m.formalizedPartners??'—')));
    host.append(node('p',strategy.trl?'TRL '+strategy.trl.level+' · '+strategy.trl.source+' · Versão '+strategy.trl.version:'TRL: não aferido com evidência autorizada.'));
    if(insights){
     const matchBox=node('details');matchBox.append(node('summary','Compatibilidades potenciais ('+insights.matchCount+')'),node('p','Critério inicial: categoria de necessidade ou potencialidade aberta coincide com categoria atendida declarada. Município, setor e vertical são comparações textuais exatas; competências, infraestrutura, tecnologia e disponibilidade são declarações, não validações. Não há pontuação ou aprovação automática.'));
     const dimensionLabels={municipality:'Município',sector:'Setor',vertical:'Vertical',competencies:'Competências',infrastructure:'Infraestrutura',technology:'Tecnologia',availability:'Disponibilidade'},dimensionValues={MATCH:'Correspondência exata',NO_EXACT_MATCH:'Sem correspondência exata',UNKNOWN:'Não informado / sem acesso',DECLARED:'Declarado — verificar'};
     for(const m of list(insights.matches)){const a=node('article');a.style.cssText='padding:10px 0;border-top:1px solid #e1eae6;overflow-wrap:anywhere';a.append(node('h4',m.name),node('p','Categorias: '+list(m.criteria).join(', ')),node('p',m.linked?'Relacionamento já registrado nesta empresa':'Sem vínculo registrado nesta empresa'));for(const n of list(m.needs))a.append(node('p','Necessidade: '+n.title));for(const p of list(m.potentials))a.append(node('p','Potencialidade: '+p.title));for(const [key,label] of Object.entries(dimensionLabels))a.append(node('p',label+': '+(dimensionValues[m.dimensions?.[key]]||'Não informado')));matchBox.append(a);}
     if(!list(insights.matches).length)matchBox.append(node('p','Nenhuma correspondência estruturada encontrada. Revise as categorias e os dados disponíveis.'));
     host.append(matchBox);
     const history=node('details');history.append(node('summary','Histórico de avaliações TRL'),node('p','Última avaliação prevalece: somente avaliação validada com documento vigente e autorizado é exibida como TRL atual.'));
     const states={DECLARED:'Declarado',ANALYZED:'Em análise',VALIDATED:'Validado',INVALIDATED:'Invalidado',UNAVAILABLE:'Evidência sem acesso'};
     for(const h of list(insights.trlHistory))history.append(node('p','TRL '+h.trl_level+' · '+(states[h.effective_assessment]||h.effective_assessment)+' · '+h.method_version+' · '+new Date(h.updated_at).toLocaleString('pt-BR')+' · '+h.source));
     if(!list(insights.trlHistory).length)history.append(node('p','Nenhuma avaliação registrada.'));
     const evolution=node('div');evolution.append(node('h5','Evolução registrada (escala de 1 a 9)'),node('p','Valores históricos declarados ou validados na época; a vigência atual depende da evidência. Comparações apenas entre versões e metodologias iguais.'));for(const h of list(insights.trlEvents)){const row=node('div');row.style.cssText='margin:10px 0';row.append(node('p',new Date(h.at).toLocaleString('pt-BR')+' · TRL '+h.level+' · '+(states[h.assessment]||h.assessment)+' · '+h.method_version+(h.delta!=null?' · variação '+(h.delta>0?'+':'')+h.delta:'')),node('small',h.reason));const bar=node('div');bar.style.cssText='height:8px;max-width:100%;border-radius:4px;background:#14574b;width:'+Math.max(0,Math.min(100,Number(h.level)/9*100))+'%';bar.setAttribute('aria-hidden','true');row.append(bar);evolution.append(row);}history.append(evolution);
     host.append(history);
     const recommendations=node('section');recommendations.append(node('h4','Recomendações fundamentadas'),node('p','Trilha atual publicada: '+(insights.publication?.route||'Não disponível')+' · Referência: '+new Date(insights.asOf).toLocaleString('pt-BR')));
     for(const item of list(insights.recommendations)){const a=node('article');a.style.cssText='border-top:1px solid #e1eae6;padding:8px 0';a.append(node('p',item.reason),node('p','Próxima ação sugerida: '+item.nextAction));recommendations.append(a);}if(!list(insights.recommendations).length)recommendations.append(node('p','Sem recomendação fundamentada nos dados disponíveis.'));
     const context=node('details');context.append(node('summary','Contexto operacional da empresa'));for(const [k,label] of Object.entries({criticalNeeds:'Necessidades críticas',openPotentials:'Potencialidades abertas',openOpportunities:'Oportunidades abertas',pendingDocuments:'Documentos pendentes',activePlans:'Planos ativos',pendingTasks:'Atividades pendentes',activeGoals:'Metas ativas',scheduledMeetings:'Reuniões agendadas',scheduledMentorings:'Mentorias agendadas'}))context.append(node('p',label+': '+(insights.context?.[k]??'Não disponível')));recommendations.append(context);host.append(recommendations);
    }
    const editor=(parent,o={})=>{
     const f=form(o.id?'Editar registro estratégico':'Novo registro estratégico',parent);
     const k=field(f,'Tipo','kind',kinds,o.kind||'NEED');if(o.id)k.disabled=true;
     field(f,'Título','title',null,o.title||'','text',180).required=true;
     field(f,'Categoria ou área','category',null,o.category||'','text',140).required=true;
     field(f,'Descrição','description',null,o.description||'','text',2000);
     field(f,'Origem','source',null,o.source||'','text',2000).required=true;
     field(f,'Prioridade','priority',priorities,o.priority||'NORMAL');
     const state=field(f,'Situação','state',states,o.state||'OPEN');
     field(f,'Validação','assessment',assessments,o.assessment||'DECLARED');
     field(f,'Prazo','dueOn',null,o.due_on||'','date');
     field(f,'Responsável','ownerId',{'':'Manter responsável / eu no cadastro',...ownerChoices},Object.hasOwn(ownerChoices,o.owner_id)?o.owner_id:'');
     const partnerFields=[field(f,'Contato institucional','partnerContact',null,o.partner_contact||'','text',2000),field(f,'Interesses','partnerInterest',null,o.partner_interest||'','text',2000),field(f,'Competências','partnerCompetencies',null,o.partner_competencies||'','text',2000)];
     const linked={'':'Sem vínculo',...Object.fromEntries((data.opportunities||[]).map(x=>[x.id,x.title]))};if(o.opportunity_id&&!linked[o.opportunity_id])linked[o.opportunity_id]='Vínculo existente';
     field(f,'Oportunidade vinculada','opportunityId',linked,o.opportunity_id||'');
     const evidence={'':'Sem documento',...Object.fromEntries(documents.map(x=>[x.id,x.title]))};if(o.evidence_id&&!evidence[o.evidence_id])evidence[o.evidence_id]='Documento vinculado';
     field(f,'Documento aprovado','evidenceId',evidence,o.evidence_id||'');
     const level=field(f,'Nível TRL (1 a 9)','trlLevel',null,o.trl_level??'','number');level.min='1';level.max='9';
     const version=field(f,'Versão da metodologia TRL','methodVersion',null,o.method_version||'','text',140);
     const configure=()=>{const old=state.value;state.replaceChildren();for(const v of (k.value==='PARTNER'?['OPEN','CONTACT','NEGOTIATION','FORMALIZED','CLOSED']:['OPEN','RESOLVED','CLOSED']))opt(state,v,states[v]);if([...state.options].some(x=>x.value===old))state.value=old;for(const el of [level,version]){el.disabled=k.value!=='TRL';el.parentElement.hidden=el.disabled;}for(const el of partnerFields){el.disabled=k.value!=='PARTNER';el.parentElement.hidden=el.disabled;}};
     k.onchange=configure;configure();
     field(f,'Resultado','result',null,o.result||'','text',2000);
     if(o.id)field(f,'Justificativa','reason',null,'','text',1000).required=true;
     submit(f,'Salvar registro estratégico',body=>{body.kind=o.kind||body.kind;if(body.kind==='TRL')body.trlLevel=Number(body.trlLevel);else delete body.trlLevel;if(o.id)body.revision=o.revision;return request(base+'/intelligence'+(o.id?'/'+encodeURIComponent(o.id):''),{method:'POST',body});});
    };
    if(canManage){const holder=node('div');host.append(btn('Registrar registro estratégico',()=>{if(holder.childElementCount)holder.replaceChildren();else editor(holder);}),holder);}
    for(const o of strategy.items){const a=node('article');a.style.cssText='padding:12px 0;border-top:1px solid #e1eae6';a.append(node('h5',o.title),node('p',[kinds[o.kind],o.category,states[o.state],assessments[o.assessment],priorities[o.priority]].filter(Boolean).join(' · ')),node('p','Origem: '+o.source),node('p','Responsável: '+(o.owner_name||o.owner_id||'Não informado')));for(const [label,v] of [['Contato',o.partner_contact],['Interesses',o.partner_interest],['Competências',o.partner_competencies]])if(v)a.append(node('p',label+': '+v));if(o.description)a.append(node('p',o.description));if(o.result)a.append(node('p','Resultado: '+o.result));for(const e of list(o.history)){const item=node('details');item.append(node('summary',e.reason+' · '+e.actor+' · '+new Date(e.at).toLocaleString('pt-BR')));const changes=Object.keys(e.after||{}).filter(k=>!['id','startup_id','revision','updated_at','created_at','evidence_id'].includes(k)&&JSON.stringify(e.before?.[k])!==JSON.stringify(e.after?.[k]));for(const k of changes)item.append(node('p',k+': '+String(e.before?.[k]??'—')+' → '+String(e.after?.[k]??'—')));a.append(item);}if(o.kind==='PARTNER'){
      const linked=list(insights?.linkedPartners).find(x=>x.recordId===o.id);
      a.append(node('p',linked?'Instituição vinculada: '+linked.name+(linked.active?'':' (arquivada)'):'Sem vínculo com diretório institucional'));
      if(canManage){const holder=node('div');a.append(btn('Vincular instituição',()=>{if(holder.childElementCount){holder.replaceChildren();return;}const f=form('Vínculo institucional',holder),query=field(f,'Pesquisar instituição','search',null,'','search'),select=field(f,'Instituição','partnerId',{'':'Remover vínculo'},'');const status=node('p');status.setAttribute('role','status');let searchGeneration=0;
       const lookup=async()=>{const g=++searchGeneration;status.textContent='Consultando…';select.disabled=true;try{const p=await request('/api/workflow/partners?'+new URLSearchParams({query:query.value.trim()}));if(g!==searchGeneration||!holder.isConnected)return;select.replaceChildren();opt(select,'','Remover vínculo');for(const x of list(p.items).filter(x=>x.active))opt(select,x.id,x.name);if(linked&&linked.active&&![...select.options].some(x=>x.value===linked.partnerId))opt(select,linked.partnerId,linked.name);select.value=linked?.active?linked.partnerId:'';select.disabled=false;status.textContent=p.nextCursor?'Mais de 100 instituições: refine a busca.':'Selecione a instituição correta.';}catch(err){status.textContent=err.message;}};
       f.append(btn('Consultar instituições',lookup),status);field(f,'Justificativa do vínculo','reason',null,'','text',1000).required=true;submit(f,'Salvar vínculo',body=>{if(select.disabled)throw Error('Conclua a consulta de instituições.');return request(base+'/intelligence/'+encodeURIComponent(o.id)+'/partner',{method:'POST',body:{partnerId:body.partnerId||null,revision:o.revision,reason:body.reason}});});void lookup();}),holder);}
     }if(canManage&&!['RESOLVED','CLOSED','FORMALIZED'].includes(o.state)){const holder=node('div');a.append(btn('Editar registro estratégico',()=>{if(holder.childElementCount)holder.replaceChildren();else editor(holder,o);}),holder);}host.append(a);}
    const sn=group();if(strategyTrail.length>1)sn.append(btn('Registros anteriores',()=>loadRelationships(r,host,trigger,filters,oppTrail,strategicFilters,strategyTrail.slice(0,-1))));sn.append(node('span','Página '+strategyTrail.length+' · '+(strategy.filteredCount??strategy.items.length)+' registro(s)'));if(strategy.nextCursor)sn.append(btn('Próximos registros',()=>loadRelationships(r,host,trigger,filters,oppTrail,strategicFilters,[...strategyTrail,strategy.nextCursor])));host.append(sn);
    if(Array.isArray(strategy.timeline)){const history=node('details');history.append(node('summary','Linha do tempo — últimos 100 eventos'));for(const e of strategy.timeline)history.append(node('p',new Date(e.created_at).toLocaleString('pt-BR')+' · '+e.title+' · '+e.reason+' · '+e.actor_id));host.append(history);}
   }
   host.append(node('p','Indicadores calculados no histórico autorizado, não uma nova nota DISEC. O radar orienta a decisão humana; não cria oportunidades automaticamente.'));
   trigger.textContent='Atualizar relacionamento';
  }finally{if(!closed&&host.isConnected&&detailLoads.get(host)===ac){trigger.disabled=false;if(ac.signal.aborted)host.replaceChildren(node('p','Consulta interrompida. Atualize para consultar novamente.'));}if(detailController===ac)detailController=null;}
 }
 const score=v=>v===null?'—':v.toLocaleString('pt-BR',{maximumFractionDigits:4});
 function render(){
  if(!loaded)return;
  const filtered=intelligenceFilter(records,mode.value,city.value,sector.value,query.value).filter(r=>!companyFilter.value||r.id===companyFilter.value),s=intelligenceSummary(filtered);
  summary.textContent=s.total+' empresa(s) · '+s.published+' com publicação · '+s.candidates+' candidata(s) · '+s.attention+' com alertas · '+s.unknown+' sem dados de pendências';
  cancelDetails();territory.replaceChildren();body.replaceChildren();
  for(const [label,groups] of [['Municípios',s.cities],['Setores',s.sectors],['Verticais',s.verticals],['Trilhas DISEC',s.routes]]){const details=node('details');details.append(node('summary',label));const bins=node('div');bins.style.cssText='display:flex;flex-wrap:wrap;gap:8px;margin:8px 0';for(const g of groups){const b=node('span',(g.label||'Não informada')+' · '+g.count);b.style.cssText='padding:7px 10px;border:1px solid #e1eae6;border-radius:8px;background:#f5f9f7;overflow-wrap:anywhere';bins.append(b);}details.append(bins);territory.append(details);}
  if(!filtered.length){body.append(node('p','Nenhuma empresa corresponde aos filtros selecionados.'));return;}
  for(const r of filtered){
   const row=node('section');row.style.cssText='padding:16px 0;border-bottom:1px solid #e1eae6;overflow-wrap:anywhere';
   const h=node('h3',r.name);h.style.cssText='margin:0 0 6px;font-size:17px';
   const meta=node('p',r.city+' · '+r.sector);meta.style.cssText='margin:0 0 10px;color:#4a625d';
   const metrics=node('p',r.score===null?'Sem resultado publicado acessível':('DISEC '+score(r.score)+' · '+(r.route||'Trilha não informada')+' · Versão '+(r.version??'não informada')+(r.current?'':' · Publicação anterior')));
   row.append(h,meta,metrics);
   if(r.score!==null)row.append(node('p','Maturidade: '+score(r.maturity)+' · Alinhamento: '+score(r.alignment)+' · Prontidão: '+score(r.readiness)));
   const signal=node('p',r.alertState==='UNKNOWN'?'Dados de pendências indisponíveis':r.alertState==='CLEAR'?(r.candidate?'Candidata a oportunidade · Sem alerta no resumo':'Sem alerta no resumo'):r.overdue+' vencida(s) · '+r.blocking+' bloqueante(s) · '+r.alerts.length+' alerta(s)');
   signal.style.cssText='font-weight:650;color:'+(r.alertState==='ATTENTION'?'#94560f':'#14574b');row.append(signal);
   if(r.alerts.length){const ul=node('ul');for(const a of r.alerts)ul.append(node('li',a.label+(a.overdue?' · Vencida':'')+(a.blocking?' · Bloqueante':'')));row.append(ul);}
   row.append(node('p','Orientação para revisão humana: '+intelligenceRecommendation(r)),node('p','TRL: consulte o relacionamento para verificar a avaliação tecnológica registrada; DISEC não substitui evidências.'));
   if(intelligenceAccess(session,'workflow.read',r.id)){
    const a=node('a','Abrir Acompanhamento 360°');a.href='/pages/acompanhamento-360.html#empresa/'+encodeURIComponent('CAD-'+r.id);a.style.color='#14574b';
    const trigger=node('button','Consultar relacionamento');trigger.type='button';trigger.style.cssText='padding:9px 12px;margin:8px 12px 8px 0;border:1px solid #b9cec5;border-radius:8px;background:white;color:#14574b;font:inherit;cursor:pointer';
    const detail=node('div');detail.setAttribute('aria-live','polite');detail.style.cssText='margin:8px 0;color:#4a625d;overflow-wrap:anywhere';
    trigger.onclick=()=>loadRelationships(r,detail,trigger).catch(()=>{if(detail.isConnected)detail.replaceChildren(node('p','Não foi possível consultar o relacionamento.'));});
    row.append(trigger,a,detail);
   }
   body.append(row);
  }
 }
 async function load(){
  const g=++generation;cancelDetails();controller?.abort();const ac=new AbortController();controller=ac;records=[];loaded=false;summary.textContent='Consultando empresas autorizadas…';body.replaceChildren();territory.replaceChildren();
  try{
   const data=await request('/api/startups',{signal:ac.signal});if(closed||g!==generation)return;
   if(!Array.isArray(data.items))throw Error('Resposta empresarial inválida.');
   records=intelligenceRows(data.items,session);const s=intelligenceSummary(records);
   const previous=companyFilter.value||focusCompanyId||'';companyFilter.replaceChildren();opt(companyFilter,'','Todas as empresas');for(const item of records)opt(companyFilter,item.id,item.name);if([...companyFilter.options].some(o=>o.value===previous))companyFilter.value=previous;
   for(const [el,groups,label] of [[city,s.cities,'Todos os municípios'],[sector,s.sectors,'Todos os setores']]){const old=el.value;el.replaceChildren();opt(el,'',label);for(const group of groups)opt(el,group.key,group.label+' ('+group.count+')');if([...el.options].some(o=>o.value===old))el.value=old;}
   loaded=true;render();void refreshPortfolio();
  }catch(e){if(!closed&&g===generation)summary.textContent='Não foi possível consultar os indicadores: '+e.message;}
 }
 button('Atualizar',load);button('Fechar',()=>d.close());for(const el of [mode,city,sector,companyFilter,query])el.addEventListener('input',render);
 const cleanup=()=>{closed=true;generation++;cancelDetails();controller?.abort();};
 d.addEventListener('close',()=>{cleanup();window.removeEventListener('pagehide',cleanup);d.remove();if(focusCompanyId&&section==='portfolio')void refreshSelected();document.getElementById('adtis-intelligence-link')?.focus();},{once:true});window.addEventListener('pagehide',cleanup,{once:true});
 d.append(header,intro,bar,summary,portfolioStats,directory,territory,body,note,actions);document.body.append(d);d.showModal();load();
}

function mountInternalControls(s){
 // Keep retired links limited to isolated regression tests.
 const archivedNavigation=s.testLegacyNavigation===true;
 const nav=document.getElementById('adtis-menu')||document.querySelector('.adtis-sidebar nav');
 if(archivedNavigation&&nav&&!document.getElementById('adtis-work-link')&&list(s.capabilities).some(c=>c.context==='INTERNAL'&&['startup.read','evaluation.read','workflow.read'].includes(c.action))){
  const a=document.createElement('a');a.id='adtis-work-link';a.className='adtis-nav-item';a.href='#central-trabalho';a.title='Central de Trabalho';a.setAttribute('aria-label',a.title);
  a.innerHTML='<svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="4" y="5" width="16" height="16" rx="2"/><path d="M9 5V3h6v2M8 10h8M8 14h8M8 18h5"/></svg><span class="adtis-nav-text">Central de Trabalho</span>';
  a.addEventListener('click',e=>{e.preventDefault();openWorkCenter();});nav.append(a);
 }
 if(archivedNavigation&&nav&&!document.getElementById('adtis-communication-link')&&list(s.capabilities).some(c=>c.context==='INTERNAL'&&c.action==='workflow.read')){
  const a=document.createElement('a');a.id='adtis-communication-link';a.className='adtis-nav-item';a.href='#comunicacao';a.title='Comunicação';a.setAttribute('aria-label',a.title);
  a.innerHTML='<svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M20 11a8 8 0 0 1-8 8H5l1-4a8 8 0 1 1 14-4Z"/><path d="M8 10h8M8 13h5"/></svg><span class="adtis-nav-text">Comunicação</span>';
  a.addEventListener('click',e=>{e.preventDefault();openCompanyCommunication();});nav.append(a);
 }
 if(archivedNavigation&&nav&&!document.getElementById('adtis-institutional-link')&&list(s.capabilities).some(c=>c.context==='INTERNAL'&&['workflow.read','document.read'].includes(c.action))){
  const a=document.createElement('a');a.id='adtis-institutional-link';a.className='adtis-nav-item';a.href='#agenda-documentos';a.title='Agenda e Documentos';a.setAttribute('aria-label',a.title);
  a.innerHTML='<svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18M7 14h4m-4 3h8"/></svg><span class="adtis-nav-text">Agenda e Documentos</span>';
  a.addEventListener('click',e=>{e.preventDefault();openInstitutionalRecords();});nav.append(a);
 }
 if(archivedNavigation&&nav&&!document.getElementById('adtis-intelligence-link')&&intelligenceAccess(s,'startup.read')){
  const a=document.createElement('a');a.id='adtis-intelligence-link';a.className='adtis-nav-item';a.href='#inteligencia';a.title='Inteligência Empresarial';a.setAttribute('aria-label',a.title);
  a.innerHTML='<svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><path d="M12 12l7-7"/></svg><span class="adtis-nav-text">Inteligência Empresarial</span>';
  a.addEventListener('click',e=>{e.preventDefault();openIntelligenceCenter();});nav.append(a);
 }
 window.ADTIS_ADMIN_SESSION=s;window.dispatchEvent(new Event('adtis:admin-access'));
 const bell=document.querySelector('button[aria-label="Notificações"]');
 if(bell&&!bell.dataset.realNotifications){bell.dataset.realNotifications='true';bell.addEventListener('click',async e=>{
  e.preventDefault();e.stopImmediatePropagation();
  if(document.getElementById('adtis-notification-dialog'))return;
  const d=document.createElement('dialog');d.id='adtis-notification-dialog';d.setAttribute('aria-label','Notificações');d.style.cssText='box-sizing:border-box;width:min(540px,calc(100% - 24px));max-height:80vh;overflow:auto;border:1px solid #c5d9d0;border-radius:14px;padding:24px;color:#0d2925;background:#fff';
  if(session?.actor?.id!=='lsnADMIN'&&session?.login&&!/@adtis\.org\.br$/i.test(session.login)){const transitionLink=document.createElement('a');transitionLink.href='/pages/identity-continuity.html?mode=transition';transitionLink.textContent='Atualizar identidade legada';transitionLink.style.cssText='display:inline-block;margin:12px 0;color:#14574b';d.append(transitionLink);}
  const title=document.createElement('h2');title.textContent='Notificações';const body=document.createElement('div');const close=document.createElement('button');close.type='button';close.textContent='Fechar';close.style.cssText='padding:10px 16px;margin-top:16px;background:#14574b;color:white;border:0;border-radius:8px;cursor:pointer';close.onclick=()=>d.close();d.append(title,body,close);d.addEventListener('close',()=>d.remove(),{once:true});document.body.append(d);d.showModal();
  let trail=[null],generation=0;
  const preferences=document.createElement('div');d.insertBefore(preferences,close);
  import('../access/communication-preferences.js').then(m=>{if(d.open)m.renderCommunicationPreferences({root:preferences,api:(path,body)=>request(path,body===undefined?{}:{method:'POST',body}),isCurrent:()=>d.open});}).catch(()=>{});
  async function render(){
   const g=++generation,cursor=trail.at(-1);body.textContent='Consultando o servidor...';
   try{const data=await request('/api/notifications'+(cursor?'?cursor='+encodeURIComponent(cursor):''));if(!d.open||g!==generation)return;body.replaceChildren();if(!list(data.items).length)body.textContent='Nenhuma notificação disponível.';
    for(const item of list(data.items)){const row=document.createElement('section');row.style.cssText='padding:12px 0;border-bottom:1px solid #e1eae6';const p=document.createElement('p');const names={task:'Atividade',goal:'Meta',meeting:'Reunião',document:'Documento',plan:'Plano de desenvolvimento',result:'Resultado DISEC',profile:'Perfil empresarial',account:'Conta',SECURITY:'Segurança da conta',MAILBOX_REQUEST:'Pedido de caixa institucional',intelligence:'Inteligência empresarial'};const eventNames={DOCUMENT_EXPIRING:'Documento próximo do vencimento',DOCUMENT_EXPIRED:'Documento vencido',OPPORTUNITY_OVERDUE:'Oportunidade vencida',OPPORTUNITY_UPCOMING:'Oportunidade próxima do prazo',OPPORTUNITY_UNASSIGNED:'Oportunidade sem responsável autorizado',OPPORTUNITY_STALE:'Oportunidade prioritária sem atualização',NEGOTIATION_STALE:'Negociação sem atualização',NEXT_ACTION_PENDING:'Próxima ação pendente',NEED_OVERDUE:'Necessidade vencida',NEED_UPCOMING:'Necessidade próxima do prazo',PARTNER_FORMALIZATION_PENDING:'Parceria aguardando formalização',TRL_EVIDENCE_REVIEW:'Evidência TRL requer revisão'};p.textContent=(item.communication_title||eventNames[item.event_type]||names[item.kind]||'Notificação')+' · '+(item.priority==='HIGH'?'Prioridade alta · ':'')+(item.resolved_at?'Resolvida':item.read_at?'Lida':'Não lida')+' · '+date(item.created_at)+(item.strategic_due?' · Prazo '+item.strategic_due:'');row.append(p);if(archivedNavigation&&item.kind==='intelligence'&&item.startup_reference){const go=document.createElement('button');go.type='button';go.textContent='Abrir empresa no radar';go.onclick=()=>{d.close();openIntelligenceCenter(item.startup_reference);};row.append(go);}if(!item.read_at&&!item.resolved_at){const b=document.createElement('button');b.textContent='Marcar como lida';b.onclick=async()=>{b.disabled=true;try{await request('/api/notifications/'+encodeURIComponent(item.id)+'/read',{method:'POST',body:{}});await render();}catch(err){p.textContent=err.message;b.disabled=false;}};row.append(b);}body.append(row);}
    const nav=document.createElement('div');nav.style.cssText='display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:12px';
    const action=(name,fn)=>{const b=document.createElement('button');b.type='button';b.textContent=name;b.onclick=fn;nav.append(b);};
    if(trail.length>1)action('Página anterior de notificações',()=>{trail.pop();render();});
    const page=document.createElement('span');page.textContent='Página '+trail.length;nav.append(page);
    if(data.nextCursor)action('Próxima página de notificações',()=>{trail.push(data.nextCursor);render();});
    if(trail.length>1)action('Voltar ao início',()=>{trail=[null];render();});
    body.append(nav);
   }catch(err){if(!d.open||g!==generation)return;body.textContent=err.message||'Notificações indisponíveis.';if(cursor){const reset=document.createElement('button');reset.type='button';reset.textContent='Voltar ao início';reset.onclick=()=>{trail=[null];render();};body.append(reset);}}
  }await render();
 },true);}
}

const shellViews={visao:'overview',analises:'analyses',pessoas:'people',ranking:'ranking',acompanhamento:'acompanhamento',metodologia:'metodologia'};
const sectionAccess={analyses:'analyses',portfolio:'acompanhamento',ranking:'ranking',people:'people'};
function applyShellAccess(s,canOpenPage,canAccessDashboard){
 const allowedViews=[];
 for(const link of document.querySelectorAll('#adtis-menu [data-adtis-view]')){
  const view=link.dataset.adtisView;
  const allowed=shellViews[view]?canOpenPage(s,shellViews[view]):canAccessDashboard(s,view);
  link.hidden=!allowed;link.inert=!allowed;
  if(shellViews[view])document.getElementById(link.hash.slice(1))?.toggleAttribute('data-adtis-panel-denied',!allowed);
  if(allowed)allowedViews.push(view);
 }
 for(const category of document.querySelectorAll('#adtis-menu [data-nav-group]'))category.hidden=!category.querySelector('[data-adtis-view]:not([hidden])');
 window.ADTIS_ALLOWED_VIEWS=allowedViews;
 return allowedViews;
}

async function start(reload){
 if(root&&String(location.hash||'').startsWith('#acesso/')){location.replace('/pages/acesso.html'+location.hash);return;}
 if(leaving)return;
 if(loading){if(reload)refreshPending=true;return;}loading=true;window.ADTIS_BRIDGE_STATUS='loading';
 if(!live)veil('Verificando acesso','Aguarde a confirmação da sua sessão.');
 try {
  const s=await request('/api/session');
  if(leaving)return;
  if(!s?.actor)throw Error('Sessão inválida.');
  const {canOpenPage,internalDestination,accountRoleLabel,accessChanged,canAccessDashboard}=await accessPolicy();
  if(leaving)return;
  if(accessChanged(session,s)){reloadAuthorization();return;}
  session=s;live=true;window.ADTIS_LIVE=true;
  const destination=internalDestination(s);
  if(destination&&standalone){location.replace(destination);return;}
  if(s.activeContext&&s.activeContext.type!=='INTERNAL'){
   throw Object.assign(Error('Este painel exige um contexto interno autorizado.'),{status:403});
  }
  if(!root&&sectionAccess[section]&&!canOpenPage(s,sectionAccess[section])){
   throw Object.assign(Error('Seu perfil não possui acesso a este módulo.'),{status:403});
  }
  if(section==='people')try{sessionStorage.removeItem('adtis-2-superadmin-v13-demo-session');}catch{}
  // Fatal failures do not fall back to fictional records.
  const reads=sourcesFor(section);
  const [st,met,rank,acct,reg,teams,audit,invites]=await Promise.all([
   canOpenPage(s,'startups')?request('/api/startups'):null,
   reads.metrics&&canOpenPage(s,'overview')?request('/api/metrics?months=12'):null,
   reads.ranking&&canOpenPage(s,'ranking')?request('/api/v2/ranking'):null,
   reads.people&&internalCapability(s,'account.read')?loadAccounts():null,
   reads.people&&internalCapability(s,'account.read')&&internalCapability(s,'superadmin.manage')?optional('/api/identity/registrations'):null,
   reads.people&&internalCapability(s,'team.manage')?optional('/api/identity/teams'):null,
   reads.people&&internalCapability(s,'audit.read')?optional('/api/audit-events'):null,
   reads.people&&internalCapability(s,'invitation.create')?optional('/api/identity/invitations'):null
  ]);
  if(root&&window.adtisShellReady&&!await window.adtisShellReady){
   throw Error('Não foi possível carregar o painel. Atualize a página para tentar novamente.');
  }
  if(leaving)return;
  const companies=list(st?.items);
  document.getElementById('adtis-real-empty')?.remove();
  // Reload the only legitimate capture permission from the authenticated session.
  if(root) setTimeout(()=>{
    const frame=document.getElementById('adtis-analises-frame');
    frame?.contentWindow?.postMessage({tipo:'adtis:consultar-permissao'},location.origin);
  },70);
  if(root&&canOpenPage(s,'overview'))applyOverview(companies,met,rank?.items);
  else if(section==='analyses'){
   await applyAnalyses(companies,s.actor);
   const target=companyFromHash(companies,location.hash);
   if(target?.analysisId&&analysisCan(s,'evaluation.read',target.id)&&analysisRouteOpened!==target.id){
    analysisRouteOpened=target.id;
    await openAnalysisReal(analysisProjection(target,companies.indexOf(target)));
   }
  }
  else if(section==='ranking'){
   if(!rank)throw Error('Ranking DISEC indisponível ou não autorizado neste perfil.');
   applyRanking(companies,rank.items);
  }
  else if(section==='people'){
   identityCompanies=companies;identityInvitationAccess=Boolean(invites);identityInvitations=list(invites?.items);
   applyPeople(acct,reg,teams,audit);
   preparePeopleLive(s,accountRoleLabel(s),{accounts:!!acct,registrations:!!reg,teams:!!teams,audit:!!audit});
  }
  else if(section==='portfolio'){
   applyPortfolio(companies);
   if(!portfolioEventsRegistered){
    portfolioEventsRegistered=true;
    document.addEventListener('click',event=>{
     if(event.target.closest('[data-open-company]'))setTimeout(refreshSelected,30);
    });
   }
   const target=companyFromHash(companies,location.hash);
   if(typeof company==='function'){
    if(target&&typeof openCompany==='function'&&company()?.realId!==target.id&&company('CAD-'+target.id)?._real)openCompany('CAD-'+target.id,portfolioSearchTab(location.search));
    else if(company()?._real)await refreshSelected();
   }
  }
  if(leaving)return;
  if(root){
   const allowedViews=applyShellAccess(s,canOpenPage,canAccessDashboard);
   mountInternalControls(s);
   if(!allowedViews.length&&!document.querySelector('#adtis-menu a:not([data-adtis-view])')){
    const gate=veil('Acesso sem módulos disponíveis','Solicite ao administrador acesso aos módulos necessários.');
    gate.firstElementChild.append(securityControl(),logoutControl());
    window.ADTIS_BRIDGE_STATUS='restricted';return;
   }
   window.adtisRevalidateNavigation?.(allowedViews);
   label('PostgreSQL conectado · '+(s.actor.name||'Sessão autenticada')+' · '+accountRoleLabel(s));
   mountSessionControls();
  }
  clearVeil();
  if(!companies.length && !root && section!=='people' && section!=='ranking' && section!=='analyses')emptyReal('Nenhuma empresa cadastrada neste ambiente.');
  blockSyntheticWrites();
  window.ADTIS_BRIDGE_STATUS='ready';
  connectAnalysisStream();
 } catch(e){
  if(leaving)return;
  if(e.status===401&&session){reloadAuthorization();return;}
  session=null;
  window.ADTIS_BRIDGE_STATUS='error';
  if(section==='people'&&live){identityCompanies=[];identityInvitations=[];identityInvitationAccess=false;applyPeople({items:[]},null,null,null);}
  if(e.status===401){
   window.ADTIS_BRIDGE_STATUS='login';
   if(root&&standalone){location.replace('/pages/acesso.html?mode=login');return;}
   veil('Entrar no ADTIS',root?'Entre com a sua conta autorizada para acessar dados reais.':'Entre pela página principal do ADTIS 2.0.',root);
  } else if(e.status===404 && !live && (page==='/'||section!=='unknown')) {
   // Only the independent static review server returns 404 for /api/session.
   if(root){await window.adtisShellReady;window.adtisRevalidateNavigation?.();}
   clearVeil();
   window.ADTIS_BRIDGE_STATUS='preview';window.dispatchEvent(new Event('adtis:admin-access'));
   label('Prévia visual · dados demonstrativos');
  } else {
   if(section==='analyses'){
    const panorama=document.getElementById('adtis-analysis-panorama');if(panorama)panorama.hidden=true;
   }
   veil('Dados reais indisponíveis',e.message||'Falha na conexão. Nenhum dado fictício será usado como substituto.',false);
   const host=document.getElementById('adtis-live-veil')?.firstElementChild;
   if(host){
    const failure=document.createElement('div');failure.id='adtis-analysis-load-error';
    const retry=document.createElement('button');retry.type='button';retry.className='btn';retry.dataset.analysisRefresh='';retry.textContent='Atualizar dados';retry.onclick=()=>start(true);failure.append(retry);host.append(failure);
   }
  }
 } finally {loading=false;if(refreshPending){refreshPending=false;setTimeout(()=>start(true),0);}}
}
let analysisStream=null,analysisStreamTimer=null;
function connectAnalysisStream(){
 if(analysisStream||!standalone||!['analyses','ranking','portfolio'].includes(section)||typeof EventSource!=='function')return;
 const slot=selectedAccountSlot(),suffix=slot?'?account='+encodeURIComponent(slot):'';
 analysisStream=new EventSource('/api/events/stream'+suffix);
 const refresh=()=>{if(analysisStreamTimer===null)analysisStreamTimer=setTimeout(()=>{analysisStreamTimer=null;if(!leaving&&live)start(true);},250);};
 let connected=false;
 analysisStream.addEventListener('connected',()=>{if(connected)refresh();connected=true;});
 analysisStream.addEventListener('domain_invalidation',event=>{try{const d=JSON.parse(event.data);if(list(d.domains).some(x=>['analyses','ranking','portfolio','overview'].includes(x)))refresh();}catch{}});
 window.addEventListener('pagehide',()=>{analysisStream?.close();analysisStream=null;clearTimeout(analysisStreamTimer);},{once:true});
}
window.addEventListener?.('adtis:authorization-changed',reloadAuthorization);
if(standalone)document.addEventListener('visibilitychange',()=>{
 if(document.visibilityState==='visible'&&session&&!leaving)start(true);
});
window.addEventListener?.('pageshow',event=>{if(event.persisted)reloadAuthorization();});
start();
})();
