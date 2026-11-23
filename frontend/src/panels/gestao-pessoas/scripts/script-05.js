/* Destaques visuais locais. Não concedem privilégios e não realizam requisições. */
(function(){
  const names={read:'Visualização',write:'Edição',critical:'Decisão / gestão',danger:'Acesso crítico'};
  const descriptions={read:'A pessoa poderá consultar informações conforme seu vínculo, mas não ganha poder de alteração por esta permissão.',write:'Esta ação permite modificar ou registrar dados autorizados. Confira se a função realmente precisa editar.',critical:'Esta ação permite tomar decisões ou gerir operações. Confirme o responsável e o motivo da concessão.',danger:'Ação altamente sensível: pode afetar publicação, usuários ou configurações. Faça revisão reforçada antes de conceder.'};
  window.syncVisualAccess=function(){
    if(typeof ALL==='undefined'||typeof selected==='undefined')return;
    const chosen=ALL.filter(p=>selected.has(p.id));
    const count={read:0,write:0,critical:0,danger:0};chosen.forEach(p=>count[p.type]++);
    for(const [key,target] of Object.entries({read:'keyRead',write:'keyWrite',critical:'keyCritical',danger:'keyDanger'}))if(document.getElementById(target))document.getElementById(target).textContent=count[key];
    const total=chosen.length;
    for(const [key,target] of Object.entries({read:'meterRead',write:'meterWrite',critical:'meterCritical',danger:'meterDanger'})){
      const el=document.getElementById(target);el.style.width=(total?100*count[key]/total:0)+'%';el.title=names[key]+': '+count[key];
    }
    const explanation=document.getElementById('levelExplainer');
    if(!total) explanation.textContent='Nenhuma permissão concedida neste convite de demonstração.';
    else if(count.danger)explanation.textContent='⚠ Atenção: este acesso inclui '+count.danger+' ação(ões) altamente sensível(is). Confira identidade, escopo, justificativa e revisão.';
    else if(count.critical)explanation.textContent='⚑ Inclui '+count.critical+' ação(ões) de aprovação ou gestão. Confira a necessidade antes de criar o convite.';
    else if(count.write)explanation.textContent='✎ A pessoa poderá consultar e alterar registros conforme as '+count.write+' permissões de edição selecionadas.';
    else explanation.textContent='◉ Acesso somente de consulta. Ainda depende do vínculo autorizado e da verificação de identidade.';
  };
  window.syncVisualAccess();
  const feedback=document.getElementById('permissionFeedback');
  const modules=document.getElementById('modules');
  modules.addEventListener('change',ev=>{
    const target=ev.target.closest('input[data-right]'); if(!target)return;
    const p=ALL.find(x=>x.id===target.dataset.right);if(!p)return;
    feedback.dataset.level=p.type;
    const feedbackSymbol=feedback.querySelector('.feedback-symbol'); if(feedbackSymbol)feedbackSymbol.textContent=target.checked?'✓':'−';
    feedback.querySelector('span:last-child').textContent=(target.checked?'Permissão adicionada: ':'Permissão removida: ')+p.name+'. '+descriptions[p.type];
    window.syncVisualAccess();
  });
  // Atualiza contagens quando um perfil predefinido é aplicado ou filtrado.
  document.querySelectorAll('.preset,#role').forEach(el=>el.addEventListener(el.id==='role'?'change':'click',()=>queueMicrotask(window.syncVisualAccess)));
})();
