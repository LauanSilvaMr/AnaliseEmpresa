/* ADTIS v13: fluxo demonstrativo, sem API e sem alterar o design. */
(function(){
 'use strict';
 const $id=id=>document.getElementById(id);
 const norm=v=>String(v||'').trim().toLocaleLowerCase('pt-BR');
 const user=id=>USERS.find(u=>String(u.id)===String(id));
 const forUser=(r,u)=>!!u&&(r.userId===u.id||r.email&&norm(r.email)===norm(u.email)||norm(r.person)===norm(u.name));
 const pendingFor=u=>REQUESTS.filter(r=>forUser(r,u)&&r.status==='Pendente');
 const approvalsFor=u=>REQUESTS.filter(r=>forUser(r,u)&&r.status==='Aprovada');
 const maxTimeFor=duration=>({ '7 dias':7,'30 dias':30,'90 dias':90 })[duration]||null;
 const grantExpiry=r=>{const days=maxTimeFor(r.review?.duration);return days&&r.review?.reviewedAt?new Date(new Date(r.review.reviewedAt).getTime()+days*86400000).toISOString():null};
 const stamp=()=>new Date().toISOString();
 const effective=u=>u&&u.status==='Ativo'&&u.accountApproved===true&&u.accessReleased===true&&u.activationVerified===true;
 const rightsFor=u=> effective(u)?(u.permissions||[]).filter(id=>{
   const grant=(u.permissionGrants||[]).find(x=>x.id===id);
   return byId.has(id)&&(!grant?.expiresAt||Date.parse(grant.expiresAt)>Date.now());
 }):[];
 const listAllowed=u=>new Set([
   ...(u.approvedInitialRights||[]),
   ...approvalsFor(u).flatMap(r=>r.approvedPermissionIds||[])
 ].filter(id=>byId.has(id)));
 const pendingApply=u=>approvalsFor(u).filter(r=>!r.appliedAt);
 const isCompany=r=>r.requestKind==='vinculo'||r.id===302;
 function audit(title,detail,kind='conta'){
   logAction(kind,title,detail);
   persist();
 }
 // Persistência apenas durante esta aba e sessão do navegador; nunca armazenar códigos ou segredos.
 const key='adtis-2-superadmin-v13-demo-session';
 const realRows=rows=>Array.isArray(rows)&&rows.some(row=>row?._real===true);
 function readSnapshot(){
   try{
     const raw=sessionStorage.getItem(key),snapshot=raw?JSON.parse(raw):null;
     if(window.ADTIS_LIVE||[snapshot?.users,snapshot?.requests,snapshot?.audit,snapshot?.teams].some(realRows)){
       sessionStorage.removeItem(key);return null;
     }
     return snapshot;
   }catch{return null}
 }
 function persist(){
   try{
     if(window.ADTIS_LIVE||[USERS,REQUESTS,AUDIT,TEAMS].some(realRows)){
       sessionStorage.removeItem(key);return;
     }
     const strip=u=>Object.fromEntries(Object.entries(u).filter(([k])=>!['secretDemo','activationChallenge','mfaChallenge','password','token'].includes(k)));
     sessionStorage.setItem(key,JSON.stringify({version:13,users:USERS.map(strip),requests:REQUESTS,audit:AUDIT,teams:TEAMS}));
   }catch{} // file:// ou sandbox restrito; a navegação continua em memória
 }
 const snapshot=readSnapshot();
 if(snapshot?.version===13&&Array.isArray(snapshot.users)&&Array.isArray(snapshot.requests)&&Array.isArray(snapshot.audit)){
   USERS.splice(0,USERS.length,...snapshot.users.map(u=>({...u,permissions:Array.isArray(u.permissions)?u.permissions:[],pendingPermissions:Array.isArray(u.pendingPermissions)?u.pendingPermissions:[]})));
   REQUESTS.splice(0,REQUESTS.length,...snapshot.requests);
   AUDIT.splice(0,AUDIT.length,...snapshot.audit);
   if(Array.isArray(snapshot.teams))TEAMS.splice(0,TEAMS.length,...snapshot.teams);
 }
 // Perfis funcionais previstos. O Superadmin não pode ser atribuído por convite nesta demonstração.
 const roleMap={'Analista':'Analista Geral','Administrador subordinado':'Administrador','Gestor empresarial':'Usuário Empresa/Startup','Colaborador empresarial':'Usuário Empresa/Startup'};
 USERS.forEach(u=>{
   u.role=roleMap[u.role]||u.role;
   if(u.status==='Ativo'){
     u.accountApproved=true;u.accessReleased=true;u.activationVerified=true;
   } else if(u.status==='Pendente'){
     u.permissions=[];u.rights=0;u.activationVerified=false;
     // Se a liberação foi feita antes da nova versão, exigir ativação novamente.
   }
 });
 const roleField=$id('role');
 if(roleField){
   const labels={'analista':'Analista Geral','admin':'Administrador','gestor':'Usuário Empresa/Startup','colaborador':'Usuário Empresa/Startup','personalizado':'Personalizado'};
   [...roleField.options].forEach(o=>{if(['personalizado','colaborador'].includes(o.value))o.remove();else o.textContent=labels[o.value]||o.textContent});
 }
 const pgRole=$id('pgRole');
 if(pgRole){
   pgRole.innerHTML='<option value="Analista Geral">Analista Geral</option><option value="Administrador">Administrador</option><option value="Usuário Empresa/Startup">Usuário Empresa/Startup</option><option value="Super Administrador" disabled>Super Administrador (protegido)</option>';
 }
 window.adtisEffectiveRights=id=>rightsFor(user(id));
 window.adtisEffectiveCompanies=id=>{const u=user(id);return effective(u)?(u.companyLinkGrants||[]).filter(g=>!g.expiresAt||Date.parse(g.expiresAt)>Date.now()).map(g=>g.company):[]};
 window.adtisAllowedGrantIdsForUser=id=>[...listAllowed(user(id)||{})];
 window.adtisAccountFlow={...window.adtisAccountFlow,accessReady:effective};
 // Uma pendência de ampliação NÃO bloqueia a ativação das autorizações iniciais já aprovadas.
 function updateUI(){
   window.renderPeople?.();
   window.renderRequests?.();
   if(!$id('pageGrants').hidden)window.renderGrantManager?.();
   window.refreshSecurityUsers?.();
 }
 function details(id){return USERS.find(u=>String(u.id)===String(id))}
 function approvedRightsUI(u){
   const allowed=listAllowed(u);
   return DATA.map(group=>{
     const rights=group.rights.filter(r=>allowed.has(r[0]));
     if(!rights.length)return '';
     return `<details open><summary>${safe(group.name)} · ${rights.length} permissão(ões) autorizada(s)</summary>${rights.map(r=>{
       const from=approvalsFor(u).filter(a=>a.approvedPermissionIds?.includes(r[0]));
       const refs=from.length?`Pedidos aprovados: ${from.map(a=>'#'+a.id).join(', ')}`:'Aprovação do cadastro';
       return `<label class="adtis-release-right"><input data-adtis-right="${safe(r[0])}" type="checkbox" value="${safe(r[0])}"><span><strong>${safe(r[1])}</strong><small>${safe(r[2])} · ${safe(refs)}</small></span></label>`;
     }).join('')}</details>`;
   }).join('');
 }
 function approveAccount(id){
   const u=details(id);
   if(!u||u.status!=='Pendente'||u.accountApproved){toast('Este cadastro não aguarda aprovação.');return}
   const proposed=new Set((u.proposedRights||[]).filter(id=>byId.has(id)));
   const rights=DATA.map(g=>{const scoped=g.rights.filter(r=>proposed.has(r[0]));return scoped.length?`<details open><summary>${safe(g.name)}</summary>${scoped.map(r=>`<label class="adtis-release-right"><input type="checkbox" data-initial-right="${safe(r[0])}"><span><strong>${safe(r[1])}</strong><small>${safe(r[2])}</small></span></label>`).join('')}</details>`:''}).join('')||'<p class="n-help">Nenhuma permissão inicial foi solicitada no convite. Aprove o cadastro sem direitos; autorizações adicionais precisam de pedido específico aprovado.</p>';
   modal('Aprovar cadastro',`<div class="adtis-gate-info"><strong>${safe(u.name)}</strong><p>${safe(u.email)} · ${safe(u.team)}</p><p>Primeira decisão: aprovação do cadastro. A pessoa permanece sem acesso até liberação e ativação.</p></div>
   <div class="field"><label>Permissões iniciais aprovadas para liberação posterior</label><span class="hint">Marque somente o que foi conferido. Não há concessão automática.</span><div class="adtis-grant-groups">${rights}</div></div>
   <div class="field" style="margin-top:12px"><label for="v13ApproveReason">Justificativa administrativa <em>*</em></label><textarea id="v13ApproveReason" class="control" rows="3" placeholder="Fundamente a aprovação do cadastro e as permissões iniciais selecionadas."></textarea></div>
   <label class="adtis-gate-check"><input type="checkbox" id="v13ApproveConfirm"> Confirmei a identidade, vínculo e os direitos aprovados. A conta ainda não será ativada.</label>`,()=>{
     const reason=$id('v13ApproveReason').value.trim();
     if(reason.length<20){toast('Informe ao menos 20 caracteres na justificativa.');return}
     if(!$id('v13ApproveConfirm').checked){toast('Confirme os dados e a decisão.');return}
     if(u.status!=='Pendente'||u.accountApproved){toast('Estado da conta mudou.');return}
     u.approvedInitialRights=[...document.querySelectorAll('#editModal [data-initial-right]:checked')].map(x=>x.dataset.initialRight).filter(id=>proposed.has(id));
     u.accountApproved=true;u.accessReleased=false;u.activationVerified=false;u.permissions=[];u.rights=0;
     audit(`Cadastro aprovado: ${u.name}`,`Permissões iniciais autorizadas para liberação posterior: ${u.approvedInitialRights.join(', ')||'nenhuma'}; motivo: ${reason}`);
     closeModal();updateUI();toast('Cadastro aprovado. Conta sem acesso, aguardando liberação.');
   },'Aprovar cadastro');
 }
 function releaseAccount(id){
   const u=details(id);
   if(!u||u.status!=='Pendente'||!u.accountApproved||u.accessReleased){toast('Etapa de liberação não está disponível para esta conta.');return}
   const options=approvedRightsUI(u);
   if(!options){toast('Não há permissões aprovadas. Aprove uma permissão no cadastro ou na aba Solicitações.');return}
   const requests=approvalsFor(u).filter(r=>Array.isArray(r.approvedPermissionIds)&&r.approvedPermissionIds.length);
   modal('Liberar permissões aprovadas',`<div class="adtis-gate-info"><strong>${safe(u.name)}</strong><p>Cadastro aprovado · Etapa administrativa de liberação</p><p>Somente permissões expressamente aprovadas estão disponíveis. A ativação da identidade será uma etapa posterior.</p></div>
     <div class="field"><label for="v13ReleaseScope">Escopo da liberação <em>*</em></label><input id="v13ReleaseScope" class="control" placeholder="Ex.: equipe e empresas vinculadas; nunca toda a plataforma por padrão"></div>
     <div class="field" style="margin-top:12px"><label>Permissões aprovadas para esta pessoa</label><div class="adtis-grant-groups">${options}</div></div>
     ${requests.length?`<p class="adtis-gate-note">Vínculo com decisões: ${requests.map(r=>'#'+r.id).join(', ')}. Pedidos ainda pendentes não serão incluídos.</p>`:''}
     <div class="field" style="margin-top:12px"><label for="v13ReleaseReason">Justificativa da liberação <em>*</em></label><textarea id="v13ReleaseReason" class="control" rows="3"></textarea></div>
     <label class="adtis-gate-check"><input type="checkbox" id="v13ReleaseConfirm"> Confirmei as permissões aprovadas, escopo e condições. Autorizo a liberação administrativa nesta demonstração.</label>`,()=>{
       if(u.status!=='Pendente'||!u.accountApproved||u.accessReleased){toast('Cadastro mudou de estado.');return}
       const chosen=[...document.querySelectorAll('#editModal [data-adtis-right]:checked')].map(x=>x.value);
       const allowed=listAllowed(u);
       const scope=$id('v13ReleaseScope').value.trim(),reason=$id('v13ReleaseReason').value.trim();
       if(!chosen.length||chosen.some(id=>!allowed.has(id))){toast('Selecione apenas permissões aprovadas.');return}
       if(scope.length<8||reason.length<20){toast('Informe escopo e justificativa detalhados.');return}
       if(!$id('v13ReleaseConfirm').checked){toast('Confirme os dados da liberação.');return}
       if(chosen.some(id=>['critical','danger'].includes(byId.get(id).type))&&!confirm('Há permissões sensíveis. Confirmar a liberação exclusivamente demonstrativa?'))return;
       u.pendingPermissions=[...new Set(chosen)];u.pendingGrantDetails=chosen.map(id=>{
         const r=approvalsFor(u).find(r=>r.approvedPermissionIds?.includes(id));
         return {id,requestId:r?.id??null,scope:r?.review?.customScope||r?.approvedScope||scope,expiresAt:r?grantExpiry(r):null};
       });
       u.releaseScope=scope;u.releaseReason=reason;u.accessReleased=true;u.activationVerified=false;
       u.status='Pendente';u.permissions=[];u.rights=0;
       audit(`Liberação administrativa autorizada: ${u.name}`,`Etapa de ativação pendente · ${chosen.join(', ')} · escopo ${scope}; motivo: ${reason}`);
       closeModal();updateUI();toast('Permissões liberadas administrativamente. Conta ainda sem acesso até a ativação.');
     },'Autorizar liberação');
 }
 function activationCode(){const a=new Uint32Array(1);crypto.getRandomValues(a);return String(a[0]%1000000).padStart(6,'0')}
 let challenge=null;
 function activateAccount(id){
   const u=details(id);
   if(!u||u.status!=='Pendente'||!u.accountApproved||!u.accessReleased||!u.pendingPermissions?.length){toast('A conta ainda não está pronta para ativação.');return}
   if(u.inviteStatus==='Não enviado'||u.inviteStatus==='Cancelado (simulação)') {toast('Registre o envio simulado do convite em Detalhes → Gerenciar convite antes de ativar.');return}
   if(u.inviteExpiresAt&&Date.parse(u.inviteExpiresAt)<=Date.now()){toast('Convite expirado. Renove-o e registre o novo envio simulado.');return}
   const otp=activationCode(),mfa=u.mfaRequired?activationCode():null;
   challenge={id:u.id,otp,mfa,expires:Date.now()+5*60000,attempts:0};
   modal('Concluir ativação da conta · simulação',`<div class="adtis-gate-info"><strong>${safe(u.name)}</strong><p>Cadastro aprovado e liberação autorizada. Última etapa: simular a confirmação do convite pela própria pessoa.</p><p>Nenhum e-mail real será enviado. Os códigos abaixo aparecem apenas para teste local.</p></div>
     <div class="field"><label for="v13ActivationOtp">Código de ativação (6 dígitos) <em>*</em></label><input id="v13ActivationOtp" class="control" inputmode="numeric" maxlength="6" placeholder="Código de ativação"><small class="hint">Código de demonstração: <strong>${otp}</strong> · válido por 5 minutos</small></div>
     ${mfa?`<div class="field" style="margin-top:12px"><label for="v13ActivationMfa">Segunda verificação demonstrativa <em>*</em></label><input id="v13ActivationMfa" class="control" inputmode="numeric" maxlength="6" placeholder="Código adicional"><small class="hint">Código MFA simulado: <strong>${mfa}</strong>. Não é um autenticador real.</small></div>`:''}
     <label class="adtis-gate-check"><input type="checkbox" id="v13ActivationConfirm"> Confirmo que este teste representa a ativação realizada pela pessoa, e não uma autenticação real do servidor.</label>`,()=>{
       if(!challenge||challenge.id!==u.id||Date.now()>challenge.expires){toast('Código expirado. Reinicie a simulação da ativação.');return}
       if(challenge.attempts>=3){toast('Limite de três tentativas alcançado.');return}
       if($id('v13ActivationOtp').value!==challenge.otp||(challenge.mfa&&$id('v13ActivationMfa').value!==challenge.mfa)){
         challenge.attempts++;toast('Código incorreto. Tentativas restantes: '+(3-challenge.attempts));return;
       }
       if(!$id('v13ActivationConfirm').checked){toast('Confirme a simulação de ativação.');return}
       if(u.status!=='Pendente'||!u.accountApproved||!u.accessReleased){toast('A conta mudou de estado.');return}
       u.permissions=[...u.pendingPermissions];u.rights=u.permissions.length;
       u.permissionGrants=(u.pendingGrantDetails||[]).map(g=>({...g,appliedAt:stamp()}));
       u.scope=u.releaseScope;u.status='Ativo';u.activationVerified=true;u.activatedAt=stamp();u.sessionVersion=(u.sessionVersion||0)+1;
       approvalsFor(u).filter(r=>r.approvedPermissionIds?.some(id=>u.permissions.includes(id))).forEach(r=>{r.appliedAt=stamp();r.appliedBy='Ativação demonstrativa';});
       u.pendingPermissions=[];u.pendingGrantDetails=[];challenge=null;
       audit(`Conta ativada: ${u.name}`,`${u.permissions.length} permissão(ões) aplicadas; escopo ${u.scope}. Verificação demonstrativa concluída sem registrar códigos.`);
       closeModal();updateUI();toast('Conta ativa na simulação. Permissões aprovadas agora efetivas.');
     },'Concluir ativação');
 }
 function applyActive(id){
   const u=details(id);
   if(!u||!effective(u)){toast('A conta deve estar ativa para receber um acesso adicional.');return}
   const reqs=pendingApply(u);
   if(!reqs.length){toast('Nenhum pedido aprovado aguardando aplicação.');return}
   const options=reqs.map(r=>{
     const rights=r.requestKind==='role'?'Perfil: '+(r.approvedRole||'Não definido'):(r.approvedPermissionIds||[]).map(id=>byId.get(id)?.name||id).join(', ');
     return `<label class="adtis-release-right"><input type="checkbox" data-approved-request="${r.id}"><span><strong>Pedido #${r.id}: ${safe(r.ask)}</strong><small>${safe(isCompany(r)?'Novo vínculo: '+(r.approvedCompanyScope||r.scope||'Não especificado'):'Permissões: '+rights)} · Escopo: ${safe(r.review?.customScope||r.approvedScope||r.scope||'Solicitado')}</small></span></label>`;
   }).join('');
   modal('Aplicar solicitações aprovadas',`<div class="adtis-gate-info"><strong>${safe(u.name)}</strong><p>A conta já está ativa. A aplicação deste pedido não altera o estado do cadastro.</p><p>Marque somente os pedidos efetivamente autorizados para aplicar.</p></div>
     <div class="adtis-grant-groups">${options}</div>
     <div class="field" style="margin-top:12px"><label for="v13ApplyReason">Justificativa da aplicação <em>*</em></label><textarea class="control" rows="3" id="v13ApplyReason"></textarea></div>
     <label class="adtis-gate-check"><input type="checkbox" id="v13ApplyConfirm"> Confirmei o escopo, vínculo e as condições da decisão administrativa.</label>`,()=>{
       const chosen=[...document.querySelectorAll('#editModal [data-approved-request]:checked')].map(x=>Number(x.dataset.approvedRequest));
       const selected=reqs.filter(r=>chosen.includes(r.id));const reason=$id('v13ApplyReason').value.trim();
       if(!selected.length){toast('Selecione ao menos um pedido aprovado.');return}
       if(reason.length<20){toast('Registre uma justificativa de pelo menos 20 caracteres.');return}
       if(!$id('v13ApplyConfirm').checked){toast('Confirme a revisão do escopo.');return}
       if(!effective(u)||selected.some(r=>r.status!=='Aprovada'||r.appliedAt)){toast('As condições de aplicação mudaram.');return}
       const newIds=selected.flatMap(r=>r.approvedPermissionIds||[]).filter(id=>!u.permissions.includes(id));
       if((newIds.some(id=>['critical','danger'].includes(byId.get(id)?.type))||selected.some(r=>r.requestKind==='role'&&r.approvedRole==='Administrador'))&&!confirm('Esta decisão envolve acesso sensível ou perfil de Administrador. Confirmar a aplicação demonstrativa?'))return;
       for(const r of selected){
         if(r.requestKind==='role'){
           if(!['Analista Geral','Administrador','Usuário Empresa/Startup'].includes(r.approvedRole)){toast('Perfil autorizado inválido.');return}
           u.previousRole=u.role;u.role=r.approvedRole;u.roleChangeExpiresAt=grantExpiry(r);u.roleExpiryNotified=null; // Não concede nenhuma permissão implícita.
         }else if(isCompany(r)){
           u.companyLinks=[...new Set([...(u.companyLinks||[]),r.approvedCompanyScope||r.scope])];
           u.companyLinkGrants=[...(u.companyLinkGrants||[]).filter(g=>g.requestId!==r.id),{requestId:r.id,company:r.approvedCompanyScope||r.scope,expiresAt:grantExpiry(r),appliedAt:stamp()}];
         }else{
           for(const id of (r.approvedPermissionIds||[])){
             if(!u.permissions.includes(id))u.permissions.push(id);
             u.permissionGrants=u.permissionGrants||[];
             u.permissionGrants=u.permissionGrants.filter(g=>g.id!==id);
             u.permissionGrants.push({id,requestId:r.id,scope:r.review?.customScope||r.approvedScope||r.scope||u.scope,expiresAt:grantExpiry(r),appliedAt:stamp()});
           }
         }
         r.appliedAt=stamp();r.appliedBy='Superadmin demonstrativo';
       }
       u.rights=u.permissions.length;u.sessionVersion=(u.sessionVersion||0)+1;
       audit(`Solicitação aplicada: ${u.name}`,`Pedidos ${selected.map(r=>'#'+r.id).join(', ')}; +${newIds.length} permissão(ões); novos vínculos ${selected.filter(isCompany).length}. Motivo: ${reason}`);
       closeModal();updateUI();toast('Pedidos aprovados aplicados ao perfil fictício.');
     },'Aplicar pedido');
 }
 // Integrar a etapa de ativação na tabela já existente (sem mudar a estrutura visual).
 const origPeople=window.renderPeople;
 window.renderPeople=function(){
   origPeople();
   document.querySelectorAll('#peopleTable tr').forEach(row=>{
     const btn=row.querySelector('[data-account-action]');if(!btn)return;
     const u=user(btn.dataset.userId);if(!u)return;
     let action,label;
     if(u.status==='Pendente'){
       if(!u.accountApproved){action='approve';label='Aprovar cadastro'}
       else if(!u.accessReleased){action='release';label='Liberar permissões'}
       else{action='activate';label='Concluir ativação'}
     } else if(u.status==='Ativo'&&pendingApply(u).length){action='apply';label='Aplicar pedido'}
     else return;
     btn.dataset.accountAction=action;btn.textContent=label;
   });
   // Não confundir pedido em análise com situação da identidade.
   document.querySelectorAll('#peopleTable tr').forEach(row=>{
     const btn=row.querySelector('[data-account-action]');const u=btn?user(btn.dataset.userId):null;
     if(!u)return;
     const description=row.querySelector('.people-status-description');
     if(description&&u.status==='Pendente')description.textContent=!u.accountApproved?'Cadastro pendente · 0 permissões':!u.accessReleased?'Aprovado · liberação pendente · 0 permissões':'Permissões liberadas · ativação pendente · 0 permissões';
   });
 };
 const table=$id('peopleTable');
 table.addEventListener('click',ev=>{
   const el=ev.target.closest('[data-account-action]');if(!el)return;
   ev.stopImmediatePropagation();
   const action=el.dataset.accountAction,id=el.dataset.userId;
   if(action==='approve')approveAccount(id);
   else if(action==='release')releaseAccount(id);
   else if(action==='activate')activateAccount(id);
   else if(action==='apply')applyActive(id);
   else if(action==='review')setTab('tabRequests');
   else if(action==='grants'){setTab('tabGrants');window.selectGrantsUser?.(Number(id))}
 },true);
 const approvedSection=document.querySelector('#pagePeople .adtis-approved-people');
 approvedSection?.addEventListener('click',ev=>{
   const el=ev.target.closest('[data-account-action]');if(!el)return;
   ev.stopImmediatePropagation();
   const id=el.dataset.userId;
   if(el.dataset.accountAction==='approve')approveAccount(id);
   else if(el.dataset.accountAction==='release')releaseAccount(id);
   else if(el.dataset.accountAction==='activate')activateAccount(id);
   else if(el.dataset.accountAction==='apply')applyActive(id);
   else if(el.dataset.accountAction==='grants'){setTab('tabGrants');window.selectGrantsUser?.(Number(id))}
 },true);
 // Solicitações novas: registrar a natureza e a permissão específica pretendida.
 const requestNew=$id('requestNew');
 const priorNew=requestNew.onclick;
 requestNew.onclick=function(ev){
   priorNew.call(this,ev);
   if(!$id('newRequestTitle'))return;
   const target=$id('newRequestTitle').closest('.field');
   const added=document.createElement('div');added.className='field';added.style.marginTop='12px';
   added.innerHTML=`<label for="v13RequestedKind">Natureza da solicitação</label><select class="control" id="v13RequestedKind"><option value="permission">Permissão adicional</option><option value="vinculo">Vínculo com empresa</option></select><div id="v13RequestRightWrap" class="field" style="margin-top:10px"><label for="v13RequestedRight">Qual operação deseja solicitar?</label><select class="control" id="v13RequestedRight"><option value="">Selecione uma permissão</option>${ALL.map(p=>`<option value="${safe(p.id)}">${safe(p.name)}</option>`).join('')}</select></div>`;
   target.insertAdjacentElement('afterend',added);
   $id('v13RequestedKind').addEventListener('change',()=>{$id('v13RequestRightWrap').hidden=$id('v13RequestedKind').value==='vinculo'});
   const previous=modalDone;
   modalDone=()=>{
     const kind=$id('v13RequestedKind').value,right=$id('v13RequestedRight').value;
     if(kind==='permission'&&!byId.has(right)){toast('Selecione a permissão que deseja solicitar.');return}
     const before=new Set(REQUESTS.map(r=>r.id));
     previous?.();
     const fresh=REQUESTS.find(r=>!before.has(r.id));
     if(fresh){fresh.requestKind=kind;fresh.requestedPermissionIds=kind==='permission'?[right]:[];persist();}
   };
 };
 // Revisão: associar permissões exatas à decisão. Não permitir aprovar ações não solicitadas.
 $id('requestsList').addEventListener('click',ev=>{
   const btn=ev.target.closest('[data-request][data-decision]');if(!btn)return;
   const r=REQUESTS.find(r=>String(r.id)===btn.dataset.request);if(!r||r.status!=='Pendente'||btn.dataset.decision!=='Aprovada')return;
   setTimeout(()=>{
     const panel=$id('editModal');if(!panel?.open||!$id('reqReviewConfirm'))return;
     const kind=r.requestKind||(isCompany(r)?'vinculo':'permission');
     const ids=(r.requestedPermissionIds?.length?r.requestedPermissionIds:r.id===301?['reports.export']:[]);
     const options=ids.filter(id=>byId.has(id)).map(id=>{
       const p=byId.get(id);return `<label class="adtis-release-right"><input type="checkbox" data-v13-approved="${safe(id)}" value="${safe(id)}"><span><strong>${safe(p.name)}</strong><small>${safe(p.desc)}</small></span></label>`;
     }).join('');
     const block=document.createElement('section');block.className='req-review-block';
     block.innerHTML=kind==='role'?`<div class="adtis-gate-info"><strong>Alteração de perfil solicitada</strong><p>Perfil pedido: ${safe(r.requestedRole||'Não informado')}</p><p>Esta decisão não concede permissões automaticamente. A aplicação exige confirmação administrativa posterior.</p></div>`:kind==='vinculo'?`<div class="field"><label for="v13CompanyLink">Empresa autorizada para vínculo <em>*</em></label><input class="control" id="v13CompanyLink" placeholder="Identifique a empresa especificamente, sem criar um vínculo genérico"></div><p class="n-help">O vínculo só poderá ser aplicado à conta depois da aprovação; nenhuma permissão de gestão será concedida automaticamente.</p>`:`<div class="field"><label>Operações expressamente autorizadas nesta decisão <em>*</em></label><div class="adtis-grant-groups">${options}</div><p class="n-help">${options?'Somente as operações marcadas ficarão disponíveis para liberação ou aplicação posterior.':'Pedido sem permissão identificada. Recuse ou solicite correção do pedido; nunca aprove um catálogo inteiro.'}</p></div>`;
     const reference=panel.querySelector('.req-foundation-section');reference?.parentNode.insertBefore(block,reference);
     const oldDone=modalDone;
     modalDone=()=>{
       const chosen=kind==='permission'?[...panel.querySelectorAll('[data-v13-approved]:checked')].map(x=>x.value):[];
       const link=kind==='vinculo'?$id('v13CompanyLink').value.trim():'';
       if(kind==='permission'&&!chosen.length){toast('Selecione a permissão autorizada no parecer.');return}
       if(kind==='vinculo'&&link.length<5){toast('Identifique a empresa autorizada com pelo menos 5 caracteres.');return}
       if(kind==='role'&&!['Analista Geral','Administrador','Usuário Empresa/Startup'].includes(r.requestedRole)){toast('O perfil solicitado não é válido.');return}
       const before=r.status;
       oldDone?.();
       if(before==='Pendente'&&r.status==='Aprovada'){
         r.requestKind=kind;r.approvedPermissionIds=chosen;r.approvedCompanyScope=link||null;
         r.approvedScope=r.review?.customScope||r.scope||r.level;
         if(kind==='role')r.approvedRole=r.requestedRole;
         persist();updateUI();
       }
     };
   },0);
 },true);
 // Suspensão e reativação exigem justificativa; não existe revogação real de sessão neste HTML.
 document.addEventListener('click',ev=>{
   if(window.ADTIS_LIVE)return;
   const btn=ev.target.closest('#actState');if(!btn)return;
   ev.preventDefault();ev.stopImmediatePropagation();
   const name=$id('editBody')?.querySelector('.n-viewgrid div:first-child span')?.textContent;
   const u=USERS.find(u=>u.name===name);if(!u)return;
   const old=u.status;
   const action=old==='Ativo'?'Suspender':old==='Suspenso'?'Reativar':old==='Pendente'?'Revogar cadastro':'Reabrir cadastro';
   modal(action+' · '+u.name,`<p class="n-sub">Estado atual: <strong>${safe(old)}</strong>. Esta operação afetará as permissões efetivas na demonstração.</p><div class="field"><label for="v13StatusReason">Justificativa administrativa <em>*</em></label><textarea class="control" id="v13StatusReason" rows="3"></textarea></div><label class="adtis-gate-check"><input type="checkbox" id="v13StatusConfirm"> Confirmo a mudança de estado e o registro na auditoria.</label>`,()=>{
     const reason=$id('v13StatusReason').value.trim();if(reason.length<20){toast('Informe uma justificativa de 20 caracteres ou mais.');return}
     if(!$id('v13StatusConfirm').checked){toast('Confirme a mudança.');return}
     u.status=old==='Ativo'?'Suspenso':old==='Suspenso'?(u.accountApproved&&u.accessReleased&&u.activationVerified?'Ativo':'Pendente'):old==='Pendente'?'Revogado':'Pendente';
     if(u.status==='Revogado'){u.permissions=[];u.rights=0;u.pendingPermissions=[];u.accessReleased=false;u.activationVerified=false;u.accountApproved=false;}
     u.sessionVersion=(u.sessionVersion||0)+1;
     audit(`Estado da conta alterado: ${u.name}`,`${old} → ${u.status}; motivo: ${reason}`);
     closeModal();updateUI();toast('Estado atualizado somente na demonstração.');
   },action);
 },true);
 // Detalhamento do ciclo: garantir que uma conta pendente não exiba permissões efetivas.
 function refreshApprovedButtons(){
   approvedSection?.querySelectorAll('[data-account-action]').forEach(el=>{
     const u=user(el.dataset.userId);if(!u)return;
     if(u.status==='Pendente'){
       el.dataset.accountAction=!u.accountApproved?'approve':!u.accessReleased?'release':'activate';
       el.textContent=!u.accountApproved?'Aprovar cadastro':!u.accessReleased?'Liberar permissões':'Concluir ativação';
     }else if(u.status==='Ativo'&&pendingApply(u).length){el.dataset.accountAction='apply';el.textContent='Aplicar pedido';}
   });
 }
 const fromRender=window.renderPeople;
 window.renderPeople=function(){
   fromRender();refreshApprovedButtons();
   approvedSection?.querySelectorAll('.adtis-approved-item').forEach(card=>{
     const id=Number(card.querySelector('.adtis-approved-tag')?.textContent.match(/#(\d+)/)?.[1]);
     const r=REQUESTS.find(r=>r.id===id);
     if(!r?.appliedAt)return;
     const status=card.querySelector('.adtis-approved-warning');
     if(status)status.textContent='Pedido aplicado em '+new Date(r.appliedAt).toLocaleString('pt-BR')+' · situação da conta independente.';
   });
 };
 const priorRequestRender=window.renderRequests;
 window.renderRequests=function(){
   priorRequestRender();
   $id('requestsList')?.querySelectorAll('.request-person-card').forEach(card=>{
     const id=Number(card.querySelector('.request-number')?.textContent.match(/#(\d+)/)?.[1]);
     const r=REQUESTS.find(r=>r.id===id);
     if(!r||r.status!=='Aprovada')return;
     const foot=card.querySelector('.request-safety');
     if(foot&&r.appliedAt)foot.innerHTML='<strong>Solicitação concluída · autorização aplicada.</strong> O registro foi arquivado na lista Concluídas e permanece na auditoria da pessoa.';
   });
 };
 // Permissões válidas: nova concessão precisa constar de uma aprovação explícita.
 window.adtisGrantCanBeAdded=function(id,permissionId){return listAllowed(user(id)||{}).has(permissionId)};
 // Atualizar a auditoria demonstrativa e o snapshot ao registrar operações do código legado.
 const originalLog=logAction;
 logAction=function(kind,title,detail){if(window.ADTIS_LIVE)return;originalLog(kind,title,detail);persist()};
 window.addEventListener('pagehide',persist);
 window.adtisV13={approveAccount,releaseAccount,activateAccount,applyActive,effectiveRights:window.adtisEffectiveRights,save: persist};
 updateUI();
})();
