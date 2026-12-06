import {readFile,writeFile} from 'node:fs/promises';
import {DASHBOARDS,GROUPS} from '../frontend/src/shell/dashboard-registry.js';
const file=new URL('../frontend/index.html',import.meta.url);
const html=await readFile(file,'utf8');
const protectedLinks=new Map([...html.matchAll(/<a\b[^>]*data-adtis-view="([^"]+)"[^>]*>[\s\S]*?<\/a>/g)].map(m=>[m[1],m[0]]));
const escape=value=>value.replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const groups=GROUPS.map(g=>`<details class="adtis-nav-category" data-nav-group="${g.id}" open><summary>${escape(g.title)}</summary>\n`+DASHBOARDS.filter(d=>d.group===g.id).map(d=>d.protected?protectedLinks.get(d.id):`<a class="adtis-nav-item" data-adtis-view="${d.id}" data-dashboard-new="" data-compact="${escape(d.title.split(' ').filter(w=>w.length>2).slice(0,2).map(w=>w[0]).join(''))}" href="${d.hash}" title="${escape(d.title)}" aria-label="${escape(d.title)}"><span class="adtis-nav-text">${escape(d.title)}</span></a>`).join('\n')+'\n</details>').join('\n');
if(DASHBOARDS.filter(d=>d.protected).some(d=>!protectedLinks.has(d.id)))throw Error('Protected navigation link missing');
await writeFile(file,html.replace(/<nav class="adtis-navigation" id="adtis-menu"[\s\S]*?<\/nav>/,`<nav class="adtis-navigation" id="adtis-menu" aria-label="Páginas">\n${groups}\n</nav>`));
