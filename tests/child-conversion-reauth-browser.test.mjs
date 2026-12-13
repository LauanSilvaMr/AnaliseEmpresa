// Componente real, APIs interceptadas: sessão expirada no início ou no fim do encaminhamento.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { build } from 'esbuild';
import { chromium } from 'playwright';

for (const blockedAt of ['transition', 'conversion']) {
  test(`encaminhamento solicita senha e retoma após REAUTH_REQUIRED em ${blockedAt}`, { timeout: 30000 }, async t => {
    const bundle = await build({ stdin: { contents: `
      import React from 'react'; import {createRoot} from 'react-dom/client';
      import {EncaminharModal} from './web-analytics/src/modules/diagnosis/painel/Elegibilidade';
      createRoot(document.getElementById('root')).render(<EncaminharModal alvo={{instancia:'teste',id:'00000000-0000-4000-8000-000000000001'}} fechar={()=>{}} c={{
        api:(path,init)=>fetch(path,init),can:()=>true,linhas:[],recarregar:()=>{},
      }}/>);
    `, loader: 'tsx', resolveDir: process.cwd() }, bundle: true, write: false, format: 'esm', jsx: 'automatic', logLevel: 'silent' });
    const server = http.createServer((req, res) => {
      res.setHeader('Content-Type', req.url === '/app.js' ? 'text/javascript' : 'text/html');
      res.end(req.url === '/app.js' ? bundle.outputFiles[0].text : '<div id="root"></div><script type="module" src="/app.js"></script>');
    });
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    t.after(() => { server.closeAllConnections(); return new Promise(r => server.close(r)); });
    const browser = await chromium.launch({ headless: true });
    t.after(() => browser.close());
    const page = await browser.newPage();
    page.setDefaultTimeout(3000);
    let authenticated = false, state = 'IDENTIFIED', revision = 1, conversions = 0;
    const transitions = [];
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/api/**', async route => {
      const req = route.request(), path = new URL(req.url()).pathname;
      const body = req.postData() ? req.postDataJSON() : null;
      let status = 200, data;
      if (path === '/api/auth/reauthenticate') {
        authenticated = body.password === 'synthetic-password';
        if (!authenticated) status = 403;
        data = authenticated ? { ok: true } : { code: 'REAUTH_FAILED', detail: 'Senha inválida.' };
      } else if (path.includes('/diagnosticos/')) {
        data = { etapa: 5, consentimento: true, identificacao: { organizacao: 'Empresa sintética', nome: 'Responsável', email: 'teste@example.invalid', telefone: '85999999999' },
          etapas: { '1': { dados: { setor: 'Saúde', tipo: 'Empresa privada', porte: 'Pequena' } } }, resultado: { percentual: 55, dimensoes: [] } };
      } else if (req.method() === 'POST' && ((blockedAt === 'transition' && path.includes('/oportunidades/')) || path.endsWith('/convert-to-startup')) && !authenticated) {
        status = 403; data = { code: 'REAUTH_REQUIRED', detail: 'Operação rejeitada pelos controles do banco.' };
      } else if (path.endsWith('/convert-to-startup')) {
        conversions++; state = 'CONVERTED'; data = { startupId: 'synthetic-company', opportunity: { state, revision: ++revision, companyId: 'synthetic-company' } };
      } else {
        if (req.method() === 'POST') { assert.equal(body.revision, revision); transitions.push(body.state); state = body.state; revision++; }
        data = { state, revision, history: [] };
      }
      await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
    });
    await page.goto('http://127.0.0.1:' + server.address().port);
    await page.getByLabel(/Justificativa/).fill('Encaminhamento sintético autorizado');
    await page.getByRole('checkbox').check();
    const send = page.getByRole('button', { name: 'Encaminhar ao sistema →', exact: true });
    await send.click();
    const password = page.getByLabel('Confirme sua senha');
    await password.waitFor();
    assert.equal(await send.isDisabled(), true);
    assert.equal(conversions, 0);
    assert.equal(await page.getByLabel(/Justificativa/).inputValue(), 'Encaminhamento sintético autorizado');
    await password.fill('wrong-password'); await send.click();
    await page.getByText('Senha inválida.', { exact: true }).waitFor();
    assert.equal(conversions, 0);
    assert.equal(await password.inputValue(), '');
    await password.fill('synthetic-password'); await send.click();
    await page.getByText(/empresa criada na Central de Análise e vinculada à oportunidade/).first().waitFor();
    assert.equal(conversions, 1);
    assert.deepEqual(transitions, ['TRIAGE', 'CONTACT', 'ANALYSIS']);
    assert.deepEqual(errors, []);
  });
}
