/* Ponte demonstrativa do Acompanhamento 360° com a Central de Análises.
   Somente recebimento e armazenamento local. NÃO atribui notas ou permissões. */
(function(){
  'use strict';
  var model=window.ADTIS_AcompanhamentoModel;
  if(!model || typeof companies==='undefined')return;
  function sync(items){if(window.ADTIS_LIVE)return;
    if(!Array.isArray(items))return;
    var before=companies.length;
    var newer=model.mesclar(companies,items);
    if(newer.length===before)return;
    companies=normalizeRecords(newer);
    if(companies.some(function(c){return c.vertical==='V0'})){
      VERTICALS.V0=['A classificar','Setor ainda sem classificação nas verticais DISEC.'];
    }
    save();
    if(state.view==='detail'&&company(state.selectedId))renderDetail();
    else renderGeneral();
    toast((newer.length-before)+' novo(s) cadastro(s) recebido(s), sem avaliação DISEC publicada.');
  }
  window.addEventListener('message',function(event){
    if(event.source!==window.parent || !event.data || typeof event.data!=='object')return;
    if(location.origin!=='null' && event.origin!==location.origin)return;
    if(event.data.tipo==='adtis:acompanhamento-startups')sync(event.data.items);
    if(event.data.tipo==='adtis:acompanhamento-abrir' && typeof event.data.ref==='string'){
      var id='CAD-'+event.data.ref.replace(/[^\w-]/g,'').slice(0,60);
      if(company(id))openCompany(id);
    }
  });
  try{
    var saved=JSON.parse(localStorage.getItem('adtis2_startups_cadastradas_v1')||'[]');
    if(Array.isArray(saved))sync(saved);
  }catch(_e){}
  if(window.parent!==window)window.parent.postMessage({tipo:'adtis:acompanhamento-pronto'},'*');
})();
