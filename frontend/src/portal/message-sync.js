// Serialized, bounded polling of the authorized company channel.
export function createMessageSync({read,onItems,onError=()=>{},visible=()=>true,schedule=setTimeout,cancel=clearTimeout}){
 let stopped=false,timer=null,active=null,queued=false,delay=5000;
 function clear(){if(timer!==null){cancel(timer);timer=null;}}
 function stop(){stopped=true;clear();queued=false;active?.abort();}
 function later(){if(!stopped){clear();timer=schedule(()=>{timer=null;if(visible())refresh();else later();},delay);}}
 async function refresh(){
  if(stopped)return;
  clear();
  if(active){queued=true;return;}
  const controller=new AbortController();active=controller;
  try{
   const items=await read(controller.signal);
   if(stopped)return;
   if(!Array.isArray(items))throw Error('Resposta de mensagens inválida.');
   delay=5000;onItems(items);
  }catch(e){
   if(stopped)return;
   const fatal=[401,403,404].includes(e.status);
   delay=e.status===429?60000:Math.min(delay*2,60000);
   onError(e,fatal);
   if(fatal)stop();
  }finally{
   active=null;
   if(!stopped){const again=queued;queued=false;if(again&&delay===5000)refresh();else later();}
  }
 }
 return {refresh,stop};
}

// Reuse the request key for an unchanged, unconfirmed submission.
export function createMessageAttempt(uuid=()=>crypto.randomUUID()){
 let pending=null;
 return {keyFor(body){if(pending?.body!==body)pending={body,key:uuid()};return pending.key;},confirm(){pending=null;}};
}

// Only shared company messages: never present this as a private staff chat.
export function mountCompanyChat(host,{read,send,canSend,visible=()=>!document.hidden,actorId}){
 const node=(tag,text)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;return el;};
 const state=node('p','Carregando mensagens…');state.setAttribute('role','status');state.style.cssText='font-size:13px;color:#4a625d;margin:8px 0';
 const history=node('div');history.setAttribute('role','log');history.setAttribute('aria-label','Histórico de mensagens');history.style.cssText='max-height:48vh;overflow:auto;display:grid;gap:10px;padding:12px 0;overflow-wrap:anywhere';
 const warning=node('p','Canal compartilhado com os representantes autorizados da empresa. Não envie mensagens internas privadas.');warning.style.color='#4a625d';
 host.append(warning,state,history);
 let signature=null,stopped=false,writing=false,fatal=false,sendButton=null;
 const attempt=createMessageAttempt();
 const sync=createMessageSync({read,visible:()=>!writing&&visible(),onItems:items=>{
  state.textContent='Atualização automática a cada 5 segundos enquanto a conversa estiver visível.';
  const key=JSON.stringify(items);if(signature===key)return;
  const nearBottom=history.scrollHeight-history.scrollTop-history.clientHeight<70||signature===null;
  signature=key;history.replaceChildren();
  if(!items.length)history.append(node('p','Nenhuma mensagem registrada.'));
  for(const m of items){
   const row=node('article');row.style.cssText='padding:12px 14px;border:1px solid #e1eae6;border-radius:10px;background:'+(m.author_id===actorId?'#e6f3ee':'#fff')+';min-width:0';
   const who=node('strong',(m.author_name||'Usuário')+' · '+(m.author_context==='ENTERPRISE'?'Empresa':'Equipe ADTIS'));
   const body=node('p',String(m.body??''));body.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere;margin:6px 0';
   const stamp=node('small',m.created_at?new Date(m.created_at).toLocaleString('pt-BR'):'');stamp.style.color='#4a625d';
   row.append(who,body,stamp);history.append(row);
  }
  if(nearBottom)history.scrollTop=history.scrollHeight;
 },onError:(e,denied)=>{
  fatal=denied;
  state.textContent=denied?'Acesso à conversa indisponível.':e.status===429?'Limite de consultas atingido. Nova tentativa em um minuto.':'Conexão temporariamente indisponível. Tentando reconectar.';
  if(denied){history.replaceChildren();signature=null;if(sendButton)sendButton.disabled=true;}
 }});
 if(canSend){
  const form=node('form');form.style.cssText='display:grid;gap:10px;margin-top:12px';
  const label=node('label','Mensagem');label.style.cssText='display:grid;gap:6px;font-weight:650';
  const area=node('textarea');area.setAttribute('aria-label','Mensagem');area.maxLength=3000;area.required=true;area.style.cssText='width:100%;box-sizing:border-box;min-height:96px;resize:vertical;font:inherit;padding:10px;border:1px solid #b9cec5;border-radius:8px;color:#0d2925';
  label.append(area);sendButton=node('button','Enviar mensagem');sendButton.type='submit';sendButton.style.cssText='justify-self:end;background:#14574b;color:white;font:inherit;font-weight:650;border:0;border-radius:8px;padding:10px 16px;cursor:pointer';
  form.append(label,sendButton);host.append(form);
  form.onsubmit=async e=>{
   e.preventDefault();if(writing||stopped||fatal)return;
   const body=area.value.trim();if(!body||body.length>3000){state.textContent='Informe uma mensagem de até 3.000 caracteres.';return;}
   writing=true;sendButton.disabled=true;area.readOnly=true;state.textContent='Enviando mensagem…';
   try{await send(body,attempt.keyFor(body));attempt.confirm();if(!stopped){area.value='';state.textContent='Mensagem registrada.';}}
   catch(e){if(!stopped){state.textContent=e.message||'Não foi possível enviar a mensagem.';if([401,403,404].includes(e.status)){fatal=true;sync.stop();history.replaceChildren();}}}
   finally{writing=false;if(!stopped&&!fatal){area.readOnly=false;sendButton.disabled=false;sync.refresh();}}
  };
 }
 sync.refresh();
 return {stop(){stopped=true;sync.stop();if(sendButton)sendButton.disabled=true;}};
}
