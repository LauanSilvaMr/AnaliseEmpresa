import {completeMfa} from './mfa-dialog.js';
export function parseContinuityLink(hash){const m=String(hash||'').match(/^#(renew|transition)\/([a-f0-9]{64})$/);return m?{mode:m[1],challengeToken:m[2]}:null;}
export function continuityAccountSlot(value){return value==='legacy'||/^[a-f0-9]{32}$/.test(value||'')?value:null;}
if(typeof document!=='undefined'){
 const title=document.getElementById('title'),detail=document.getElementById('detail'),content=document.getElementById('content'),error=document.getElementById('error');
 let link=parseContinuityLink(location.hash),mode=link?.mode||(new URLSearchParams(location.search).get('mode')==='transition'?'transition':'renew'),challengeToken=link?.challengeToken||null;
 link=null;
 if(location.hash)history.replaceState(null,'',location.pathname+'?mode='+mode);
 let current=0,leaving=false,busy=false,slot=null,email='',protocol='',newLogin='',snapshot=null,renewAfter=0;
 const pending=new Set(),live=g=>!leaving&&current===g;
 try{slot=continuityAccountSlot(new URLSearchParams(location.search).get('account'))||continuityAccountSlot(sessionStorage.getItem('adtis-account-tab-v1'));}catch{}
 function clearInputs(){content.querySelectorAll('input').forEach(x=>{x.value='';});}
 function clearSecrets(){challengeToken=null;email='';protocol='';newLogin='';snapshot=null;clearInputs();}
 function show(heading,description){clearInputs();title.textContent=heading;detail.textContent=description;content.replaceChildren();error.textContent='';}
 async function api(path,options={}){
  const generation=current,controller=new AbortController();pending.add(controller);
  try{
   const response=await fetch(path,{method:options.body===undefined?'GET':'POST',credentials:'same-origin',cache:'no-store',redirect:'error',signal:controller.signal,
    headers:{...(slot?{'X-ADTIS-Account':slot}:{}),...(options.body===undefined?{}:{'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()})},...(options.body===undefined?{}:{body:JSON.stringify(options.body)})});
   const data=await response.json().catch(()=>null);
   if(!live(generation))throw Error('Página encerrada.');
   if(!response.ok||!data){const e=Error(data?.message||data?.detail||'Não foi possível concluir. Confira os dados e tente novamente.');e.code=data?.code;e.status=response.status;throw e;}return data;
  }finally{pending.delete(controller);}
 }
 function field(form,label,name,{type='text',value='',...attrs}={}){const wrap=document.createElement('label'),input=document.createElement('input');wrap.textContent=label;input.name=name;input.type=type;input.value=value;input.required=true;for(const [k,v]of Object.entries(attrs))input.setAttribute(k,v);wrap.append(input);form.append(wrap);return input;}
 function button(text,action,secondary=true){const b=document.createElement('button');b.type='button';b.textContent=text;if(secondary)b.className='secondary';b.onclick=()=>{if(!busy&&!leaving)action();};content.append(b);return b;}
 function form(text,run){const f=document.createElement('form'),submit=document.createElement('button');submit.type='submit';submit.textContent=text;content.append(f);f.onsubmit=async e=>{
  e.preventDefault();if(busy||leaving)return;busy=true;submit.disabled=true;error.textContent='';const generation=current;
  try{await run(Object.fromEntries(new FormData(f)));}catch(err){if(live(generation))error.textContent=err.message||'Não foi possível concluir. Tente novamente.';}finally{if(live(generation)){busy=false;submit.disabled=false;f.querySelectorAll('input[type="password"],input[name="code"]').forEach(x=>{x.value='';});}}
 };return {f,finish(){f.append(submit);}};}
 function otp(f){field(f,'Código recebido por e-mail','code',{inputmode:'numeric',autocomplete:'one-time-code',pattern:'[0-9]{8}',minlength:'8',maxlength:'8'});}
 function mail(f,name,value,label='E-mail completo'){field(f,label,name,{type:'email',value,autocomplete:'email',maxlength:'100',placeholder:name==='newLogin'?'nome.sobrenome@adtis.org.br':'voce@empresa.com.br'});}
 function protocolField(f){field(f,'Protocolo da solicitação','protocol',{value:protocol,autocomplete:'off',maxlength:'38',pattern:'[Aa][Dd][Tt][Ii][Ss]-[a-fA-F0-9]{32}'});}
 function password(f){field(f,'Senha atual','password',{type:'password',autocomplete:'current-password',maxlength:'1024'});}
 async function freshPassword(value){try{await api('/api/auth/reauthenticate',{body:{password:value}});}catch(err){if(err.code!=='MFA_REAUTH_REQUIRED')throw err;await completeMfa(api,{password:value});await api('/api/auth/reauthenticate',{body:{password:value}});}}
 function renewStart(){
  show('Renove seu acompanhamento','Confirme o mesmo e-mail utilizado no cadastro e o protocolo da solicitação. Se os dados corresponderem a um cadastro elegível, você receberá um código. O novo acompanhamento vale por 48 horas após a confirmação.');
  const {f,finish}=form('Solicitar código',async data=>{email=data.email.trim();protocol=data.protocol.trim();const result=await api('/api/identity/registration/tracking/renew',{body:{email,protocol}});challengeToken=result.challengeToken;renewAfter=Date.now()+result.resendAfterSeconds*1000;renewConfirm();});mail(f,'email',email);protocolField(f);finish();
 }
 function renewConfirm(){
  show('Confirme o acompanhamento','Se os dados corresponderem à solicitação, o código será encaminhado ao endereço já verificado. Digite os oito dígitos em até dez minutos.');
  const {f,finish}=form('Confirmar e acompanhar',async data=>{
   email=data.email.trim();protocol=data.protocol.trim();const result=await api('/api/identity/registration/tracking/renew/confirm',{body:{challengeToken,email,protocol,code:data.code}});
   const trackingToken=result.trackingToken;clearSecrets();show('Acompanhamento renovado','Guarde seu link privado em um local seguro. Ele permite consultar e responder ao complemento durante as próximas 48 horas. Não compartilhe o link.');
   const a=document.createElement('a');a.className='action';a.textContent='Acompanhar minha solicitação';a.href='/pages/acesso.html?mode=status#solicitacao/'+trackingToken;content.append(a);
  });mail(f,'email',email);protocolField(f);otp(f);finish();
  button('Solicitar outro código',()=>{if(Date.now()<renewAfter){error.textContent='Aguarde um minuto entre as solicitações de código.';return;}challengeToken=null;renewStart();});
 }
 function transitionStart(){
  show('Use sua identidade institucional','A alteração mantém seus dados e permissões. Confirme uma caixa em adtis.org.br e sua senha atual. Ao concluir, todas as sessões desta conta serão encerradas.');
  const account=document.createElement('p');account.textContent='Conta selecionada: '+(snapshot?.actor?.name||snapshot?.login||'');content.append(account);
  const {f,finish}=form('Solicitar confirmação da nova identidade',async data=>{
   newLogin=data.newLogin.trim();let result;
   try{result=await api('/api/identity/principal/transition',{body:{newLogin,password:data.password}});}catch(err){if(err.code!=='MFA_REAUTH_REQUIRED')throw err;await completeMfa(api,{password:data.password});result=await api('/api/identity/principal/transition',{body:{newLogin,password:data.password}});}
   challengeToken=result.challengeToken;renewAfter=Date.now()+result.resendAfterSeconds*1000;transitionConfirm();
  });mail(f,'newLogin',newLogin,'Nova identidade institucional');password(f);finish();
 }
 function transitionConfirm(){
  show('Confirme a nova identidade','Informe o endereço escolhido, o código recebido por e-mail e sua senha atual. A confirmação também pode solicitar seu autenticador. Ao concluir, entre novamente com a identidade institucional.');
  const account=document.createElement('p');account.textContent='Conta selecionada: '+(snapshot?.actor?.name||snapshot?.login||'');content.append(account);
  const {f,finish}=form('Concluir alteração e encerrar sessões',async data=>{
   newLogin=data.newLogin.trim();await freshPassword(data.password);
   await api('/api/identity/principal/transition/confirm',{body:{challengeToken,newLogin,code:data.code}});
   clearSecrets();show('Identidade institucional confirmada','As sessões desta conta foram encerradas. Entre novamente usando sua identidade institucional e a senha atual.');
   const a=document.createElement('a');a.className='action';a.href='/';a.textContent='Entrar novamente';content.append(a);
  });mail(f,'newLogin',newLogin,'Nova identidade institucional');otp(f);password(f);finish();
  button('Solicitar uma nova confirmação',()=>{if(Date.now()<renewAfter){error.textContent='Aguarde um minuto entre as solicitações de código.';return;}challengeToken=null;transitionStart();});
 }
 async function startTransition(){
  const generation=current;
  try{
   const accounts=await api('/api/auth/accounts');if(!live(generation))return;
   const eligible=(accounts.items||[]).filter(item=>item.actor?.id!=='lsnADMIN'&&continuityAccountSlot(item.slot));
   if(!eligible.length)throw Error('Entre com sua conta legada para alterar a identidade. A conta original do sistema não pode ser alterada.');
   async function choose(selected){slot=selected;snapshot=await api('/api/identity/me');if(!live(generation))return;
    if(!snapshot.login||/@adtis\.org\.br$/i.test(snapshot.login))throw Error('Esta conta já utiliza uma identidade institucional.');
    if(challengeToken)transitionConfirm();else transitionStart();
   }
   if(eligible.length===1){await choose(eligible[0].slot);return;}
   show('Escolha sua conta','Selecione a conta legada que iniciou a confirmação. A prova enviada por e-mail permanece vinculada à sessão original.');
   const {f,finish}=form('Continuar com esta conta',data=>choose(data.account)),label=document.createElement('label'),select=document.createElement('select');label.textContent='Conta';select.name='account';select.setAttribute('aria-label','Conta');select.required=true;
   const placeholder=document.createElement('option');placeholder.value='';placeholder.textContent='Selecione a conta';select.append(placeholder);
   for(const item of eligible){const o=document.createElement('option');o.value=item.slot;o.textContent=item.actor.name+' · '+item.actor.id;select.append(o);}label.append(select);f.append(label);finish();
  }catch(err){if(live(generation)){show('Confirme o acesso à sua conta',err.message);button('Consultar novamente',startTransition);}}
 }
 addEventListener('pagehide',()=>{leaving=true;current++;for(const c of pending)c.abort();pending.clear();clearSecrets();content.replaceChildren();error.textContent='';document.querySelectorAll('dialog').forEach(d=>{d.querySelectorAll('input').forEach(i=>{i.value='';});d.remove();});});
 addEventListener('pageshow',event=>{if(event.persisted){show('Página encerrada','Reabra seu link privado ou inicie uma nova confirmação para continuar.');}});
 if(mode==='transition')startTransition();else if(challengeToken)renewConfirm();else renewStart();
}
