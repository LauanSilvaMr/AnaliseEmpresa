export async function manageMfa(request){
 const security=await request('/api/auth/mfa/status');
 const dialog=document.createElement('dialog');dialog.setAttribute('aria-label','Segurança da minha conta');
 dialog.style.cssText='width:min(430px,calc(100% - 24px));box-sizing:border-box;max-height:90dvh;overflow:auto;border:1px solid #c5d9d0;border-radius:16px;padding:24px;color:#0d2925;background:#fff;font:15px "Plus Jakarta Sans",system-ui';
 const form=document.createElement('form');form.style.cssText='display:grid;gap:14px';
 const title=document.createElement('h2');title.textContent='Segurança da minha conta';title.style.margin='0';
 const text=document.createElement('p');text.textContent=security.enrolled?'Autenticador cadastrado. Códigos de recuperação restantes: '+security.recoveryRemaining+'. Renovar invalida todos os códigos anteriores.':'Cadastre seu autenticador para proteger os próximos acessos. É necessário ter entrado com sua senha nos últimos cinco minutos.';
 const password=document.createElement('input');password.type='password';password.autocomplete='current-password';password.required=true;password.style.cssText='display:block;box-sizing:border-box;width:100%;padding:12px;border:1px solid #b7d6ca;border-radius:8px';
 const label=document.createElement('label');label.textContent='Confirme sua senha';label.append(password);
 const error=document.createElement('p');error.setAttribute('role','alert');error.style.color='#9a2e2e';
 const submit=document.createElement('button');submit.textContent=security.enrolled?'Renovar códigos de recuperação':'Cadastrar autenticador';submit.style.cssText='padding:12px;border:0;border-radius:8px;background:#14574b;color:#fff;font:inherit';
 const cancel=document.createElement('button');cancel.type='button';cancel.textContent='Fechar';cancel.onclick=()=>dialog.close();
 form.append(title,text);if(security.enrolled)form.append(label);form.append(error,submit,cancel);dialog.append(form);document.body.append(dialog);
 dialog.addEventListener('close',()=>{password.value='';dialog.remove();},{once:true});
 form.onsubmit=async event=>{event.preventDefault();submit.disabled=true;error.textContent='';try{const value=password.value;password.value='';await completeMfa(request,{setupRequired:!security.enrolled,password:value,regenerateRecovery:security.enrolled});location.reload();}catch(err){error.textContent=err.message;submit.disabled=false;}};
 dialog.showModal();
}
// Secrets live only in this dialog's memory and DOM, and are removed when it closes.
/** @param {Function} request @param {{setupRequired?: boolean, password?: string, regenerateRecovery?: boolean}} options */
export async function completeMfa(request,{setupRequired=false,password,regenerateRecovery=false}={}){
 const enrollment=setupRequired?await request('/api/auth/mfa/setup',{method:'POST',body:{}}):null;
 return new Promise((resolve,reject)=>{
  const dialog=document.createElement('dialog');dialog.id='adtis-mfa-dialog';dialog.setAttribute('aria-label',enrollment?'Cadastre seu autenticador':'Verificação em duas etapas');
  dialog.style.cssText='box-sizing:border-box;width:min(460px,calc(100% - 24px));max-height:90dvh;overflow:auto;border:1px solid #c5d9d0;border-radius:16px;padding:24px;color:#0d2925;background:#fff;font:15px "Plus Jakarta Sans",system-ui;line-height:1.5';
  const form=document.createElement('form');form.style.cssText='display:grid;gap:14px';
  const title=document.createElement('h2');title.textContent=enrollment?'Cadastre seu autenticador':'Verificação em duas etapas';title.style.cssText='font-size:23px;line-height:1.25;margin:0';
  const help=document.createElement('p');help.style.margin='0';help.textContent=enrollment?'Adicione uma conta no aplicativo autenticador, escolha inserir uma chave e copie a chave abaixo. Depois informe o código de seis dígitos.':'Informe um código atual do seu aplicativo autenticador.';
  form.append(title,help);
  if(enrollment){
   const keyLabel=document.createElement('label');keyLabel.textContent='Chave do autenticador';
   const key=document.createElement('input');key.value=enrollment.secret;key.readOnly=true;key.autocomplete='off';key.spellcheck=false;key.style.cssText='display:block;box-sizing:border-box;width:100%;padding:12px;border:1px solid #b7d6ca;border-radius:8px;font:13px monospace';keyLabel.append(key);form.append(keyLabel);
   const link=document.createElement('a');link.href=enrollment.otpauth;link.textContent='Abrir no aplicativo autenticador deste dispositivo';link.style.color='#14574b';form.append(link);
  }
  const label=document.createElement('label');label.textContent='Código do autenticador';
  const input=document.createElement('input');input.name='code';input.required=true;input.autocomplete='one-time-code';input.inputMode='numeric';input.pattern='[0-9]{6}';input.maxLength=6;input.style.cssText='display:block;box-sizing:border-box;width:100%;padding:12px;margin-top:6px;border:1px solid #b7d6ca;border-radius:8px;font:20px monospace;letter-spacing:3px';label.append(input);
  const error=document.createElement('p');error.setAttribute('role','alert');error.style.cssText='margin:0;color:#9a2e2e;overflow-wrap:anywhere';
  const button=(text,type='button')=>{const b=document.createElement('button');b.type=type;b.textContent=text;b.style.cssText='padding:12px;border:1px solid #14574b;border-radius:8px;background:#14574b;color:#fff;cursor:pointer;font:inherit';return b;};
  const submit=button('Verificar e continuar','submit'),cancel=button('Cancelar');cancel.style.cssText+=';background:#fff;color:#14574b';
  let recovery=false,finished=false,showingCodes=false;
  if(!enrollment){const switcher=button('Usar código de recuperação');switcher.style.cssText+=';background:#fff;color:#14574b';switcher.onclick=()=>{recovery=!recovery;label.firstChild.textContent=recovery?'Código de recuperação':'Código do autenticador';input.value='';input.maxLength=recovery?20:6;input.pattern=recovery?'[a-fA-F0-9]{20}':'[0-9]{6}';input.inputMode=recovery?'text':'numeric';switcher.textContent=recovery?'Usar aplicativo autenticador':'Usar código de recuperação';input.focus();};form.append(switcher);}
  form.append(label,error,submit,cancel);dialog.append(form);document.body.append(dialog);
  const close=()=>{dialog.querySelectorAll('input').forEach(el=>{el.value='';});dialog.textContent='';dialog.remove();};
  const abort=()=>{if(showingCodes||submit.disabled)return;finished=true;close();reject(Error('Verificação cancelada.'));};
  cancel.onclick=abort;
  dialog.addEventListener('cancel',event=>{event.preventDefault();abort();});
  dialog.addEventListener('close',()=>{if(!finished&&!showingCodes)abort();});
  form.onsubmit=async event=>{
   event.preventDefault();if(submit.disabled)return;submit.disabled=true;cancel.disabled=true;error.textContent='';
   try{
    const body={...(recovery?{recoveryCode:input.value.trim()}:{code:input.value.trim()}),...(password?{password}:{}),...(regenerateRecovery?{regenerateRecovery:true}:{})};
    const result=await request('/api/auth/mfa/verify',{method:'POST',body});input.value='';
    if(result.recoveryCodes){
     showingCodes=true;form.textContent='';title.textContent='Guarde seus códigos de recuperação';help.textContent='Cada código funciona uma única vez, junto com sua senha. Guarde em um local seguro fora deste navegador. Eles não serão exibidos novamente.';
     const codes=document.createElement('pre');codes.textContent=result.recoveryCodes.join('\n');codes.style.cssText='font:14px monospace;white-space:pre-wrap;overflow-wrap:anywhere;padding:14px;background:#f1f5f3;border-radius:8px';
     const stored=document.createElement('label'),check=document.createElement('input');check.type='checkbox';stored.append(check,document.createTextNode(' Guardei os códigos em um local seguro.'));
     const done=button('Continuar');done.disabled=true;check.onchange=()=>{done.disabled=!check.checked;};done.onclick=()=>{finished=true;close();resolve(result);};form.append(title,help,codes,stored,done);check.focus();
    }else{finished=true;close();resolve(result);}
   }catch(err){error.textContent=err.message||'Não foi possível verificar o código.';submit.disabled=false;cancel.disabled=false;input.value='';input.focus();}
  };
  dialog.showModal();input.focus();
 });
}
