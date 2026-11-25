import { cyclePrefix } from './cycle.js';

const idempotency = new WeakMap();

function permitted(selected) {
  const session = window.adtisApiReal?.getSession();
  return session?.activeContext?.type === 'INTERNAL' && session.capabilities?.some(capability =>
    capability.context === 'INTERNAL' && capability.action === 'workflow.manage'
    && (capability.scope?.type === 'GLOBAL'
      || capability.scope?.type === 'STARTUP' && capability.scope.id === selected.realId));
}

function activePlans(selected) {
  return (selected.plans || []).filter(plan => selected._real ? plan.serverState === 'ACTIVE' : !plan.archived);
}

function assignedPeople(selected) {
  return selected._real ? (selected._people || []) : [{ id: 'responsavel-local', name: selected.analyst || 'Analista da prévia' }];
}

function canCreate(selected) {
  return selected._real ? Boolean(permitted(selected)) : window.ADTIS_BRIDGE_STATUS === 'preview';
}

function taskCard(task, selected) {
  const evidence = Array.isArray(task.evidence) ? task.evidence.length : 0;
  const detail = task.detail || '';
  const due = /^Prazo local: (\d{4}-\d{2}-\d{2})$/m.exec(detail)?.[1] || task.due;
  const mode = selected._real
    ? '<button type="button" class="btn" data-edit-task="' + e(task.id) + '">Abrir atividade e evidências</button>'
    : '<button type="button" class="btn" data-review-cycle="' + e(task.id) + '">Registrar revisão local</button>';
  return '<article class="adtis-cycle-card"><h3>' + e(task.title.slice(cyclePrefix.length)) + '</h3>'
    + '<p>' + e([task.status, task.owner, 'Prazo ' + dt(due)].join(' · ')) + '</p>'
    + (selected._real ? '<p>' + evidence + ' arquivo(s) de evidência vinculados</p>' : '')
    + (task.cycleEvidence ? '<p><strong>Evidência analisada:</strong> ' + e(task.cycleEvidence) + '</p>' : '')
    + (task.cycleReview ? '<p><strong>Última revisão:</strong> ' + e(task.cycleReview) + '</p>' : '')
    + '<details><summary>Ver hipótese, lacuna e registro do teste</summary><p class="adtis-cycle-description">' + e(detail) + '</p></details>'
    + mode + '</article>';
}

window.adtisRenderInnovationCycle = function (selected) {
  const tasks = (selected.tasks || []).filter(task => String(task.title).startsWith(cyclePrefix));
  const canOpen = canCreate(selected);
  const description = selected._real
    ? 'Cada experimento vira uma atividade interna do plano. Anexe evidências à atividade e registre a decisão com justificativa.'
    : 'As atividades e revisões da prévia são registradas neste navegador.';
  return '<section class="panel adtis-cycle"><div class="panel-head"><div><h2>Ciclo de evidência</h2><p>' + e(description)
    + '</p></div>' + (canOpen ? '<button type="button" class="btn primary" data-start-cycle>Planejar experimento</button>' : '')
    + '</div><div class="panel-body"><p data-cycle-status role="status"></p>'
    + (tasks.length ? tasks.map(task => taskCard(task, selected)).join('')
      : '<p>Nenhum experimento vinculado a esta empresa.</p>')
    + '</div></section>';
};

function openLab(selected) {
  if (!canCreate(selected)) return;
  const options = activePlans(selected);
  const people = assignedPeople(selected);
  if (!options.length) throw Error('Crie um plano ativo nesta empresa antes de vincular um experimento.');
  if (!people.length) throw Error('Vincule um responsável à empresa antes de registrar o experimento.');
  const evaluation = lastEval(selected);
  const snapshot = evaluation
    ? { version: evaluation.version, criteria: (evaluation.criteria || []).map(({ id, name }) => ({ id, name })) }
    : null;
  const companyId = selected.id;
  const taskContext = {
    company: selected.name,
    plans: options.map(({ id, title }) => ({ id, title })),
    people: people.map(({ id, name }) => ({ id, name })),
    evaluation: snapshot,
    preview: !selected._real,
    save: async payload => {
      const record = company(companyId);
      if (!record || !canCreate(record) || !activePlans(record).some(plan => plan.id === payload.planId)
        || !assignedPeople(record).some(person => person.id === payload.body.assignedTo)) {
        throw Error('O plano, o responsável ou as permissões mudaram. Reabra o experimento pela empresa.');
      }
      if (record._real) {
        const request = window.adtisApiReal.request;
        if (!idempotency.has(payload)) idempotency.set(payload, crypto.randomUUID());
        return request('/api/workflow/plans/' + encodeURIComponent(payload.planId) + '/tasks', {
          method: 'POST', headers: { 'Idempotency-Key': idempotency.get(payload) }, body: payload.body,
        });
      }
      const { body } = payload;
      record.tasks.push({
        id: 'experiment-' + crypto.randomUUID(),
        title: body.title, detail: body.description, status: 'Pendente',
        owner: assignedPeople(record).find(person => person.id === body.assignedTo).name,
        due: payload.due,
        created: TODAY, evidence: [],
      });
      eventAdd(record, 'Experimento registrado', 'Atividade', body.title, 'Laboratório de Inovação');
      if (company()?.id === companyId) renderTab();
    },
    returnToPortfolio: () => {
      const record = company(companyId);
      if (record) openCompany(companyId, 'inovacao');
    },
  };
  if (window.parent === window || typeof window.parent.adtisOpenInnovationLab !== 'function') {
    throw Error('Abra o Acompanhamento pelo menu principal do ADTIS para usar o laboratório.');
  }
  window.parent.adtisOpenInnovationLab(taskContext);
}

function reviewLocal(selected, task) {
  if (!task || selected._real || window.ADTIS_BRIDGE_STATUS !== 'preview') return;
  const dialog = document.createElement('dialog');
  dialog.className = 'adtis-cycle-review';
  dialog.innerHTML = '<form><h2>Revisar experimento</h2><label>Decisão<select name="decision">'
    + '<option value="Em validação">Encaminhar para validação</option><option value="Em andamento">Solicitar ajustes</option>'
    + '<option value="Concluída">Concluir atividade</option></select></label>'
    + '<label>Evidência analisada<textarea name="evidence" maxlength="350"></textarea></label>'
    + '<label>Justificativa<textarea name="reason" required minlength="8" maxlength="1000"></textarea></label>'
    + '<p role="status"></p><div><button class="btn primary" type="submit">Registrar decisão</button> '
    + '<button class="btn" type="button">Voltar</button></div></form>';
  const form = dialog.querySelector('form');
  form.elements.evidence.value = task.cycleEvidence || '';
  form.querySelector('button[type=button]').onclick = () => dialog.close();
  form.onsubmit = event => {
    event.preventDefault();
    const data = new FormData(form);
    const reason = String(data.get('reason')).trim();
    if (reason.length < 8) {
      form.querySelector('[role=status]').textContent = 'Informe pelo menos 8 caracteres.';
      return;
    }
    const status = String(data.get('decision'));
    const evidence = String(data.get('evidence')).trim();
    if (status === 'Concluída' && !evidence) {
      form.querySelector('[role=status]').textContent = 'Identifique a evidência analisada para concluir a atividade.';
      return;
    }
    task.status = status;
    task.cycleReview = reason;
    task.cycleEvidence = evidence;
    eventAdd(selected, 'Revisão de experimento', 'Atividade', task.status + ' · ' + reason, 'Laboratório de Inovação');
    dialog.close();
    renderTab();
  };
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  document.body.append(dialog);
  dialog.showModal();
}

document.addEventListener('click', event => {
  const start = event.target.closest('[data-start-cycle]');
  const review = event.target.closest('[data-review-cycle]');
  if (!start && !review) return;
  const selected = company();
  if (!selected) return;
  if (review) {
    const task = selected.tasks.find(item => item.id === review.dataset.reviewCycle && String(item.title).startsWith(cyclePrefix));
    reviewLocal(selected, task);
    return;
  }
  try { openLab(selected); }
  catch (error) {
    document.querySelector('[data-cycle-status]').textContent = error.message;
  }
});
