import {adminAreas,adminDestination,adminTabs,compactAdminLabels} from '../../admin/navigation.js';

// The approved renderer replaces the initial template on its first mount.
await window.adtisShellReady;
const link=document.getElementById('adtis-admin-link'),menu=document.getElementById('adtis-admin-menu');
const frame=document.getElementById('adtis-admin-frame');
let available=[],loadedSearch=null;
const inAdmin=()=>/^#administracao(?:\?|$)/.test(location.hash);
const normalized=search=>{const p=new URLSearchParams(search);p.sort();return p.toString();};
function enforcePanel(){
  if(!inAdmin()||!available.length||!['ready','preview'].includes(window.ADTIS_BRIDGE_STATUS))return;
  if(!document.getElementById('visao-geral').hidden||document.getElementById('administracao').hidden||
    [...document.querySelectorAll('.adtis-navigation [data-adtis-view][aria-current="page"]')].some(item=>item!==link)){
    window.adtisMostrarPainel?.('administracao',false);
  }
}
function selectedParams(){return new URLSearchParams(location.hash.split('?').slice(1).join('?'));}
function selectCurrent(){
  enforcePanel();
  menu.hidden=!inAdmin()||!available.length;
  const params=selectedParams(),area=params.get('area');
  const active=available.find(a=>a.area===area)||(params.has('empresa')?available.find(a=>a.id==='reports'):null)||available[0];
  for(const button of menu.querySelectorAll('[data-admin-tab]')){
    if(button.dataset.adminTab===active?.id)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');
  }
  if(!inAdmin()||!available.length)return;
  const query=new URLSearchParams(adminDestination(params.toString()).split('?')[1]||'');
  query.set('embedded','1');
  if(!area&&active)query.set('area',active.area);
  const search=query.toString();
  if(search!==loadedSearch){loadedSearch=search;frame.src='/pages/administracao-avancada.html?'+search;}
}
function updateAccess(){
  const preview=window.ADTIS_BRIDGE_STATUS==='preview';
  available=preview?adminAreas:adminTabs(window.ADTIS_ADMIN_SESSION);
  link.hidden=!available.length;link.inert=!available.length;
  menu.replaceChildren();
  for(const item of available){
    const button=document.createElement('button');button.type='button';button.dataset.adminTab=item.id;
    button.className='adtis-admin-subitem';button.title=item.label;button.setAttribute('aria-label',item.label);
    const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');
    icon.setAttribute('viewBox','0 0 24 24');icon.setAttribute('aria-hidden','true');
    const path=document.createElementNS(icon.namespaceURI,'path');path.setAttribute('d','m9 5 7 7-7 7');icon.append(path);
    const text=document.createElement('span');text.className='adtis-nav-text';text.textContent=item.label;
    const compact=document.createElement('span');compact.className='adtis-admin-short';compact.textContent=compactAdminLabels[item.id];compact.setAttribute('aria-hidden','true');
    button.append(icon,text,compact);button.onclick=()=>window.adtisOpenAdministration('?area='+item.area);menu.append(button);
  }
  selectCurrent();
}
window.adtisOpenAdministration=search=>{
  if(!available.length)return;
  const destination=adminDestination(search);
  history.replaceState(null,'',destination);
  window.adtisMostrarPainel?.('administracao',false);
  selectCurrent();
};
window.addEventListener('hashchange',selectCurrent);
window.addEventListener('adtis:panel-changed',selectCurrent);
window.addEventListener('adtis:admin-access',updateAccess);
window.addEventListener('message',event=>{
  if(event.origin!==location.origin||event.source!==frame.contentWindow||event.data?.type!=='adtis:admin-selected')return;
  if(!inAdmin()||typeof event.data.search!=='string'||normalized(event.data.search)!==normalized(loadedSearch))return;
  const item=available.find(a=>a.id===event.data.tab);if(!item)return;
  const params=selectedParams();params.set('area',item.area);
  if(item.id==='reports'&&event.data.clearCompany===true)params.delete('empresa');
  history.replaceState(null,'',adminDestination(params.toString()));
  loadedSearch=new URLSearchParams({...Object.fromEntries(params),embedded:'1'}).toString();
  selectCurrent();
});
// React may reapply template attributes when the overview receives its initial
// projection. Keep the selected administrative panel authoritative afterward.
const observer=new MutationObserver(enforcePanel);
observer.observe(document.getElementById('adtis-workspace'),{subtree:true,attributes:true,attributeFilter:['hidden','aria-current']});
document.addEventListener('click',event=>{
  const anchor=event.target.closest('a[href]');if(!anchor)return;
  const url=new URL(anchor.href,location.origin);
  if(url.origin!==location.origin||url.pathname!=='/pages/administracao-avancada.html')return;
  event.preventDefault();window.adtisOpenAdministration(url.search);
});
updateAccess();
