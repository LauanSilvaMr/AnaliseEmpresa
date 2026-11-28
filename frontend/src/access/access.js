import { loginIdentity } from './login-identity.js';
// Token exclusivamente em memória; o servidor decide cada etapa.
export function parseAccessLink(hash){
 const m=String(hash||'').match(/^#acesso\/(invite|recovery)\/([a-f0-9]{64})$/);
 return m?{purpose:m[1]==='invite'?'INVITE':'RECOVERY',token:m[2]}:null;
}
export function parseRegistrationTrackingLink(hash){
 const match=String(hash||'').match(/^#solicitacao\/([a-f0-9]{64})$/);
 return match?match[1]:null;
}
export function accessStage(info){
 if(!info||!['INVITE','RECOVERY'].includes(info.purpose))throw Error('Link inválido.');
 if(info.requiresEmailVerification&&!info.emailVerified)return 'email';
 if(info.requiresActivationPhrase&&!info.activationPhraseVerified)return 'phrase';
 return 'password';
}
export function activationMessage(status){
 return ({
 PENDING_APPROVAL:'Cadastro confirmado. Aguarde a aprovação administrativa. A conta ainda não tem acesso ao sistema.',
 WAITING_START:'Identidade confirmada. O acesso estará disponível a partir do prazo autorizado.',
 PASSWORD_UPDATED:'Senha atualizada. Entre novamente com sua nova senha.',
 ACTIVE:'Identidade confirmada. Entre com sua conta; o acesso respeita as permissões concedidas.'
 })[status]||'Solicitação processada. Consulte o administrador para confirmar a situação do acesso.';
}
if(typeof document!=='undefined'){
 const title=document.getElementById('title'),detail=document.getElementById('detail'),content=document.getElementById('content'),error=document.getElementById('error');
 let link=parseAccessLink(location.hash);
 let trackingLink=parseRegistrationTrackingLink(location.hash);
 const hadHash=Boolean(location.hash);
 let token=link?.token||null,info=null,busy=false;
 let purpose=link?.purpose;link=null;
 let registration=null,countdown=null,lifecycle=0,leaving=false,trackingSecret=null;
 const live=generation=>!leaving&&generation===lifecycle;
 const params=new URLSearchParams(location.search),mode=params.get('mode'),rawPublication=params.get('publication');
 const publication=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(rawPublication||'')?rawPublication:null;
 if(hadHash)history.replaceState(null,'',location.pathname+(trackingLink?'?mode=status':''));
 async function post(path,body){
  const generation=lifecycle;
  const response=await fetch(path.startsWith('/api/')?path:'/api/identity/'+path,{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const value=await response.json().catch(()=>null);
  if(!live(generation))throw Error('Página encerrada.');
  if(!response.ok||!value){const problem=Error(value?.message||value?.detail||'Não foi possível concluir a solicitação. Tente novamente.');problem.code=value?.code;throw problem;}
  return value;
 }
 function page(heading,description){clearInterval(countdown);title.textContent=heading;detail.textContent=description;content.replaceChildren();error.textContent='';document.body.dataset.accessStage='';}
 function field(form,label,name,type='text',attrs={}){
  const wrapper=document.createElement('label');wrapper.textContent=label;
  const input=document.createElement('input');input.type=type;input.name=name;input.required=true;
  for(const [k,v] of Object.entries(attrs))input.setAttribute(k,v);
  wrapper.append(input);form.append(wrapper);return input;
 }
 function form(action,submit){
  const f=document.createElement('form'),b=document.createElement('button');b.type='submit';b.textContent=action;
  f.addEventListener('submit',async e=>{
   e.preventDefault();if(busy||leaving)return;const generation=lifecycle;busy=true;b.disabled=true;error.textContent='';
   try{await submit(Object.fromEntries(new FormData(f)));}catch(e){if(!live(generation))return;if(e.code==='EMAIL_VERIFICATION_REQUIRED'&&token)await refresh();if(live(generation))error.textContent=e.message||'Falha na comunicação. Tente novamente.';}finally{if(live(generation)){busy=false;b.disabled=false;}}
  });
  content.append(f);return{f,finish(){f.append(b);}};
 }
 function success(heading,message){
  token=null;info=null;page(heading,message);document.body.dataset.accessStage='complete';
  const a=document.createElement('a');a.href='/';a.className='action';a.textContent='Ir para o acesso principal';content.append(a);
 }
 async function refresh(){
  const generation=lifecycle;
  try{
   info=await post('access-info',{token});
   if(info.purpose!==purpose)throw Error('Link incompatível com a solicitação.');
   renderStage();
  }catch(e){
   if(!live(generation))return;
   page('Não foi possível continuar',e.message||'Link inválido ou expirado.');
   const b=document.createElement('button');b.type='button';b.textContent='Consultar novamente';b.onclick=()=>{b.disabled=true;refresh();};content.append(b);
  }
 }
 function renderStage(){
  if(info.requiresInstitutionalRegistration){
   page('Continue pelo cadastro institucional','Este convite de captação precisa ser atualizado. Confirme o e-mail por código e aguarde a análise administrativa para obter acesso.');
   const start=document.createElement('a');start.className='action';start.textContent='Iniciar cadastro institucional';start.href='/pages/acesso.html?mode=register&publication='+encodeURIComponent(info.publicationSlug);content.append(start);return;
  }
  const step=accessStage(info);
  if(step==='email'){
   page('Confirme seu e-mail',registration?'Se a solicitação puder ser processada, o código será encaminhado para '+registration.email+'. Digite os oito dígitos aqui. A verificação não concede acesso ao sistema.':'Informe o endereço usado na solicitação e o código de oito dígitos recebido. Confira também a pasta de spam.');
   const {f,finish}=form('Verificar código',async data=>{await post('verify-email',{token,email:registration?.email||data.email.trim(),code:data.code});await refresh();});
   if(!registration)field(f,'E-mail','email','email',{maxlength:'100',autocomplete:'email'});
   const code=field(f,'Código de verificação','code','text',{inputmode:'numeric',autocomplete:'one-time-code',pattern:'[0-9]{8}',minlength:'8',maxlength:'8'});
   code.addEventListener('paste',event=>{
    const pasted=event.clipboardData?.getData('text').trim().replace(/[\s-]+/g,'');
    if(!/^[0-9]{8}$/.test(pasted||''))return;
    event.preventDefault();
    code.value=pasted;
   });
   finish();
   if(registration){
    const status=document.createElement('p');status.className='otp-validity';status.setAttribute('role','timer');status.setAttribute('aria-live','off');
    const resend=document.createElement('button');resend.type='button';resend.className='secondary';resend.textContent='Reenviar código';
    const update=()=>{const left=Math.max(0,Math.ceil((registration.expiresAt-Date.now())/1000)),wait=Math.max(0,Math.ceil((registration.resendAt-Date.now())/1000));status.textContent=left?'Código válido por até '+Math.floor(left/60)+':'+String(left%60).padStart(2,'0')+'. Reenvio '+(wait?'em '+wait+' segundos.':'disponível.'):'Prazo encerrado. Solicite o reenvio do código.';resend.disabled=busy||wait>0;};
    resend.onclick=async()=>{if(busy||leaving)return;const generation=lifecycle;busy=true;resend.disabled=true;error.textContent='';try{const result=await post('registration/resend',{token});registration.expiresAt=Date.now()+result.expiresInSeconds*1000;registration.resendAt=Date.now()+result.resendAfterSeconds*1000;code.value='';code.focus();}catch(e){if(live(generation))error.textContent=e.message;}finally{if(live(generation)){busy=false;update();}}};
    const correct=document.createElement('button');correct.type='button';correct.className='secondary';correct.textContent='Corrigir identidade';correct.onclick=()=>{lifecycle++;busy=false;token=null;info=null;requestForm();};
    content.append(status,resend,correct);update();countdown=setInterval(update,1000);
   }
  }else if(step==='phrase'){
   page('Confirme a palavra-chave','Use a palavra-chave de ativação informada pelo responsável autorizado.');
   const {f,finish}=form('Confirmar palavra-chave',async data=>{await post('verify-phrase',{token,phrase:data.phrase});await refresh();});
   field(f,'Palavra-chave','phrase','password',{minlength:'16',maxlength:'256',autocomplete:'off'});finish();
  }else{
   const existing=info.purpose==='INVITE'&&info.existingCredential;
   page(existing?'Confirme sua senha':info.purpose==='RECOVERY'?'Redefina sua senha':'Defina sua senha',existing?'Confirme a senha da sua conta existente para aceitar a solicitação.':'Use pelo menos 12 caracteres e não reutilize senhas de outros serviços.');
   const {f,finish}=form(existing?'Aceitar solicitação':'Confirmar senha',async data=>{
    if(!existing&&data.password!==data.passwordConfirmation)throw Error('A confirmação da senha não confere.');
    const body={token,password:data.password};
    if(!existing)body.passwordConfirmation=data.passwordConfirmation;
    if(data.name)body.name=data.name.trim();
    if(info.requiresConsent){body.termsAccepted=data.termsAccepted==='on';body.privacyAcknowledged=data.privacyAcknowledged==='on';}
    const continuation=token,result=await post('accept',body);
    success('Solicitação concluída',activationMessage(result.activationStatus)+(result.protocol?' Protocolo: '+result.protocol+'.':''));
    if(result.protocol){trackingSecret=continuation;const note=document.createElement('p');note.textContent='Guarde seu link privado de acompanhamento. Ele expira com a solicitação original, até 48 horas após seu envio. Não compartilhe o link.';const open=document.createElement('button');open.type='button';open.className='secondary';open.textContent='Acompanhar solicitação';open.onclick=()=>renderTracking(trackingSecret);content.append(note,open,trackingAnchor());}
   });
   if(!existing&&info.purpose==='INVITE'){const n=field(f,'Nome completo','name','text',{maxlength:'100',autocomplete:'name'});n.value=info.fullName||'';}
   field(f,existing?'Senha atual':'Nova senha','password','password',{autocomplete:existing?'current-password':'new-password',...(!existing?{minlength:'12'}:{}),maxlength:'1024'});
   if(!existing)field(f,'Confirme a nova senha','passwordConfirmation','password',{autocomplete:'new-password',minlength:'12',maxlength:'1024'});
   if(info.requiresConsent){
    const policies=document.createElement('details'),summary=document.createElement('summary'),copy=document.createElement('p');
    summary.textContent='Termos de uso e política de privacidade';
    copy.textContent='Versão 26/11/2026. O acesso é pessoal, condicionado à aprovação e às permissões concedidas. Proteja suas credenciais e utilize os dados somente nas finalidades autorizadas. Nome, identidade, telefone, organização, finalidade e eventos de segurança são registrados para verificar a identidade, analisar o acesso e manter a auditoria institucional. A solicitação não cria uma caixa de e-mail. Para exercer direitos sobre seus dados ou esclarecer as regras de retenção, procure o responsável institucional antes de continuar.';
    policies.append(summary,copy);f.append(policies);
    field(f,'Aceito os termos de uso','termsAccepted','checkbox');
    field(f,'Li a política de privacidade','privacyAcknowledged','checkbox');
   }
   finish();
  }
  document.body.dataset.accessStage=step;
 }
 function requestForm(){
  const register=mode==='register';
  if(register&&rawPublication&&!publication){page('Chamada inválida','Solicite ao responsável um link válido para o cadastro institucional.');return;}
  page(register?'Solicite acesso institucional':'Recupere seu acesso',register?'ADTIS ID · Identificação, verificação de e-mail e análise administrativa. Você precisa de uma caixa @adtis.org.br já provisionada. Se ainda não possui uma, solicite ao responsável institucional.':'Informe a identidade vinculada à conta. Por segurança, não confirmamos se o endereço está cadastrado.');
  if(register){const mailbox=document.createElement('a');mailbox.href='/pages/caixa-institucional.html';mailbox.className='action secondary';mailbox.textContent='Solicitar caixa institucional';content.append(mailbox);}
  const {f,finish}=form(register?'Continuar para verificação':'Solicitar recuperação',async data=>{
   if(register){
    const email=data.email.trim().toLowerCase()+'@adtis.org.br';
    const result=await post(publication?'/api/captacao/register':'registration/start',{email,name:data.name,phone:data.phone,organization:data.organization,purpose:data.purpose,...(publication?{slug:publication}:{})});
    if(result.queued!==true||!result.continuationToken)throw Error('O servidor não confirmou a solicitação.');
    token=result.continuationToken;purpose='INVITE';registration={...data,email,expiresAt:Date.now()+result.expiresInSeconds*1000,resendAt:Date.now()+result.resendAfterSeconds*1000};
    info={purpose:'INVITE',requiresEmailVerification:true,emailVerified:false,requiresConsent:true};renderStage();
   }else{
    const result=await post('recovery',{login:loginIdentity(data.email)});
    if(result.queued!==true)throw Error('O servidor não confirmou a solicitação.');
    success('Solicitação recebida','Se a solicitação puder ser processada, o e-mail será encaminhado pela fila de entrega. Isso não confirma o recebimento. Verifique sua caixa de entrada.');
   }
  });
  if(register){
   const name=field(f,'Nome completo','name','text',{maxlength:'100',autocomplete:'name'});name.value=registration?.name||'';
   const input=field(f,'Identidade institucional','email','text',{maxlength:'77',autocomplete:'username',autocapitalize:'none',spellcheck:'false',pattern:'[A-Za-z0-9]+(?:[.][A-Za-z0-9]+)*',minlength:'3','aria-describedby':'identity-help','aria-label':'Identidade institucional'});
   const group=document.createElement('span');group.className='institutional-field';input.replaceWith(group);group.append(input);
   const suffix=document.createElement('span');suffix.textContent='@adtis.org.br';suffix.setAttribute('aria-hidden','true');group.append(suffix);
   input.value=(registration?.email||'').split('@')[0];
   input.addEventListener('input',()=>{const match=input.value.trim().match(/^([^@]+)@adtis\.org\.br$/i);if(match)input.value=match[1].toLowerCase();input.setCustomValidity(input.value.includes('@')?'Use somente a identidade @adtis.org.br.':'');});
   const hint=document.createElement('small');hint.id='identity-help';hint.textContent='Use letras sem acentos, números e pontos. Você também pode colar o endereço institucional completo.';f.append(hint);
   field(f,'Telefone','phone','tel',{maxlength:'30',minlength:'8',autocomplete:'tel'}).value=registration?.phone||'';
   field(f,'Instituição ou organização','organization','text',{maxlength:'150',minlength:'2',autocomplete:'organization'}).value=registration?.organization||'';
   field(f,'Finalidade da solicitação','purpose','text',{maxlength:'500',minlength:'8'}).value=registration?.purpose||'';
  }else field(f,'Identidade de acesso ou e-mail legado','email','text',{maxlength:'100',autocomplete:'username'});
  finish();document.body.dataset.accessStage=register?'register':'recovery';
 }

 function trackingAnchor(){const anchor=document.createElement('a');anchor.className='action';anchor.textContent='Link de acompanhamento';anchor.href='/pages/acesso.html?mode=status#solicitacao/'+trackingSecret;return anchor;}
 function trackingForm(){
  page('Acompanhe sua solicitação','Abra o link privado guardado ao concluir o cadastro ou informe o link ou código abaixo. O protocolo e o e-mail permitem iniciar uma nova verificação, necessária para renovar o acompanhamento.');
  const {f,finish}=form('Consultar solicitação',async data=>{
   let secret=data.tracking.trim();
   if(!/^[a-f0-9]{64}$/.test(secret)){try{const url=new URL(secret,location.origin);secret=url.origin===location.origin&&url.pathname===location.pathname?parseRegistrationTrackingLink(url.hash):null;}catch{secret=null;}}
   if(!secret)throw Error('Informe seu link ou código de acompanhamento válido.');
   await renderTracking(secret);
  });
  field(f,'Link ou código de acompanhamento','tracking','password',{maxlength:'2048',autocomplete:'off',spellcheck:'false'});finish();const renew=document.createElement('a');renew.href='/pages/identity-continuity.html';renew.className='action secondary';renew.textContent='Renovar acompanhamento com nova verificação';content.append(renew);document.body.dataset.accessStage='tracking-entry';
 }
 async function renderTracking(secret){
  if(leaving||!secret)return;
  const generation=++lifecycle;busy=false;trackingSecret=secret;
  page('Consultando solicitação','Verificando seu link de acompanhamento.');document.body.dataset.accessStage='tracking-loading';
  try{
   const data=await post('registration/status',{token:secret});
   const complement=await post('registration/complement',{token:secret});
   data.state=complement.state;
   if(!live(generation))return;
   page('Acompanhe sua solicitação','A consulta informa a análise administrativa. Ela não concede acesso ao sistema nem confirma permissões.');
   const state=document.createElement('p');state.id='tracking-state';state.dataset.state=data.state;state.textContent=({PENDING_REVIEW:'Em análise administrativa',COMPLEMENT_REQUIRED:'Complemento cadastral solicitado',APPROVED:'Solicitação aprovada',REJECTED:'Solicitação rejeitada'})[data.state]||'Situação indisponível';state.setAttribute('role','status');
   const protocol=document.createElement('p');protocol.textContent='Protocolo: '+data.protocol;protocol.style.overflowWrap='anywhere';
   const expiry=document.createElement('p');expiry.textContent='Link válido até '+new Date(data.expiresAt).toLocaleString('pt-BR')+'.';
   const reload=document.createElement('button');reload.type='button';reload.className='secondary';reload.textContent='Atualizar situação';reload.onclick=()=>renderTracking(trackingSecret);
   const home=document.createElement('a');home.className='action';home.href='/';home.textContent='Ir para o acesso principal';
   content.append(state,protocol,expiry);
   if(complement.items.length){
    const heading=document.createElement('h2');heading.textContent='Complementos do cadastro';content.append(heading);
    for(const item of complement.items){
     const section=document.createElement('section'),request=document.createElement('p'),date=document.createElement('p');
     request.textContent=item.message;request.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere';date.textContent='Solicitado em '+new Date(item.requestedAt).toLocaleString('pt-BR')+'.';section.append(date,request);
     if(item.response){const reply=document.createElement('p');reply.textContent='Sua resposta: '+item.response;reply.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere';section.append(reply);}
     if(item.cancelledAt){const closed=document.createElement('p');closed.textContent='Pedido encerrado administrativamente em '+new Date(item.cancelledAt).toLocaleString('pt-BR')+'.';section.append(closed);}
     content.append(section);
    }
   }
   const open=complement.items.find(item=>!item.respondedAt&&!item.cancelledAt);
   if(complement.canReply&&open){
    const {f,finish}=form('Enviar complemento',async values=>{
     await post('registration/complement/reply',{token:secret,complementId:open.id,revision:complement.revision,response:values.response});
     await renderTracking(secret);
    });
    const label=document.createElement('label'),answer=document.createElement('textarea');label.textContent='Resposta ao complemento';answer.name='response';answer.required=true;answer.minLength=12;answer.maxLength=2000;answer.rows=5;label.append(answer);f.append(label);finish();
   }
   content.append(reload,trackingAnchor(),home);document.body.dataset.accessStage='tracking';
  }catch(problem){if(!live(generation))return;trackingSecret=null;page('Não foi possível acompanhar',problem.message);const retry=document.createElement('button');retry.type='button';retry.textContent='Informar outro link';retry.onclick=trackingForm;const renew=document.createElement('a');renew.href='/pages/identity-continuity.html';renew.className='action secondary';renew.textContent='Renovar acompanhamento';content.append(retry,renew);document.body.dataset.accessStage='tracking-error';}
 }
 window.addEventListener('pagehide',()=>{lifecycle++;leaving=true;busy=false;token=null;info=null;registration=null;trackingSecret=null;page('Acesso protegido','Por segurança, reabra seu link privado ou volte ao acesso principal para continuar.');document.body.dataset.accessStage='closed';const home=document.createElement('a');home.href='/';home.className='action';home.textContent='Ir para o acesso principal';content.append(home);});
 if(trackingLink){renderTracking(trackingLink);trackingLink=null;}
 else if(token)refresh();
 else if(hadHash)page('Link inválido','Abra novamente o link completo recebido por e-mail ou solicite um novo acesso.');
 else if(mode==='status')trackingForm();
 else if(['register','recovery'].includes(mode))requestForm();
 else page('Acesso seguro','Abra o link recebido por e-mail ou volte à página principal para solicitar acesso.');
}
