import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { artifactPath } from './artifacts.mjs';

test('N1 oferece pesquisa opcional; N2 reúne respostas de entrevista, preservando notas anteriores', { timeout: 30000 }, async t => {
  const bundle = await build({ stdin: { contents: `
    import React,{useState} from 'react';import {createRoot} from 'react-dom/client';
    import {CartaoCriterio} from './frontend/src/features/analyses/components/CriteriosDisec';
    import {defaultMethod} from './shared/disec-method.mjs';
    import './frontend/src/panels/analises/styles/central.css';
    window.writes=[];
    const c=defaultMethod.criteria.find(c=>c.id==='technology');
    const s={id:c.id,value:3,filledBy:'analyst',evidence:'Documento sintético',justification:'Nota existente',answers:[{id:c.questions[0].id,text:'Resposta existente'}]};
    function Stage({fase}){const [extras,setExtras]=useState([]);return <section aria-label={fase==='desk'?'N1':'N2'}>
      <CartaoCriterio c={c} s={s} metodo={defaultMethod} fase={fase} respostasExtras={extras} mudarExtras={setExtras} mudar={p=>window.writes.push(p)}/>
    </section>}
    createRoot(document.getElementById('root')).render(<main className="wrap">{['desk','interview'].map(fase=><Stage key={fase} fase={fase}/>)}</main>);
  `, resolveDir: process.cwd(), loader: 'tsx' }, bundle: true, write: false, jsx: 'automatic', format: 'esm', outfile: '/tmp/disec-aprofundamento/app.js', logLevel: 'silent' });
  const files = new Map(bundle.outputFiles.map(f => [f.path.split('/').at(-1), f.text]));
  const server = http.createServer((req, res) => {
    const file = req.url.slice(1);
    res.setHeader('Content-Type', files.has(file) ? file.endsWith('.css') ? 'text/css' : 'text/javascript' : 'text/html');
    res.end(files.get(file) ?? '<meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"><div id="root"></div><script type="module" src="/app.js"></script>');
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  t.after(() => { server.closeAllConnections(); return new Promise(r => server.close(r)); });
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage();page.setDefaultTimeout(3000);
  const errors = [];page.on('pageerror', e => errors.push(e.message));
  await page.goto('http://127.0.0.1:' + server.address().port);
  for (const stage of ['N1', 'N2']) {
    const section = page.getByRole('region', { name: stage, exact: true });
    const guide = section.locator('[data-aprofundamento="technology"]');
    await guide.waitFor();
    assert.equal(await guide.locator('textarea[required]').count(), stage==='N1'?0:3);
    if(stage==='N1')await guide.locator('summary').click();
    const text = await guide.innerText();
    assert.match(text, stage==='N1'?/opcional/:/obrigatórias/);
    assert.match(text, /0\/3 registradas/);
    assert.match(text, stage === 'N1' ? /Confira a data e a versão/ : /Qual funcionalidade vocês conseguem demonstrar/);
    assert.doesNotMatch(text, stage === 'N1' ? /vocês/ : /Confira a data e a versão/);
    if(stage==='N2')assert.match(await section.innerText(), /Já registrado: Resposta existente/);
    assert.equal(await section.locator('input[aria-label^="Observação"]').inputValue(), 'Nota existente');
    await guide.locator('textarea').first().fill('Conclusão registrada com a fonte ou limitação.');
    assert.match(await guide.innerText(), /1\/3 registradas/);
    assert.equal(await guide.locator('textarea').first().inputValue(), 'Conclusão registrada com a fonte ou limitação.');
  }
  assert.deepEqual(await page.evaluate(() => window.writes), []);
  for (const width of [1500, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.screenshot({ path: artifactPath('disec-aprofundamento-' + width + '.png'), fullPage: true });
    const overflow = await page.evaluate(() => [...document.querySelectorAll('[data-aprofundamento]')].some(el => el.scrollWidth > el.clientWidth + 1));
    assert.equal(overflow, false, 'roteiro sem corte horizontal em ' + width);
  }
  assert.deepEqual(errors, []);
});
