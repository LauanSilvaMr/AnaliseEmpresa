/* Visual: separação conta, solicitações e aprovação. Sem alteração nas concessões. */
(function(){
 const page=document.getElementById('pagePeople');
 const approvedSection=page?.querySelector('.adtis-approved-people');
 const directory=page?.querySelector('.people-directory');
 const stats=document.getElementById('peopleStats');
 const table=document.getElementById('peopleTable');
 const headers=directory?.querySelector('.n-table thead tr');
 const search=document.getElementById('peopleSearch');
 const select=document.getElementById('peopleFilter');
 if(!page||!approvedSection||!directory||!stats||!table||!headers)return;
 const normalize=x=>String(x||'').trim().toLocaleLowerCase('pt-BR');
 const initials=name=>String(name||'').trim().split(/\s+/).slice(0,2).map(s=>s[0]||'').join('').toUpperCase()||'?';
 const findAccount=r=>USERS.find(u=>u.id===r.userId)||USERS.find(u=>r.email&&normalize(u.email)===normalize(r.email))||USERS.find(u=>normalize(u.name)===normalize(r.person));
 const requestsFor=user=>REQUESTS.filter(r=>{const linked=findAccount(r);return linked?.id===user.id});
 let quick='all';
 let filters=directory.querySelector('.adtis-people-quick');
 if(!filters){filters=document.createElement('div');filters.className='adtis-people-quick';
   filters.setAttribute('role','group');filters.setAttribute('aria-label','Filtro rápido de pessoas');
   const tools=directory.querySelector('.n-tools');tools?.insertAdjacentElement('beforebegin',filters)}
 let intro=stats.nextElementSibling;
 if(!intro?.classList?.contains('adtis-flow-note')){
   intro=document.createElement('div');intro.className='adtis-flow-note';
   stats.insertAdjacentElement('afterend',intro);
 }
 function quickFilterMenu(){
   const count={all:USERS.length,active:USERS.filter(u=>u.status==='Ativo').length,
      invitation:USERS.filter(u=>u.status==='Pendente').length,
      pending:USERS.filter(u=>requestsFor(u).some(r=>r.status==='Pendente')).length,
      approved:USERS.filter(u=>requestsFor(u).some(r=>r.status==='Aprovada'&&!r.appliedAt)).length};
   const options=[['all','Todas'],['active','Contas ativas'],['invitation','Sem acesso'],['pending','Pedidos em análise'],['approved','Pedidos aprovados']];
   filters.innerHTML=options.map(([key,label])=>`<button type="button" class="${quick===key?'is-active':''}" data-people-quick="${key}" aria-pressed="${quick===key}">${label}<span class="filter-number">${count[key]}</span></button>`).join('');
 }
 function approvedOverview(){
  const approved=REQUESTS.filter(r=>r.status==='Aprovada'&&!r.appliedAt);
  const n=approved.length;
  approvedSection.innerHTML=`<div class="adtis-approved-people-head"><div><h3>Pedidos aprovados · aguardando aplicação</h3><p>Exibe somente autorizações ainda não efetivadas. Pedidos concluídos permanecem em Solicitações → Concluídas e na linha do tempo da pessoa.</p></div><span class="adtis-approved-count">${n} aprovado${n===1?'':'s'}</span></div>`;
  if(!n){
    const empty=document.createElement('div');empty.className='adtis-approved-none';
    empty.textContent='Nenhum pedido aguardando aplicação. Os pedidos concluídos podem ser consultados em Solicitações → Concluídas.';
    approvedSection.append(empty);return;
  }
  const content=document.createElement('div');content.className='adtis-approved-items';
  for(const r of approved){
    const user=findAccount(r);
    const next=r.appliedAt?'Pedido aplicado ao perfil em '+new Date(r.appliedAt).toLocaleDateString('pt-BR'):!user?'Vincular a uma conta ou completar cadastro':user.status==='Pendente'?(user.accountApproved?'Liberar acesso com permissões selecionadas':'Aprovar cadastro e depois liberar acesso'):user.status==='Ativo'?'Aplicar a autorização adicional após validação de escopo':'Revisar a situação da conta antes da concessão';
    const el=document.createElement('article');el.className='adtis-approved-item';
    el.innerHTML=`<div class="adtis-approved-item-top"><strong class="adtis-approved-person">${safe(r.person)}</strong><span class="adtis-approved-tag">Pedido #${safe(r.id)} aprovado</span><span class="adtis-approved-request">${safe(r.ask)}</span></div>
      <div class="adtis-approved-meta"><div><span>Conta</span><strong>${safe(user?.status||'Não vinculada')}</strong></div><div><span>Equipe</span><strong>${safe(r.team||'Não informada')}</strong></div><div><span>Próxima etapa</span><strong>${safe(next)}</strong></div></div>
      <div class="adtis-approved-actions">${user?`<button class="btn" data-adtis-action="person" data-adtis-request-id="${safe(r.id)}">Ver cadastro</button><button class="btn" data-account-action="${user.status==='Pendente'?(user.accountApproved?'release':'approve'):'grants'}" data-user-id="${user.id}">${user.status==='Pendente'?(user.accountApproved?'Liberar acesso':'Aprovar cadastro'):'Editar permissões'}</button>`:`<button class="btn" data-adtis-create-invite="1">Abrir novo convite</button>`}</div>`;
    content.append(el);
  }
  approvedSection.append(content);
 }
 function accountStatus(status){
  return status==='Ativo'?'Acesso liberado':status==='Pendente'?'Acesso bloqueado · 0 permissões':status==='Suspenso'?'Acesso interrompido':status==='Revogado'?'Convite ou conta revogado':'Verificar estado da conta';
 }
 function requestCell(reqs){
  const pending=reqs.filter(r=>r.status==='Pendente');
  const approved=reqs.filter(r=>r.status==='Aprovada'&&!r.appliedAt);
  const concluded=reqs.filter(r=>r.status==='Aprovada'&&!!r.appliedAt);
  const rejected=reqs.filter(r=>r.status==='Rejeitada');
  if(!reqs.length)return '<span class="people-no-requests">Sem solicitações registradas</span>';
  let result='<div class="people-request-summary">';
  if(pending.length)result+=`<span class="people-request-chip pending">${pending.length} em análise</span><span class="people-request-detail">${safe(pending[0].ask)}</span>`;
  if(approved.length)result+=`<span class="people-request-chip approved">${approved.length} aguardando aplicação</span><span class="people-request-detail">Acesso aprovado, mas ainda não efetivado.</span>`;
  if(concluded.length)result+=`<span class="people-request-chip approved">${concluded.length} concluído(s)</span><span class="people-request-detail">Pedidos aplicados; disponíveis no histórico.</span>`;
  if(rejected.length)result+=`<span class="people-request-chip rejected">${rejected.length} ${rejected.length===1?'recusado':'recusados'}</span>`;
  result+='<button class="people-request-action" type="button" data-go-requests>Ver solicitações</button></div>';
  return result;
 }
 function update(){
  const active=USERS.filter(u=>u.status==='Ativo').length;
  const invitations=USERS.filter(u=>u.status==='Pendente').length;
  const suspended=USERS.filter(u=>u.status==='Suspenso').length;
  const cards=[['Pessoas cadastradas',USERS.length,'Registros no diretório'],['Contas ativas',active,'Acesso já ativado'],['Convites pendentes',invitations,'Aguardam ativação da conta'],['Contas suspensas',suspended,'Acesso interrompido']];
  stats.innerHTML=cards.map(([name,n,desc])=>`<div class="n-stat"><span>${name}</span><strong>${n}</strong><small>${desc}</small></div>`).join('');
  const reviewCount=REQUESTS.filter(r=>r.status==='Pendente').length;
  intro.innerHTML=`<div><strong>Conta e solicitação são situações diferentes</strong><p>Conta pendente = acesso bloqueado, zero permissões. Após aprovação do cadastro, o Superadmin ainda precisa liberar os acessos explicitamente. Solicitações adicionais são independentes da situação da conta.</p></div><span class="adtis-flow-state">${reviewCount} ${reviewCount===1?'pedido aguardando análise':'pedidos aguardando análise'}</span>`;
  quickFilterMenu();approvedOverview();
  const q=normalize(search?.value);
  const state=select?.value||'all';
  const filtered=USERS.filter(u=>{
     const relevant=requestsFor(u);
     const searchMatch=normalize([u.name,u.email,u.role,u.team,u.org].join(' ')).includes(q);
     const stateMatch=state==='all'||u.status===state;
     const quickMatch=quick==='all'||(quick==='active'&&u.status==='Ativo')||(quick==='invitation'&&u.status==='Pendente')||(quick==='pending'&&relevant.some(r=>r.status==='Pendente'))||(quick==='approved'&&relevant.some(r=>r.status==='Aprovada'&&!r.appliedAt));
     return searchMatch&&stateMatch&&quickMatch;
  });
  document.getElementById('peopleResults').textContent=filtered.length+' '+(filtered.length===1?'registro':'registros');
  headers.innerHTML='<th>Pessoa</th><th>Perfil e vínculo</th><th>Situação da conta</th><th>Solicitações</th><th>Ações</th>';
  table.innerHTML=filtered.map(u=>{
    const reqs=requestsFor(u);
    return `<tr><td data-label="Pessoa"><div class="people-person"><div class="people-avatar">${safe(initials(u.name))}</div><div><strong class="person-name">${safe(u.name)}</strong><span class="person-mail">${safe(u.email)}</span></div></div></td>
     <td data-label="Perfil e vínculo"><div class="people-role"><strong>${safe(u.role)}</strong><small>${safe(u.team)}</small><span class="people-org">${safe(u.org)}</span><span class="people-expiry">Validade: ${safe(u.expires)}</span></div></td>
     <td data-label="Situação da conta">${stateBadge(u.status)}<span class="people-status-description">${u.status==='Pendente'?(u.accountApproved?'Cadastro aprovado · liberação pendente':'Sem acesso · cadastro não aprovado'):accountStatus(u.status)}</span>${u.status==='Pendente'?'<span class="adtis-no-permissions-tag">0 permissões efetivas</span>':''}</td>
     <td data-label="Solicitações">${requestCell(reqs)}</td>
     <td data-label="Ações"><div class="n-row-actions"><button class="btn" type="button" data-detail-user="${u.id}">Detalhes</button>${u.status==='Pendente'?`<button class="btn adtis-flow-primary" type="button" data-account-action="${u.accountApproved?(requestsFor(u).some(r=>r.status==='Pendente')?'review':'release'):'approve'}" data-user-id="${u.id}">${u.accountApproved?(requestsFor(u).some(r=>r.status==='Pendente')?'Analisar pedido':'Liberar acesso'):'Aprovar cadastro'}</button>`:`<button class="btn" type="button" data-grants-user="${u.id}">Permissões</button>`}</div></td></tr>`;
  }).join('')||'<tr><td colspan="5" class="n-empty">Nenhuma pessoa encontrada. Ajuste a pesquisa ou os filtros.</td></tr>';
 }
 filters.addEventListener('click',e=>{
   const button=e.target.closest('[data-people-quick]');if(!button)return;
   quick=button.dataset.peopleQuick;
   if(select)select.value='all';
   update();
 });
 table.addEventListener('click',e=>{
   if(e.target.closest('[data-go-requests]'))document.getElementById('tabRequests')?.click();
 });
 approvedSection.addEventListener('click',e=>{
   if(e.target.closest('[data-adtis-create-invite]'))document.getElementById('tabNew')?.click();
 });
 window.renderPeople=update;
 update();
})();
