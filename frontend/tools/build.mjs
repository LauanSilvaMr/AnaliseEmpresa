import { cp, mkdir, rm } from 'node:fs/promises';
await rm('dist',{recursive:true,force:true});
await mkdir('dist',{recursive:true});
for(const name of ['index.html','pages','src','vendor']) await cp(name,`dist/${name}`,{recursive:true});
console.log('Gerado em dist/ (arquivos estáticos).');
