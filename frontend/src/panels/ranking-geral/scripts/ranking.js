'use strict';
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const icon = (id,cls='sm')=>`<svg class="ico ${cls}" aria-hidden="true"><use href="#i-${id}"/></svg>`;
const esc = value => String(value ?? '').replace(/[&<>"']/g, ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const FORMATS={Converter:'convert',Desenvolver:'develop',Conectar:'connect',Nutrir:'nurture'};
const CLASS_COLORS={Converter:'#163f46',Desenvolver:'#2d6b72',Conectar:'#69a4a0',Nutrir:'#69b440',none:'#a8cbc9'};
const verticals={'V1':'IFA','V2':'Reativos de diagnóstico','V3':'Insumos médico-hospitalares','V4':'Soluções digitais','V5':'Inovação social','V6':'Outras tecnologias'};
const verticalLabel=v=>verticals[v]||'Não informado';
const verticalText=v=>verticals[v]?v+' — '+verticals[v]:'Não informado';
const asDate=d=>new Date(d+'T12:00:00');
const dateBR=d=>d?asDate(d).toLocaleDateString('pt-BR',{day:'2-digit',month:'short',year:'numeric'}).replace('.',''):'Não informado';
const referenceDay=()=>asDate(window.ADTIS_LIVE?new Date().toISOString().slice(0,10):'2026-11-18');
const daysSince=d=>Math.floor((referenceDay()-asDate(d))/86400000);
const moneyless=v=>v===null||v===undefined?'Não avaliado':Number(v).toLocaleString('pt-BR',{maximumFractionDigits:2,roundingMode:'trunc'});
const classify=(m,a)=> m>=60?(a>=60?'Converter':'Conectar'):(a>=60?'Desenvolver':'Nutrir');
const dimensions=[
 {id:'institucional',title:'Dados institucionais',items:['Razão social e CNPJ','Endereço e território','Dados de constituição']},
 {id:'contatos',title:'Representantes e contatos',items:['Representante legal','Contato principal','Canais de comunicação']},
 {id:'tecnologia',title:'Tecnologia e solução',items:['Descrição da solução','Estágio tecnológico informado','TRL e testes registrados']},
 {id:'mercado',title:'Mercado e negócio',items:['Público-alvo e persona','Modelo de negócios','Tração e mercado']},
 {id:'equipe',title:'Equipe',items:['Equipe principal','Experiências e competências','Responsabilidades']},
 {id:'evidencias',title:'Evidências tecnológicas',items:['Documentos de validação','Registros de testes','Evidências para avaliação']},
 {id:'regulatorio',title:'Documentação regulatória',items:['Situação regulatória declarada','Propriedade intelectual','Documentação aplicável']},
 {id:'avaliacao',title:'Avaliação DISEC',items:['Critérios avaliados','Revisão metodológica','Publicação do resultado']},
 {id:'acompanhamento',title:'Atividades e acompanhamento',items:['Plano de acompanhamento','Atividades e reuniões','Encaminhamentos']},
 {id:'projetos',title:'Projetos e oportunidades',items:['Oportunidades identificadas','Propostas registradas','Parcerias ou projetos']}
];
const pendingItem=(category,title,owner,priority='Média',due='',reason='Item obrigatório ainda não apresentado.',status='Aguardando empresa')=>({category,title,owner,priority,due,reason,status});
const demoCompanies=[
 {id:'EMP-0001',name:'Biovitta Pesquisa',vertical:'V1',city:'Fortaleza, CE',analyst:'Marina Costa',registered:'2026-02-03',evaluation:'Publicada',mat:82,align:91,ready:74,trl:6,coverage:94,documents:12,docPending:0,evidence:0,overdue:0,activities:14,follow:'Ativo',last:'2026-11-15',next:'Prosseguir negociação de piloto',projects:3,history:['Avaliação DISEC publicada','Reunião com equipe âncora','Dossiê técnico validado'],pendings:[]},
 {id:'EMP-0002',name:'NexCare Digital',vertical:'V4',city:'Sobral, CE',analyst:'Carlos Mendes',registered:'2026-03-18',evaluation:'Publicada',mat:76,align:83,ready:88,trl:7,coverage:90,documents:9,docPending:1,evidence:0,overdue:0,activities:9,follow:'Ativo',last:'2026-11-12',next:'Agendar reunião com decisor',projects:2,history:['Avaliação DISEC publicada','Apresentação executiva realizada','Reunião registrada'],pendings:[pendingItem('Documentação','Anexar documento de PI','Empresa','Baixa','2026-12-04','Documento solicitado no dossiê de inovação.')]},
 {id:'EMP-0003',name:'ReagenteLab',vertical:'V2',city:'Maracanaú, CE',analyst:'Aline Rocha',registered:'2026-01-24',evaluation:'Publicada',mat:48,align:81,ready:56,trl:3,coverage:80,documents:7,docPending:2,evidence:1,overdue:1,activities:6,follow:'Aguardando empresa',last:'2026-11-09',next:'Receber relatório de validação',projects:1,history:['Avaliação DISEC publicada','Plano de desenvolvimento criado','Evidência complementar solicitada'],pendings:[pendingItem('Evidências','Relatório de validação laboratorial','Empresa','Alta','2026-11-10','Falta evidência para próxima revisão.','Aguardando evidência'),pendingItem('Documentação','Comprovante de registro solicitado','Empresa','Média','2026-12-03'),pendingItem('Atividades','Responder solicitação do analista','Empresa','Alta','2026-11-14','Prazo registrado no plano de acompanhamento.')]},
 {id:'EMP-0004',name:'MedForge Insumos',vertical:'V3',city:'Eusébio, CE',analyst:'Marina Costa',registered:'2026-05-05',evaluation:'Publicada',mat:88,align:47,ready:71,trl:7,coverage:91,documents:11,docPending:0,evidence:0,overdue:0,activities:5,follow:'Ativo',last:'2026-11-02',next:'Conectar a potenciais parceiros',projects:4,history:['Avaliação DISEC publicada','Parceiro identificado','Apresentação institucional enviada'],pendings:[]},
 {id:'EMP-0005',name:'Soma Inovação Social',vertical:'V5',city:'Crato, CE',analyst:'João Farias',registered:'2026-04-10',evaluation:'Publicada',mat:42,align:46,ready:38,trl:2,coverage:67,documents:4,docPending:2,evidence:1,overdue:0,activities:2,follow:'Pausado',last:'2026-08-29',next:'Revisitar proposta de MVP',projects:0,history:['Avaliação DISEC publicada','Recomendação de MVP registrada'],pendings:[pendingItem('Documentação','Complementar dados de equipe','Empresa','Média','2026-12-08'),pendingItem('Evidências','Enviar evidência da prova de conceito','Empresa','Média','2026-12-12')]},
 {id:'EMP-0006',name:'Orion Biofármacos',vertical:'V1',city:'Fortaleza, CE',analyst:'Carlos Mendes',registered:'2026-02-19',evaluation:'Publicada',mat:92,align:72,ready:81,trl:8,coverage:97,documents:16,docPending:0,evidence:0,overdue:0,activities:18,follow:'Ativo',last:'2026-11-17',next:'Avaliar proposta de colaboração',projects:3,history:['Avaliação DISEC publicada','Reunião de negociação realizada','Proposta de colaboração recebida'],pendings:[]},
 {id:'EMP-0007',name:'CicloVida Tecnologia',vertical:'V4',city:'Juazeiro do Norte, CE',analyst:'João Farias',registered:'2026-06-01',evaluation:'Publicada',mat:39,align:74,ready:51,trl:3,coverage:76,documents:6,docPending:2,evidence:2,overdue:0,activities:7,follow:'Aguardando empresa',last:'2026-11-04',next:'Concluir apresentação do protótipo',projects:1,history:['Avaliação DISEC publicada','Mentoria de negócio registrada','Documentação solicitada'],pendings:[pendingItem('Evidências','Apresentar teste funcional','Empresa','Alta','2026-11-28','Necessário para reavaliação tecnológica.','Aguardando evidência'),pendingItem('Documentação','Completar estrutura societária','Empresa','Baixa','2026-12-14')]},
 {id:'EMP-0008',name:'Integra Saúde',vertical:'V4',city:'Fortaleza, CE',analyst:'Aline Rocha',registered:'2026-04-07',evaluation:'Publicada',mat:69,align:53,ready:64,trl:5,coverage:86,documents:8,docPending:1,evidence:0,overdue:2,activities:3,follow:'Ativo',last:'2026-10-23',next:'Retomar contato com prospect',projects:2,history:['Avaliação DISEC publicada','Prospecção de parceria registrada'],pendings:[pendingItem('Atividades','Retornar contato de parceria','Equipe interna','Alta','2026-11-02','Prazo do encaminhamento expirado.','Aguardando equipe interna'),pendingItem('Atividades','Validar agenda de conversa','Equipe interna','Média','2026-11-10','Atividade aberta sem conclusão.','Aguardando equipe interna'),pendingItem('Documentação','Atualizar dados de mercado','Empresa','Baixa','2026-12-05')]},
 {id:'EMP-0009',name:'ClariMed Diagnósticos',vertical:'V2',city:'Caucaia, CE',analyst:'Marina Costa',registered:'2026-07-30',evaluation:'Em avaliação',mat:null,align:null,ready:null,trl:4,coverage:79,documents:7,docPending:2,evidence:2,overdue:0,activities:3,follow:'Ativo',last:'2026-11-14',next:'Receber evidências para análise',projects:1,history:['Análise técnica iniciada','Evidências adicionais solicitadas','Cadastro recebido'],pendings:[pendingItem('Evidências','Enviar laudo técnico','Empresa','Alta','2026-11-27','Evidência solicitada para avaliação DISEC.','Aguardando evidência'),pendingItem('Documentação','Anexar documentação do produto','Empresa','Média','2026-12-11')]},
 {id:'EMP-0010',name:'EcoSUS Soluções',vertical:'V5',city:'Quixadá, CE',analyst:'João Farias',registered:'2026-10-12',evaluation:'Sem avaliação',mat:null,align:null,ready:null,trl:null,coverage:51,documents:2,docPending:3,evidence:0,overdue:0,activities:0,follow:'Não iniciado',last:'2026-10-12',next:'Completar cadastro de empresa',projects:0,history:['Cadastro inicial recebido'],pendings:[pendingItem('Cadastro','Completar campos de tecnologia','Empresa','Alta','2026-12-02'),pendingItem('Documentação','Enviar contrato social','Empresa','Média','2026-12-10'),pendingItem('Cadastro','Informar contato técnico','Empresa','Média','2026-12-02')]},
 {id:'EMP-0011',name:'NeuroTrack Analytics',vertical:'V4',city:'Fortaleza, CE',analyst:'Carlos Mendes',registered:'2026-09-05',evaluation:'Em revisão',mat:null,align:null,ready:null,trl:5,coverage:89,documents:10,docPending:0,evidence:1,overdue:0,activities:5,follow:'Ativo',last:'2026-11-16',next:'Concluir revisão metodológica',projects:2,history:['Avaliação submetida à revisão','Entrevista DISEC concluída','Evidências conferidas'],pendings:[pendingItem('Avaliação','Concluir revisão da avaliação','Equipe interna','Alta','2026-11-24','Resultado não está publicado.','Aguardando equipe interna')]},
 {id:'EMP-0012',name:'OxiNova Equipamentos',vertical:'V3',city:'Maranguape, CE',analyst:'Aline Rocha',registered:'2026-08-08',evaluation:'Aguardando evidências',mat:null,align:null,ready:null,trl:3,coverage:61,documents:5,docPending:2,evidence:3,overdue:1,activities:4,follow:'Aguardando empresa',last:'2026-09-28',next:'Solicitar atualização técnica',projects:0,history:['Solicitação de evidência registrada','Análise de documentos iniciada','Cadastro empresarial recebido'],pendings:[pendingItem('Evidências','Entregar protocolo de testes','Empresa','Alta','2026-10-30','Prazo de envio expirado.','Aguardando evidência'),pendingItem('Documentação','Anexar especificação do produto','Empresa','Média','2026-12-03')]},
 {id:'EMP-0013',name:'Alento Pesquisa Clínica',vertical:'V6',city:'Sobral, CE',analyst:'Marina Costa',registered:'2026-11-10',evaluation:'Sem avaliação',mat:null,align:null,ready:null,trl:null,coverage:34,documents:1,docPending:4,evidence:0,overdue:0,activities:0,follow:'Não iniciado',last:'2026-11-10',next:'Validar cadastro e contatos',projects:0,history:['Cadastro inicial recebido'],pendings:[pendingItem('Cadastro','Informar representante legal','Empresa','Alta','2026-11-30'),pendingItem('Cadastro','Preencher descrição da solução','Empresa','Alta','2026-12-02'),pendingItem('Documentação','Enviar documentação básica','Empresa','Média','2026-12-09')]},
 {id:'EMP-0014',name:'VetorIA Saúde',vertical:'V4',city:'Itapipoca, CE',analyst:'Carlos Mendes',registered:'2026-10-27',evaluation:'Sem avaliação',mat:null,align:null,ready:null,trl:null,coverage:43,documents:1,docPending:3,evidence:0,overdue:0,activities:1,follow:'Não iniciado',last:'2026-11-01',next:'Completar dados de mercado',projects:0,history:['Cadastro empresarial recebido','Perfil inicial alterado'],pendings:[pendingItem('Cadastro','Completar modelo de negócios','Empresa','Média','2026-12-08'),pendingItem('Documentação','Anexar termo necessário','Empresa','Baixa','2026-12-12')]},
 {id:'EMP-0015',name:'Lumina Reativos',vertical:'V2',city:'Eusébio, CE',analyst:'Aline Rocha',registered:'2026-05-22',evaluation:'Publicada',mat:58,align:55,ready:49,trl:4,coverage:88,documents:9,docPending:0,evidence:0,overdue:1,activities:5,follow:'Pausado',last:'2026-09-15',next:'Reabrir acompanhamento para MVP',projects:0,history:['Avaliação DISEC publicada','Encontro de mentoria concluído'],pendings:[pendingItem('Atividades','Atualizar cronograma de desenvolvimento','Empresa','Média','2026-10-14','Atividade de acompanhamento vencida.')]},
 {id:'EMP-0016',name:'BioLink Estratégia',vertical:'V1',city:'Fortaleza, CE',analyst:'João Farias',registered:'2026-07-04',evaluation:'Aguardando publicação',mat:null,align:null,ready:null,trl:6,coverage:92,documents:10,docPending:0,evidence:0,overdue:0,activities:7,follow:'Ativo',last:'2026-11-08',next:'Aguardar publicação autorizada',projects:1,history:['Revisão final concluída','Avaliação aprovada internamente','Entrevista registrada'],pendings:[pendingItem('Avaliação','Autorizar publicação do resultado','Equipe interna','Média','2026-11-26','Avaliação não publicada.','Aguardando equipe interna')]}
];
function buildMatrix(c){if(window.ADTIS_LIVE&&c._real&&c.coverage==null)return dimensions.map(d=>({title:d.title,items:d.items.map(label=>({label,status:'na'}))}));
 const all=dimensions.flatMap((d,di)=>d.items.map((label,ix)=>({di,ix,label,na:c.vertical==='V5'&&di===6&&ix>=1})));
 const eligible=all.filter(x=>!x.na);
 const filled=Math.round(c.coverage/100*eligible.length);
 const missingCount=eligible.length-filled;
 // Distribuição determinística para o protótipo: apenas itens aplicáveis entram no denominador.
 const seed=Number(c.id.slice(-2));
 const ordered=[...eligible].sort((a,b)=>{
   const ha=(a.di*19+a.ix*11+seed*7)%43;
   const hb=(b.di*19+b.ix*11+seed*7)%43;
   return ha-hb||a.di-b.di||a.ix-b.ix;
 });
 const missing=new Set(ordered.slice(0,missingCount).map(x=>`${x.di}:${x.ix}`));
 return dimensions.map((d,di)=>({title:d.title,items:d.items.map((label,ix)=>{
   const key=`${di}:${ix}`;
   if(c.vertical==='V5'&&di===6&&ix>=1)return {label,status:'na'};
   if(di===7&&c.evaluation==='Sem avaliação')return {label,status:'missing'};
   if(di===7&&!c.published&&ix===2)return {label,status:'missing'};
   if(di===8&&c.follow==='Não iniciado')return {label,status:'missing'};
   if(missing.has(key))return {label,status:'missing'};
   const status=c.evaluation==='Em revisão'&&di===7?'review':
     (di===7&&c.evaluation!=='Sem avaliação'&&!c.published)?'review':
     (di%4===0||(c.published&&di===7))?'verified':'informed';
   return {label,status};
 })}));
}
function coverageOf(c){if(window.ADTIS_LIVE&&c._real&&c.coverage==null)return null;const items=buildMatrix(c).flatMap(x=>x.items).filter(x=>x.status!=='na');return Math.round(100*items.filter(x=>x.status!=='missing').length/items.length);}
// Os dados de demonstração não são avaliações recalculadas: não publicar notas parciais ou presumidas.
for(const c of demoCompanies){c.published=c.evaluation==='Publicada'; c.classification=c.published?classify(c.mat,c.align):null;c.score=c.published?+(c.mat*.4+c.align*.4+c.ready*.2).toFixed(1):null;c.pendingCount=c.pendings.length;c.completeness=c.coverage;}
const publishDates={1:'2026-10-27',2:'2026-10-16',3:'2026-09-29',4:'2026-10-07',5:'2026-08-22',6:'2026-11-05',7:'2026-10-09',8:'2026-09-10',15:'2026-08-19'};
for(const c of demoCompanies)c.evaluatedAt=c.published?publishDates[Number(c.id.slice(-2))]:null;
const ranked=demoCompanies.filter(c=>c.published).sort((a,b)=>b.score-a.score||a.name.localeCompare(b.name,'pt-BR'));
ranked.forEach((c,i)=>c.rank=i+1);
const state={tab:'all',search:'',filters:{vertical:'',classification:'',evaluation:'',pending:'',follow:'',analyst:'',completeness:'',period:'',city:'',sector:'',maturity:'',project:''},sort:'score',page:1,pageSize:8,selected:new Set(),columns:new Set(['rank','classification','situation','score','pending','action']),drawerId:null,drawerTab:'summary',pendingCategory:'Todas',pendingSeverity:'all',matrixOnlyMissing:false,matrixExpandAll:false,error:false};
const cols=[{id:'rank',name:'Posição',width:64},{id:'company',name:'Empresa',locked:true,width:232},{id:'vertical',name:'Vertical',width:160},{id:'classification',name:'Classificação',width:124},{id:'situation',name:'Situação',width:154},{id:'mat',name:'Maturidade',width:118},{id:'align',name:'Alinhamento',width:125},{id:'ready',name:'Prontidão',width:125},{id:'score',name:'Nota DISEC',width:172},{id:'completeness',name:'Cadastro',width:150},{id:'documents',name:'Documentos',width:145},{id:'pending',name:'Pendências',width:213},{id:'follow',name:'Acompanhamento',width:175},{id:'last',name:'Última atividade',width:170},{id:'analyst',name:'Analista responsável',width:175},{id:'evaldate',name:'Última avaliação',width:175},{id:'trl',name:'TRL informado',width:140},{id:'opportunities',name:'Oportunidades',width:160},{id:'next',name:'Próximo encaminhamento',width:295},{id:'overdue',name:'Atividades atrasadas',width:170},{id:'action',name:'Ação',width:100}];
const filterDefs=[['vertical','Vertical'],['classification','Classificação'],['evaluation','Avaliação'],['pending','Pendências'],['follow','Acompanhamento'],['analyst','Analista'],['completeness','Completude'],['period','Movimentação'],['city','Localização'],['maturity','Maturidade'],['project','Oportunidades']];
function toast(title,detail=''){const root=$('#toasts');const el=document.createElement('div');el.className='toast';el.innerHTML=icon('info')+`<div><strong>${esc(title)}</strong>${detail?`<span>${esc(detail)}</span>`:''}</div>`;root.appendChild(el);setTimeout(()=>el.remove(),3800)}
function badge(label,klass='none'){return `<span class="badge ${klass}">${esc(label)}</span>`}
function classBadge(c){return c.published?badge(c.classification,FORMATS[c.classification]):badge('Sem classificação','none')}
function evaluationBadge(c){return badge(c.evaluation,c.published?'good':c.evaluation==='Sem avaliação'?'none':c.evaluation==='Em revisão'||c.evaluation==='Aguardando publicação'?'review':'wait')}
function followBadge(c){return badge(c.follow,c.follow==='Ativo'?'good':c.follow==='Aguardando empresa'?'wait':'none')}
function sparkline(values,color){const width=124,height=60,pad=6;const max=Math.max(...values,1),min=Math.min(...values,0);const range=Math.max(max-min,1);const gid=`g${String(color).replace(/[^a-zA-Z0-9]/g,'')}`;const pts=values.map((v,i)=>{const x=pad+i*((width-pad*2)/(values.length-1));const y=height-pad-((v-min)/range)*(height-pad*2);return `${x},${y}`}).join(' ');const area=`${pad},${height-pad} ${pts} ${width-pad},${height-pad}`;return `<svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="${gid}" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stop-color="${color}" stop-opacity=".18"/><stop offset="100%" stop-color="${color}" stop-opacity="0"/></linearGradient></defs><polygon points="${area}" fill="url(#${gid})"/><polyline points="${pts}" fill="none" stroke="${color}" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`}
function activityLine(values,color){
  // SVG em coordenadas reais do espaço disponível: círculos e linhas não são esticados.
  const host=document.getElementById('activityChart');
  const rect=host?host.getBoundingClientRect():null;
  const width=Math.max(280,Math.round((rect&&rect.width)||600));
  const height=Math.max(145,Math.round((rect&&rect.height)||175));
  const left=30,right=18,top=12,bottom=height-14;
  const ceiling=Math.max(15,Math.ceil(Math.max(1,...values)/5)*5);
  const f=n=>Number(n.toFixed(2));
  const valueToY=v=>bottom-(v/ceiling)*(bottom-top);
  const pts=values.map((v,i)=>({x:left+i*(width-left-right)/(values.length-1),y:valueToY(v),value:v}));
  // Cubic Bézier com controle por vizinhos: curva suave sem extremos artificiais.
  const line=pts.reduce((d,p,i)=>{
    if(i===0)return 'M '+f(p.x)+' '+f(p.y);
    const a=pts[i-1],before=pts[Math.max(0,i-2)],after=pts[Math.min(pts.length-1,i+1)];
    const c1x=a.x+(p.x-before.x)/6,c1y=a.y+(p.y-before.y)/6;
    const c2x=p.x-(after.x-a.x)/6,c2y=p.y-(after.y-a.y)/6;
    return d+' C '+[f(c1x),f(c1y),f(c2x),f(c2y),f(p.x),f(p.y)].join(' ');
  },'');
  const area=line+' L '+f(pts[pts.length-1].x)+' '+bottom+' L '+left+' '+bottom+' Z';
  const ticks=[0,5,10,15].filter(v=>v<=ceiling);
  const grids=ticks.map(v=>{
    const y=f(valueToY(v));
    return '<line x1="'+left+'" x2="'+(width-right)+'" y1="'+y+'" y2="'+y+'" stroke="#dceae5" stroke-width="1" stroke-dasharray="4 6"/>'
      +'<text x="'+(left-9)+'" y="'+(y+3.8)+'" font-family="Plus Jakarta Sans,system-ui,sans-serif" font-size="10.5" font-weight="600" text-anchor="end" fill="#68887d">'+v+'</text>';
  }).join('');
  const months=['Jun','Jul','Ago','Set','Out','Nov'];
  const dots=pts.map((p,i)=>'<g><circle cx="'+f(p.x)+'" cy="'+f(p.y)+'" r="'+(i===pts.length-1?5.2:4.2)+'" fill="#fff" stroke="'+color+'" stroke-width="'+(i===pts.length-1?2.8:2.4)+'"/><title>'+months[i]+': '+p.value+' startups</title></g>').join('');
  return '<svg viewBox="0 0 '+width+' '+height+'" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Tendência ilustrativa mensal de startups no fluxo, de junho a novembro" style="display:block;width:100%;height:100%">'
    +'<defs><linearGradient id="gradActivity" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stop-color="#25a77f" stop-opacity=".27"/><stop offset="70%" stop-color="#65cba5" stop-opacity=".11"/><stop offset="100%" stop-color="#65cba5" stop-opacity="0"/></linearGradient></defs>'
    +grids+'<path d="'+area+'" fill="url(#gradActivity)"/>'
    +'<path d="'+line+'" fill="none" stroke="'+color+'" stroke-width="3.3" stroke-linecap="round" stroke-linejoin="round"/>'
    +dots+'</svg>';
}
function observeActivityChart(values,color){
  const box=document.getElementById('activityChart');
  if(!box||box.__adtisResizeRegistered||!window.ResizeObserver)return;
  box.__adtisResizeRegistered=true;
  const observer=new ResizeObserver(()=>{
    const w=Math.round(box.clientWidth),h=Math.round(box.clientHeight);
    if(w<100||h<100)return;
    const size=w+'x'+h;
    if(box.__adtisLastDrawSize===size)return;
    box.__adtisLastDrawSize=size;
    box.innerHTML=activityLine(values,color);
  });
  observer.observe(box);
}

// As séries abaixo ilustram tendências no protótipo: não representam histórico real.
function renderKpiLine(values, color, uid){
  const w=168,h=62,xPad=5,yPad=7;
  const hi=Math.max(...values),lo=Math.min(...values);
  const range=Math.max(1,hi-lo);
  const xy=values.map((v,i)=>[xPad+i*(w-2*xPad)/(values.length-1),h-yPad-(v-lo)/range*(h-2*yPad)]);
  const points=xy.map(([x,y])=>`${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const fillPoints=`${xPad},${h-yPad} ${points} ${w-xPad},${h-yPad}`;
  const last=xy[xy.length-1];
  return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="Tendência ilustrativa em seis períodos"><defs><linearGradient id="kpi-area-${uid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${color}" stop-opacity=".21"/><stop offset="100%" stop-color="${color}" stop-opacity="0"/></linearGradient></defs><line x1="${xPad}" y1="${h-yPad}" x2="${w-xPad}" y2="${h-yPad}" stroke="#e5ede9" stroke-width="1"/><polygon points="${fillPoints}" fill="url(#kpi-area-${uid})"/><polyline points="${points}" fill="none" stroke="${color}" stroke-width="3.1" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="3.9" fill="#fff" stroke="${color}" stroke-width="2.5"/></svg>`;
}
function buildKpis(){
  const total=demoCompanies.length;
  const published=demoCompanies.filter(c=>c.published).length;
  const pending=demoCompanies.filter(c=>c.pendingCount>0).length;
  const unrated=demoCompanies.filter(c=>c.evaluation==='Sem avaliação').length;
  const inReview=demoCompanies.filter(c=>!c.published&&c.evaluation!=='Sem avaliação').length;
  const incomplete=demoCompanies.filter(c=>c.completeness!=null&&c.completeness<90).length;
  const docs=demoCompanies.filter(c=>c.docPending>0).length;
  const followed=demoCompanies.filter(c=>c.follow==='Ativo').length;
  const data=[
    {title:'Empresas no recorte',num:total,pill:'Base completa',color:'#14574b',tint:'#e3f3ec',ic:'building',mode:'all',curve:[9,11,12,13,14,total]},
    {title:'Avaliações publicadas',num:published,pill:`${Math.round(published/(total||1)*100)}% do total`,color:'#2d6b72',tint:'#e5f2f1',ic:'check',mode:'published',curve:[4,5,5,7,8,published]},
    {title:'Empresas com pendências',num:pending,pill:`${Math.round(pending/(total||1)*100)}% da base`,color:'#8a4d0a',tint:'#fff1df',ic:'alert',mode:'anypending',curve:[15,15,14,14,13,pending]},
    {title:'Sem avaliação',num:unrated,pill:`${Math.round(unrated/(total||1)*100)}% do total`,color:'#526661',tint:'#eef3f1',ic:'file',mode:'none',curve:[7,6,5,5,4,unrated]},
    {title:'Em avaliação / revisão',num:inReview,pill:'Em andamento',color:'#8a4d0a',tint:'#fff2e1',ic:'activity',mode:'active',curve:[1,2,2,3,3,inReview]},
    {title:'Cadastro com lacunas',num:incomplete,pill:'A completar',color:'#276b59',tint:'#e7f5ee',ic:'sliders',mode:'incomplete',curve:[15,14,13,12,11,incomplete]},
    {title:'Documentos pendentes',num:docs,pill:'Documentação',color:'#8a4d0a',tint:'#fff0de',ic:'file',mode:'docs',curve:[14,14,12,12,11,docs]},
    {title:'Acompanhamento ativo',num:followed,pill:'Em andamento',color:'#006c56',tint:'#e2f5ec',ic:'activity',mode:'follow',curve:[3,4,5,5,6,followed]}
  ];
  $('#kpiGrid').innerHTML=data.map((k,index)=>`<button type="button" class="kpi" data-kpi="${k.mode}" style="--kpi-color:${k.color};--kpi-tint:${k.tint}" title="Filtrar por ${k.title}"><div class="kpi-head"><span class="kpi-icon">${icon(k.ic)}</span><span class="kpi-title">${k.title}</span></div><div class="kpi-analysis"><div class="kpi-metric"><strong class="kpi-value">${k.num.toLocaleString('pt-BR')}</strong><span class="kpi-context">${k.pill}</span></div><div class="kpi-mini-chart">${window.ADTIS_LIVE?'<span>Sem série temporal registrada</span>':renderKpiLine(k.curve,k.color,index)+'<span>Tendência ilustrativa</span>'}</div></div></button>`).join('');
  $$('[data-kpi]').forEach(el=>el.addEventListener('click',()=>applyKpi(el.dataset.kpi)));
}
function applyKpi(mode){clearFilters(false);if(mode==='published')state.filters.evaluation='published';if(mode==='active')state.filters.evaluation='active';if(mode==='none')state.filters.evaluation='none';if(mode==='incomplete')state.filters.completeness='loworMedium';if(mode==='docs'||mode==='anypending')state.filters.pending=mode==='docs'?'docs':'any';if(mode==='late')state.filters.pending='late';if(mode==='follow')state.filters.follow='Ativo';syncFilterInputs();state.tab='all';switchTab('all');renderTable();$('#workspace').scrollIntoView({behavior:'smooth',block:'start'})}
function renderCharts(){const counts=Object.fromEntries(['Converter','Desenvolver','Conectar','Nutrir','none'].map(k=>[k,demoCompanies.filter(c=>k==='none'?!c.published:c.classification===k).length]));const total=demoCompanies.length,denominator=total||1;$('#distributionBar').innerHTML=Object.keys(counts).map(k=>`<button class="segment" style="width:${counts[k]/denominator*100}%;background:${CLASS_COLORS[k]}" title="${k==='none'?'Sem avaliação publicada':k}: ${counts[k]}" data-cls="${k}"></button>`).join('');$('#distributionLegend').innerHTML=Object.keys(counts).map(k=>`<button class="dist-item" data-cls="${k}"><span class="squad" style="--c:${CLASS_COLORS[k]}"></span><span>${k==='none'?'Sem avaliação publicada':k}</span><strong>${counts[k]}</strong></button>`).join('');$$('[data-cls]').forEach(e=>e.addEventListener('click',()=>{clearFilters(false);state.filters.classification=e.dataset.cls;syncFilterInputs();switchTab('all');renderTable();$('#workspace').scrollIntoView({behavior:'smooth'})}));
const published=demoCompanies.filter(x=>x.published).length;const active=demoCompanies.filter(x=>!x.published&&x.evaluation!=='Sem avaliação').length;const untouched=total-published-active;$('#donutNumber').textContent=total;$('#evalDonut').style.setProperty('--p1',`${published/denominator*100}%`);$('#evalDonut').style.setProperty('--p2',`${(published+active)/denominator*100}%`);$('#evalDonut').dataset.pct=`${Math.round(published/denominator*100)}%`;$('#evaluationStatusList').innerHTML=[['Publicadas',published,'#19454c'],['Em andamento',active,'#69a4a0'],['Sem avaliação',untouched,'#fbae3d']].map(x=>`<div class="status-line"><span><span class="circle" style="--dot:${x[2]}"></span>${x[0]}</span><b>${x[1]} <span style="color:#9aa9ad;font-size:13px;font-weight:650">(${Math.round(x[1]/denominator*100)}%)</span></b></div>`).join('');
const verticalDescriptions = {
 V1:'Ingredientes usados na fabricação de medicamentos e em processos farmacêuticos.',
 V2:'Reagentes, testes e tecnologias para diagnóstico in vitro (IVD) e análises laboratoriais.',
 V3:'Materiais, dispositivos e insumos utilizados no atendimento e na rotina hospitalar.',
 V4:'Softwares, plataformas e soluções baseadas em dados para serviços e processos de saúde.',
 V5:'Iniciativas para ampliar acesso, inclusão e impacto social em saúde.',
 V6:'Agrupamento demonstrativo para soluções fora das áreas anteriores; depende de validação do catálogo.'
};
$('#verticalLegend').innerHTML=`<div class="vertical-context"><div><strong>O que são as verticais?</strong><span>Áreas de atuação utilizadas para agrupar as empresas cadastradas.</span></div><span class="vertical-hint">Selecione uma vertical para filtrar as empresas</span></div>`;
const vc=Object.keys(verticals).map(v=>({code:v,name:verticals[v],count:demoCompanies.filter(c=>c.vertical===v).length,description:verticalDescriptions[v]}));
const verticalPalette={V1:'#0C9B93',V2:'#376FCD',V3:'#13AA7F',V4:'#D29A21',V5:'#C66F92',V6:'#667B8C'};
const vmax=Math.max(1,...vc.map(x=>x.count));
$('#verticalChart').innerHTML=vc.map(x=>`<button type="button" class="vertical-row" data-vertical-row="${x.code}" title="${esc(x.code+' — '+x.description)}"><span class="vertical-main"><span class="vertical-name"><b class="vertical-code">${x.code}</b><strong>${esc(x.name)}</strong></span><span class="vertical-description">${esc(x.description)}</span></span><span class="vertical-right"><span class="vertical-progress"><span style="width:${x.count/vmax*100}%;--adtis-vertical-color:${verticalPalette[x.code]||'#09896a'}"></span></span><span class="vertical-quant"><strong>${x.count}</strong><span> empresas</span><small>${Math.round(x.count/(total||1)*100)}%</small></span></span></button>`).join('');
$$('[data-vertical-row]').forEach(btn=>btn.addEventListener('click',()=>{clearFilters(false);state.filters.vertical=btn.dataset.verticalRow;syncFilterInputs();switchTab('all');renderTable();$('#workspace').scrollIntoView({behavior:'smooth',block:'start'});}));
const groups=[['Abaixo de 60%',demoCompanies.filter(c=>c.completeness!=null&&c.completeness<60).length,'#d48822'],['De 60% a 89%',demoCompanies.filter(c=>c.completeness!=null&&c.completeness>=60&&c.completeness<90).length,'#69a4a0'],['90% ou mais',demoCompanies.filter(c=>c.completeness!=null&&c.completeness>=90).length,'#008269']];$('#coverageChart').innerHTML=groups.map(([n,k,c])=>`<div class="stack-row"><div class="stack-header"><span>${n}</span><b>${k} empresa${k===1?'':'s'}</b></div><div class="track"><div class="fill" style="width:${k/(total||1)*100}%;background:${c}"></div></div></div>`).join('');
if(window.ADTIS_LIVE){
  $('#activityTotal').textContent='—';
  $('#activitySubtitle').textContent='Série histórica não disponível';
  $('#activityDelta').textContent='Sem tendência calculada';
  $('#activityChart').innerHTML='<div style="padding:30px 14px;text-align:center;color:#4a625d">Não há histórico temporal suficiente para este gráfico.</div>';
 }else{
  const values=[7,8,9,9,11,14],flowTotal=14;
  $('#activityTotal').textContent=flowTotal;
  $('#activitySubtitle').textContent='Distribuídas em 4 etapas';
  $('#activityDelta').textContent='+3 na semana';
  $('#activityChart').innerHTML=activityLine(values,'#005e49');observeActivityChart(values,'#005e49');
 }}
function match(c){const f=state.filters;const q=state.search.trim().toLocaleLowerCase('pt-BR');if(f.completeness&&c.completeness===null)return false;if(q&&!`${c.name} ${c.id} ${c.vertical} ${verticalLabel(c.vertical)} ${c.sector||''} ${c.city} ${c.analyst}`.toLocaleLowerCase('pt-BR').includes(q))return false;if(f.vertical&&c.vertical!==f.vertical)return false;if(f.classification&&(f.classification==='none'?c.published:c.classification!==f.classification))return false;if(f.evaluation&&(f.evaluation==='published'?!c.published:f.evaluation==='none'?c.evaluation!=='Sem avaliação':c.published||c.evaluation==='Sem avaliação'))return false;if(f.pending&&(f.pending==='any'?c.pendingCount===0:f.pending==='docs'?c.docPending===0:f.pending==='late'?c.overdue===0:c.pendingCount!==0))return false;if(f.follow&&f.follow!==c.follow)return false;if(f.analyst&&f.analyst!==c.analyst)return false;if(f.completeness&&(f.completeness==='low'?c.completeness>=60:f.completeness==='medium'?(c.completeness<60||c.completeness>=90):f.completeness==='high'?c.completeness<90:c.completeness>=90))return false;if(f.period&&(f.period==='inactive'?daysSince(c.last)<=60:daysSince(c.last)>+f.period))return false;if(f.city&&c.city!==f.city)return false;if(f.sector&&c.sector!==f.sector)return false;if(f.maturity&&(f.maturity==='na'?c.mat!==null:f.maturity==='high'?(c.mat===null||c.mat<60):(c.mat===null||c.mat>=60)))return false;if(f.project&&(f.project==='yes'?c.projects===0:c.projects!==0))return false;return true;}
function selectedList(){return demoCompanies.filter(c=>state.selected.has(c.id));}
function filtered(){const a=demoCompanies.filter(match);const s=state.sort;return a.sort((a,b)=>{if(s==='name')return a.name.localeCompare(b.name,'pt-BR');if(s==='recent')return b.last.localeCompare(a.last);if(s==='complete')return b.completeness-a.completeness||a.name.localeCompare(b.name);if(s==='pending')return b.pendingCount-a.pendingCount||b.overdue-a.overdue;const key={score:'score',mat:'mat',align:'align',ready:'ready'}[s];if(key){if(a[key]===null)return b[key]===null?a.name.localeCompare(b.name):1;if(b[key]===null)return -1;return b[key]-a[key]||a.name.localeCompare(b.name)}return 0;});}
function rowCell(c,id){switch(id){case 'rank':return c.rank?`<span class="rank-num ${c.rank===1?'first':c.rank===2?'second':c.rank===3?'third':'other'}" title="Posição ${c.rank} entre as avaliações publicadas${c._real?` · versão DISEC ${esc(c.methodVersion??'não informada')}`:''}">${c.rank}º</span>`:`<span class="rank-unavailable" title="Sem avaliação publicada: não participa do ranking">—</span>`;case 'company':return `<div class="company-cell"><div class="company-letter" style="--ac:${c.vertical==='V4'?'#e5f0ef':c.vertical==='V5'?'#f0f6d7':'#e4f4e9'};--tx:${c.vertical==='V4'?'#29636c':c.vertical==='V5'?'#084433':'#096246'}">${esc(c.name.split(' ').map(x=>x[0]).slice(0,2).join(''))}</div><div><button class="company-name" data-open="${c.id}">${esc(c.name)}</button><span class="company-meta">${c.id} · ${c.vertical||'Sem vertical'} · ${esc(c.city)}</span></div></div>`;case 'vertical':return `<b style="color:#39606c;font-size:15px">${c.vertical||'—'}</b><span class="secondary-text" title="${esc(verticalLabel(c.vertical))}">${esc(verticalLabel(c.vertical))}</span>`;case 'classification':return `<span class="ranking-trail ${c.published?FORMATS[c.classification]:'none'}">${esc(c.published?c.classification:'Sem classificação')}</span>`;case 'situation':return `<span class="ranking-status ${c.published?'published':c.evaluation==='Sem avaliação'?'not-started':c.evaluation==='Aguardando publicação'?'awaiting':'under-review'}"><i aria-hidden="true"></i>${esc(c.evaluation)}</span>`;case 'mat':case 'align':case 'ready':return c[id]===null?`<span class="score muted">Não avaliado</span>`:`<span class="score">${moneyless(c[id])}</span>`;case 'score':return !c.published?`<span class="disec-unpublished">Não publicada</span>`:`<div class="disec-clean" title="Nota DISEC publicada: ${moneyless(c.score)} de 100"><div class="disec-clean-number"><strong>${moneyless(c.score)}</strong><small>/100${c._real&&c.methodVersion?` · DISEC v${esc(c.methodVersion)}`:''}</small></div><div class="disec-clean-track" role="progressbar" aria-valuenow="${c.score}" aria-valuemin="0" aria-valuemax="100" aria-label="Nota DISEC: ${moneyless(c.score)} de 100"><span style="width:${Math.max(0,Math.min(100,c.score))}%"></span></div></div>`;case 'completeness':return c.completeness===null?'<span class="score muted">Não informado</span>':`<div class="progress-cell"><div class="microtrack"><span style="width:${c.completeness}%"></span></div><b>${c.completeness}%</b></div>`;case 'documents':return `<span class="score">${c.documents??'Não informado'}</span> <span style="font-size:13px;color:#56717e">${c.documents===null?'':'recebidos'}</span>${c.docPending?`<span class="secondary-text" style="color:#813a13">${c.docPending} pendente${c.docPending>1?'s':''}</span>`:''}`;case 'pending':return `<span class="pending-tag ${c.pendingCount?'has-pending':'no-pending'}">${c.pendingCount} ${c.pendingCount===1?'pendência':'pendências'}</span>${c.overdue?`<span class="late-tag">${c.overdue} ${c.overdue>1?'atrasos':'atraso'}</span>`:''}`;case 'follow':return followBadge(c);case 'last':return `<span style="white-space:nowrap">${dateBR(c.last)}</span>`;case 'analyst':return esc(c.analyst);case 'evaldate':return c.evaluatedAt?dateBR(c.evaluatedAt):'Não publicado';case 'trl':return c.trl??'Não informado';case 'opportunities':return c.projects;case 'next':return esc(c.next);case 'overdue':return `<span class="${c.overdue?'count-alert':'count-muted'}">${c.overdue}</span>`;case 'action':return `<button class="action-link" data-open="${c.id}">Detalhes ${icon('arrow','xs')}</button>`;default:return ''}}
function headLabel(c){return esc(c.name)}
function renderTable(){if(state.tab!=='all')return;const a=filtered();const total=a.length;const pageCount=Math.max(1,Math.ceil(total/state.pageSize));state.page=Math.max(1,Math.min(state.page,pageCount));const slice=a.slice((state.page-1)*state.pageSize,state.page*state.pageSize);const visible=cols.filter(c=>c.locked||state.columns.has(c.id));const published=a.filter(c=>c.published).length;const noEval=a.filter(c=>c.evaluation==='Sem avaliação').length;const pendCompanies=a.filter(c=>c.pendingCount>0).length;const overdue=a.reduce((n,c)=>n+c.overdue,0);$('#rankingHeadlineCount').textContent=`${published} ${published===1?'avaliação publicada':'avaliações publicadas'} · ${total} empresas no recorte`;$('#workspaceOverview').innerHTML=`<article class="ws-stat emphasis"><label>Empresas no recorte</label><strong>${total}</strong><span>${total===demoCompanies.length?'Exibindo toda a base cadastrada.':'Registros após busca e filtros aplicados.'}</span></article><article class="ws-stat ws-published"><label>Avaliações publicadas</label><strong>${published}</strong><span>${Math.round((published/(total||1))*100)}% da base filtrada possui resultado oficial.</span></article><article class="ws-stat ws-pending"><label>Empresas com pendências</label><strong>${pendCompanies}</strong><span>${overdue?`${overdue} atraso${overdue>1?'s':''} ativo${overdue>1?'s':''}.`:'Sem atrasos críticos no recorte atual.'}</span></article><article class="ws-stat ws-unrated"><label>Sem avaliação</label><strong>${noEval}</strong><span>Empresas com avaliação ainda não iniciada.</span></article>`;$('#tableHead').innerHTML=`<tr><th class="check"><input id="selectAllPage" type="checkbox" aria-label="Selecionar empresas da página" ${slice.length&&slice.every(c=>state.selected.has(c.id))?'checked':''}></th>${visible.map(c=>`<th data-col="${c.id}" style="min-width:${c.width}px">${['rank','mat','align','ready','score','completeness','pending','last','company'].includes(c.id)?`<button class="th-btn" data-sortcol="${c.id}">${headLabel(c)}${icon('sort','xs')}</button>`:headLabel(c)}</th>`).join('')}</tr>`;$('#tableBody').innerHTML=slice.length?slice.map(c=>{const rowCls=`${c.published?'row-published':'row-unpublished'} row-${(c.classification||'none').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^a-z]+/g,'-')}`;return `<tr class="${rowCls} ${c.rank===1?'top-one':c.rank===2?'top-two':c.rank===3?'top-three':''}"><td class="check"><input type="checkbox" data-select="${c.id}" aria-label="Selecionar ${esc(c.name)}" ${state.selected.has(c.id)?'checked':''}></td>${visible.map(col=>`<td data-col="${col.id}">${rowCell(c,col.id)}</td>`).join('')}</tr>`}).join(''):`<tr><td colspan="${visible.length+1}"><div class="table-empty">${icon('search','lg')}<strong>Nenhuma empresa encontrada</strong><span>Altere os filtros ou limpe a busca para voltar a visualizar as empresas.</span><div style="margin-top:14px"><button class="btn small" data-reset="1">Limpar busca e filtros</button></div></div></td></tr>`;$('#resultsLabel').textContent=total?`Exibindo ${(state.page-1)*state.pageSize+1}–${Math.min(state.page*state.pageSize,total)} de ${total} empresas · ${demoCompanies.length} ${window.ADTIS_LIVE?'registradas no sistema':'cadastradas no ambiente demonstrativo'}`:`0 de ${demoCompanies.length} empresas encontradas`;$('#pagination').innerHTML=`<button class="page-btn" aria-label="Página anterior" data-page="${state.page-1}" ${state.page===1?'disabled':''}>‹</button>${Array.from({length:pageCount},(_,i)=>`<button class="page-btn ${state.page===i+1?'current':''}" data-page="${i+1}" aria-label="Página ${i+1}">${i+1}</button>`).join('')}<button class="page-btn" aria-label="Próxima página" data-page="${state.page+1}" ${state.page===pageCount?'disabled':''}>›</button>`;updateSelected();renderChips();}
function renderChips(){const chips=[];if(state.search.trim())chips.push(['search',`Busca: ${state.search}`]);for(const [key,label] of filterDefs){const v=state.filters[key];if(v)chips.push([key,`${label}: ${v==='none'?'Sem avaliação':v==='loworMedium'?'Abaixo de 90%':v}`]);}$('#activeChips').innerHTML=chips.map(([key,v])=>`<span class="filter-chip">${esc(v)}<button data-removefilter="${key}" aria-label="Remover ${esc(v)}">${icon('x','xs')}</button></span>`).join('');$('#filterCounter').style.display=chips.length?'inline-flex':'none';$('#filterCounter').textContent=chips.length;const btn=$('#quickClearBtn');btn.disabled=chips.length===0;btn.classList.toggle('has-active-filters',chips.length>0);$('#showFiltersBtn').classList.toggle('has-active-filters',chips.length>0);}
function updateSelected(){const n=state.selected.size;$('#compareBtn').disabled=n<2;$('#compareBtn').innerHTML=icon('compare')+` Comparar (${n})`;$('#selectedCount').textContent=n;}
function syncFilterInputs(){const mapping={vertical:'verticalFilter',classification:'classFilter',evaluation:'evalFilter',pending:'pendingFilter',follow:'followFilter',analyst:'analystFilter',completeness:'minComplete',period:'periodFilter',city:'cityFilter',sector:'sectorFilter',maturity:'maturityFilter',project:'projectFilter'};for(const [key,id] of Object.entries(mapping)){$('#'+id).value=state.filters[key]==='loworMedium'?'':state.filters[key];}$('#globalSearch').value=state.search;$('#sortSelect').value=state.sort;}
function clearFilters(update=true){state.search='';for(const k of Object.keys(state.filters))state.filters[k]='';state.pendingCategory='Todas';state.pendingSeverity='all';state.page=1;syncFilterInputs();if(update){if(state.tab==='pending')renderPending();else if(state.tab==='all')renderTable()}}
function switchTab(tab){state.tab=tab;$$('.workspace-tab').forEach(t=>{t.classList.toggle('active',t.dataset.tab===tab);t.setAttribute('aria-selected',String(t.dataset.tab===tab));});for(const key of ['all','pending','compare'])$('#view'+key.charAt(0).toUpperCase()+key.slice(1)).hidden=key!==tab;if(tab==='all')renderTable();if(tab==='pending')renderPending();if(tab==='compare')renderCompare();}
function refreshRankingFilters(){
 for(const [key,id] of [['city','cityFilter'],['analyst','analystFilter'],['sector','sectorFilter']]){
  const select=document.getElementById(id);if(!select)continue;
  const values=[...new Set(demoCompanies.map(c=>c[key]).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
  while(select.options.length>1)select.remove(1);
  for(const value of values){const option=document.createElement('option');option.value=value;option.textContent=value;select.append(option);}
  if(!values.includes(state.filters[key]))state.filters[key]='';select.value=state.filters[key];
 }
 const ids=new Set(demoCompanies.map(c=>c.id));for(const id of state.selected)if(!ids.has(id))state.selected.delete(id);
 updateSelected();
}
function initFilters(){for(const [code,name] of Object.entries(verticals))$('#verticalFilter').insertAdjacentHTML('beforeend',`<option value="${code}">${code} — ${esc(name)}</option>`);[...new Set(demoCompanies.map(c=>c.city))].sort().forEach(n=>$('#cityFilter').insertAdjacentHTML('beforeend',`<option value="${esc(n)}">${esc(n)}</option>`));[...new Set(demoCompanies.map(c=>c.analyst))].sort().forEach(n=>$('#analystFilter').insertAdjacentHTML('beforeend',`<option value="${esc(n)}">${esc(n)}</option>`));const mapping={vertical:'verticalFilter',classification:'classFilter',evaluation:'evalFilter',pending:'pendingFilter',follow:'followFilter',analyst:'analystFilter',completeness:'minComplete',period:'periodFilter',city:'cityFilter',sector:'sectorFilter',maturity:'maturityFilter',project:'projectFilter'};for(const [key,id] of Object.entries(mapping))$('#'+id).addEventListener('change',e=>{state.filters[key]=e.target.value;state.page=1;renderTable();});}
function initColumns(){const options=cols.filter(c=>!c.locked);$('#colOptions').innerHTML=options.map(c=>`<label class="column-check"><input type="checkbox" data-column="${c.id}" ${state.columns.has(c.id)?'checked':''}/>${esc(c.name)}</label>`).join('');}
function allPending(){return demoCompanies.flatMap(c=>c.pendings.map((p,idx)=>({...p,companyId:c.id,company:c.name,idx})));}
function renderPending(){
  const all=allPending();
  const cats=['Todas',...new Set(all.map(p=>p.category))];
  const catClass=name=>name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-');
  // Regra de leitura operacional do protótipo; não altera a prioridade informada.
  const isLate=p=>Boolean(p.due && asDate(p.due)<referenceDay());
  const isCritical=p=>p.priority==='Alta' && isLate(p);
  const isSoon=p=>Boolean(p.due && !isLate(p) && Math.round((asDate(p.due)-referenceDay())/86400000)<=7);
  const severityRank=p=>isCritical(p)?0:isLate(p)?1:p.priority==='Alta'?2:isSoon(p)?3:4;
  const severityLabels={all:'Todas as demandas',critical:'Alta + vencida',overdue:'Prazos vencidos',high:'Prioridade alta',normal:'No prazo'};
  const allCritical=all.filter(isCritical).length;
  const high=all.filter(p=>p.priority==='Alta').length;
  const overdue=all.filter(isLate).length;
  const medium=all.filter(p=>p.priority==='Média').length;
  const waitingCompany=all.filter(p=>p.owner==='Empresa').length;
  const waitingInternal=all.length-waitingCompany;
  const severityCount={all:all.length,critical:allCritical,overdue,high,normal:all.length-overdue};
  const matched=all.filter(p=>(state.pendingCategory==='Todas'||p.category===state.pendingCategory)
    &&(state.pendingSeverity==='critical'?isCritical(p):state.pendingSeverity==='overdue'?isLate(p):state.pendingSeverity==='high'?p.priority==='Alta':state.pendingSeverity==='normal'?!isLate(p):true));
  // Mais graves primeiro; no mesmo grupo, prazos mais próximos na frente.
  const visible=matched.sort((a,b)=>severityRank(a)-severityRank(b)
    || (a.due?asDate(a.due).getTime():Infinity)-(b.due?asDate(b.due).getTime():Infinity)
    || a.company.localeCompare(b.company,'pt-BR'));
  const filteredText=(state.pendingSeverity==='all'?'Todas as situações':severityLabels[state.pendingSeverity])
    +(state.pendingCategory==='Todas'?'':` · ${state.pendingCategory}`);
  $('#viewPending').innerHTML=`<div class="pending-hub pending-hub-readable">
    <div class="pending-hero">
      <div class="pending-hero-copy"><span class="pending-eyebrow">GESTÃO OPERACIONAL · RANKING GERAL</span><h3>Central de pendências</h3><p>Encontre rapidamente solicitações vencidas, prioridades altas e demandas que precisam de encaminhamento.</p></div>
      <div class="pending-hero-actions"><span class="pending-count-label"><b>${all.length}</b> demandas registradas</span><button class="btn" id="backAllBtn">${icon('list')} Ver empresas</button></div>
    </div>
    <div class="pending-metrics pending-metrics-emphasis">
      <article class="pending-metric metric-total"><span class="pending-metric-title">Total de solicitações</span><strong>${all.length}</strong><span class="pending-metric-description">Demandas formalmente registradas</span></article>
      <article class="pending-metric metric-critical"><span class="pending-metric-title">Alta prioridade + vencida</span><strong>${allCritical}</strong><span class="pending-metric-description">Casos mais urgentes deste recorte</span></article>
      <article class="pending-metric metric-high"><span class="pending-metric-title">Alta prioridade</span><strong>${high}</strong><span class="pending-metric-description">Inclui as que já venceram</span></article>
      <article class="pending-metric metric-overdue"><span class="pending-metric-title">Prazos vencidos</span><strong>${overdue}</strong><span class="pending-metric-description">Independentemente da prioridade</span></article>
    </div>
    <div class="pending-operation-bar">
      <div class="pending-operation-left"><strong>Responsáveis pelo próximo passo</strong><span>Identifique quem deve realizar a ação pendente</span></div>
      <div class="pending-operation-counts"><span class="pending-owner company"><b>${waitingCompany}</b> aguardando empresa</span><span class="pending-owner internal"><b>${waitingInternal}</b> equipe interna</span></div>
    </div>
    <div class="pending-filter-panel">
      <div class="pending-filter-heading"><div><h4>Necessidades registradas</h4><span>Comece pelos casos mais urgentes ou filtre pelo tipo de demanda.</span></div><span class="pending-result-count">${visible.length} de ${all.length} itens</span></div>
      <div class="pending-severity-controls" aria-label="Filtrar pela atenção necessária">${[
        ['all','Todas as situações'],['critical','Alta + vencida'],['overdue','Vencidas'],['high','Prioridade alta'],['normal','No prazo']
      ].map(([key,label])=>`<button class="pending-severity-button tone-${key} ${state.pendingSeverity===key?'active':''}" type="button" data-pending-severity="${key}" aria-pressed="${state.pendingSeverity===key}">${label}<b>${severityCount[key]}</b></button>`).join('')}</div>
      <div class="pending-filter-divider"><span>Filtrar por categoria</span><span>${esc(filteredText)}</span></div>
      <div class="category-tabs" id="categoryTabs">${cats.map(cat=>`<button type="button" class="cat-button cat-${cat==='Todas'?'todas':catClass(cat)} ${state.pendingCategory===cat?'active':''}" data-category="${esc(cat)}" aria-pressed="${state.pendingCategory===cat}" title="Exibir ${cat==='Todas'?'todas as necessidades':`necessidades de ${cat.toLowerCase()}`}"><span class="cat-label">${cat==='Todas'?'Todas as categorias':esc(cat)}</span><b class="cat-count">${cat==='Todas'?all.length:all.filter(x=>x.category===cat).length}</b></button>`).join('')}</div>
    </div>
    <div class="table-scroll pending-table-scroll"><table class="pend-table"><thead><tr><th>Empresa</th><th>Problema registrado</th><th>Categoria</th><th>Responsável / andamento</th><th>Prazo</th><th>Prioridade</th><th>Ações</th></tr></thead><tbody>${visible.map(p=>{
      const late=isLate(p), critical=isCritical(p), soon=isSoon(p);
      const dayDiff=p.due?Math.round((referenceDay()-asDate(p.due))/86400000):0;
      const sevName=critical?'crítico: alta prioridade e prazo vencido':late?'prazo vencido':p.priority==='Alta'?'alta prioridade':soon?'próximo do prazo':'em acompanhamento';
      return `<tr class="${critical?'pending-row-critical':late?'pending-row-late':p.priority==='Alta'?'pending-row-high':soon?'pending-row-soon':''}" title="${esc(sevName)}"><td><button class="company-name" data-open="${p.companyId}">${esc(p.company)}</button><span class="secondary-text">${p.companyId}</span></td><td><div class="pending-problem-main"><span class="p-title">${esc(p.title)}</span>${critical?'<span class="pending-urgency-label">URGENTE</span>':late?'<span class="pending-overdue-label">PRAZO VENCIDO</span>':''}</div><span class="p-desc">${esc(p.reason)}</span>${critical?'<span class="pending-reason-alert">Prioridade alta e prazo já vencido</span>':''}</td><td><span class="pending-category category-${catClass(p.category)}">${esc(p.category)}</span></td><td><strong class="pending-owner-name">${esc(p.owner)}</strong><span class="secondary-text">${esc(p.status)}</span></td><td><span class="pending-date ${late?'overdue':''}">${p.due?dateBR(p.due):'Sem prazo'}</span>${late?`<span class="pending-deadline-badge ${critical?'critical':''}">${dayDiff} ${dayDiff===1?'dia':'dias'} em atraso</span>`:soon?'<span class="pending-deadline-soon">Prazo próximo</span>':''}</td><td><span class="pending-priority ${p.priority==='Alta'?'high':p.priority==='Média'?'medium':'low'}">${esc(p.priority)}</span></td><td><div class="p-action"><button class="btn tiny" data-open="${p.companyId}">Abrir</button><button class="btn tiny secondary" data-demoaction="${esc(p.title)}" title="Disponível após integração ao sistema">Encaminhar</button></div></td></tr>`}).join('')||'<tr><td colspan="7"><div class="pending-empty">Nenhuma demanda corresponde aos filtros selecionados. Selecione “Todas as situações” ou outra categoria.</div></td></tr>'}</tbody></table></div>
    <p class="pending-footnote">${icon('info')} Dados demonstrativos · Prazos comparados à referência do protótipo (18/11/2026). O alerta “Urgente” é calculado somente quando a prioridade cadastrada é Alta e o prazo está vencido; não altera a classificação original. Encaminhar depende de integração e permissões.</p>
  </div>`;
}

function renderCompare(){const selected=selectedList();if(selected.length<2){$('#viewCompare').innerHTML=`<div class="empty-compare"><div class="icon-circle">${icon('compare','lg')}</div><h3>Selecione empresas para comparar</h3><p>Marque pelo menos duas empresas na tabela. É possível comparar empresas em qualquer situação, inclusive sem avaliação.</p><button class="btn primary" id="goSelect">${icon('list')} Voltar à tabela</button></div>`;return;}const chosen=selected.slice(0,5);$('#viewCompare').innerHTML=`<div class="compare-head"><div><h3>Comparativo empresarial</h3><p>${chosen.length} empresa${chosen.length>1?'s':''} selecionadas · Indicadores exibidos sem misturar desempenho com completude.</p></div><button class="btn" id="backAllBtn">${icon('list')} Voltar à tabela</button></div><div class="compare-grid">${chosen.map(c=>`<article class="compare-card"><div class="company-letter" style="height:42px;width:42px">${esc(c.name.slice(0,2).toUpperCase())}</div><div class="title">${esc(c.name)}</div><div class="desc">${esc(c.vertical+' · '+verticals[c.vertical])}</div><div style="margin-bottom:10px">${classBadge(c)}</div>${[['Situação',c.evaluation],['Nota DISEC',moneyless(c.score)],['Maturidade',moneyless(c.mat)],['Alinhamento',moneyless(c.align)],['Prontidão',moneyless(c.ready)],['Cadastro',c.completeness==null?'Não informado':c.completeness+'%'],['Documentos recebidos',c.documents],['Pendências',c.pendingCount],['Atividades',c.activities],['TRL informado',c.trl??'Não informado'],['Oportunidades',c.projects],['Última atualização',dateBR(c.last)]].map(([key,val])=>`<div class="compare-row"><span>${esc(key)}</span><b>${esc(val)}</b></div>`).join('')}<button class="btn small" data-open="${c.id}" style="width:100%;margin-top:14px">Abrir diagnóstico ${icon('arrow','xs')}</button></article>`).join('')}</div><div class="compare-help">Comparações entre notas DISEC somente são metodologicamente válidas quando os resultados são publicados, completos e compatíveis. A ausência de uma nota não equivale a zero. Neste protótipo as empresas publicadas utilizam a mesma metodologia fictícia.</div>${selected.length>5?'<p class="subtle" style="margin-top:8px">Exibindo as primeiras cinco seleções para preservar a leitura.</p>':''}`;}
const statusLabels={verified:'Validado',informed:'Informado',missing:'Não informado',review:'Em análise',na:'Não aplicável'};
const matrixColors={verified:'#08904d',informed:'#69a29f',missing:'#d28021',review:'#29636c',na:'#969593'};
function renderMatrix(c){
 const groups=buildMatrix(c);
 const all=groups.flatMap(group=>group.items);
 const applicable=all.filter(item=>item.status!=='na');
 const missing=applicable.filter(item=>item.status==='missing').length;
 const filled=applicable.length-missing;
 const validated=applicable.filter(item=>item.status==='verified').length;
 const availablePct=applicable.length?Math.round(100*filled/applicable.length):0;
 const shown=groups.map(group=>({...group,visibleItems:state.matrixOnlyMissing?group.items.filter(item=>item.status==='missing'):group.items})).filter(group=>group.visibleItems.length>0);
 return `<section class="drawer-section detail-map-section">
  <div class="detail-section-top"><div><h3>Mapa de informações empresariais</h3><p class="detail-section-caption">Consulte a disponibilidade dos campos por dimensão, sem confundir cadastro com nota DISEC.</p></div><span class="detail-section-kicker">Dossiê demonstrativo</span></div>
  <div class="detail-map-hero"><div class="detail-map-title"><h3>Disponibilidade no mapa</h3><span class="detail-map-percent">${availablePct}% <small>de ${applicable.length} campos aplicáveis</small></span></div><div class="detail-map-track" role="meter" aria-label="Campos presentes no mapa" aria-valuenow="${availablePct}" aria-valuemin="0" aria-valuemax="100"><span style="width:${availablePct}%"></span></div><div class="detail-map-counts"><div class="detail-map-count"><strong>${filled}</strong><span>Com informação</span></div><div class="detail-map-count"><strong>${validated}</strong><span>Validados</span></div><div class="detail-map-count missing"><strong>${missing}</strong><span>Não informados</span></div></div></div>
  <div class="detail-dimension-overview"><strong>Dimensões com campos ausentes</strong><div class="detail-dimension-chips">${groups.filter(g=>g.items.some(x=>x.status==='missing')).map(g=>`<span>${esc(g.title)} · ${g.items.filter(x=>x.status==='missing').length}</span>`).join('')||'<span>Nenhuma dimensão com campo ausente</span>'}</div><p>Esses campos indicam disponibilidade cadastral, não uma pendência formal nem desconto na nota DISEC.</p></div>
  <div class="detail-map-filters"><div class="detail-map-controls"><button class="map-control ${state.matrixOnlyMissing?'':'active'}" type="button" data-map-view="all" aria-pressed="${!state.matrixOnlyMissing}">Todos os campos</button><button class="map-control ${state.matrixOnlyMissing?'active':''}" type="button" data-map-view="missing" aria-pressed="${state.matrixOnlyMissing}">Somente ausentes · ${missing}</button></div><button class="map-control" type="button" data-map-expand="1">${state.matrixExpandAll?'Recolher todas':'Expandir todas'}</button></div>
  <div class="matrix-legend detail-map-legend">${Object.entries(statusLabels).map(([status,label])=>`<span><i style="--c:${matrixColors[status]}"></i>${label}</span>`).join('')}</div>
  ${shown.length?shown.map((group,i)=>{const applicableItems=group.items.filter(it=>it.status!=='na');const countFilled=applicableItems.filter(it=>it.status!=='missing').length;const countMissing=applicableItems.length-countFilled;const pct=applicableItems.length?Math.round(countFilled/applicableItems.length*100):0;return `<div class="matrix-row ${state.matrixExpandAll?'expanded':''}" data-matrixrow="${i}"><button class="matrix-head" type="button" data-matrixtoggle="${i}" aria-expanded="${state.matrixExpandAll}"><strong>${esc(group.title)}${countMissing?` <span style="color:#9a661f;font-size:11px;font-weight:800">· ${countMissing} não informado${countMissing>1?'s':''}</span>`:''}</strong><div class="matrix-segments" aria-hidden="true">${group.items.map(item=>`<i style="--c:${matrixColors[item.status]}"></i>`).join('')}</div><small>${pct}%</small>${icon('chevron','xs')}</button><div class="matrix-items">${group.visibleItems.map(it=>`<div class="matrix-detail" data-state="${it.status}"><span>${esc(it.label)}</span><b>${esc(statusLabels[it.status])}</b></div>`).join('')}</div></div>`}).join(''):'<div class="detail-map-empty">Nenhum campo ausente neste recorte. Selecione “Todos os campos” para consultar as demais informações.</div>'}
  <p class="drawer-footer-note">O mapa é demonstrativo. Campos ausentes não geram pendências automaticamente e estes percentuais não são notas DISEC.</p>
 </section>`;
}
// Resumo contextual: derivado exclusivamente dos registros do protótipo.
function diagnosticPendingData(c){
 const items=[...c.pendings].filter(p=>p&&p.due).sort((a,b)=>asDate(a.due)-asDate(b.due));
 const late=items.filter(p=>asDate(p.due)<referenceDay());
 const critical=late.filter(p=>p.priority==='Alta');
 const upcoming=items.filter(p=>asDate(p.due)>=referenceDay());
 const companyOwner=c.pendings.filter(p=>p.owner==='Empresa').length;
 const internalOwner=c.pendings.filter(p=>p.owner!=='Empresa').length;
 const reference=p=>p?`${dateBR(p.due)}`:'Nenhum prazo cadastrado';
 return {items,late,critical,upcoming,companyOwner,internalOwner,reference};
}
function diagnosticAttention(c){
 const d=diagnosticPendingData(c);
 const priority=d.critical.length?'Atenção imediata':d.late.length?'Há prazo vencido':c.pendings.some(p=>p.priority==='Alta')?'Prioridade alta registrada':c.pendings.length?'Acompanhamento necessário':'Sem pendências formais';
 const tone=d.critical.length?'urgent':d.late.length?'waiting':'';
 const next=d.late.length?d.late[0]:d.upcoming[0];
 const dueDescription=next?(d.late.length?'Vencido · ':'Próximo · ')+d.reference(next):'Sem data registrada';
 return `<section class="detail-actionable" aria-label="Leitura operacional rápida"><div class="detail-actionable-top"><div><h3>Leitura operacional rápida</h3><p>Uma síntese das informações que ajudam a definir o próximo passo.</p></div><span class="detail-attention-tag ${tone}">${priority}</span></div>
 <div class="detail-actionable-grid"><div class="detail-actionable-metric"><span>Demandas formais</span><strong>${c.pendings.length} registrada${c.pendings.length!==1?'s':''}</strong><small>${d.critical.length} de prioridade alta com prazo vencido</small></div><div class="detail-actionable-metric"><span>Quem precisa agir</span><strong>${d.companyOwner} empresa · ${d.internalOwner} equipe</strong><small>Distribuição dos responsáveis nas pendências</small></div><div class="detail-actionable-metric"><span>Prazo que exige atenção</span><strong>${dueDescription}</strong><small>${window.ADTIS_LIVE?'Prazos registrados no ADTIS':'Referência do protótipo: 18/11/2026'}</small></div></div>
 <div class="detail-actionable-bottom"><p><b>Próximo encaminhamento:</b> ${esc(c.next)}</p><button class="detail-inline-link" data-drawer-go="history" type="button">Consultar prazos e histórico</button></div></section>`;
}
function diagnosticDeadlines(c){
 const d=diagnosticPendingData(c);
 return `<section class="drawer-section"><div class="detail-section-top"><div><h3>Agenda de necessidades</h3><p class="detail-section-caption">Demandas registradas, ordenadas por prazo para facilitar o acompanhamento</p></div><span class="detail-section-kicker">${c.pendings.length} demanda${c.pendings.length===1?'':'s'}</span></div>
 ${c.pendings.length?`<div class="detail-deadline-list">${[...c.pendings].sort((a,b)=>(a.due?asDate(a.due).getTime():Infinity)-(b.due?asDate(b.due).getTime():Infinity)).map(p=>{const late=!!(p.due&&asDate(p.due)<referenceDay()),critical=late&&p.priority==='Alta';return `<div class="detail-deadline ${critical?'critical':late?'late':''}"><div><strong>${esc(p.title)}</strong><p>${esc(p.category)} · ${esc(p.owner)} · ${esc(p.status||'Aguardando andamento')} · ${esc(p.priority)} prioridade</p></div><div class="detail-deadline-right"><b>${p.due?dateBR(p.due):'Sem prazo'}</b><small>${late?'Prazo vencido':p.due?'Prazo registrado':'Sem data prevista'}</small></div></div>`}).join('')}</div>`:'<div class="detail-map-empty">Nenhuma pendência formal registrada nesta empresa.</div>'}
 <p class="detail-auxnote">${window.ADTIS_LIVE?'Os prazos se referem aos registros disponíveis; esta tela não substitui o sistema de notificações.':'Os prazos seguem a data de referência do cenário fictício (18/11/2026). Não representam notificações reais ou uma agenda sincronizada.'}</p></section>`;
}

function detailSummary(c){
 const pending=c.pendings;
 const identity=[['Identificador',c.id],['Vertical',verticalText(c.vertical)],['Município',c.city],['Responsável interno',c.analyst],['Cadastro em',dateBR(c.registered)],['Última atividade',dateBR(c.last)],['Última avaliação publicada',c.evaluatedAt?dateBR(c.evaluatedAt):'Não publicada'],['Versão metodológica',c.published?(window.ADTIS_LIVE?(c.methodVersion?'DISEC v'+c.methodVersion:'Versão não informada'):'DISEC demonstrativa v2'):'Não publicada']];
 const metric=(title,weight,value,tone)=>{const ready=value!==null&&value!==undefined&&Number.isFinite(Number(value));const pct=ready?Math.max(0,Math.min(100,Number(value))):0;return `<div class="detail-metric" style="--metric-color:${tone}"><span class="metric-label">${title}</span><strong class="metric-value ${ready?'':'missing'}">${ready?`${moneyless(value)} <small style="font-size:12px;letter-spacing:0;font-weight:700;color:#708478">/100</small>`:'Não avaliado'}</strong><div class="metric-track ${ready?'':'empty'}">${ready?`<i style="width:${pct}%"></i>`:''}</div><span class="metric-foot">Peso na nota: ${weight}%${ready?'':' · Sem resultado publicado'}</span></div>`};
 return `${diagnosticAttention(c)}<section class="drawer-section detail-identity"><div class="detail-section-top"><div><h3>Identificação e responsabilidade</h3><p class="detail-section-caption">Dados cadastrais e responsáveis vinculados à empresa</p></div><span class="detail-section-kicker">Cadastro empresarial</span></div><div class="detail-grid">${identity.map(([k,v])=>`<div class="item ${String(v).startsWith('Não ')||String(v).startsWith('Informação de demonstração')?'unavailable':''}"><label>${esc(k)}</label><strong>${esc(v)}</strong></div>`).join('')}</div></section>
 <section class="drawer-section detail-assessment"><div class="detail-section-top"><div><h3>Situação da avaliação DISEC</h3><p class="detail-section-caption">Composição metodológica da avaliação, quando disponível</p></div><span class="detail-section-kicker">Maturidade tecnológica</span></div><div class="detail-status-strip">${classBadge(c)}${evaluationBadge(c)}</div><div class="detail-metrics">${metric('Maturidade',40,c.mat,'#14574b')}${metric('Alinhamento',40,c.align,'#2f9b83')}${metric('Prontidão',20,c.ready,'#69a4a0')}</div><div class="detail-evaluation-note">${icon('info')}<span>${c.published?`Nota DISEC publicada: <strong>${moneyless(c.score)}/100</strong>. ${window.ADTIS_LIVE?'Resultado oficial publicado.':'Resultado demonstrativo, não constitui avaliação real.'}`:'Esta empresa ainda não possui avaliação DISEC publicada. Dados não informados ou não avaliados permanecem <strong>sem nota</strong> — nunca são convertidos automaticamente em zero.'}</span></div></section>
 <section class="drawer-section"><div class="detail-section-top"><h3>Informações e operação registradas</h3><span class="detail-section-kicker">Panorama operacional</span></div><div class="stat-3 detail-mini-stats"><div class="one"><strong>${c.completeness===null?'Não informado':c.completeness+'%'}</strong><label>Cadastro disponível</label></div><div class="one"><strong>${c.documents??'Não informado'}</strong><label>Documentos recebidos</label></div><div class="one"><strong>${c.projects??'Não informado'}</strong><label>Oportunidades</label></div></div><div class="detail-grid detail-other-info">${[['TRL informado',c.trl??'Não informado'],['Atividades registradas',c.activities??'Não informado'],['Documentos pendentes',c.docPending],['Acompanhamento',c.follow]].map(([k,v])=>`<div class="item"><label>${esc(k)}</label><strong>${esc(String(v))}</strong></div>`).join('')}</div></section>
 <section class="drawer-section"><h3>O que está faltando? <span class="subtle">${pending.length} pendência(s) registrada(s)</span></h3>${pending.length?`<div class="entry-list">${pending.map(p=>`<div class="entry"><div><div class="headline">${esc(p.title)}</div><p>${esc(p.category)} · ${esc(p.owner)} · ${p.due?'Prazo: '+dateBR(p.due):'Sem prazo'}</p></div>${badge(p.priority,p.priority==='Alta'?'alert':p.priority==='Média'?'review':'none')}</div>`).join('')}</div>`:`<div class="detail-evaluation-note" style="margin-top:0">${icon('check')} Nenhuma pendência formal registrada neste cenário. Confira os campos ausentes no Mapa de Informações.</div>`}</section>
 <section class="drawer-section"><h3>Próximo encaminhamento</h3><div class="entry"><div><div class="headline">${esc(c.next)}</div><p>Responsável: ${esc(c.analyst)}</p></div>${badge(c.follow==='Não iniciado'?'Não iniciado':'A acompanhar',c.follow==='Ativo'?'good':'review')}</div></section>`;
}
async function loadPositionHistory(c,region){
 const request=window.adtisApiReal?.request;
 if(!request)return;
 try{
  const {items}=await request('/api/v2/ranking/history?startupId='+encodeURIComponent(c.realId));
  if(!region.isConnected)return;
  region.innerHTML=items.length?`<ol class="entry-list">${items.map(row=>`<li class="entry"><div><strong>${esc(row.position)}º · DISEC v${esc(row.methodVersion)}</strong><p>${esc(new Date(row.date).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Fortaleza'}))} · ${esc(moneyless(row.score))} pontos</p></div></li>`).join('')}</ol>`:'<p>Nenhuma posição nas publicações disponíveis.</p>';
 }catch{
  if(region.isConnected)region.textContent='Histórico de posições indisponível nesta sessão.';
 }
}
function detailHistory(c){
 if(window.ADTIS_LIVE&&c._real)return `<section class="drawer-section detail-history-section"><h3>Histórico e próximos passos</h3><p>Próximo encaminhamento: ${esc(c.next)}</p><p>Responsável interno: ${esc(c.analyst)}</p><p>Variação desde a publicação anterior da mesma versão: ${c.scoreDelta==null?'Sem comparação disponível':esc(c.scoreDelta.toLocaleString('pt-BR',{maximumFractionDigits:2,signDisplay:'exceptZero'}))+' pts'}</p><p>${c.published?'Resultado publicado em '+dateBR(c.evaluatedAt):'Nenhum resultado publicado.'}</p><a class="btn" href="/pages/acompanhamento-360.html#empresa/${encodeURIComponent('CAD-'+c.realId)}">Consultar acompanhamento e histórico autorizado</a>${window.adtisApiReal?.getSession()?.capabilities?.some(x=>x.action==='reports.read'&&x.context==='INTERNAL'&&(x.scope?.type==='GLOBAL'||x.scope?.id===c.realId))?`<a class="btn" target="_top" href="/#administracao?empresa=${encodeURIComponent(c.realId)}">Relatório individual DISEC</a>`:''}${diagnosticDeadlines(c)}</section><section class="drawer-section"><h3>Histórico de posições</h3><p>Posições reconstruídas pelas publicações da carteira atualmente autorizada.</p><div data-position-history aria-live="polite">Carregando posições…</div></section>`;
 return `<section class="drawer-section detail-history-section"><div class="detail-section-top"><div><h3>Histórico e próximos passos</h3><p class="detail-section-caption">Encaminhamento atual e registro ilustrativo das movimentações</p></div><span class="detail-section-kicker">Acompanhamento empresarial</span></div>
 <div class="detail-history-hero"><span class="detail-history-label">Próximo encaminhamento</span><h3>${esc(c.next)}</h3><p>Este é o encaminhamento ilustrativo registrado para a empresa, sujeito a validação no fluxo real.</p><div class="detail-history-facts"><div><span>Responsável interno</span><strong>${esc(c.analyst)}</strong></div><div><span>Acompanhamento</span><strong>${esc(c.follow)}</strong></div><div><span>Última atividade</span><strong>${dateBR(c.last)}</strong></div></div><div class="detail-history-actions"><button class="btn small secondary" type="button" data-demoaction="Criar atividade">${icon('activity')} Criar atividade</button><button class="btn small" type="button" data-demoaction="Solicitar informação">${icon('file')} Solicitar informação</button></div></div>
 ${diagnosticDeadlines(c)}
 <div class="detail-section-top"><div><h3 style="margin-bottom:0">Movimentações registradas</h3><p class="detail-section-caption">${c.history.length} registro${c.history.length===1?'':'s'} no histórico demonstrativo</p></div><span class="detail-section-kicker">Mais recente primeiro</span></div>
 <div class="detail-timeline">${c.history.map((event,i)=>`<div class="detail-event"><span class="detail-event-index">${i+1}</span><div><strong>${esc(event)}</strong><p>${i===0?'Ocorrência mais recente na sequência demonstrativa':'Ocorrência anterior na sequência demonstrativa'}</p></div></div>`).join('')}</div>
 <p class="detail-history-foot">Os itens do histórico não possuem datas individuais neste protótipo. A data exibida acima é apenas a última atividade informada da empresa.</p>
 </section>`;
}
function renderDrawer(){const c=demoCompanies.find(c=>c.id===state.drawerId);if(!c)return;$('#drawerTitle').textContent=c.name;$('#drawerSubtitle').textContent=`${c.id} · ${verticalText(c.vertical)} · ${c.city}`;$$('.drawer-tab').forEach(el=>{const active=el.dataset.dtab===state.drawerTab;el.classList.toggle('active',active);el.setAttribute('aria-pressed',String(active));});$('#drawerBody').innerHTML=state.drawerTab==='summary'?detailSummary(c):state.drawerTab==='matrix'?renderMatrix(c):detailHistory(c);$('#drawerBody').scrollTop=0;const region=$('[data-position-history]');if(region)loadPositionHistory(c,region);}
let drawerReturnFocus = null;
function openDrawer(id,tab='summary'){drawerReturnFocus=document.activeElement;state.drawerId=id;state.drawerTab=tab;state.matrixOnlyMissing=false;state.matrixExpandAll=false;renderDrawer();$('#drawerOverlay').classList.add('show');$('#companyDrawer').classList.add('show');$('#app').inert=true;document.body.style.overflow='hidden';$('#drawerClose').focus();}
function closeDrawer(){state.drawerId=null;$('#drawerOverlay').classList.remove('show');$('#companyDrawer').classList.remove('show');$('#app').inert=false;document.body.style.overflow='';if(drawerReturnFocus&&drawerReturnFocus.isConnected)drawerReturnFocus.focus();drawerReturnFocus=null;}
function exportCSV(){
 if(window.ADTIS_LIVE){
  const query=new URLSearchParams();
  const f=state.filters;
  if(f.classification && f.classification!=='none')query.set('route',f.classification);
  if(f.city)query.set('city',f.city);
  if(f.sector)query.set('sector',f.sector);
  if(f.analyst)query.set('responsible',f.analyst);
  if(f.evaluation==='published')query.set('status','PUBLISHED');
  else if(f.evaluation==='none')query.set('status','NOT_EVALUATED');
  if(state.search?.trim()||['vertical','pending','follow','completeness','period','maturity','project'].some(k=>f[k])){
   toast('Filtros da exportação','O CSV oficial usa somente os filtros disponibilizados pela API. Outros filtros da tela não são aplicados.');
  }
  const url='/api/v2/ranking/export'+(query.size?'?'+query.toString():'');
  return window.adtisApiReal.request(url,{responseType:'blob'}).then(blob=>{
   const href=URL.createObjectURL(blob);
   const a=document.createElement('a');a.href=href;a.download='ranking-disec.csv';
   a.style.display='none';document.body.appendChild(a);a.click();a.remove();
   setTimeout(()=>URL.revokeObjectURL(href),1000);
   toast('Ranking oficial exportado','Arquivo autorizado pela API do ADTIS.');
  }).catch(error=>toast('Exportação não realizada',error.message||'Falha ao consultar o servidor.'));
 }
 const arr=filtered();
 const heading=['ID','Empresa','Vertical','Cidade','Responsável','Situação avaliação','Classificação DISEC','Maturidade','Alinhamento','Prontidão','Nota composta','Completude cadastral (%)','Documentos recebidos','Documentos pendentes','Pendências registradas','Atividades atrasadas','Acompanhamento','Última atualização','Próximo encaminhamento'];
 const rows=arr.map(c=>[c.id,c.name,verticalText(c.vertical),c.city,c.analyst,c.evaluation,c.classification||'Sem classificação publicada',c.mat??'Não avaliado',c.align??'Não avaliado',c.ready??'Não avaliado',c.score??'Não avaliado',c.completeness,c.documents,c.docPending,c.pendingCount,c.overdue,c.follow,dateBR(c.last),c.next]);
 const cell=x=>{const value=String(x??'');const safe=/^(?:\s*[=+\-@]|[\t\r\n])/.test(value)?"'"+value:value;return '"'+safe.replace(/"/g,'""')+'"'};
 const csv='\ufeff'+[heading,...rows].map(row=>row.map(cell).join(';')).join('\r\n');
 const blob=new Blob([csv],{type:'text/csv;charset=utf-8;'});const url=URL.createObjectURL(blob);
 const a=document.createElement('a');a.href=url;a.download='ADTIS2_Ranking_Geral_Dados_Ficticios.csv';a.click();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
 toast('CSV demonstrativo exportado',arr.length+' empresas · dados fictícios, sem acesso ao banco real.');
}
function showMethodology(){const wasOpen=state.drawerId;if(wasOpen)closeDrawer();const el=$('#viewCompare');switchTab('compare');el.innerHTML=`<div class="compare-head"><div><h3>Documentação dos indicadores</h3><p>Interpretação metodológica da demonstração</p></div><button class="btn" id="closeMethod">${icon('x')} Fechar</button></div><div class="alert-note">${icon('info')} O ranking oficial só posiciona empresas com avaliações completas, publicadas e metodologicamente comparáveis. Empresas sem nota continuam em Todas as empresas.</div><div class="stat-3"><div class="panel pad"><h3 style="margin:0 0 6px">Maturidade · 40%</h3><p class="subtle">Tecnologia, tração, equipe, regulatório/PI e capital.</p></div><div class="panel pad"><h3 style="margin:0 0 6px">Alinhamento · 40%</h3><p class="subtle">Verticais, âncora, impacto no SUS, persona e território.</p></div><div class="panel pad"><h3 style="margin:0 0 6px">Prontidão · 20%</h3><p class="subtle">Intenção declarada, agenda e decisor envolvido.</p></div></div><div class="drawer-section" style="margin-top:15px"><h3>Regras de classificação</h3><div class="entry-list">${[['Converter','Maturidade ≥ 60 e Alinhamento ≥ 60'],['Desenvolver','Maturidade < 60 e Alinhamento ≥ 60'],['Conectar','Maturidade ≥ 60 e Alinhamento < 60'],['Nutrir','Maturidade < 60 e Alinhamento < 60']].map(([n,v])=>`<div class="entry">${badge(n,FORMATS[n])}<span style="font-size:12px;color:#5a7180">${esc(v)}</span></div>`).join('')}</div><p class="subtle" style="margin-bottom:0;margin-top:11px">A Prontidão orienta a prioridade, mas não altera a classificação. Ausência de informação não é zero. Completude, atividades e engajamento são indicadores operacionais e não alteram notas publicadas.</p></div>`;}
async function refreshRanking(){
 const button=$('#refreshBtn');
 button.disabled=true;
 button.innerHTML=icon('refresh')+' Atualizando…';
 try{
  if(window.ADTIS_LIVE){
   if(typeof window.adtisApiReal?.refresh!=='function')throw Error('Atualização não disponível.');
   await window.adtisApiReal.refresh();
   toast('Visualização atualizada','Dados consultados novamente na API do ADTIS.');
  }else{
   await new Promise(resolve=>setTimeout(resolve,500));
   buildKpis();renderCharts();switchTab(state.tab);
   toast('Visualização atualizada','Os dados fictícios foram recarregados.');
  }
 }catch(error){
  toast('Não foi possível atualizar',error.message||'Falha na consulta ao servidor.');
 }finally{
  button.disabled=false;
  button.innerHTML=icon('refresh')+' Atualizar';
 }
}
function bindEvents(){
 $$('[data-nav]').forEach(el=>el.addEventListener('click',()=>{if(el.dataset.nav==='Ranking Geral'){switchTab('all');window.scrollTo({top:0,behavior:'smooth'});}else toast(`${el.dataset.nav}`, 'Este módulo pertence ao ADTIS 2.0 existente e não foi duplicado neste protótipo.')}));
 $('#refreshBtn').addEventListener('click',refreshRanking);
 $('#exportBtn').addEventListener('click',exportCSV);$('#methodBtn').addEventListener('click',showMethodology);const simulateErrorBtn=$('#simulateErrorBtn');const retryDemoBtn=$('#retryDemoBtn');if(simulateErrorBtn)simulateErrorBtn.addEventListener('click',()=>{$('#demoError').hidden=false;toast('Falha simulada','Exemplo visual de erro recuperável; os registros são fictícios.')});if(retryDemoBtn)retryDemoBtn.addEventListener('click',()=>{$('#demoError').hidden=true;toast('Visualização recuperada','Os dados demonstrativos permaneceram disponíveis.')});
 $$('.workspace-tab').forEach(el=>el.addEventListener('click',()=>switchTab(el.dataset.tab)));
 $('#globalSearch').addEventListener('input',e=>{state.search=e.target.value;state.page=1;renderTable()});
 $('#showFiltersBtn').addEventListener('click',()=>{const open=$('#filterBox').classList.toggle('open');$('#showFiltersBtn').setAttribute('aria-expanded',String(open));});$('#quickClearBtn').addEventListener('click',()=>{clearFilters();toast('Filtros limpos','Busca e filtros redefinidos. A ordenação atual foi mantida.');});
 $('#showColsBtn').addEventListener('click',()=>$('#colPopover').classList.toggle('open'));
 $('#sortSelect').addEventListener('change',e=>{state.sort=e.target.value;state.page=1;renderTable()});
 $('#clearFiltersBtn').addEventListener('click',()=>clearFilters());
 $('#compareBtn').addEventListener('click',()=>switchTab('compare'));
 $('#drawerClose').addEventListener('click',closeDrawer);$('#drawerOverlay').addEventListener('click',closeDrawer);document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(state.drawerId)closeDrawer();else $('#colPopover').classList.remove('open')}else if(e.key==='Tab'&&state.drawerId){const focusable=$$('#companyDrawer button:not([disabled]),#companyDrawer input:not([disabled]),#companyDrawer select:not([disabled]),#companyDrawer a[href]');if(!focusable.length)return;const first=focusable[0],last=focusable[focusable.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}}});
 $$('.drawer-tab').forEach(el=>el.addEventListener('click',()=>{state.drawerTab=el.dataset.dtab;renderDrawer()}));
 document.addEventListener('change',e=>{if(e.target.matches('[data-column]')){e.target.checked?state.columns.add(e.target.dataset.column):state.columns.delete(e.target.dataset.column);renderTable()}if(e.target.matches('[data-select]')){e.target.checked?state.selected.add(e.target.dataset.select):state.selected.delete(e.target.dataset.select);renderTable()}if(e.target.matches('#selectAllPage')){const page=filtered().slice((state.page-1)*state.pageSize,state.page*state.pageSize);page.forEach(c=>e.target.checked?state.selected.add(c.id):state.selected.delete(c.id));renderTable()}});
 document.addEventListener('click',e=>{const target=e.target.closest('button');if(!target)return;if(target.dataset.page){state.page=+target.dataset.page;renderTable();return;}if(target.dataset.open){openDrawer(target.dataset.open);return;}if(target.dataset.drawerGo){state.drawerTab=target.dataset.drawerGo;renderDrawer();return;}if(target.dataset.mapView){state.matrixOnlyMissing=target.dataset.mapView==='missing';state.matrixExpandAll=state.matrixOnlyMissing;renderDrawer();return;}if(target.dataset.mapExpand){state.matrixExpandAll=!state.matrixExpandAll;renderDrawer();return;}if(target.dataset.matrixtoggle){const row=$(`[data-matrixrow="${target.dataset.matrixtoggle}"]`);if(row){row.classList.toggle('expanded');target.setAttribute('aria-expanded',String(row.classList.contains('expanded')))}return;}if(target.dataset.category){state.pendingCategory=target.dataset.category;renderPending();return;}if(target.dataset.pendingSeverity){state.pendingSeverity=target.dataset.pendingSeverity;renderPending();return;}if(target.dataset.removefilter){if(target.dataset.removefilter==='search')state.search='';else state.filters[target.dataset.removefilter]='';state.page=1;syncFilterInputs();renderTable();return;}if(target.dataset.reset){clearFilters();return;}if(target.dataset.sortcol){const key={company:'name',rank:'score',mat:'mat',align:'align',ready:'ready',score:'score',completeness:'complete',pending:'pending',last:'recent'}[target.dataset.sortcol];state.sort=key;$('#sortSelect').value=key;state.page=1;renderTable();return;}if(target.id==='backAllBtn'||target.id==='goSelect'||target.id==='closeMethod'){switchTab('all');return;}if(target.dataset.demoaction){toast('Ação disponível após integração',`${target.dataset.demoaction} exigirá validação de permissões e persistência no backend.`);return;}});
 document.addEventListener('click',e=>{if(!e.target.closest('.pop-parent'))$('#colPopover').classList.remove('open')});
}
function init(){initFilters();initColumns();bindEvents();buildKpis();
const moreKpisBtn=document.getElementById('moreKpisBtn');
if(moreKpisBtn)moreKpisBtn.addEventListener('click',()=>{
 const expanded=document.getElementById('kpiGrid').classList.toggle('expanded');
 moreKpisBtn.setAttribute('aria-expanded',String(expanded));
 moreKpisBtn.innerHTML=expanded?'Menos indicadores <span>−4</span>':'Mais indicadores <span>+4</span>';
});
renderCharts();$('#allCount').textContent=demoCompanies.length;$('#pendingCount').textContent=allPending().length;renderTable();}
init();

// Atalhos internos reutilizam as ações já disponíveis; não simulam telas externas.



/* ======================================================================
   Integração ADTIS 2.0: cadastros manuais da Central de Análises.
   Não altera as avaliações do módulo original e nunca fabrica nota DISEC.
   Recebe somente registros cadastrados no fluxo operacional (mesma origem).
   ====================================================================== */
(function(){
  function sourceItem(item, index){
    if(!item || typeof item.n!=='string' || !item.n.trim())return null;
    const dd=item.dados && typeof item.dados==='object'?item.dados:{};
    const name=item.n.trim().slice(0,100);
    const city=String(dd.cidade || '').trim().slice(0,90);
    const dt=/^\d{4}-\d{2}-\d{2}$/.test(String(item.dt||''))?item.dt:new Date().toISOString().slice(0,10);
    const uid=String(item.ref||'adtis-'+index).replace(/[^a-zA-Z0-9_-]/g,'').slice(0,50);
    return {
      id:'ADTIS-'+uid, name:name, vertical:'V6', city:city || 'Não informado',
      analyst:'A atribuir', registered:dt, evaluation:'Sem avaliação',
      mat:null,align:null,ready:null,trl:null,coverage:0,documents:0,docPending:0,evidence:0,overdue:0,activities:0,
      follow:'Não iniciado',last:dt,next:'Validar cadastro e definir vertical DISEC',projects:0,
      history:['Cadastro inicial registrado na Visão Geral'],pendings:[],
      published:false, classification:null, score:null,pendingCount:0,completeness:0,rank:null,evaluatedAt:null,
      _adtisIntegrated:true,_sourceSector:String(item.s||'').slice(0,60)
    };
  }
  function sync(items){if(window.ADTIS_LIVE)return;
    if(!Array.isArray(items))return;
    const current=demoCompanies.filter(c=>!c._adtisIntegrated);
    const seen=new Set(current.map(c=>c.name.trim().toLocaleLowerCase('pt-BR')));
    let added=0;
    items.slice(0,200).forEach((item,i)=>{
      const c=sourceItem(item,i);
      if(!c)return;
      const key=c.name.toLocaleLowerCase('pt-BR');
      if(seen.has(key))return;
      seen.add(key);
      current.push(c);added++;
    });
    demoCompanies.splice(0,demoCompanies.length,...current);
    const citySel=document.getElementById('cityFilter');
    if(citySel){for(const c of current){if(!Array.from(citySel.options).some(o=>o.value===c.city)){
      const opt=document.createElement('option');opt.value=c.city;opt.textContent=c.city;citySel.appendChild(opt);
    }}}
    buildKpis();renderCharts();
    document.getElementById('allCount').textContent=String(demoCompanies.length);
    document.getElementById('pendingCount').textContent=String(allPending().length);
    if(state.tab==='pending')renderPending();
    else if(state.tab==='compare')renderCompare();
    else renderTable();
    const label=document.getElementById('adtis-ranking-sync-status');
    if(label)label.textContent=added?`${added} cadastro(s) da Visão Geral incluído(s), sem avaliação DISEC.`:'Nenhum cadastro adicional encontrado na Visão Geral.';
  }
  window.addEventListener('message',e=>{
    if(e.source!==window.parent || !e.data || e.data.tipo!=='adtis:ranking-startups')return;
    sync(e.data.items);
  });
  // Load local data when available, even if the parent shell was opened from file://.
  try{const saved=JSON.parse(localStorage.getItem('adtis2_startups_cadastradas_v1')||'[]');if(Array.isArray(saved))sync(saved)}catch(e){}
  // Ask parent for up-to-date data that is held only in memory (when localStorage is unavailable).
  if(window.parent!==window)window.parent.postMessage({tipo:'adtis:ranking-pronto'},'*');
})();
