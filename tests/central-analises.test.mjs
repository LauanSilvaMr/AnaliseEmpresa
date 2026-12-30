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
// As chamadas ao servidor aqui são interceptadas: isto não equivale à homologação do backend.
const work=resolve(import.meta.dirname,'../work');
await mkdir(work,{recursive:true});
const dir=await mkdtemp(resolve(work,'central-'));
test.after(()=>rm(dir,{recursive:true,force:true}));
const outfile=resolve(dir,'central.mjs');
await build({
 stdin:{contents:"export * from './store';export * as apiDisec from './api';export * as lib from './lib';export * as config from './config';export {CentralAnalises} from './CentralAnalises';export {ModalExplorarFase} from './components/ModalExplorarFase';",resolveDir:resolve(import.meta.dirname,'../frontend/src/features/analyses'),loader:'ts'},
 outfile,bundle:true,format:'esm',platform:'browser',jsx:'automatic',external:['react','react-dom','react/jsx-runtime'],logLevel:'silent'});

// Janela mínima: o contrato só precisa de listeners e postMessage.
const enviados=[];const ouvintes={};
const store={};
globalThis.window={ADTIS_LIVE:false,addEventListener:(t,f)=>{(ouvintes[t]??=[]).push(f);},removeEventListener(){},postMessage:m=>enviados.push(m)};
window.parent=window;
globalThis.localStorage={getItem:k=>store[k]??null,setItem:(k,v)=>{store[k]=v;}};
globalThis.document={querySelector:()=>null};
globalThis.CSS={escape:s=>s};
const C=await import(pathToFileURL(outfile).href);
const {lib:L,config:K}=C;
const agora=new Date('2026-12-04T12:00:00Z');
const horas=n=>new Date(agora.getTime()-n*3600e3).toISOString();
const real=(id,estado,extra={})=>({id,realId:'s'+id,analysisId:'a'+id,analysisState:estado,publicationStatus:'NOT_PUBLISHED',documentType:'CNPJ',n:`Empresa ${id}`,s:'Saúde',o:'',dt:'',desde:null,nota:null,dados:{},_real:true,...extra});
const pessoas=[{id:'adm',nome:'Admin',papel:'ADMIN'},{id:'a1',nome:'Ana',papel:'ANALISTA'}];
const reg=(id,stage,extra={})=>({analysisId:'a'+id,startupId:'s'+id,stage,analysts:[],data:{},stageLog:{},revision:1,...extra});
const linha=(e,r=null)=>L.linha(e,new Map(r?[[r.analysisId,r]]:[]),pessoas,agora);
const render=()=>renderToStaticMarkup(React.createElement(C.CentralAnalises));
const mensagem=data=>ouvintes.message.forEach(f=>f({source:window,data}));
const espera=()=>new Promise(r=>setTimeout(r,0));

test('a página começa sem nenhum dado fictício e espera o sistema',()=>{
 C.instalarContrato();
 assert.equal(typeof window.Analises.atualizarEmpresasReais,'function');
 assert.deepEqual(window.Analises.empresas,[]);
 const html=render();
 assert.match(html,/Verificando sessão/);
 assert.match(html,/Carregando a fila do servidor/);
 assert.doesNotMatch(html,/Carlos Lima|Ana Beatriz|Aquarela|Terra Viva|Lumen/);
});

test('as 8 etapas; sem registro do fluxo a etapa parte do estado oficial da análise',()=>{
 assert.deepEqual(K.ETAPAS.map(s=>s.nome),['Dados','N1','Agenda','N2 · DISEC','Revisão','Validação','Confirmação','Publicação']);
 const e=(x)=>linha(x).etapa;
 assert.equal(e(real(1,'EM_TRIAGEM')),1);
 assert.equal(e(real(1,'REPROVADA_TRIAGEM')),2);
 assert.equal(e(real(1,'EM_AUDITORIA')),4);
 assert.equal(e(real(1,'EM_REVISAO')),5);
 assert.equal(e(real(1,'CONCLUIDA')),7);
 assert.equal(e(real(1,'PUBLICADA',{publicationStatus:'PUBLISHED'})),8);
 assert.equal(e(real(1,'EM_AUDITORIA',{publicationStatus:'PUBLISHED'})),8,'publicação do DISEC atual prevalece');
 assert.equal(linha(real(1,'EM_TRIAGEM'),reg(1,3)).etapa,3,'o registro do fluxo prevalece');
 assert.deepEqual(linha(real(1,'EM_AUDITORIA',{assignedTo:'a1'})).fluxo.analysts,['a1'],'o avaliador oficial entra como analista');
 assert.deepEqual(linha(real(1,'EM_AUDITORIA',{assignedTo:'desconhecido'})).fluxo.analysts,[]);
});

test('ação da etapa (sem "Abrir análise"), situação, atenção e analista obrigatório',()=>{
 const acao=l=>L.acaoDaLinha(l,agora);
 assert.deepEqual(acao(linha({...real(9,'EM_TRIAGEM'),analysisId:null})),{tipo:'nenhuma'});
 assert.equal(acao(linha(real(1,'EM_TRIAGEM'))).tipo,'dados');
 assert.equal(acao(linha(real(1,'EM_TRIAGEM'),reg(1,2))).rotulo,'Triagem de mesa →');
 assert.equal(acao(linha(real(1,'EM_AUDITORIA'),reg(1,3))).tipo,'agendar');
 // Reunião 05/12 às 10:00 (Fortaleza) libera às 09:00 = 12:00Z; agora é 04/12.
 const marcada=linha(real(1,'EM_AUDITORIA'),reg(1,3,{data:{reuniao:{data:'2026-12-05',hora:'10:00'}}}));
 assert.equal(acao(marcada).tipo,'aguardar');
 assert.match(L.situacao(marcada,agora)[2],/N2 libera .* \(1 h antes\)/);
 const liberada=linha(real(1,'EM_AUDITORIA'),reg(1,3,{data:{reuniao:{data:'2026-12-04',hora:'09:30'}}}));
 assert.equal(acao(liberada).tipo,'iniciar-n2');
 assert.equal(acao(linha(real(1,'EM_AUDITORIA'))).rotulo,'Concluir N2 →');
 assert.equal(acao(linha(real(1,'EM_REVISAO'))).rotulo,'Iniciar revisão →');
 assert.equal(acao(linha(real(1,'EM_REVISAO'),reg(1,5,{data:{revisao:{passo:3,blocos:{}}}}))).rotulo,'Continuar revisão →');
 assert.equal(acao(linha(real(1,'CONCLUIDA'),reg(1,6))).tipo,'validacao');
 assert.equal(acao(linha(real(1,'CONCLUIDA'))).tipo,'confirmacao');
 assert.equal(acao(linha(real(1,'PUBLICADA',{publicationStatus:'PUBLISHED'}))).tipo,'devolutiva','publicada: rascunho da devolutiva');
 const parada=linha(real(2,'EM_AUDITORIA',{desde:horas(241)}));
 assert.equal(parada.atencao,true);assert.equal(parada.semAnalista,true);
 const noPrazo=linha(real(3,'EM_AUDITORIA',{desde:horas(239)}),reg(3,4,{analysts:['a1']}));
 assert.equal(noPrazo.atencao,false);assert.equal(noPrazo.semAnalista,false);
 assert.equal(linha(real(4,'EM_REVISAO')).horas,null,'sem data registrada não vira atraso inventado');
 const publicada=linha(real(5,'PUBLICADA',{publicationStatus:'PUBLISHED',nota:0,desde:horas(999)}));
 assert.equal(publicada.atencao,false);assert.equal(publicada.semAnalista,false);
 assert.match(L.situacao(publicada,agora)[2],/Nota DISEC 0/);
 assert.equal(L.duracao(19.999),'19 h 59 min');assert.equal(L.duracao(47.99),'1 d 23 h');
});

test('filtros, ordenação por prioridade, paginação e indicadores',()=>{
 const todas=[
  linha(real(1,'EM_TRIAGEM',{desde:horas(10)}),reg(1,1,{analysts:['a1']})),
  linha(real(2,'EM_AUDITORIA',{desde:horas(300),s:'Educação'})),
  linha(real(3,'PUBLICADA',{publicationStatus:'PUBLISHED',nota:80})),
  linha(real(4,'PUBLICADA',{publicationStatus:'PUBLISHED',nota:40,n:'Ação Ágil'})),
 ];
 const f=(x={})=>L.filtrar(todas,{...L.FILTROS_PADRAO,...x}).map(l=>l.e.id);
 assert.deepEqual(f().slice().sort(),[1,2,3,4],'todas presentes');
 assert.equal(f()[0],2,'atenção primeiro');
 assert.deepEqual(f({etapa:8}).sort(),[3,4]);
 assert.deepEqual(f({ordem:'nome'}),[4,1,2,3]);
 assert.deepEqual(f({busca:'acao agil'}),[4],'busca sem acentos');
 assert.deepEqual(f({setor:'Educação'}),[2]);
 assert.deepEqual(f({responsavel:'__sem'}).sort(),[2,3,4]);
 assert.deepEqual(f({responsavel:'a1'}),[1]);
 assert.deepEqual(f({atalhos:['atencao']}),[2]);
 assert.deepEqual(f({atalhos:['semAnalista']}),[2]);
 const p=L.paginar([1,2,3,4,5,6,7],5,9);assert.equal(p.pagina,2);assert.deepEqual(p.itens,[6,7]);
 const r=L.resumir(todas);
 assert.equal(r.total,4);assert.equal(r.porEtapa[8],2);assert.equal(r.porEtapa[1],1);assert.equal(r.porEtapa[4],1);
 assert.equal(r.media,60);assert.deepEqual(r.faixas,{alta:1,media:0,baixa:1});
 assert.equal(r.atencao.length,1);assert.equal(r.semAnalista.length,1);
});

test('sessão real: o fluxo vem do servidor; sem analista nada avança; confirmação só por admin',async()=>{
 const pedidos=[];
 const respostas={
  '/api/analysis-flow?view=summary':{items:[{analysisId:'a0',startupId:'s0',stage:4,analysts:['a1'],data:{},stageLog:{},revision:3,updatedAt:''},{analysisId:'a2',startupId:'s2',stage:7,analysts:['a1'],data:{},stageLog:{},revision:9,updatedAt:''}],
   analysts:[{id:'adm',name:'Admin',role:'ADMIN'},{id:'a1',name:'Ana',role:'ANALISTA'}],actorId:'a1'},
 };
 window.adtisApiReal={async request(path,o){pedidos.push([path,o?.body]);if(path in respostas)return respostas[path];if(path==='/api/analysis-flow/a0')return {...respostas['/api/analysis-flow?view=summary'].items[0],analysts:o.body.analysts,revision:4};throw Object.assign(new Error('inesperado '+path),{code:'X'});},getSession:()=>({capabilities:[]}),refresh:async()=>{}};
 window.ADTIS_LIVE=true;
 window.Analises.atualizarEmpresasReais([real(0,'EM_AUDITORIA'),real(1,'EM_AUDITORIA'),real(2,'CONCLUIDA')],{'a1':['Ana']});
 window.Analises.definirSessao({id:'a1',nome:'Ana',papel:'sa'});
 await espera();
 let s=C.obterEstado();
 assert.equal(s.carregado,true);assert.equal(s.previa,false);
 assert.equal(s.registros.get('a0').revision,3);
 assert.deepEqual(s.pessoas.map(p=>p.papel),['ADMIN','ANALISTA']);
 const ls=s.empresas.map(e=>L.linha(e,s.registros,s.pessoas,agora));
 // Sem analista (a1 não tem registro nem avaliador oficial): toast e nenhuma janela.
 await C.acionarLinha(ls[1],agora);
 assert.equal(C.obterEstado().modal,null);
 assert.equal(C.obterEstado().toast.texto,'Atribua ao menos um analista para avançar de fase');
 // Com analista: a janela da etapa abre.
 await C.acionarLinha(ls[0],agora);
 assert.deepEqual(C.obterEstado().modal,{tipo:'n2',id:'a0'});
 C.fecharModal();
 // Confirmação com analista que não é admin: recusada.
 await C.acionarLinha(ls[2],agora);
 assert.equal(C.obterEstado().modal,null);
 assert.match(C.obterEstado().toast.texto,/somente por admin/);
 // Definir analistas grava no servidor com a revisão atual.
 await C.definirAnalistas(ls[0],['a1','adm']);
 assert.deepEqual(pedidos.at(-1),['/api/analysis-flow/a0',{action:'analistas',revision:3,analysts:['a1','adm']}]);
 assert.equal(C.obterEstado().registros.get('a0').revision,4);
 // Erro do servidor vira aviso.
 await C.definirAnalistas(ls[1],['a1']);
 assert.match(C.obterEstado().toast.texto,/inesperado/);
 const html=render();
 assert.match(html,/data-acao="n2"/);
 assert.match(html,/Superadmin/);
 assert.doesNotMatch(html,/Abrir análise/);
 window.ADTIS_LIVE=false;delete window.adtisApiReal;
});

test('prévia sem servidor: fila vazia, cadastro pela Nova startup e nada avança de etapa',async()=>{
 C.reiniciarParaTeste();
 store[C.CHAVE_CADASTROS]=JSON.stringify([{n:'Antiga',s:'Saúde',k:3,o:'u:x',nota:90,dt:'2026-11-01'}]);
 C.iniciarPrevia();
 let s=C.obterEstado();
 assert.equal(s.previa,true);assert.equal(s.empresas.length,1);
 assert.equal(s.empresas[0].o,'');assert.equal(s.empresas[0].nota,null,'cadastro antigo não traz analista nem nota');
 mensagem({tipo:'adtis:registrar-startup',id:7,startup:{nome:'Nova Prévia',setor:'Tecnologia',cnpj:'12'}});
 assert.equal(enviados.at(-1).ok,false);assert.match(enviados.at(-1).erro,/CNPJ/);
 mensagem({tipo:'adtis:registrar-startup',id:8,startup:{nome:'Nova Prévia',setor:'Tecnologia'}});
 assert.equal(enviados.at(-1).ok,true);assert.equal(enviados.at(-1).saved,true);
 s=C.obterEstado();assert.equal(s.empresas.length,2);
 assert.deepEqual(JSON.parse(store[C.CHAVE_CADASTROS]).map(x=>x.n),['Antiga','Nova Prévia']);
 const l=L.linha(s.empresas[1],s.registros,s.pessoas,agora);
 assert.deepEqual(L.acaoDaLinha(l,agora),{tipo:'nenhuma'},'sem análise registrada não há ação');
 await C.definirAnalistas({...l,fluxo:{...l.fluxo,analysisId:'x'}},[]);
 assert.match(C.obterEstado().toast.texto,/prévia local/);
 mensagem({tipo:'adtis:ranking-consultar'});
 assert.deepEqual(enviados.at(-1).items.map(i=>i.n),['Antiga','Nova Prévia']);
 assert.match(render(),/Prévia local/);
});

test('a página da Central monta só o React com a folha nova; o layout antigo saiu',()=>{
 const page=readFileSync(new URL('../frontend/pages/analises.html',import.meta.url),'utf8');
 assert.match(page,/<div id="adtis-central-root"><\/div>/);
 assert.deepEqual([...page.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map(m=>m[1]),['/src/panels/analises/styles/central.css','/src/panels/analises/styles/triagem.css','/src/panels/analises/styles/n1.css']);
 for(const antigo of ['regras.ts','fluxo.ts','PanoramaAnalitico.tsx','components/Dialogo.tsx','components/FunilEtapas.tsx','components/RitmoSemanal.tsx','components/Flutuantes.tsx','components/Partes.tsx'])
  assert.equal(existsSync(new URL('../frontend/src/features/analyses/'+antigo,import.meta.url)),false,antigo);
 assert.equal(existsSync(new URL('../frontend/src/panels/analises/styles/css-00.css',import.meta.url)),false);
 // Sem innerHTML nem listeners globais na Central nova.
 const fontes=['CentralAnalises.tsx','store.ts','lib.ts','api.ts','components/Comum.tsx','components/Fila.tsx','components/ModalExplorarFase.tsx','components/ModalN2.tsx','components/ModalRevisao.tsx','components/ModalConfirmacao.tsx','components/ModalDados.tsx','components/ModalAgendar.tsx','components/ModalRegistro.tsx','components/Painel.tsx','components/Agenda.tsx']
  .map(f=>readFileSync(new URL('../frontend/src/features/analyses/'+f,import.meta.url),'utf8')).join('\n');
 assert.doesNotMatch(fontes,/innerHTML|dangerouslySetInnerHTML|document\.addEventListener|:\s*any\b|as any\b/);
});

test('explorador interativo de fases (Superadmin): visibilidade restrita por perfil e conteúdo real das 8 fases',()=>{
 C.reiniciarParaTeste();
 for(const papel of ['leitor','analista']){
  window.Analises.definirSessao({id:'u1',nome:'Pessoa',papel});
  const html=render();
  assert.doesNotMatch(html,/data-explorar-fases|data-entrar-fase=/,`${papel} não vê o explorador de fases`);
 }
 window.Analises.definirSessao({id:'sa1',nome:'Superadmin',papel:'sa'});
 window.Analises.atualizarEmpresasReais([],{});
 const htmlSa=render();
 assert.match(htmlSa,/data-explorar-fases/);
 for(let et=1;et<=8;et++)assert.match(htmlSa,new RegExp(`data-entrar-fase="${et}"`));
 const expectedByStage={
  1:/MODO INSPEÇÃO SUPERADMIN[\s\S]*Fase 1 de 8 · Dados[\s\S]*Identificação[\s\S]*LGPD/,
  2:/Triagem N1 · Pesquisa de mesa[\s\S]*Evidências[\s\S]*Resultado[\s\S]*pergunta-A1\.1/,
  3:/Fase 3 de 8 · Agenda[\s\S]*1 hora antes do início/,
  4:/Fase 4 de 8 · N2 · DISEC[\s\S]*Enquadramento nas verticais[\s\S]*data-crit="anchor"[\s\S]*Perguntas de apoio[\s\S]*data-aprofundamento="anchor"/,
  5:/Fase 5 de 8 · Revisão[\s\S]*Conferido/,
  6:/Fase 6 de 8 · Validação[\s\S]*Segregação obrigatória de função/,
  7:/Fase 7 de 8 · Confirmação[\s\S]*Aprovar e publicar[\s\S]*Não publicar/,
  8:/Fase 8 de 8 · Publicação[\s\S]*Estrutura padrão da Devolutiva[\s\S]*Como contestar a avaliação/,
 };
 for(let et=1;et<=8;et++){
  const mHtml=renderToStaticMarkup(React.createElement(C.ModalExplorarFase,{
   etapaInicial:et,
   todas:[],
   agora,
   configPrazos:{versao:1,dias:{DADOS:5,N1:10,N2:15,PUBLICACAO:5}},
   aoFechar(){},
  }));
  if(et===2){
   assert.equal((mHtml.match(/id="pergunta-/g)??[]).length,32);
   assert.match(mHtml,/Simulação · sem gravação/);
   assert.match(mHtml,/Fase 2 de 8 · N1/);
   assert.match(mHtml,/>Tela cheia<\/button>/);
   assert.match(mHtml,/>Sair<\/button>/);
   assert.doesNotMatch(mHtml,/data-crit="sus"|Validação DISEC e termo/);
  }
  assert.match(mHtml,expectedByStage[et],`fase ${et} renderiza conteúdo real esperado`);
  assert.doesNotMatch(mHtml,/Carlos Lima|Ana Beatriz|Aquarela|Terra Viva|Lumen/,`fase ${et} sem dados fictícios`);
 }
});

test('a fila ignora respostas atrasadas e busca o formulário completo antes de abrir',async t=>{
 window.ADTIS_LIVE=true;
 t.after(()=>{C.fecharModal();window.ADTIS_LIVE=false;delete window.adtisApiReal;});
 const pending=[];
 const result=(revision,stage)=>({actorId:'a1',analysts:[],items:[reg(101,stage,{revision,summary:true})]});
 window.adtisApiReal={request:()=>new Promise(resolve=>pending.push(resolve))};
 const antiga=C.recarregarFluxos(), recente=C.recarregarFluxos();
 pending[1](result(10,5)); await recente;
 pending[0](result(9,4)); await antiga;
 const atual=()=>C.obterEstado().registros.get('a101');
 assert.equal(atual().stage,5);
 window.adtisApiReal.request=async path=>{
   assert.equal(path,'/api/analysis-flow/a101');
   return reg(101,5,{revision:10,data:{revisao:{parecer:'parecer salvo'}}});
 };
 await C.abrirModal({tipo:'revisao',id:'a101'});
 assert.equal(C.obterEstado().modal.tipo,'revisao');
 assert.equal(atual().data.revisao.parecer,'parecer salvo');
 window.adtisApiReal.request=async()=>result(10,5);
 await C.recarregarFluxos();
 assert.equal(atual().data.revisao.parecer,'parecer salvo');
 window.adtisApiReal.request=async()=>result(11,6);
 await C.recarregarFluxos();
 assert.equal(atual().revision,10);
 C.fecharModal();
 assert.equal(atual().revision,11);
});

test('uma falha na DISEC preserva a revisão já salva da N2 para a próxima tentativa',async t=>{
 window.ADTIS_LIVE=true;
 t.after(()=>{window.ADTIS_LIVE=false;delete window.adtisApiReal;});
 const revisions=[];
 window.adtisApiReal={request:async(path,o)=>{
   if(path==='/api/analysis-flow?view=summary')return {actorId:'a1',analysts:[],items:[reg(102,4,{revision:3})]};
   if(path==='/api/analysis-flow/a102'){
     revisions.push(o.body.revision);
     return reg(102,4,{revision:o.body.revision+1});
   }
   throw new Error('DISEC indisponível');
 }};
 await C.recarregarFluxos();
 for(let i=0;i<2;i++){
   const fluxo=C.obterEstado().registros.get('a102');
   assert.equal(await C.concluirN2({id:'a102',fluxo},{},{},{}),false);
   assert.equal(C.obterEstado().toast.texto,'DISEC indisponível');
 }
 assert.deepEqual(revisions,[3,4]);
});

test('DISEC isola ciclos da mesma empresa e rejeita rascunho desatualizado', async t => {
  const clienteAnterior = window.adtisApiReal;
  t.after(() => { window.adtisApiReal = clienteAnterior; });
  const items = [{ id: 'antigo', analysis_id: 'A', completed_at: '2026-01-01', revision: 2 }];
  let escritos = 0;
  window.adtisApiReal = { async request(path, options) {
    assert.equal(path, '/api/disec/analyses/B');
    if (options) {
      assert.equal(options.body.action, 'create');
      escritos++;
      items.push({ id: 'novo', analysis_id: 'B', method_version: 1, revision: 1 });
    }
    return { items, methods: [{ version: 1, config: {} }] };
  }};
  const { avaliacao } = await C.apiDisec.rascunhoDisec('B', null);
  assert.equal(avaliacao.id, 'novo');
  await assert.rejects(C.apiDisec.rascunhoDisec('B', { ...avaliacao, revision: 0 }), { code: 'STALE_REVISION' });
  assert.equal(escritos, 1);
});
