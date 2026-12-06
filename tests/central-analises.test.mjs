import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

// Compila a Central de Análises React/TypeScript num único módulo (um só estado compartilhado).
const work=resolve(import.meta.dirname,'../work');
await mkdir(work,{recursive:true});
const dir=await mkdtemp(resolve(work,'central-'));
test.after(()=>rm(dir,{recursive:true,force:true}));
const outfile=resolve(dir,'central.mjs');
await build({
 stdin:{contents:"export * from './store';export * as regras from './regras';export {CentralAnalises} from './CentralAnalises';",resolveDir:resolve(import.meta.dirname,'../frontend/src/features/analyses'),loader:'ts'},
 outfile,bundle:true,format:'esm',platform:'browser',jsx:'automatic',external:['react','react-dom','react/jsx-runtime'],logLevel:'silent'});

// Janela mínima: o contrato só precisa de listeners e postMessage.
const enviados=[];const ouvintes={};
const store={};
globalThis.window={ADTIS_LIVE:false,addEventListener:(t,f)=>{(ouvintes[t]??=[]).push(f);},removeEventListener(){},postMessage:m=>enviados.push(m)};
window.parent=window;
globalThis.localStorage={getItem:k=>store[k]??null,setItem:(k,v)=>{store[k]=v;}};
const C=await import(pathToFileURL(outfile).href);
const {regras:R}=C;
const hoje=new Date('2026-12-04T12:00:00');
const empresa=(id,extra={})=>({id,n:`Empresa ${id}`,s:'Saúde',k:0,o:'',dt:'2026-12-01',f:[0,0,0],lib:0,nota:null,dados:{},...extra});
const sa={id:'sa',n:'Super',papel:'sa',i:'S'};
const ctx=(extra={})=>({sessao:sa,matriz:{admin:{direcionar:1},analista:{preencher_triagem:1,avancar:1},leitor:{}},live:false,hoje,...extra});
const render=()=>renderToStaticMarkup(React.createElement(C.CentralAnalises));
const mensagem=data=>ouvintes.message.forEach(f=>f({source:window,data}));

test('a página começa sem nenhum dado fictício e espera o sistema',()=>{
 C.reiniciarParaTeste();
 const html=render();
 assert.match(html,/Carregando a fila autorizada/);
 assert.match(html,/Verificando sessão/);
 for(const ficticio of ['Casa Sertão','Ana Lima','Marcos Reis','FabriX','Superadmin sintético','1.000','+3 na semana','+4 pts'])
  assert.ok(!html.includes(ficticio),ficticio);
 // Sem sessão confirmada não há ações de gestão nem panorama.
 assert.doesNotMatch(html,/Gerenciar acessos/);
 assert.match(html,/<section id="an" aria-label="Painel analítico" hidden="">/);
});

test('prévia sem servidor: fila vazia, Superadmin local e cadastro pela Nova startup',()=>{
 C.reiniciarParaTeste();C.instalarContrato();
 window.ADTIS_BRIDGE_STATUS='preview';ouvintes['adtis:admin-access'].forEach(f=>f());
 let html=render();
 assert.match(html,/Nenhuma startup na fila ainda/);assert.match(html,/Superadmin · nível 1/);
 assert.equal(window.Analises.empresas.length,0);
 enviados.length=0;
 mensagem({tipo:'adtis:registrar-startup',id:'c1',startup:{nome:'Nova Saúde',setor:'Saúde',email:'x@y.co',analista:'AL'}});
 assert.deepEqual(enviados.at(-1),{tipo:'adtis:resultado-cadastro',id:'c1',ok:true,erro:'',saved:true});
 const [e]=window.Analises.empresas;
 assert.equal(e.n,'Nova Saúde');assert.equal(e.o,'','analista fictício não é aceito');assert.equal(e.nota,null);assert.equal(e.k,0);
 mensagem({tipo:'adtis:registrar-startup',id:'c2',startup:{nome:'nova saúde',setor:'Saúde'}});
 assert.equal(enviados.at(-1).erro,'Esta startup já está cadastrada na fila.');
 assert.equal(JSON.parse(store.adtis2_startups_cadastradas_v1).length,1);
 html=render();
 assert.match(html,/Nova Saúde/);assert.match(html,/data-a="view" data-id="0"/);assert.match(html,/Sem analista/);
 mensagem({tipo:'adtis:ranking-consultar'});
 assert.equal(enviados.at(-1).items[0].n,'Nova Saúde');
});

test('cadastros antigos guardados não trazem analistas nem notas inventadas',()=>{
 const lista=C.carregarCadastros({getItem:()=>JSON.stringify([{n:'A',s:'Saúde',k:9,o:'AL',dt:'x',nota:0},{n:'',s:'X'},{n:'B',s:'Edu',k:3,nota:88}])});
 assert.deepEqual(lista.map(e=>[e.n,e.k,e.o,e.nota]),[['A',3,'',null],['B',3,'',88]]);
});

test('sessão real: live.js substitui a fila, define a sessão e as ações abrem a análise oficial',()=>{
 C.reiniciarParaTeste();C.instalarContrato();
 window.ADTIS_LIVE=true;
 window.Analises.definirSessao({id:'u1',nome:'Admin Real',papel:'admin',permissoes:['ver_analitico','direcionar']});
 window.Analises.atualizarEmpresasReais([empresa(0,{realId:'r0',_real:true,k:1,o:'u:x',f:[1,0,0],lib:true,evaluationLabel:'DISEC atual em preenchimento',nextAction:'Preencher auditoria'})],{'u:x':['Analista X','#14574b']});
 const html=render();
 assert.match(html,/Admin · nível 2/);assert.match(html,/Abrir análise/);assert.match(html,/DISEC atual em preenchimento/);assert.match(html,/Analista X/);
 assert.doesNotMatch(html,/Gerenciar acessos/,'gestão de acessos não vem das permissões reais');
 assert.equal(window.Analises.pode('direcionar'),true);assert.equal(window.Analises.pode('gerenciar_acessos'),false);
 const abertas=[];window.adtisOpenAnalysisReal=e=>abertas.push(e.realId);window.adtisAssignAnalysisReal=e=>abertas.push('assign:'+e.realId);
 const e=window.Analises.empresas[0];
 C.avancar(e);C.atribuir(e,'');
 assert.deepEqual(abertas,['r0','assign:r0']);
 assert.deepEqual(C.salvarEtapa(e,1,{},true),['Use a avaliação oficial do servidor.']);
 // Cadastro na sessão real é feito pela API; a fila ignora o canal da prévia.
 enviados.length=0;mensagem({tipo:'adtis:registrar-startup',id:'c3',startup:{nome:'X',setor:'Y'}});
 assert.equal(enviados.length,0);assert.equal(window.Analises.empresas.length,1);
 window.ADTIS_LIVE=false;
});

test('regras do fluxo: situação, ação, bloqueios e filtros',()=>{
 const c=ctx();
 assert.equal(R.situacao(empresa(0)),'dir');
 assert.equal(R.situacao(empresa(0,{o:'a'})),'pend');
 assert.equal(R.situacao(empresa(0,{o:'a',f:[1,0,0]})),'ok');
 assert.equal(R.situacao(empresa(0,{k:2,o:'a'})),'lock');
 assert.equal(R.situacao(empresa(0,{k:2,o:'a',lib:1})),'lib');
 assert.equal(R.situacao(empresa(0,{k:3})),'pub');
 assert.deepEqual(R.acao(empresa(0,{o:'a'}),c),{rotulo:'Preencher triagem',tipo:'fill'});
 assert.deepEqual(R.acao(empresa(0,{o:'a',f:[1,0,0]}),c),{rotulo:'Próxima etapa',tipo:'adv'});
 assert.equal(R.acao(empresa(0),c).tipo,'view');
 const leitor=ctx({sessao:{id:'l',n:'L',papel:'leitor',i:'L'}});
 assert.equal(R.acao(empresa(0,{o:'a'}),leitor).rotulo,'Sem permissão');
 const analista=ctx({sessao:{id:'b',n:'B',papel:'analista',i:'B'}});
 assert.equal(R.acao(empresa(0,{o:'a'}),analista).rotulo,'De outro analista');
 assert.equal(R.bloqueio(empresa(0,{o:'a',k:2}),'fill',c).m,'DISEC aguardando liberação');
 assert.equal(R.bloqueio(empresa(0,{o:'a'}),'adv',c).m,'Conclua o preenchimento da etapa antes de avançar');
 assert.equal(R.parada(empresa(0,{dt:'2026-11-01'}),hoje),true);assert.equal(R.parada(empresa(0,{dt:''}),hoje),false);
 assert.equal(R.relativo(empresa(0,{dt:''}),hoje),'data não informada');
 const lista=[empresa(0,{n:'Árvore',dt:'2026-11-01'}),empresa(1,{n:'Beta',s:'Fintech',o:'x'}),empresa(2,{n:'Cedro',k:2,o:'x'})];
 assert.deepEqual(R.filtrar(lista,{...R.FILTROS_PADRAO,busca:'arvore'},hoje).map(e=>e.id),[0]);
 assert.deepEqual(R.filtrar(lista,{...R.FILTROS_PADRAO,bloqueadas:true},hoje).map(e=>e.id),[0,2]);
 assert.deepEqual(R.filtrar(lista,{...R.FILTROS_PADRAO,responsavel:''},hoje).map(e=>e.id),[0]);
 assert.equal(R.filtrar(lista,R.FILTROS_PADRAO,hoje)[0].id,0,'parada vem primeiro');
 const r=R.resumo(lista,hoje);
 assert.deepEqual([r.total,r.atencao,r.liberacao,r.semAnalista,r.avaliadas,r.media],[3,1,1,1,0,null]);
 assert.deepEqual(R.validar(1,{ev:'Parcial'}),['Preencha: Parecer da auditoria']);
 assert.equal(R.notaDisec({d1:'80',d2:'60',d3:'70',d4:'90',d5:'50'}),70);
});

test('contador da etapa: tempo real desde a entrada, prazo por etapa e atraso',()=>{
 const agora=new Date('2026-12-04T15:30:00Z');
 const e=(k,desde,extra={})=>empresa(0,{k,desde,dt:'2026-12-04',...extra});
 assert.equal(R.tempoNaEtapa(e(0,'2026-12-04T15:00:00Z'),agora),30*6e4);
 assert.equal(R.tempoNaEtapa(e(0,null),agora),null);
 assert.equal(R.fmtDuracao(30*6e4),'30 min');assert.equal(R.fmtDuracao(5e3),'menos de 1 min');
 assert.equal(R.fmtDuracao((3*24+4)*36e5+5*6e4),'3 d 4 h');assert.equal(R.fmtDuracao(2*864e5),'2 d');assert.equal(R.fmtDuracao(36e5+6e4),'1 h 1 min');
 // 12 dias em Auditoria: 2 dias além do prazo de 10, mesmo atualizada hoje.
 const atrasada=e(1,'2026-11-22T15:30:00Z');
 assert.equal(R.atraso(atrasada,agora),2*864e5);assert.equal(R.parada(atrasada,agora),true);
 const noPrazo=e(1,'2026-12-01T15:30:00Z',{dt:'2026-10-01'});
 assert.equal(R.parada(noPrazo,agora),false,'com data de entrada vale o prazo da etapa, não a última atualização');
 assert.equal(R.atraso(e(3,'2026-10-01T00:00:00Z'),agora),null,'publicada não atrasa');
 // Sem data de entrada continua a regra antiga (dias sem atualização).
 assert.equal(R.parada(empresa(0,{dt:'2026-11-01'}),agora),true);
 // A mais atrasada vem primeiro.
 const lista=[{...noPrazo,id:1},{...atrasada,id:2},{...e(0,'2026-11-10T15:30:00Z'),id:3}];
 assert.deepEqual(R.filtrar(lista,R.FILTROS_PADRAO,agora).map(x=>x.id),[3,2,1]);
 // A linha mostra o contador e o atraso.
 C.reiniciarParaTeste({previa:true,carregado:true,usuarios:[sa],sessaoId:'sa',analistas:{},empresas:[{...atrasada,desde:new Date(Date.now()-12*864e5).toISOString()}]});
 const html=render();
 assert.match(html,/Tempo na etapa/);assert.match(html,/Em Auditoria há <time[^>]*><b[^>]*>12 d/);assert.match(html,/Atrasada 2 d/);
});

test('prévia: preencher, avançar e publicar seguem as regras e não pulam etapas',()=>{
 C.reiniciarParaTeste({previa:true,carregado:true,usuarios:[sa],sessaoId:'sa',analistas:{a:['Analista','#000']},empresas:[empresa(0)]});
 let e=window.Analises.empresas[0];
 assert.deepEqual(C.salvarEtapa(e,0,{},true),['Direcione um analista antes de preencher']);
 C.atribuir(e,'a');e=window.Analises.empresas[0];assert.equal(e.o,'a');
 assert.equal(C.salvarEtapa(e,0,{docs:true},true).length,2);
 assert.deepEqual(C.salvarEtapa(e,0,{docs:true,setor:true,elig:true},true),[]);
 C.avancar(window.Analises.empresas[0]);assert.equal(window.Analises.empresas[0].k,1);
 assert.ok(Date.now()-Date.parse(window.Analises.empresas[0].desde)<5000,'avançar marca a entrada na nova etapa');
 C.avancar(window.Analises.empresas[0]);assert.equal(window.Analises.empresas[0].k,1,'não avança sem concluir a auditoria');
});

test('a página da Central monta só o React e o script antigo saiu',()=>{
 const page=readFileSync(new URL('../frontend/pages/analises.html',import.meta.url),'utf8');
 assert.doesNotMatch(page,/central-analises\.js|id="rows"|Casa Sertão/);
 assert.equal(existsSync(new URL('../frontend/src/panels/analises/scripts/central-analises.js',import.meta.url)),false);
});

test('preenchimento completo: rascunhos, obrigatórios e liberação da triagem até a publicação',()=>{
 window.ADTIS_LIVE=false;
 C.reiniciarParaTeste({previa:true,carregado:true,usuarios:[sa],sessaoId:'sa',analistas:{a:['Analista','#000']},empresas:[empresa(0)]});
 const atual=()=>window.Analises.empresas[0];
 const salvar=(etapa,dados,concluir=true)=>C.salvarEtapa(atual(),etapa,dados,concluir);
 C.atribuir(atual(),'a');
 assert.ok(salvar(3,{ok:true}).length,'publicação bloqueada antes da avaliação');
 assert.deepEqual(salvar(0,{obs:'Triagem em elaboração'},false),[]);
 assert.equal(atual().dados[0].obs,'Triagem em elaboração');assert.equal(atual().f[0],0);
 assert.ok(salvar(0,{docs:true}).length,'triagem incompleta não conclui');
 assert.deepEqual(salvar(0,{docs:true,setor:true,elig:true,obs:'Documentos e elegibilidade conferidos'}),[]);
 assert.equal(atual().f[0],1);C.avancar(atual());assert.equal(atual().k,1);
 assert.deepEqual(salvar(1,{parecer:'Auditoria em elaboração'},false),[]);
 assert.equal(atual().f[1],0);C.avancar(atual());assert.equal(atual().k,1);
 assert.ok(salvar(1,{ev:'Completa'}).length,'parecer obrigatório');
 assert.deepEqual(salvar(1,{ev:'Completa',campo:true,parecer:'Evidências e documentação conferidas'}),[]);
 C.avancar(atual());assert.equal(atual().k,2);
 const avaliacao={d1:'60',d2:'70',d3:'80',d4:'90',d5:'100',just:'Avaliação fundamentada nas evidências verificadas'};
 assert.deepEqual(salvar(2,avaliacao),['DISEC aguardando liberação']);
 C.liberarDisec(atual().id);assert.equal(atual().lib,1);
 assert.deepEqual(salvar(2,{d1:'60'},false),[]);assert.equal(atual().f[2],0);assert.equal(atual().nota,null);
 assert.ok(salvar(2,{...avaliacao,just:''}).length,'justificativa obrigatória');
 assert.deepEqual(salvar(2,avaliacao),[]);assert.equal(atual().f[2],1);assert.equal(atual().nota,80);
 assert.ok(salvar(3,{ok:false}).length,'confirmação da aprovação obrigatória');
 assert.equal(atual().k,2);
 assert.deepEqual(salvar(3,{ok:true}),[]);assert.equal(atual().k,3);
 assert.equal(atual().dados[0].docs,true);assert.equal(atual().dados[1].ev,'Completa');
 assert.equal(atual().dados[2].just,avaliacao.just);assert.equal(atual().dados[3].ok,true);
 assert.equal(R.situacao(atual()),'pub');
});
