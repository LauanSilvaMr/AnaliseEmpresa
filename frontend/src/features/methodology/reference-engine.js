/** Geometry, calculations and interactions preserved from the user-supplied reference HTML.
 * The React view owns layout; this scoped renderer owns tables and SVG chart slots.
 * @param {HTMLElement} root
 * @param {import('./types').TechnicalHost} host
 */
export function startTechnicalPanel(root,host={}){
 const abort=new AbortController();
 const scope={
  querySelector:selector=>root.querySelector(selector),
  querySelectorAll:selector=>root.querySelectorAll(selector),
  getElementById:id=>root.querySelector('#'+id),
  get activeElement(){return root.getRootNode().activeElement;},
  addEventListener:(name,listener)=>root.addEventListener(name,listener,{signal:abort.signal})
 };

function enforcePermissions(){
 if(host.editable===false)root.querySelectorAll('#perg input:not(#fq), #perg select:not(#fp):not(#ps), #add, #qtab button, [data-w], #syscut, #defnow').forEach(el=>el.disabled=true);
}
const P=[
{id:'mat',n:'Maturidade',w:40,col:'#0E7C66',c:[['Tecnologia',['Qual problema a tecnologia pretende resolver?','Existe protótipo funcional?','Qual é o TRL declarado e quais evidências o sustentam?']],['Tração',['A empresa possui clientes ativos?','Existem pilotos ou provas de conceito?']],['Equipe',['A equipe tem competências compatíveis com a solução?','Há experiência no setor de saúde?']],['Regulatório e PI',['A solução está sujeita a regulamentação específica?','Existe propriedade intelectual registrada ou em desenvolvimento?']],['Capital',['A empresa possui recursos para manter suas operações?','Consegue financiar um projeto-piloto?']]]},
{id:'ali',n:'Alinhamento',w:40,col:'#2563EB',c:[['Verticais estratégicas',['Em qual vertical a solução se enquadra, e por quê?']],['Sinergia com a âncora',['Existe complementaridade com a instituição âncora?']],['Impacto no SUS',['Qual problema do SUS a solução pode enfrentar?','Há evidências de benefícios clínicos, sociais ou operacionais?']],['Persona estratégica',['Quem usa e quem decide a aquisição da tecnologia?']],['Território',['Existe interesse em atuar no território estratégico do DISEC?']]]},
{id:'pro',n:'Prontidão',w:20,col:'#7C3AED',c:[['Intenção declarada',['A empresa demonstrou interesse formal no DISEC?']],['Agenda',['Há disponibilidade para reuniões e mentorias?']],['Decisor envolvido',['O decisor participou da entrevista?']]]}];
const ORIG=[40,40,20],
DR=['Ausência comprovada da condição.','Condição muito inicial.','Desenvolvimento parcial ou insuficiente.','Condição intermediária.','Condição avançada.','Condição consolidada e demonstrada.'],
RC=['#94A3B8','#F97316','#EAB308','#84CC16','#10B981','#0EA5E9'],
MES=['nov/26','dez','jan/27','fev','mar','abr','mai','jun','jul','ago'],
TC={Converter:'#10B981',Desenvolver:'#F59E0B',Conectar:'#3B82F6',Nutrir:'#94A3B8'},
TR={Converter:'Negociação direta, MOU, LOI, pré-contrato ou piloto.',Desenvolver:'Mentoria, preparação e pitch.',Conectar:'Parceria ou fornecimento, fora da carteira principal.',Nutrir:'Manter na base e oportunidades futuras.'},
CR=P.flatMap(p=>p.c.map(c=>c[0]));
let Q=[],k=0;
P.forEach(p=>p.c.forEach(([c,ts])=>ts.forEach(t=>Q.push({code:'Q'+String(++k).padStart(2,'0'),p:p.id,c,oc:c,t,ot:t,w:5,o:5,a:false}))));
function syncPub(){const n=$('#pubjust').value.trim().length,ok=n>10,g=$('#pubgo');g.disabled=!ok;g.style.background=ok?'#2563EB':'#CBD5E1';g.style.color=ok?'#fff':'#64748B';g.style.boxShadow=ok?'0 10px 22px -10px rgba(37,99,235,.7)':'none';$('#pubcount').textContent=n+' / mín. 11';$('#pubcount').style.color=ok?'#2563EB':'#64748B';$('#pubjust').style.borderColor=ok?'#2563EB':'#CBD5E1'}
const S={sc:{},ev:{},vp:'',vs:'',cut:60,sim:['','',''],f:'all',q:'',rc:CR[0],rules:{},log:[],j:'',sent:false,delArm:null,removed:[],pg:0,ps:'5',rp:0,mp:0,mpg:[0,0,0],mps:5};

if(host.initial){
 const initial=host.initial;
 P.forEach(p=>{if(initial.weights?.[p.id]!==undefined)p.w=initial.weights[p.id];});
 if(Array.isArray(initial.questions))Q=structuredClone(initial.questions);
 k=Q.reduce((n,q)=>Math.max(n,Number(q.code.replace(/\D/g,''))||0),0);
 if(Number.isFinite(initial.cut))S.cut=initial.cut;
 if(initial.rules)S.rules=structuredClone(initial.rules);
}
const $=s=>scope.querySelector(s),
E=s=>String(s).replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m])),
pil=id=>P.find(p=>p.id===id),
cp=c=>P.find(p=>p.c.some(x=>x[0]===c)),
sw=()=>P.reduce((a,p)=>a+p.w,0),
sv=()=>S.sim.map(x=>{const n=parseFloat(x);return isNaN(n)?null:n}),
okv=v=>v[0]!==null&&v[1]!==null&&[0,1,2].every(i=>v[i]===null||(v[i]>=0&&v[i]<=100)),
NF=v=>((v[0]||0)*P[0].w+(v[1]||0)*P[1].w+(v[2]||0)*P[2].w)/100,
clamp=(x,m=100)=>Math.min(m,Math.max(0,Number(x)||0)),
lg=t=>S.log.unshift(new Date().toLocaleTimeString('pt-BR')+' · '+t),
pct=x=>x.toFixed(2)+'%';
const CW={'Tecnologia':10,'Tração':10,'Equipe':7,'Regulatório e PI':8,'Capital':5,'Verticais estratégicas':12,'Sinergia com a âncora':10,'Impacto no SUS':8,'Persona estratégica':5,'Território':5,'Intenção declarada':10,'Agenda':5,'Decisor envolvido':5};
if(host.initial?.criterionWeights)Object.assign(CW,host.initial.criterionWeights);
function eff(q){if(q.a)return 0;const p=pil(q.p),ps=p.c.reduce((a,[cn])=>a+CW[cn],0),t=Q.filter(x=>!x.a&&x.c===q.c).reduce((a,x)=>a+x.w,0);return t&&ps?CW[q.c]*p.w/ps*q.w/t:0}
const trail=(m,a)=>a>=S.cut?(m>=S.cut?'Converter':'Desenvolver'):(m>=S.cut?'Conectar':'Nutrir');
const svgNS=(vb,label,inner)=>`<svg viewBox='${vb}' preserveAspectRatio='xMidYMid meet' role='img' aria-label='${label}'>${inner}</svg>`;

/* gráficos v2 */
const PI2=Math.PI*2,polr=(cx,cy,r,a)=>[cx+r*Math.cos(a),cy+r*Math.sin(a)],fx=x=>x.map(n=>n.toFixed(1)).join(','),
arcP=(cx,cy,R,r,a0,a1,fill,tip,op=1)=>{const d=a1-a0;if(d<=1e-4)return '';const t=`<title>${E(tip)}</title>`;if(d>=PI2-1e-4)return `<circle cx='${cx}' cy='${cy}' r='${(R+r)/2}' fill='none' stroke='${fill}' stroke-width='${R-r}' opacity='${op}'>${t}</circle>`;const lf=d>Math.PI?1:0;return `<path d='M${fx(polr(cx,cy,R,a0))} A${R} ${R} 0 ${lf} 1 ${fx(polr(cx,cy,R,a1))} L${fx(polr(cx,cy,r,a1))} A${r} ${r} 0 ${lf} 0 ${fx(polr(cx,cy,r,a0))} Z' fill='${fill}' opacity='${op}' stroke='#fff' stroke-width='1.5'>${t}</path>`},
radT=(cx,cy,r,a,txt,sz,col,wt)=>{const [x,y]=polr(cx,cy,r,a),dg=a*180/Math.PI;return `<text transform='translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${(Math.cos(a)<0?dg+180:dg).toFixed(1)})' text-anchor='middle' dominant-baseline='central' font-size='${sz}' font-weight='${wt}' style='fill:${col};pointer-events:none'>${E(txt)}</text>`},
SHORT={'Regulatório e PI':'Reg. e PI','Verticais estratégicas':'Verticais','Sinergia com a âncora':'Sinergia','Impacto no SUS':'Impacto SUS','Persona estratégica':'Persona','Intenção declarada':'Intenção','Decisor envolvido':'Decisor'},
shortN=n=>SHORT[n]||(n.length>11?n.split(' ')[0]:n),
wrapC=(svg,lgd)=>`<div class='nw'><div class='ns'>${svg}</div><div class='lg'>${lgd}</div></div>`,
dot=c=>`<b style='background:${c}'></b>`;

function hex(){const LK=[['V1','IFA','ali'],['V2','Reativos de diagnóstico','ali'],['V3','Insumos médico-hospitalares','ali'],['V4','Soluções digitais','ali'],['V5','Inovação social','ali'],['V6','Ciência de fronteira','ali']],PN={mat:'Maturidade',ali:'Alinhamento',pro:'Prontidão'},IX={mat:0,ali:1,pro:2},ax=LK.map((_,i)=>-Math.PI/2+i*PI2/LK.length),cx=340,cy=250,R=165;const raw=sv(),on=raw.every(x=>x!==null),val=k=>on?Math.min(100,Math.max(0,raw[IX[k]])):0;let s='';[1,2,3,4].forEach(g=>{s+=`<polygon points='${ax.map(a=>fx(polr(cx,cy,R*g/4,a))).join(' ')}' fill='${g===4?'#F8FAFC':'none'}' stroke='#CBD5E1'/>`});ax.forEach(a=>{const [ex,ey]=polr(cx,cy,R,a);s+=`<line x1='${cx}' y1='${cy}' x2='${ex.toFixed(1)}' y2='${ey.toFixed(1)}' stroke='#CBD5E1'/>`});const pts=ax.map((a,i)=>polr(cx,cy,R*val(LK[i][2])/100,a));s+=`<polygon points='${pts.map(p=>fx(p)).join(' ')}' fill='rgba(71,85,105,.14)' stroke='#475569' stroke-width='2' stroke-linejoin='round'/>`;pts.forEach((p,i)=>{s+=`<circle cx='${p[0].toFixed(1)}' cy='${p[1].toFixed(1)}' r='4.5' fill='#475569' stroke='#fff' stroke-width='2'><title>${E(LK[i][1])} · ${PN[LK[i][2]]} ${on?val(LK[i][2]).toFixed(1)+'%':'sem valor'}</title></circle>`});ax.forEach((a,i)=>{const c=Math.cos(a),sn=Math.sin(a),[lx,ly]=polr(cx,cy,R+16,a),an=c>.3?'start':c<-.3?'end':'middle',dy=sn<-.5?-40:6,k=LK[i][2];s+=`<text x='${lx.toFixed(1)}' y='${(ly+dy).toFixed(1)}' text-anchor='${an}' font-size='15' font-weight='800' style='fill:#0D2925'>${LK[i][0]}</text><text x='${lx.toFixed(1)}' y='${(ly+dy+16).toFixed(1)}' text-anchor='${an}' font-size='12.5' style='fill:#64748B'>${E(LK[i][1])}</text><text x='${lx.toFixed(1)}' y='${(ly+dy+31).toFixed(1)}' text-anchor='${an}' font-size='12.5' font-weight='700' style='fill:#475569'>${PN[k]} · ${on?val(k).toFixed(1)+'%':'—'}</text>`});return wrapC(svgNS('0 0 680 500','Hexágono das seis verticais',s),on?`<span>${dot('#475569')}Valor do pilar no simulador (0 a 100%)</span>`:`<span style='color:#64748B'>Preencha o simulador para ver os valores. Escala de 0 a 100%.</span>`)}

// Mapa de influência: um pilar por vez (abas) e as perguntas desse pilar de 5 em 5 ou de 10 em 10, agrupadas por critério.
function sun(){S.mp=Math.min(Math.max(S.mp|0,0),P.length-1);const p=P[S.mp],mps=S.mps===10?10:5,
tabs=`<div class='mi-tabs' role='tablist'>${P.map((x,i)=>{const n=Q.filter(q=>q.p===x.id&&!q.a).length;return `<button type='button' role='tab' aria-selected='${i===S.mp}' class='mi-tab${i===S.mp?' on':''}' style='--c:${x.col}' data-mp='${i}'>${E(x.n)}<small>${x.w}% · ${n}</small></button>`}).join('')}</div>`,
cs=p.c.map(([cn])=>{const qs=Q.filter(q=>q.c===cn&&!q.a);return{n:cn,v:qs.reduce((x,q)=>x+eff(q),0),qs}}),pt=cs.reduce((x,c)=>x+c.v,0),
flat=cs.flatMap(c=>c.qs.map(q=>({c,q}))),pages=Math.max(1,Math.ceil(flat.length/mps));S.mpg[S.mp]=Math.min(Math.max(S.mpg[S.mp]||0,0),pages-1);
const pg=S.mpg[S.mp],vis=flat.slice(pg*mps,pg*mps+mps),grupos=[];vis.forEach(({c,q})=>{const g=grupos[grupos.length-1];if(g&&g.c===c)g.qs.push(q);else grupos.push({c,qs:[q]})});
const crit=cs.filter(c=>!c.qs.length).map(c=>`<div class='mi-r'><div class='mi-t'><span>${E(c.n)}</span><b>${c.v.toFixed(1)}%</b></div><div class='mi-q'>sem perguntas ativas</div></div>`).join('');
const body=grupos.map(({c,qs})=>`<div class='mi-r'><div class='mi-t'><span>${E(c.n)}</span><b>${c.v.toFixed(1)}%</b></div><div class='mi-b'><i style='width:${Math.min(100,c.v/Math.max(p.w,1)*100).toFixed(1)}%'></i></div><div class='mi-q'>${qs.map(q=>`<span class='mi-qq'><b>${q.code}</b> ${E(q.t)}</span>`).join('')}</div></div>`).join('');
const ini=flat.length?pg*mps+1:0,fim=Math.min(flat.length,pg*mps+mps);
return `<div class='mi mi-one' style='--c:${p.col}'>${tabs}<div class='mi-p'><div class='mi-h'><b>${E(p.n)}<small>${p.w}% da nota</small></b><span>${pt.toFixed(1)}% ativo · ${flat.length} perguntas</span></div><div class='mi-body'>${body||'<div class="empty">Nenhuma pergunta ativa neste pilar.</div>'}${pg===pages-1?crit:''}</div></div><div class='mi-pg'><span>${ini}–${fim} de ${flat.length} · ver <button type='button' data-mps='5' class='${mps===5?'on':''}' aria-pressed='${mps===5}'>5</button><button type='button' data-mps='10' class='${mps===10?'on':''}' aria-pressed='${mps===10}'>10</button></span><span><button type='button' data-mpg='-1' ${pg<=0?'disabled':''}>‹ Anterior</button><b>${pg+1} de ${pages}</b><button type='button' data-mpg='1' ${pg>=pages-1?'disabled':''}>Próxima ›</button></span></div></div>`}
function nota(){const v=sv(),on=okv(v),f=on?NF(v):null,X=20,TW=360,H=14;let g=`<text x='${X}' y='34' font-size='34' font-weight='800' style='fill:#0F172A'>${on?f.toFixed(1):sw()+'%'}</text><text x='${X}' y='54' font-size='12' style='fill:#64748B'>${on?'de 100 pontos':'soma dos pesos'}</text>`;
P.forEach((p,i)=>{const y=86+i*54,val=on?clamp(v[i]):0,pts=val*p.w/100,w=val/100*TW;
g+=`<text x='${X}' y='${y+12}' font-size='13' font-weight='800' style='fill:${p.col}'>${p.n}</text><text x='${X+TW}' y='${y+12}' text-anchor='end' font-size='13' font-weight='800' style='fill:#0F172A'>${on?pts.toFixed(2)+' / '+p.w+' pts':'peso '+p.w+'%'}</text><rect x='${X}' y='${y+22}' width='${TW}' height='${H}' rx='7' fill='${p.col}' opacity='.16'/>${on&&w>0?`<rect x='${X}' y='${y+22}' width='${w.toFixed(1)}' height='${H}' rx='7' fill='${p.col}'/>`:''}`});
const row=(c,n,x)=>`<div style='display:flex;justify-content:space-between;width:100%;gap:8px'><span>${dot(c)}${n}</span><span style='color:#0F172A;font-weight:800'>${x}</span></div>`;
return wrapC(svgNS('0 0 400 250','Composição da nota',g),P.map((p,i)=>row(p.col,p.n,on?(v[i]*p.w/100).toFixed(2)+' / '+p.w+' pts · '+(f>0?v[i]*p.w/f:0).toFixed(0)+'%':'peso '+p.w+'%')).join('')+(on?`<div style='width:100%;text-align:center;margin-top:2px'><span class='st' style='background:${TC[trail(v[0],v[1])]}'>${trail(v[0],v[1])}</span></div>`:`<span style='width:100%;text-align:center;color:#94A3B8'>Cor forte = pontos obtidos; cor clara = pontos possíveis. Preencha o simulador.</span>`))}

function corte(){const cs=[...new Set([40,50,60,70,80,S.cut])].sort((a,b)=>a-b);return '<div class="cr">'+cs.map(c=>{const sh=[['Converter',(100-c)**2/100],['Desenvolver',c*(100-c)/100],['Conectar',c*(100-c)/100],['Nutrir',c*c/100]];return `<div><div class="h">Corte ${c}${c===60?' · oficial':''}${c===S.cut&&c!==60?' · simulado':''}<span>${sh.map(([id,x])=>x.toFixed(0)+'%').join(' · ')}</span></div><div class="stk">${sh.map(([id,x])=>`<i style="flex:${Math.max(x,.001)} 0 0;background:${TC[id]}" title="${id}: ${x.toFixed(1)}%">${x>=10?x.toFixed(0)+'%':''}</i>`).join('')}</div></div>`}).join('')+'</div>'}

function rowHTML(q,MX){const e=eff(q),col=pil(q.p).col,st=q.a?'arquivada':(q.o===0&&!q.ot?'nova':(q.t!==q.ot||q.w!==q.o||q.c!==q.oc?'alterada':'vigente')),stc={arquivada:'#94A3B8',nova:'#2563EB',alterada:'#D97706',vigente:'#059669'}[st];
return `<tr class='${q.a?'arch':''}'><td><b style='color:${col}'>${q.code}</b></td><td><input value='${E(q.t)}' data-t='${q.code}' aria-label='Enunciado ${q.code}'></td><td><select data-qc='${q.code}' aria-label='Critério ${q.code}'>${CR.map(c=>`<option ${c===q.c?'selected':''}>${E(c)}</option>`).join('')}</select></td><td><input type='number' min='0' max='10' value='${q.w}' data-qw='${q.code}' aria-label='Peso ${q.code}'></td><td><div style='width:80px;height:8px;background:#EEF2F7;border-radius:4px;overflow:hidden'><i style='display:block;height:100%;width:${(e/MX*100).toFixed(1)}%;background:${col}'></i></div></td><td class='num' style='color:${col}'>${pct(e)}</td><td><span class='st' style='background:${stc}'>${st}</span></td><td><button data-a='${q.code}'>${q.a?'Reativar':'Arquivar'}</button> <button class='dg${S.delArm===q.code?' on':''}' data-del='${q.code}'>${S.delArm===q.code?'Confirmar remoção':'Remover'}</button></td></tr>`}

const VMAP={'V2':'5','V6':'5','V3':'4','V4':'3','V5':'3','Adjacente':'2','Fora':'1'};
const VOPT=[['V1','V1 · IFA (sem régua no resumo)'],['V2','V2 · Reativos de diagnóstico (prioritária)'],['V3','V3 · Insumos médico-hospitalares'],['V4','V4 · Soluções digitais'],['V5','V5 · Inovação social'],['V6','V6 · Ciência de fronteira'],['Adjacente','Saúde adjacente (gestão, capacitação, esporte)'],['Fora','Fora das verticais']];
const B1R={'':'— em branco','1':'1 · fora das verticais','2':'2 · saúde adjacente','3':'3 · V4 ou V5 com encaixe claro','4':'4 · V3, ou V4 com função clínica','5':'5 · V2 ou V6 com encaixe direto'};
const GEN={'':'— em branco','1':'1 · ausente','2':'2 · inicial','3':'3 · intermediário','4':'4 · avançado','5':'5 · consolidado'};
function dimPct(i){const p=P[i];let num=0,den=0;p.c.forEach(([cn])=>{const sc=S.sc[cn];if(sc===undefined||sc==='')return;num+=((+sc-1)/4)*CW[cn];den+=CW[cn]});return den?num/den*100:null}
function syncSim(){S.sim=[0,1,2].map(i=>{const d=dimPct(i);return d===null?'':d.toFixed(2)})}
function triageHTML(){
 const vopt=sel=>`<option value="">Nenhuma</option>`+VOPT.map(([k,l])=>`<option value="${k}"${k===sel?' selected':''}>${E(l)}</option>`).join('');
 const rowFor=(cn)=>{const sc=S.sc[cn]||'',b1=cn==='Verticais estratégicas',opts=b1?B1R:GEN,need=+sc>3&&!(S.ev[cn]||'').trim();
  return `<div class='tg-r'><span class='n'>${E(cn)}</span><span class='w'>${CW[cn]}%</span><select data-sc="${E(cn)}" aria-label="Nota ${E(cn)}">${Object.keys(opts).map(k=>`<option value="${k}"${k===sc?' selected':''}>${E(opts[k])}</option>`).join('')}</select><div class='tg-ev'>${+sc>3?`<input data-ev="${E(cn)}" value="${E(S.ev[cn]||'')}" placeholder="Evidência obrigatória acima de 3: link ou anotação" aria-label="Evidência ${E(cn)}"><div class='tg-warn' data-warn="${E(cn)}">${need?'⚠ evidência obrigatória':''}</div>`:`<span class='tg-na'>Não exige evidência (nota até 3)</span>`}</div></div>`};
 const dims=P.map((p,i)=>{const d=dimPct(i);const b1=p.id==='ali'?`<div class='tg-b1'><label>Vertical principal (define o B1)<select data-vp aria-label="Vertical principal">${vopt(S.vp)}</select></label><label>Vertical secundária (registro)<select data-vs aria-label="Vertical secundária">${vopt(S.vs)}</select></label><p>Régua do B1: V2 e V6 = 5 · V3 = 4 · V4 e V5 = 3 · saúde adjacente = 2 · fora = 1. V1 não tem régua definida, então a nota é escolhida à mão.</p></div>`:'';
  return `<div class='tg-d' style='--c:${p.col}'><div class='tg-dh'><div><b>${p.n}</b><span class='tg-pw'>${p.w}% da nota</span></div><div class='tg-res'><span>${d===null?'sem nota ainda':'resultado'}</span><strong>${d===null?'—':d.toFixed(1)+'%'}</strong></div></div><div class='tg-bar'><i style='width:${d===null?0:d.toFixed(1)}%'></i></div>${b1}${p.c.map(([cn])=>rowFor(cn)).join('')}</div>`}).join('');
 const tot=[0,1,2].map(i=>dimPct(i)).filter(x=>x!==null);
 return `<div class='tg'><div class='tg-h'><span>Critério</span><span>Peso</span><span>Nota 1–5</span><span>Evidência</span></div>${dims}<div class='tg-tot'><span>Dimensões preenchidas: ${tot.length} de 3</span><span>Pesos de cada critério somam 100 · configurável</span></div></div>`}
function renderTriage(){const el=scope.getElementById('triageBody');if(el)el.innerHTML=triageHTML()}

function draw(){const v=sv(),on=okv(v),f=on?NF(v):null,t=on?trail(v[0],v[1]):null,A=Q.filter(q=>!q.a),W=sw(),arch=Q.length-A.length,MX=Math.max(...Q.map(eff),.0001);
$('#qcount').textContent=`${A.length} ativas · ${arch} arquivadas · ${Q.length} no total`;
const list=Q.filter(q=>(S.f==='all'||q.p===S.f)&&(q.t+q.c+q.code).toLowerCase().includes(S.q.toLowerCase()));
const ps=S.ps==='all'?Math.max(list.length,1):+S.ps,pages=Math.max(1,Math.ceil(list.length/ps));S.pg=Math.min(Math.max(S.pg,0),pages-1);const pageList=list.slice(S.pg*ps,S.pg*ps+ps),tot=list.length;
$('#pager').innerHTML=`<span style='color:#64748B;font-weight:600'>${tot?`${S.pg*ps+1}–${Math.min(tot,S.pg*ps+ps)} de ${tot} perguntas`:'0 perguntas'}</span><span><button data-pg='-1' ${S.pg<=0?'disabled':''}>‹ Anterior</button><b>Página ${S.pg+1} de ${pages}</b><button data-pg='1' ${S.pg>=pages-1?'disabled':''}>Próxima ›</button></span>`;
$('#qtab').innerHTML=`<thead><tr><th>Cód.</th><th>Enunciado</th><th>Critério</th><th>Peso</th><th>Influência</th><th class='num'>% nota</th><th>Situação</th><th>Ações</th></tr></thead><tbody>${pageList.map(q=>rowHTML(q,MX)).join('')||'<tr><td colspan=8><div class="empty">Nenhuma pergunta encontrada.</div></td></tr>'}</tbody>`;
scope.querySelectorAll('[data-k]').forEach(el=>{el.innerHTML=({hex,sun,nota})[el.dataset.k]()});
{const kt=(l,vv,sf,bd,bar,sb,ac)=>`<div class='kt' style='--ac:${ac}'><div class='kh'><span class='l'>${l}</span><span class='kb'>${bd}</span></div><div class='v'>${vv}${sf?`<small>${sf}</small>`:''}</div>${bar}<div class='s'>${sb}</div></div>`,
br=(w,segs,mk)=>`<div class='kbar'><div class='kf' style='width:${Math.max(0,Math.min(100,w))}%'>${segs.map(([n,c])=>`<i style='flex:${n}${c?';background:'+c:''}'></i>`).join('')}</div>${mk!=null?`<u style='left:${mk}%'></u>`:''}</div>`,
ap=Q.length?Math.round(A.length/Q.length*100):0,dc=S.cut-60,tc=on?TC[t]:'#2563EB',cov=CR.filter(c=>A.some(q=>q.c===c)).length,cp=Math.round(cov/CR.length*100),W2=Math.min(W,100);
$('#simExtra').innerHTML=kt('Soma dos pesos',W2,'/ 100 pts',W2+'%'+(W===100?' ✓':''),br(W2,P.map(p=>[p.w,p.col])),(W===100?'válida · ':'faltam '+(100-W2)+'% · ')+P.map(p=>p.n.slice(0,3)+' '+p.w+'%').join(' · '),W===100?'#059669':'#E11D48');
$('#kpi-cells').innerHTML=[
kt('Nota simulada',on?f.toFixed(1):'—','/ 100 pts',on?f.toFixed(1)+'%':'—%',br(on?f:0,[[1,tc]],S.cut),on?'trilha '+t+' · marcador = corte '+S.cut+'%':'informe os 3 pilares',tc),
kt('Perguntas ativas',A.length,'/ '+Q.length,ap+'%',br(ap,[[1,'']]),arch+' arquivadas ('+(100-ap)+'%) · '+A.length+' ativas ('+ap+'%)','#7C3AED'),
kt('Corte simulado',S.cut,'/ 100 pts',S.cut+'%'+(dc===0?' · oficial':' · '+(dc>0?'+':'')+dc+' pp'),br(S.cut,[[1,'']],60),'marcador preto = corte oficial (60 · 60%)','#E11D48')].join('')}
{const tr=$('#trail'),PI=Math.PI,gArc=(a0,a1,r,col,w,cap='round')=>`<path d='M${fx(polr(110,105,r,a0))} A${r} ${r} 0 ${a1-a0>PI+1e-6?1:0} 1 ${fx(polr(110,105,r,a1))}' fill='none' stroke='${col}' stroke-width='${w}' stroke-linecap='${cap}'/>`,gAng=PI+PI*S.cut/100,[k1,k2]=polr(110,105,66,gAng),[k3,k4]=polr(110,105,100,gAng),[k5,k6]=polr(110,105,113,gAng),
gauge=`<svg viewBox='-14 -26 248 156' style='width:100%;height:auto;overflow:visible' role='img' aria-label='Nota simulada'>${gArc(PI,gAng,80,'#FEE2E2',20,'butt')}${gArc(gAng,2*PI,80,'#DCFCE7',20,'butt')}${on&&f>0?gArc(PI,PI+PI*f/100,80,TC[t],20):''}<line x1='${k1.toFixed(1)}' y1='${k2.toFixed(1)}' x2='${k3.toFixed(1)}' y2='${k4.toFixed(1)}' stroke='#E11D48' stroke-width='2.5'/><text x='${k5.toFixed(1)}' y='${k6.toFixed(1)}' text-anchor='middle' font-size='10.5' font-weight='800' style='fill:#E11D48'>corte ${S.cut}%</text><text x='30' y='124' text-anchor='middle' font-size='10' style='fill:#94A3B8'>0</text><text x='190' y='124' text-anchor='middle' font-size='10' style='fill:#94A3B8'>100</text><text x='110' y='90' text-anchor='middle' font-size='40' font-weight='800' style='fill:#0F172A'>${on?f.toFixed(1):'—'}<tspan font-size='18'>${on?'%':''}</tspan></text><text x='110' y='111' text-anchor='middle' font-size='11' font-weight='700' style='fill:#64748B'>${on?'da pontuação máxima':'nota simulada'}</text></svg>`,
tw=on?P.map((p,i)=>v[i]*p.w):P.map(p=>p.w),tz=tw.reduce((a,b)=>a+b,0)||1,sh=tw.map(x=>x/tz*100),
bars=P.map((p,i)=>`<i style='flex:${sh[i]};background:${p.col}' title='${p.n}'>${on?(sh[i]>=10?sh[i].toFixed(0)+'%':''):p.w+'%'}</i>`).join(''),
ttl=x=>`<div style='margin-top:14px;font-size:10.5px;font-weight:800;color:#64748B;text-transform:uppercase;letter-spacing:.04em'>${x}</div>`,up=x=>x>=S.cut,tc=on?TC[t]:'#94A3B8',
chip=(n,val,col,rest)=>`<div style='flex:1;background:#fff;border:1px solid #E5EBF2;border-radius:10px;padding:7px 10px'><div style='font-size:10px;font-weight:800;color:#64748B;text-transform:uppercase'>${n}</div><div style='font-size:17px;font-weight:800;color:${col}'>${val} <span style='font-size:11px'>${rest}</span></div></div>`,
nm=on?Math.max(0,S.cut-v[0]):0,na=on?Math.max(0,S.cut-v[1]):0,
need=!on?'':t==='Converter'?'Já está na trilha de maior prioridade.':'Para Converter: '+[na>0?'+'+na.toFixed(1)+' em Alinhamento':'',nm>0?'+'+nm.toFixed(1)+' em Maturidade':''].filter(Boolean).join(' e ')+'.';
tr.innerHTML=`<div style='font-size:10.5px;font-weight:800;color:#64748B;text-transform:uppercase;letter-spacing:.04em'>Trilha</div><div style='margin-top:6px'><span style='background:${tc};color:#fff;border-radius:99px;padding:5px 16px;font-weight:800;font-size:15px'>${on?t:'Sem cenário'}</span></div><p style='margin:8px 0 0;font-size:12px;color:#334155'>${on?TR[t]:'Escolha um cenário ou informe os três pilares.'}</p><div style='display:flex;gap:8px;margin-top:12px'>${on?chip('Maturidade',v[0].toFixed(0)+'%',up(v[0])?'#059669':'#E11D48',(up(v[0])?'≥ ':'< ')+S.cut+'%')+chip('Alinhamento',v[1].toFixed(0)+'%',up(v[1])?'#059669':'#E11D48',(up(v[1])?'≥ ':'< ')+S.cut+'%'):chip('Maturidade','—','#94A3B8','corte '+S.cut+'%')+chip('Alinhamento','—','#94A3B8','corte '+S.cut+'%')}</div>${need?`<p class='note'>${need}</p>`:''}${ttl(on?'Quem puxa a nota (% da nota)':'Peso de cada pilar')}<div class='stk'>${bars}</div><div style='margin-top:auto;padding-top:16px'>${gauge}</div>`;
$('.sim').style.setProperty('--cu',S.cut);scope.querySelectorAll('[data-w]').forEach(el=>{const p=pil(el.dataset.w);el.max=100-(sw()-p.w);if(el!==scope.activeElement)el.value=p.w});
scope.querySelectorAll('[data-sim]').forEach(el=>{const x=S.sim[+el.dataset.sim];if(el!==scope.activeElement)el.value=x===''&&el.type==='range'?0:x;if(el.type==='range')el.style.setProperty('--p',(parseFloat(x)||0)+'%')});
['cut','cutr'].forEach(id=>{const e=$('#'+id);if(e!==scope.activeElement)e.value=S.cut;if(id==='cutr')e.style.setProperty('--p',S.cut+'%')});
scope.querySelectorAll('[data-wt]').forEach(el=>el.textContent='peso '+P[+el.dataset.wt].w+'%');
scope.querySelectorAll('[data-pts]').forEach(el=>{const i=+el.dataset.pts,x=v[i],p=P[i];el.innerHTML=x===null?`— de ${p.w} pts · — da nota`:x<0||x>100?'Informe um valor de 0 a 100':`<b>${(x*p.w/100).toFixed(1)}</b> de ${p.w} pts · <b>${f>0?(x*p.w/f).toFixed(0):0}%</b> da nota`+(i<2?` · <b style='color:${up(x)?'#059669':'#E11D48'}'>${up(x)?'▲ acima':'▼ abaixo'} do corte</b>`:'')})}
const tree=P.map(p=>({p,t:Q.filter(q=>q.p===p.id&&!q.a).reduce((a,q)=>a+eff(q),0)})),sorted=Q.filter(q=>!q.a).map(q=>({q,e:eff(q)})).sort((a,b)=>b.e-a.e);let cum=0,n80=0;
{const tot=W||100;let cum=0,done=false,n=0;
const rowsHTML=sorted.map((x,i)=>{const pc=x.e/tot*100,core=!done,col=pil(x.q.p).col;cum+=pc;let lim='';if(!done&&cum>=79.995){done=true;n=i+1;lim=`<div class='lim'>${n} perguntas já somam ${cum.toFixed(0)}% da nota</div>`}
return `<div class='rk' style='${core?'':'opacity:.55'}'><span class='cd' style='background:${col}'>${x.q.code}</span><span class='tx' title='${E(x.q.t)}'>${E(x.q.t)}</span><div class='tr'><i style='width:${x.e/MX*100}%;background:linear-gradient(90deg,${col}66,${col})'></i></div><span class='v' style='color:${col}'>${pc.toFixed(1)}%</span><span class='c'>${cum.toFixed(0)}%</span></div>${lim}`});
const RP=rowsHTML.length||1,rpages=Math.max(1,Math.ceil(rowsHTML.length/RP));S.rp=Math.min(Math.max(S.rp,0),rpages-1);const rs=S.rp*RP,re=Math.min(rowsHTML.length,rs+RP);
$('#rank').innerHTML=rowsHTML.slice(rs,re).join('')||'<div class="empty">Nenhuma pergunta ativa.</div>';
$('#rankpg').innerHTML=`<span style='color:#64748B;font-weight:600'>${rowsHTML.length?`${rs+1}–${re} de ${rowsHTML.length} perguntas`:'0 perguntas'}</span><span><button data-rp='-1' ${S.rp<=0?'disabled':''}>‹ Voltar</button><b>Página ${S.rp+1} de ${rpages}</b><button data-rp='1' ${S.rp>=rpages-1?'disabled':''}>Passar ›</button></span>`;
$('#pareto').textContent=n?`${n} de ${sorted.length} perguntas = 80% da nota`:'—'}
P.forEach((p,i)=>{const d=p.w-ORIG[i];$(`[data-wb="${p.id}"]`).innerHTML=`<div class='kbar' style='--ac:${p.col}'><div class='kf' style='width:${Math.min(100,p.w)}%'><i></i></div><u style='left:${ORIG[i]}%' title='vigente'></u></div>`;
$(`[data-wd="${p.id}"]`).innerHTML=`Vigente <b>${ORIG[i]}%</b> → rascunho <b style='color:${p.col}'>${p.w}%</b> <span class='st' style='background:${d===0?'#94A3B8':d<0?'#E11D48':'#059669'}'>${d>0?'+':''}${d} pp</span><br>Critérios: <b>${p.c.map(([cn])=>cn.split(' ')[0]+' '+CW[cn]).join(' · ')}</b><br>${on?`Pontos finais: <b style='color:${p.col}'>${(v[i]*p.w/100).toFixed(2)}</b> de ${p.w} pts`:'Pontos finais: preencha o simulador'}`});
$('#pesos').innerHTML=`<div style='display:flex;justify-content:space-between;font-size:12px;font-weight:800;margin-top:12px'><span>Total distribuído</span><span style='color:${W===100?'#059669':'#E11D48'}'>${W}% de 100%${W===100?' ✓':''}</span></div><div class='kbar' style='margin-top:6px'><div class='kf' style='width:${Math.min(100,W)}%'>${P.map(p=>`<i style='flex:${p.w};background:${p.col}'></i>`).join('')}</div></div><p class='note'>${W===100?'Soma válida.':'Faltam '+(100-W)+'% para fechar 100%.'}</p><p class='note' style='color:#0D2925;font-weight:800;font-size:13px'>${on?'Nota final: '+f.toFixed(1)+' de 100 pontos':'Nota final: preencha o simulador'}</p>`;
const act=Q.filter(q=>!q.a),bins=Array(11).fill(0);act.forEach(q=>bins[Math.min(10,Math.max(0,Math.round(q.w)))]++);const bm=Math.max(...bins,1),avg=act.length?act.reduce((a,q)=>a+q.w,0)/act.length:0,bc=i=>i<=3?'#94A3B8':i<=6?'#3B82F6':'#10B981';
{const mxb=Math.max(...bins,1),t2=act.length||1;
$('#mos').innerHTML=bins.map((c,i)=>{const r=c/mxb*.8;return `<div class='hc' title='Peso ${i}: ${c} pergunta(s) · ${(c/t2*100).toFixed(0)}%'><span style='flex:${1-r}'></span><span class='hn'>${c||''}</span><span class='hp'>${c?(c/t2*100).toFixed(0)+'%':''}</span><i style='flex:${r};background:${bc(i)}'></i></div>`}).join('');
$('#hx').innerHTML=bins.map((c,i)=>`<b>${i}</b>`).join('');
$('#media').innerHTML=`<div class='lg' style='justify-content:space-between'>${[['baixo 0–3',0,3,'#94A3B8'],['médio 4–6',4,6,'#3B82F6'],['alto 7–10',7,10,'#10B981']].map(([n,a,b,c])=>{const k=bins.slice(a,b+1).reduce((x,y)=>x+y,0);return `<span><b style='background:${c}'></b>${n}: <span style='font-weight:800;color:#0F172A'>${k} (${(k/t2*100).toFixed(0)}%)</span></span>`}).join('')}</div><p class='note'>Peso médio <b>${avg.toFixed(2)}</b> · ${act.length} perguntas ativas</p>`}
$('#corte').innerHTML=corte();
$('#hist').innerHTML=S.log.length?S.log.map(x=>`<div class='hl' title='${E(x)}'><b>${E(x.split(' · ')[0])}</b><span>${E(x.split(' · ').slice(1).join(' · '))}</span></div>`).join(''):'<div class="empty">Nenhuma alteração ainda.</div>';$('#hist').scrollTop=0;
const chg=Q.filter(q=>q.a||q.w!==q.o||q.t!==q.ot||q.c!==q.oc||(q.o===0&&!q.ot)),rm=S.removed;
$('#chg').textContent='Mudanças vs. vigente: '+(chg.length||rm.length?[...chg.map(q=>q.code+(q.a?' arquivada':q.o===0&&!q.ot?' criada':' alterada')),...rm.map(c=>c+' removida')].join(' · '):'nenhuma')+(P.some((p,i)=>p.w!==ORIG[i])?' · pesos dos pilares alterados':'')+'.';
{const act=Q.filter(q=>!q.a),cov2=CR.filter(c=>act.some(q=>q.c===c)).length,W3=sw(),ok3=W3===100,nch=chg.length+rm.length;
$('#concl').innerHTML=`<div class='cg'>${P.map(p=>`<div class='ct' style='--c:${p.col}'><b>${p.n}</b><span class='cv'>${p.w}%</span><small>${p.c.length} critérios · ${act.filter(q=>q.p===p.id).length} perguntas ativas</small></div>`).join('')}</div><div class='kg5'>${[['Nota máxima','100 pts'],['Corte do sistema',S.cut+'%'],['Perguntas ativas',act.length+' / '+Q.length],['Critérios cobertos',cov2+' / '+CR.length],['Alterações',(nch?nch:'0')+' vs. vigente']].map(([l,v])=>`<div class='k5'><span>${l}</span><b>${v}</b></div>`).join('')}</div><div style='display:flex;flex-wrap:wrap;align-items:center;gap:12px;margin-top:12px'>${S.def?`<span style='color:#0E7C66;font-weight:800;font-size:14px'>✓ Metodologia definida em ${S.def}. Base ativa do sistema.</span>`:`<button id='defnow' ${ok3?'':'disabled'} style='border:0;border-radius:10px;background:#0E7C66;color:#fff;font-weight:800;font-size:14px;padding:11px 20px;cursor:pointer;${ok3?'':'opacity:.45;cursor:not-allowed'}'>Publicar como base do sistema</button><span style='color:#64748B;font-size:12.5px'>${ok3?`Publica ${P.length} pilares · ${act.length} perguntas · corte ${S.cut}%`:'Ajuste os pesos para 100% antes de publicar.'}</span>`}</div>`}
const okSend=W===100&&S.j.trim().length>=10;$('#send').disabled=!okSend;
$('#gm').textContent=S.sent?'Registrada como demonstração. Nada oficial foi alterado.':W!==100?'Pesos precisam somar 100%.':S.j.trim().length<10?'Justificativa obrigatória (mín. 10 caracteres).':'Pronto para envio.';
$('#gm').style.color=okSend||S.sent?'#059669':'#64748B';
$('#rules').innerHTML=DR.map((d,i)=>`<div class='rr'><b style='background:${RC[i]}'>${i}</b><input data-r='${i}' aria-label='Nível ${i}' value='${E((S.rules[S.rc]||DR)[i])}'></div>`).join('');enforcePermissions();}

function fillSelects(){$('#nc').innerHTML=P.map(p=>`<optgroup label='${p.n}'>${p.c.map(c=>`<option value='${E(c[0])}'>${E(c[0])}</option>`).join('')}</optgroup>`).join('');$('#rc').innerHTML=CR.map(c=>`<option ${c===S.rc?'selected':''}>${E(c)}</option>`).join('')}

scope.addEventListener('input',e=>{const t=e.target;if(t.dataset&&t.dataset.ev!==undefined){S.ev[t.dataset.ev]=t.value;const w=scope.querySelector(`[data-warn="${t.dataset.ev}"]`);if(w)w.textContent=(+S.sc[t.dataset.ev]>3&&!t.value.trim())?'⚠ evidência obrigatória':'';syncSim();draw();return}
if(t.dataset.sim!==undefined){let x=t.value;if(x!==''&&!isNaN(+x)){x=String(Math.min(100,Math.max(0,+x)));if(x!==t.value&&t.type==='number')t.value=x}S.sim[+t.dataset.sim]=x}
else if(t.id==='cut'||t.id==='cutr'){S.cut=clamp(t.value);if(t.id==='cut'&&t.value!==''&&+t.value!==S.cut)t.value=S.cut}
else if(t.id==='pubjust'){syncPub()}
else if(t.id==='syscut'){S.cut=clamp(t.value);if(t.value!==''&&+t.value!==S.cut)t.value=S.cut}
else if(t.id==='fq'){S.q=t.value;S.pg=0}
else if(t.id==='j'){S.j=t.value;S.sent=false}
else return;draw()});

scope.addEventListener('change',e=>{const t=e.target,d=t.dataset;if(d.sc!==undefined){S.sc[d.sc]=t.value;renderTriage();syncSim();draw();return}if(d.vp!==undefined){S.vp=t.value;if(VMAP[t.value])S.sc['Verticais estratégicas']=VMAP[t.value];renderTriage();syncSim();draw();return}if(d.vs!==undefined){S.vs=t.value;renderTriage();syncSim();draw();return}if(t.id==='pubchk'){$('#pubhint').textContent='';syncPub();return}
if(t.id==='cut'||t.id==='cutr'){S.cut=clamp(t.value);if(t.id==='cut'&&t.value!==''&&+t.value!==S.cut)t.value=S.cut}
else if(t.id==='fp'){S.f=t.value;S.pg=0}
else if(t.id==='ps'){S.ps=t.value;S.pg=0}
else if(t.id==='rc'){S.rc=t.value}
else if(d.w){const p=pil(d.w),nv=Math.min(clamp(t.value),100-(sw()-p.w));lg(`Peso ${p.n}: ${p.w}% → ${nv}%`+(nv<clamp(t.value)?' (limitado: a soma não passa de 100%)':''));p.w=nv;t.value=nv}
else if(d.qw){const q=Q.find(x=>x.code===d.qw);q.w=clamp(t.value,10);lg(`${q.code} peso → ${q.w}`)}
else if(d.qc){const q=Q.find(x=>x.code===d.qc);q.c=t.value;q.p=cp(t.value).id;lg(`${q.code} movida para ${t.value}`)}
else if(d.t){const q=Q.find(x=>x.code===d.t);const v=t.value.trim();if(v.length<5){t.value=q.t;lg(`${q.code}: enunciado muito curto, mantido`)}else{q.t=v;lg(`${q.code} enunciado atualizado`)}}
else if(d.r!==undefined){(S.rules[S.rc]=S.rules[S.rc]||DR.slice())[+d.r]=t.value;lg(`Régua de ${S.rc}, nível ${d.r} editada`)}
else return;draw()});

scope.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;
if(b.dataset.pg){S.pg+=+b.dataset.pg}
else if(b.dataset.rp){S.rp+=+b.dataset.rp}
else if(b.dataset.mp!==undefined){S.mp=+b.dataset.mp}
else if(b.dataset.mpg){S.mpg[S.mp]=(S.mpg[S.mp]||0)+(+b.dataset.mpg)}
else if(b.dataset.mps){S.mps=+b.dataset.mps===10?10:5;S.mpg=[0,0,0]}
else if(b.id==='defnow'){syncPub();const act2=Q.filter(q=>!q.a),nch2=Q.filter(q=>q.a||q.w!==q.o||q.t!==q.ot||q.c!==q.oc||(q.o===0&&!q.ot)).length+S.removed.length,W4=sw();$('#pubsum').innerHTML=`<ul><li>Pesos: Maturidade ${P[0].w}% · Alinhamento ${P[1].w}% · Prontidão ${P[2].w}% (total ${W4}%)</li><li>Corte do sistema: ${S.cut}%</li><li>Perguntas ativas: ${act2.length} de ${Q.length}</li><li>Alterações em relação à versão vigente: ${nch2}</li></ul>`;$('#pubjust').value='';$('#pubpassword').value='';$('#pubchk').checked=false;$('#pubhint').textContent='';syncPub();$('#pubModal').hidden=false}
else if(b.id==='pubcancel'){$('#pubModal').hidden=true;$('#pubpassword').value=''}
else if(b.id==='pubgo'){
 if(!$('#pubchk').checked){$('#pubhint').textContent='Marque a confirmação antes de publicar.';return}
 if(!host.publish){$('#pubhint').textContent='Publicação indisponível nesta sessão.';return}
 const snapshot={weights:Object.fromEntries(P.map(p=>[p.id,p.w])),questions:structuredClone(Q),cut:S.cut,rules:structuredClone(S.rules),criterionWeights:{...CW}};
 b.disabled=true;$('#pubhint').textContent='Publicando…';
 host.publish(snapshot,$('#pubjust').value.trim()).then(version=>{
  S.def=new Date().toLocaleString('pt-BR');lg('Versão '+version+' publicada · '+$('#pubjust').value.trim());$('#pubModal').hidden=true;draw();host.published?.(version);
 }).catch(error=>{$('#pubhint').textContent=error.message||'Não foi possível publicar.';b.disabled=false;});
}
else if(b.dataset.pre!==undefined){S.sim=b.dataset.pre?b.dataset.pre.split(','):['','','']}
else if(b.dataset.a){const q=Q.find(x=>x.code===b.dataset.a);q.a=!q.a;S.delArm=null;lg(`${q.code} ${q.a?'arquivada':'reativada'}`)}
else if(b.dataset.del){const code=b.dataset.del;if(S.delArm===code){const q=Q.find(x=>x.code===code);Q=Q.filter(x=>x.code!==code);if(q&&q.o!==0)S.removed.push(code);S.delArm=null;lg(`${code} removida do rascunho`)}else{S.delArm=code}}
else if(b.id==='add'){const txt=$('#nq').value.trim();if(txt.length<5){$('#nq').focus();lg('Criação recusada: enunciado muito curto');draw();return}const c=$('#nc').value,w=clamp($('#nw').value,10),p=cp(c),code='Q'+String(++k).padStart(2,'0');Q.push({code,p:p.id,c,oc:c,t:txt,ot:'',w,o:0,a:false});$('#nq').value='';lg(`Pergunta ${code} criada em ${c} (peso ${w})`)}
else if(b.id==='send'){S.sent=true;lg('Proposta enviada para validação (demonstração)')}
else return;draw()});

scope.querySelectorAll('[data-w]').forEach(el=>el.addEventListener('change',()=>{}));
fillSelects();
(function vetVis(){
 const reg={'V1':null,'V2':5,'V3':4,'V4':3,'V5':3,'V6':5};
 const cards=[...scope.querySelectorAll('#vetores > div > div')];
 cards.forEach(card=>{
  const code=(card.querySelector('b')||{textContent:''}).textContent.trim().slice(0,2);
  const r=reg[code];
  const cell=[1,2,3,4,5].map(n=>`<span class='rg-c${r===n?' on':''}'>${n}</span>`).join('');
  const crit=[...card.querySelectorAll('p')].find(p=>p.textContent.includes('Critério:'));
  if(!crit)return;
  const DX={V1:['De 90% a 95% é importado; as importações farmacêuticas somaram cerca de US$ 12,35 bi em 2024','Estratégica · soberania'],V2:['Mercado de cerca de US$ 2,25 bi (2025), mais de 50% importado, com alta aderência à Fiocruz','Máxima · a prioritária'],V3:['Produção de cerca de R$ 26,1 bi e déficit de US$ 8,62 bi; 2/3 do consumo é importado','Alta · alta complexidade'],V4:['Cerca de R$ 2,1 bi em aportes em 2024; encaixa no modelo físico e digital do Distrito','Média-alta'],V5:['Cerca de 51,6 mil equipes de Saúde da Família e R$ 35 bi em 2024','Média · social e territorial'],V6:['Alto valor e horizonte longo; mais de 40 ensaios de CAR-T no Brasil, com alta aderência à âncora','Fronteira · longo prazo']}[code]||['',''];
  crit.outerHTML=`<div class='vx'><p style='margin:4px 0 0;color:#64748B'><b>Critério:</b> B1 · Alinhamento · peso 12%</p><p style='margin:6px 0 0;font-size:12.5px;color:#334155'><b>Mercado:</b> ${DX[0]}</p><span style='display:inline-block;margin-top:6px;font-size:12px;font-weight:700;background:#E9F7F2;color:#0E7C66;border-radius:999px;padding:2px 9px'>${DX[1]}</span></div>`;
 });
})();
draw();

 if(host.editable===false){
  root.querySelectorAll('#perg input:not(#fq), #perg select:not(#fp):not(#ps), #add, #qtab button, [data-w], #syscut, #defnow').forEach(el=>el.disabled=true);
 }
 return ()=>abort.abort();
}
