import {readFile,writeFile} from 'node:fs/promises';
import {DASHBOARDS,GROUPS} from '../frontend/src/shell/dashboard-registry.js';
const file=new URL('../frontend/index.html',import.meta.url);
const html=await readFile(file,'utf8');
const protectedLinks=new Map([...html.matchAll(/<a\b[^>]*data-adtis-view="([^"]+)"[^>]*>[\s\S]*?<\/a>/g)].map(m=>[m[1],m[0]]));
const escape=value=>value.replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
function protectedLink(d){
 return protectedLinks.get(d.id)
  .replace(/\b(title|aria-label)="[^"]*"/g,(_,attr)=>`${attr}="${escape(d.title)}"`)
  .replace(/(<span class="adtis-nav-text">)[\s\S]*?(<\/span>)/,(_,start,end)=>start+escape(d.title)+end);
}
// Módulos independentes que mantêm o ícone e o nome acessível aprovados da navegação original.
const MODULE_ICONS={
 empresas:{className:'adtis-nav-empresas',label:'Painel de Empresas',svg:'<svg class="adtis-nav-empresas-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 20.5h17"/><path d="M5.5 20.5V6.5a1.5 1.5 0 0 1 1.5-1.5h6a1.5 1.5 0 0 1 1.5 1.5v14"/><path d="M14.5 10.5h3a1.5 1.5 0 0 1 1.5 1.5v8.5"/><path d="M8.5 9h2M8.5 12.5h2M8.5 16h2"/></svg>'},
 ranking:{className:'adtis-nav-ranking',label:'Ranking Geral',svg:'<svg class="adtis-nav-ranking-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M8 20h8M12 16v4"/><path d="M7 4h10v5a5 5 0 0 1-10 0V4z"/><path d="M7 5.5H4.5v2a3 3 0 0 0 2.5 3M17 5.5h2.5v2a3 3 0 0 1-2.5 3"/></svg>'},
 acompanhamento:{className:'adtis-nav-acompanhamento',label:'Acompanhamento Empresarial 360°',svg:'<svg class="adtis-nav-acompanhamento-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5v4.5l3 2"/></svg>'},
 analytics:{className:'adtis-nav-analytics',label:'Análise de Acessos',svg:'<svg class="adtis-nav-analytics-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5h16"/><path d="M7 16v-4"/><path d="M12 16V8"/><path d="M17 16V5.5"/></svg>'},
 diagnostico:{className:'adtis-nav-diagnostico',label:'Diagnóstico Empresarial',svg:'<svg class="adtis-nav-diagnostico-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/><rect x="9" y="3.5" width="6" height="3" rx="1"/><path d="M8.5 12h7M8.5 15.5h4.5"/></svg>'},
};
function moduleLink(d){
 const icon=MODULE_ICONS[d.id];
 if(icon)return `<a class="adtis-nav-item ${icon.className}" data-adtis-view="${d.id}" href="${d.hash}" title="${escape(icon.label)}" aria-label="${escape(icon.label)}">\n        ${icon.svg}\n        <span class="adtis-nav-text">${escape(d.title)}</span>\n      </a>`;
 return `<a class="adtis-nav-item" data-adtis-view="${d.id}" data-dashboard-new="" data-compact="${escape(d.title.split(' ').filter(w=>w.length>2).slice(0,2).map(w=>w[0]).join(''))}" href="${d.hash}" title="${escape(d.title)}" aria-label="${escape(d.title)}"><span class="adtis-nav-text">${escape(d.title)}</span></a>`;
}
const groups=GROUPS.map(g=>`<section class="adtis-nav-category" data-nav-group="${g.id}" aria-labelledby="adtis-nav-heading-${g.id}"><h2 class="adtis-nav-heading" id="adtis-nav-heading-${g.id}">${escape(g.title)}</h2>\n`+DASHBOARDS.filter(d=>d.group===g.id).map(d=>d.protected?protectedLink(d):moduleLink(d)).join('\n')+'\n</section>').join('\n');
if(DASHBOARDS.filter(d=>d.protected).some(d=>!protectedLinks.has(d.id)))throw Error('Protected navigation link missing');
await writeFile(file,html.replace(/<nav class="adtis-navigation" id="adtis-menu"[\s\S]*?<\/nav>/,`<nav class="adtis-navigation" id="adtis-menu" aria-label="Páginas">\n${groups}\n</nav>`));
