/* Global navigation only: protected dashboard content and business rules are unchanged. */
import {DASHBOARDS,GROUPS,getDashboard,resolveDashboardRoute,moduleFrameUrl,dashboardHash} from '../dashboard-registry.js';
let authorizedViews=[];
let currentView=null;
function route(){return resolveDashboardRoute(location.hash||location.pathname+location.search);}
function useV3Portfolio(id){return id==='acompanhamento'&&window.adtisPortfolioV3?.isEnabled();}
function routePanel(id){
 if(useV3Portfolio(id))return 'acompanhamento-empresarial';
 const d=getDashboard(id);return d?.protected?d.hash.slice(1):'institutional-module-view';
}
function clearModule(){document.getElementById('adtis-module-frame')?.remove();}
function routeNotice(message){
 const panel=document.getElementById('institutional-module-view');if(!panel)return;
 clearModule();panel.hidden=false;
 const notice=document.getElementById('adtis-route-status');if(notice){notice.textContent=message;notice.hidden=false;}
}
function clientMeta(){
 try{
  const ua=typeof navigator!=='undefined'?navigator.userAgent||'':'';
  const os=ua.includes('Win')?'Windows':ua.includes('Mac')?'macOS':ua.includes('Linux')?'Linux':ua.includes('Android')?'Android':(ua.includes('iPhone')||ua.includes('iPad'))?'iOS':'';
  let browser='',bv='';
  let m;
  if((m=ua.match(/Firefox\/([\d.]+)/))){browser='Firefox';bv=m[1];}
  else if((m=ua.match(/Edg\/([\d.]+)/))){browser='Edge';bv=m[1];}
  else if((m=ua.match(/Chrome\/([\d.]+)/))){browser='Chrome';bv=m[1];}
  else if((m=ua.match(/Version\/([\d.]+).*Safari/))){browser='Safari';bv=m[1];}
  else if(ua.includes('Safari')){browser='Safari';}
  const w=typeof window!=='undefined'&&window.innerWidth?window.innerWidth:0;
  const h=typeof window!=='undefined'&&window.innerHeight?window.innerHeight:0;
  const device_type=w>0?(w<640?'mobile':w<1024?'tablet':'desktop'):'';
  const viewport=w>0&&h>0?`${w}x${h}`:'';
  let acquisition_source='direto';
  const qs=new URLSearchParams(typeof location!=='undefined'?location.search:'');
  if(qs.get('utm_source')||qs.get('utm_campaign'))acquisition_source='utm_campanha';
  else if(typeof document!=='undefined'&&document.referrer){
   try{
    const ref=new URL(document.referrer);
    if(typeof location!=='undefined'&&ref.origin===location.origin)acquisition_source='interno';
    else if(/google\.|bing\.|duckduckgo\.|yahoo\./i.test(ref.hostname))acquisition_source='busca_organica';
    else acquisition_source='referencia';
   }catch{acquisition_source='referencia';}
  }
  return {...(device_type?{device_type}:{}),...(os?{os}:{}),...(browser?{browser}:{}),...(bv?{browser_version:bv}:{}),...(viewport?{viewport}:{}),acquisition_source};
 }catch{return {};}
}
function telemetry(eventName,id,props={}){
 if(!window.ADTIS_LIVE)return;
 try{
  const send=(name,pageId,extra={})=>{
   const actorId=window.adtisApiReal?.getSession?.()?.actor?.id;
   fetch('/api/analytics/events',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},keepalive:true,body:JSON.stringify({event_id:'evt_'+crypto.randomUUID(),event_name:name,schema_version:'1.0',occurred_at:new Date().toISOString(),system:'adtis_principal',service:'adtis-shell-web',environment:'production',session_id:sid,...(actorId?{user_id:String(actorId)}:{}),page_id:pageId,trace_id:'tr_'+crypto.randomUUID().slice(0,10),origin:'real_telemetry',properties:{...clientMeta(),...extra}})}).catch(()=>{});
  };
  let sid=sessionStorage.getItem('adtis_v4_sid');
  const pageId='/'+String(id||'unknown').slice(0,100);
  if(!sid){
   sid='sess_'+crypto.randomUUID().slice(0,12);sessionStorage.setItem('adtis_v4_sid',sid);
   if(eventName!=='session_start')send('session_start',pageId);
  }
  send(eventName,pageId,props);
 }catch{/* Telemetria é opcional: falha de armazenamento ou rede não interrompe a navegação. */}
}
function mostrar(id,updateUrl=false){
 const d=getDashboard(id), selection=route();
 const waiting=Array.isArray(authorizedViews)&&authorizedViews.length===0;
 for(const name of new Set([...DASHBOARDS.filter(d=>d.protected).map(d=>d.hash.slice(1)),'acompanhamento-empresarial','institutional-module-view'])){
  const panel=document.getElementById(name);if(panel)panel.hidden=true;
 }
 if(waiting){clearModule();return;}
 if(!d){routeNotice('Página não encontrada. Selecione um módulo na barra lateral.');return;}
 const allowed=!authorizedViews||authorizedViews.includes(id);
 if(!allowed){
  if(d.protected&&authorizedViews?.length){mostrar(authorizedViews[0],false);return;}
  routeNotice('Acesso negado. Sua conta não possui permissão para este módulo.');return;
 }
 const options=selection?.id===id?selection:{};
 const v3Portfolio=useV3Portfolio(id);
 const panel=document.getElementById(routePanel(id));if(panel)panel.hidden=false;
 if(d.protected||v3Portfolio){
  clearModule();
  if(v3Portfolio){
   const frame=document.getElementById('adtis-acompanhamento-frame');
   const target=window.adtisPortfolioV3?.targetUrl?.();
   if(frame){
    frame.setAttribute('loading','eager');
    if(target&&!(frame.getAttribute('src')||'').startsWith(target))frame.setAttribute('src',target);
   }
  }
 }
 else{
  const src=moduleFrameUrl(id,options);
  let frame=document.getElementById('adtis-module-frame');
  if(!frame||frame.getAttribute('src')!==src){
   clearModule();
   frame=document.createElement('iframe');
   frame.id='adtis-module-frame';
   frame.title=d.title;
   frame.src=src;
   frame.setAttribute('aria-label',d.title);
   panel?.append(frame);
  }
  const notice=document.getElementById('adtis-route-status');if(notice)notice.hidden=true;
 }
 // These are the unchanged refresh contracts of the six protected views.
 if(id==='visao'&&window.ADTIS_LIVE&&window.ADTIS_BRIDGE_STATUS==='ready')window.adtisApiReal?.refresh();
 // #central-analise?empresa=<uuid>: a Central (página protegida, inalterada) abre a empresa pelo próprio
 // contrato de rota (#empresa/<id>), lido ao carregar o iframe.
 if(id==='analises'&&options.companyId){
  const central=document.getElementById('adtis-analises-frame'),rota='#empresa/'+encodeURIComponent(options.companyId);
  let janela=null;try{janela=central?.contentWindow?.location.pathname==='/pages/analises.html'?central.contentWindow:null}catch{janela=null}
  // Com a Central já carregada, só trocar o hash não recarrega o documento: define o hash e recarrega.
  if(janela){if(janela.location.hash!==rota){janela.location.hash=rota;janela.location.reload()}}
  else if(central)central.setAttribute('src','/pages/analises.html'+rota);
 }else if(id==='analises')window.adtisAtualizarAnalises?.();
 if(id==='pessoas')window.adtisAtualizarPessoas?.();
 // Ranking Geral virou módulo independente: a página antiga (oculta) não é mais atualizada ao abrir o painel.
 document.querySelectorAll('#adtis-menu [data-adtis-view]').forEach(link=>{
  const active=link.dataset.adtisView===id;link.classList.toggle('adtis-nav-active',active);if(active)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
 });
 const hash=dashboardHash(id,options);
 if(updateUrl&&location.hash!==hash)history.pushState(null,'','/'+hash);
 else if(selection&&location.hash!==hash&&location.pathname==='/')history.replaceState(null,'','/'+hash);
 if(currentView!==id){telemetry('page_view',id,{feature:id});currentView=id;}
 window.scrollTo(0,0);window.dispatchEvent(new CustomEvent('adtis:panel-changed',{detail:{view:id}}));
}
const prefetchedModules=new Set();
function prefetchDashboard(viewId){
 if(!viewId||prefetchedModules.has(viewId))return;
 const d=getDashboard(viewId);
 if(!d||d.protected)return;
 if(authorizedViews&&!authorizedViews.includes(viewId))return;
 const frame=document.getElementById('adtis-module-frame');
 if(frame&&frame.dataset.ready==='1'&&frame.contentWindow){
  prefetchedModules.add(viewId);
  frame.contentWindow.postMessage({type:'adtis:prefetch-dashboard',module:viewId},location.origin);
 }
}
window.adtisMostrarPainel=mostrar;
window.adtisRevalidateNavigation=views=>{prefetchedModules.clear();authorizedViews=views||null;window.ADTIS_ALLOWED_VIEWS=authorizedViews;mostrar(route()?.id||null,false);};
function start(){
 if(window.ADTIS_ALLOWED_VIEWS)authorizedViews=window.ADTIS_ALLOWED_VIEWS;
 mostrar(route()?.id||null,false);
}
document.addEventListener('pointerenter',event=>{
 const link=event.target?.closest?.('#adtis-menu [data-adtis-view]');
 if(link)prefetchDashboard(link.dataset.adtisView);
},true);
document.addEventListener('focusin',event=>{
 const link=event.target?.closest?.('#adtis-menu [data-adtis-view]');
 if(link)prefetchDashboard(link.dataset.adtisView);
});
document.addEventListener('click',event=>{
 const link=event.target.closest?.('#adtis-menu [data-adtis-view]');if(!link||event.ctrlKey||event.metaKey)return;
 event.preventDefault();mostrar(link.dataset.adtisView,true);
});
window.addEventListener('message',event=>{
 if(event.origin!==location.origin||event.data?.type!=='adtis:module-host-ready')return;
 const frame=document.getElementById('adtis-module-frame');
 if(frame&&event.source===frame.contentWindow)frame.dataset.ready='1';
});
window.addEventListener('hashchange',()=>mostrar(route()?.id||null,false));
window.addEventListener('popstate',()=>mostrar(route()?.id||null,false));
if(window.adtisShellReady)window.adtisShellReady.then(start);else window.addEventListener('adtis:shell-mounted',start,{once:true});
// Navigation shortcuts use the same authorized registry. No administrative job is run by a shortcut.
function palette(){
 let dialog=document.getElementById('adtis-command-palette');if(dialog){dialog.remove();}
 dialog=document.createElement('dialog');dialog.id='adtis-command-palette';dialog.setAttribute('aria-label','Ir para um módulo');
 const heading=document.createElement('h2');heading.textContent='Ir para um módulo';const search=document.createElement('input');search.type='search';search.placeholder='Buscar módulo, empresa ou protocolo (ADTIS-…)';search.setAttribute('aria-label','Buscar módulo, empresa ou protocolo');
 const list=document.createElement('div');list.className='adtis-command-list';const close=document.createElement('button');close.textContent='Fechar';close.onclick=()=>dialog.close();dialog.append(heading,search,list,close);document.body.append(dialog);
 let controller,timer;
 const draw=(results=null)=>{list.replaceChildren();const add=(label,run)=>{const button=document.createElement('button');button.textContent=label;button.onclick=()=>{dialog.close();run();};list.append(button);};
  for(const d of DASHBOARDS.filter(d=>(!authorizedViews||authorizedViews.includes(d.id))&&d.title.toLocaleLowerCase('pt-BR').includes(search.value.toLocaleLowerCase('pt-BR'))))add(d.title,()=>mostrar(d.id,true));
  const podeEmpresas=!authorizedViews||authorizedViews.includes('empresas');
  const irEmpresa=id=>{const url='/#dash-geral?empresa='+encodeURIComponent(id);if(location.hash!==url.slice(1))history.pushState(null,'',url);mostrar('empresas',false);};
  for(const item of results?.items||[]){
   if(item.kind==='protocol'&&podeEmpresas&&item.startup_id)add(`${item.title} — ${item.company_name}`,()=>irEmpresa(item.startup_id));
   else if(item.kind==='company'&&podeEmpresas&&item.startup_id)add(`Empresa · ${item.title}`,()=>irEmpresa(item.startup_id));
  }
  for(const item of results?.startups||[])if(authorizedViews?.includes('analises'))add(item.name,()=>mostrar('analises',true));
  for(const item of results?.diagnostics||[])if(authorizedViews?.includes('diagnostico'))add(item.organizacao||'Diagnóstico empresarial',()=>mostrar('diagnostico',true));
 };
 const query=()=>{clearTimeout(timer);controller?.abort();draw();if(!window.ADTIS_LIVE||!search.value.trim())return;
  timer=setTimeout(async()=>{controller=new AbortController();const term=search.value;try{const response=await fetch('/api/search?q='+encodeURIComponent(term),{credentials:'same-origin',headers:sessionHeaders(),signal:controller.signal});if(response.ok){const data=await response.json();if(search.value===term&&dialog.open)draw(data);}}catch{/* Busca cancelada (nova digitação) ou indisponível: mantém o resultado anterior. */}},150);
 };
 search.addEventListener('input',query);
 search.addEventListener('keydown',event=>{const buttons=[...list.querySelectorAll('button')];if(event.key==='ArrowDown'){event.preventDefault();buttons[0]?.focus();}});
 list.addEventListener('keydown',event=>{const buttons=[...list.querySelectorAll('button')],index=buttons.indexOf(document.activeElement);if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();buttons[(index+(event.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length]?.focus();}});
 dialog.addEventListener('close',()=>{clearTimeout(timer);controller?.abort();});draw();dialog.showModal();search.focus();
}
function shortcuts(){
 let dialog=document.getElementById('adtis-shortcuts-modal');if(dialog){dialog.showModal();return;}
 dialog=document.createElement('dialog');dialog.id='adtis-shortcuts-modal';dialog.setAttribute('aria-label','Atalhos de teclado');
 const text=document.createElement('p');text.textContent='Ctrl+K ou ⌘K: buscar módulos e registros. g + 1 a 9: abrir os primeiros nove módulos autorizados. ?: consultar atalhos. Esc: fechar a janela.';
 const close=document.createElement('button');close.textContent='Fechar';close.onclick=()=>dialog.close();dialog.append(text,close);document.body.append(dialog);dialog.showModal();
}
function sessionHeaders(){let slot;try{slot=sessionStorage.getItem('adtis-account-tab-v1');}catch{/* Armazenamento bloqueado: segue sem seletor de conta (sessão padrão). */}return /^(legacy|[a-f0-9]{32})$/.test(slot||'')?{'X-ADTIS-Account':slot}:{};}
let alertsController;
async function refreshAlertBell(){
 if(!window.ADTIS_LIVE||!authorizedViews?.includes('analytics'))return;
 const button=document.querySelector('button[aria-label="Notificações"]');if(!button)return;
 alertsController?.abort();alertsController=new AbortController();
 try{const response=await fetch('/api/analytics/child-alerts?status=NOVO',{credentials:'same-origin',headers:sessionHeaders(),signal:alertsController.signal});if(!response.ok)return;const data=await response.json();if(!Array.isArray(data.items))return;
  let badge=button.querySelector('.adtis-alert-badge');if(!badge){badge=document.createElement('span');badge.className='adtis-alert-badge';button.append(badge);}
  badge.textContent=data.items.length>99?'99+':String(data.items.length);badge.hidden=!data.items.length;button.title=data.items.length+' alerta(s) novo(s) no Diagnóstico Empresarial';
 }catch{/* Alertas são complementares: falha ou cancelamento mantém o sino como está. */}
}
window.addEventListener('adtis:domain-invalidated',refreshAlertBell);
window.addEventListener('adtis:session-ready',refreshAlertBell);
document.addEventListener('click',event=>{if(event.target.closest?.('button[aria-label="Notificações"]'))mostrar('diagnostico',true);});
let awaitingGo=false,goTimer;
document.addEventListener('keydown',event=>{
 if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'){event.preventDefault();palette();return;}
 if(['INPUT','TEXTAREA','SELECT'].includes(event.target.tagName)||event.target.isContentEditable)return;
 if(event.key==='?'){event.preventDefault();shortcuts();return;}
 if(event.key.toLowerCase()==='g'){awaitingGo=true;clearTimeout(goTimer);goTimer=setTimeout(()=>awaitingGo=false,1200);return;}
 if(awaitingGo&&/^[1-9]$/.test(event.key)){awaitingGo=false;const d=DASHBOARDS[Number(event.key)-1];if(d){event.preventDefault();mostrar(d.id,true);}}
});
let heartbeat=setInterval(()=>{if(document.visibilityState==='visible')telemetry('session_heartbeat',currentView);},45000);
window.addEventListener('pagehide',()=>{clearInterval(heartbeat);alertsController?.abort();telemetry('page_exit',currentView);clearModule();});
window.addEventListener('error',()=>telemetry('js_exception',currentView,{error_code:'WINDOW_ERROR'}));
window.addEventListener('unhandledrejection',()=>telemetry('js_exception',currentView,{error_code:'UNHANDLED_REJECTION'}));
