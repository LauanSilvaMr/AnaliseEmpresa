const DATA=[
{key:'plataforma',name:'Plataforma e startups',ico:'▣',desc:'Cadastros, pesquisa, ranking e visão geral',rights:[
 ['dashboard.read','Acessar Visão Geral','Visualiza os indicadores e os painéis permitidos.','read'],
 ['startups.read','Consultar empresas','Pesquisa e consulta empresas dentro do escopo autorizado.','read'],
 ['startups.create','Cadastrar empresas','Cria novos registros empresariais.','write'],
 ['startups.edit','Editar cadastros','Corrige informações de empresas autorizadas.','write'],
 ['ranking.read','Visualizar ranking','Consulta posições e resultados conforme o nível de publicação.','read'],
 ['ranking.export','Exportar ranking','Baixa os resultados que a pessoa pode consultar.','write']]},
{key:'triagem',name:'Triagem e análise',ico:'◷',desc:'Conferência cadastral e trabalho dos analistas',rights:[
 ['triagem.read','Consultar triagem','Vê o estado das conferências e pendências.','read'],
 ['triagem.edit','Corrigir informações de triagem','Registra conferências e atualiza pendências autorizadas.','write'],
 ['triagem.decide','Aprovar ou reprovar triagem','Registra a decisão de avançar ou interromper a etapa.','critical'],
 ['analises.read','Visualizar análises','Consulta avaliações às quais possui autorização.','read'],
 ['analises.edit','Registrar análises','Preenche critérios, observações e evidências.','write'],
 ['analises.assign','Distribuir análises','Define ou modifica o responsável por uma análise.','critical']]},
{key:'disec',name:'Avaliação DISEC',ico:'◈',desc:'Notas, revisões, decisões e publicação de resultados',rights:[
 ['disec.read','Consultar avaliações DISEC','Visualiza critérios e resultados dentro das permissões concedidas.','read'],
 ['disec.evaluate','Preencher avaliação DISEC','Registra notas, justificativas e evidências.','write'],
 ['disec.review','Realizar revisão independente','Revisa avaliações conforme as regras de segregação.','critical'],
 ['disec.approve','Aprovar resultado DISEC','Autoriza administrativamente o resultado concluído.','danger'],
 ['disec.publish','Publicar resultado DISEC','Libera uma avaliação já aprovada para consulta externa.','danger'],
 ['disec.criteria','Gerenciar critérios e versões','Altera metodologias futuras sem reescrever versões usadas.','danger']]},
{key:'questionarios',name:'Questionários e captação',ico:'▤',desc:'Formulários, links de captação e respostas',rights:[
 ['questions.read','Consultar questionários','Vê os questionários do seu escopo.','read'],
 ['questions.create','Criar e editar questionários','Monta perguntas e salva versões em rascunho.','write'],
 ['questions.publish','Publicar links de questionários','Disponibiliza novas versões para os destinatários.','critical'],
 ['questions.responses','Consultar respostas','Visualiza respostas recebidas e informações associadas.','read'],
 ['capture.manage','Gerenciar inscrições','Conduz pedidos de cadastro e elegibilidade.','critical']]},
{key:'documentos',name:'Documentos, relatórios e portal',ico:'▧',desc:'Arquivos privados e acompanhamento das empresas',rights:[
 ['documents.read','Ver documentos privados','Consulta arquivos de empresas autorizadas.','read'],
 ['documents.upload','Adicionar documentos','Envia e vincula arquivos dentro do escopo permitido.','write'],
 ['documents.review','Aprovar ou solicitar correção','Toma decisões sobre o processo documental.','critical'],
 ['reports.read','Consultar relatórios','Visualiza indicadores e relatórios disponíveis.','read'],
 ['reports.export','Exportar relatórios','Baixa dados autorizados para análise externa.','write'],
 ['portal.read','Consultar portal empresarial','Vê as informações do portal de empresas vinculadas.','read'],
 ['portal.edit','Atualizar portal empresarial','Responde solicitações e edita informações autorizadas.','write']]},
{key:'gestao',name:'Gestão de pessoas e segurança',ico:'♧',desc:'Contas, convites, permissões e auditoria',rights:[
 ['users.read','Consultar pessoas e convites','Visualiza a lista de usuários dentro do escopo.','read'],
 ['users.invite','Convidar novos usuários','Inicia o processo de ativação de outras pessoas.','critical'],
 ['users.permissions','Alterar permissões de usuários','Concede ou retira acessos dentro dos limites delegados.','danger'],
 ['users.disable','Suspender contas e sessões','Interrompe o acesso de usuários autorizados.','danger'],
 ['audit.read','Consultar registros de auditoria','Lê o histórico das ações e seus responsáveis.','read'],
 ['settings.edit','Modificar configurações administrativas','Altera configurações sensíveis do sistema.','danger']]}
];

const PERMISSION_ICON_PATHS={
 read:'<path d="M2 12s3.6-6 10-6 10 6-3.6 6-10 6-10-6-10-6Z"/><circle cx="12" cy="12" r="3"/>',
 write:'<path d="M12 20h9"/><path d="m16.5 3.5 4 4L9 19l-5 1 1-5L16.5 3.5Z"/>',
 critical:'<circle cx="12" cy="12" r="9"/><path d="m8 12 2.5 2.5L16 9"/>',
 danger:'<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="M12 8v5"/><path d="M12 16.5h.01"/>'
};
function permissionIcon(type){
 const path=PERMISSION_ICON_PATHS[type]||PERMISSION_ICON_PATHS.read;
 return `<svg class="permission-level-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${path}</svg>`;
}

const ALL=DATA.flatMap(g=>g.rights.map(r=>({id:r[0],name:r[1],desc:r[2],type:r[3],group:g.key})));const byId=new Map(ALL.map(x=>[x.id,x]));
const PRESETS={analista:['dashboard.read','startups.read','ranking.read','triagem.read','analises.read','analises.edit','disec.read','disec.evaluate','documents.read','reports.read'],admin:['dashboard.read','startups.read','startups.create','startups.edit','ranking.read','ranking.export','triagem.read','triagem.edit','analises.read','analises.edit','analises.assign','disec.read','disec.evaluate','disec.review','questions.read','questions.create','questions.responses','documents.read','documents.upload','reports.read','reports.export','users.read','audit.read'],gestor:['dashboard.read','startups.read','questions.read','questions.responses','documents.read','documents.upload','portal.read','portal.edit'],colaborador:['startups.read','questions.read','documents.read','portal.read'],nenhum:[]};
const DESCS={analista:'Analista: consulta cadastros, trabalha nas análises atribuídas e registra evidências. Não publica resultados nem gerencia usuários por padrão.',admin:'Administrador subordinado: gerencia equipes e operações delegadas. Aprovação e publicação crítica não são concedidas automaticamente.',gestor:'Gestor empresarial: acessa dados de empresas vinculadas, documentos, respostas e solicitações permitidas.',colaborador:'Colaborador empresarial: consulta informações restritas e não possui poderes de aprovação ou administração.',nenhum:'Nenhuma permissão selecionada. Escolha um perfil ou selecione manualmente.'};
let selected=new Set(PRESETS.analista),collapsed=new Set(DATA.map(g=>g.key).filter(k=>k!=='plataforma'&&k!=='disec')),custom=false;
const $=id=>document.getElementById(id);
function clean(s){return s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function render(){const query=$('search').value.trim().toLocaleLowerCase('pt-BR'),only=$('onlySelected').checked;let count=0;
 $('modules').innerHTML=DATA.map(g=>{const arr=g.rights.map(r=>byId.get(r[0])).filter(r=>(!query||[r.name,r.desc,g.name,r.id].join(' ').toLocaleLowerCase('pt-BR').includes(query))&&(!only||selected.has(r.id)));if(!arr.length)return '';count+=arr.length;const c=collapsed.has(g.key),sel=g.rights.filter(r=>selected.has(r[0])).length;return `<section class="group ${c?'is-collapsed':'is-open'}" data-module="${g.key}"><div class="group-header" role="button" tabindex="0" aria-expanded="${!c}" aria-label="${c?'Expandir':'Recolher'} ${g.name}" title="Clique em qualquer lugar desta faixa para ${c?'expandir':'recolher'}"><div class="gtext"><strong>${g.name}</strong><small>${g.desc}</small></div><span class="gcount">${sel}/${g.rights.length}</span><div class="group-actions"><button class="linkbtn" data-read="${g.key}" title="Concede apenas leitura, não edição">+ Leituras</button><button class="toggle" data-toggle="${g.key}" aria-label="${c?'Expandir':'Recolher'} ${g.name}" aria-expanded="${!c}">${c?'Expandir':'Recolher'}</button></div></div>${c?'':`<div class="group-items">${arr.map(r=>`<label class="permission-row ${selected.has(r.id)?'selected':''}" data-level="${r.type}"><input type="checkbox" data-right="${r.id}" ${selected.has(r.id)?'checked':''}/><div class="permission-copy"><strong>${r.name}</strong><p>${r.desc}</p></div><span class="risk ${r.type}" title="Nível de permissão: ${r.type==='read'?'Consultar':r.type==='write'?'Editar':r.type==='danger'?'Acesso sensível':'Aprovar / gerir'}">${permissionIcon(r.type)}${r.type==='read'?'Consultar':r.type==='write'?'Editar':r.type==='danger'?'Acesso sensível':'Aprovar / gerir'}</span></label>`).join('')}</div>`}</section>`}).join('')||'<div class="empty">Nenhuma permissão encontrada. Tente outro termo ou desative o filtro.</div>';
 const arr=ALL.filter(x=>selected.has(x.id)),types={read:0,write:0,critical:0,danger:0};arr.forEach(r=>types[r.type]++);$('total').textContent=arr.length;$('readCount').textContent=types.read;$('writeCount').textContent=types.write;$('criticalCount').textContent=types.critical+types.danger;$('selectedList').innerHTML=arr.length?arr.slice(0,8).map(r=>`<span class="chip chip-${r.type}" title="${clean(r.desc)}">${permissionIcon(r.type)}${clean(r.name)}</span>`).join('')+(arr.length>8?`<span class="chip">+ ${arr.length-8} outras</span>`:''):'<span class="empty-mini">Nenhuma permissão escolhida.</span>';$('riskWarn').style.display=types.danger+types.critical?'block':'none';const name=$('role').selectedOptions[0].textContent;$('selectedRole').textContent=custom?'Personalizado':name;window.syncVisualAccess?.();
 document.querySelectorAll('.preset').forEach(b=>b.classList.toggle('active',!custom&&b.dataset.preset===$('role').value));
}
function setPreset(id){selected=new Set(PRESETS[id]||[]);custom=id==='nenhum';$('role').value=id==='nenhum'?'personalizado':id;document.querySelectorAll('.preset').forEach(b=>b.classList.toggle('active',b.dataset.preset===id));$('presetDesc').textContent=DESCS[id]||DESCS.nenhum;render();const resumo=$('pageCreate').querySelector('.sidebar > .summary');if(resumo)resumo.scrollTop=0;toast('Perfil '+(id==='nenhum'?'limpo':'aplicado')+'. Revise as permissões antes de continuar.');}
function toast(t){$('toast').textContent=t;$('toast').classList.add('show');setTimeout(()=>$('toast').classList.remove('show'),3000)}
document.querySelectorAll('.preset').forEach(b=>b.addEventListener('click',()=>setPreset(b.dataset.preset)));
$('role').addEventListener('change',e=>{if(PRESETS[e.target.value])setPreset(e.target.value);else{custom=true;render();}});
$('modules').addEventListener('change',e=>{if(e.target.dataset.right){const id=e.target.dataset.right;if(e.target.checked){selected.add(id)}else{selected.delete(id)}custom=true;$('presetDesc').textContent='Seleção personalizada: confirme se cada permissão é necessária para esta pessoa.';render()}});
// Toda a faixa superior expande/recolhe. A ação "+ Leituras" é independente.
function toggleGroup(key){
  if(!DATA.some(g=>g.key===key))return;
  collapsed.has(key)?collapsed.delete(key):collapsed.add(key);
  render();
  const newHeader=[...$('modules').querySelectorAll('.group')]
    .find(group=>group.dataset.module===key)?.querySelector('.group-header');
  newHeader?.focus({preventScroll:true});
}
$('modules').addEventListener('click',e=>{
  const rd=e.target.closest('[data-read]');
  if(rd){
    const g=DATA.find(g=>g.key===rd.dataset.read);
    if(!g)return;
    g.rights.filter(r=>r[3]==='read').forEach(r=>selected.add(r[0]));
    custom=true;render();toast('Permissões de consulta adicionadas a '+g.name+'.');
    return;
  }
  const header=e.target.closest('.group-header');
  if(!header || !$('modules').contains(header))return;
  const key=header.closest('.group')?.dataset.module;
  if(key)toggleGroup(key);
});
$('modules').addEventListener('keydown',e=>{
  if(e.target.matches('.group-header')&&(e.key==='Enter'||e.key===' ')){
    e.preventDefault();
    const key=e.target.closest('.group')?.dataset.module;
    if(key)toggleGroup(key);
  }
});
$('search').addEventListener('input',()=>{
  // Novas pesquisas revelam os grupos filtrados, mas ainda permitem recolhê-los manualmente.
  if($('search').value.trim())collapsed.clear();
  render();
});$('onlySelected').addEventListener('change',render);
$('openAll').addEventListener('click',()=>{if(collapsed.size){collapsed.clear();$('openAll').textContent='Recolher tudo'}else{collapsed=new Set(DATA.map(g=>g.key));$('openAll').textContent='Expandir tudo'}render()});
$('goPermission')?.addEventListener('click',()=>$('permissoes').scrollIntoView({behavior:'smooth'}));
$('viewExample')?.addEventListener('click',()=>{setPreset('analista');$('permissoes').scrollIntoView({behavior:'smooth'})});
function data(){return {prototipo:true,nome:$('nome').value,email:$('email').value,perfil:$('role').value,organizacao:$('org').value,verificacaoAdicional:$('extra').checked,equipe:$('team').value,responsavel:$('supervisor').value,inicio:$('startAccess').value,fim:$('endAccess').value,validadeConvite:$('inviteLife').value,motivo:$('grantReason').value,escopo:document.querySelector('[name=scope]:checked').value,politicas:{mfa:$('policyMfa').checked,revisao:$('policyApproval').checked,inatividade:$('policyIdle').checked,alertas:$('policyAlert').checked},permissoes:[...selected],nota:'Dados fictícios; nenhum acesso foi concedido.'}}
$('simulate').addEventListener('click',()=>{const d=data();const crit=ALL.filter(x=>selected.has(x.id)&&['critical','danger'].includes(x.type)).map(x=>x.name);alert(`PRÉVIA DO CONVITE — SEM ENVIO REAL\n\nPessoa: ${d.nome}\nE-mail: ${d.email}\nPerfil: ${d.perfil}\nOrganização: ${d.organizacao}\nPermissões: ${d.permissoes.length}\nAções sensíveis: ${crit.length?(crit.slice(0,8).join(', ')):'nenhuma'}\nVerificação adicional: ${d.verificacaoAdicional?'Sim':'Não'}\n\nEste protótipo NÃO cria contas, NÃO envia e-mail e NÃO altera dados.`)});
$('export').addEventListener('click',()=>{const blob=new Blob([JSON.stringify(data(),null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='adtis-permissoes-demonstracao.json';a.click();URL.revokeObjectURL(url);toast('Seleção fictícia exportada em JSON.');});
render();
