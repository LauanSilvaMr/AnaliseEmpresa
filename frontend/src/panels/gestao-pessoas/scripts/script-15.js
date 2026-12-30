/* Apresentação demonstrativa das solicitações. Mantém os handlers originais de análise e recusa. */
(function(){
  const defaultDetails={
    301:{support:'Solicita permissão para acesso e exportação dos relatórios DISEC em formato CSV.',priority:'Média',date:'21 nov 2026',scope:'Relatórios DISEC e exportação CSV'},
    302:{support:'Solicita o cadastro e o vínculo de uma empresa parceira para acompanhamento no ADTIS.',priority:'Alta',date:'21 nov 2026',scope:'Cadastro de empresa parceira'}
  };
  function seedRequestDetails(){
    REQUESTS.forEach(r=>{
      const extras=defaultDetails[r.id];
      if(extras){Object.keys(extras).forEach(key=>{if(r[key]===undefined||r[key]===null||r[key]==='')r[key]=extras[key]})}
    });
  }
  const p=document.querySelector('#pageRequests>.n-hero-panel p');
  if(p) p.textContent='Analise os pedidos por solicitante, verifique a justificativa e o escopo e registre decisões seguras sobre os acessos da plataforma.';
  const hero=document.querySelector('#pageRequests>.n-hero-panel');
  if(hero){const note=document.createElement('div');note.className='request-process-note';note.innerHTML='<span class="note-stripe" aria-hidden="true"></span><span><strong>Como funciona:</strong> confira quem está solicitando, o acesso pretendido e o motivo. Toda aprovação deve ser analisada individualmente e justificada. Nenhuma autorização é concedida automaticamente.</span>';hero.insertAdjacentElement('afterend',note)}
  function renderRequestsFocused(){
    if(!window.ADTIS_LIVE)seedRequestDetails();
    const pend=REQUESTS.filter(r=>['Pendente','Complemento pendente'].includes(r.status)).length;
    const approved=REQUESTS.filter(r=>r.status==='Aprovada'&&!r.appliedAt).length;
    const rejected=REQUESTS.filter(r=>r.status==='Rejeitada').length;
    const stats=[
      ['Solicitações',REQUESTS.length,window.ADTIS_LIVE?'Registros autorizados pelo servidor':'Total de pedidos registrados no protótipo'],
      ['Análise ou complemento',pend,'Pedidos que ainda exigem uma decisão'],
      ['Aprovadas',approved,window.ADTIS_LIVE?'Decisões registradas; não concedem permissões':'Aguardam aplicação das permissões ou vínculos'],
      ['Recusadas',rejected,'Pedidos recusados com justificativa']
    ];
    document.getElementById('requestStats').innerHTML=stats.map(s=>`<div class="n-stat"><span>${safe(s[0])}</span><strong>${s[1]}</strong><small>${safe(s[2])}</small></div>`).join('');
    document.getElementById('requestsList').innerHTML=REQUESTS.filter(r=>reqShowResolved||['Pendente','Complemento pendente','E-mail pendente','Segurança pendente'].includes(r.status)).map(r=>{
      const resolved=['Aprovada','Rejeitada'].includes(r.status);
      const actionable=r.status==='Pendente';
      const priority = r.priority || 'Não definida';
      const priorityKind = priority==='Alta'?'priority-high':priority==='Média'?'priority-medium':'priority-none';
      const statusClass = !resolved?'wait':r.status==='Rejeitada'?'danger':'approved';
      const data = r.date || 'Não informada';
      const scope = r.scope || r.level || 'Não informado';
      const brief = r.support || '';
      const requestId = safe(String(r.id));
      return `<article class="n-request request-person-card ${resolved?'resolved':''}" data-status="${safe(r.status)}" data-request-id="${requestId}">
       <header class="request-person-head">
        <div class="request-person-info">
          <span class="request-eyebrow">Solicitante</span>
          <strong class="request-person-name">${safe(r.person)}</strong>
          <span class="request-person-affiliation">${safe(r.team)} · Pedido de acesso${r._real&&r.email?` · ${safe(r.email)}`:""}</span>
        </div>
        <div class="request-person-state">
          <span class="request-number">Solicitação #${safe(r.id)}</span>
          <span class="n-state ${statusClass}">${safe(r.status)}</span>
        </div>
       </header>
       <div class="request-person-body">
        <div class="request-main-title"><span class="request-title-tag">Acesso solicitado</span><h3>${safe(r.ask)}</h3></div>
        <p class="request-description">${safe(r.reason)}</p>
        ${brief && brief!==r.reason?`<p class="request-support">${safe(brief)}</p>`:''}
        <div class="request-detail-grid">
         <div class="request-detail"><span class="detail-label">Equipe vinculada</span><span class="detail-value">${safe(r.team)}</span></div>
         <div class="request-detail"><span class="detail-label">Natureza</span><span class="detail-value">${safe(r.level)}</span></div>
         <div class="request-detail"><span class="detail-label">Prioridade</span><span class="detail-value"><span class="priority-pill ${priorityKind}">${safe(priority)}</span></span></div>
         <div class="request-detail"><span class="detail-label">Data da solicitação</span><span class="detail-value">${safe(data)}</span></div>
         <div class="request-detail wide"><span class="detail-label">Escopo solicitado</span><span class="detail-value">${safe(scope)}</span></div>
         <div class="request-detail wide"><span class="detail-label">Justificativa apresentada</span><span class="detail-value">${safe(r.reason)}</span></div>
        </div>
       </div>
       <footer class="request-bottom">
         <div class="request-safety"><strong>${resolved?'Solicitação analisada.':actionable?'Análise necessária.':r.status==='Complemento pendente'?'Complemento cadastral solicitado.':r.status==='Segurança pendente'?'Configuração de segurança pendente.':'Confirmação de e-mail pendente.'}</strong> ${resolved?(r._real?'O resultado foi registrado pelo servidor.':'O resultado foi registrado somente nesta demonstração.'):actionable?'Revise os dados antes de aprovar ou recusar este pedido.':r.status==='Complemento pendente'?'Aguarde a resposta ou encerre o pedido com justificativa.':'A análise fica disponível após a conclusão do cadastro.'}</div>
         <div class="n-actions">${r._real?`<button class="btn" type="button" data-registration-details="${requestId}">Detalhes do cadastro</button>`:''}${r._real&&r.canRequestComplement?`<button class="btn" type="button" data-request="${requestId}" data-decision="Complemento">Solicitar complemento</button>`:''}${r._real&&r.status==='Complemento pendente'?`<button class="btn" type="button" data-request="${requestId}" data-decision="Encerrar complemento">Encerrar pedido</button>`:''}${!actionable?`<span class="request-resolved">${resolved?'Decisão registrada':r.status==='Complemento pendente'?'Aguardando resposta':r.status==='Segurança pendente'?'Aguardando senha e consentimento':'Aguardando verificação do e-mail'}</span>`:
          `<button class="btn" data-request="${requestId}" data-decision="Rejeitada">Recusar</button><button class="btn primary" data-request="${requestId}" data-decision="Aprovada">Analisar</button>`}
         </div>
       </footer>
      </article>`;
    }).join('')||'<div class="n-empty">Nenhuma solicitação nesta visualização.</div>';
    document.getElementById('reqCount').textContent=pend;
  }
  window.renderRequests=renderRequestsFocused;
  renderRequestsFocused();
})();
