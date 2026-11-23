import { readFile, readdir, stat } from 'node:fs/promises';
import { resolve, relative, sep } from 'node:path';
import { spawnSync } from 'node:child_process';
const root=resolve('.');
const walk=async dir=>(await Promise.all((await readdir(dir,{withFileTypes:true})).filter(e=>e.name!=='dist').map(e=>e.isDirectory()?walk(resolve(dir,e.name)):[resolve(dir,e.name)]))).flat();
const files=(await walk(root)).filter(p=>!p.includes(`${sep}dist${sep}`));
const pages=files.filter(f=>f.endsWith('.html'));
let problems=[];
for(const page of pages){
 const html=await readFile(page,'utf8');
 for(const m of html.matchAll(/(?:src|href)="(\/(?:src|pages|vendor)\/[^"?]+)"/g)){
  const target=resolve(root,'.'+m[1]);
  try{if(!(await stat(target)).isFile())problems.push(`${relative(root,page)}: ${m[1]} não é arquivo`)}catch{problems.push(`${relative(root,page)}: ${m[1]} não encontrado`)}
 }
 if(html.includes('srcdoc='))problems.push(`${relative(root,page)} ainda tem iframe srcdoc embutido`);
}
for(const script of files.filter(f=>f.endsWith('.js')||f.endsWith('.mjs'))){
 const test=spawnSync(process.execPath,['--check',script],{encoding:'utf8'});
 if(test.status!==0)problems.push(`${relative(root,script)}: ${test.stderr.slice(0,280)}`);
}
if(problems.length){console.error(problems.join('\n'));process.exitCode=1}
else console.log(`OK: ${pages.length} páginas, ${files.filter(f=>/\.[cm]?js$/.test(f)).length} scripts e referências locais conferidos.`);
