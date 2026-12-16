import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { chromium } from 'playwright';

// Monta o WebForms real; usa o formulário servido e bloqueia gravações no servidor.
const { outputFiles } = await build({
  stdin: { contents: `import React from 'react';import {createRoot} from 'react-dom/client';import {WebForms} from './web-analytics/src/modules/diagnosis/painel/Operacao';createRoot(document.getElementById('root')).render(<WebForms revisao={0}/>);`, resolveDir: process.cwd(), loader: 'tsx' },
  bundle: true, write: false, format: 'iife', platform: 'browser', jsx: 'automatic', define: { 'process.env.NODE_ENV': '"test"' },
});
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  await page.route('**/api/**', route => route.fulfill({ contentType: 'application/json', body: '{"items":[]}' }));
  await page.route('**/restart-check', route => route.fulfill({ contentType: 'text/html', body: '<meta charset="utf-8"><div id="root"></div>' }));
  await page.goto('http://localhost:3000/restart-check');
  await page.evaluate(() => {
    localStorage.setItem('unrelated-preference', 'preservar');
    localStorage.setItem('adtis_filho_draft_v1', JSON.stringify({ step: 1, cong: false, perfil: { organizacao: 'TESTE RASCUNHO', responsavel: 'Pessoa Teste', aceite_termo: true, declaracao_veracidade: true }, respostas: [{ indice: 0, valores: ['1'] }], stageTimes: { 1: '2026-12-10T12:00:00Z' } }));
    for (const key of ['adtis_filho_person_v1','adtis_filho_consent_at_v1','adtis_filho_rev_v1','adtis_filho_max_stage_v1']) localStorage.setItem(key, 'valor-anterior');
    sessionStorage.setItem('adtis_filho_sid_v1', 'sessao-anterior');
  });
  await page.addScriptTag({ content: outputFiles[0].text });
  const form = page.frameLocator('iframe.wf-frame');
  await form.locator('#emp').waitFor({ state: 'attached' });
  await page.waitForFunction(() => document.querySelector('iframe.wf-frame')?.contentDocument?.getElementById('emp')?.value === 'TESTE RASCUNHO');
  await page.getByRole('button', { name: 'Reiniciar', exact: true }).click();
  await page.waitForFunction(() => {
    const w = document.querySelector('iframe.wf-frame')?.contentWindow;
    return w?.document.readyState === 'complete' && w.document.getElementById('emp')?.value === '' && w.step === 0;
  });
  const result = await page.evaluate(() => {
    const frame = document.querySelector('iframe.wf-frame').contentWindow;
    return { draft: localStorage.getItem('adtis_filho_draft_v1'), person: localStorage.getItem('adtis_filho_person_v1'), revision: localStorage.getItem('adtis_filho_rev_v1'), max: localStorage.getItem('adtis_filho_max_stage_v1'), consent: localStorage.getItem('adtis_filho_consent_at_v1'), sid: sessionStorage.getItem('adtis_filho_sid_v1'), unrelated: localStorage.getItem('unrelated-preference'), answers: frame.document.querySelectorAll('input[name^="q"]:checked').length, consentChecked: frame.document.getElementById('aceite').checked, truthful: frame.document.getElementById('veraz').checked };
  });
  for (const key of ['draft', 'person', 'revision', 'max', 'consent']) assert.equal(result[key], null, key);
  assert.notEqual(result.sid, 'sessao-anterior');
  assert.equal(result.unrelated, 'preservar');
  assert.equal(result.answers, 0);
  assert.equal(result.consentChecked, false);
  assert.equal(result.truthful, false);
  console.log('Reiniciar: etapa inicial, campos/respostas/consentimentos e rascunho zerados; nova sessão; preferências preservadas.');
} finally { await browser.close(); }
