import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read = p => readFileSync(new URL(`../frontend/${p}`,import.meta.url),'utf8');
const html = read('index.html');
const css = read('src/shell/styles/01-visao-geral.css');
const kpis = read('src/features/overview/components/KpiCards.tsx');
const hero = read('src/features/overview/components/HeroSection.tsx');

test('a Visão Geral React é montada no shell e carregada pelo bundle gerado',()=>{
  assert.equal((html.match(/<div id="adtis-overview-root"/g)||[]).length,1);
  assert.match(html,/<script src="\/src\/shell\/overview-app\.js"><\/script>/);
  // A marcação antiga (x-dc) da Visão Geral não volta a coexistir com a React.
  assert.doesNotMatch(html,/aria-labelledby="proxima"/);
  assert.match(read('src/shell/overview-app.js'),/adtis-overview-root/);
});

test('os KPIs preservam a altura da demonstração sem simular métricas na sessão real',()=>{
  assert.match(kpis,/demo \?/);
  assert.match(kpis,/className="adtis-kpi-spark-empty" role="note"/);
  assert.match(css,/\.adtis-kpi-spark-empty\s*\{[^}]*height:40px/s);
});

test('a sessão real mantém o espaço gráfico e mostra um estado neutro',()=>{
  assert.match(kpis,/Histórico ainda indisponível/);
  assert.match(hero,/Dados das publicações registradas/);
});
