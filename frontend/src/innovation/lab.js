import { comparison, evaluateExperiment, evidenceByStage, experimentReport, measure } from './experiment.js';

function renderChecks(form) {
  const stage = evidenceByStage[form.elements.stage.value];
  const list = form.querySelector('[data-evidence-checks]');
  list.replaceChildren(...stage.checks.map((description, index) => {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.name = 'evidence';
    input.value = String(index);
    label.append(input, description);
    return label;
  }));
}

function readExperiment(form) {
  const data = new FormData(form);
  const field = name => String(data.get(name) ?? '').trim();
  return {
    stage: field('stage'),
    title: field('title'),
    hypothesis: field('hypothesis'),
    procedure: field('procedure'),
    metric: field('metric'),
    unit: field('unit'),
    direction: field('direction'),
    baseline: measure(field('baseline')),
    target: measure(field('target')),
    observed: measure(field('observed')),
    reference: field('reference'),
    checks: data.getAll('evidence'),
    learning: field('learning'),
  };
}

function refreshResult(form) {
  const experiment = readExperiment(form);
  const { decision, reason } = evaluateExperiment(experiment);
  const delta = form.querySelector('[data-experiment-comparison]');
  delta.textContent = comparison(experiment);
  delta.hidden = !delta.textContent;
  form.querySelector('[data-experiment-decision]').textContent = decision;
  form.querySelector('[data-experiment-reason]').textContent = reason;
}

function initializeForm() {
  const form = document.getElementById('adtis-experiment');
  if (!form || form.querySelector('[name=evidence]')) return;
  renderChecks(form);
  refreshResult(form);
}
window.addEventListener('adtis:lab-opened', initializeForm);
initializeForm();

document.addEventListener('input', event => {
  const form = event.target.closest('#adtis-experiment');
  if (!form) return;
  initializeForm();
  if (event.target.name === 'stage') renderChecks(form);
  form.querySelector('[data-experiment-feedback]').textContent = '';
  refreshResult(form);
});

document.addEventListener('reset', event => {
  if (event.target.id !== 'adtis-experiment') return;
  const form = event.target;
  queueMicrotask(() => {
    renderChecks(form);
    refreshResult(form);
    form.querySelector('[data-experiment-feedback]').textContent = 'Ficha limpa.';
  });
});

document.addEventListener('submit', event => {
  const form = event.target;
  if (form.id !== 'adtis-experiment') return;
  event.preventDefault();
  const experiment = readExperiment(form);
  const feedback = form.querySelector('[data-experiment-feedback]');
  if (!experiment.title || !experiment.hypothesis || !experiment.procedure || !experiment.metric || experiment.target === null) {
    feedback.textContent = 'Preencha o nome, a hipótese, o procedimento, o indicador e a meta para baixar a ficha.';
    return;
  }
  const report = experimentReport(experiment, evaluateExperiment(experiment));
  const url = URL.createObjectURL(new Blob([report], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'adtis-ficha-de-experimento.txt';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  feedback.textContent = 'Ficha preparada para download.';
});
