import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../frontend/src/panels/acompanhamento-360/scripts/acompanhamento.js',import.meta.url),'utf8');
function line(name){return source.split('\n').find(x=>x.startsWith('function '+name+'('));}
test('movimentação dos últimos seis meses distingue anos e inclui janeiro',()=>{
 const result=new Function('TODAY','companies','window',line('movementSeries')+'\nreturn movementSeries();')('2027-01-24',[{events:[{date:'2026-11-01',type:'Cadastro'},{date:'2025-11-01',type:'Cadastro'},{date:'2027-01-03',type:'Avaliação'}]}],{ADTIS_LIVE:true});
 assert.deepEqual(result.groups.all,[0,0,0,1,0,1]);
});
test('última publicação preserva ordem intradiária e classificação oficial',()=>{
 const f=new Function(line('lastEval')+'\n'+line('className')+'\nreturn {lastEval,className};')();
 const c={_real:true,evals:[{id:'a',date:'2026-11-01',publishedAt:'2026-11-01T09:00:00Z',status:'Publicada',route:'Converter'},{id:'b',date:'2026-11-01',publishedAt:'2026-11-01T10:00:00Z',status:'Publicada',maturity:99,align:99}]};
 assert.equal(f.lastEval(c).id,'b');assert.equal(f.className(c),'Sem classificação');
});
test('analistas do acompanhamento vêm da carteira real, não do protótipo',()=>{
 const fn=line('portfolioAnalysts');
 assert.ok(fn);
 const out=new Function('window','companies','ANALYSTS',fn+'\nreturn portfolioAnalysts();')({ADTIS_LIVE:true},[{analyst:'Ana Real'},{analyst:'Ana Real'},{analyst:'Não atribuído'}],['Exemplo']);
 assert.deepEqual(out,['Ana Real']);
});
test('diagnóstico publicado usa a classificação e justificativa do snapshot',()=>{
 const start=source.indexOf('function scoreQuadrant(');
 const make=new Function('e','fmt',source.slice(start,source.indexOf('\nfunction ',start+1))+'\nreturn scoreQuadrant;');
 const render=make(String,String);
 const result=render({_real:true,route:'Desenvolver',maturity:80,align:80,explanation:'Classificação registrada na versão da avaliação.'});
 assert.match(result,/Desenvolver/);
 assert.match(result,/Classificação registrada na versão/);
 assert.doesNotMatch(result,/Converter/);
});
test('evolução por critério compara apenas publicações da mesma versão e preserva nota zero',()=>{
 const start=source.indexOf('function criterionEvolution(');
 assert.ok(start>=0,'função de evolução por critério indisponível');
 const calculate=new Function(source.slice(start,source.indexOf('\nfunction ',start+1))+'\nreturn criterionEvolution;')();
 const criteria=(score)=>[{id:'team',name:'Equipe',score},{id:'tech',name:'Tecnologia',score:null}];
 const result=calculate([
   {id:'a',version:'DISEC v1',status:'Publicada',publishedAt:'2026-01-01',criteria:criteria(0)},
   {id:'b',version:'DISEC v1',status:'Publicada',publishedAt:'2026-01-03',criteria:criteria(80)},
   {id:'c',version:'DISEC v2',status:'Publicada',publishedAt:'2026-01-05',criteria:criteria(100)},
   {id:'d',version:'DISEC v1',status:'Em análise',publishedAt:'2026-01-09',criteria:criteria(36)},
 ]);
 assert.equal(result.length,1);
 assert.equal(result[0].version,'DISEC v1');
 assert.deepEqual(result[0].criteria.map(({id,values,delta})=>({id,values,delta})),[
   {id:'team',values:[0,80],delta:80},
 ]);
});
