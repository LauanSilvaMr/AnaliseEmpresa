const labels={SECURITY:'Segurança da conta',REGISTRATION:'Cadastro e ativação',BUSINESS:'Empresas e acompanhamento',DISEC:'Avaliações DISEC',OPPORTUNITIES:'Oportunidades',ADMINISTRATION:'Administração institucional'};
export async function renderCommunicationPreferences({root,api,isCurrent=()=>true}){
 const el=(tag,text)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;return node;};
 const details=el('details'),summary=el('summary','Preferências de comunicação'),body=el('div');
 details.style.cssText='margin-top:20px;padding:12px 0;border-top:1px solid #c5d9d0';summary.style.cssText='cursor:pointer;padding:8px 0;font-weight:600';
 details.append(summary,body);root.append(details);
 let loaded=false,revision,busy=false;
 const current=()=>isCurrent()&&details.isConnected;
 const status=el('p');status.setAttribute('role','status');
 details.addEventListener('toggle',async()=>{
  if(!details.open||loaded)return;loaded=true;body.textContent='Consultando preferências…';
  try{const result=await api('/api/communication/preferences');if(!current())return;draw(result);}
  catch(error){if(current()){loaded=false;body.textContent=error.message;}}
 });
 function draw(data){
  revision=data.revision;body.replaceChildren(el('p','Escolha os canais por assunto. Avisos críticos de segurança permanecem ativos.'),status);
  for(const item of data.items){
   const form=el('form'),fieldset=el('fieldset'),legend=el('legend',labels[item.category]||item.category);
   fieldset.style.cssText='border:0;padding:12px 0;margin:0;display:flex;gap:12px;flex-wrap:wrap;align-items:center';fieldset.append(legend);
   const inputs={};
   for(const [channel,name] of [['email','E-mail'],['inbox','Na plataforma']]){
    const label=el('label'),input=el('input');input.type='checkbox';input.checked=item[channel];input.disabled=item.required;input.style.cssText='width:auto;min-height:20px;margin-right:8px';
    label.style.cssText='display:inline-flex;align-items:center;min-height:40px';label.append(input,document.createTextNode(name));fieldset.append(label);inputs[channel]=input;
   }
   if(item.required)fieldset.append(el('span','Obrigatório'));
   else{
    const save=el('button','Salvar '+(labels[item.category]||item.category));save.type='submit';save.style.cssText='min-height:40px;padding:8px 12px';fieldset.append(save);
    form.onsubmit=async event=>{
     event.preventDefault();if(busy||!current())return;busy=true;status.textContent='Salvando…';for(const b of body.querySelectorAll('button'))b.disabled=true;
     try{const result=await api('/api/communication/preferences',{category:item.category,email:inputs.email.checked,inbox:inputs.inbox.checked,revision});if(!current())return;draw(result);status.textContent='Preferências salvas.';}
     catch(error){if(current())status.textContent=error.message+' Atualize as preferências para tentar novamente.';}
     finally{busy=false;if(current())for(const b of body.querySelectorAll('button'))b.disabled=false;}
    };
   }
   form.append(fieldset);body.append(form);
  }
 }
 return ()=>details.remove();
}
