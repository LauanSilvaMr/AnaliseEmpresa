/* SUPERADMIN: demonstração local de edição individual e perfil sincronizado.
 * Não representa autenticação, autorização nem persistência de servidor. */
(function(){
 const ROLE_TO_PRESET={'Analista':'analista','Administrador subordinado':'admin','Gestor empresarial':'gestor','Colaborador empresarial':'colaborador','Personalizado':'nenhum','Analista Geral':'analista','Administrador':'admin','Usuário Empresa/Startup':'gestor'};
 const TYPE_NAME={read:'Visualizar',write:'Editar',critical:'Aprovar / gerir',danger:'Sensível'};
 const TYPE_COLOR={read:'#14574b',write:'#2f9b83',critical:'#c98a2b',danger:'#94560f'};
 let currentId=null, draft=new Set(), original=new Set(), originalRole='', statusReady=false;
 let pgCollapsed=new Set(DATA.map(g=>g.key).filter(k=>k!=='plataforma' && k!=='disec'));
 function ensureUserRights(u){
   if(u.status==='Pendente'||u.status==='Revogado'){u.permissions=[];u.rights=0;return}
   if(!Array.isArray(u.permissions)){
     let preset=ROLE_TO_PRESET[u.role]||'nenhum';
     u.permissions=[...(PRESETS[preset]||[])];
   }
   u.permissions=u.permissions.filter(id=>byId.has(id));
   u.rights=u.permissions.length;
 }
 function chosen(){return USERS.find(u=>String(u.id)===String(currentId))}
 function key(arr){return [...arr].sort().join('|')}
 function counts(){const a={read:0,write:0,critical:0,danger:0};for(const id of draft){const p=byId.get(id);if(p)a[p.type]++}return a}
 function isDirty(){return key(draft)!==key(original)||$('pgRole').value!==originalRole}
 function manageLoad(u){if(!u)return;ensureUserRights(u);currentId=u.id;original=new Set(u.permissions);draft=new Set(u.permissions);originalRole=u.role;$('pgRole').value=[...$('pgRole').options].some(o=>o.value===u.role)?u.role:'Personalizado';$('pgReason').value='';$('pgConfirm').checked=false;$('pgSearch').value='';$('pgOnly').checked=false;manageRender()}
 function refreshChoices(){
   const chosenId=currentId;
   $('pgUser').innerHTML=USERS.map(u=>`<option value="${safe(u.id)}">${safe(u.name)} — ${safe(u.role)}</option>`).join('');
   if(USERS.some(u=>String(u.id)===String(chosenId))) $('pgUser').value=String(chosenId);
   else if(USERS.length)manageLoad(USERS[0]);
 }
 function manageRender(){
   const u=chosen();if(!u)return;
   const query=$('pgSearch').value.trim().toLocaleLowerCase('pt-BR');const only=$('pgOnly').checked;
   const role=$('pgRole').value;
   $('pgIdentity').innerHTML=`<span class="pg-avatar">${safe(u.name.slice(0,1).toUpperCase())}</span><span class="pg-personinfo"><strong>${safe(u.name)}</strong><small>${safe(u.email)} · ${safe(u.org)} · ${safe(u.team)}</small></span><span class="pg-identity-pill">${safe(u.status)}</span>`;
   const expandBtn=$('pgExpandAll');
   if(expandBtn){
     const anyCollapsed=DATA.some(g=>pgCollapsed.has(g.key));
     expandBtn.textContent=anyCollapsed?'Expandir tudo':'Recolher tudo';
     expandBtn.setAttribute('aria-label',anyCollapsed?'Expandir todos os grupos':'Recolher todos os grupos');
   }
   $('pgModules').innerHTML=DATA.map(group=>{
     const rights=group.rights.map(r=>byId.get(r[0])).filter(p=>(!only||draft.has(p.id))&&(!query||[p.name,p.desc,p.id,group.name].join(' ').toLocaleLowerCase('pt-BR').includes(query)));
     if(!rights.length)return '';
     const total=group.rights.filter(r=>draft.has(r[0])).length;
     const isCollapsed=pgCollapsed.has(group.key);
     return `<section class="pg-group ${isCollapsed?'is-collapsed':'is-open'}" data-module="${group.key}">
       <div class="pg-group-head" role="button" tabindex="0" aria-expanded="${!isCollapsed}" aria-label="${isCollapsed?'Expandir':'Recolher'} ${safe(group.name)}" title="Clique nesta faixa para ${isCollapsed?'expandir':'recolher'}">
         <div class="pg-heading"><strong>${safe(group.name)}</strong><small>${safe(group.desc)}</small></div>
         <span class="pg-group-count">${total}/${group.rights.length}</span>
         <div class="pg-group-actions">
           <button class="pg-readbtn" type="button" data-pg-read="${group.key}" title="Concede apenas permissões de consulta neste grupo ao rascunho">+ Leituras</button>
           <button class="pg-toggle" type="button" data-pg-toggle="${group.key}" aria-expanded="${!isCollapsed}">${isCollapsed?'Expandir':'Recolher'}</button>
         </div>
       </div>
       ${isCollapsed?'':`<div class="pg-group-items">${rights.map(p=>`<label class="pg-right ${draft.has(p.id)?'on':''}" data-level="${p.type}"><input type="checkbox" data-grant="${safe(p.id)}" ${draft.has(p.id)?'checked':''}/><span><strong>${safe(p.name)}</strong><small>${safe(p.desc)}</small></span><span class="pg-chip" data-kind="${p.type}" title="Nível de permissão: ${TYPE_NAME[p.type]}">${permissionIcon(p.type)}${TYPE_NAME[p.type]}</span></label>`).join('')}</div>`}
     </section>`
   }).join('')||'<div class="empty">Nenhuma permissão corresponde aos filtros.</div>';
   const c=counts(),total=draft.size,added=[...draft].filter(x=>!original.has(x)),removed=[...original].filter(x=>!draft.has(x));
   $('pgPeopleCount').textContent=USERS.length;$('pgTotal').textContent=total;$('pgAdded').textContent=added.length;$('pgRemoved').textContent=removed.length;
   if(!$('pageGrants').hidden){for(const [kind,field] of Object.entries({read:'keyRead',write:'keyWrite',critical:'keyCritical',danger:'keyDanger'}))if($(field))$(field).textContent=c[kind];}
   $('pgProfileCard').innerHTML=`<strong>${safe(u.name)}</strong><small>${safe(u.email)}</small><div class="pg-rolebadges"><span>${safe(role)}</span><span>${safe(u.org)}</span><span>${safe(u.status)}</span><span>${total} permissões</span></div>`;
   $('pgSync').textContent=isDirty()?'Prévia · não aplicada':'Perfil sincronizado';$('pgSync').classList.toggle('dirty',isDirty());
   const types=['read','write','critical','danger'];$('pgBars').innerHTML=types.map(t=>`<span style="background:${TYPE_COLOR[t]};width:${total?100*c[t]/total:0}%" title="${TYPE_NAME[t]}: ${c[t]}"></span>`).join('');
   $('pgStatline').innerHTML=types.map(t=>`<span class="pg-chip" data-kind="${t}">${TYPE_NAME[t]}: ${c[t]}</span>`).join('');
   $('pgAccess').innerHTML=DATA.map(g=>{const n=g.rights.filter(r=>draft.has(r[0])).length;return `<div class="pg-access-row"><span><strong>${safe(g.name)}</strong><small style="display:block">${n} de ${g.rights.length} ações</small></span><span class="${n?'pg-access-yes':'pg-access-no'}">${n?'✓ Disponível':'— Sem acesso'}</span></div>`}).join('');
   const frag=(ids)=>ids.length?ids.slice(0,2).map(id=>byId.get(id)?.name||id).join(', ')+(ids.length>2?` e mais ${ids.length-2}`:''):'nenhuma';
   $('pgDiff').innerHTML=isDirty()?`<strong>Alterações aguardando confirmação</strong><br><em>+${added.length}</em> concessões: ${safe(frag(added))}<br><em>−${removed.length}</em> retiradas: ${safe(frag(removed))}<br>${role!==originalRole?'Função: '+safe(originalRole)+' → '+safe(role):'Função mantida'}`:'✓ <strong>Perfil já sincronizado</strong>. Nenhuma mudança pendente.';
   const pendingLock=u.status!=='Ativo'||!u.accountApproved||!u.accessReleased||!u.activationVerified;
   $('pgSave').disabled=!isDirty()||pendingLock;
   $('pgSave').textContent=pendingLock?'Bloqueado · aguarda aprovação e liberação':(isDirty()?'✓ Confirmar e sincronizar perfil':'✓ Perfil já sincronizado');
   $('pgRole').disabled=pendingLock;
   $('pgTemplate').disabled=pendingLock;
   $('pgReset').disabled=pendingLock;
   $('pgModules').querySelectorAll('input[data-grant],button[data-pg-read]').forEach(el=>el.disabled=pendingLock);
   let lockHint=document.getElementById('adtisPermissionLock');
   if(!lockHint){lockHint=document.createElement('div');lockHint.id='adtisPermissionLock';lockHint.className='adtis-permission-lock';$('pgIdentity').insertAdjacentElement('afterend',lockHint)}
   lockHint.hidden=!pendingLock;
   lockHint.textContent=pendingLock?'Sem acesso: a conta não recebeu permissões. A aprovação do cadastro e a liberação administrativa devem ocorrer em Pessoas.':'';
 }
 function switchPerson(id){if(isDirty() && !confirm('Existem alterações não aplicadas. Descartar rascunho e abrir outra pessoa?')){const old=chosen();if(old)$('pgUser').value=String(old.id);return}manageLoad(USERS.find(x=>String(x.id)===String(id)))}
 function doSave(){const u=chosen();if(!u||!isDirty())return;if(u.status!=='Ativo'||!u.accountApproved||!u.accessReleased||!u.activationVerified){toast('Conta sem acesso: complete aprovação, liberação e ativação antes de editar.');return}
   if(u.role.toLowerCase().includes('superadmin')){toast('Conta Superadmin protegida: alteração não disponível nesta demonstração.');return}
   const reason=$('pgReason').value.trim();if(reason.length<10){toast('Informe uma justificativa de pelo menos 10 caracteres.');$('pgReason').focus();return}
   if(!$('pgConfirm').checked){toast('Confirme que revisou a conta e suas permissões.');return}
   if(!draft.size){toast('O perfil precisa manter ao menos uma permissão, ou utilize suspensão de conta.');return}
   const newHigh=[...draft].some(id=>!original.has(id)&&['danger','critical'].includes(byId.get(id).type));
   if(newHigh && !confirm('Esta edição CONCEDE permissões sensíveis de aprovação ou administração. Aplicar somente na demonstração?'))return;
   const added=[...draft].filter(x=>!original.has(x)),removed=[...original].filter(x=>!draft.has(x));const oldRole=u.role;
   if(added.length){toast('Novas permissões devem ser aplicadas pelo fluxo de solicitações aprovadas em Pessoas.');return}
   u.sessionVersion=(u.sessionVersion||0)+1;
   u.permissions=[...draft];u.rights=u.permissions.length;
   u.permissionGrants=(u.permissionGrants||[]).filter(g=>u.permissions.includes(g.id));
   u.role=$('pgRole').value;
   logAction('conta',`Permissões atualizadas: ${u.name}`,`${oldRole} → ${u.role}; +${added.length} concessão(ões), -${removed.length} retirada(s). Motivo: ${reason}`);
   original=new Set(draft);originalRole=u.role;$('pgReason').value='';$('pgConfirm').checked=false;
   refreshChoices();$('pgUser').value=String(u.id);manageRender();renderPeople();window.refreshSecurityUsers?.();
   toast('Permissões atualizadas no perfil fictício de '+u.name+'.');
 }
 $('pgUser').addEventListener('change',e=>switchPerson(e.target.value));
 $('pgRole').addEventListener('change',manageRender);
 $('pgSearch').addEventListener('input',()=>{if($('pgSearch').value.trim())pgCollapsed.clear();manageRender()});
 $('pgOnly').addEventListener('change',()=>{if($('pgOnly').checked)pgCollapsed.clear();manageRender()});
 $('pgModules').addEventListener('change',e=>{const input=e.target.closest('input[data-grant]');if(!input)return;input.checked?draft.add(input.dataset.grant):draft.delete(input.dataset.grant);manageRender()});
 function pgToggleGroup(groupKey){
   if(!DATA.some(g=>g.key===groupKey))return;
   pgCollapsed.has(groupKey)?pgCollapsed.delete(groupKey):pgCollapsed.add(groupKey);
   manageRender();
   const header=[...$('pgModules').querySelectorAll('.pg-group')]
     .find(el=>el.dataset.module===groupKey)?.querySelector('.pg-group-head');
   header?.focus({preventScroll:true});
 }
 $('pgModules').addEventListener('click',e=>{
   const readButton=e.target.closest('[data-pg-read]');
   if(readButton){
     e.stopPropagation();
     const g=DATA.find(g=>g.key===readButton.dataset.pgRead);
     if(!g)return;
     g.rights.filter(right=>right[3]==='read').forEach(right=>draft.add(right[0]));
     manageRender();
     toast('Permissões de consulta de '+g.name+' adicionadas ao rascunho. Confirme para aplicar.');
     return;
   }
   const header=e.target.closest('.pg-group-head');
   if(header&&$('pgModules').contains(header)){
     const key=header.closest('.pg-group')?.dataset.module;
     if(key)pgToggleGroup(key);
   }
 });
 $('pgModules').addEventListener('keydown',e=>{
   if(e.target.matches('.pg-group-head')&&(e.key==='Enter'||e.key===' ')){
     e.preventDefault();
     const key=e.target.closest('.pg-group')?.dataset.module;
     if(key)pgToggleGroup(key);
   }
 });
 $('pgExpandAll').addEventListener('click',()=>{
   if(pgCollapsed.size)pgCollapsed.clear();
   else pgCollapsed=new Set(DATA.map(g=>g.key));
   manageRender();
 });
 $('pgTemplate').onclick=()=>{const p=ROLE_TO_PRESET[$('pgRole').value];if(!p){toast('Selecione um perfil com conjunto sugerido antes.');return}draft=new Set(PRESETS[p]);manageRender();toast('Modelo aplicado ao rascunho. Confirme antes de sincronizar.')} ;
 $('pgReset').onclick=()=>{const u=chosen();if(u)manageLoad(u);toast('Rascunho descartado. O perfil continua como estava.')};
 $('pgSave').onclick=doSave;
 window.renderGrantManager=function(){refreshChoices();if(currentId!==null && chosen() && !isDirty())manageLoad(chosen());else manageRender()};
 window.selectGrantsUser=function(id){const u=USERS.find(u=>String(u.id)===String(id));if(u){manageLoad(u);$('pgUser').value=String(id)}};
 USERS.forEach(ensureUserRights);
 // Atualiza aba de perfil quando novo convite é criado no protótipo.
 $('makeInvite')?.addEventListener('click',()=>queueMicrotask(()=>{refreshChoices();$('pgPeopleCount').textContent=USERS.length}));
 refreshChoices();if(USERS.length)manageLoad(USERS[0]);
})();
