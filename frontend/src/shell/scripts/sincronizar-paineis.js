/* Synchronize operational views through their authorized API; preview messages stay isolated. */
(function(){
  var cache=null, refreshTimer=null, sources=new Set();
  function frameRanking(){return document.getElementById('adtis-ranking-frame')}
  function frameAnalises(){return document.getElementById('adtis-analises-frame')}
  function frameAcompanhamento(){return document.getElementById('adtis-acompanhamento-frame')}
  function framePessoas(){return document.getElementById('adtis-superadmin-frame')}
  function preview(){return !window.ADTIS_LIVE&&window.ADTIS_BRIDGE_STATUS==='preview'}
  function refresh(frame){
    if(!frame)return;
    try{
      var child=frame.contentWindow;
      if(child&&child.ADTIS_LIVE&&child.ADTIS_BRIDGE_STATUS==='ready')child.adtisApiReal?.refresh();
    }catch(err){/* A detached or foreign frame is not an authorized data source. */}
  }
  function scheduleInvalidation(source){
    if(!window.ADTIS_LIVE)return;
    sources.add(source);
    if(refreshTimer!==null)return;
    refreshTimer=setTimeout(function(){
      refreshTimer=null;var batch=sources;sources=new Set();
      if(!window.ADTIS_LIVE)return;
      // All records are retrieved from the server; no data is sent between panels.
      if(!batch.has(window)||batch.size>1)window.adtisApiReal?.refresh();
      [frameRanking(),frameAnalises(),frameAcompanhamento(),framePessoas()].forEach(function(frame){
        if(frame&&(!batch.has(frame.contentWindow)||batch.size>1))refresh(frame);
      });
    },100);
  }
  window.adtisInvalidatePanels=scheduleInvalidation;
  function send(frame,message){if(preview()&&frame?.contentWindow)frame.contentWindow.postMessage(message,window.location.origin)}
  function enviarAcompanhamento(){if(cache)send(frameAcompanhamento(),{tipo:'adtis:acompanhamento-startups',items:cache})}
  function atualizar(){send(frameAnalises(),{tipo:'adtis:ranking-consultar'})}
  window.adtisAtualizarRanking=function(){if(preview())atualizar();else refresh(frameRanking())};
  window.adtisAtualizarAcompanhamento=function(){if(preview()){enviarAcompanhamento();atualizar()}else refresh(frameAcompanhamento())};
  window.adtisAtualizarPessoas=function(){refresh(framePessoas())};
  window.adtisAtualizarAnalises=function(){refresh(frameAnalises())};
  window.addEventListener('message',function(e){
    if(e.origin!==window.location.origin)return;
    var r=frameRanking(),a=frameAnalises(),ac=frameAcompanhamento(),p=framePessoas();
    if(e.data?.tipo==='adtis:records-changed'&&window.ADTIS_LIVE){
      if([r,a,ac,p].some(function(frame){return frame&&e.source===frame.contentWindow&&frame.contentWindow.ADTIS_LIVE===true;}))scheduleInvalidation(e.source);
      return;
    }
    if(!preview()||!r||!a)return;
    if(ac&&e.source===ac.contentWindow&&e.data?.tipo==='adtis:acompanhamento-pronto'){enviarAcompanhamento();atualizar();return}
    if(e.source===r.contentWindow&&e.data?.tipo==='adtis:ranking-pronto'){
      if(cache)send(r,{tipo:'adtis:ranking-startups',items:cache});
      atualizar();return;
    }
    if(e.source===a.contentWindow&&e.data?.tipo==='adtis:ranking-startups'&&Array.isArray(e.data.items)){
      cache=e.data.items;send(r,{tipo:'adtis:ranking-startups',items:cache});enviarAcompanhamento();
    }
    if(e.source===a.contentWindow&&e.data?.tipo==='adtis:resultado-cadastro'&&e.data.ok)atualizar();
  });
  document.addEventListener('load',function(e){if(e.target&&e.target.id==='adtis-ranking-frame'&&preview())atualizar()},true);
})();
