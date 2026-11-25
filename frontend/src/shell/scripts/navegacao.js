/* Navegação entre as cinco interfaces, preservando o layout existente. */
(function(){
  var map = {visao:'visao-geral', analises:'central-analise', pessoas:'gestao-de-pessoas', ranking:'ranking-geral', acompanhamento:'acompanhamento-empresarial'};
  var hashes = {visao:'#visao-geral', analises:'#central-analise', pessoas:'#gestao-de-pessoas', ranking:'#ranking-geral', acompanhamento:'#acompanhamento-empresarial'};
  // Wait for the authenticated bridge or the explicitly identified static preview.
  var authorizedViews = [];
  function lerRota(){
    if(window.location.hash===hashes.analises)return 'analises';
    if(window.location.hash===hashes.pessoas)return 'pessoas';
    if(window.location.hash===hashes.ranking)return 'ranking';
    if(window.location.hash===hashes.acompanhamento)return 'acompanhamento';
    return 'visao';
  }
  function mostrar(v, atualizarUrl){
    var view = map[v] ? v : 'visao';
    if(authorizedViews&&!authorizedViews.includes(view))view=authorizedViews[0];
    Object.keys(map).forEach(function(name){
      var panel = document.getElementById(map[name]);
      if(panel)panel.hidden = view !== name;
    });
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
  }
  window.adtisMostrarPainel=mostrar;
  window.adtisRevalidateNavigation=function(views){
    authorizedViews=views||null;
    mostrar(lerRota(),false);
  };
  document.addEventListener('click',function(event){
    var link = event.target.closest('.adtis-navigation [data-adtis-view]');
    if(!link)return;
    event.preventDefault();
    mostrar(link.dataset.adtisView,true);
  });
  window.addEventListener('hashchange',function(){mostrar(lerRota(),false);});
  if(document.readyState==='loading'){
    document.addEventListener('DOMContentLoaded',function(){mostrar(lerRota(),false);});
  }else mostrar(lerRota(),false);
})();
