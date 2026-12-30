/* Prototipo local: so o Superadmin executa a aprovacao e a liberacao simuladas.
   Nenhuma dessas acoes confere permissao num servidor real. */
(function(){
 const normalize=(v)=>String(v||'').trim().toLocaleLowerCase('pt-BR');
 const table=document.getElementById('peopleTable');
 const approved=document.querySelector('#pagePeople .adtis-approved-people');
 const getUser=id=>USERS.find(u=>u.id===Number(id));
 function accessReady(u){return Boolean(u&&u.status==='Ativo'&&u.accountApproved&&u.accessReleased)}
 function syncAccount(u){
   if(u.status==='Pendente'||u.status==='Revogado'){
      u.permissions=[];u.rights=0;u.activationVerified=false;
      if(u.accountApproved!==true){u.accountApproved=false;u.accessReleased=false}
   }
   if(u.status==='Ativo'&&u.accountApproved!==true){u.accountApproved=true;u.accessReleased=true}
 }
 USERS.forEach(syncAccount);
 window.adtisEffectiveRights=function(id){const u=getUser(id);return accessReady(u)?[...(u.permissions||[])]:[]};
 function refresh(){USERS.forEach(syncAccount);window.renderPeople?.();window.renderGrantManager?.();}
 function approve(id){
   const u=getUser(id);
   if(!u||u.status!=='Pendente'||u.accountApproved){toast('Esta conta não está aguardando aprovação.');return}
   modal('Aprovar cadastro',`<div class="adtis-gate-info"><strong>${safe(u.name)}</strong><p>${safe(u.email)} · ${safe(u.team)}</p><p>Etapa 1 de 2: aprovar o cadastro. A conta continuará pendente e com <strong>zero acesso</strong>.</p></div>
     <div class="field"><label for="adtisApproveReason">Justificativa administrativa <em>*</em></label><textarea id="adtisApproveReason" class="control adtis-gate-reason" rows="3" placeholder="Explique a conferência da identidade e a necessidade do cadastro..."></textarea></div>
     <label class="adtis-gate-check"><input type="checkbox" id="adtisApproveConfirm"/> Confirmo que conferi os dados desta pessoa. A aprovação não ativa sua conta.</label>`,()=>{
      const reason=document.getElementById('adtisApproveReason').value.trim();
      if(reason.length<15){toast('Escreva uma justificativa de pelo menos 15 caracteres.');return}
      if(!document.getElementById('adtisApproveConfirm').checked){toast('Confirme a revisão do cadastro.');return}
      if(u.status!=='Pendente'||u.accountApproved){toast('O cadastro mudou de estado.');return}
      u.accountApproved=true;u.accessReleased=false;u.permissions=[];u.rights=0;
      logAction('conta',`Cadastro aprovado: ${u.name}`,`Aguardando liberação do acesso. Justificativa: ${reason}`);
      closeModal();refresh();toast('Cadastro aprovado. A pessoa continua sem acesso até a liberação.');
   },'Aprovar cadastro');
 }
 function release(id){
   const u=getUser(id);
   if(!u||u.status!=='Pendente'||!u.accountApproved){toast('É necessário aprovar o cadastro antes da liberação.');return}
   if(REQUESTS.some(r=>r.status==='Pendente'&&(r.userId===u.id||(r.email&&normalize(r.email)===normalize(u.email))||normalize(r.person)===normalize(u.name)))){toast('Existe pedido pendente: analise a solicitação antes de liberar permissões.');setTab('tabRequests');return}
   const groups=DATA.map((group,index)=>`<details ${index===0?'open':''}><summary>${safe(group.name)} · ${group.rights.length} opções</summary>${group.rights.map(r=>`<label class="adtis-release-right"><input type="checkbox" data-adtis-right="${safe(r[0])}" value="${safe(r[0])}"/><span><strong>${safe(r[1])}</strong><small>${safe(r[2])}</small></span></label>`).join('')}</details>`).join('');
   modal('Liberar acesso e selecionar permissões',`<div class="adtis-gate-info"><strong>${safe(u.name)}</strong><p>Etapa 2 de 2 · Cadastro aprovado</p><p>Somente depois desta confirmação a conta ficará ativa na demonstração. Selecione explicitamente as permissões necessárias, sem concessão automática por perfil.</p></div>
     <div class="field"><label for="adtisReleaseScope">Escopo autorizado <em>*</em></label><input id="adtisReleaseScope" class="control" placeholder="Ex.: apenas relatórios da empresa vinculada"/></div>
     <div style="font-size:12px;font-weight:800;color:#0e3a34;margin-top:14px">Permissões a liberar <span style="color:#4a625d;font-weight:500">(nenhuma pré-selecionada)</span></div>
     <div class="adtis-grant-groups">${groups}</div>
     <div class="field" style="margin-top:14px"><label for="adtisReleaseReason">Motivo da liberação <em>*</em></label><textarea id="adtisReleaseReason" class="control adtis-gate-reason" rows="3" placeholder="Justifique as permissões escolhidas e o escopo de acesso..."></textarea></div>
     <label class="adtis-gate-check"><input id="adtisReleaseConfirm" type="checkbox"/> Conferi o cadastro, o escopo e as permissões. Autorizo a liberação somente neste protótipo.</label>`,()=>{
       if(u.status!=='Pendente'||!u.accountApproved){toast('A conta mudou de estado.');return}
       const chosen=[...document.querySelectorAll('#editModal [data-adtis-right]:checked')].map(el=>el.value).filter(id=>byId.has(id));
       const scope=document.getElementById('adtisReleaseScope').value.trim();
       const reason=document.getElementById('adtisReleaseReason').value.trim();
       if(!chosen.length){toast('Selecione pelo menos uma permissão para liberar.');return}
       if(scope.length<8){toast('Descreva o escopo com ao menos 8 caracteres.');return}
       if(reason.length<15){toast('Escreva uma justificativa de pelo menos 15 caracteres.');return}
       if(!document.getElementById('adtisReleaseConfirm').checked){toast('Confirme a liberação de acesso.');return}
       const sensitive=chosen.some(id=>['critical','danger'].includes(byId.get(id).type));
       if(sensitive&&!confirm('Você selecionou ações de aprovação ou sensíveis. Confirma a liberação somente nesta demonstração?'))return;
       u.permissions=chosen;u.rights=chosen.length;u.scope=scope;u.accountApproved=true;u.accessReleased=true;u.status='Ativo';
       logAction('conta',`Acesso liberado: ${u.name}`,`${chosen.length} permissão(ões); escopo: ${scope}. Justificativa: ${reason}`);
       closeModal();refresh();refreshSecurityUsers?.();toast('Acesso liberado na demonstração, com as permissões escolhidas.');
   },'Liberar acesso');
 }
 function onAction(ev){
   const el=ev.target.closest('[data-account-action]');if(!el)return;
   const action=el.dataset.accountAction,id=Number(el.dataset.userId);
   if(action==='approve')approve(id);
   else if(action==='review')setTab('tabRequests');
   else if(action==='release')release(id);
   else if(action==='grants') {const u=getUser(id);if(u&&accessReady(u)){setTab('tabGrants');window.selectGrantsUser?.(id)}}
 }
 table.addEventListener('click',onAction);
 approved?.addEventListener('click',onAction);
 const originalDetails=detailsUser;
 detailsUser=function(id){originalDetails(id);if(window.ADTIS_LIVE)return;const u=getUser(id);if(!u)return;
   if(u.status==='Pendente'){
     const note=document.createElement('div');note.className='adtis-gate-info';note.innerHTML=`<strong>Conta pendente · sem acesso</strong><p>Aprovação: ${u.accountApproved?'concluída':'não realizada'}. Liberação: pendente. Permissões efetivas: 0.</p>`;
     document.getElementById('editBody')?.prepend(note);
     const grant=document.getElementById('actGrant');if(grant){grant.disabled=true;grant.textContent='Permissões bloqueadas'}
   }
 };
 window.adtisAccountFlow={approve,release,accessReady};
 refresh();
})();
