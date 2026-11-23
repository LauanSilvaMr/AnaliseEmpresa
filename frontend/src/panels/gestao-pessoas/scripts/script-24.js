/* Somente visualização local. Reutiliza os registros demonstrativos do próprio módulo. */
(function(){
'use strict';
const $id=id=>document.getElementById(id);
const fmt=n=>String(n);
const tones=['#0B7057','#43B276','#B4DB43','#2D958A','#D4A84E','#6D8691'];
const safe=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function getDemo(){
  try {return {teams:typeof TEAMS!=='undefined'?TEAMS:[],users:typeof USERS!=='undefined'?USERS:[],requests:typeof REQUESTS!=='undefined'?REQUESTS:[]};}
  catch(_){return {teams:[],users:[],requests:[]}}
}
function update(){
 const el=$id('adtisTeamIntelligence'); if(!el)return;
 const {teams,users,requests}=getDemo();
 const teamNames=new Set(teams.map(t=>t.name));
 const linked=users.filter(u=>teamNames.has(u.team));
 const count=t=>linked.filter(u=>u.team===t.name).length;
 const released=u=>u.status==='Ativo' && u.accountApproved===true && u.accessReleased===true;
 const isPending=u=>!released(u);
 const active=linked.filter(released).length;
 const pending=requests.filter(r=>r.status==='Pendente').length;
 for(const [id,val] of [['adtis-ti-teams',teams.length],['adtis-ti-people',linked.length],['adtis-ti-active',active],['adtis-ti-requests',pending],['adtis-ti-total',linked.length]]){const node=$id(id);if(node)node.textContent=fmt(val)}
 $id('adtis-ti-leaders').innerHTML=teams.map(t=>`<div class="adtis-ti-list-row"><span>${safe(t.leader||'Responsável não definido')}</span><strong>${count(t)} ${count(t)===1?'vínculo':'vínculos'}</strong></div>`).join('')||'<div class="adtis-ti-list-row">Nenhuma equipe cadastrada.</div>';
 let acc=0;const sum=linked.length;
 const ranges=teams.map((t,i)=>{const n=count(t),start=acc;acc+=sum?100*n/sum:0;return {t,n,pct:sum?(n*100/sum):0,start,end:acc,color:tones[i%tones.length]}});
 const donut=$id('adtis-ti-donut');const palette=ranges.filter(x=>x.n).map(x=>`${x.color} ${x.start}% ${x.end}%`).join(', ');
 donut.style.background=palette?`conic-gradient(${palette})`:'#e2ebe6';
 donut.setAttribute('aria-label',`Distribuição demonstrativa: ${ranges.map(x=>`${x.t.name} ${x.n}`).join(', ')||'sem vínculos'}`);
 $id('adtis-ti-legend').innerHTML=ranges.map(x=>`<div class="adtis-ti-legend-item"><i class="dot" style="--ring-color:${x.color}"></i><span class="name">${safe(x.t.name)}</span><span class="num">${x.n} (${x.pct.toLocaleString('pt-BR',{maximumFractionDigits:1})}%)</span></div>`).join('')||'<div class="adtis-ti-legend-item">Sem equipes</div>';
 $id('adtis-ti-status').innerHTML=teams.map(t=>{
  const list=linked.filter(u=>u.team===t.name),a=list.filter(released).length,p=list.filter(isPending).length;
  const total=list.length || 1;
  return `<div><div class="adtis-ti-bar-label"><span>${safe(t.name)}</span><b>${a}/${list.length} liberadas</b></div><div class="adtis-ti-bar" role="img" aria-label="${safe(t.name)}: ${a} liberadas e ${p} não liberadas"><i class="active" style="width:${a/total*100}%"></i><i class="pending" style="width:${p/total*100}%"></i></div></div>`;
 }).join('')||'<div class="adtis-ti-list-row">Sem equipes para exibir</div>';
 const orgs=new Map();users.forEach(u=>{const org=String(u.org||'Não informada');orgs.set(org,(orgs.get(org)||0)+1)});
 $id('adtis-ti-orgs').innerHTML=[...orgs.entries()].sort((a,b)=>b[1]-a[1]).map(([org,n])=>`<div class="adtis-ti-list-row"><span>${safe(org)}</span><strong>${n} ${n===1?'pessoa':'pessoas'}</strong></div>`).join('')||'<div class="adtis-ti-list-row">Nenhum vínculo cadastrado</div>';
 document.querySelectorAll('#teamsList>.team-card').forEach((card,i)=>{
  const t=teams[i]; if(!t)return;
  const foot=card.querySelector('.n-cardfoot');if(!foot)return;
  let badge=foot.querySelector('.adtis-linked-badge'); if(!badge){badge=document.createElement('span');badge.className='adtis-linked-badge';const label=foot.querySelector('small');if(label)label.after(badge);else foot.prepend(badge)}
  badge.textContent=String(count(t));
 });
}
function init(){const root=$id('teamsList');if(!root)return;
 const observer=new MutationObserver(()=>{requestAnimationFrame(update)});
 observer.observe(root,{childList:true});
 update();window.adtisPeopleWideUpdate=update;
 document.addEventListener('click',ev=>{if(ev.target.closest('[data-open-tab],#tabTeams,#teamNew,[data-team],[data-delete-team]'))requestAnimationFrame(()=>setTimeout(update,0))});
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
