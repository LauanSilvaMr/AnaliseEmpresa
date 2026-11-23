(function(){
  var cache=null;
  function frameRanking(){return document.getElementById('adtis-ranking-frame')}
  function frameAnalises(){return document.getElementById('adtis-analises-frame')}
  function frameAcompanhamento(){return document.getElementById('adtis-acompanhamento-frame')}
  function enviarAcompanhamento(){var f=frameAcompanhamento();if(cache&&f&&f.contentWindow)f.contentWindow.postMessage({tipo:'adtis:acompanhamento-startups',items:cache},'*')}
  function atualizar(){var f=frameAnalises();if(f && f.contentWindow)f.contentWindow.postMessage({tipo:'adtis:ranking-consultar'},'*')}
  window.adtisAtualizarRanking=atualizar;
  window.adtisAtualizarAcompanhamento=function(){enviarAcompanhamento();atualizar()};
  window.addEventListener('message',function(e){
    var r=frameRanking(),a=frameAnalises(),ac=frameAcompanhamento();if(!r||!a)return;
    if(ac&&e.source===ac.contentWindow&&e.data&&e.data.tipo==='adtis:acompanhamento-pronto'){enviarAcompanhamento();atualizar();return;}
    if(e.source===r.contentWindow && e.data && e.data.tipo==='adtis:ranking-pronto'){
      if(cache)r.contentWindow.postMessage({tipo:'adtis:ranking-startups',items:cache},'*');
      atualizar();return;
    }
    if(e.source===a.contentWindow && e.data && e.data.tipo==='adtis:ranking-startups' && Array.isArray(e.data.items)){
      cache=e.data.items;
      if(r.contentWindow)r.contentWindow.postMessage({tipo:'adtis:ranking-startups',items:cache},'*');
      enviarAcompanhamento();
    }
    if(e.source===a.contentWindow && e.data && e.data.tipo==='adtis:resultado-cadastro' && e.data.ok){
      atualizar();
    }
  });
  document.addEventListener('load',function(e){if(e.target && e.target.id==='adtis-ranking-frame')atualizar()},true);
})();
