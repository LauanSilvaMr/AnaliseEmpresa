/* Visual da listagem de pessoas e situação da conta. */
(function(){
 const page=document.getElementById('pagePeople');
 const directory=page?.querySelector('.people-directory');
 const stats=document.getElementById('peopleStats');
 const table=document.getElementById('peopleTable');
 const headers=directory?.querySelector('.n-table thead tr');
 const search=document.getElementById('peopleSearch');
 const select=document.getElementById('peopleFilter');
 if(!page||!directory||!stats||!table||!headers)return;
 const normalize=x=>String(x||'').trim().toLocaleLowerCase('pt-BR');
 const initials=name=>String(name||'').trim().split(/\s+/).slice(0,2).map(s=>s[0]||'').join('').toUpperCase()||'?';
 let quick='all';
 let filters=directory.querySelector('.adtis-people-quick');
 if(!filters){filters=document.createElement('div');filters.className='adtis-people-quick';
   filters.setAttribute('role','group');filters.setAttribute('aria-label','Filtro rápido de pessoas');
   const tools=directory.querySelector('.n-tools');tools?.insertAdjacentElement('beforebegin',filters)}
 function quickFilterMenu(){
   const count={all:USERS.length,active:USERS.filter(u=>u.status==='Ativo').length,
      invitation:USERS.filter(u=>u.status==='Pendente').length};
   const options=[['all','Todas'],['active','Contas ativas'],['invitation','Sem acesso']];
   filters.innerHTML=options.map(([key,label])=>`<button type="button" class="${quick===key?'is-active':''}" data-people-quick="${key}" aria-pressed="${quick===key}">${label}<span class="filter-number">${count[key]}</span></button>`).join('');
 }
 function accountStatus(status){
  return status==='Ativo'?'Acesso liberado':status==='Pendente'?'Acesso bloqueado':status==='Suspenso'?'Acesso interrompido':status==='Revogado'?'Conta revogada':'Verificar estado da conta';
 }
 function update(){
  const tabCount=document.querySelector('#tabPeople .count');
  if(tabCount)tabCount.textContent=String(USERS.length);
  const active=USERS.filter(u=>u.status==='Ativo').length;
  const invitations=USERS.filter(u=>u.status==='Pendente').length;
  const suspended=USERS.filter(u=>u.status==='Suspenso').length;
  const cards=[['Pessoas cadastradas',USERS.length,'Registros no diretório'],['Contas ativas',active,'Acesso ativo'],['Contas pendentes',invitations,'Sem acesso efetivo'],['Contas suspensas',suspended,'Acesso interrompido']];
  stats.innerHTML=cards.map(([name,n,desc])=>`<div class="n-stat"><span>${name}</span><strong>${n}</strong><small>${desc}</small></div>`).join('');
  quickFilterMenu();
  const q=normalize(search?.value);
  const state=select?.value||'all';
  const filtered=USERS.filter(u=>{
     const searchMatch=normalize([u.name,u.email,u.role,u.team,u.org].join(' ')).includes(q);
     const stateMatch=state==='all'||u.status===state;
     const quickMatch=quick==='all'||(quick==='active'&&u.status==='Ativo')||(quick==='invitation'&&u.status==='Pendente');
     return searchMatch&&stateMatch&&quickMatch;
  });
  document.getElementById('peopleResults').textContent=filtered.length+' '+(filtered.length===1?'registro':'registros');
  headers.innerHTML='<th>Pessoa</th><th>Perfil e vínculo</th><th>Situação da conta</th><th>Ações</th>';
  table.innerHTML=filtered.map(u=>`<tr><td data-label="Pessoa"><div class="people-person"><div class="people-avatar">${safe(initials(u.name))}</div><div><strong class="person-name">${safe(u.name)}</strong><span class="person-mail">${safe(u.email)}</span></div></div></td>
     <td data-label="Perfil e vínculo"><div class="people-role"><strong>${safe(u.role)}</strong><small>${safe(u.team)}</small><span class="people-org">${safe(u.org)}</span><span class="people-expiry">Validade: ${safe(u.expires)}</span></div></td>
     <td data-label="Situação da conta">${stateBadge(u.status)}<span class="people-status-description">${accountStatus(u.status)}</span></td>
     <td data-label="Ações"><div class="n-row-actions"><button class="btn" type="button" data-detail-user="${u.id}">Detalhes</button><button class="btn" type="button" data-grants-user="${u.id}">Permissões</button></div></td></tr>`
  ).join('')||'<tr><td colspan="4" class="n-empty">Nenhuma pessoa encontrada. Ajuste a pesquisa ou os filtros.</td></tr>';
 }
 filters.addEventListener('click',e=>{
   const button=e.target.closest('[data-people-quick]');if(!button)return;
   quick=button.dataset.peopleQuick;
   if(select)select.value='all';
   update();
 });
 window.renderPeople=update;
 update();
})();
