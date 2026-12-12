/* ADTIS 2.0 v15 | Consolidação demonstrativa, sem alterar componentes existentes. */
(function(){
 'use strict';
 const el=id=>document.getElementById(id);
 const now=()=>new Date().toISOString();
 const norm=v=>String(v||'').trim().toLocaleLowerCase('pt-BR');
 const byUserId=id=>USERS.find(u=>String(u.id)===String(id));
 const reqUser=r=>USERS.find(u=>u.id===r.userId)||USERS.find(u=>r.email&&norm(u.email)===norm(r.email))||USERS.find(u=>norm(u.name)===norm(r.person));
 const requestsOf=u=>REQUESTS.filter(r=>reqUser(r)?.id===u.id);
 const approvedOf=u=>requestsOf(u).filter(r=>r.status==='Aprovada');
 const pendingOf=u=>requestsOf(u).filter(r=>r.status==='Pendente');
 const validRoles=['Analista Geral','Administrador','Usuário Empresa/Startup'];
 const active=u=>u.status==='Ativo'&&u.accountApproved===true&&u.accessReleased===true&&u.activationVerified===true;
 const daysUntil=date=>date?Math.ceil((Date.parse(date)-Date.now())/86400000):null;
 const fmt=date=>date?new Date(date).toLocaleDateString('pt-BR'):'Não definido';
 const cleanDate=(v)=>{if(!v)return null;const m=String(v).match(/^(\d{2})\/(\d{2})\/(\d{4})$/);if(m)return new Date(+m[3],+m[2]-1,+m[1],23,59,59).toISOString(); const parsed=Date.parse(v);return Number.isFinite(parsed)?new Date(parsed).toISOString():null};
 const sameEmail=email=>USERS.some(u=>norm(u.email)===norm(email));
 const escapeText=safe;
 function persist(){window.adtisV13?.save?.()}
 function note(kind,title,detail){logAction(kind,title,detail);persist()}
 function announce(msg){toast(msg)}
 function normalizeAccounts(){
   if(window.ADTIS_LIVE)return;
   USERS.forEach(u=>{
     delete u.secretDemo;
     u.inviteStatus ||= u.status==='Pendente'?(u.createdFromRequest?'Não enviado':'Enviado (simulação)'):'Aceito (simulação)';
     u.inviteCreatedAt ||= u.createdAt||null;
     u.expiryAt ||= cleanDate(u.expires);
     u.sessionVersion ||= 0;
     if(u.status!=='Ativo')u.rights=0;
     if(u.status==='Pendente')u.permissions=[];
     if(!Array.isArray(u.permissionGrants))u.permissionGrants=[];
     if(!Array.isArray(u.companyLinkGrants))u.companyLinkGrants=[];
   });
 }
 normalizeAccounts();
 // A liberação efetiva considera estado, vencimento global e vencimento por permissão.
 const previousRights=window.adtisEffectiveRights;
 window.adtisEffectiveRights=function(id){
   const u=byUserId(id);if(!u||!active(u))return [];
   if(u.expiryAt&&Date.parse(u.expiryAt)<=Date.now())return [];
   const base=typeof previousRights==='function'?previousRights(id):u.permissions||[];
   return [...new Set(base)].filter(pid=>byId.has(pid)&&!u.permissionGrants.some(g=>g.id===pid&&g.expiresAt&&Date.parse(g.expiresAt)<=Date.now()));
 };
 // O ato de criar um convite demonstrativo nunca pode duplicar o e-mail.
 const inviteBtn=el('makeInvite');
 if(inviteBtn){
   inviteBtn.addEventListener('click',ev=>{
     const email=el('email')?.value||'';
     if(sameEmail(email)){
       ev.preventDefault();ev.stopImmediatePropagation();
       announce('Este e-mail já possui cadastro. Use Pessoas para acompanhar a conta existente.');
       el('email')?.focus();return;
     }
     const name=norm(el('nome')?.value);
     if(USERS.some(u=>norm(u.name)===name)){
       ev.preventDefault();ev.stopImmediatePropagation();
       announce('Já existe uma pessoa com este nome. Confira o diretório antes de criar outro convite.');
       return;
     }
   },true);
   inviteBtn.addEventListener('click',()=>{
     queueMicrotask(()=>{
       const email=norm(el('email')?.value);
       const u=USERS.find(u=>norm(u.email)===email);
       if(!u||u.inviteCreatedAt)return;
       u.inviteCreatedAt=now();u.inviteStatus='Não enviado';
       const expiry=({'24h':1,'72h':3,'7d':7,'14d':14})[el('inviteLife')?.value]||0;
       if(Number.isFinite(expiry)&&expiry>0)u.inviteExpiresAt=new Date(Date.now()+expiry*86400000).toISOString();
       persist();
     });
   });
 }
 function parseAuditAt(entry){
   if(entry.atISO&&Number.isFinite(Date.parse(entry.atISO)))return Date.parse(entry.atISO);
   const value=String(entry.at||'').trim();
   const m=value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[,\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
   if(m)return new Date(Number(m[3]),Number(m[2])-1,Number(m[1]),Number(m[4]||0),Number(m[5]||0),Number(m[6]||0)).getTime();
   const result=Date.parse(value);return Number.isFinite(result)?result:0;
 }
 // Usa a renderização já existente, corrigindo a ordem sem perder filtros e aparência.
 const origAudit=window.renderAudit;
 window.renderAudit=function(){
   if(!el('auditList')||typeof origAudit!=='function')return;
   const f=el('auditFilter')?.value||'all',q=norm(el('auditSearch')?.value);
   const copy=[...AUDIT];AUDIT.sort((a,b)=>parseAuditAt(b)-parseAuditAt(a));
   origAudit();AUDIT.splice(0,AUDIT.length,...copy);
   el('auditList')?.querySelectorAll('.n-auditrow').forEach(row=>{row.title=window.ADTIS_LIVE?'Evento retornado pelo servidor':'Registro local demonstrativo — não substitui auditoria de servidor.'});
 };
 // Notas de expiração são deduplicadas por usuário/permissão na sessão.
 function reconcileExpiry(){
   if(window.ADTIS_LIVE)return;
   let changed=false;
   for(const u of USERS){
     if(!active(u))continue;
     if(u.roleChangeExpiresAt&&Date.parse(u.roleChangeExpiresAt)<=Date.now()&&!u.roleExpiryNotified){
       const previous=u.role;u.role=u.previousRole||'Usuário Empresa/Startup';u.roleExpiryNotified=now();
       u.sessionVersion=(u.sessionVersion||0)+1;
       note('conta','Perfil temporário expirado: '+u.name,previous+' → '+u.role+'; permissões efetivas mantidas sob o controle individual de direitos.');changed=true;
     }
     if(u.expiryAt&&Date.parse(u.expiryAt)<=Date.now()&&!u.accountExpiryNotified){
       u.accountExpiryNotified=now();note('conta','Validade do acesso encerrada: '+u.name,'A conta permanece registrada, mas as permissões efetivas são zero até revisão.');changed=true;
     }
     for(const grant of u.permissionGrants||[]){
       if(grant.expiresAt&&Date.parse(grant.expiresAt)<=Date.now()&&!grant.expiryNotified){
         grant.expiryNotified=now();const label=byId.get(grant.id)?.name||grant.id;
         note('conta','Permissão expirada: '+u.name,label+' · autorização temporária encerrada.');changed=true;
       }
     }
   }
   if(changed)persist();
 }
 const pagePeople=el('pagePeople');
 const directory=pagePeople?.querySelector('.people-directory');
 let queue=null;
 if(directory){
   queue=document.createElement('section');queue.className='panel adtis-v15-queue';queue.id='adtisPendencias';
   queue.setAttribute('aria-label','Central de pendências administrativas');
   directory.insertAdjacentElement('beforebegin',queue);
 }
 function pendingTasks(){
   const tasks=[];
   if(window.ADTIS_LIVE){
     for(const u of USERS)if(u._real&&u.status==='Ativo'&&u.expiryAt){
       const days=daysUntil(u.expiryAt);
       if(days!==null&&Number.isFinite(days)&&days<=30)tasks.push({name:u.name,desc:days<=0?'Validade encerrada':'Validade em '+days+' dia(s)',type:'validade',id:u.id,action:'details',priority:days<=0?0:5});
     }
     return tasks.sort((a,b)=>a.priority-b.priority);
   }
   for(const u of USERS){
     if(active(u)){
       const valid=u.expiryAt?daysUntil(u.expiryAt):null;
       if(valid!==null&&valid<=30)tasks.push({name:u.name,desc:valid<=0?'Conta com validade vencida':'Validade em '+valid+' dia(s)',type:'validade',id:u.id,action:'details',priority:valid<=0?0:5});
     }
   }
   return tasks.sort((a,b)=>a.priority-b.priority);
 }
 function renderQueue(){
   if(!queue)return;
   reconcileExpiry();
   const tasks=pendingTasks(),urgents=tasks.filter(t=>t.priority<=2).length;
   queue.innerHTML=`<div class="adtis-v15-head"><div><div class="section-overline">ACOMPANHAMENTO OPERACIONAL</div><h3>Pendências administrativas</h3><p>Contas com validade próxima do vencimento ou encerrada.</p></div><span class="adtis-v15-counter">${tasks.length} pendência(s)</span></div><div class="adtis-v15-tasks">${tasks.length?tasks.slice(0,8).map(task=>`<div class="adtis-v15-task"><div class="adtis-v15-task-info"><strong>${safe(task.name)}</strong><small>${safe(task.desc)}</small></div><button class="btn" type="button" data-v15-action="${task.action}" data-v15-id="${safe(task.id)}">Ver detalhes</button></div>`).join(''):'<p class="n-sub">Sem pendências administrativas no momento.</p>'}</div>${tasks.length>8?`<p class="n-help">Exibindo 8 de ${tasks.length} pendências. Utilize os filtros do diretório para consultar as demais.</p>`:''}`;
   if(el('tabPeople'))el('tabPeople').title=urgents?urgents+' pendências importantes na Gestão de Pessoas':'Gestão de Pessoas';
 }
 // Painel individual de acompanhamento, sem criar nova aba.
 function timeline(u){
   const events=[];
   if(u.inviteCreatedAt)events.push({at:Date.parse(u.inviteCreatedAt),title:'Convite preparado',detail:u.inviteStatus});
   for(const r of requestsOf(u)){
     if(r.createdAt)events.push({at:Date.parse(r.createdAt),title:'Solicitação #'+r.id,detail:r.ask});
     if(r.review?.reviewedAt||r.decidedAt)events.push({at:Date.parse(r.review?.reviewedAt||r.decidedAt),title:'Pedido '+r.status.toLowerCase(),detail:r.ask});
     if(r.appliedAt)events.push({at:Date.parse(r.appliedAt),title:'Pedido aplicado',detail:'#'+r.id+' · '+r.ask});
   }
   for(const a of AUDIT){if(norm(a.title+' '+a.detail).includes(norm(u.name)))events.push({at:parseAuditAt(a),title:a.title,detail:a.detail})}
   if(u.activatedAt)events.push({at:Date.parse(u.activatedAt),title:'Conta ativada',detail:'Ativação concluída na demonstração'});
   return events.filter(e=>Number.isFinite(e.at)&&e.at>0).sort((a,b)=>b.at-a.at).slice(0,12);
 }
 function accountStage(u){
   if(u.status==='Suspenso')return 'Suspensa — acesso bloqueado';
   if(u.status==='Revogado')return 'Revogada — acesso bloqueado';
   if(u.status==='Pendente')return !u.accountApproved?'Aguardando aprovação do cadastro':!u.accessReleased?'Cadastro aprovado · aguardando liberação':'Permissões autorizadas · aguardando ativação';
   if(u.expiryAt&&daysUntil(u.expiryAt)<=0)return 'Validade encerrada · sem acesso efetivo';
   return active(u)?'Conta ativa e verificada':'Ativação incompleta';
 }
 const previousDetail=detailsUser;
 detailsUser=function(id){
   previousDetail(id);
   if(window.ADTIS_LIVE)return;
   const u=byUserId(id);if(!u)return;
   const body=el('editBody');if(!body)return;
   const details=document.createElement('section');details.className='adtis-v15-detail';
   details.innerHTML=`<div class="adtis-v15-overview"><strong>${safe(u.name)}</strong><span>${safe(accountStage(u))}</span><small>${safe(u.email)} · ${safe(u.team)}</small></div>
     <div class="adtis-v15-detail-grid"><div><strong>Validade do acesso</strong><small>${u.expiryAt?fmt(u.expiryAt):safe(u.expires||'Não definida')}</small></div><div><strong>Vínculo</strong><small>${safe(u.org||'Não informado')}</small></div></div>
     <div class="adtis-v15-subsection"><h4>Linha do tempo administrativa</h4>${timeline(u).length?timeline(u).map(e=>`<div class="adtis-v15-event"><time>${new Date(e.at).toLocaleString('pt-BR')}</time><div><strong>${safe(e.title)}</strong><small>${safe(e.detail)}</small></div></div>`).join(''):'<p>Nenhum evento registrado para esta pessoa.</p>'}</div>
     <div class="adtis-v15-detail-actions"><button class="btn" type="button" data-v15-action="validity" data-v15-id="${u.id}">Revisar validade</button></div>`;
   body.append(details);
 };
 function inviteManagement(id){
   const u=byUserId(id);if(!u)return;
   modal('Acompanhar convite · '+u.name,`<div class="adtis-gate-info"><strong>${safe(u.name)}</strong><p>E-mail: ${safe(u.email)}</p><p>Situação demonstrativa do convite: <strong>${safe(u.inviteStatus)}</strong></p><p>Nenhum e-mail é enviado nesta versão local.</p></div>
     <div class="field"><label for="v15InviteStatus">Ação administrativa</label><select class="control" id="v15InviteStatus"><option value="send">Registrar envio simulado</option><option value="renew">Renovar validade do convite (7 dias)</option><option value="cancel">Cancelar convite não utilizado</option></select></div>
     <div class="field" style="margin-top:12px"><label for="v15InviteReason">Justificativa <em>*</em></label><textarea id="v15InviteReason" class="control" rows="3" placeholder="Explique por que este convite será atualizado."></textarea></div>`,()=>{
       const action=el('v15InviteStatus').value,reason=el('v15InviteReason').value.trim();
       if(reason.length<20){announce('Justifique a alteração em pelo menos 20 caracteres.');return}
       if(action==='cancel'&&u.status==='Ativo'){announce('Não é possível cancelar o convite de uma conta já ativa.');return}
       if(action==='cancel'){
         u.inviteStatus='Cancelado (simulação)';u.status='Revogado';u.permissions=[];u.pendingPermissions=[];u.rights=0;u.accountApproved=false;u.accessReleased=false;u.activationVerified=false;u.sessionVersion++;
       } else if(action==='renew'){
         u.inviteExpiresAt=new Date(Date.now()+7*86400000).toISOString();u.inviteStatus='Não enviado';
       } else if(u.status!=='Pendente'){
         announce('Somente convites pendentes podem receber novo envio.');return;
       } else {u.inviteStatus='Enviado (simulação)';u.inviteSentAt=now();if(!u.inviteExpiresAt)u.inviteExpiresAt=new Date(Date.now()+7*86400000).toISOString()}
       note('convite','Convite atualizado: '+u.name,action+' · '+reason);
       closeModal();window.renderPeople?.();announce('Situação do convite atualizada nesta demonstração.');
     },'Confirmar ação');
 }
 function validityManagement(id){
   const u=byUserId(id);if(!u)return;
   const current=u.expiryAt?u.expiryAt.slice(0,10):'';
   modal('Revisar validade · '+u.name,`<p class="n-sub">Defina a data de revisão do acesso. Prazo vencido bloqueia permissões efetivas no protótipo.</p><div class="field"><label for="v15Validity">Validade autorizada <em>*</em></label><input id="v15Validity" class="control" type="date" min="${new Date(Date.now()+86400000).toISOString().slice(0,10)}" value="${current}"/></div><div class="field" style="margin-top:12px"><label for="v15ValidityReason">Fundamentação <em>*</em></label><textarea id="v15ValidityReason" class="control" rows="3"></textarea></div>`,()=>{
     const value=el('v15Validity').value,reason=el('v15ValidityReason').value.trim();
     if(!value||Date.parse(value)<=Date.now()){announce('Escolha uma data futura.');return}
     if(reason.length<20){announce('Informe a fundamentação (mínimo de 20 caracteres).');return}
     u.expiryAt=new Date(value+'T23:59:59').toISOString();u.expires=value.split('-').reverse().join('/');u.accountExpiryNotified=null;
     note('conta','Validade revisada: '+u.name,`Prazo até ${u.expires}. Motivo: ${reason}`);
     closeModal();window.renderPeople?.();announce('Prazo atualizado na demonstração.');
   },'Salvar validade');
 }
 function roleRequest(id){
   const u=byUserId(id);if(!u||!active(u)){announce('Somente contas ativas podem solicitar mudança de perfil.');return}
   modal('Solicitar alteração de perfil · '+u.name,`<div class="adtis-gate-info"><strong>Perfil atual: ${safe(u.role)}</strong><p>Alterar perfil é uma decisão administrativa independente. Este formulário cria um pedido, sem conceder direitos.</p></div>
     <div class="field"><label for="v15Role">Novo perfil solicitado</label><select id="v15Role" class="control"><option value="">Selecione</option>${validRoles.filter(role=>role!==u.role).map(role=>`<option>${safe(role)}</option>`).join('')}</select></div><div class="field" style="margin-top:12px"><label for="v15RoleReason">Justificativa <em>*</em></label><textarea id="v15RoleReason" class="control" rows="3" placeholder="Descreva a necessidade da mudança e o vínculo da pessoa."></textarea></div>`,()=>{
      const role=el('v15Role').value,reason=el('v15RoleReason').value.trim();
      if(!validRoles.includes(role)||role===u.role){announce('Selecione um perfil válido e diferente do atual.');return}
      if(reason.length<20){announce('Informe uma justificativa de pelo menos 20 caracteres.');return}
      if(pendingOf(u).some(r=>r.requestKind==='role')){announce('Já existe uma alteração de perfil aguardando análise.');return}
      const id=Math.max(400,...REQUESTS.map(r=>Number(r.id)||0))+1;
      REQUESTS.unshift({id,userId:u.id,person:u.name,email:u.email,team:u.team,ask:'Alterar perfil de '+u.role+' para '+role,reason,level:'Alteração de perfil',status:'Pendente',requestKind:'role',requestedRole:role,requestedPermissionIds:[],createdAt:now(),scope:u.org});
      note('solicitacao','Mudança de perfil solicitada: '+u.name,`${u.role} → ${role}; ${reason}`);
      closeModal();window.renderRequests?.();window.renderPeople?.();announce('Pedido de alteração de perfil aguardando aprovação.');
   },'Registrar solicitação');
 }
 // O editor de permissões não concede perfis diretamente. A concessão exige pedido e análise.
 const pgSave=el('pgSave');
 pgSave?.addEventListener('click',ev=>{
   const u=byUserId(el('pgUser')?.value);
   if(!u)return;
   if(el('pgRole').value!==u.role){
     ev.preventDefault();ev.stopImmediatePropagation();
     announce('A alteração do perfil exige solicitação e aprovação específicas. Use Detalhes → Solicitar alteração de perfil.');
   }
 },true);
 const previousPeople=window.renderPeople;
 window.renderPeople=function(){
   normalizeAccounts();previousPeople();
   if(window.ADTIS_LIVE){renderQueue();return;}
   // Conta ativa não implica permissão vigente: sinalizar explicitamente a expiração.
   el('peopleTable')?.querySelectorAll('tr').forEach(row=>{
     const button=row.querySelector('[data-detail-user]');if(!button)return;
     const u=byUserId(button.dataset.detailUser);if(!u||u.status!=='Ativo')return;
     const desc=row.querySelector('.people-status-description');if(!desc)return;
     if(u.expiryAt&&Date.parse(u.expiryAt)<=Date.now()){
       desc.textContent='Conta registrada como ativa · validade vencida · acesso bloqueado';
     }else if(!window.adtisEffectiveRights(u.id).length){
       desc.textContent='Conta ativa · nenhuma permissão efetiva vigente';
     }
   });
   renderQueue();
 };
 const previousRequests=window.renderRequests;
 window.renderRequests=function(){previousRequests();renderQueue()};
 document.addEventListener('click',event=>{
   const btn=event.target.closest('[data-v15-action]');if(!btn)return;
   const action=btn.dataset.v15Action,id=btn.dataset.v15Id;
   event.preventDefault();
   if(window.ADTIS_LIVE){if(action==='details')detailsUser(id);return;}
   if(action==='details')detailsUser(Number(id));
   else if(action==='validity')validityManagement(id);
 });
 // Prepara status dos convites criados antes desta revisão e exibe pendências desde o carregamento.
 renderQueue();
 persist();
 window.adtisV15={pendingTasks,accountStage,parseAuditAt,reconcileExpiry,normalizeAccounts,roleRequest};
})();
