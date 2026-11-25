/* ============================================================================
   TELA "VISÃO GERAL" — pronta para ser encaixada em outro sistema.
   1) DADOS ENTRAM por: props.dados | window.DISEC_DADOS | window.DISEC.setDados(d) | postMessage {tipo:'disec:dados',dados}
      (formato único: ver contrato-de-dados.json). Sem dados, usa a AMOSTRA abaixo.
   2) REGRAS de "Onde agir primeiro" entram por props.regras | dados.configuracao.regras | setRegras | postMessage.
   3) AÇÕES SAEM por props.onAcao | evento window 'disec:acao' | postMessage ao window.parent.
      MUDANÇAS DE REGRA saem por props.onRegrasChange | evento 'disec:regras' (o sistema salva e devolve em configuracao).
   4) A análise de "Onde agir primeiro" é a função pura MOTOR.analisarOndeAgir (mesmo código de onde-agir.js).
   ============================================================================ */
const MOTOR=(function () {
  'use strict';
  var VERSAO = '1.0';
  // Limites padrão. O sistema hospedeiro pode sobrescrever qualquer campo (veja `regras`).
  var REGRAS_PADRAO = {
    aprovacaoPendente: { ativa: true, horas: 24 },
    gargaloEtapa:      { ativa: true, fator: 2 },
    dimensaoFraca:     { ativa: true, tolerancia: 0 }
  };
  function mesclar() {
    var out = {};
    for (var i = 0; i < arguments.length; i++) {
      var o = arguments[i]; if (!o) continue;
      Object.keys(o).forEach(function (k) {
        if (o[k] && typeof o[k] === 'object' && !Array.isArray(o[k])) out[k] = Object.assign({}, out[k], o[k]);
        else out[k] = o[k];
      });
    }
    return out;
  }
  function lista(a) { return a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' e ' + a[a.length - 1]; }
  function dec(n) { return String(n).replace('.', ','); }

  /**
   * analisarOndeAgir(dados, regras, estado, agora) -> Acao[]
   * Função PURA: não lê DOM, não faz rede, não guarda estado. Pode rodar no navegador, em Node ou ser
   * portada para SQL/serviço. Devolve as ações já ordenadas por prioridade (1 = mais urgente).
   *  dados:  { meta, avaliacoesPendentes[{id,startup,concluidaEm}], etapas[{id,nome,diasMedios}], dimensoes[{id,nome,valor}] }
   *  regras: parcial de REGRAS_PADRAO (o que faltar usa o padrão)
   *  estado: { resolvidas: [idsDeAvaliacao], dispensadas: [idsDeAcao] }
   *  agora:  Date | ms (opcional; útil para testes)
   */
  function analisarOndeAgir(dados, regras, estado, agora) {
    dados = dados || {}; estado = estado || {};
    var R = mesclar(REGRAS_PADRAO, regras);
    var t = agora instanceof Date ? agora.getTime() : (typeof agora === 'number' ? agora : Date.now());
    var resolvidas = estado.resolvidas || [], dispensadas = estado.dispensadas || [];
    var meta = typeof dados.meta === 'number' ? dados.meta : 70, acoes = [];
    var livre = function (id) { return dispensadas.indexOf(id) < 0; };

    // 1) Aprovação pendente: concluída há mais de X horas sem decisão do administrador.
    if (R.aprovacaoPendente.ativa && livre('aprovacaoPendente')) {
      var pend = (dados.avaliacoesPendentes || [])
        .filter(function (a) { return resolvidas.indexOf(a.id) < 0; })
        .map(function (a) { return { id: a.id, startup: a.startup, horas: (t - Date.parse(a.concluidaEm)) / 36e5 }; })
        .filter(function (a) { return a.horas >= R.aprovacaoPendente.horas; })
        .sort(function (x, y) { return y.horas - x.horas; });
      if (pend.length) {
        var n = pend.length;
        acoes.push({
          id: 'aprovacaoPendente', tipo: 'aprovacaoPendente', prioridade: 1, severidade: 'alta', etiqueta: 'Alta prioridade',
          titulo: 'Aprovar ' + n + (n > 1 ? ' avaliações pendentes' : ' avaliação pendente'),
          texto: 'Concluídas e aguardando a decisão do administrador.',
          regra: 'Regra: concluída há mais de ' + R.aprovacaoPendente.horas + ' h sem aprovação.',
          detalhes: pend.map(function (a) { return { rotulo: a.startup, valor: Math.round(a.horas) + ' h aguardando', percentual: Math.min(100, Math.round(a.horas / 72 * 100)), destaque: true }; }),
          acao: { tipo: 'aprovar', rotulo: 'Aprovar agora', alvos: pend.map(function (a) { return a.id; }) }
        });
      }
    }

    // 2) Gargalo de etapa: tempo médio acima de `fator` vezes a média das demais etapas.
    var et = dados.etapas || [];
    if (R.gargaloEtapa.ativa && livre('gargaloEtapa') && et.length > 1) {
      var g = null, max = Math.max.apply(null, et.map(function (e) { return e.diasMedios; }));
      et.forEach(function (e) {
        var o = et.filter(function (x) { return x !== e; });
        var m = o.reduce(function (s, x) { return s + x.diasMedios; }, 0) / o.length;
        if (m > 0 && e.diasMedios > R.gargaloEtapa.fator * m && (!g || e.diasMedios > g.e.diasMedios)) g = { e: e, m: m };
      });
      if (g) acoes.push({
        id: 'gargaloEtapa', tipo: 'gargaloEtapa', prioridade: 2, severidade: 'media', etiqueta: 'Gargalo',
        titulo: 'Reduzir o tempo de ' + g.e.nome,
        texto: 'Leva ' + g.e.diasMedios + ' dias, ' + dec((g.e.diasMedios / g.m).toFixed(1)) + '× a média das outras etapas.',
        regra: 'Regra: etapa acima de ' + dec(R.gargaloEtapa.fator) + '× o tempo das demais.',
        detalhes: et.map(function (e) { return { rotulo: e.nome, valor: e.diasMedios + ' dias', percentual: Math.round(e.diasMedios / max * 100), destaque: e === g.e }; }),
        acao: { tipo: 'detalhar', rotulo: 'Ver etapas', alvos: [g.e.id] }
      });
    }

    // 3) Dimensão fraca: média da dimensão abaixo de (meta − tolerância).
    if (R.dimensaoFraca.ativa && livre('dimensaoFraca')) {
      var dw = (dados.dimensoes || []).filter(function (d) { return d.valor < meta - R.dimensaoFraca.tolerancia; })
        .sort(function (a, b) { return a.valor - b.valor; });
      if (dw.length) {
        var gaps = dw.map(function (d) { return String(meta - d.valor); });
        acoes.push({
          id: 'dimensaoFraca', tipo: 'dimensaoFraca', prioridade: 3, severidade: 'baixa', etiqueta: 'Atenção',
          titulo: 'Reforçar ' + lista(dw.map(function (d) { return d.nome; })),
          texto: lista(gaps) + (gaps.length === 1 && gaps[0] === '1' ? ' ponto' : ' pontos') + ' abaixo da meta de ' + meta + '.',
          regra: 'Regra: dimensão com índice abaixo da meta' + (R.dimensaoFraca.tolerancia ? ' menos ' + R.dimensaoFraca.tolerancia + ' pts de tolerância' : '') + '.',
          detalhes: dw.map(function (d) { return { rotulo: d.nome, valor: d.valor + ' · −' + (meta - d.valor), percentual: d.valor, destaque: true }; }),
          acao: { tipo: 'filtrarStartups', rotulo: 'Ver dimensões', alvos: dw.map(function (d) { return d.id; }) }
        });
      }
    }
    return acoes.sort(function (a, b) { return a.prioridade - b.prioridade; });
  }
  return { versao: VERSAO, REGRAS_PADRAO: REGRAS_PADRAO, mesclar: mesclar, analisarOndeAgir: analisarOndeAgir };
})();
const T0=Date.now();
const AMOSTRA={"versao":"1.0","meta":70,"indicadores":{"startups":{"valor":24,"variacao":3},"emAnalise":6,"publicadas":18,"metaPublicadas":20,"indiceMedio":{"valor":68,"variacao":4}},"serie":[{"mes":"2025-11","media":42,"p25":34,"p75":51,"anterior":35},{"mes":"2025-12","media":44,"p25":36,"p75":53,"anterior":37},{"mes":"2026-01","media":46,"p25":38,"p75":55,"anterior":39},{"mes":"2026-02","media":48,"p25":40,"p75":57,"anterior":41},{"mes":"2026-03","media":50,"p25":42,"p75":59,"anterior":43},{"mes":"2026-04","media":52,"p25":44,"p75":61,"anterior":45},{"mes":"2026-05","media":54,"p25":46,"p75":63,"anterior":48},{"mes":"2026-06","media":58,"p25":50,"p75":67,"anterior":50},{"mes":"2026-07","media":61,"p25":53,"p75":70,"anterior":53},{"mes":"2026-08","media":63,"p25":56,"p75":72,"anterior":55},{"mes":"2026-09","media":66,"p25":58,"p75":74,"anterior":57},{"mes":"2026-10","media":68,"p25":60,"p75":77,"anterior":60}],"trilhas":[{"id":"converter","nome":"Converter","cor":"#14574b"},{"id":"desenvolver","nome":"Desenvolver","cor":"#2f9b83"},{"id":"conectar","nome":"Conectar","cor":"#8fdcc6"},{"id":"nutrir","nome":"Nutrir","cor":"#e0a63f"}],"trilhaSerie":[{"mes":"2025-11","valores":{"converter":0,"desenvolver":1,"conectar":0,"nutrir":0}},{"mes":"2025-12","valores":{"converter":0,"desenvolver":1,"conectar":1,"nutrir":0}},{"mes":"2026-01","valores":{"converter":1,"desenvolver":1,"conectar":1,"nutrir":0}},{"mes":"2026-02","valores":{"converter":1,"desenvolver":2,"conectar":1,"nutrir":0}},{"mes":"2026-03","valores":{"converter":1,"desenvolver":2,"conectar":1,"nutrir":0}},{"mes":"2026-04","valores":{"converter":1,"desenvolver":2,"conectar":1,"nutrir":0}},{"mes":"2026-05","valores":{"converter":1,"desenvolver":2,"conectar":1,"nutrir":0}},{"mes":"2026-06","valores":{"converter":2,"desenvolver":3,"conectar":1,"nutrir":1}},{"mes":"2026-07","valores":{"converter":3,"desenvolver":4,"conectar":2,"nutrir":1}},{"mes":"2026-08","valores":{"converter":4,"desenvolver":5,"conectar":3,"nutrir":1}},{"mes":"2026-09","valores":{"converter":4,"desenvolver":6,"conectar":4,"nutrir":2}},{"mes":"2026-10","valores":{"converter":5,"desenvolver":7,"conectar":4,"nutrir":2}}],"dimensoes":[{"id":"tecnologia","nome":"Tecnologia","valor":76,"anterior":71},{"id":"mercado","nome":"Mercado","valor":70,"anterior":67},{"id":"equipe","nome":"Equipe","valor":72,"anterior":68},{"id":"governanca","nome":"Governança","valor":64,"anterior":63},{"id":"financas","nome":"Finanças","valor":58,"anterior":60}],"etapas":[{"id":"triagem","nome":"Triagem","diasMedios":3},{"id":"auditoria","nome":"Auditoria","diasMedios":9},{"id":"revisao","nome":"Revisão humana","diasMedios":4}],"avaliacoesPendentes":[{"id":"av-101","startup":"Tramas","_h":52},{"id":"av-102","startup":"Pulsar Edu","_h":30}],"ranking":[{"startupId":"s-01","nome":"Aurora Agro","indice":86,"variacao6m":9,"trilhaId":"converter"},{"startupId":"s-02","nome":"Verde Cidade","indice":82,"variacao6m":7,"trilhaId":"desenvolver"},{"startupId":"s-03","nome":"Nexo Saúde","indice":79,"variacao6m":11,"trilhaId":"conectar"},{"startupId":"s-04","nome":"Pulsar Edu","indice":75,"variacao6m":4,"trilhaId":"desenvolver"},{"startupId":"s-05","nome":"Tramas","indice":71,"variacao6m":-2,"trilhaId":"nutrir"}],"atividades":[{"titulo":"Aurora Agro publicada no ranking","detalhe":"Índice 86 · trilha Converter","quando":"há 2 h","tipo":"ok"},{"titulo":"Tramas aguarda aprovação do administrador","detalhe":"Revisão humana concluída","quando":"ontem","tipo":"alerta"},{"titulo":"Auditoria iniciada: Nexo Saúde","detalhe":"Análise de evidências em curso","quando":"há 2 dias","tipo":"ok"},{"titulo":"Nova startup cadastrada: Pulsar Edu","detalhe":"Triagem cadastral pendente","quando":"há 3 dias","tipo":"ok"},{"titulo":"Verde Cidade avançou para Revisão humana","detalhe":"Auditoria concluída em 8 dias","quando":"há 4 dias","tipo":"ok"}],"configuracao":{"regras":{},"dispensadas":[]}};
const amostra=()=>Object.assign({},AMOSTRA,{avaliacoesPendentes:AMOSTRA.avaliacoesPendentes.map(p=>({id:p.id,startup:p.startup,concluidaEm:new Date(T0-p._h*36e5).toISOString()}))});
const MES=['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
const mesNome=(s)=>MES[parseInt(String(s).slice(5,7),10)-1]||String(s);
const num=(v)=>typeof v==='number';
const fmt=(n)=>(n>0?'+':n<0?'−':'')+Math.abs(n)+' pts';
const seta=(n)=>(n>=0?'↑ ':'↓ ')+Math.abs(n);
const sm=(p)=>p.map((q,i)=>{if(!i)return 'M'+q[0].toFixed(1)+' '+q[1].toFixed(1);const a=p[i-1],d=(q[0]-a[0])/2;return 'C'+(a[0]+d).toFixed(1)+' '+a[1].toFixed(1)+' '+(q[0]-d).toFixed(1)+' '+q[1].toFixed(1)+' '+q[0].toFixed(1)+' '+q[1].toFixed(1);}).join('');
const VAZIO={period:'6m',compare:true,hover:-1,resolvidas:[],dispensadas:[],aberto:'',regrasAbertas:false,regras:null,msg:''};

function publicationWindow(rows, period, today=new Date()){
 const ordinal=month=>(Number(month.slice(0,4))*12)+Number(month.slice(5,7));
 const month=new Intl.DateTimeFormat('sv-SE',{year:'numeric',month:'2-digit',timeZone:'America/Fortaleza'}).format(today);
 const current=ordinal(month);
 const byMonth=new Map(rows.map(row=>[ordinal(row.mes),row]));
 return rows.filter(row=>{const index=ordinal(row.mes);return index>current-period&&index<=current;})
  .map(row=>({...row,anterior:byMonth.get(ordinal(row.mes)-period)?.media??null}));
}
class Component extends DCLogic {
componentDidMount(){
  this._msg=(e)=>{const d=e&&e.data;if(!d||typeof d!=='object')return;if(d.tipo==='disec:dados')this.setState({dadosHost:d.dados});if(d.tipo==='disec:regras')this.setState({regrasHost:d.regras});};
  window.addEventListener('message',this._msg);
  window.DISEC=window.DISEC||{};
  window.DISEC.setDados=(d)=>this.setState({dadosHost:d});
  window.DISEC.setRegras=(r)=>this.setState({regrasHost:r});
  requestAnimationFrame(()=>window.dispatchEvent(new Event('adtis:shell-mounted')));
}
componentWillUnmount(){window.removeEventListener('message',this._msg);}
emitir(tipo,detalhe){
  try{
    const cb=tipo==='acao'?this.props.onAcao:this.props.onRegrasChange;
    if(typeof cb==='function')cb(detalhe);
    window.dispatchEvent(new CustomEvent('disec:'+tipo,{detail:detalhe}));
    if(window.parent&&window.parent!==window)window.parent.postMessage({tipo:'disec:'+tipo,detalhe},'*');
  }catch(e){}
}
renderVals(){
const S=Object.assign({},VAZIO,{dadosHost:null,regrasHost:null},this.state||{});
const set=(o)=>this.setState(o);
const real=typeof window!=='undefined'&&window.ADTIS_LIVE===true;
const dados=this.props.dados||S.dadosHost||(typeof window!=='undefined'&&window.DISEC_DADOS)||amostra();
const meta=num(dados.meta)?dados.meta:70;
const R=MOTOR.mesclar(MOTOR.REGRAS_PADRAO,dados.configuracao&&dados.configuracao.regras,this.props.regras,S.regrasHost,S.regras);
const disp=Array.from(new Set(((dados.configuracao&&dados.configuracao.dispensadas)||[]).concat(S.dispensadas)));

// ---------- período + evolução
const per=S.period==='3m'?3:S.period==='12m'?12:6;
const sl=real?publicationWindow(dados.serie||[],per):(dados.serie||[]).slice(-per), N=sl.length||1;
const all=[meta].concat(sl.map(p=>p.media),sl.map(p=>p.p25),sl.map(p=>p.p75),sl.map(p=>p.anterior)).filter(num);
const lo=Math.floor((Math.min.apply(null,all)-4)/10)*10, hi=Math.ceil((Math.max.apply(null,all)+4)/10)*10;
const Yp=(v)=>(hi-v)/(hi-lo), X=(i)=>(i+.5)/N*1000;
const P=(f)=>sl.map((p,i)=>[X(i),Yp(f(p))*300]);
const bot=P(p=>p.p25).reverse();
const line=sm(P(p=>p.media));
const band=!sl.length?'':sm(P(p=>p.p75))+(bot.length?'L'+bot[0][0].toFixed(1)+' '+bot[0][1].toFixed(1)+sm(bot).replace(/^M[^C]*/,''):'')+'Z';
const area=!sl.length?'':line+'L'+X(N-1).toFixed(1)+' 300L'+X(0).toFixed(1)+' 300Z';
const H=S.hover, last=N-1, hv=H>=0&&H<N?H:0, fx=(hv+.5)/N;
const grid=[];for(let v=lo;v<=hi;v+=10)grid.push({v,top:(Yp(v)*100).toFixed(2)});
const first=sl.length?sl[0].media:0, lastM=sl.length?sl[last].media:0, lastA=sl.length&&num(sl[last].anterior)?sl[last].anterior:lastM;
const periods=[{k:'3m',l:'3 meses'},{k:'6m',l:'6 meses'},{k:'12m',l:'12 meses'}].map(o=>{const on=S.period===o.k;return {l:o.l,on,fw:on?700:600,bg:on?'#fff':'transparent',fg:on?'#0d2925':'#4a625d',sh:on?'0 1px 3px rgba(13,41,37,.12)':'none',click:()=>set({period:o.k,hover:-1})};});
const pts=sl.map((p,i)=>{const big=H===i||(H<0&&i===last);return {x:((i+.5)/N*100).toFixed(2),y:(Yp(p.media)*100).toFixed(2),v:p.media,size:big?15:10,m:big?-7.5:-5,bg:big?'#7fd4bd':'#0e3a34',glow:big?'0 0 0 6px rgba(127,212,189,.25)':'none',lop:big?1:0};});
const cols=sl.map((p,i)=>({left:(i/N*100).toFixed(2),w:(100/N).toFixed(2),bg:H===i?'rgba(255,255,255,.07)':'transparent',label:mesNome(p.mes)+' '+p.mes.slice(0,4)+', média '+p.media+(num(p.anterior)?', período anterior '+p.anterior:''),enter:()=>set({hover:i}),leave:()=>set({hover:-1})}));
const hp=sl[hv]||{};
const tip={show:H>=0&&H<sl.length,left:(fx*100).toFixed(2),tx:fx>.7?'-105%':fx<.3?'5%':'-50%',mes:mesNome(hp.mes),media:hp.media,gap:fmt((hp.media||0)-meta)+' da meta',faixa:hp.p25+' a '+hp.p75,ant:num(hp.anterior)?hp.anterior:'—'};
const ev={nLabel:sl.length+(sl.length===1?' mês':' meses'),meta,line,band,area,ant:sl.length&&sl.every(p=>num(p.anterior))?sm(P(p=>p.anterior)):'',grid,metaTop:(Yp(meta)*100).toFixed(2),antOp:S.compare&&sl.length&&sl.every(p=>num(p.anterior))?1:0,growth:sl.length>1?fmt(lastM-first):'—',gapTxt:sl.length?fmt(lastM-meta):'—',gapColor:lastM<meta?'#f2c071':'#8fe3cc',growthColor:'#8fe3cc',vs:sl.length&&num(sl[last].anterior)?fmt(lastM-lastA):'—'};

// ---------- trilhas
const trl=dados.trilhas||[], ts=(dados.trilhaSerie||[]).slice(-per);
const tot=(p)=>trl.reduce((s,t)=>s+((p.valores||{})[t.id]||0),0);
const axis=Math.max(5,Math.ceil(Math.max.apply(null,ts.map(tot).concat([1]))/5)*5);
const tcols=ts.map(p=>({mes:mesNome(p.mes),total:tot(p),h:(tot(p)/axis*100).toFixed(1),tip:mesNome(p.mes)+' · total '+tot(p)+' · '+trl.map(t=>t.nome+' '+((p.valores||{})[t.id]||0)).join(' · '),segs:trl.filter(t=>((p.valores||{})[t.id]||0)>0).map(t=>({n:p.valores[t.id],cor:t.cor}))}));
const lp=ts.length?ts[ts.length-1]:{valores:{}}, lt=tot(lp)||1;
const leg=trl.map(t=>({nome:t.nome,cor:t.cor,v:(lp.valores||{})[t.id]||0,pct:Math.round(((lp.valores||{})[t.id]||0)/lt*100)+'%'}));
const ord=leg.slice().sort((a,b)=>b.v-a.v);
const tr={cols:tcols,leg,total:tot(lp),maior:ord.length?ord[0].nome+' · '+ord[0].v:'—',menor:ord.length?ord[ord.length-1].nome+' · '+ord[ord.length-1].v:'—',novas:ts.length?'+'+(tot(ts[ts.length-1])-tot(ts[0])):'—',grid:[0,1,2,3,4].map(i=>({v:Math.round(axis*i/4*10)/10,top:(100-i*25)})),leitura:ord.length?(ord[0].nome+' lidera com '+ord[0].v+' de '+lt+' startups. '+ord[ord.length-1].nome+' é a menor trilha, com '+ord[ord.length-1].v+'.'):''};

// ---------- dimensões (radar para qualquer quantidade de dimensões)
const dm0=dados.dimensoes||[], Nd=Math.max(dm0.length,1);
const ang=(i)=>(-90+360/Nd*i)*Math.PI/180, cx=200, cy=150, R0=100;
const pp=(i,v)=>[cx+R0*v/100*Math.cos(ang(i)),cy+R0*v/100*Math.sin(ang(i))];
const poly=(vals)=>vals.map((v,i)=>pp(i,v).map(n=>n.toFixed(1)).join(',')).join(' ');
const ring=(lv)=>poly(dm0.map(()=>lv));
const byV=dm0.slice().sort((a,b)=>b.valor-a.valor);
const abaixo=dm0.filter(d=>d.valor<meta).length;
const dm={meta,r25:ring(25),r50:ring(50),r75:ring(75),r100:ring(100),
  axes:dm0.map((d,i)=>{const q=pp(i,100);return 'M'+cx+' '+cy+'L'+q[0].toFixed(1)+' '+q[1].toFixed(1);}).join(''),
  atual:poly(dm0.map(d=>d.valor)),anterior:poly(dm0.map(d=>num(d.anterior)?d.anterior:d.valor)),antOp:dm0.some(d=>num(d.anterior))?1:0,metaPoly:poly(dm0.map(()=>meta)),
  forte:byV.length?byV[0].nome+' · '+byV[0].valor:'—',fraca:byV.length?byV[byV.length-1].nome+' · '+byV[byV.length-1].valor:'—',
  abaixo:abaixo+' de '+dm0.length,media:dm0.length?Math.round(dm0.reduce((s,d)=>s+d.valor,0)/dm0.length):'—',
  aria:'Radar de maturidade: '+dm0.map(d=>d.nome+' '+d.valor).join(', ')+'; meta '+meta};
dm.metaNum=meta;
const dmDots=dm0.map((d,i)=>{const q=pp(i,d.valor);return {x:(q[0]/4).toFixed(2),y:(q[1]/3).toFixed(2),bd:d.valor>=meta?'#14574b':'#d99a38'};});
const dmLabels=dm0.map((d,i)=>{const c=Math.cos(ang(i)),s=Math.sin(ang(i)),lx=cx+(R0+14)*c,ly=cy+(R0+14)*s;return {x:(lx/4).toFixed(2),y:(ly/3).toFixed(2),tx:c>.3?'0%':c<-.3?'-100%':'-50%',ty:s>.3?'0%':s<-.3?'-100%':'-50%',n:d.nome,v:d.valor,cor:d.valor>=meta?'#14574b':'#94560f'};});
const dmRows=dm0.map(d=>{const g=d.valor-meta,ok=g>=0;return {n:d.nome,v:d.valor,chip:g===0?'= meta':fmt(g),bg:ok?'#dff1ea':'#fbead5',fg:ok?'#0f4a3f':'#7a4a0c',cor:ok?'#14574b':'#d99a38',meta,var:num(d.anterior)?(d.valor-d.anterior>=0?'↑ ':'↓ ')+Math.abs(d.valor-d.anterior)+' pts contra o período anterior':''};});
dm.meta=meta; // texto do subtítulo
const dmPoly={r25:dm.r25};

const atv=(dados.atividades||[]).slice(0,5).map(a=>({titulo:a.titulo,detalhe:a.detalhe,quando:a.quando,cor:a.tipo==='alerta'?'#c98a2b':'#14574b',halo:a.tipo==='alerta'?'#fbead5':'#dff1ea'}));
// ---------- KPIs, hero, ranking
const ind=dados.indicadores||{}, st=ind.startups||{}, im=ind.indiceMedio||{};
const pendAbertas=(dados.avaliacoesPendentes||[]).filter(a=>!S.resolvidas.includes(a.id)).length;
const kpi={startups:st.valor,startupsPill:num(st.variacao)?seta(st.variacao):'—',emAnalise:ind.emAnalise,analisePill:ind.emAnalise+' na fila',indice:im.valor??'—',indicePill:num(im.variacao)?seta(im.variacao)+' pts':'—',pend:pendAbertas};
const formatScore=v=>Number.isFinite(v)?v.toLocaleString('pt-BR',{maximumFractionDigits:2}):'—';
const operational=o=>Number.isInteger(o)?o:'—';
const snapshot=[
  {label:'Aguardando triagem',value:operational(ind.triagem)},
  {label:'Em avaliação',value:operational(ind.emAvaliacao)},
  {label:'Com pendências',value:operational(ind.comPendencias)},
  {label:'Em acompanhamento',value:operational(ind.emAcompanhamento)},
  {label:'Com pendências críticas',value:operational(ind.criticas)},
  {label:'Média geral publicada',value:formatScore(ind.indiceGeral)}
];
const monthly=rows=>(rows||[]).map(r=>({label:mesNome(r.mes)+' '+r.mes.slice(0,4),total:r.total}));
const cadastros=monthly(dados.cadastrosMensais),publicacoes=monthly(real?publicationWindow(dados.publicacoesMensais||[],12):dados.publicacoesMensais);
const scoreBands=(dados.faixas||[]).map(r=>({nome:r.nome,celulas:r.valores.map(valor=>({valor,bg:valor?'#cfe7df':'#f1f5f3'})),total:r.valores.reduce((sum,v)=>sum+v,0)}));
const queue=ind.emAnalise||0;
const hero={queueTitle:queue===0?'Nenhuma empresa na fila de análises':queue===1?'1 empresa na fila de análises':queue+' empresas na fila de análises',publicadas:ind.publicadas,total:st.valor,pct:st.valor?Math.round(ind.publicadas/st.valor*100):0,meta:ind.metaPublicadas??'—'};
const tm={};trl.forEach(t=>{tm[t.id]=t;});
const ranking=(dados.ranking||[]).slice(0,5).map((r,i)=>{const t=tm[r.trilhaId]||{nome:r.trilhaId||'',cor:'#14574b'},v=r.variacao6m;return {pos:real?(r.position??'—'):i+1,nome:r.nome,indice:r.indice,varTxt:num(v)?seta(v):'—',varCor:v>=0?'#14574b':'#94560f',trilha:t.nome,trilhaBg:t.cor+'33',trilhaFg:'#0d2925'};});

// ---------- ONDE AGIR PRIMEIRO: tudo vem do motor (função pura)
const acoes=MOTOR.analisarOndeAgir(dados,R,{resolvidas:S.resolvidas,dispensadas:disp});
const prios=acoes.map(a=>{
  const primaria=a.acao.tipo==='aprovar';
  const tagBg=a.severidade==='alta'||a.severidade==='media'?'#fbead5':'#dff1ea', tagFg=a.severidade==='baixa'?'#0f4a3f':'#7a4a0c';
  return {id:a.id,tag:a.etiqueta,tagBg,tagFg,title:a.titulo,text:a.texto,rule:a.regra,
    details:a.detalhes.map(d=>({l:d.rotulo,r:d.valor,w:d.percentual,c:d.destaque?'#d99a38':'#14574b'})),
    show:S.aberto===a.id,showToggle:primaria,toggleTxt:S.aberto===a.id?'Ocultar lista':'Ver lista',toggle:()=>set({aberto:S.aberto===a.id?'':a.id}),
    btn:primaria&&real?'Revisar na Central':(!primaria&&S.aberto===a.id)?'Ocultar':a.acao.rotulo,
    btnBg:primaria?'#14574b':'#fff',btnFg:primaria?'#fff':'#0d2925',btnBd:primaria?'0':'1px solid #d3e0db',
    act:()=>{
      if(primaria&&real){window.adtisMostrarPainel?.('analises',true);return;}
      if(primaria){const n=a.acao.alvos.length;set({resolvidas:S.resolvidas.concat(a.acao.alvos),msg:n+(n>1?' avaliações aprovadas.':' avaliação aprovada.')});}
      else set({aberto:S.aberto===a.id?'':a.id});
      this.emitir('acao',{tipo:a.acao.tipo,acaoId:a.id,alvos:a.acao.alvos});
    },
    dismiss:()=>{set({dispensadas:S.dispensadas.concat([a.id]),aberto:''});this.emitir('acao',{tipo:'dispensar',acaoId:a.id,alvos:[]});}};
});

// ---------- painel de regras (caixas de seleção)
const setR=(k,c,v)=>{const nova=MOTOR.mesclar(R,{[k]:{[c]:v}});set({regras:nova});this.emitir('regras',nova);};
const A=R.aprovacaoPendente,G=R.gargaloEtapa,D=R.dimensaoFraca;
const rc={apAtiva:A.ativa,apHoras:String(A.horas),gAtiva:G.ativa,gFator:String(G.fator),dAtiva:D.ativa,dTol:String(D.tolerancia),
  set_apAtiva:()=>setR('aprovacaoPendente','ativa',!A.ativa),set_apHoras:(e)=>setR('aprovacaoPendente','horas',Number(e.target.value)),
  set_gAtiva:()=>setR('gargaloEtapa','ativa',!G.ativa),set_gFator:(e)=>setR('gargaloEtapa','fator',Number(e.target.value)),
  set_dAtiva:()=>setR('dimensaoFraca','ativa',!D.ativa),set_dTol:(e)=>setR('dimensaoFraca','tolerancia',Number(e.target.value))};

return {
  periods,compare:S.compare,toggleCompare:()=>set({compare:!S.compare}),reset:()=>set(VAZIO),
  demo:!real, real, hasSeries:sl.length>0, noSeries:sl.length===0, review:()=>window.adtisMostrarPainel?.('analises',true), snapshot, scoreBands, cadastros, publicacoes, hasCadastros:cadastros.length>0, hasPublicacoes:publicacoes.length>0, verticais:dados.verticais||[], hasPublished:ind.publicadas>0, noPublished:!(ind.publicadas>0), noActivity:atv.length===0,
  atv,ev,pts,cols,tip,labels:sl.map(p=>({t:mesNome(p.mes)})),
  tr,dm,dmDots,dmLabels,dmRows,kpi,hero,ranking,
  prios,noPrios:prios.length===0,rulesOpen:S.regrasAbertas,rulesToggle:()=>set({regrasAbertas:!S.regrasAbertas}),rc,
  msg:S.msg,undo:()=>{set({resolvidas:[],msg:''});this.emitir('acao',{tipo:'desfazer',acaoId:'',alvos:[]});},
  hasSkipped:S.dispensadas.length>0,skipCount:S.dispensadas.length,restoreSkipped:()=>set({dispensadas:[]})
};
}
}
