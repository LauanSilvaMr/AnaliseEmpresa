(function(){
var HOJE=new Date();var HJ=HOJE.getFullYear()+'-'+String(HOJE.getMonth()+1).padStart(2,'0')+'-'+String(HOJE.getDate()).padStart(2,'0');HOJE.setHours(0,0,0,0);var $=function(i){return document.getElementById(i)};
/* ================= PONTOS DE INTEGRAÇÃO COM O SISTEMA =================
 Fluxo: Triagem -> Auditoria -> DISEC -> Publicada.
 Cada etapa é preenchida manualmente seguindo as regras do sistema.
 1) ST[i].campos  -> troque pelos campos reais de cada etapa
 2) Regras        -> troque pelas regras/validações reais e grave no sistema
 3) empresa.lib   -> liberação do DISEC (feita em outra área do painel).
    Quando o sistema liberar, chame: Analises.liberarDisec(idDaEmpresa)
 4) Os dados de teste (D) devem vir da API/PostgreSQL.
 5) empresa.o = analista direcionado. Sem analista o preenchimento fica BLOQUEADO.
    Quando o sistema direcionar, chame: Analises.direcionar(idDaEmpresa,'AL')
 6) Permissões por papel (Superadmin > Admin > Analista > Leitor): veja o bloco PERMISSÕES abaixo. */
var ST=[
{n:'Triagem',c:'#5a3cc0',bg:'#e8e2fa',tx:'#3a2590',d:'Entrada e validação inicial',campos:[{id:'docs',t:'check',l:'Documentos básicos recebidos',req:1},{id:'setor',t:'check',l:'Setor e porte confirmados',req:1},{id:'elig',t:'check',l:'Empresa elegível ao ecossistema',req:1},{id:'obs',t:'text',l:'Observações da triagem'}]},
{n:'Auditoria',c:'#0a7b9c',bg:'#d6edf4',tx:'#07526b',d:'Verificação das evidências',campos:[{id:'ev',t:'sel',l:'Nível das evidências',op:['Selecione','Parcial','Completa'],req:1},{id:'campo',t:'check',l:'Documentação conferida'},{id:'parecer',t:'text',l:'Parecer da auditoria',req:1}]},
{n:'DISEC',c:'#c2680c',bg:'#fae6cd',tx:'#7a3f06',d:'Avaliação de maturidade (requer liberação)',campos:[{id:'d1',t:'range',l:'Dimensão 1',req:1},{id:'d2',t:'range',l:'Dimensão 2',req:1},{id:'d3',t:'range',l:'Dimensão 3',req:1},{id:'d4',t:'range',l:'Dimensão 4',req:1},{id:'d5',t:'range',l:'Dimensão 5',req:1},{id:'just',t:'text',l:'Justificativa da avaliação',req:1}]},
{n:'Publicada',c:'#0b8a3e',bg:'#d3eedc',tx:'#0a5a2a',d:'Resultado publicado',campos:[{id:'ok',t:'check',l:'Confirmo que o resultado foi aprovado pelo comitê',req:1}]}];
/* ---------- PERMISSÕES POR PAPEL (hierarquia) ----------
 Superadmin > Admin > Analista > Leitor. O superadmin tem acesso total e define o que os outros veem/usam.
 PERMS[i].modo = o que acontece sem permissão: 'ocultar' (nem aparece) ou 'bloquear' (aparece com cadeado).
 MX = matriz papel x funcionalidade (editável pelo superadmin na tela "Permissões de acesso").
 No sistema real, devolva as permissões do usuário logado com Analises.definirSessao({id,nome,papel,permissoes:[...]}). */
var PAPEIS=[{id:'sa',n:'Superadmin',nv:1,c:'var(--cor-primario)',d:'Acesso total e gestão de permissões'},{id:'admin',n:'Admin',nv:2,c:'var(--cor-marca-verde-3)',d:'Gerencia a operação e publica resultados'},{id:'analista',n:'Analista',nv:3,c:'var(--cor-primario-2)',d:'Preenche as etapas das empresas direcionadas a ele'},{id:'leitor',n:'Leitor',nv:4,c:'var(--cor-trilha-converter)',d:'Somente consulta, sem alterar nada'}];
var PERMS=[{id:'ver_analitico',n:'Ver panorama analítico',g:'Visualização',modo:'ocultar'},{id:'preencher_triagem',n:'Preencher triagem',g:'Etapas',modo:'bloquear'},{id:'preencher_auditoria',n:'Preencher auditoria',g:'Etapas',modo:'bloquear'},{id:'preencher_disec',n:'Preencher DISEC',g:'Etapas',modo:'bloquear'},{id:'avancar',n:'Avançar etapa',g:'Fluxo',modo:'bloquear'},{id:'publicar',n:'Publicar resultado',g:'Fluxo',modo:'bloquear'},{id:'direcionar',n:'Direcionar analista',g:'Gestão',modo:'bloquear'},{id:'liberar_disec',n:'Liberar DISEC',g:'Gestão',modo:'ocultar'},{id:'gerenciar_acessos',n:'Gerenciar permissões de acesso',g:'Administração',modo:'ocultar',so:1}];
var MX={admin:{ver_analitico:1,preencher_triagem:1,preencher_auditoria:1,preencher_disec:1,avancar:1,publicar:1,direcionar:1,liberar_disec:1},analista:{ver_analitico:1,preencher_triagem:1,preencher_auditoria:1,avancar:1},leitor:{}};
var USR=[{id:'sa',n:'Superadmin sintético',papel:'sa',i:'S'},{id:'ad',n:'Rafael Costa',papel:'admin',i:'RC'},{id:'AL',n:'Ana Lima',papel:'analista',i:'AL'},{id:'lt',n:'Leitor sintético',papel:'leitor',i:'L'}],SES='sa',showAn=true;
function usr(){return USR.filter(function(u){return u.id==SES})[0]}
function papel(id){return PAPEIS.filter(function(p){return p.id==id})[0]}
function can2(r,p){var x=PERMS.filter(function(q){return q.id==p})[0];if(r=='sa')return true;return !(x&&x.so)&&!!MX[r][p]}
function can(p){var u=usr();if(u.permissoes&&u.papel!='sa')return u.permissoes.indexOf(p)>-1;return can2(u.papel,p)}
var Regras={
 estaLiberado:function(e){return !!e.lib},
 validar:function(e,k,d){var m=[];ST[k].campos.forEach(function(c){if(c.req&&!d[c.id])m.push('Preencha: '+c.l)});return m},
 nota:function(d){var s=0;for(var i=1;i<=5;i++)s+=+d['d'+i]||0;return Math.round(s/5)},
 bloqueio:function(e,a){/* devolve {m:motivo} se a ação estiver bloqueada; null = liberada */
  var pm=a=='fill'?['preencher_triagem','preencher_auditoria','preencher_disec'][e.k]:a=='adv'?'avancar':a=='pubf'?'publicar':null;
  if(pm&&!can(pm))return{m:'Sem permissão: '+PERMS.filter(function(x){return x.id==pm})[0].n.toLowerCase(),c:'perm'};
  var u=usr();if(pm&&u.papel=='analista'&&e.o&&e.o!=u.id)return{m:'Empresa direcionada a outro analista',c:'own'};
  if(a=='fill'&&e.k==2&&!Regras.estaLiberado(e))return{m:'DISEC aguardando liberação'};
  if(a!='view'&&!e.o)return{m:'Direcione um analista antes de preencher'};
  if(a=='adv'&&!(e.k<2&&e.f[e.k]))return{m:'Conclua o preenchimento da etapa antes de avançar'};
  if(a=='pubf'&&!e.f[2])return{m:'Preencha o DISEC antes de publicar'};
  return null},
 direcionar:function(e,analista){/* TODO: gravar o direcionamento do analista no sistema */},
 salvar:function(e,k,d,concluida){/* TODO: gravar no sistema (API/PostgreSQL) */},
 avancar:function(e,de,para){/* TODO: registrar mudança de etapa no sistema */}};
/* ===================================================================== */
var OW={AL:['Ana Lima','var(--cor-primario)'],MR:['Marcos Reis','var(--cor-alerta-texto)'],JP:['Júlia Prado','var(--cor-escuro-2)'],CS:['Caio Santos','var(--cor-escuro-3)']};
var D=[['Casa Sertão','Economia criativa',1,'AL','2026-10-28',[1,0,0],0,0],['Trilha Mobilidade','Mobilidade',2,'MR','2026-11-02',[1,1,0],0,0],['Lumen Energia','Energia',0,'','2026-11-05',[0,0,0],0,0],['Agrova Soluções','Agtech',0,'','2026-11-16',[0,0,0],0,0],['Clínica Nexo','Saúde',0,'JP','2026-11-15',[1,0,0],0,0],['Pagaí Pay','Fintech',1,'JP','2026-11-15',[1,1,0],0,0],['ADTIS','Terceiro Setor',1,'AL','2026-11-14',[1,0,0],0,0],['Mare Climatech','Climatech',1,'CS','2026-11-14',[1,1,0],0,0],['EduPulse','Educação',0,'','2026-11-13',[0,0,0],0,0],['Rota Verde Logística','Logística',1,'JP','2026-11-12',[1,0,0],0,0],['GovLink','Govtech',2,'MR','2026-11-11',[1,1,0],1,0],['Vita Diagnósticos','Saúde',2,'MR','2026-11-10',[1,1,1],1,82],['Cooperativa Raízes','Terceiro Setor',3,'CS','2026-11-06',[1,1,1],1,88],['FabriX 4.0','Indústria 4.0',3,'CS','2026-11-01',[1,1,1],1,91]].map(function(a,i){return{id:i,n:a[0],s:a[1],k:a[2],o:a[3],dt:a[4],f:a[5],lib:a[6],nota:a[7],dados:{}}});

/* Cadastros manuais demonstrativos: persistem localmente, sem API. */
var ADTIS_DEMO_STARTUPS_KEY='adtis2_startups_cadastradas_v1';
function adtisEscape(v){return String(v==null?'':v).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function adtisLoadAdded(){try{var list=JSON.parse(localStorage.getItem(ADTIS_DEMO_STARTUPS_KEY)||'[]');if(!Array.isArray(list))return;list.slice(0,200).forEach(function(a){if(!a||typeof a.n!=='string'||!a.n.trim()||typeof a.s!=='string'||!a.s.trim())return;var k=Math.max(0,Math.min(3,Number(a.k)||0)),validOwners=['','AL','MR','JP','CS'];var e={id:D.length,n:a.n.trim().slice(0,100),s:a.s.trim().slice(0,60),k:k,o:validOwners.indexOf(a.o)>-1?a.o:'',dt:/^\d{4}-\d{2}-\d{2}$/.test(a.dt||'')?a.dt:HJ,f:Array.isArray(a.f)?a.f.slice(0,3).map(function(x){return x?1:0}):[0,0,0],lib:a.lib?1:0,nota:Math.max(0,Math.min(100,Number(a.nota)||0)),dados:a.dados&&typeof a.dados==='object'?a.dados:{},_adtisAdded:true};D.push(e)})}catch(_e){}}
function adtisSaveAdded(){try{var list=D.filter(function(e){return e._adtisAdded}).map(function(e){return {n:e.n,s:e.s,k:e.k,o:e.o,dt:e.dt,f:e.f,lib:e.lib,nota:e.nota,dados:e.dados}});localStorage.setItem(ADTIS_DEMO_STARTUPS_KEY,JSON.stringify(list));return true}catch(_e){return false}}

adtisLoadAdded();
/* Integration-only read endpoint. Existing registration, evaluation and visuals unchanged. */
window.addEventListener('message',function(ev){
 if(ev.source!==window.parent || !ev.data || ev.data.tipo!=='adtis:ranking-consultar')return;
 var data=D.filter(function(e){return !!e._adtisAdded}).slice(0,200).map(function(e,i){
  return {ref:String(e.id),n:e.n,s:e.s,dt:e.dt,dados:{cidade:String(e.dados&&e.dados.cidade||'')}};
 });
 window.parent.postMessage({tipo:'adtis:ranking-startups',items:data},'*');
});
function adtisUpdateSectorFilter(){var el=document.getElementById('fs');if(!el)return;D.forEach(function(e){if(!Array.from(el.options).some(function(opt){return opt.value===e.s})){var opt=document.createElement('option');opt.value=e.s;opt.textContent=e.s;el.appendChild(opt)}})}
adtisUpdateSectorFilter();
var S={st:-1,q:'',att:0,lk:0,dr:0,bl:0,se:'',si:'',ow:'__',so:'prio',sz:10,pg:1},cur=null;
function dias(e){return Math.round((HOJE-new Date(e.dt+'T00:00:00'))/864e5)}
function parada(e){return dias(e)>10&&e.k<3}
function fd(e){var p=e.dt.split('-');return p[2]+'/'+p[1]+'/'+p[0]}
function rel(e){var d=dias(e);return d<=0?'hoje':'há '+d+' dia'+(d>1?'s':'')}
function cod(e){var k=e.k;if(k==3)return 'pub';if(k==2&&!Regras.estaLiberado(e))return 'lock';if(!e.o)return 'dir';return k==2?(e.f[2]?'ok':'lib'):(e.f[k]?'ok':'pend')}
function acao(e){var c=cod(e),k=e.k,r;if(c=='lock'||c=='dir')return['Ver detalhes','view'];if(c=='pend')r=['Preencher '+ST[k].n.toLowerCase(),'fill'];else if(c=='ok'&&k<2)r=['Próxima etapa','adv'];else if(c=='lib')r=['Avaliar DISEC','fill'];else if(c=='ok')r=['Publicar resultado','pubf'];else return['Ver detalhes','view'];var b=Regras.bloqueio(e,r[1]);return b&&b.c?[b.c=='own'?'De outro analista':'Sem permissão','',1,b.m]:r}
function abtn(e,sm){var a=acao(e),s=sm?'min-height:34px;padding:0 12px;font-size:12.5px;':'';return a[2]?'<button class="btn" type="button" disabled title="'+a[3]+'" style="'+s+'white-space:nowrap">'+LK+a[0]+'</button>':'<button class="btn'+(a[1]=='view'?'':' p')+'" type="button" data-a="'+a[1]+'" data-id="'+e.id+'" style="'+s+'white-space:nowrap">'+a[0]+'</button>'}
var CK='<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="var(--cor-superficie)" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg>',LK='<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/></svg>',CL='<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',DT='<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>';
function step(k){var o='';for(var i=0;i<4;i++){var c=ST[i].c;o+=(i<k||(k==3&&i==3))?'<b class="d" style="--c:'+c+'">'+CK+'</b>':i==k?'<b class="c" style="--c:'+c+'"></b>':'<b></b>';if(i<3)o+=i<k?'<u class="d" style="--c:'+c+'"></u>':'<u></u>'}return '<span class="sp" role="img" aria-label="Etapa '+(k+1)+' de 4: '+ST[k].n+'">'+o+'</span>'}
function chip(k){return '<span class="stg" style="background:color-mix(in srgb,'+ST[k].c+' 24%,#fff);color:color-mix(in srgb,'+ST[k].c+' 88%,#000);box-shadow:inset 0 0 0 1px color-mix(in srgb,'+ST[k].c+' 55%,#fff);align-self:flex-start"><span class="dot" style="background:'+ST[k].c+'"></span>'+ST[k].n+'</span>'}
function nb(e){if(window.ADTIS_LIVE&&e._real&&e.nota==null)return '<span class="sm2">Sem nota DISEC publicada</span>';var v=e.nota,c=v>=70?['var(--cor-marca-verde-3)','var(--cor-positivo-texto)']:v>=50?['var(--cor-alerta)','var(--cor-alerta-texto)']:['var(--cor-perigo-texto)','var(--cor-perigo-texto)'];return '<div class="ds adtis-vivid-score"><div style="display:flex;align-items:baseline;gap:6px"><b style="font-size:20px;color:'+c[1]+';line-height:1">'+v+'</b><small>/100 maturidade</small></div><div class="mb"><i style="width:'+v+'%;background:var(--adtis-vivid-gradient)"></i></div></div>'}
function sit(e){var c=cod(e);if(c=='pend')return '<span class="warn">Preenchimento pendente</span><small class="sm2">Aguardando o analista</small>';if(c=='dir')return '<span class="stg s-lk">'+LK+'Sem analista</span><small class="sm2">Direcione para liberar o preenchimento</small>';if(c=='lock')return '<span class="stg s-lk">'+LK+'Aguardando liberação</span><small class="sm2">Liberação feita em outra área</small>';if(c=='lib')return '<span class="stg s-lb">Liberado para preencher</span><small class="sm2">DISEC disponível</small>';if(c=='ok'&&e.k<2)return '<span class="stg s-ok">Etapa concluída</span><small class="sm2">Pronta para avançar</small>';return nb(e)+'<small class="sm2">'+(c=='ok'?'DISEC preenchido · pronto para publicar':'Publicada')+'</small>'}
function own0(e){var o=e.o;return o?'<button class="owb" type="button" data-dir="'+e.id+'" aria-haspopup="true" aria-label="Alterar analista de '+e.n+'"><span class="an" style="background:'+OW[o][1]+'" aria-hidden="true">'+o+'</span><span class="sr">'+OW[o][0]+'</span><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>':'<button class="owb dirb" type="button" data-dir="'+e.id+'" aria-haspopup="true" aria-label="Direcionar analista para '+e.n+'"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8" r="4"/><path d="M2 21c0-4 3-6 7-6s7 2 7 6M19 8v6M16 11h6"/></svg>Atribuir analista</button>'}
function own(e){if(can('direcionar'))return own0(e);var o=e.o;return o?'<span class="owp"><span class="an" style="background:'+OW[o][1]+'" aria-hidden="true">'+o+'</span><span class="sr">'+OW[o][0]+'</span></span>':'<span class="owp" title="Sem permissão para atribuir analista" style="color:var(--cor-texto-suave)">—</span>'}
function ini(n){return n.split(' ').slice(0,2).map(function(w){return w[0]}).join('').toUpperCase()}
function row(e){var p=parada(e);return '<div class="tr r5'+(p?' at':'')+'"><span style="display:flex;align-items:center;gap:12px;min-width:0"><span class="av" style="background:'+ST[e.k].c+'">'+ini(e.n)+'</span><span style="min-width:0"><b style="font-size:14px;display:block">'+adtisEscape(e.n)+'</b><span class="tag" style="margin-top:3px">'+adtisEscape(e.s)+'</span></span></span><span style="display:flex;flex-direction:column;gap:8px">'+chip(e.k)+step(e.k)+'</span><span>'+sit(e)+'</span>'+own(e)+'<span style="display:flex;flex-direction:column;gap:4px">'+fd(e)+(p?'<span class="sla">'+CL+'Parada '+rel(e)+'</span>':'<span style="color:var(--cor-texto-suave)">'+rel(e)+'</span>')+'</span><span style="display:flex;gap:6px;align-items:center;justify-content:flex-end">'+abtn(e,1)+'<button class="ib" type="button" data-menu="'+e.id+'" aria-label="Mais ações de '+adtisEscape(e.n)+'" aria-haspopup="menu">'+DT+'</button></span></div>'}
function view(){var q=S.q.trim().toLowerCase();var L=D.filter(function(e){return(S.st<0||e.k==S.st)&&(!q||(e.n+' '+e.s).toLowerCase().indexOf(q)>-1)&&(!S.att||parada(e))&&(!S.lk||cod(e)=='lock')&&(!S.dr||cod(e)=='dir')&&(!S.bl||cod(e)=='lock'||cod(e)=='dir')&&(!S.se||e.s==S.se)&&(!S.si||cod(e)==S.si)&&(S.ow=='__'||e.o==S.ow)});
L.sort(function(a,b){if(S.so=='nome')return a.n.localeCompare(b.n,'pt');if(S.so=='mat')return(b.nota||-1)-(a.nota||-1);if(S.so=='rec')return dias(a)-dias(b);var x=parada(a)?1:0,y=parada(b)?1:0;return y-x||(x?dias(b)-dias(a):dias(a)-dias(b))});return L}
function sp(v,c){var mx=Math.max.apply(0,v),mn=Math.min.apply(0,v),p=v.map(function(x,i){return Math.round(i*72/(v.length-1))+','+Math.round(26-(x-mn)/((mx-mn)||1)*22)}).join(' ');return '<svg class="sk" width="76" height="30" viewBox="-2 -2 76 30" aria-hidden="true"><polyline points="'+p+'" fill="none" stroke="'+c+'" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>'}
function met(l,v,col,s,k){return '<div class="m"><span class="l">'+l+'</span><span class="v" style="color:'+col+'">'+v+'</span><span class="s">'+s+'</span>'+(k||'')+'</div>'}
function render(){if(D.some(function(e){return e._adtisAdded}))adtisSaveAdded();var L=view(),n=L.length,pages=Math.max(1,Math.ceil(n/S.sz));if(S.pg>pages)S.pg=pages;var a=(S.pg-1)*S.sz,P=L.slice(a,a+S.sz);
$('rows').innerHTML=P.length?P.map(row).join(''):'<div style="padding:40px 20px;text-align:center;color:var(--cor-texto-suave)"><b style="display:block;font-size:15px;color:var(--cor-texto);margin-bottom:6px">Nenhuma startup encontrada</b>Ajuste a busca ou os filtros.<div style="margin-top:14px"><button class="btn" type="button" id="clr">Limpar filtros</button></div></div>';
$('info').textContent=n?'Mostrando '+(a+1)+'–'+(a+P.length)+' de '+n+' startup'+(n>1?'s':'')+' · página '+S.pg+' de '+pages:'Nenhum resultado';$('prev').disabled=S.pg<=1;$('next').disabled=S.pg>=pages;
var cnt=[0,0,0,0],tot=D.length,lk=D.filter(function(e){return cod(e)=='lock'}).length,dr=D.filter(function(e){return cod(e)=='dir'}).length,at=D.filter(parada).length;D.forEach(function(e){cnt[e.k]++});
var h='<button class="pc'+(S.st<0?' on':'')+'" type="button" data-st="-1" aria-pressed="'+(S.st<0)+'" style="--c:#1f3f73"><span class="pl"><span class="dot" style="background:#1f3f73"></span>Todas as etapas</span><span class="pn2">'+tot+'</span><span class="pd">Visão completa do funil</span></button>',bar='';
ST.forEach(function(s,i){var p=Math.round(cnt[i]/tot*100);h+='<button class="pc'+(S.st==i?' on':'')+'" type="button" data-st="'+i+'" aria-pressed="'+(S.st==i)+'" style="--c:'+s.c+'"><span class="pl"><span class="dot" style="background:'+s.c+'"></span>'+s.n+'<small>'+(i+1)+'</small></span><span class="pn2">'+cnt[i]+'<small>'+p+'%</small></span><span class="pd">'+(i==2?'Avaliação de maturidade'+(lk?' · '+lk+' aguardando liberação':''):s.d)+'</span><span class="pb"><i style="width:'+p+'%;background:'+s.c+'"></i></span></button>';bar+='<div title="'+s.n+': '+cnt[i]+'" style="width:'+(cnt[i]/tot*100)+'%;background:'+s.c+'"></div>'});
if($('adtis-base-operacional'))$('adtis-base-operacional').textContent='Fila operacional · '+tot+' startup'+(tot!==1?'s':'');$('phs').innerHTML=h;$('fun').innerHTML=bar;$('attn').textContent=at;$('lkn').textContent=lk;$('bln').textContent=lk+dr;$('drn').textContent=dr;
var cc=D.filter(function(e){return e.f[2]||e.k==3}),avg=cc.length?Math.round(cc.reduce(function(s,e){return s+e.nota},0)/cc.length):0;
function area(v,c,g){var mx=Math.max.apply(0,v),mn=Math.min.apply(0,v),p=v.map(function(x,i){return[i*200/(v.length-1),50-(x-mn)/((mx-mn)||1)*38]}),l=p.map(function(a,i){return(i?'L':'M')+a[0].toFixed(1)+' '+a[1].toFixed(1)}).join(' ');return '<svg class="spk" viewBox="0 0 200 56" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="'+g+'" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="'+c+'" stop-opacity=".28"/><stop offset="1" stop-color="'+c+'" stop-opacity="0"/></linearGradient></defs><path d="'+l+' L200 56 L0 56 Z" fill="url(#'+g+')"/><path d="'+l+'" fill="none" stroke="'+c+'" stroke-width="2.4" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round"/></svg>'}
function kc(l,v,sm,ch,sub,bt){return '<div class="kc"><span class="l">'+l+'</span><span class="v">'+v+(sm?'<small>'+sm+'</small>':'')+(ch||'')+'</span><span class="s">'+sub+'</span>'+bt+'</div>'}
var bt2=lk+dr,pa=Math.round(at/tot*100);
$('mets').innerHTML=kc('Startups no fluxo',tot,'','<span class="dl up">+3 na semana</span>','Distribuídas em 4 etapas',area([6,7,8,8,10,11,tot],'var(--cor-primario)','g1'))+kc('Precisam de atenção',at,'de '+tot,'<span class="dl dn">'+pa+'% da fila</span>','Paradas há mais de 10 dias',area([1,1,2,2,2,at,at],'var(--cor-perigo-texto)','g2'))+kc('Bloqueadas',bt2,'','<span class="dl wn">aguardando</span>','Impedidas de avançar agora','<div class="kb"><div class="stack" style="height:10px" role="img" aria-label="'+lk+' aguardando liberação, '+dr+' sem analista"><div style="width:'+(bt2?lk/bt2*100:0)+'%;background:var(--cor-alerta)"></div><div style="width:'+(bt2?dr/bt2*100:0)+'%;background:var(--cor-trilha-converter)"></div></div><div class="kl"><span><i style="background:var(--cor-alerta)"></i>Liberação <b>'+lk+'</b></span><span><i style="background:var(--cor-trilha-converter)"></i>Sem analista <b>'+dr+'</b></span></div></div>');
var bd=function(v){return v>=70?['var(--cor-marca-verde-3)','var(--cor-positivo-texto)']:v>=50?['var(--cor-alerta)','var(--cor-alerta-texto)']:['var(--cor-perigo-texto)','var(--cor-perigo-texto)']},col=bd(avg),C=2*Math.PI*52;
var BD=[['Alta','#b5db48','#2dd4bf',function(n){return n>=70}],['Média','#f0a43a','#f6d365',function(n){return n>=50&&n<70}],['Baixa','#f08a84','#f6b26b',function(n){return n<50}]],bc=BD.map(function(b){return cc.filter(function(e){return b[3](e.nota)}).length}),lvl=avg>=70?0:avg>=50?1:2,CR=2*Math.PI*52;
var ring='<div class="adtis-vivid-gauge" style="--gauge-fill:'+Math.max(0,Math.min(100,avg))+'%" role="img" aria-label="Maturidade DISEC média '+avg+'%"><span>'+avg+'%</span></div>'; $('mat').innerHTML='<div class="mh"><div><span class="l">Maturidade DISEC média</span><span class="gs2">Índice das avaliações concluídas</span></div><span class="dl up">+4 pts</span></div><div class="mb2"><div class="mr">'+ring+'</div><div class="pubw"><span class="pubn adtis-vivid-number">'+cc.length+'</span><span class="publ">avaliadas</span><span class="pubs">de '+tot+' startups no fluxo</span><div class="mbd" role="img" aria-label="Legenda: alta 70 ou mais, média 50 a 69, baixa abaixo de 50">'+BD.map(function(b,k){return '<span style="--c:'+b[1]+'"><i></i>'+b[0]+' <small>'+['70+','50–69','<50'][k]+'</small></span>'}).join('')+'</div></div></div>';
$('att').setAttribute('aria-pressed',!!S.att);$('att').classList.toggle('on',!!S.att);$('lk').setAttribute('aria-pressed',!!S.lk);$('lk').classList.toggle('on',!!S.lk);$('dr').setAttribute('aria-pressed',!!S.dr);$('dr').classList.toggle('on',!!S.dr);$('bl').setAttribute('aria-pressed',!!S.bl);$('bl').classList.toggle('on',!!S.bl);$('clrf').hidden=!(S.q.trim()||S.att||S.lk||S.dr||S.bl||S.se||S.si||S.ow!='__'||S.st>=0);aplicaAn()}
function toast(t){var e=$('toast');e.textContent=t;e.classList.add('show');clearTimeout(toast.h);toast.h=setTimeout(function(){e.classList.remove('show')},2800)}
function head(e){return '<div style="display:flex;align-items:center;gap:14px"><span class="av" style="width:52px;height:52px;font-size:18px">'+ini(e.n)+'</span><div><h2 id="dwt" style="margin:0;font-size:20px">'+adtisEscape(e.n)+'</h2><span class="tag" style="margin-top:4px">'+adtisEscape(e.s)+'</span></div></div>'}
var opener=null;function showDw(){if($('dw').hidden)opener=document.activeElement;$('dw').hidden=false;$('ov').hidden=false;document.body.style.overflow='hidden';$('dwx').focus()}
function closeDw(){$('dw').classList.remove('wide');$('dw').hidden=true;$('ov').hidden=true;document.body.style.overflow='';cur=null;if(opener&&opener.focus)opener.focus()}
function adtisCompanyDetails(e){if(!e._adtisAdded)return '';var d=e.dados||{},items=[['Contato',d.contato],['E-mail',d.email],['Telefone',d.telefone],['CNPJ',d.cnpj],['Observações',d.observacoes]].filter(function(x){return x[1]});return items.length?'<div class="dwk" style="width:100%"><span class="l">Dados do cadastro</span>'+items.map(function(x){return '<div style="width:100%;display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap;font-size:13px"><b style="color:var(--cor-texto-suave)">'+x[0]+'</b><span>'+adtisEscape(x[1])+'</span></div>'}).join('')+'</div>':''}
function painel(id){var e=D[id];cur={id:id};$('dwe').textContent='Painel da empresa';
$('dwb').innerHTML=head(e)+adtisCompanyDetails(e)+'<div class="dwk"><span class="l">Etapa atual</span>'+chip(e.k)+step(e.k)+'<small style="color:var(--cor-texto-suave)">'+ST[e.k].d+'</small></div><div class="dwk"><span class="l">Situação da etapa</span>'+sit(e)+'</div><div class="dwk" style="width:100%"><span class="l">Percurso</span><ul class="tl">'+ST.map(function(s,i){var ok=i<e.k||(i==3&&e.k==3);return '<li><span class="dot" style="background:'+(i<=e.k?s.c:'var(--cor-borda-botao)')+'"></span><b>'+s.n+'</b><span style="margin-left:auto;color:var(--cor-texto-suave)">'+(ok?'Concluída':i==e.k?'Em andamento':'Futura')+'</span></li>'}).join('')+'</ul></div><div class="dwk"><span class="l">Responsável</span><select class="sel" id="dwo" aria-label="Responsável"'+(can('direcionar')?'':' disabled')+'><option value="">Sem responsável</option>'+Object.keys(OW).map(function(k){return '<option value="'+k+'"'+(e.o==k?' selected':'')+'>'+OW[k][0]+'</option>'}).join('')+'</select></div><div class="ft">'+abtn(e)+'</div>';
showDw();$('dwo').onchange=function(){atribui(e,this.value)}}
function campo(k,c,v){var has=v!==undefined&&v!=='',id='f_'+k+'_'+c.id,h;if(c.t=='check')return '<label class="op wide"><input type="checkbox" data-c="'+c.id+'"'+(v?' checked':'')+'> '+c.l+(c.req?' *':'')+'</label>';h='<div class="fld'+(c.t=='text'?' wide':'')+'"><label for="'+id+'">'+c.l+(c.req?' *':'')+'</label>';
if(c.t=='sel')h+='<select class="sel" id="'+id+'" data-c="'+c.id+'">'+c.op.map(function(o,i){return '<option value="'+(i?o:'')+'"'+(v==o?' selected':'')+'>'+o+'</option>'}).join('')+'</select>';
else if(c.t=='range')h+='<div style="display:flex;align-items:center;gap:12px"><input type="range" min="0" max="100" step="5" id="'+id+'" data-c="'+c.id+'" value="'+(has?v:50)+'" data-set="'+(has?1:0)+'" style="flex:1;accent-color:var(--cor-primario)"><output style="font-weight:800;min-width:34px;text-align:right">'+(has?v:'—')+'</output></div>';
else h+='<textarea class="in n" id="'+id+'" data-c="'+c.id+'" rows="3" style="padding:10px 14px;resize:vertical">'+(v||'')+'</textarea>';return h+'</div>'}
function form(id,k){var e=D[id],d=e.dados[k]||{},pub=k==3,b=Regras.bloqueio(e,pub?'pubf':'fill');if(b)return toast(b.m);if(!pub&&k!=e.k)return;cur={id:id,k:k};$('dwe').textContent=(pub?'Publicação':'Preenchimento')+' · '+ST[k].n;
$('dwb').innerHTML=head(e)+'<p style="margin:0;font-size:13px;color:var(--cor-texto-suave);line-height:1.5">'+(pub?'Nota DISEC '+e.nota+'/100. Revise e confirme a publicação.':'Preencha conforme as regras da etapa. Campos com * são obrigatórios.')+'</p><div class="frm">'+ST[k].campos.map(function(c){return campo(k,c,d[c.id])}).join('')+'</div><div id="err" role="alert"></div><div class="ft"><button class="btn" type="button" id="sv">Salvar rascunho</button><button class="btn p" type="button" id="cc">'+(pub?'Publicar resultado':'Concluir etapa')+'</button></div>';showDw()}
function ler(){var d={};$('dwb').querySelectorAll('[data-c]').forEach(function(x){d[x.dataset.c]=x.type=='checkbox'?x.checked:x.type=='range'&&x.dataset.set!='1'?'':x.value});return d}
function salvar(fim){var e=D[cur.id],k=cur.k,d=ler(),bl=Regras.bloqueio(e,k==3?'pubf':'fill');if(bl){$('err').innerHTML='<ul><li>'+bl.m+'</li></ul>';return}e.dados[k]=d;if(!fim){Regras.salvar(e,k,d,false);toast('Rascunho salvo');return}
var er=Regras.validar(e,k,d);if(er.length){$('err').innerHTML='<ul>'+er.map(function(m){return '<li>'+m+'</li>'}).join('')+'</ul>';return}
Regras.salvar(e,k,d,true);e.dt=HJ;if(k==3){Regras.avancar(e,2,3);e.k=3}else{e.f[k]=true;if(k==2)e.nota=Regras.nota(d)}closeDw();render();toast(k==3?e.n+' publicada':ST[k].n+' concluída em '+e.n)}
function avanca(e){var b=Regras.bloqueio(e,'adv');if(b)return toast(b.m);var de=e.k;e.k++;e.dt=HJ;Regras.avancar(e,de,e.k);render();toast(e.n+' avançou para '+ST[e.k].n+(e.k==2&&!e.lib?' · aguardando liberação':''));if(cur&&cur.k===undefined&&cur.id==e.id)painel(e.id)}
function atribui(e,k,sys){if(!sys&&!can('direcionar'))return toast('Sem permissão para direcionar analista');e.o=k;Regras.direcionar(e,k);e.dt=HJ;render();if(cur&&cur.k===undefined&&cur.id==e.id)painel(e.id);toast(k?e.n+' direcionada para '+OW[k][0]+' · preenchimento liberado':'Direcionamento removido · preenchimento bloqueado')}
function dirPop(btn,id){var e=D[id];pop(btn,'<b style="font-size:14px">Direcionar analista</b><small style="color:var(--cor-texto-suave);margin-top:-6px">'+adtisEscape(e.n)+' · o preenchimento é liberado ao direcionar</small>'+Object.keys(OW).map(function(k){return '<button class="pk'+(e.o==k?' on':'')+'" type="button" data-set="'+k+'"><span class="an" style="background:'+OW[k][1]+'" aria-hidden="true">'+k+'</span>'+OW[k][0]+(e.o==k?'<em>atual</em>':'')+'</button>'}).join('')+(e.o?'<button class="pk rm" type="button" data-set="">Remover direcionamento</button>':''));$('pop').dataset.id=id}
function liberar(id,sys){if(!sys&&!can('liberar_disec'))return toast('Sem permissão para liberar o DISEC');var e=D[id];if(e&&e.k==2){e.lib=1;render();toast('DISEC liberado para '+e.n)}}
function aplicaAn(){$('an').hidden=!(showAn&&can('ver_analitico'))}
function aplicaSessao(){var u=usr(),p=papel(u.papel),rc=$('rolechip');setTimeout(adtisAvisarPermissao,0);rc.textContent=p.n+' · nível '+p.nv;rc.style.color=p.c;rc.style.borderColor=p.c;rc.title=p.d;$('avtop').textContent=u.i;$('bperm').hidden=!can('gerenciar_acessos');aplicaAn()}
function hierHtml(){var tot=PERMS.length;return '<div class="hr">'+PAPEIS.map(function(p){var n=PERMS.filter(function(x){return can2(p.id,x.id)}).length;return '<div class="hc" style="--c:'+p.c+';margin-top:'+((p.nv-1)*12)+'px"><span class="hn">Nível '+p.nv+'</span><b>'+p.n+'</b><small>'+p.d+'</small><div class="hb"><i style="width:'+Math.round(n/tot*100)+'%"></i></div><span class="hz">'+n+' de '+tot+' funcionalidades</span></div>'}).join('')+'</div>'}
function permModal(){if(!can('gerenciar_acessos'))return toast('Sem permissão para gerenciar acessos');cur={};$('dw').classList.add('wide');$('dwe').textContent='Permissões de acesso';
var rows='',gr='';PERMS.forEach(function(x){if(x.g!=gr){gr=x.g;rows+='<tr class="gh2"><td colspan="6">'+gr+'</td></tr>'}rows+='<tr><td><b>'+x.n+'</b></td>'+PAPEIS.map(function(p){var lock=p.id=='sa'||(x.so&&p.id!='sa');return '<td class="tc"><input type="checkbox" data-perm="'+p.id+'|'+x.id+'"'+(can2(p.id,x.id)?' checked':'')+(lock?' disabled':'')+' aria-label="'+p.n+': '+x.n+'"></td>'}).join('')+'<td class="tc"><span class="md '+x.modo+'">'+(x.modo=='ocultar'?'Oculta':'Bloqueada')+'</span></td></tr>'});
var us=USR.map(function(u){return '<div class="ur"><span class="an" style="background:'+papel(u.papel).c+'" aria-hidden="true">'+u.i+'</span><b>'+u.n+'</b><select class="sel" data-user="'+u.id+'" aria-label="Papel de '+u.n+'"'+(u.papel=='sa'?' disabled':'')+'>'+PAPEIS.filter(function(p){return u.papel=='sa'||p.id!='sa'}).map(function(p){return '<option value="'+p.id+'"'+(u.papel==p.id?' selected':'')+'>'+p.n+'</option>'}).join('')+'</select></div>'}).join('');
$('dwb').innerHTML='<p style="margin:0;font-size:13px;color:var(--cor-texto-suave);line-height:1.5">O <b>Superadmin</b> tem acesso total. Os demais papéis só veem ou usam o que for liberado aqui. Sem permissão, a funcionalidade fica <b>oculta</b> ou <b>bloqueada</b>, conforme a configuração de cada uma.</p><div id="hierw">'+hierHtml()+'</div><div style="overflow-x:auto"><table class="pt"><thead><tr><th>Funcionalidade</th>'+PAPEIS.map(function(p){return '<th style="color:'+p.c+'">'+p.n+'</th>'}).join('')+'<th>Sem permissão</th></tr></thead><tbody>'+rows+'</tbody></table></div><div><div class="rkt" style="margin-bottom:8px">Usuários e papéis</div><div class="us">'+us+'</div></div><div style="height:8px"></div>';showDw()}
function menu(btn,id){var mn=$('menu'),e=D[id],b=btn.getBoundingClientRect();mn.innerHTML='<button role="menuitem" data-m="o">Abrir painel da empresa</button>'+(e.k==2&&!e.lib&&can('liberar_disec')?'<button role="menuitem" data-m="s">Simular liberação (teste)</button>':'');mn.hidden=false;mn.style.top=Math.min(b.bottom+6,innerHeight-120)+'px';mn.style.left=Math.max(8,b.right-210)+'px';mn.dataset.id=id;mn.querySelector('button').focus()}
function pop(btn,html){var p=$('pop'),b=btn.getBoundingClientRect();p.innerHTML=html;p.hidden=false;p.style.top=(b.bottom+8)+'px';p.style.left=Math.max(8,Math.min(b.left,innerWidth-300))+'px'}
function hideAll(){$('menu').hidden=true;$('pop').hidden=true}
document.addEventListener('click',function(ev){var t=ev.target,ab=t.closest('[data-a]'),mb=t.closest('[data-menu]'),ph=t.closest('[data-st]'),mi=t.closest('#menu button'),db=t.closest('[data-dir]'),sb=t.closest('[data-set]'),cb=t.closest('[data-conta]');
if(mi){var e=D[+$('menu').dataset.id];hideAll();if(mi.dataset.m=='o')painel(e.id);else liberar(e.id);return}
if(!t.closest('#pop')&&!t.closest('#bacc')&&!t.closest('#bview'))hideAll();
if(ab&&!ab.disabled){var e2=D[+ab.dataset.id],a=ab.dataset.a;if(a=='fill')form(e2.id,e2.k);else if(a=='pubf')form(e2.id,3);else if(a=='adv'){avanca(e2)}else painel(e2.id)}
else if(cb){SES=cb.dataset.conta;hideAll();aplicaSessao();render();toast('Sessão: '+usr().n+' · '+papel(usr().papel).n)}
else if(sb){var e3=D[+$('pop').dataset.id];hideAll();atribui(e3,sb.dataset.set)}
else if(db){dirPop(db,+db.dataset.dir)}
else if(mb){var was=!$('menu').hidden&&$('menu').dataset.id==mb.dataset.menu;hideAll();if(!was)menu(mb,+mb.dataset.menu)}
else if(ph){S.st=+ph.dataset.st;S.pg=1;render()}
else if(t.id=='clr'||t.closest('#clrf')){S.q='';S.att=S.lk=S.dr=S.bl=0;S.se=S.si='';S.ow='__';S.st=-1;S.pg=1;$('q').value='';$('fs').selectedIndex=$('fd').selectedIndex=$('fo').selectedIndex=0;render()}
else if(t.closest('#att')){S.att=S.att?0:1;if(S.att)S.lk=S.dr=S.bl=0;S.pg=1;render()}
else if(t.closest('#lk')){S.lk=S.lk?0:1;if(S.lk)S.att=S.dr=S.bl=0;S.pg=1;render()}
else if(t.closest('#bl')){S.bl=S.bl?0:1;if(S.bl)S.att=S.lk=S.dr=0;S.pg=1;render()}
else if(t.closest('#dr')){S.dr=S.dr?0:1;if(S.dr)S.att=S.lk=S.bl=0;S.pg=1;render()}
else if(t.id=='sv')salvar(false);else if(t.id=='cc')salvar(true);
else if(t.id=='ov'||t.id=='dwx')closeDw();
else if(t.closest('[data-info]'))toast('Página informativa disponível na versão final')});
document.addEventListener('input',function(ev){var t=ev.target;if(t.type=='range'){t.dataset.set='1';t.nextElementSibling.textContent=t.value}});
document.addEventListener('keydown',function(ev){if(ev.key=='Escape'){if(!$('menu').hidden||!$('pop').hidden)hideAll();else if(cur)closeDw()}if(ev.key=='Tab'&&!$('dw').hidden){var f=[].slice.call($('dw').querySelectorAll('button:not(:disabled),input,select,textarea')),a=f[0],z=f[f.length-1];if(ev.shiftKey&&document.activeElement==a){ev.preventDefault();z.focus()}else if(!ev.shiftKey&&document.activeElement==z){ev.preventDefault();a.focus()}}});
$('q').addEventListener('input',function(){S.q=this.value;S.pg=1;render()});
$('fs').onchange=function(){S.se=this.selectedIndex?this.value:'';S.pg=1;render()};
$('fd').onchange=function(){S.si=['','pend','ok','lock','lib','dir'][this.selectedIndex];S.pg=1;render()};
$('fo').onchange=function(){S.ow=['__','AL','MR','JP','CS',''][this.selectedIndex];S.pg=1;render()};
$('so').onchange=function(){S.so=['prio','rec','mat','nome'][this.selectedIndex];S.pg=1;render()};
$('size').onchange=function(){S.sz=+this.value;S.pg=1;render()};
$('prev').onclick=function(){S.pg--;render()};$('next').onclick=function(){S.pg++;render()};
$('bout').onclick=function(){toast('Sessão encerrada (simulação do protótipo)')};
$('bacc').onclick=function(ev){ev.stopPropagation();hideAll();pop(this,'<b style="font-size:14px">Contas neste navegador</b>'+USR.map(function(u){var p=papel(u.papel);return '<button class="pk'+(u.id==SES?' on':'')+'" type="button" data-conta="'+u.id+'"><span class="an" style="background:'+p.c+';width:32px;height:32px" aria-hidden="true">'+u.i+'</span><span style="display:flex;flex-direction:column;line-height:1.25"><b style="font-size:13px">'+u.n+'</b><small style="color:var(--cor-texto-suave)">'+p.n+' · nível '+p.nv+'</small></span>'+(u.id==SES?'<em>ativa</em>':'')+'</button>'}).join('')+'<button class="btn" type="button" id="addacc" style="width:100%;justify-content:center">Adicionar conta</button>');$('addacc').onclick=function(){hideAll();toast('Login de outra conta disponível na versão final')}};
$('bperm').onclick=permModal;
document.addEventListener('change',function(ev){var t=ev.target;if(t.dataset&&t.dataset.perm){var a=t.dataset.perm.split('|');MX[a[0]][a[1]]=t.checked?1:0;$('hierw').innerHTML=hierHtml();render();toast('Permissão atualizada para '+papel(a[0]).n)}else if(t.dataset&&t.dataset.user){var u=USR.filter(function(x){return x.id==t.dataset.user})[0];u.papel=t.value;aplicaSessao();render();toast(u.n+' agora é '+papel(u.papel).n)}});
$('bview').onclick=function(ev){ev.stopPropagation();hideAll();var cm=document.body.classList.contains('cmp');pop(this,'<b style="font-size:14px">Visualização</b><label class="op"><input type="checkbox" id="vc"'+(cm?' checked':'')+'> Linhas compactas</label>'+(can('ver_analitico')?'<label class="op"><input type="checkbox" id="va"'+(showAn?' checked':'')+'> Mostrar panorama analítico</label>':''));$('vc').onchange=function(){document.body.classList.toggle('cmp',this.checked)};if($('va'))$('va').onchange=function(){showAn=this.checked;aplicaAn()}};
window.Analises={empresas:D,regras:Regras,etapas:ST,liberarDisec:function(id){liberar(id,1)},direcionar:function(id,k){atribui(D[id],k,1)},pode:can,matriz:MX,definirSessao:function(o){var u=USR.filter(function(x){return x.id==o.id})[0];if(!u){u={id:o.id,n:o.nome||o.id,papel:o.papel,i:(o.nome||o.id).slice(0,2).toUpperCase()};USR.push(u)}u.papel=o.papel;if(o.permissoes)u.permissoes=o.permissoes;SES=o.id;aplicaSessao();render()},atualizar:render,
 atualizarEmpresasReais:function(items,owners){
  if(!Array.isArray(items))return;
  D.splice(0,D.length,...items);
  if(owners&&typeof owners==='object')Object.assign(OW,owners);
  S.pg=1;
  render();
 }};


/* A criação parte exclusivamente do botão Nova startup, na Visão Geral.
   A Central de Análises recebe os dados, valida e atualiza sua fila. */
function adtisCadastroPermitido(){return usr().papel==='sa'||usr().papel==='admin'}
function adtisAvisarPermissao(){
 if(window.parent!==window)window.parent.postMessage({tipo:'adtis:permissao-cadastro',permitido:adtisCadastroPermitido()},'*');
}
window.addEventListener('message',function(event){
 if(event.source!==window.parent||!event.data||typeof event.data!=='object')return;
 var msg=event.data;
 if(msg.tipo==='adtis:consultar-permissao'){adtisAvisarPermissao();return}
 if(msg.tipo!=='adtis:registrar-startup')return;
 function responder(ok,erro,saved){window.parent.postMessage({tipo:'adtis:resultado-cadastro',id:msg.id,ok:ok,erro:erro||'',saved:!!saved},'*')}
 if(!adtisCadastroPermitido()){responder(false,'Este perfil não tem permissão para cadastrar startups.');return}
 var entrada=msg.startup||{};
 function clean(v,max){return String(v==null?'':v).trim().replace(/\s+/g,' ').slice(0,max)}
 var nome=clean(entrada.nome,100),setor=clean(entrada.setor,60),cnpj=String(entrada.cnpj||'').replace(/\D/g,''),email=clean(entrada.email,180);
 if(nome.length<2||setor.length<2){responder(false,'Informe o nome e o setor da startup.');return}
 if(D.some(function(e){return e.n.trim().toLocaleLowerCase('pt-BR')===nome.toLocaleLowerCase('pt-BR')})){responder(false,'Esta startup já está cadastrada na fila.');return}
 if(cnpj&&cnpj.length!==14){responder(false,'Informe um CNPJ com 14 dígitos ou deixe em branco.');return}
 if(cnpj&&D.some(function(e){return e.dados&&String(e.dados.cnpj||'').replace(/\D/g,'')===cnpj})){responder(false,'Este CNPJ já pertence a uma empresa cadastrada.');return}
 if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){responder(false,'Informe um e-mail válido.');return}
 var owner=clean(entrada.analista,2);if(!['','AL','MR','JP','CS'].includes(owner))owner='';
 var dados={contato:clean(entrada.contato,100),email:email,telefone:clean(entrada.telefone,24),cnpj:cnpj,observacoes:clean(entrada.observacoes,800),estagio:clean(entrada.estagio,80),site:clean(entrada.site,180),cargo:clean(entrada.cargo,80),prioridade:clean(entrada.prioridade,30),origem:clean(entrada.origem,80),cidade:clean(entrada.cidade,90),objetivo:clean(entrada.objetivo,80),resumo:clean(entrada.resumo,350),fundacao:clean(entrada.fundacao,4),modelo:clean(entrada.modelo,100),publico:clean(entrada.publico,100),problema:clean(entrada.problema,350),canal:clean(entrada.canal,40),decisor:clean(entrada.decisor,45),periodoContato:clean(entrada.periodoContato,45),piloto:clean(entrada.piloto,45),prazo:clean(entrada.prazo,60),necessidade:clean(entrada.necessidade,100),logoEscolha:clean(entrada.logoEscolha,20),logo:(typeof entrada.logo==='string'&&/^data:image\/png;base64,[A-Za-z0-9+/=]{1,160000}$/.test(entrada.logo))?entrada.logo:''};
 D.push({id:D.length,n:nome,s:setor,k:0,o:owner,dt:HJ,f:[0,0,0],lib:0,nota:0,dados:dados,_adtisAdded:true});
 adtisUpdateSectorFilter();
 var salvo=adtisSaveAdded();
 S.st=-1;S.q='';S.att=S.lk=S.dr=S.bl=0;S.se=S.si='';S.ow='__';S.so='rec';S.pg=1;
 $('q').value='';$('fs').selectedIndex=$('fd').selectedIndex=$('fo').selectedIndex=0;$('so').selectedIndex=1;
 render();responder(true,'',salvo);
});
document.addEventListener('click',function(event){if(event.target.closest('[data-conta]'))setTimeout(adtisAvisarPermissao,0)});

aplicaSessao();render();
})();
