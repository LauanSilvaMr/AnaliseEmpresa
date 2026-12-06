import {memo,useEffect,useRef,useState} from 'react';
import {createRoot,type Root} from 'react-dom/client';
import {ReferenceView} from './ReferenceView';
import {referenceStyles,integrationStyles} from './reference-styles';
import {startTechnicalPanel} from './reference-engine.js';
import {initialFromMethod,methodFromDraft} from './bridge';
import {prepareMethod} from '../../admin/methodology-model.js';
import type {Method,Session,TechnicalDraft,TechnicalHost} from './types';
const View=memo(ReferenceView);
const account=()=>sessionStorage.getItem('adtis-account-tab-v1')||'legacy';
async function api(path:string,body?:unknown):Promise<any>{
 const response=await fetch(path,{method:body===undefined?'GET':'POST',credentials:'same-origin',cache:'no-store',headers:{'X-ADTIS-Account':account(),...(body===undefined?{}:{'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()})},...(body===undefined?{}:{body:JSON.stringify(body)})});
 const data=await response.json().catch(()=>null);
 if(!response.ok||!data)throw Object.assign(new Error(data?.message||data?.detail||'Operação indisponível.'),{code:data?.code,status:response.status});
 return data;
}
function Panel(){
 const element=useRef<HTMLDivElement>(null);
 const [record,setRecord]=useState<{base:Method;version:number;session:Session}|null>(null);
 const [notice,setNotice]=useState('Carregando metodologia…');
 useEffect(()=>{
  let active=true;
  Promise.all([api('/api/session'),api('/api/disec/methods')]).then(([session,data])=>{
   if(!active)return;
   const current=data.items?.[0];const base=current?.config||data.initial;
   if(!base)throw Error('Nenhuma metodologia disponível.');
   setRecord({base,version:current?.version??0,session});
   setNotice(initialFromMethod(base)?'':`Rascunho do modelo enviado · versão oficial ${current?.version??'inicial'} preservada até a publicação.`);
  }).catch(error=>{if(active)setNotice(error.message);});
  return ()=>{active=false;};
 },[]);
 useEffect(()=>{
  const root=element.current?.querySelector<HTMLElement>('.panel-surface');
  if(!record||!root)return;
  const can=(action:string)=>record.session.activeContext?.type==='INTERNAL'&&record.session.capabilities?.some(c=>c.action===action&&c.context==='INTERNAL'&&c.scope?.type==='GLOBAL');
  const editable=Boolean(can('methodology.manage')&&can('criteria.manage'));
  const host:TechnicalHost={initial:initialFromMethod(record.base),editable,
   publish:editable?async(draft:TechnicalDraft,reason:string)=>{
    const config=prepareMethod(methodFromDraft(record.base,draft));
    const input=root.querySelector<HTMLInputElement>('#pubpassword');const password=input?.value||'';
    if(!password)throw Error('Confirme sua senha para publicar a nova versão.');
    try{
     try{await api('/api/auth/reauthenticate',{password});}catch(error:any){
      if(error.code!=='MFA_REAUTH_REQUIRED')throw error;
      const {completeMfa}=await import('../../access/mfa-dialog.js');
      await completeMfa((path:string,options:any={})=>api(path,options.body),{password});
     }
     const saved=await api('/api/disec/methods',{config,baseVersion:record.version,reason});
     record.base=saved.config||config;record.version=saved.version;
     window.dispatchEvent(new CustomEvent('adtis:domain-invalidated',{detail:{domain:'methodology'}}));
     return saved.version;
    }finally{if(input)input.value='';}
   }:undefined,
   published:version=>setNotice(`Versão ${version} publicada no sistema.`)
  };
  return startTechnicalPanel(root,host);
 },[record]);
 return <><style>{referenceStyles+integrationStyles}</style>{notice&&<p className="host-notice" role="status">{notice}</p>}{record?<div ref={element}><View/></div>:<button onClick={()=>location.reload()}>Atualizar</button>}</>;
}
let mounted:{element:HTMLElement;root:Root}|null=null;
function mount(){
 const element=document.getElementById('adtis-methodology-root');if(!element||element===mounted?.element)return;
 mounted?.root.unmount();
 const shadow=element.shadowRoot||element.attachShadow({mode:'open'});
 const target=document.createElement('div');shadow.append(target);
 const root=createRoot(target);root.render(<Panel/>);mounted={element,root};
}
function start(){mount();new MutationObserver(mount).observe(document.body,{childList:true,subtree:true});}
const shell=(window as Window&{adtisShellReady?:Promise<boolean>}).adtisShellReady;
if(shell)shell.then(start,start);else window.addEventListener('adtis:shell-mounted',start,{once:true});
