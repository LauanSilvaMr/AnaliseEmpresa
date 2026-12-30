// Componentes e CSS reais; APIs sintéticas, sem acesso a contas ou banco operacional.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { artifactPath } from './artifacts.mjs';

test('relatórios da Central contêm o conteúdo e adaptam formulários e tabelas', { timeout: 60000 }, async t => {
  const bundle = await build({ stdin: { contents: `
    import React from 'react';import {createRoot} from 'react-dom/client';
    import {Meta4Painel} from './frontend/src/features/analyses/components/Meta4Painel';
    import {ConcordanciaPainel} from './frontend/src/features/analyses/components/ConcordanciaPainel';
    import {AcompanhamentoPainel} from './frontend/src/features/analyses/components/AcompanhamentoPainel';
    import './frontend/src/panels/analises/styles/central.css';
    const counter={total:null,rotulo:'menos de 5'};
    const metas={metaDefinida:false,prazo:'2027-03-31',admitidas:0,admissoesPorSemana:[0,0,0,0,0,0,0,0],semVertical:0,
      previsao:{meta:null,faltam:null,chegam:0,explicacao:['Ritmo: média de 0 admissões por semana.']},
      etapas:['Dados','N1','Agenda','N2 · DISEC','Revisão','Validação','Confirmação','Publicação'],
      quadro:['V1','V2','V3','V4','V5','V6'].map(vertical=>({vertical,porEtapa:{},total:0,meta:null,falta:null,destaque:true}))};
    window.adtisApiReal={request:async(path,options)=>{
      if(options)return {};
      if(path.includes('meta4-forecast'))return metas;
      if(path.endsWith('/mine'))return {items:[]};
      if(path.includes('disec-agreement'))return {quarter:'2026-T4',total:0,enviadas:0,relatorio:{diferencaMediaGeral:null,maisDivergentes:[],criterios:[]}};
      return {cruzamento:['Converter','Desenvolver','Conectar','Nutrir'].map(trilha=>({trilha,empresas:counter,meses6:{elegiveis:counter,comMarco:counter},meses12:{elegiveis:counter,comMarco:counter}})),equidade:{vertical:[],municipio:[],porte:[]}};
    }};
    createRoot(document.getElementById('root')).render(<main className="wrap"><div className="pilha">
      <section className="card" data-chart>Gráfico do funil por etapa</section>
      <Meta4Painel podeEditar/><ConcordanciaPainel superadmin pessoas={['Super Administrador ADTIS','Breno Mourão','Bruna Maria','Vitória Alencar','Wellington Gabriel'].map((nome,id)=>({id:String(id),nome,papel:'ANALISTA'}))}/>
      <AcompanhamentoPainel podeLancar empresas={[{id:'empresa',nome:'Empresa com nome extenso para verificar a adaptação do campo'}]}/>
    </div></main>);
  `, loader: 'tsx', resolveDir: process.cwd() }, bundle: true, write: false, format: 'esm', jsx: 'automatic', outfile: '/tmp/analysis-reports/app.js', logLevel: 'silent' });
  const files = new Map(bundle.outputFiles.map(f => [f.path.split('/').at(-1), f.text]));
  const server = http.createServer((req, res) => {
    const name = req.url.slice(1);
    res.setHeader('Content-Type', files.has(name) ? name.endsWith('.css') ? 'text/css' : 'text/javascript' : 'text/html');
    res.end(files.get(name) ?? '<meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"><div id="root"></div><script type="module" src="/app.js"></script>');
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  t.after(() => { server.closeAllConnections(); return new Promise(r => server.close(r)); });
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('http://127.0.0.1:' + server.address().port);
  const meta = page.getByRole('region', { name: 'Meta 4', exact: true });
  await meta.getByRole('button', { name: 'Editar metas' }).click();
  await meta.locator('summary').click();
  await page.getByLabel('Super Administrador ADTIS', { exact: true }).check();
  assert.equal(await page.getByRole('button', { name: 'Sortear amostra do trimestre' }).isEnabled(), true);
  await page.getByLabel('Empresa do marco').selectOption('empresa');
  await page.getByLabel('Data do marco').fill('2026-12-12');
  await page.getByLabel('Fonte do marco').fill('https://example.invalid/evidencia');
  assert.equal(await page.getByRole('button', { name: 'Registrar marco' }).isEnabled(), true);
  for (const width of [1500, 768, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.screenshot({ path: artifactPath('analysis-reports-' + width + '.png'), fullPage: true });
    const layout = await page.evaluate(() => {
      const panels = [...document.querySelectorAll('section')];
      return {
        overflow: document.documentElement.scrollWidth > innerWidth,
        contained: panels.every(panel => {
          const rect = panel.getBoundingClientRect();
          return [...panel.children].every(child => { const r = child.getBoundingClientRect(); return r.top >= rect.top && r.bottom <= rect.bottom + 1; });
        }),
        ordered: panels.every((panel, i) => !i || panel.getBoundingClientRect().top >= panels[i - 1].getBoundingClientRect().bottom),
        inputs: [...document.querySelectorAll('input:not([type=checkbox]),select')].every(el => el.getBoundingClientRect().height >= 40),
      };
    });
    assert.equal(layout.contained, true, width + ': conteúdo deve caber no painel');
    assert.equal(layout.ordered, true, width + ': painéis não podem se sobrepor');
    assert.equal(layout.overflow, false, width + ': página sem rolagem horizontal');
    assert.equal(layout.inputs, true, width + ': campos legíveis e usáveis');
  }
  assert.deepEqual(errors, []);
});
