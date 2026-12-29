import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { chromium } from 'playwright';

// Monta a tela real com transporte controlado para falhar apenas a primeira gravação.
test('Validação preserva o parecer após falha e assina a revisão salva', async t => {
  const { outputFiles } = await build({
    stdin: { resolveDir: process.cwd(), loader: 'tsx', contents: `
      import { createRoot } from 'react-dom/client';
      import { abrirModal, useCentral } from './frontend/src/features/analyses/store';
      import { ModalRevisao } from './frontend/src/features/analyses/components/ModalRevisao';
      const blocos = Object.fromEntries(Array.from({length:9},(_,i)=>[i,{st:'ok',obs:''}]));
      let fluxo = {analysisId:'a', revision:3, stage:6, analysts:['v'], data:{
        workflow:'2026.12.4', revisao:{analistas:['r']}, validacao:{passo:9,blocos,parecer:'',ciente:false}
      }};
      let falhar = true;
      window.adtisApiReal = {request:async (path, options) => {
        if (path.endsWith('/terms')) {
          if (options) window.assinatura = options.body;
          return {items:[], preview:{stage:6, revision:fluxo.revision, snapshotHash:'hash'+fluxo.revision, snapshot:fluxo.data.validacao}};
        }
        if (!options) return {items:[], methods:[]};
        if (falhar) { falhar = false; throw Error('Falha simulada'); }
        fluxo = {...fluxo, revision:4, data:{...fluxo.data, validacao:options.body}};
        return fluxo;
      }};
      function Tela(){
        const s = useCentral();
        return s.modal && <ModalRevisao validacao l={{id:'a',e:{n:'Exemplo'},fluxo:s.registros.get('a')??fluxo}}/>;
      }
      abrirModal({tipo:'validacao',id:'a'});
      createRoot(document.body).render(<Tela/>);
    ` },
    jsx: 'automatic', bundle: true, write: false, platform: 'browser',
  });
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(6000);
  await page.addScriptTag({content:outputFiles[0].text});
  const campo = page.locator('textarea.rvta');
  const parecer = 'Parecer independente da validação';
  await campo.fill(parecer);
  await page.locator('.cfk input').check();
  const ciencia = page.locator('[data-termos-etapa] input');
  assert.ok(await ciencia.isDisabled());
  await page.getByRole('button',{name:'Fechar',exact:true}).click();
  await page.getByText('Descartar alterações').waitFor();
  assert.equal(await campo.inputValue(),parecer);
  await page.getByText('Salvar para assinatura').click();
  await page.getByText('Conferir conteúdo salvo · revisão 4').click();
  assert.ok((await page.locator('pre').innerText()).includes(parecer));
  await ciencia.check();
  await page.getByText('Assinar termo da etapa').click();
  assert.deepEqual(await page.evaluate(()=>window.assinatura),{stage:6,revision:4,snapshotHash:'hash4',acknowledged:true});
});
