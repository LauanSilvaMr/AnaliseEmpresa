import { comparison, evaluateExperiment, evidenceByStage, experimentReport, measure } from './experiment.js';
import { buildCycleActivity } from './cycle.js';

let cycle = null;
let attempt = null;
let saving = false;
let registered = false;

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

function setOptions(select, items) {
  select.replaceChildren(...items.map(({ id, name }) => {
    const option = document.createElement('option');
    option.value = id;
    option.textContent = name;
    return option;
  }));
}

function renderCycle(form) {
  const panel = form.querySelector('[data-innovation-context]');
  const start = form.querySelector('[data-save-cycle]');
  const back = form.querySelector('[data-return-cycle]');
  panel.hidden = !cycle;
  start.hidden = !cycle;
  start.disabled = saving || registered;
  back.hidden = !cycle;
  if (!cycle || panel.dataset.opened === cycle.key) return;
  panel.dataset.opened = cycle.key;
  panel.querySelector('[data-innovation-company]').textContent = cycle.company
    + (cycle.preview ? ' · registro local da prévia' : ' · atividade interna');
  setOptions(form.elements.cycleCriterion, [
    { id: '', name: 'Lacuna sem critério vinculado' },
    ...(cycle.evaluation?.criteria || []),
  ]);
  setOptions(form.elements.cyclePlan, cycle.plans.map(({ id, title }) => ({ id, name: title })));
  setOptions(form.elements.cycleOwner, cycle.people);
}

window.adtisOpenInnovationLab = context => {
  const form = document.getElementById('adtis-experiment');
  const menu = document.querySelector('[data-adtis-view="laboratorio"]');
  if (!form || !menu || menu.hidden) throw Error('Seu perfil não possui acesso ao Laboratório.');
  if (saving) throw Error('Aguarde o registro em andamento no Laboratório.');
  if (!registered && (form.elements.title.value.trim() || form.elements.hypothesis.value.trim())
    && !window.confirm('Abrir uma nova ficha e descartar o rascunho atual?')) return;
  cycle = { ...context, key: crypto.randomUUID() };
  attempt = null;
  registered = false;
  form.reset();
  window.adtisMostrarPainel('laboratorio', true);
  renderCycle(form);
  form.elements.cycleGap.focus();
};

document.addEventListener('click', async event => {
  const button = event.target.closest('[data-save-cycle], [data-return-cycle]');
  if (!button || !cycle || saving) return;
  if (button.hasAttribute('data-return-cycle')) {
    cycle.returnToPortfolio();
    window.adtisMostrarPainel('acompanhamento', true);
    return;
  }
  if (registered) return;
  const form = button.form;
  if (!form.reportValidity()) return;
  const feedback = form.querySelector('[data-experiment-feedback]');
  try {
    const criterion = cycle.evaluation?.criteria.find(item => item.id === form.elements.cycleCriterion.value);
    const payload = buildCycleActivity({
      experiment: readExperiment(form),
      gap: form.elements.cycleGap.value,
      origin: criterion ? [cycle.evaluation.version, criterion.name].filter(Boolean).join(' · ') : '',
      planId: form.elements.cyclePlan.value,
      assignedTo: form.elements.cycleOwner.value,
      due: form.elements.cycleDue.value,
    });
    const fingerprint = JSON.stringify(payload);
    if (!attempt || attempt.fingerprint !== fingerprint) attempt = { fingerprint, payload };
    saving = true;
    button.disabled = true;
    form.inert = true;
    feedback.textContent = 'Registrando experimento…';
    await cycle.save(attempt.payload);
    registered = true;
    feedback.textContent = cycle.preview
      ? 'Experimento registrado na prévia desta empresa.'
      : 'Atividade registrada. Abra o Ciclo de evidência para anexar resultados e revisar.';
  } catch (error) {
    feedback.textContent = error.message;
  } finally {
    saving = false;
    button.disabled = registered;
    form.inert = false;
  }
});

function initializeForm() {
  const form = document.getElementById('adtis-experiment');
  if (!form) return;
  renderCycle(form);
  if (form.querySelector('[name=evidence]')) return;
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
  registered = false;
  attempt = null;
  queueMicrotask(() => {
    delete form.querySelector('[data-innovation-context]').dataset.opened;
    renderCycle(form);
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
