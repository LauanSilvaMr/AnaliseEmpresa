/* Navegação entre os painéis internos. */
(function(){
  var map = {visao:'visao-geral', analises:'central-analise', pessoas:'gestao-de-pessoas', ranking:'ranking-geral', acompanhamento:'acompanhamento-empresarial', metodologia:'metodologia', laboratorio:'laboratorio-inovacao', administracao:'administracao'};
  var hashes = {visao:'#visao-geral', analises:'#central-analise', pessoas:'#gestao-de-pessoas', ranking:'#ranking-geral', acompanhamento:'#acompanhamento-empresarial', metodologia:'#metodologia', laboratorio:'#laboratorio-inovacao', administracao:'#administracao'};
  // Wait for the authenticated bridge or the explicitly identified static preview.
  var authorizedViews = [];
  function lerRota(){
    if(/^#administracao(?:\?|$)/.test(window.location.hash))return 'administracao';
    if(window.location.hash===hashes.analises)return 'analises';
    if(window.location.hash===hashes.pessoas)return 'pessoas';
    if(window.location.hash===hashes.ranking)return 'ranking';
    if(window.location.hash===hashes.acompanhamento)return 'acompanhamento';
    if(window.location.hash===hashes.metodologia)return 'metodologia';
    if(window.location.hash===hashes.laboratorio)return 'laboratorio';
    return 'visao';
  }
  function mostrar(v, atualizarUrl){
    var view = map[v] ? v : 'visao';
    if(authorizedViews&&!authorizedViews.includes(view))view=authorizedViews[0];
    Object.keys(map).forEach(function(name){
      var panel = document.getElementById(map[name]);
      if(panel)panel.hidden = view !== name;
    });
    if(view==='laboratorio')window.dispatchEvent(new Event('adtis:lab-opened'));
    // Each selected panel obtains a fresh authorized server projection.
    if(view==='visao'&&window.ADTIS_LIVE&&window.ADTIS_BRIDGE_STATUS==='ready')window.adtisApiReal?.refresh();
    if(view==='analises')window.adtisAtualizarAnalises?.();
    if(view==='pessoas')window.adtisAtualizarPessoas?.();
    if(view==='ranking' && window.adtisAtualizarRanking)window.adtisAtualizarRanking();
    if(view==='acompanhamento' && window.adtisAtualizarAcompanhamento)window.adtisAtualizarAcompanhamento();
    document.querySelectorAll('.adtis-navigation [data-adtis-view]').forEach(function(a){
      var active = a.dataset.adtisView === view;
      a.classList.toggle('adtis-nav-active',active);
      if(active)a.setAttribute('aria-current','page');
      else a.removeAttribute('aria-current');
    });
    if(atualizarUrl&&view){
      try{history.replaceState(null,'',hashes[view]);}catch(err){}
    }
    window.scrollTo(0,0);
    window.dispatchEvent(new CustomEvent('adtis:panel-changed',{detail:{view:view}}));
  }
  window.adtisMostrarPainel=mostrar;
  window.adtisRevalidateNavigation=function(views){
    authorizedViews=views||null;
    document.querySelectorAll('[data-method-view]').forEach(function(button){
      button.hidden=Boolean(authorizedViews&&!authorizedViews.includes(button.dataset.methodView));
    });
    document.querySelectorAll('[data-method-preview]').forEach(function(note){
      note.hidden=window.ADTIS_BRIDGE_STATUS!=='preview';
    });
    mostrar(lerRota(),false);
  };
  document.addEventListener('click',function(event){
    var methodLink=event.target.closest('[data-method-view]');
    if(methodLink){mostrar(methodLink.dataset.methodView,true);return;}
    var link = event.target.closest('.adtis-navigation [data-adtis-view]');
    if(!link)return;
    event.preventDefault();
    mostrar(link.dataset.adtisView,true);
  });
  document.addEventListener('submit',function(event){
    if(event.target.id!=='adtis-method-calc')return;
    event.preventDefault();
    var form=event.target;
    if(!form.reportValidity())return;
    var score=(form.elements.maturity.valueAsNumber*4+form.elements.alignment.valueAsNumber*4+form.elements.readiness.valueAsNumber*2)/10;
    form.querySelector('output').textContent='Nota simulada: '+score.toLocaleString('pt-BR',{maximumFractionDigits:4})+' de 100.';
  });
  document.addEventListener('input',function(event){
    var form=event.target.closest('#adtis-method-calc');
    if(form)form.querySelector('output').textContent='';
  });
  window.addEventListener('hashchange',function(){mostrar(lerRota(),false);});
  if(document.readyState==='loading'){
    document.addEventListener('DOMContentLoaded',function(){mostrar(lerRota(),false);});
  }else mostrar(lerRota(),false);
})();
