/* Navegação entre as cinco interfaces, preservando o layout existente. */
(function(){
  var map = {visao:'visao-geral', analises:'central-analise', pessoas:'gestao-de-pessoas', ranking:'ranking-geral', acompanhamento:'acompanhamento-empresarial'};
  var hashes = {visao:'#visao-geral', analises:'#central-analise', pessoas:'#gestao-de-pessoas', ranking:'#ranking-geral', acompanhamento:'#acompanhamento-empresarial'};
  function lerRota(){
    if(window.location.hash===hashes.analises)return 'analises';
    if(window.location.hash===hashes.pessoas)return 'pessoas';
    if(window.location.hash===hashes.ranking)return 'ranking';
    if(window.location.hash===hashes.acompanhamento)return 'acompanhamento';
    return 'visao';
  }
  function mostrar(v, atualizarUrl){
    var view = map[v] ? v : 'visao';
    var workspace = document.getElementById('adtis-workspace');
    var geral = document.getElementById(map.visao);
    var central = document.getElementById(map.analises);
    var pessoas = document.getElementById(map.pessoas);
    var ranking = document.getElementById(map.ranking);
    var acompanhamento = document.getElementById(map.acompanhamento);
    if(!workspace || !geral || !central || !pessoas || !ranking || !acompanhamento)return;
    geral.hidden = view !== 'visao';
    central.hidden = view !== 'analises';
    pessoas.hidden = view !== 'pessoas';
    ranking.hidden = view !== 'ranking';
    acompanhamento.hidden = view !== 'acompanhamento';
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
    if(atualizarUrl){
      try{history.replaceState(null,'',hashes[view]);}catch(err){}
    }
    window.scrollTo(0,0);
  }
  window.adtisMostrarPainel=mostrar;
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
