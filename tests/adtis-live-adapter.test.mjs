import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Script, createContext } from 'node:vm';

const source = await readFile(new URL('../frontend/src/integrations/live.js', import.meta.url), 'utf8');
const marker = /\nstart\(\);\s*\}\)\(\);\s*$/;
assert.match(source, marker, 'test harness must not execute the HTTP bootstrap');
const testSource = source.replace(marker, `
window.__adtisBridgeTest = { optional, applyRanking, applyPortfolio, blockSyntheticWrites, verticalOf: typeof verticalOf === 'function' ? verticalOf : null, sourcesFor: typeof sourcesFor === 'function' ? sourcesFor : null, emptyReal };
})();`);

function bridge({ status = 200, pathname = '/', onEvent } = {}) {
  const children = new Map();
  let appendCount = 0;
  const dom = {
    createElement() {
      return {
        id: '',
        style: {},
        setAttribute() {},
        append() {},
        remove() { children.delete(this.id); }
      };
    },
    getElementById(id) { return children.get(id) || null; },
    body: { append(el) { appendCount++; if (el.id) children.set(el.id, el); } },
    addEventListener(event, cb, capture) { onEvent?.(event, cb, capture); }
  };
  const state = {
    location: { pathname },
    window: {},
    document: dom,
    fetch: async () => ({ ok: status < 400, status, json: async () => ({ error: 'HTTP ' + status }) }),
    crypto: { randomUUID: () => '00000000-0000-4000-8000-000000000000' },
    console,
    setTimeout,
    setInterval,
    clearInterval,
  };
  createContext(state);
  new Script(testSource, { filename: 'frontend/src/integrations/live.js' }).runInContext(state);
  return { api: state.window.__adtisBridgeTest, state, children, getAppendCount: () => appendCount };
}

test('cada dashboard consulta apenas as APIs de que necessita', () => {
  const {api}=bridge();
  assert.deepEqual(JSON.parse(JSON.stringify(api.sourcesFor('ranking'))), {metrics:false,ranking:true,people:false});
  assert.deepEqual(JSON.parse(JSON.stringify(api.sourcesFor('people'))), {metrics:false,ranking:false,people:true});
  assert.deepEqual(JSON.parse(JSON.stringify(api.sourcesFor('portfolio'))), {metrics:false,ranking:false,people:false});
  assert.deepEqual(JSON.parse(JSON.stringify(api.sourcesFor('analyses'))), {metrics:false,ranking:false,people:false});
  assert.deepEqual(JSON.parse(JSON.stringify(api.sourcesFor('overview'))), {metrics:true,ranking:true,people:false});
});

test('respostas opcionais 403 e 404 mantêm visibilidade por perfil', async () => {
  for (const status of [403, 404]) {
    const { api } = bridge({ status });
    assert.equal(await api.optional('/api/identity/accounts'), null);
  }
});

test('erros 401 e 500 nunca viram dados vazios silenciosamente', async () => {
  for (const status of [401, 500]) {
    const { api } = bridge({ status });
    await assert.rejects(api.optional('/api/metrics'), error => error.status === status);
  }
});

test('ranking recupera uma vertical explícita, sem fixar V6 em toda empresa', () => {
  const { api, state } = bridge({ pathname: '/pages/ranking-geral.html' });
  state.demoCompanies = [];
  const company = { id: 'startup-1', name: 'Soluções ADTIS', vertical: 'V4', sector: 'Tecnologia', date: '2026-11-23' };
  const published = { startupId: 'startup-1', name: 'Soluções ADTIS', score: 70, resultStatus: 'PUBLISHED', pillars: { maturity: 70 }, route: 'Converter' };
  api.applyRanking([company], [published]);
  assert.equal(state.demoCompanies.length, 1);
  assert.equal(state.demoCompanies[0].vertical, 'V4');
  assert.equal(state.demoCompanies[0].realId, 'startup-1');
  assert.equal(state.demoCompanies[0].id, 'startup-1', 'avoid a fabricated EMP-0001 identifier');
});

test('setor não reconhecido não vira classificação vertical fictícia', () => {
  const { api, state } = bridge({ pathname: '/pages/ranking-geral.html' });
  state.demoCompanies = [];
  const company = { id: 'startup-2', name: 'Startup sem vertical', sector: 'Setor indefinido' };
  const row = { startupId: 'startup-2', score: null, resultStatus: 'NOT_EVALUATED' };
  api.applyRanking([company], [row]);
  assert.equal(state.demoCompanies[0].vertical, '');
  assert.equal(state.demoCompanies[0].score, null);
  assert.equal(state.demoCompanies[0].published, false);
  assert.equal(state.demoCompanies[0].pendingCount, 0, 'the view must count real pending records');
});

test('acompanhamento usa a mesma vertical real do registro empresarial', () => {
  const { api, state } = bridge({ pathname: '/pages/acompanhamento-360.html' });
  state.SEED = {};
  state.companies = [];
  state.normalizeRecords = rows => rows;
  api.applyPortfolio([{ id: 'startup-3', name: 'Inovação Social', vertical: 'V5', sector: 'Social' }]);
  assert.equal(state.companies.length, 1);
  assert.equal(state.companies[0].vertical, 'V5');
});

test('empresa sem vertical possui estado a classificar suportado pelo Acompanhamento', () => {
  const { api, state } = bridge({ pathname: '/pages/acompanhamento-360.html' });
  state.SEED = {};
  state.companies = [];
  state.VERTICALS = { V1: ['IFA'] };
  state.normalizeRecords = rows => rows;
  api.applyPortfolio([{ id: 'startup-4', name: 'Empresa a classificar', sector: 'Sem classificação' }]);
  assert.equal(state.companies[0].vertical, 'V0');
  assert.equal(state.VERTICALS.V0[0], 'A classificar');
});

test('eventos de bloqueio são registrados somente uma vez por página', () => {
  const events = [];
  const { api } = bridge({ pathname: '/pages/gestao-pessoas.html', onEvent: e => events.push(e) });
  api.blockSyntheticWrites();
  api.blockSyntheticWrites();
  assert.equal(events.filter(e => e === 'click').length, 1);
});

test('o estado vazio não cria camadas sobrepostas', () => {
  const { api, children, getAppendCount } = bridge({ pathname: '/pages/ranking-geral.html' });
  api.emptyReal('Sem empresas');
  api.emptyReal('Sem empresas');
  assert.equal(children.size, 1);
  assert.equal(getAppendCount(), 1, 'avoid adding a second full-screen layer');
  assert.ok(children.has('adtis-real-empty'));
});


test('exportação no modo real usa CSV autorizado do servidor, não dados fictícios', async () => {
  const rankingSource = await readFile(new URL('../frontend/src/panels/ranking-geral/scripts/ranking.js', import.meta.url), 'utf8');
  const start = rankingSource.indexOf('function exportCSV(){');
  assert.ok(start > 0, 'exportCSV exists');
  const end = rankingSource.indexOf('\nfunction ', start + 1);
  const extracted = rankingSource.slice(start, end > start ? end : undefined);
  const requests = [], clicked = [];
  const sandbox = {
    window: { ADTIS_LIVE: true },
    state: { filters: { classification: '', city: '', analyst: '', evaluation: '' } },
    filtered() { throw Error('Modo real não pode exportar a coleção demonstrativa'); },
    fetch: async (url, options) => {
      requests.push({ url, options });
      return { ok: true, blob: async () => ({ type: 'text/csv' }) };
    },
    URL: { createObjectURL: () => 'blob:ranking', revokeObjectURL() {} },
    URLSearchParams,
    document: {
      createElement: () => ({ style: {}, click() { clicked.push(true); }, remove() {} }),
      body: { appendChild() {} }
    },
    toast() {},
    setTimeout: callback => callback(),
    Blob
  };
  createContext(sandbox);
  const promise = new Script(extracted + '\nexportCSV();').runInContext(sandbox);
  await promise;
  assert.equal(requests.length, 1);
  assert.ok(requests[0].url.startsWith('/api/v2/ranking/export'));
  assert.equal(requests[0].options.credentials, 'same-origin');
  assert.equal(clicked.length, 1);
});


test('botão Atualizar do ranking recarrega a API real, sem confirmar dados fictícios', async () => {
  const rankingSource = await readFile(new URL('../frontend/src/panels/ranking-geral/scripts/ranking.js', import.meta.url), 'utf8');
  const start = rankingSource.indexOf('async function refreshRanking(){');
  assert.ok(start > 0, 'função de refresh da integração deve existir');
  const end = rankingSource.indexOf('\nfunction ', start + 1);
  const extracted = rankingSource.slice(start, end > start ? end : undefined);
  const messages=[], button={disabled:false,innerHTML:''};
  let refreshCalls=0;
  const sandbox={
    window:{ADTIS_LIVE:true,adtisApiReal:{refresh:async()=>{refreshCalls++;}}},
    $:selector=>selector==='#refreshBtn'?button:null,
    icon:()=>'<icon>',
    toast:(a,b)=>messages.push(a+': '+b),
    setTimeout:cb=>cb()
  };
  createContext(sandbox);
  await new Script(extracted+'\nrefreshRanking();').runInContext(sandbox);
  assert.equal(refreshCalls,1);
  assert.equal(button.disabled,false);
  assert.ok(messages.every(m=>!m.includes('fictícios')));
});


test('Gestão de Pessoas não rotula registros reais como fictícios', async () => {
  const peopleSource=await readFile(new URL('../frontend/src/panels/gestao-pessoas/scripts/script-03.js',import.meta.url),'utf8');
  const methods=peopleSource.split('\n').filter(line=>/^function render(People|Requests)\(\)/.test(line));
  assert.equal(methods.length,2);
  const elements=Object.fromEntries(['peopleStats','peopleResults','peopleTable','peopleSearch','peopleFilter','requestStats','requestsList','reqCount'].map(id=>[id,{innerHTML:'',textContent:'',value:id==='peopleFilter'?'all':''}]));
  const context={
    window:{ADTIS_LIVE:true},
    USERS:[{id:'u1',name:'Usuário Real',email:'exemplo@dominio.test',role:'Analista Geral',team:'ADTIS',org:'ADTIS',status:'Ativo',expires:'Sem prazo'}],
    REQUESTS:[{id:'r1',person:'Usuário Real',team:'ADTIS',ask:'Cadastro',reason:'Teste',level:'Conta',status:'Pendente'}],
    reqShowResolved:false,
    $:id=>elements[id],
    safe: value=>String(value),
    stateBadge:value=>String(value)
  };
  createContext(context);
  new Script(methods.join('\n')+'\nrenderPeople();renderRequests();').runInContext(context);
  for(const id of ['peopleStats','requestStats']){
    assert.doesNotMatch(elements[id].innerHTML,/fict[ií]ci|demonstraç[ãa]o/i,id+' não deve indicar simulação');
  }
});


test('Gestão de Pessoas impede convite simulado no modo autenticado', () => {
  let handler;
  const {api,state}=bridge({pathname:'/pages/gestao-pessoas.html',onEvent:(type,fn)=>{if(type==='click')handler=fn;}});
  class MockElement {
    constructor(){this.id='makeInvite';this.dataset={};}
    closest(selector){return selector.includes('button')||selector.includes('#makeInvite')?this:null;}
  }
  state.Element=MockElement;
  state.window.alert=()=>{};
  api.blockSyntheticWrites();
  let prevented=0,stopped=0;
  handler({
    target:new MockElement(),
    preventDefault:()=>prevented++,
    stopImmediatePropagation:()=>stopped++
  });
  assert.equal(prevented,1,'convite local não deve substituir chamada autorizada à API');
  assert.equal(stopped,1,'handlers demonstrativos não devem executar após o bloqueio');
});
