/* Funcionamento local demonstrativo; preserva o catálogo original e o render() de permissões */
const USERS=[
{id:101,name:'Mariana Costa',email:'mariana.exemplo@empresa.test',role:'Analista',team:'Equipe de Análises',org:'ADTIS',status:'Pendente',expires:'3 dias',rights:0,permissions:[],accountApproved:false,accessReleased:false,scope:'Nenhum acesso liberado'},
{id:102,name:'Gabriel Lima',email:'gabriel.exemplo@empresa.test',role:'Administrador subordinado',team:'Governança DISEC',org:'ADTIS',status:'Ativo',expires:'Sem prazo',rights:23,accountApproved:true,accessReleased:true,scope:'Organização vinculada'},
{id:103,name:'Camila Rocha',email:'camila.exemplo@empresa.test',role:'Gestor empresarial',team:'Relacionamento Empresarial',org:'Empresa de exemplo',status:'Ativo',expires:'30/12/2026',rights:9,accountApproved:true,accessReleased:true,scope:'Empresa vinculada'}
];
const REQUESTS=[
{id:301,person:'Mariana Costa',team:'Equipe de Análises',ask:'Solicita acesso para exportar relatórios DISEC',reason:'Preparação de material para reunião do comitê.',level:'Edição / exportação',requestedPermissionIds:['reports.export'],requestKind:'permission',status:'Pendente'},
{id:302,person:'Camila Rocha',team:'Relacionamento Empresarial',ask:'Solicita inclusão de uma empresa vinculada',reason:'Acompanhamento de uma nova startup associada.',level:'Vínculo empresarial',requestedPermissionIds:[],requestKind:'vinculo',status:'Pendente'}
];
const TEAMS=[
{id:1,name:'Equipe de Análises',leader:'Coordenação de Análises',desc:'Triagem, análise técnica e registro de evidências.',icon:'◈'},
{id:2,name:'Governança DISEC',leader:'Superadmin sintético',desc:'Supervisão, revisão e decisões administrativas.',icon:'♜'},
{id:3,name:'Relacionamento Empresarial',leader:'Gestor de Relacionamento',desc:'Apoio às empresas, documentos e questionários.',icon:'▣'}
];
const AUDIT=[
{kind:'convite',title:'Convite enviado para Mariana Costa',detail:'Analista · Equipe de Análises · pendente de ativação',who:'Superadmin sintético',at:'14/11/2026 10:24'},
{kind:'conta',title:'Conta ativada de Gabriel Lima',detail:'Acesso validado no ambiente de demonstração',who:'Superadmin sintético',at:'13/11/2026 14:40'},
{kind:'solicitacao',title:'Solicitação de acesso recebida',detail:'Mariana Costa solicitou exportação de relatórios',who:'Mariana Costa',at:'16/11/2026 08:12'}
];
let reqShowResolved=false,modalDone=null;
const safe=(s)=>clean(String(s??''));
function logAction(kind,title,detail){AUDIT.unshift({kind,title,detail,who:'Superadmin sintético',at:new Date().toLocaleString('pt-BR')});renderAudit()}
function setTab(id,opts){if(!$(id)&&$('tabPeople'))id='tabPeople';if(window.ADTIS_LIVE&&$(id)?.hidden)return;const tabs={tabNew:'pageCreate',tabPeople:'pagePeople',tabGrants:'pageGrants',tabRequests:'pageRequests',tabTeams:'pageTeams',tabAudit:'pageAudit'};Object.entries(tabs).forEach(([tab,page])=>{const active=tab===id;if($(page))$(page).hidden=!active;if($(tab)){$(tab).classList.toggle('active',active);$(tab).setAttribute('aria-selected',String(active))}});if($('tabPeople')?.querySelector('.count'))$('tabPeople').querySelector('.count').textContent=USERS.length;if($('reqCount'))$('reqCount').textContent=REQUESTS.filter(x=>x.status==='Pendente').length;if($('teamCount'))$('teamCount').textContent=TEAMS.length;renderPeople();renderRequests();renderTeams();renderAudit();if(id==='tabGrants')window.renderGrantManager?.();else window.syncVisualAccess?.();if(opts?.scroll)document.querySelector('.tabs')?.scrollIntoView({behavior:'smooth',block:'start'})}
Object.keys({tabNew:1,tabPeople:1,tabGrants:1,tabRequests:1,tabTeams:1,tabAudit:1}).forEach(id=>$(id)?.addEventListener('click',()=>setTab(id,{scroll:true})));
document.addEventListener('click',e=>{const t=e.target.closest('[data-open-tab]');if(t)setTab(t.dataset.openTab,{scroll:true})});
function stateBadge(v){return `<span class="n-state ${v==='Pendente'?'wait':v==='Suspenso'?'off':v==='Revogado'||v==='Rejeitada'?'danger':''}">${safe(v)}</span>`}
function renderPeople(){if(!$('peopleStats')||!$('peopleTable'))return;const counts={active:USERS.filter(x=>x.status==='Ativo').length,wait:USERS.filter(x=>x.status==='Pendente').length,off:USERS.filter(x=>x.status==='Suspenso').length};$('peopleStats').innerHTML=[['Pessoas cadastradas',USERS.length,window.ADTIS_LIVE?'Registros autorizados':'Registros de demonstração'],['Contas ativas',counts.active,window.ADTIS_LIVE?'Acesso efetivamente liberado':'Acesso fictício ativo'],[window.ADTIS_LIVE?'Contas pendentes':'Ativações pendentes',counts.wait,window.ADTIS_LIVE?'Aguardando aprovação ou liberação':'Aguardando primeiro acesso'],['Contas suspensas',counts.off,window.ADTIS_LIVE?'Acesso suspenso':'Acesso fictício interrompido']].map(x=>`<div class="n-stat"><span>${x[0]}</span><strong>${x[1]}</strong><small>${x[2]}</small></div>`).join('');const q=($('peopleSearch')?.value||'').toLowerCase(),st=$('peopleFilter')?.value||'all',rows=USERS.filter(u=>[u.name,u.email,u.role,u.team,u.org].join(' ').toLowerCase().includes(q)&&(st==='all'||st===u.status));if($('peopleResults'))$('peopleResults').textContent=`${rows.length} ${rows.length===1?'registro':'registros'}`;$('peopleTable').innerHTML=rows.map(u=>`<tr><td><strong class="person-name">${safe(u.name)}</strong><small>${safe(u.email)}</small></td><td><span class="n-role">${safe(u.role)}</span><small>${safe(u.team)}</small></td><td>${stateBadge(u.status)}</td><td><div class="n-row-actions"><button class="btn" data-detail-user="${u.id}">Detalhes</button><button class="btn" data-grants-user="${u.id}" title="Superadmin: editar as permissões da conta">Editar permissões</button></div></td></tr>`).join('')||'<tr><td colspan="4" class="n-empty">Nenhuma pessoa encontrada com esses filtros.</td></tr>'}
$('peopleSearch')?.addEventListener('input',renderPeople);$('peopleFilter')?.addEventListener('change',renderPeople);
function modal(title,html,action,label='Confirmar simulação'){ if(!$('editModal'))return;$('editTitle').textContent=title;$('editBody').innerHTML=html;modalDone=action;$('dialogConfirm').textContent=label;$('dialogConfirm').hidden=!action;$('editModal').showModal()}
function closeModal(){$('editModal')?.close();modalDone=null}if($('closeDialog'))$('closeDialog').onclick=closeModal;if($('dialogCancel'))$('dialogCancel').onclick=closeModal;if($('dialogConfirm'))$('dialogConfirm').onclick=()=>{if(modalDone){const f=modalDone;f()}};
function detailsUser(id){const u=USERS.find(x=>String(x.id)===String(id));if(!u)return;if(window.ADTIS_LIVE){window.adtisOpenAccountReal?.(u);return;}modal('Conta e permissões',`<div class="n-viewgrid"><div><strong>Nome</strong><span>${safe(u.name)}</span></div><div><strong>Perfil</strong><span>${safe(u.role)}</span></div><div><strong>E-mail</strong><span>${safe(u.email)}</span></div><div><strong>Situação</strong><span>${safe(u.status)}</span></div><div><strong>Equipe</strong><span>${safe(u.team)}</span></div><div><strong>Vínculo</strong><span>${safe(u.org)}</span></div><div><strong>Validade</strong><span>${safe(u.expires)}</span></div></div><div class="n-inline-actions"><button class="btn" id="actState">${u.status==='Ativo'?'Suspender acesso':u.status==='Suspenso'?'Reativar acesso':u.status==='Pendente'?'Revogar ativação':'Reenviar link de ativação'}</button><button class="btn" id="actAccess">Alterar validade</button><button class="btn primary" id="actGrant">Editar permissões</button></div><p class="n-help">Ações simuladas apenas nesta sessão. O backend real deve confirmar permissões, revogar sessões quando necessário e registrar auditoria.</p>`,null);
$('actGrant').onclick=()=>{if(window.ADTIS_LIVE){toast('Permissões reais só podem ser alteradas pela API autorizada. Esta ação do protótipo está bloqueada.','warn');return;}closeModal();setTab('tabGrants');window.selectGrantsUser?.(u.id)};
$('actState').onclick=()=>{if(window.ADTIS_LIVE){window.adtisChangeUserStateReal?.(u);return;}const was=u.status;u.status=was==='Ativo'?'Suspenso':was==='Suspenso'?(u.accountApproved&&u.accessReleased?'Ativo':'Pendente'):was==='Pendente'?'Revogado':'Pendente';if(u.status==='Revogado'){u.permissions=[];u.rights=0;u.accountApproved=false;u.accessReleased=false}logAction('conta',`Situação alterada: ${u.name}`,`${was} → ${u.status}`);renderPeople();closeModal();toast('Situação alterada somente na demonstração.')};$('actAccess').onclick=()=>window.ADTIS_LIVE?toast('Validade real requer controle de acesso no backend. Ação demonstrativa bloqueada.','warn'):modal('Editar validade de acesso',`<p class="n-sub">Conta: <strong>${safe(u.name)}</strong></p><div class="field"><label for="newExpiry">Nova validade</label><input class="control" type="date" id="newExpiry"/></div>`,()=>{const v=$('newExpiry').value;if(!v){toast('Escolha uma data de validade.');return}u.expires=v;logAction('conta',`Validade atualizada: ${u.name}`,`Acesso até ${v}`);renderPeople();closeModal();toast('Validade alterada na demonstração.')});}
$('peopleTable')?.addEventListener('click',e=>{const g=e.target.closest('[data-grants-user]');if(g){setTab('tabGrants');window.selectGrantsUser?.(window.ADTIS_LIVE?g.dataset.grantsUser:Number(g.dataset.grantsUser));return}const b=e.target.closest('[data-detail-user]');if(b)detailsUser(window.ADTIS_LIVE?b.dataset.detailUser:Number(b.dataset.detailUser))});
function csvDownload(filename,rows){const blob=new Blob(['\ufeff'+rows.map(r=>r.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(';')).join('\n')],{type:'text/csv;charset=utf-8'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}
if($('downloadPeople'))$('downloadPeople').onclick=()=>csvDownload('adtis-pessoas-demo.csv',[['Nome','Email','Perfil','Equipe','Situação'],...USERS.map(u=>[u.name,u.email,u.role,u.team,u.status])]);
function renderRequests(){if(!$('requestStats')||!$('requestsList'))return;let pend=REQUESTS.filter(x=>x.status==='Pendente').length,ap=REQUESTS.filter(x=>x.status==='Aprovada').length,rej=REQUESTS.filter(x=>x.status==='Rejeitada').length;$('requestStats').innerHTML=[['Solicitações',REQUESTS.length,window.ADTIS_LIVE?'Registros disponíveis':'Criadas na demonstração'],['Aguardando análise',pend,'Exigem decisão humana'],['Aprovadas',ap,window.ADTIS_LIVE?'Decisões registradas':'Aprovações fictícias'],['Recusadas',rej,'Decisões justificadas']].map(x=>`<div class="n-stat"><span>${x[0]}</span><strong>${x[1]}</strong><small>${x[2]}</small></div>`).join('');$('requestsList').innerHTML=REQUESTS.filter(r=>reqShowResolved||r.status==='Pendente').map(r=>`<article class="n-request ${r.status==='Pendente'?'':'resolved'}" data-status="${safe(r.status)}"><div class="request-main"><div class="request-heading"><span class="n-state ${r.status==='Pendente'?'wait':r.status==='Rejeitada'?'danger':''}">${safe(r.status)}</span><span class="request-type">SOLICITAÇÃO DE ACESSO</span></div><h3>${safe(r.ask)}</h3><p>${safe(r.reason)}</p><div class="request-meta"><span><strong>Solicitante</strong>${safe(r.person)}</span><span><strong>Equipe</strong>${safe(r.team)}</span><span><strong>Natureza</strong>${safe(r.level)}</span></div></div><div class="n-actions">${r.status==='Pendente'?`<button class="btn" data-request="${r.id}" data-decision="Rejeitada">Recusar</button><button class="btn primary" data-request="${r.id}" data-decision="Aprovada">Analisar</button>`:'<span class="request-resolved">Decisão registrada</span>'}</div></article>`).join('')||'<div class="n-empty">Nenhuma solicitação nesta visualização.</div>'; if($('reqCount'))$('reqCount').textContent=pend}
if($('showResolved'))$('showResolved').onclick=()=>{reqShowResolved=!reqShowResolved;$('showResolved').textContent=reqShowResolved?'Ocultar resolvidas':'Ver resolvidas';renderRequests()};
$('requestsList')?.addEventListener('click',e=>{
 const button=e.target.closest('[data-request]');
 if(!button)return;
 const r=REQUESTS.find(item=>item.id===Number(button.dataset.request));
 if(!r||r.status!=='Pendente')return;
 const decision=button.dataset.decision;
 const approving=decision==='Aprovada';
 const categories=approving
   ?[['','Selecione o fundamento principal'],['necessidade','Necessidade operacional comprovada'],['atribuicao','Compatibilidade com as atribuições da pessoa'],['temporario','Acesso temporário necessário'],['outro','Outro fundamento, detalhado no parecer']]
   :[['','Selecione o motivo principal'],['escopo','Fora do escopo autorizado'],['insuficiente','Justificativa ou evidências insuficientes'],['segregacao','Conflito com segregação de funções'],['excessivo','Permissão superior ao necessário'],['outro','Outro motivo, detalhado no parecer']];
 const categoryOptions=categories.map(([value,text])=>`<option value="${value}">${safe(text)}</option>`).join('');
 const accessDetails=approving?`
  <section class="req-review-block req-permission-section">
   <div class="req-review-step-title"><span class="req-step-badge">02</span><div><strong>Delimitação da permissão</strong><p>Defina um limite proporcional ao pedido. Este formulário registra somente uma decisão simulada.</p></div></div>
   <div class="req-requested-scope"><span>ESCOPO ORIGINAL SOLICITADO</span><strong>${safe(r.scope||r.level||r.ask)}</strong></div>
   <div class="req-review-fields">
    <div class="field"><label for="reqAccessScope">Abrangência recomendada <em>*</em></label><select id="reqAccessScope" class="control"><option value="">Selecione a abrangência</option><option value="Escopo original">Somente o escopo solicitado</option><option value="Equipe vinculada">Somente a equipe vinculada</option><option value="Organização vinculada">Somente a organização vinculada</option><option value="Escopo personalizado">Delimitar outro escopo</option></select><small class="req-field-hint">Não concede acesso a outras áreas da plataforma.</small></div>
    <div class="field"><label for="reqDuration">Prazo de revisão do acesso <em>*</em></label><select id="reqDuration" class="control"><option value="">Selecione um prazo</option><option value="7 dias">7 dias</option><option value="30 dias">30 dias</option><option value="90 dias">90 dias</option><option value="Revisão manual">Revisão manual antes da liberação</option></select><small class="req-field-hint">Prazo proposto, sem ativação automática.</small></div>
   </div>
   <div class="field req-custom-scope" id="reqCustomScopeWrap" hidden><label for="reqCustomScope">Descreva o escopo autorizado <em>*</em></label><textarea id="reqCustomScope" class="control" maxlength="650" rows="2" placeholder="Especifique exatamente quais informações e operações seriam permitidas."></textarea></div>
   <p class="req-permission-advice">A decisão não substitui a definição de permissões individuais, escopo, MFA e validação no servidor.</p>
  </section>`:'';
 const body=`<div class="req-review">
  <div class="req-review-subhead"><span>ANÁLISE ADMINISTRATIVA / SOLICITAÇÕES</span><span class="req-review-decision ${approving?'accept':'reject'}">${approving?'Aprovação em análise':'Recusa em análise'}</span></div>
  <section class="req-review-block req-review-identity">
   <div class="req-review-step-title req-identity-title"><span class="req-step-badge">01</span><div><strong>Identificação da solicitação</strong><p>Verifique a pessoa, o vínculo e a necessidade apresentada.</p></div><span class="req-request-number">#${safe(r.id)} · ${safe(r.status)}</span></div>
   <div class="req-review-person"><span class="req-review-kicker">SOLICITANTE</span><strong>${safe(r.person)}</strong><span>${safe(r.team)}</span></div>
   <div class="req-review-request"><span class="req-review-kicker">ACESSO REQUERIDO</span><strong>${safe(r.ask)}</strong></div>
   <div class="req-review-details"><div><small>Natureza do pedido</small><strong>${safe(r.level)}</strong></div><div><small>Escopo solicitado</small><strong>${safe(r.scope||r.level||'Não informado')}</strong></div></div>
   <div class="req-review-original"><span class="req-review-kicker">JUSTIFICATIVA DO SOLICITANTE</span><p>${safe(r.reason)}</p></div>
  </section>
  ${accessDetails}
  <section class="req-review-block req-foundation-section">
   <div class="req-review-step-title"><span class="req-step-badge">${approving?'03':'02'}</span><div><strong>Fundamentação da decisão</strong><p>Registre um parecer objetivo, com critérios verificáveis e condições do pedido.</p></div></div>
   <div class="req-review-fields">
    <div class="field"><label for="reqCategory">Motivo principal <em>*</em></label><select class="control" id="reqCategory">${categoryOptions}</select></div>
    <div class="field"><label for="reqImpact">Impacto do acesso <em>*</em></label><select class="control" id="reqImpact"><option value="">Selecione o impacto</option><option value="Baixo">Baixo · informações restritas e risco reduzido</option><option value="Moderado">Moderado · alteração ou exposição limitada</option><option value="Alto">Alto · dados sensíveis ou decisão crítica</option></select></div>
   </div>
   <div class="field req-review-mainfield"><label for="reqReason">Parecer administrativo detalhado <em>*</em></label><textarea id="reqReason" class="control" rows="5" maxlength="2000" placeholder="Explique por que esta solicitação deve ser ${approving?'aprovada':'recusada'}, quais informações foram verificadas e quais critérios fundamentam a decisão."></textarea><div class="req-review-helper"><span>Descreva fatos, necessidade, limites e justificativa da decisão.</span><span id="reqCharCount" aria-live="polite">0 / mínimo de 60 caracteres</span></div></div>
   <div class="field"><label for="reqConditions">${approving?'Restrições e condições adicionais':'Orientações para uma nova solicitação'} <span class="req-review-optional">(opcional)</span></label><textarea id="reqConditions" class="control" rows="3" maxlength="1200" placeholder="${approving?'Ex.: limitar a exportação aos relatórios da equipe, revisão após uso e proibição de compartilhamento.':'Ex.: apresentar documentos, esclarecer a finalidade ou reduzir o escopo solicitado.'}"></textarea></div>
  </section>
  <section class="req-review-block req-final-section">
   <div class="req-review-step-title"><span class="req-step-badge">${approving?'04':'03'}</span><div><strong>Conferência e registro</strong><p>Verifique o resumo antes de concluir a decisão administrativa.</p></div></div>
   <div class="req-decision-preview" aria-live="polite"><span>RESUMO DA DECISÃO</span><strong>${approving?'Aprovação de acesso':'Recusa da solicitação'} · ${safe(r.person)}</strong><p id="reqReviewSummary">Preencha os campos para completar o resumo desta análise.</p></div>
   <div class="req-review-confirm"><label><input id="reqReviewConfirm" type="checkbox"/><span>Confirmei a identidade, a equipe, a necessidade e a fundamentação. Entendo que a decisão será registrada apenas nesta demonstração, sem conceder permissões reais.</span></label></div>
   <p id="reqValidation" class="req-review-validation" role="status" aria-live="polite"></p>
  </section>
  <div class="req-review-notice"><strong>Ambiente demonstrativo:</strong> nenhuma aprovação ou recusa modifica usuários, permissões ou sessões reais. O servidor deverá aplicar políticas de autorização, prazo e auditoria.</div>
 </div>`;
 modal('Revisar solicitação',body,()=>{
  const category=$('reqCategory').value;
  const impact=$('reqImpact').value;
  const reason=$('reqReason').value.trim();
  const conditions=$('reqConditions').value.trim();
  const scope=approving?$('reqAccessScope').value:null;
  const duration=approving?$('reqDuration').value:null;
  const customScope=approving?$('reqCustomScope').value.trim():'';
  const confirmation=$('reqReviewConfirm').checked;
  const notice=$('reqValidation');
  function error(message,control){notice.textContent=message;control?.focus();notice.scrollIntoView({block:'nearest'});return;}
  if(approving&&!scope)return error('Defina a abrangência recomendada para esta permissão.',$('reqAccessScope'));
  if(approving&&scope==='Escopo personalizado'&&customScope.length<12)return error('Descreva o escopo personalizado com pelo menos 12 caracteres.',$('reqCustomScope'));
  if(approving&&!duration)return error('Informe o prazo de revisão do acesso.',$('reqDuration'));
  if(!category)return error('Selecione o motivo principal da decisão.',$('reqCategory'));
  if(!impact)return error('Classifique o impacto do acesso.',$('reqImpact'));
  if(reason.length<60)return error('O parecer precisa conter no mínimo 60 caracteres.',$('reqReason'));
  if(!confirmation)return error('Confirme a conferência das informações antes de registrar.',$('reqReviewConfirm'));
  const categoryName=$('reqCategory').selectedOptions[0].textContent;
  r.review={decision,category:categoryName,impact,reason,conditions,scope,customScope,duration,reviewedAt:new Date().toISOString()};
  r.status=decision;
  const additions=approving?` Escopo recomendado: ${scope}${customScope?' ('+customScope+')':''}. Prazo proposto: ${duration}.`:'';
  logAction('solicitacao',`Solicitação ${decision.toLowerCase()}: ${r.person}`,`Fundamento: ${categoryName}. Impacto: ${impact}.${additions} Parecer: ${reason}${conditions?' Condições/orientações: '+conditions:''}`);
  renderRequests();closeModal();toast('Decisão fundamentada registrada somente nesta demonstração.');
 },approving?'Aprovar solicitação':'Recusar solicitação');
 function syncDecisionPreview(){
  const foundation=$('reqCategory').selectedOptions[0]?.textContent;
  const impact=$('reqImpact').value;
  const scope=approving?$('reqAccessScope').value:'';
  const duration=approving?$('reqDuration').value:'';
  const parts=[];
  if(approving&&scope)parts.push(`Escopo: ${scope.toLowerCase()}${scope==='Escopo personalizado'&&$('reqCustomScope').value.trim()?' — '+$('reqCustomScope').value.trim():''}`);
  if(approving&&duration)parts.push(`Revisão: ${duration.toLowerCase()}`);
  if(foundation&&$('reqCategory').value)parts.push(`Fundamento: ${foundation.toLowerCase()}`);
  if(impact)parts.push(`Impacto: ${impact.toLowerCase()}`);
  $('reqReviewSummary').textContent=parts.length?parts.join(' · '):'Preencha os campos para completar o resumo desta análise.';
  $('reqValidation').textContent='';
 }
 $('reqReason').addEventListener('input',()=>{
  const length=$('reqReason').value.trim().length;
  $('reqCharCount').textContent=`${length} / mínimo de 60 caracteres`;
  $('reqCharCount').classList.toggle('valid',length>=60);
  $('reqValidation').textContent='';
 });
 ['reqCategory','reqImpact','reqConditions','reqReviewConfirm',...(approving?['reqAccessScope','reqDuration','reqCustomScope']:[])].forEach(id=>{
  $(id).addEventListener('change',syncDecisionPreview);
  $(id).addEventListener('input',syncDecisionPreview);
 });
 if(approving){$('reqAccessScope').addEventListener('change',()=>{$('reqCustomScopeWrap').hidden=$('reqAccessScope').value!=='Escopo personalizado';});}
 syncDecisionPreview();
});
if($('requestNew'))$('requestNew').onclick=()=>modal('Simular nova solicitação',`<div class="field"><label for="newRequestPerson">Pessoa solicitante</label><select class="control" id="newRequestPerson">${USERS.map(u=>`<option>${safe(u.name)}</option>`).join('')}</select></div><div class="field" style="margin-top:12px"><label for="newRequestTitle">Qual acesso foi solicitado?</label><input class="control" id="newRequestTitle" placeholder="Ex.: Consultar relatórios da startup"/></div><div class="field" style="margin-top:12px"><label for="newRequestWhy">Motivo</label><textarea class="control" id="newRequestWhy" rows="3" placeholder="Descreva a necessidade..."></textarea></div>`,()=>{const title=$('newRequestTitle').value.trim(),why=$('newRequestWhy').value.trim();if(title.length<6||why.length<10){toast('Preencha o acesso e o motivo com mais detalhes.');return}const person=$('newRequestPerson').value;REQUESTS.unshift({id:Date.now(),person,team:USERS.find(u=>u.name===person).team,ask:title,reason:why,level:'Solicitação personalizada',status:'Pendente'});logAction('solicitacao',`Solicitação criada: ${person}`,title);renderRequests();closeModal();toast('Solicitação fictícia registrada.')});
// As equipes são grupos organizacionais, distintos das categorias fixas de permissões.
// O protótipo só altera dados em memória e mantém contas/permissões intactas.
function syncTeamChoices(){
  const dropdown=$('team');
  if(!dropdown)return;
  const current=dropdown.value;
  dropdown.replaceChildren(...TEAMS.map(t=>new Option(t.name,t.name)),new Option('Sem equipe definida','Sem equipe definida'));
  dropdown.value=[...TEAMS.map(t=>t.name),'Sem equipe definida'].includes(current)?current:'Sem equipe definida';
}
function teamAlreadyExists(name,ignoreId=null){
  return TEAMS.some(t=>t.id!==ignoreId&&t.name.trim().toLocaleLowerCase('pt-BR')===name.trim().toLocaleLowerCase('pt-BR'));
}
function renderTeams(){
  if($('teamCount'))$('teamCount').textContent=TEAMS.length;
  if(!$('teamsList'))return;
  $('teamsList').innerHTML=TEAMS.map((t,i)=>`<article class="n-card team-card">
    <div class="team-card-label">EQUIPE ${String(i+1).padStart(2,'0')} <span>${USERS.filter(u=>u.team===t.name).length} pessoa(s)</span></div>
    <h3>${safe(t.name)}</h3>
    <p>${safe(t.desc)}</p>
    <div class="team-owner"><small>RESPONSÁVEL</small><strong>${safe(t.leader)}</strong></div>
    <div class="n-cardfoot">
      <small>Vínculos registrados</small>
      <div class="n-team-actions">
        <button class="btn" type="button" data-team="${t.id}" aria-label="Gerenciar equipe ${safe(t.name)}">Gerenciar</button>
        <button class="btn n-danger-outline" type="button" data-delete-team="${t.id}" aria-label="Excluir equipe ${safe(t.name)}">Excluir grupo</button>
      </div>
    </div>
  </article>`).join('')||'<div class="n-empty">Nenhuma equipe cadastrada. Use “Criar equipe” para começar.</div>';
}
function openTeamDeletion(t){
  const members=USERS.filter(u=>u.team===t.name);
  const related=REQUESTS.filter(r=>r.team===t.name);
  const alternatives=TEAMS.filter(x=>x.id!==t.id);
  const memberDetails=members.length?`<div class="n-team-linked"><strong>${members.length} pessoa(s) vinculada(s):</strong><ul>${members.map(u=>`<li>${safe(u.name)} — ${safe(u.role)}</li>`).join('')}</ul></div>`:'<div class="n-team-linked">Não há pessoas vinculadas a este grupo.</div>';
  modal('Excluir grupo de trabalho',`
    <div class="n-team-alert"><strong>Atenção: exclusão de grupo</strong><br>Você está prestes a excluir <strong>${safe(t.name)}</strong>. Os usuários não serão excluídos e nenhuma permissão individual será revogada. Esta ação funciona apenas nesta demonstração.</div>
    ${memberDetails}
    ${related.length?`<p class="n-sub">Há ${related.length} solicitação(ões) associada(s) a este grupo. Elas permanecerão registradas, com o vínculo atualizado.</p>`:''}
    <div class="field" style="margin-top:14px"><label for="teamMoveTo">Destino dos vínculos existentes</label>
      <select class="control" id="teamMoveTo">
        <option value="">Sem equipe definida</option>
        ${alternatives.map(x=>`<option value="${safe(x.id)}">${safe(x.name)}</option>`).join('')}
      </select><span class="hint">Você pode transferir as pessoas para outra equipe ou deixá-las temporariamente sem equipe. As contas e permissões serão preservadas.</span></div>
    <div class="field" style="margin-top:14px"><label for="teamDeleteReason">Motivo da exclusão <em>*</em></label>
      <textarea class="control" id="teamDeleteReason" rows="3" placeholder="Explique por que este grupo não será mais utilizado..."></textarea></div>
    <div class="field" style="margin-top:14px"><label for="teamDeleteName">Digite o nome exato do grupo para confirmar <em>*</em></label>
      <input class="control" id="teamDeleteName" autocomplete="off" placeholder="${safe(t.name)}"/></div>
    <label class="n-team-delete-confirm"><input type="checkbox" id="deleteTeamConfirm"/> <span>Entendi que este grupo será removido da lista, mantendo as pessoas, as permissões e o histórico da demonstração.</span></label>
  `,()=>{
    const reason=$('teamDeleteReason').value.trim();
    const typedName=$('teamDeleteName').value.trim();
    if(reason.length<10){toast('Informe uma justificativa de pelo menos 10 caracteres.');return;}
    if(typedName!==t.name){toast('Digite exatamente o nome do grupo para confirmar.');return;}
    if(!$('deleteTeamConfirm').checked){toast('Confirme que compreendeu o impacto da exclusão.');return;}
    const targetId=$('teamMoveTo').value;
    const target=alternatives.find(x=>String(x.id)===targetId);
    const destination=target?target.name:'Sem equipe definida';
    const currentIndex=TEAMS.findIndex(x=>x.id===t.id);
    if(currentIndex<0){toast('Este grupo já foi removido.');closeModal();return;}
    TEAMS.splice(currentIndex,1);
    members.forEach(u=>{u.team=destination;});
    related.forEach(r=>{r.team=destination;});
    syncTeamChoices();
    logAction('equipe',`Grupo excluído: ${t.name}`,`${members.length} pessoa(s) e ${related.length} solicitação(ões) realocadas para ${destination}. Motivo: ${reason}`);
    renderTeams();renderPeople();renderRequests();
    window.renderGrantManager?.();
    closeModal();toast('Grupo excluído da demonstração. Pessoas e permissões preservadas.');
  },'Excluir grupo');
}
$('teamsList')?.addEventListener('click',e=>{
  const del=e.target.closest('[data-delete-team]');
  if(del){const t=TEAMS.find(x=>x.id===Number(del.dataset.deleteTeam));if(t)openTeamDeletion(t);return;}
  const b=e.target.closest('[data-team]');if(!b)return;
  const t=TEAMS.find(x=>x.id===Number(b.dataset.team));if(!t)return;
  modal('Detalhes da equipe',`<div class="field"><label for="teamNameEdit">Nome da equipe</label><input class="control" id="teamNameEdit" value="${safe(t.name)}"/></div><div class="field" style="margin-top:12px"><label for="teamLeaderEdit">Responsável</label><input class="control" id="teamLeaderEdit" value="${safe(t.leader)}"/></div><div class="field" style="margin-top:12px"><label for="teamDescEdit">Descrição</label><textarea class="control" id="teamDescEdit" rows="3">${safe(t.desc)}</textarea></div><div class="n-inline-actions"><button class="btn n-danger-outline" type="button" id="deleteTeamFromDetails">Excluir este grupo</button></div>`,()=>{
    const old=t.name,nm=$('teamNameEdit').value.trim();
    if(nm.length<3){toast('Informe um nome de equipe com pelo menos 3 caracteres.');return;}
    if(teamAlreadyExists(nm,t.id)){toast('Já existe uma equipe com este nome.');return;}
    t.name=nm;t.leader=$('teamLeaderEdit').value.trim();t.desc=$('teamDescEdit').value.trim();
    USERS.filter(u=>u.team===old).forEach(u=>u.team=nm);
    REQUESTS.filter(r=>r.team===old).forEach(r=>r.team=nm);
    syncTeamChoices();
    logAction('equipe',`Equipe atualizada: ${nm}`,`Responsável: ${t.leader}`);
    renderTeams();renderPeople();renderRequests();closeModal();toast('Equipe atualizada apenas na demonstração.');
  });
  $('deleteTeamFromDetails').onclick=()=>{closeModal();openTeamDeletion(t)};
});
if($('teamNew'))$('teamNew').onclick=()=>modal('Criar equipe de demonstração',`<div class="field"><label for="teamNameNew">Nome</label><input class="control" id="teamNameNew" placeholder="Ex.: Captação e Questionários"/></div><div class="field" style="margin-top:12px"><label for="teamLeadNew">Responsável</label><input class="control" id="teamLeadNew" placeholder="Coordenação responsável"/></div><div class="field" style="margin-top:12px"><label for="teamDescNew">Objetivo</label><textarea class="control" id="teamDescNew" rows="3" placeholder="O que essa equipe fará?"></textarea></div>`,()=>{
  const name=$('teamNameNew').value.trim();
  if(name.length<3){toast('Informe o nome da equipe com pelo menos 3 caracteres.');return;}
  if(name.toLocaleLowerCase('pt-BR')==='sem equipe definida'||teamAlreadyExists(name)){toast('Já existe uma equipe com este nome ou ele é reservado.');return;}
  TEAMS.push({id:Date.now(),name,leader:$('teamLeadNew').value.trim()||'Não informado',desc:$('teamDescNew').value.trim()||'Equipe de demonstração.',icon:'◈'});
  syncTeamChoices();logAction('equipe',`Equipe criada: ${name}`,'Novo grupo de trabalho fictício');renderTeams();closeModal();toast('Equipe fictícia criada.');
});
function renderAudit(){if(!$('auditList'))return;const f=$('auditFilter')?.value||'all',q=($('auditSearch')?.value||'').toLowerCase();const auditStamp=entry=>{const text=String(entry.at||'');const m=text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[,\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);if(m)return new Date(+m[3],+m[2]-1,+m[1],+(m[4]||0),+(m[5]||0),+(m[6]||0)).getTime();return Date.parse(text)||0};const arr=AUDIT.filter(a=>(f==='all'||a.kind===f)&&[a.title,a.detail,a.who].join(' ').toLowerCase().includes(q)).sort((a,b)=>auditStamp(b)-auditStamp(a));if($('auditResults'))$('auditResults').textContent=`${arr.length} ${arr.length===1?'evento':'eventos'}`;$('auditList').innerHTML=arr.map(a=>`<article class="n-auditrow" data-kind="${safe(a.kind)}"><div class="audit-marker" aria-hidden="true"></div><div class="audit-event"><div class="audit-event-top"><span class="audit-category">${a.kind==='convite'?'Cadastro':a.kind==='conta'?'Conta':a.kind==='solicitacao'?'Solicitação':'Equipe'}</span><time>${safe(a.at)}</time></div><strong>${safe(a.title)}</strong><span>${safe(a.detail)}</span><div class="audit-responsible"><span>Responsável</span> ${safe(a.who)}</div></div></article>`).join('')||'<div class="n-empty">Nenhum evento encontrado.</div>'}
$('auditFilter')?.addEventListener('change',renderAudit);$('auditSearch')?.addEventListener('input',renderAudit);if($('downloadAudit'))$('downloadAudit').onclick=()=>csvDownload('adtis-auditoria-demo.csv',[['Data','Evento','Descrição','Responsável'],...AUDIT.map(a=>[a.at,a.title,a.detail,a.who])]);
$('makeInvite')?.addEventListener('click',()=>{const d=data();if(!validateSecretDemo())return;const emailOk=/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email);if(!d.nome.trim()||!emailOk){toast('Preencha nome e e-mail válido antes de simular o convite.');return}if(d.inicio&&d.fim&&d.fim<d.inicio){toast('A expiração precisa ser posterior à data de início.');return}const crit=ALL.some(r=>selected.has(r.id)&&['critical','danger'].includes(r.type));if(crit&&d.motivo.trim().length<8){toast('Justifique a concessão das permissões sensíveis (8 caracteres).');return}if(!d.permissoes.length){toast('Selecione pelo menos uma permissão.');return}const role=$('role').selectedOptions[0].textContent;USERS.unshift({id:Date.now(),name:d.nome,email:d.email,role,team:d.equipe,org:d.organizacao,status:'Pendente',expires:d.fim||d.validadeConvite,rights:0,permissions:[],proposedRights:[...d.permissoes],accountApproved:false,accessReleased:false,scope:'Nenhum acesso liberado',secretRequired:d.verificacaoAdicional,secretDemo:'',mfaRequired:d.politicas.mfa});$('secretPhrase').value='';$('secretConfirm').value='';refreshSecurityUsers();logAction('convite',`Convite de demonstração criado para ${d.nome}`,`${role} · ${d.permissoes.length} permissões · ${d.organizacao}`);toast('Convite simulado: nenhuma mensagem foi enviada.');setTab('tabPeople')});
// Compartilha o mesmo estado fictício nas abas, sem qualquer requisição externa.
syncTeamChoices();renderPeople();renderRequests();renderTeams();renderAudit();
