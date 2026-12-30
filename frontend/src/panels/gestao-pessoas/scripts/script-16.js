/* ADTIS 2.0 — lista explícita de solicitações aprovadas e vínculo com pessoas (demo). */
(function(){
  const previousRequestRenderer=window.renderRequests;
  const previousPeopleRenderer=window.renderPeople;
  const page=document.getElementById('pageRequests');
  const list=document.getElementById('requestsList');
  const peoplePage=document.getElementById('pagePeople');
  let filter='Pendente';
  const statusSnapshot=new Map(REQUESTS.map(r=>[r.id,r.status]));
  const applicationSnapshot=new Map(REQUESTS.map(r=>[r.id,Boolean(r.appliedAt)]));
  const options=[['Pendente','Pendentes'],['Complemento pendente','Complementos'],['E-mail pendente','E-mail pendente'],['Segurança pendente','Segurança pendente'],['Aprovada','Aprovadas'],['__completed__','Concluídas'],['Rejeitada','Recusadas'],['all','Todas']];
  const filterBar=document.createElement('nav');
  filterBar.className='adtis-request-filters';
  filterBar.setAttribute('aria-label','Filtrar solicitações por situação');
  list.insertAdjacentElement('beforebegin',filterBar);
  const filterHelp=document.createElement('div');
  filterHelp.className='adtis-filter-help';
  filterBar.insertAdjacentElement('afterend',filterHelp);
  const approvedPeople=document.createElement('section');
  approvedPeople.className='adtis-approved-people';
  approvedPeople.setAttribute('aria-label','Solicitações aprovadas e acompanhamento');
  const directory=peoplePage.querySelector('.people-directory')||peoplePage.querySelector('.n-panel');
  if(directory) directory.insertAdjacentElement('beforebegin',approvedPeople);
  function findUser(person){return USERS.find(u=>u.name.toLocaleLowerCase('pt-BR')===String(person).toLocaleLowerCase('pt-BR'));}
  function makeButton(text,cls,action,id){
    const button=document.createElement('button');
    button.type='button';button.className=cls;button.textContent=text;
    button.dataset.adtisAction=action;button.dataset.adtisRequestId=String(id);
    return button;
  }
  function showUser(request){
    const user=findUser(request.person);
    if(!user){toast('Não há conta cadastrada para essa pessoa nesta demonstração.');return;}
    setTab('tabPeople');
    document.getElementById('peopleSearch').value=user.name;
    document.getElementById('peopleFilter').value='all';
    renderPeople();
    document.querySelector('#pagePeople .people-directory')?.scrollIntoView({behavior:'smooth',block:'start'});
  }
  function showGrants(request){
    const user=findUser(request.person);
    if(!user){toast('Não há uma conta vinculada a esta solicitação.');return;}
    setTab('tabGrants');
    window.selectGrantsUser?.(user.id);
    toast('Aprovação administrativa registrada. A alteração das permissões exige uma ação separada.');
  }
  function renderFilterBar(){
    filterBar.replaceChildren();
    const title=document.createElement('span');title.className='adtis-filter-label';title.textContent='Visualizar pedidos';filterBar.append(title);
    for(const [value,label] of options){
      const button=document.createElement('button');button.type='button';button.className='adtis-request-filter'+(filter===value?' active':'');
      button.dataset.requestFilter=value;
      button.setAttribute('aria-pressed',String(filter===value));
      const count=document.createElement('span');count.className='adtis-filter-count';
      count.textContent=String(value==='all'?REQUESTS.length:value==='__completed__'?REQUESTS.filter(r=>r.status==='Aprovada'&&!!r.appliedAt).length:value==='Aprovada'?REQUESTS.filter(r=>r.status==='Aprovada'&&!r.appliedAt).length:REQUESTS.filter(r=>r.status===value||(value==='Pendente'&&r.status==='Complemento pendente')).length);
      button.append(document.createTextNode(label),count);filterBar.append(button);
    }
    filterHelp.textContent=filter==='Pendente'
      ?'Pedidos aguardando análise ou esclarecimentos. Aprovar ou recusar move o pedido para a lista correspondente.'
      :filter==='Aprovada'
      ?window.ADTIS_LIVE?'Cadastros aprovados. Permissões e vínculos são definidos em operações autorizadas separadas.':'Pedidos aprovados que ainda aguardam a aplicação efetiva das permissões ou vínculos.'
      :filter==='__completed__'
      ?'Pedidos já aplicados ao cadastro. Permanecem disponíveis para consulta, mas não exigem nova ação.'
      :filter==='Rejeitada'
      ?'Pedidos recusados. A decisão e o parecer permanecem no histórico demonstrativo.'
      :filter==='E-mail pendente'?'Cadastros aguardando verificação de e-mail; nenhuma decisão administrativa pode ser registrada ainda.'
      :filter==='Complemento pendente'?'Pedidos aguardando resposta pelo link privado. O encerramento justificado devolve o cadastro à análise.':filter==='Segurança pendente'?'E-mail verificado; aguardando senha e consentimento. A análise administrativa começa após a conclusão do cadastro.':'Todos os pedidos, com situação e acompanhamento de cada decisão.';
  }
  function decorateCards(){
    for(const card of list.querySelectorAll('.request-person-card')){
      const requestId=card.dataset.requestId;
      const request=REQUESTS.find(r=>String(r.id)===requestId);
      if(!request)continue;
      const stage=request.status==='Aprovada'&&request.appliedAt?'__completed__':request.status;
      card.hidden=filter!=='all'&&stage!==filter&&!(filter==='Pendente'&&stage==='Complemento pendente');
      if(stage==='__completed__'){
        const badge=card.querySelector('.request-person-state .n-state');
        if(badge){badge.textContent='Concluída';badge.setAttribute('aria-label','Solicitação aplicada e concluída')}
      }
      if(request._real||request.status==='Pendente'||request.status==='E-mail pendente')continue;
      const footer=card.querySelector('.request-bottom');
      if(!footer)continue;
      const info=footer.querySelector('.request-safety');
      if(info&&request.status==='Aprovada'){
        info.innerHTML=request.appliedAt
          ?'<strong>Pedido concluído · acesso aplicado</strong> A decisão foi efetivada na demonstração e está registrada no histórico da pessoa.'
          :'<strong class="adtis-pending-apply">Pedido aprovado · acesso ainda não aplicado</strong> A aprovação registra a decisão administrativa, mas não altera a conta nem suas permissões automaticamente.';
      }
      const container=document.createElement('div');container.className='adtis-approved-context';
      const heading=document.createElement('strong');
      heading.textContent=request.appliedAt?'Aplicação concluída':request.status==='Aprovada'?'Acompanhamento da aprovação':'Resultado da análise';container.append(heading);
      const message=document.createElement('p');
      message.textContent=request.appliedAt
        ?'Permissão ou vínculo aplicado ao cadastro. Esta solicitação está encerrada; consulte o histórico e as permissões atuais da pessoa para acompanhar o resultado.'
        :request.status==='Aprovada'
        ?'Solicitação aprovada. Ainda é necessário aplicar o acesso ou vínculo autorizado, respeitando o escopo aprovado.'
        :'Esta solicitação foi recusada e permanece disponível para consulta e auditoria.';
      container.append(message);
      if(request.review){
        const meta=document.createElement('div');meta.className='adtis-approved-review';
        const date=request.review.reviewedAt?new Date(request.review.reviewedAt).toLocaleString('pt-BR'):'';
        meta.textContent=['Fundamento: '+(request.review.category||'não informado'),request.review.impact?'Impacto: '+request.review.impact:'',date?'Decisão em '+date:''].filter(Boolean).join(' · ');
        container.append(meta);
      }
      const actions=document.createElement('div');actions.className='adtis-follow-actions';
      const linked=findUser(request.person);
      if(linked)actions.append(makeButton('Ver cadastro da pessoa','btn','person',request.id));
      if(linked&&request.status==='Aprovada'&&!request.appliedAt)actions.append(makeButton('Revisar permissões','btn','grants',request.id));
      container.append(actions);
      footer.insertAdjacentElement('beforebegin',container);
    }
    const shown=list.querySelectorAll('.request-person-card:not([hidden])').length;
    let empty=list.querySelector('.adtis-filter-empty');
    if(!shown){
      if(!empty){empty=document.createElement('div');empty.className='n-empty adtis-filter-empty';list.append(empty)}
      empty.textContent=filter==='Aprovada'?'Nenhuma solicitação aguardando aplicação.':filter==='__completed__'?'Nenhuma solicitação concluída.':filter==='Rejeitada'?'Nenhuma solicitação recusada.':'Nenhum pedido nesta visualização.';
    }else empty?.remove();
  }
  function renderPeopleApproved(){
    if(window.ADTIS_LIVE){approvedPeople.hidden=true;approvedPeople.replaceChildren();return;}
    approvedPeople.hidden=false;
    const approved=REQUESTS.filter(r=>r.status==='Aprovada'&&!r.appliedAt);
    approvedPeople.replaceChildren();
    const head=document.createElement('div');head.className='adtis-approved-people-head';
    const left=document.createElement('div');
    const h3=document.createElement('h3');h3.textContent='Pessoas com solicitações aprovadas';
    const p=document.createElement('p');p.textContent='São decisões administrativas registradas. Aprovar um pedido não ativa a conta nem concede acesso automaticamente.';
    left.append(h3,p);
    const count=document.createElement('span');count.className='adtis-approved-count';count.textContent=approved.length+' pedido(s) aprovado(s)';
    head.append(left,count);approvedPeople.append(head);
    if(!approved.length){const p=document.createElement('p');p.textContent='Nenhuma solicitação aprovada nesta demonstração.';approvedPeople.append(p);return;}
    const items=document.createElement('div');items.className='adtis-approved-items';
    for(const request of approved){
      const user=findUser(request.person);
      const card=document.createElement('article');card.className='adtis-approved-item';
      const top=document.createElement('div');top.className='adtis-approved-item-top';
      const name=document.createElement('strong');name.className='adtis-approved-person';name.textContent=request.person;
      const tag=document.createElement('span');tag.className='adtis-approved-tag';tag.textContent='Pedido #'+request.id+' aprovado';
      top.append(name,tag);
      const desc=document.createElement('span');desc.className='adtis-approved-request';desc.textContent=request.ask;
      const warning=document.createElement('span');warning.className='adtis-approved-warning';warning.textContent=user?'Situação da conta: '+user.status+' · Permissão não aplicada automaticamente':'Conta não encontrada no diretório demonstrativo';
      card.append(top,desc,warning);
      if(user)card.append(makeButton('Abrir permissões da pessoa','btn','grants',request.id));
      items.append(card);
    }
    approvedPeople.append(items);
  }
  window.renderRequests=function(){
    reqShowResolved=true;
    for(const r of REQUESTS){
      const old=statusSnapshot.get(r.id);
      if(old==='Pendente'&&r.status==='Aprovada')filter='Aprovada';
      if(old==='Pendente'&&r.status==='Rejeitada')filter='Rejeitada';
      if(!applicationSnapshot.get(r.id)&&r.appliedAt&&filter==='Aprovada')filter='Pendente';
      applicationSnapshot.set(r.id,Boolean(r.appliedAt));
      statusSnapshot.set(r.id,r.status);
    }
    previousRequestRenderer();
    renderFilterBar();
    decorateCards();
    renderPeopleApproved();
  };
  window.renderPeople=function(){previousPeopleRenderer();renderPeopleApproved();};
  filterBar.addEventListener('click',event=>{
    const button=event.target.closest('[data-request-filter]');if(!button)return;
    filter=button.dataset.requestFilter;renderRequests();
  });
  function handleFollow(event){
    const button=event.target.closest('[data-adtis-action]');if(!button)return;
    const request=REQUESTS.find(r=>String(r.id)===button.dataset.adtisRequestId);if(!request)return;
    if(button.dataset.adtisAction==='person')showUser(request);
    if(button.dataset.adtisAction==='grants')showGrants(request);
  }
  list.addEventListener('click',handleFollow);
  approvedPeople.addEventListener('click',handleFollow);
  renderRequests();
})();
