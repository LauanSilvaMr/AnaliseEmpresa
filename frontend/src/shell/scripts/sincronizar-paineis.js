/* Synchronize operational views through their authorized API; preview messages stay isolated. */
(function(){
  var cache=null, refreshTimer=null, sources=new Set();
  function frameRanking(){return document.getElementById('adtis-ranking-frame')}
  function frameAnalises(){return document.getElementById('adtis-analises-frame')}
  function framePessoas(){return document.getElementById('adtis-superadmin-frame')}
  function preview(){return !window.ADTIS_LIVE&&window.ADTIS_BRIDGE_STATUS==='preview'}
  function refresh(frame){
    if(!frame)return;
    try{
      var child=frame.contentWindow;
      if(child&&child.ADTIS_LIVE&&['ready','loading'].includes(child.ADTIS_BRIDGE_STATUS))child.adtisApiReal?.refresh();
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
      window.adtisApiReal?.refresh();
      [frameRanking(),frameAnalises(),framePessoas()].forEach(function(frame){
        if(frame&&(!batch.has(frame.contentWindow)||batch.size>1))refresh(frame);
      });
    },100);
  }
  window.adtisInvalidatePanels=scheduleInvalidation;
  var domainSource=null, pendingDomains=new Set(), domainTimer=null, domainConnected=false;
  function queueDomains(domains){
    domains.forEach(function(d){pendingDomains.add(d);});
    if(domainTimer===null)domainTimer=setTimeout(flushDomainInvalidation,250);
  }
  function recoverDomains(){
    queueDomains(['overview','analyses','ranking','people','portfolio','child','methodology']);
  }
  function flushDomainInvalidation(){
    domainTimer=null;
    var batch=Array.from(pendingDomains);
    pendingDomains.clear();
    if(!window.ADTIS_LIVE||batch.length===0)return;
    var has=function(d){return batch.indexOf(d)>=0;};
    if(has('overview'))window.adtisApiReal?.refresh();
    if(has('analyses'))refresh(frameAnalises());
    if(has('people'))refresh(framePessoas());
    if(has('ranking'))refresh(frameRanking());
    var modFrame=document.getElementById('adtis-module-frame');
    if(modFrame&&modFrame.contentWindow){
      try{modFrame.contentWindow.postMessage({type:'adtis:domain-invalidated',domains:batch},window.location.origin);}catch(_e){}
    }
    try{
      window.dispatchEvent(new CustomEvent('adtis:domain-invalidated',{detail:{domains:batch}}));
    }catch(_err){}
  }
  function connectDomainStream(){
    if(domainSource||!window.ADTIS_LIVE||typeof EventSource!=='function')return;
    try{
      var slot=typeof sessionStorage!=='undefined'?sessionStorage.getItem('adtis-account-tab-v1'):null;
      var suffix=(slot&&/^(legacy|[a-f0-9]{32})$/.test(slot))?('?account='+encodeURIComponent(slot)):'';
      domainSource=new EventSource('/api/events/stream'+suffix);
      domainSource.addEventListener('connected',function(){
        if(domainConnected)recoverDomains();
        domainConnected=true;
      });
      domainSource.addEventListener('domain_invalidation',function(ev){
        try{
          var data=JSON.parse(ev.data||'{}');
          if(!Array.isArray(data.domains))return;
          queueDomains(data.domains);
        }catch(_err){}
      });
    }catch(_err){}
  }
  if(document.readyState==='loading'){
    document.addEventListener('DOMContentLoaded',connectDomainStream);
  }else{
    connectDomainStream();
  }
  window.addEventListener('adtis:session-ready',connectDomainStream);
  document.addEventListener('visibilitychange',function(){
    if(document.visibilityState==='visible'&&window.ADTIS_LIVE)recoverDomains();
  });
  window.addEventListener('pagehide',function(){
    domainSource?.close();
    domainSource=null;
    if(domainTimer!==null)clearTimeout(domainTimer);
    domainTimer=null;
    pendingDomains.clear();
  });
  window.addEventListener('pageshow',connectDomainStream);
  function send(frame,message){if(preview()&&frame?.contentWindow)frame.contentWindow.postMessage(message,window.location.origin)}
  function atualizar(){send(frameAnalises(),{tipo:'adtis:ranking-consultar'})}
  window.adtisAtualizarRanking=function(){if(preview())atualizar();else refresh(frameRanking())};
  window.adtisAtualizarPessoas=function(){refresh(framePessoas())};
  window.adtisAtualizarAnalises=function(){refresh(frameAnalises())};
  window.addEventListener('message',function(e){
    if(e.origin!==window.location.origin)return;
    var r=frameRanking(),a=frameAnalises(),p=framePessoas();
    if(e.data?.tipo==='adtis:records-changed'&&window.ADTIS_LIVE){
      if([r,a,p].some(function(frame){return frame&&e.source===frame.contentWindow&&frame.contentWindow.ADTIS_LIVE===true;}))scheduleInvalidation(e.source);
      return;
    }
    if(!preview()||!r||!a)return;
    if(e.source===r.contentWindow&&e.data?.tipo==='adtis:ranking-pronto'){
      if(cache)send(r,{tipo:'adtis:ranking-startups',items:cache});
      atualizar();return;
    }
    if(e.source===a.contentWindow&&e.data?.tipo==='adtis:ranking-startups'&&Array.isArray(e.data.items)){
      cache=e.data.items;send(r,{tipo:'adtis:ranking-startups',items:cache});
    }
    if(e.source===a.contentWindow&&e.data?.tipo==='adtis:resultado-cadastro'&&e.data.ok)atualizar();
  });
  document.addEventListener('load',function(e){if(e.target&&e.target.id==='adtis-ranking-frame'&&preview())atualizar()},true);
})();
