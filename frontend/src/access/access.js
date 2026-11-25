// Token exclusivamente em memória; o servidor decide cada etapa.
export function parseAccessLink(hash){
 const m=String(hash||'').match(/^#acesso\/(invite|recovery)\/([a-f0-9]{64})$/);
 return m?{purpose:m[1]==='invite'?'INVITE':'RECOVERY',token:m[2]}:null;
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
 const hadHash=Boolean(location.hash);
 let token=link?.token||null,info=null,busy=false;
 const purpose=link?.purpose;link=null;
 const mode=new URLSearchParams(location.search).get('mode');
 if(hadHash)history.replaceState(null,'',location.pathname);
 async function post(path,body){
  const response=await fetch('/api/identity/'+path,{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const value=await response.json().catch(()=>null);
  if(!response.ok||!value)throw Error(value?.message||'Não foi possível concluir a solicitação. Tente novamente.');
  return value;
 }
 function page(heading,description){title.textContent=heading;detail.textContent=description;content.replaceChildren();error.textContent='';document.body.dataset.accessStage='';}
 function field(form,label,name,type='text',attrs={}){
  const wrapper=document.createElement('label');wrapper.textContent=label;
  const input=document.createElement('input');input.type=type;input.name=name;input.required=true;
  for(const [k,v] of Object.entries(attrs))input.setAttribute(k,v);
  wrapper.append(input);form.append(wrapper);return input;
 }
 function form(action,submit){
  const f=document.createElement('form'),b=document.createElement('button');b.type='submit';b.textContent=action;
  f.addEventListener('submit',async e=>{
   e.preventDefault();if(busy)return;busy=true;b.disabled=true;error.textContent='';
   try{await submit(Object.fromEntries(new FormData(f)));}catch(e){error.textContent=e.message||'Falha na comunicação. Tente novamente.';}finally{busy=false;b.disabled=false;}
  });
  content.append(f);return{f,finish(){f.append(b);}};
 }
 function success(heading,message){
  token=null;info=null;page(heading,message);document.body.dataset.accessStage='complete';
  const a=document.createElement('a');a.href='/';a.className='action';a.textContent='Ir para o acesso principal';content.append(a);
 }
 async function refresh(){
  try{
   info=await post('access-info',{token});
   if(info.purpose!==purpose)throw Error('Link incompatível com a solicitação.');
   renderStage();
  }catch(e){
   page('Não foi possível continuar',e.message||'Link inválido ou expirado.');
   const b=document.createElement('button');b.type='button';b.textContent='Consultar novamente';b.onclick=()=>{b.disabled=true;refresh();};content.append(b);
  }
 }
 function renderStage(){
  const step=accessStage(info);
  if(step==='email'){
   page('Confirme seu e-mail','Informe o endereço usado na solicitação e o código de oito dígitos recebido. Confira também a pasta de spam. Se o código expirou, solicite um novo link ao responsável.');
   const {f,finish}=form('Verificar código',async data=>{await post('verify-email',{token,email:data.email.trim(),code:data.code});await refresh();});
   field(f,'E-mail','email','email',{maxlength:'100',autocomplete:'email'});
   const code=field(f,'Código de verificação','code','text',{inputmode:'numeric',autocomplete:'one-time-code',pattern:'[0-9]{8}',minlength:'8',maxlength:'8'});
   code.addEventListener('paste',event=>{
    const pasted=event.clipboardData?.getData('text').trim().replace(/[\s-]+/g,'');
    if(!/^[0-9]{8}$/.test(pasted||''))return;
    event.preventDefault();
    code.value=pasted;
   });
   finish();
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
    const result=await post('accept',body);
    success('Solicitação concluída',activationMessage(result.activationStatus));
   });
   if(!existing&&info.purpose==='INVITE'){const n=field(f,'Nome completo','name','text',{maxlength:'100',autocomplete:'name'});n.value=info.fullName||'';}
   field(f,existing?'Senha atual':'Nova senha','password','password',{autocomplete:existing?'current-password':'new-password',...(!existing?{minlength:'12'}:{}),maxlength:'1024'});
   if(!existing)field(f,'Confirme a nova senha','passwordConfirmation','password',{autocomplete:'new-password',minlength:'12',maxlength:'1024'});finish();
  }
  document.body.dataset.accessStage=step;
 }
 function requestForm(){
  const register=mode==='register';
  page(register?'Solicite seu cadastro':'Recupere seu acesso',register?'O cadastro exige confirmação por e-mail e análise administrativa.':'Informe o e-mail vinculado à conta. Por segurança, não confirmamos se o endereço está cadastrado.');
  const {f,finish}=form(register?'Solicitar cadastro':'Solicitar recuperação',async data=>{
   const result=await post(register?'register':'recovery',register?{email:data.email,name:data.name}:{login:data.email});
   if(result.queued!==true)throw Error('O servidor não confirmou a solicitação.');
   success('Solicitação recebida','Se a solicitação puder ser processada, o e-mail será encaminhado pela fila de entrega. Isso não confirma o recebimento. Verifique sua caixa de entrada.');
  });
  if(register)field(f,'Nome completo','name','text',{maxlength:'100',autocomplete:'name'});
  field(f,'E-mail','email','email',{maxlength:'100',autocomplete:'email'});finish();document.body.dataset.accessStage=register?'register':'recovery';
 }
 if(token)refresh();
 else if(hadHash)page('Link inválido','Abra novamente o link completo recebido por e-mail ou solicite um novo acesso.');
 else if(['register','recovery'].includes(mode))requestForm();
 else page('Acesso seguro','Abra o link recebido por e-mail ou volte à página principal para solicitar acesso.');
}
