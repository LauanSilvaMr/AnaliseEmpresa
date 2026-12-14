import {memo,useEffect,useRef,useState} from 'react';
import {createRoot,type Root} from 'react-dom/client';
import {ReferenceView} from './ReferenceView';
import {referenceStyles,integrationStyles} from './reference-styles';
import {startTechnicalPanel} from './reference-engine.js';
import {initialFromMethod,methodFromDraft} from './bridge';
import {prepareMethod} from '../../admin/methodology-model.js';
import {isMeta4} from '../../../../shared/disec-method.mjs';
import type {Method,Session,TechnicalDraft,TechnicalHost} from './types';
import {MethodologyProposal} from './MethodologyProposal';
import {GovernancaCompleta} from './GovernancaCompleta';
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
 const currentVersionRef=useRef<number>(0);
 const [record,setRecord]=useState<{base:Method;version:number;session:Session}|null>(null);
 const [notice,setNotice]=useState('Carregando metodologia…');
 useEffect(()=>{
  let active=true;
  const loadMethod=(onlyIfNewer=false)=>{
   Promise.all([api('/api/session'),api('/api/disec/methods')]).then(([session,data])=>{
    if(!active)return;
    // Só a metodologia Meta 4 é base de edição; versão anterior (escala 0 a 5) cede lugar à configuração Meta 4.
    const current=data.items?.[0];const base=current&&isMeta4(current.config)?current.config:data.initial;
    if(!base)throw Error('Nenhuma metodologia disponível.');
    const nextVersion=current?.version??0;
    if(onlyIfNewer&&nextVersion===currentVersionRef.current)return;
    currentVersionRef.current=nextVersion;
    setRecord({base,version:nextVersion,session});
    setNotice(initialFromMethod(base)?'':`Rascunho do modelo enviado · versão oficial ${current?.version??'inicial'} preservada até a publicação.`);
   }).catch(error=>{if(active&&!onlyIfNewer)setNotice(error.message);});
  };
  loadMethod(false);
  const onDomainInvalidated=(ev:Event)=>{
   const detail=(ev as CustomEvent<{domains?:unknown;domain?:unknown}>).detail;
   const domains=Array.isArray(detail?.domains)?detail.domains:(typeof detail?.domain==='string'?[detail.domain]:[]);
   if(domains.includes('methodology'))loadMethod(true);
  };
  window.addEventListener('adtis:domain-invalidated',onDomainInvalidated);
  return ()=>{active=false;window.removeEventListener('adtis:domain-invalidated',onDomainInvalidated);};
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
     record.base=saved.config||config;record.version=saved.version;currentVersionRef.current=saved.version;
     window.dispatchEvent(new CustomEvent('adtis:domain-invalidated',{detail:{domain:'methodology'}}));
     return saved.version;
    }finally{if(input)input.value='';}
   }:undefined,
   published:version=>setNotice(`Versão ${version} publicada no sistema.`)
  };
  return startTechnicalPanel(root,host);
 },[record]);
 const proposalEditable=Boolean(record?.session.activeContext?.type==='INTERNAL'&&['methodology.manage','criteria.manage'].every(action=>record.session.capabilities?.some(c=>c.action===action&&c.context==='INTERNAL'&&c.scope?.type==='GLOBAL')));
 return <><style>{referenceStyles+integrationStyles}</style>{notice&&<p className="host-notice" role="status">{notice}</p>}{record?<>{(()=>{const ativar=async(config:any,reason:string,password:string)=>{
   try{await api('/api/auth/reauthenticate',{password});}catch(error:any){
    if(error.code!=='MFA_REAUTH_REQUIRED')throw error;
    const {completeMfa}=await import('../../access/mfa-dialog.js');
    await completeMfa((path:string,options:any={})=>api(path,options.body),{password});
   }
   const saved=await api('/api/disec/methods',{config,baseVersion:record.version,reason});
   currentVersionRef.current=saved.version;
   setRecord({...record,base:saved.config||config,version:saved.version});
   setNotice(`Versão ${saved.version} ativada para avaliações novas.`);
   window.dispatchEvent(new CustomEvent('adtis:domain-invalidated',{detail:{domain:'methodology'}}));
 };return <><MethodologyProposal key={record.version} base={record.base} version={record.version} editable={proposalEditable} activate={ativar}/><GovernancaCompleta key={'completa-'+record.version} base={record.base} version={record.version} editable={proposalEditable} activate={ativar}/></>;})()}<div ref={element}><View/></div></>:<button onClick={()=>location.reload()}>Atualizar</button>}</>;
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
