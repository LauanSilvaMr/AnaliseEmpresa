/* Integração DEMONSTRATIVA entre solicitações, cadastros e convites.
   Aprovação não envia e-mail, não ativa a conta e não concede privilégios. */
(function(){
  const previousRequests=window.renderRequests;
  const previousPeople=window.renderPeople;
  const requestNewButton=document.getElementById('requestNew');
  const peopleTable=document.getElementById('peopleTable');
  const personHead=document.querySelector('#pagePeople .people-directory .n-table thead tr');
  const seen=new Set();
  const validEmail=value=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value).trim());
  const byEmail=email=>USERS.find(u=>u.email.toLowerCase()===String(email||'').toLowerCase());
  const byName=name=>USERS.find(u=>u.name.toLocaleLowerCase('pt-BR')===String(name).toLocaleLowerCase('pt-BR'));
  function findLinked(r){return USERS.find(u=>u.id===r.userId)||byEmail(r.email)||byName(r.person)}
  function reconcile(){
    if(window.ADTIS_LIVE)return; // The server alone creates and links real accounts.
    for(const r of REQUESTS){
      if(r.status!=='Aprovada')continue;
      let u=findLinked(r);
      if(!u&&validEmail(r.email)){
        u={id:Math.max(100,...USERS.map(x=>x.id))+1,name:r.person,email:r.email.trim(),role:r.role||'Analista Geral',team:r.team||'Sem equipe definida',org:r.org||'ADTIS',status:'Pendente',expires:'Convite não enviado',rights:0,permissions:[],accountApproved:false,accessReleased:false,scope:'Nenhum acesso liberado',createdFromRequest:r.id};
        USERS.push(u);
        logAction('convite','Cadastro pendente criado para '+u.name,'Solicitação #'+r.id+' aprovada. Convite ainda não enviado; sem permissões atribuídas.');
      }
      if(u){
        r.userId=u.id;
        r.accountStage=u.createdFromRequest===r.id?'Cadastro criado · convite não enviado':'Cadastro existente vinculado';
      }else r.accountStage='Faltam nome/e-mail para cadastrar';
    }
  }
  function approvalFor(u){return REQUESTS.filter(r=>r.status==='Aprovada'&&findLinked(r)?.id===u.id)}
  function enhancePeople(){
    if(!personHead||!peopleTable)return;
    const head=personHead.querySelector('.adtis-approval-head')||document.createElement('th');
    if(!head.classList.contains('adtis-approval-head')){head.className='adtis-approval-head';head.textContent='Aprovação da solicitação';personHead.insertBefore(head,personHead.lastElementChild)}
    const query=document.getElementById('peopleSearch').value.toLowerCase();
    const status=document.getElementById('peopleFilter').value;
    const shown=USERS.filter(u=>[u.name,u.email,u.role,u.team,u.org].join(' ').toLowerCase().includes(query)&&(status==='all'||status===u.status));
    const trs=[...peopleTable.querySelectorAll('tr')];
    for(let i=0;i<trs.length;i++){
      const tr=trs[i],u=shown[i];
      if(!u){const empty=tr.querySelector('td[colspan]');if(empty)empty.colSpan=7;continue}
      const approvals=approvalFor(u);
      const td=document.createElement('td');td.className='adtis-approval-cell';
      if(approvals.length){
        const item=document.createElement('div');item.className='adtis-approval-summary';
        const chip=document.createElement('span');chip.className='adtis-approval-chip';chip.textContent=approvals.length+' pedido(s) aprovado(s)';
        const next=document.createElement('span');next.className='adtis-approval-next';
        next.textContent=u.createdFromRequest?'Cadastro pendente · convite ainda não enviado':'Cadastro vinculado · concessão ainda não aplicada';
        item.append(chip,next);td.append(item);
        const name=tr.querySelector('.person-name');if(name){const badge=document.createElement('span');badge.className='adtis-user-name-badge';badge.textContent='Solicitação aprovada';name.after(badge)}
      }else{const empty=document.createElement('span');empty.className='adtis-approval-none';empty.textContent='Sem solicitações aprovadas';td.append(empty)}
      tr.insertBefore(td,tr.lastElementChild);
    }
    document.querySelector('#tabPeople .count').textContent=String(USERS.length);
  }
  window.renderPeople=function(){previousPeople();enhancePeople()};
  window.renderRequests=function(){
    reconcile();
    previousRequests();
    // O catálogo de pessoas é atualizado imediatamente após a decisão.
    if(!document.getElementById('pagePeople').hidden)window.renderPeople();
    document.querySelector('#tabPeople .count').textContent=String(USERS.length);
  };
  requestNewButton.onclick=()=>{
    const currentChoices=USERS.map(u=>`<option value="${u.id}">${safe(u.name)} — ${safe(u.email)}</option>`).join('');
    const teamChoices=TEAMS.map(t=>`<option value="${safe(t.name)}">${safe(t.name)}</option>`).join('');
    modal('Simular solicitação de acesso',`<p class="n-sub">Cadastre um pedido de uma pessoa existente ou de uma nova pessoa. Um novo cadastro só será criado após a aprovação e ficará pendente de ativação.</p>
    <div class="field"><label for="newRequestKind">Tipo de solicitante</label><select id="newRequestKind" class="control"><option value="existing">Pessoa já cadastrada</option><option value="new">Pessoa nova (sem conta)</option></select></div>
    <div class="field" style="margin-top:12px" id="newRequestExisting"><label for="newRequestUser">Pessoa cadastrada</label><select id="newRequestUser" class="control">${currentChoices}</select></div>
    <div id="newRequestNew" class="adtis-new-person-details" hidden>
      <div class="field"><label for="newRequestFullName">Nome completo <em>*</em></label><input id="newRequestFullName" class="control" autocomplete="name" placeholder="Nome e sobrenome"></div>
      <div class="field"><label for="newRequestEmail">E-mail para convite <em>*</em></label><input id="newRequestEmail" class="control" type="email" autocomplete="email" placeholder="contato@empresa.com"></div>
      <div class="field"><label for="newRequestRole">Perfil a configurar</label><select id="newRequestRole" class="control"><option>Analista Geral</option><option>Administrador</option><option>Usuário Empresa/Startup</option></select></div>
      <div class="field"><label for="newRequestTeam">Equipe vinculada</label><select id="newRequestTeam" class="control">${teamChoices}</select></div>
      <div class="adtis-new-account-notice">A aprovação cria somente um cadastro fictício com status <strong>Pendente</strong>. O convite por e-mail e a ativação dependem da integração real.</div>
    </div>
    <div class="field" style="margin-top:12px"><label for="newRequestTitle">Acesso solicitado <em>*</em></label><input class="control" id="newRequestTitle" placeholder="Ex.: Consultar relatórios DISEC"/></div>
    <div class="field" style="margin-top:12px"><label for="newRequestWhy">Justificativa <em>*</em></label><textarea class="control" id="newRequestWhy" rows="3" placeholder="Explique a necessidade desse acesso..."></textarea></div>`,()=>{
      const newPerson=document.getElementById('newRequestKind').value==='new';
      const title=document.getElementById('newRequestTitle').value.trim(),why=document.getElementById('newRequestWhy').value.trim();
      if(title.length<6||why.length<10){toast('Informe o acesso e uma justificativa mais detalhada.');return}
      let user=null,name,email,team,role,org,userId;
      if(newPerson){
        name=document.getElementById('newRequestFullName').value.trim();email=document.getElementById('newRequestEmail').value.trim();
        role=document.getElementById('newRequestRole').value;team=document.getElementById('newRequestTeam').value;org='ADTIS';
        if(name.length<5||!validEmail(email)){toast('Informe o nome completo e um e-mail válido.');return}
        if(byEmail(email)||byName(name)){toast('Esta pessoa já tem cadastro. Selecione Pessoa já cadastrada.');return}
        if(REQUESTS.some(r=>r.status==='Pendente'&&r.email?.toLowerCase()===email.toLowerCase())){toast('Já existe uma solicitação pendente para este e-mail.');return}
      }else{
        user=USERS.find(u=>u.id===Number(document.getElementById('newRequestUser').value));
        if(!user){toast('Escolha uma pessoa cadastrada.');return}
        name=user.name;email=user.email;team=user.team;role=user.role;org=user.org;userId=user.id;
      }
      REQUESTS.unshift({id:Date.now(),person:name,email,team,role,org,userId,ask:title,reason:why,level:'Solicitação personalizada',status:'Pendente'});
      logAction('solicitacao','Solicitação criada: '+name,title);
      renderRequests();closeModal();toast('Solicitação fictícia criada. Aguarda análise.');
    },'Registrar solicitação');
    document.getElementById('newRequestKind').addEventListener('change',function(){
      document.getElementById('newRequestExisting').hidden=this.value==='new';
      document.getElementById('newRequestNew').hidden=this.value!=='new';
    });
  };
  window.renderRequests();
  window.renderPeople();
})();
