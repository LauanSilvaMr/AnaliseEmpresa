/* Informações de interface (demo): nenhum status ou privilégio real é modificado. */
(function(){
  const priorRequests=window.renderRequests;
  const priorPeople=window.renderPeople;
  const peoplePage=document.getElementById('pagePeople');
  const peopleTable=document.getElementById('peopleTable');
  const directory=document.querySelector('#pagePeople .people-directory');
  const norm=value=>String(value||'').trim().toLocaleLowerCase('pt-BR');
  const findUser=request=>USERS.find(u=>u.id===request.userId)
       ||(request.email&&USERS.find(u=>norm(u.email)===norm(request.email)))
       ||USERS.find(u=>norm(u.name)===norm(request.person));
  const relatedFor=user=>REQUESTS.filter(request=>{
    if(request.userId!=null)return request.userId===user.id;
    if(request.email)return norm(request.email)===norm(user.email);
    return norm(request.person)===norm(user.name);
  });
  function statusLabel(status){
    return status==='Ativo'?'Ativa':status==='Pendente'?'Pendente de ativação':status==='Suspenso'?'Suspensa':status==='Revogado'?'Revogada':status||'Não cadastrada';
  }
  function lifecycleNote(request,user){
    if(!user)return 'Não foi encontrada uma conta correspondente. É necessário confirmar o cadastro e o e-mail antes de criar um usuário.';
    if(request.status==='Aprovada'&&request.appliedAt)return 'Pedido concluído. A autorização foi aplicada e permanece registrada no histórico; os acessos vigentes são consultados no cadastro da pessoa.';
    if(user.status==='Ativo'&&request.status==='Pendente'){
      return /vínculo|empresa vinculada|empresa parceira/i.test([request.ask,request.level].join(' '))
        ?'A pessoa já tem acesso à plataforma. Este pedido é para <strong>adicionar um vínculo empresarial</strong>, não para criar ou ativar outra conta.'
        :'A pessoa já tem acesso à plataforma. Este pedido é para <strong>obter uma autorização adicional</strong>, não para criar outra conta.';
    }
    if(user.status==='Pendente')return 'A conta está pendente, com <strong>zero permissões e acesso bloqueado</strong>. A aprovação do cadastro e a liberação são etapas separadas.';
    return 'O estado da conta e o resultado da solicitação são independentes. Aprovar a solicitação não altera o estado da conta nem concede acesso automaticamente.';
  }
  function decorateRequests(){
    const list=document.getElementById('requestsList');
    for(const card of list.querySelectorAll('.request-person-card')){
      const match=card.querySelector('.request-number')?.textContent.match(/\d+/);
      if(!match)continue;
      const request=REQUESTS.find(r=>String(r.id)===match[0]);
      if(!request)continue;
      const user=findUser(request);
      const isBusinessLink=/vínculo empresarial|empresa vinculada|empresa parceira/i.test([request.ask,request.level].join(' '));
      const requestTag=card.querySelector('.request-title-tag');
      if(requestTag)requestTag.textContent=isBusinessLink?'Vínculo empresarial solicitado':'Acesso adicional solicitado';
      const subtitle=card.querySelector('.request-person-affiliation');
      if(subtitle)subtitle.textContent=(request.team||'Sem equipe')+(isBusinessLink?' · Pedido de vínculo empresarial':' · Pedido de acesso');
      const body=card.querySelector('.request-person-body');
      if(!body)continue;
      let lifeline=body.querySelector('.request-lifecycle');
      if(!lifeline){lifeline=document.createElement('div');lifeline.className='request-lifecycle';body.prepend(lifeline)}
      const accountStatus=user?statusLabel(user.status):'Sem cadastro vinculado';
      const accountClass=user?.status==='Ativo'?'is-active':user?.status==='Pendente'?'is-pending':'is-off';
      const orderStatus=request.status==='Pendente'?'Em análise':request.appliedAt?'Concluída':request.status==='Aprovada'?'Aprovada':'Recusada';
      lifeline.innerHTML=`
        <div class="request-lifecycle-side"><span class="request-lifecycle-label">Situação da conta</span><strong class="request-lifecycle-status ${accountClass}">${safe(accountStatus)}</strong></div>
        <span class="request-lifecycle-sep" aria-hidden="true"></span>
        <div class="request-lifecycle-side"><span class="request-lifecycle-label">Situação do pedido</span><strong class="request-lifecycle-status ${request.status==='Pendente'?'is-pending':'is-active'}">${safe(orderStatus)}</strong></div>
        <div class="request-lifecycle-help">${lifecycleNote(request,user)}</div>`;
    }
  }
  function decoratePeople(){
    if(!peopleTable)return;
    const th=peoplePage.querySelector('.n-table thead tr th:nth-last-child(2)');
    if(th){th.textContent='Solicitações vinculadas';th.classList.add('adtis-request-head')}
    let note=directory.querySelector('.adtis-request-directory-note');
    if(!note){
      note=document.createElement('div');note.className='adtis-request-directory-note';
      const tools=directory.querySelector('.n-tools');
      tools?.insertAdjacentElement('beforebegin',note);
    }
    note.innerHTML='<strong>Entenda os estados:</strong> uma <strong>conta ativa</strong> significa que a pessoa já pode entrar na plataforma. Um <strong>pedido pendente</strong> significa que ela aguarda autorização para uma nova permissão ou vínculo. Os dois estados são independentes.';
    for(const user of USERS){
      const action=peopleTable.querySelector(`[data-detail-user="${user.id}"]`);
      const row=action?.closest('tr');if(!row)continue;
      const requests=relatedFor(user);
      const pending=requests.filter(r=>r.status==='Pendente');
      const approved=requests.filter(r=>r.status==='Aprovada');
      const rejected=requests.filter(r=>r.status==='Rejeitada');
      const nameCell=row.querySelector('.people-person>div:last-child');
      if(pending.length&&nameCell&&!nameCell.querySelector('.adtis-request-person-badge')){
        const badge=document.createElement('span');badge.className='adtis-request-person-badge';
        badge.textContent=`${pending.length} pedido(s) em análise`;
        nameCell.append(badge);
      }
      const cell=row.querySelector('td[data-label="Aprovação da solicitação"],td[data-label="Solicitações vinculadas"]');
      if(!cell)continue;
      cell.dataset.label='Solicitações vinculadas';
      if(!requests.length)continue;
      const stack=document.createElement('div');stack.className='adtis-request-status-stack';
      for(const [items,label,kind] of [[pending,'Em análise','pending'],[approved,'Aprovada(s)','approved']]){
        if(!items.length)continue;
        const chip=document.createElement('span');chip.className='adtis-request-chip '+kind;
        chip.textContent=`${items.length} ${label}`;stack.append(chip);
      }
      const description=document.createElement('span');description.className='adtis-request-summary';
      description.textContent=pending.length
        ?'Pedido adicional ainda sem aprovação. A conta mantém seu estado atual.'
        :approved.length?'Pedido aprovado. Aplicação do acesso ainda depende da etapa administrativa.':
         rejected.length?`${rejected.length} pedido(s) recusado(s).`:'Nenhum pedido em andamento.';
      stack.append(description);cell.replaceChildren(stack);
    }
  }
  window.renderRequests=function(){priorRequests();decorateRequests()};
  window.renderPeople=function(){priorPeople();decoratePeople()};
  if(peoplePage&&!peoplePage.hidden)window.renderPeople();
  if(!document.getElementById('pageRequests')?.hidden)window.renderRequests();
})();
