import assert from 'node:assert/strict';
import test from 'node:test';
import { comparison, evaluateExperiment, evidenceByStage, experimentReport, measure } from '../frontend/src/innovation/experiment.js';

const experiment = {
  stage: '3',
  title: 'Teste de bancada',
  hypothesis: 'O indicador pode cair sem mudar as condições de coleta.',
  procedure: 'Repetir a medição usando as mesmas condições da linha de base.',
  metric: 'Tempo de execução',
  unit: 'min',
  baseline: 12,
  target: 10,
  observed: 10,
  direction: 'at-most',
  reference: 'Relatório de medição',
  checks: ['0', '1', '2'],
  learning: '',
};

test('preserva zero e distingue medição ausente de inválida', () => {
  assert.equal(measure('0'), 0);
  for (const value of ['', ' ', 'Infinity', 'NaN', null]) {
    assert.equal(measure(value), null);
  }
});

test('sugere definir ou executar sem tratar ausência de resultado como falha', () => {
  assert.equal(evaluateExperiment({ ...experiment, procedure: '' }).decision, 'Definir o teste');
  assert.equal(evaluateExperiment({ ...experiment, observed: null }).decision, 'Executar o teste');
});

test('exige referência e checklist completo das três etapas antes de decidir', () => {
  for (const stage of Object.keys(evidenceByStage)) {
    assert.equal(evaluateExperiment({ ...experiment, stage, checks: ['0', '1'] }).decision, 'Completar as evidências');
    assert.equal(evaluateExperiment({ ...experiment, stage, reference: '' }).decision, 'Completar as evidências');
    assert.equal(evaluateExperiment({ ...experiment, stage }).decision, 'Submeter à revisão');
  }
});

test('compara os dois sentidos e aceita igualdade com a meta', () => {
  assert.equal(evaluateExperiment(experiment).decision, 'Submeter à revisão');
  assert.equal(evaluateExperiment({ ...experiment, observed: 11 }).decision, 'Ajustar e repetir');
  assert.equal(evaluateExperiment({ ...experiment, direction: 'at-least', observed: 9 }).decision, 'Ajustar e repetir');
  assert.equal(evaluateExperiment({ ...experiment, direction: 'at-least', observed: 10 }).decision, 'Submeter à revisão');
});

test('exporta a medição, o procedimento e a situação da evidência', () => {
  const pending = { ...experiment, checks: ['0'], observed: null };
  const report = experimentReport(pending, evaluateExperiment(pending));
  assert.match(report, /Resultado observado: Pendente/);
  assert.match(report, /Procedimento: Repetir a medição/);
  assert.match(report, /\[x\] O protocolo/);
  assert.match(report, /\[ \] As condições/);
  assert.equal(comparison(experiment), 'Variação em relação à linha de base: -2 min.');
  assert.equal(comparison(pending), '');
});
