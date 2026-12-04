import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const html = readFileSync(new URL('../frontend/index.html',import.meta.url),'utf8');
const css = readFileSync(new URL('../frontend/src/shell/styles/01-visao-geral.css',import.meta.url),'utf8');

test('os KPIs preservam a altura da demonstração sem simular métricas na sessão real',()=>{
  const demo = html.match(/<sc-if value="[^"]*demo[^"]*"><svg aria-hidden="true"/g)||[];
  const real = html.match(/<sc-if value="[^"]*real[^"]*"><div class="adtis-kpi-spark-empty"/g)||[];
  assert.equal(demo.length,4);
  assert.equal(real.length,4);
  assert.match(css,/\.adtis-kpi-spark-empty\s*\{[^}]*height:40px/s);
});

test('a sessão real mantém o espaço gráfico e mostra um estado neutro',()=>{
  assert.match(html,/Histórico ainda indisponível/);
  assert.match(html,/Dados das publicações registradas/);
  assert.doesNotMatch(html,/<sc-if value="[^"]*real[^"]*"><svg aria-hidden="true"/);
});
