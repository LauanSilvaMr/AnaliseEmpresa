(function(){
  const approvedSection=document.querySelector('#pagePeople .adtis-approved-people');
  const peopleTable=document.getElementById('peopleTable');
  const peopleStats=document.getElementById('peopleStats');
  const peopleResults=document.getElementById('peopleResults');
  const search=document.getElementById('peopleSearch');
  const filter=document.getElementById('peopleFilter');
  const theadRow=document.querySelector('#pagePeople .n-table thead tr');
  const initials=name=>String(name||'').trim().split(/\s+/).slice(0,2).map(p=>p[0]?.toUpperCase()||'').join('')||'?';
  const findUserByRequest=r=>USERS.find(u=>u.id===r.userId)||USERS.find(u=>u.email?.toLowerCase()===String(r.email||'').toLowerCase())||USERS.find(u=>u.name.toLocaleLowerCase('pt-BR')===String(r.person||'').toLocaleLowerCase('pt-BR'));
  const approvalsForUser=u=>REQUESTS.filter(r=>r.status==='Aprovada'&&findUserByRequest(r)?.id===u.id);
  function personStatusClass(status){return status==='Pendente'?'pending':status==='Ativo'?'active':'off'}
  function rebuildHead(){
    if(!theadRow) return;
    theadRow.innerHTML='<th>Pessoa</th><th>Perfil e equipe</th><th>Vínculo</th><th>Situação</th><th>Validade</th><th>Aprovação da solicitação</th><th>Ações</th>';
  }
  function renderApprovedOverview(){
    if(!approvedSection) return;
    const approved=REQUESTS.filter(r=>r.status==='Aprovada');
    approvedSection.innerHTML='';
    const head=document.createElement('div');
    head.className='adtis-approved-people-head';
    head.innerHTML=`<div><h3>Pessoas com solicitações aprovadas</h3><p>Veja claramente quem já teve um pedido aprovado, em qual etapa a conta está e qual é a próxima ação recomendada para concluir o fluxo.</p></div><span class="adtis-approved-count">${approved.length} pedido(s) aprovado(s)</span>`;
    approvedSection.appendChild(head);
    if(!approved.length){
      const empty=document.createElement('div');
      empty.className='n-empty';
      empty.textContent='Nenhuma solicitação aprovada nesta demonstração.';
      approvedSection.appendChild(empty);
      return;
    }
    const items=document.createElement('div'); items.className='adtis-approved-items';
    approved.forEach(request=>{
      const user=findUserByRequest(request);
      const nextStep=user?.status==='Pendente'?'Enviar convite e concluir ativação da conta':user?.status==='Ativo'?'Aplicar a concessão aprovada ao perfil da conta':'Revisar situação da conta antes de conceder o acesso';
      const stage=user ? (user.createdFromRequest===request.id?'Cadastro criado após aprovação':'Cadastro já existente vinculado ao pedido') : 'Cadastro não encontrado no diretório';
      const card=document.createElement('article');
      card.className='adtis-approved-item';
      card.innerHTML=`
        <div class="adtis-approved-item-top">
          <strong class="adtis-approved-person">${safe(request.person)}</strong>
          <span class="adtis-approved-tag">Pedido #${safe(request.id)} aprovado</span>
          <span class="adtis-approved-request">${safe(request.ask)}</span>
          <span class="adtis-approved-warning">${user ? `Situação atual da conta: ${safe(user.status)} · ${safe(stage)}.` : 'Ainda não há uma conta vinculada a este pedido.'}</span>
        </div>
        <div class="adtis-approved-meta">
          <div><span>Equipe vinculada</span><strong>${safe(request.team||'Não informada')}</strong></div>
          <div><span>Escopo solicitado</span><strong>${safe(request.scope||request.level||'Não informado')}</strong></div>
          <div><span>Próxima ação recomendada</span><strong>${safe(nextStep)}</strong></div>
        </div>
        <div class="adtis-approved-actions">
          ${user ? `<button class="btn" data-detail-user="${user.id}">Ver pessoa</button><button class="btn" data-grants-user="${user.id}">Abrir permissões</button>` : `<button class="btn" type="button" data-open-tab="tabNew">Adicionar pessoa</button>`}
        </div>`;
      items.appendChild(card);
    });
    approvedSection.appendChild(items);
  }
  function renderPeopleEnhanced(){
    const counts={active:USERS.filter(x=>x.status==='Ativo').length,wait:USERS.filter(x=>x.status==='Pendente').length,off:USERS.filter(x=>x.status==='Suspenso').length};
    peopleStats.innerHTML=[
      ['Pessoas cadastradas',USERS.length,'Total de registros disponíveis no diretório demonstrativo'],
      ['Contas ativas',counts.active,'Pessoas que já possuem acesso ativo no protótipo'],
      ['Ativações pendentes',counts.wait,'Contas que ainda dependem de ativação ou primeiro acesso'],
      ['Contas suspensas',counts.off,'Acessos interrompidos e que exigem atenção administrativa']
    ].map(x=>`<div class="n-stat"><span>${x[0]}</span><strong>${x[1]}</strong><small>${x[2]}</small></div>`).join('');
    const q=(search?.value||'').toLowerCase();
    const st=filter?.value||'all';
    const rows=USERS.filter(u=>[u.name,u.email,u.role,u.team,u.org].join(' ').toLowerCase().includes(q)&&(st==='all'||st===u.status));
    peopleResults.textContent=`${rows.length} ${rows.length===1?'registro':'registros'}`;
    rebuildHead();
    peopleTable.innerHTML=rows.map(u=>{
      const approvals=approvalsForUser(u);
      const approvalCell = approvals.length
        ? `<div class="adtis-approval-summary"><span class="adtis-approval-chip">${approvals.length} pedido(s) aprovado(s)</span><span class="adtis-approval-next">${u.createdFromRequest?'Cadastro pendente · convite ainda não enviado':'Cadastro vinculado · concessão ainda não aplicada'}</span></div>`
        : `<span class="adtis-approval-none">Sem solicitações aprovadas</span>`;
      const badge=approvals.length?'<span class="adtis-user-name-badge">Solicitação aprovada</span>':'';
      return `<tr>
        <td data-label="Pessoa"><div class="people-person"><div class="people-avatar ${personStatusClass(u.status)}">${safe(initials(u.name))}</div><div><strong class="person-name">${safe(u.name)}</strong><span class="person-mail">${safe(u.email)}</span>${badge}</div></div></td>
        <td data-label="Perfil e equipe"><div class="people-role"><strong>${safe(u.role)}</strong><small>${safe(u.team)}</small></div></td>
        <td data-label="Vínculo"><span class="people-link">${safe(u.org)}</span></td>
        <td data-label="Situação">${stateBadge(u.status)}</td>
        <td data-label="Validade"><span class="people-expiry">${safe(u.expires)}</span></td>
        <td data-label="Aprovação da solicitação">${approvalCell}</td>
        <td data-label="Ações"><div class="n-row-actions"><button class="btn" data-detail-user="${u.id}">Detalhes</button><button class="btn" data-grants-user="${u.id}" title="Superadmin: editar as permissões da conta">Editar permissões</button></div></td>
      </tr>`;
    }).join('') || '<tr><td colspan="7" class="n-empty">Nenhuma pessoa encontrada com esses filtros.</td></tr>';
    renderApprovedOverview();
  }
  window.renderPeople=renderPeopleEnhanced;
  renderPeopleEnhanced();
})();
