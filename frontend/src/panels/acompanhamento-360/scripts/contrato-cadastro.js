/* ADTIS 2.0 — modelo de cadastro recebido pela Central (sem avaliação DISEC). */
(function(root){
  'use strict';
  function clean(value,max){return typeof value==='string'?value.trim().replace(/[\u0000-\u001f\u007f]/g,' ').slice(0,max):'';}
  function vertical(codigo,setor){
    if(/^V[1-6]$/.test(codigo||''))return codigo;
    var value=clean(setor,100).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
    if(/^(ifa|insumos farmaceuticos ativos)$/.test(value))return 'V1';
    if(/^(reativos( de diagnostico)?|diagnostico in vitro|ivd)$/.test(value))return 'V2';
    if(/^(insumos medico-hospitalares|insumos hospitalares|dispositivos medicos)$/.test(value))return 'V3';
    if(/^(solucoes digitais|solucao digital|software em saude)$/.test(value))return 'V4';
    if(/^(inovacao social)$/.test(value))return 'V5';
    if(/^(ciencia de fronteira)$/.test(value))return 'V6';
    return 'V0'; // Setor amplo não é classificação DISEC.
  }
  function normalizar(raw){
    if(!raw || typeof raw!=='object')return null;
    var ref=clean(String(raw.ref??raw.id??''),80).replace(/[^\w-]/g,'').slice(0,60);
    var name=clean(raw.n??raw.name,120);
    if(!ref||!name)return null;
    var data=raw.dados && typeof raw.dados==='object' ? raw.dados : {};
    var date=clean(raw.dt??raw.joined,10);
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||Number.isNaN(Date.parse(date+'T12:00:00')))date=new Date().toISOString().slice(0,10);
    var sector=clean(raw.s??raw.sector,100);
    var status='Sem acompanhamento iniciado';
    return {
      id:'CAD-'+ref,name,legal:clean(data.razaoSocial??data.razao_social,130)||name,
      cnpj:clean(data.cnpj,20)||'Não informado',vertical:vertical(raw.vertical,sector),
      sectorOriginal:sector,city:clean(data.cidade??data.city,100)||'Não informada',
      rep:clean(data.responsavel??data.contato??data.contact,100)||'Não informado',
      analyst:'Não atribuído',joined:date,origin:clean(data.origem,100)||'Cadastro recebido da Central de Análises',
      completeness:null,status,evalStatus:'Não iniciada',evals:[],
      tasks:[],docs:[],meetings:[],projects:[],issues:[],notes:[],access:[0,0,0,0,0,0,0,0],
      events:[{id:'cad-'+ref,date,title:'Cadastro recebido da Central de Análises',type:'Cadastro',detail:'Empresa aguardando atribuição e início do acompanhamento.',source:'Central de Análises',author:'Sistema ADTIS',status:'Registrado'}],
      evidenceRecords:[],messages:[],auditTrail:[],statusHistory:[],analystHistory:[],plans:[],_adtisExternal:true
    };
  }
  function mesclar(atuais,recebidos){
    var result=Array.isArray(atuais)?atuais.slice():[];
    var seen=new Set(result.map(x=>x&&x.id));
    (Array.isArray(recebidos)?recebidos:[]).slice(0,200).forEach(function(item){
      var record=normalizar(item);
      if(record&&!seen.has(record.id)){seen.add(record.id);result.push(record);}
    });
    return result;
  }
  root.ADTIS_AcompanhamentoModel=Object.freeze({normalizar,mesclar,vertical});
})(window);
