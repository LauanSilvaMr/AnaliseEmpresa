import { reviewMethodImpact } from './methodology-impact.js';
import { createPortfolioImpactPanel } from './portfolio-impact.js';
import { diffMethod, pillars, prepareMethod, routes } from './methodology-model.js';
import { criterionPoints, isMeta4, verticalChoices, verticalFits } from '../../../shared/disec-method.mjs';

// Sugestões de investigação; só integram uma versão após revisão e ativação.
const suggestedQuestions = {
  "technology": [
    "Existe protótipo funcional?",
    "Existem testes técnicos documentados?",
    "A solução foi validada em ambiente relevante?",
    "Qual é o TRL declarado e quais evidências o sustentam?"
  ],
  "traction": [
    "A empresa possui clientes ativos?",
    "Existem receitas ou contratos comprovados?",
    "Existem pilotos ou provas de conceito realizados?"
  ],
  "team": [
    "A equipe possui competências técnicas compatíveis?",
    "Existem profissionais dedicados ao projeto?",
    "Há capacidade de execução demonstrada?"
  ],
  "regulatory": [
    "Quais exigências regulatórias se aplicam?",
    "Há estratégia de regularização?",
    "Quais evidências sustentam a titularidade ou os direitos de uso?"
  ],
  "capital": [
    "Há recursos para sustentar as operações?",
    "Existe planejamento financeiro?",
    "Há capacidade de financiar um piloto?"
  ],
  "vertical": [
    "Qual vertical principal se aplica e por quê?",
    "Há verticais secundárias?",
    "O enquadramento é direto, complementar ou adjacente?"
  ],
  "anchor": [
    "Existe complementaridade com a instituição âncora?",
    "Há possibilidade de cooperação científica ou tecnológica?",
    "Quais oportunidades concretas foram identificadas?"
  ],
  "sus": [
    "Qual problema do SUS a solução enfrenta?",
    "Há potencial de ampliar acesso ou reduzir custos?",
    "Quais evidências sustentam o impacto declarado?"
  ],
  "persona": [
    "Quem utiliza a solução?",
    "Quem decide a aquisição?",
    "Qual necessidade da persona estratégica é atendida?"
  ],
  "territory": [
    "Onde a empresa atua?",
    "Há interesse em atuar no território estratégico do DISEC?",
    "Qual contribuição local pode ser demonstrada?"
  ],
  "intention": [
    "O interesse no DISEC foi confirmado em entrevista?",
    "Há interesse em parceria ou piloto?",
    "Qual oportunidade a empresa busca?"
  ],
  "availability": [
    "Há disponibilidade para reuniões?",
    "Quais restrições de prazo existem?",
    "Quando seria possível iniciar a cooperação?"
  ],
  "decision": [
    "Quem possui autoridade para negociar?",
    "O decisor participou da entrevista?",
    "Quais aprovações adicionais são necessárias?"
  ]
};
const numberFormat = new Intl.NumberFormat('pt-BR', { maximumSignificantDigits: 16 });

function node(tag, text, className) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = String(text);
  if (className) element.className = className;
  return element;
}

function action(name, listener) {
  const button = node('button', name, 'secondary');
  button.type = 'button';
  button.addEventListener('click', listener);
  return button;
}

function label(text, input) {
  const wrapper = node('label', text);
  input.setAttribute('aria-label', text);
  wrapper.append(input);
  return wrapper;
}

function control(value, options = {}) {
  const input = node(options.tag || 'input');
  for (const [key, setting] of Object.entries(options)) {
    if (key !== 'tag') input[key] = setting;
  }
  if (input.type === 'checkbox') input.checked = value;
  else input.value = Number.isNaN(value) ? '' : value ?? '';
  return input;
}

function choices(items, value) {
  const select = node('select');
  for (const [id, description] of items) {
    const option = node('option', description);
    option.value = id;
    select.append(option);
  }
  select.value = String(value);
  return select;
}

function section(title) {
  const element = node('section', undefined, 'method-editor-section');
  element.append(node('h3', title));
  return element;
}

function comparisonTable(headers) {
  const table = node('table');
  const headerRow = table.createTHead().insertRow();
  for (const text of headers) {
    const th = node('th', text);
    th.scope = 'col';
    headerRow.append(th);
  }
  const body = table.createTBody();
  const container = node('div', undefined, 'method-editor-table');
  container.append(table);
  return { container, add: cells => {
    const row = body.insertRow();
    for (const cell of cells) row.insertCell().textContent = cell;
  } };
}

function saveFile(proposal) {
  const blob = new Blob([JSON.stringify(proposal, null, 2) + '\n'], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = node('a');
  link.href = url;
  link.download = 'adtis-proposta-disec.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function renderMethodologyEditor({ root, initial, versions = [], editable, simulate, simulatePortfolio, activate, setBusy = () => {} }) {
  // Só a metodologia Meta 4 serve de base: uma versão ativa anterior (escala 0 a 5) não é editável.
  const current = versions[0];
  const base = current && isMeta4(current.config) ? current.config : initial;
  if (!base) {
    root.append(node('p', 'Nenhuma metodologia disponível.'));
    return;
  }
  const baseVersion = current?.version ?? 0;
  const baseLabel = current && isMeta4(current.config) ? 'Versão ativa ' + baseVersion : current ? 'Metodologia Meta 4 (a versão ativa ' + baseVersion + ' usa a métrica anterior)' : 'Configuração inicial';
  const draft = structuredClone(base);
  let choice = 'draft';
  let review = null;
  let saving = false;
  let simulationRun = 0;
  const view = node('div', undefined, 'method-editor');
  const editor = node('div');
  const status = node('p', undefined, 'method-editor-status');
  status.setAttribute('role', 'status');
  const preview = !activate && editable;
  const selector = choices([
    ['draft', editable ? 'Minha proposta' : baseLabel],
    ...versions.map(version => [version.version, 'Versão ' + version.version + (version.version === baseVersion ? ' · ativa' : '')]),
  ], choice);
  const summary = node('p', preview
    ? 'A proposta usa a configuração inicial do ADTIS e pode ser baixada com a justificativa. A ativação institucional acontece no sistema conectado.'
    : baseLabel + '. Cada ativação cria uma nova versão. As avaliações existentes mantêm a metodologia usada.');
  view.append(summary, label('Exibir metodologia', selector), status, editor);
  root.append(view);

  const analysis = section('Revisão da proposta');
  const diff = node('div');
  const reason = control('', { tag: 'textarea', required: true, minLength: 10, maxLength: 2000 });
  const feedback = node('p', undefined, 'method-editor-status');
  feedback.setAttribute('role', 'status');
  const password = activate ? control('', { type: 'password', required: true, maxLength: 1024, autocomplete: 'current-password' }) : null;
  const publish = node('button', activate ? 'Ativar nova versão' : 'Baixar proposta');
  publish.type = 'submit';
  publish.disabled = true;
  const download = activate ? action('Baixar proposta para análise em lote', exportProposal) : null;
  const reviewForm = node('form');
  reviewForm.append(label('Justificativa (mínimo 10 caracteres)', reason));
  if (password) reviewForm.append(label('Confirme sua senha', password));
  reviewForm.append(publish);
  if (download) reviewForm.append(download);
  analysis.append(
    node('p', 'Descreva o motivo da mudança, a evidência considerada e o efeito esperado na avaliação.'),
    diff, action('Revisar proposta', inspect), reviewForm, feedback,
  );

  const simulation = section('Análise de impacto nos cortes');
  const simulationOutput = node('div');
  simulationOutput.setAttribute('aria-live', 'polite');
  if (simulate) {
    const form = node('form');
    const fields = node('div', undefined, 'field-grid');
    const inputs = Object.fromEntries(Object.entries(pillars).map(([key, title]) =>
      [key, control('', { type: 'number', required: true, min: '0', max: '100', step: 'any' })]));
    for (const [key, title] of Object.entries(pillars)) fields.append(label(title + ' (0 a 100)', inputs[key]));
    const submit = node('button', 'Comparar trilhas');
    submit.type = 'submit';
    form.append(fields, submit);
    form.addEventListener('input', clearSimulation);
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const run = ++simulationRun;
      simulationOutput.textContent = 'Calculando comparação…';
      try {
        const notes = Object.fromEntries(Object.entries(inputs).map(([key, input]) => [key, input.valueAsNumber]));
        const proposal = choice === 'draft' && editable ? prepareMethod(draft) : selectedConfig();
        const [baseline, scenario] = await Promise.all([simulate(base, notes), simulate(proposal, notes)]);
        if (run !== simulationRun) return;
        const table = comparisonTable(['Cenário', 'Nota final', 'Trilha', 'Encaminhamento']);
        for (const [title, result] of [[baseLabel, baseline], [choice === 'draft' && editable ? 'Proposta' : selectedLabel(), scenario]]) {
          table.add([title, numberFormat.format(result.final), result.status, result.route]);
        }
        simulationOutput.replaceChildren(
          node('p', baseline.status === scenario.status ? 'Neste cenário, a trilha permanece a mesma.' : 'Neste cenário, a trilha muda de ' + baseline.status + ' para ' + scenario.status + '.'),
          table.container,
          node('p', scenario.explanation),
        );
      } catch (error) {
        if (run === simulationRun) simulationOutput.textContent = error.message;
      }
    });
    simulation.append(
      node('p', 'Use as mesmas notas dos três pilares para comparar as trilhas. Como as notas já estão consolidadas, a simulação mede o efeito dos cortes sobre este cenário.'),
      form, simulationOutput,
    );
  }

  const portfolio = simulatePortfolio && baseVersion ? createPortfolioImpactPanel({node,label,section,comparisonTable,versions,baseVersion,simulate:simulatePortfolio,getProposal:()=>choice==='draft'&&editable?prepareMethod(draft):selectedConfig()}) : null;

  function selectedVersion() {
    return versions.find(version => String(version.version) === choice);
  }

  function selectedConfig() {
    return selectedVersion()?.config ?? draft;
  }

  function selectedLabel() {
    return selectedVersion() ? 'Versão ' + selectedVersion().version : baseLabel;
  }

  function clearSimulation() {
    simulationRun++;
    simulationOutput.replaceChildren();
    portfolio?.clear();
  }

  function markChanged() {
    review = null;
    publish.disabled = true;
    if (download) download.disabled = true;
    feedback.textContent = '';
    diff.textContent = 'Revise a proposta para ver o que mudou.';
    clearSimulation();
  }

  function inspect() {
    feedback.textContent = '';
    try {
      const config = prepareMethod(draft);
      const changes = diffMethod(base, config);
      const impact = reviewMethodImpact(base, config);
      if (!changes.length && !impact.categories.length && (baseVersion || preview)) {
        diff.textContent = 'A proposta ainda está igual à configuração de referência.';
        return;
      }
      const table = comparisonTable(['Alteração', 'Referência', 'Proposta']);
      for (const change of changes) table.add([change.field, change.before, change.after]);
      diff.replaceChildren(node('p', changes.length || impact.categories.length
        ? changes.length + ' alteração(ões) detalhada(s) · ' + impact.categories.length + ' categoria(s) de impacto.'
        : 'A primeira versão usará a configuração inicial.'));
      if (changes.length) diff.append(table.container);
      const impactLabels = {CALCULATION:'Cálculo e composição dos pilares',CUTOFFS:'Cortes das trilhas',EVIDENCE_SEMANTICS:'Interpretação das evidências',RANKING_ORDER:'Ordem de abordagem',DISPLAY:'Precisão de exibição',ROUTING:'Encaminhamentos',METADATA:'Identificação da metodologia'};
      if (impact.categories.length) diff.append(node('p', 'Impactos identificados: ' + impact.categories.map(key => impactLabels[key]).join(' · ')));
      if (impact.affectedCriteria.length) diff.append(node('p', 'Critérios afetados: ' + impact.affectedCriteria.join(', ')));
      if (impact.cohortMode === 'CUTOFF_ONLY_PARTIAL') diff.append(node('p', 'A simulação com notas publicadas só pode comparar cortes; o novo cálculo exige recálculo histórico.'));
      if (impact.requiresEvidenceReview) diff.append(node('p', 'Revalide a interpretação das evidências históricas antes de usar a proposta como referência. A comparação numérica não comprova equivalência metodológica.'));
      review = { config, changes, impact };
      publish.disabled = false;
      if (download) download.disabled = false;
    } catch (error) {
      diff.textContent = error.message;
      review = null;
      publish.disabled = true;
      if (download) download.disabled = true;
    }
  }

  function bind(input, update) {
    input.addEventListener('input', () => {
      update(input);
      markChanged();
    });
    return input;
  }

  function draw(keepOpen = null) {
    const historical = selectedVersion();
    const config = selectedConfig();
    const readonly = !editable || choice !== 'draft';
    const heading = section(readonly ? 'Configuração consultada' : 'Edição manual');
    if (historical) {
      const date = historical.created_at ? new Date(historical.created_at).toLocaleString('pt-BR', { timeZone: 'America/Fortaleza' }) : '';
      heading.append(node('p', [selectedLabel(), date].filter(Boolean).join(' · ')));
      heading.append(node('p', historical.reason || 'Justificativa indisponível.'));
    }
    const summary = node('div', undefined, 'field-grid');
    summary.append(label('Nome da metodologia', bind(control(config.name, { disabled: readonly, maxLength: 120 }), input => config.name = input.value)));
    for (const key of ['maturity', 'alignment']) {
      summary.append(label('Corte de ' + pillars[key], bind(control(config.thresholds[key], {
        disabled: readonly, type: 'number', min: '0', max: '100', step: 'any',
      }), input => config.thresholds[key] = input.valueAsNumber)));
    }
    const meta4 = isMeta4(config);
    if (meta4) {
      for (const key of Object.keys(pillars)) {
        summary.append(label('Peso de ' + pillars[key] + ' na nota final (%)', bind(control(config.weights[key], {
          disabled: readonly, type: 'number', min: '0', max: '100', step: 'any',
        }), input => config.weights[key] = input.valueAsNumber)));
      }
      summary.append(label('Evidência obrigatória acima da nota', bind(control(config.evidenceAboveScore, {
        disabled: readonly, type: 'number', min: String(config.scaleMin), max: String(config.scaleMax), step: '1',
      }), input => config.evidenceAboveScore = input.valueAsNumber)));
    }
    heading.append(summary, node('p', meta4
      ? 'Escala de ' + config.scaleMin + ' a ' + config.scaleMax + ' · normalizada = (nota − ' + config.scaleMin + ') / ' + (config.scaleMax - config.scaleMin) + ' · critério em branco fica fora da conta · trilha pelo quadrante (cortes acima) · a Prontidão só ordena. Os pesos dos pilares devem somar 100%.'
      : 'Versão anterior à Meta 4 (escala 0 a 5): somente consulta. Ela não é usada em avaliações novas.'));
    editor.replaceChildren(heading);
    if (!readonly) heading.append(action('Adicionar sugestões de perguntas DISEC', () => {
      for (const criterion of draft.criteria) {
        if (criterion.questions !== undefined) continue;
        const suggestions = suggestedQuestions[criterion.id];
        if (suggestions) criterion.questions = suggestions.map((text,i)=>({id:'q'+(i+1),text,required:false}));
      }
      markChanged(); draw(keepOpen);
    }));
    heading.append(node('p','Perguntas orientam a triagem de mesa (N1) e a entrevista (N2). A nota de 1 a 5 é atribuída pelo analista, com evidência quando passa do limite. Sugestões exigem revisão institucional.'));
    for (const [key, title] of Object.entries(pillars)) {
      const group = node('details', undefined, 'method-editor-section');
      group.open = keepOpen === key;
      const criteria = config.criteria.filter(criterion => criterion.pillar === key);
      const total = node('span');
      const updateTotal = () => {
        const value = criteria.reduce((sum, criterion) => sum + criterion.weight, 0);
        total.textContent = Number.isFinite(value) ? ' · peso interno total ' + numberFormat.format(value) + '%' : ' · peso a preencher';
      };
      const heading = node('summary', title);
      heading.append(total);
      updateTotal();
      group.append(heading);
      for (const criterion of criteria) {
        const row = node('div', undefined, 'item field-grid');
        const name = bind(control(criterion.name, { disabled: readonly, maxLength: 120 }), input => criterion.name = input.value);
        const weight = bind(control(criterion.weight, { disabled: readonly, type: 'number', min: '0.01', max: '100', step: 'any' }), input => {
          criterion.weight = input.valueAsNumber;
          updateTotal();
        });
        const guidance = bind(control(criterion.guidance, { disabled: readonly, tag: 'textarea', maxLength: 2000 }), input => criterion.guidance = input.value);
        const required = bind(control(criterion.required, { disabled: readonly, type: 'checkbox' }), input => criterion.required = input.checked);
        row.append(label('Critério' + (criterion.code ? ' ' + criterion.code : ''), name), label('Peso no pilar (%)' + (meta4 && Number.isFinite(criterion.weight) ? ' · ' + numberFormat.format(criterionPoints(config, criterion)) + ' pts' : ''), weight), label('Orientação para evidência', guidance), label('Obrigatório para concluir', required));
        if (meta4) {
          const code = bind(control(criterion.code, { disabled: readonly, maxLength: 8 }), input => criterion.code = input.value);
          const question = bind(control(criterion.question, { disabled: readonly, tag: 'textarea', maxLength: 500 }), input => criterion.question = input.value);
          const phase = choices([['desk', 'Triagem de mesa (N1)'], ['interview', 'Entrevista (N2)']], config.phases.desk.includes(criterion.id) ? 'desk' : 'interview');
          phase.disabled = readonly || criterion.id === 'vertical';
          bind(phase, input => {
            config.phases.desk = config.phases.desk.filter(id => id !== criterion.id);
            config.phases.interview = config.phases.interview.filter(id => id !== criterion.id);
            config.phases[input.value].push(criterion.id);
          });
          row.append(label('Código', code), label('Pergunta guia', question), label('Etapa', phase));
        }
        if (!readonly && criteria.length > 1) row.append(action('Remover critério', () => {
          draft.criteria = draft.criteria.filter(item => item.id !== criterion.id);
          if (draft.phases) for (const p of ['desk', 'interview']) draft.phases[p] = draft.phases[p].filter(id => id !== criterion.id);
          markChanged();
          draw(key);
        }));
        const questions = node('div', undefined, 'method-question-bank');
        questions.append(node('h4','Perguntas manuais · '+criterion.name));
        for (const question of criterion.questions || []) {
          const entry=node('div',undefined,'method-question');
          entry.append(label('Pergunta',bind(control(question.text,{tag:'textarea',disabled:readonly,maxLength:500}),input=>question.text=input.value)),label('Resposta obrigatória',bind(control(question.required,{type:'checkbox',disabled:readonly}),input=>question.required=input.checked)));
          if(!readonly) entry.append(action('Remover pergunta',()=>{criterion.questions=criterion.questions.filter(q=>q.id!==question.id);markChanged();draw(key);}));
          questions.append(entry);
        }
        if(!readonly && (criterion.questions||[]).length<20) questions.append(action('Adicionar pergunta manual',()=>{criterion.questions??=[];criterion.questions.push({id:'q_'+crypto.randomUUID(),text:'',required:false});markChanged();draw(key);}));
        if(readonly && !criterion.questions?.length) questions.append(node('p','Esta versão não contém perguntas cadastradas.'));
        group.append(row,questions);
      }
      if (!readonly && config.criteria.length < 100) group.append(action('Adicionar critério', () => {
        let index = 1;
        while (config.criteria.some(criterion => criterion.id === key + '_' + index)) index++;
        draft.criteria.push({ id: key + '_' + index, code: key[0].toUpperCase() + 'X' + index, pillar: key, name: '', weight: 0.01, guidance: '', question: '', anchors: {}, required: false });
        draft.phases?.interview.push(key + '_' + index);
        markChanged();
        draw(key);
        editor.querySelectorAll('details[open] input[aria-label="Critério"]')[criteria.length]?.focus();
      }));
      editor.append(group);
    }
    if (meta4) {
      const ruler = section('Régua do B1 · vertical principal e encaixe sugerem a nota');
      const table = comparisonTable(['Nota', 'Enquadramento', 'Verticais', 'Encaixe']);
      const vname = id => verticalChoices.find(([v]) => v === id)?.[0] ?? id;
      const fname = id => verticalFits.find(([v]) => v === id)?.[1] ?? id;
      for (const rule of config.b1Ruler) table.add([String(rule.score), rule.label, rule.verticals.map(vname).join(', '), rule.fits.map(fname).join(', ')]);
      ruler.append(table.container, node('p', 'Sem regra para o enquadramento (ex.: V1), o analista dá a nota do B1. A primeira regra que casa vale.'));
      editor.append(ruler);
    }
    const tracks = section('Orientação das trilhas');
    const grid = node('div', undefined, 'field-grid');
    for (const route of routes) {
      grid.append(label(route, bind(control(config.routes[route], { tag: 'textarea', disabled: readonly, maxLength: 1000 }), input => config.routes[route] = input.value)));
    }
    tracks.append(grid);
    editor.append(tracks);
    if (simulate) editor.append(simulation);
    if (portfolio) editor.append(portfolio.panel);
    if (!readonly) editor.append(analysis);
  }

  selector.addEventListener('change', () => {
    if (password) password.value = '';
    choice = selector.value;
    clearSimulation();
    draw();
  });
  function exportProposal() {
    if (!review || saving) return;
    const justification = reason.value.trim();
    if (justification.length < 10) {
      feedback.textContent = 'Escreva uma justificativa com pelo menos 10 caracteres.';
      reason.focus();
      return;
    }
    saveFile({ baseVersion, reference: baseLabel, baseline: base, justification, ...review });
    feedback.textContent = 'Proposta preparada para download.';
  }

  reviewForm.addEventListener('submit', async event => {
    event.preventDefault();
    if (!review || saving) return;
    const justification = reason.value.trim();
    if (justification.length < 10) {
      feedback.textContent = 'Escreva uma justificativa com pelo menos 10 caracteres.';
      return;
    }
    if (!activate) {
      exportProposal();
      return;
    }
    saving = true;
    setBusy(true);
    publish.disabled = true;
    selector.disabled = true;
    editor.inert = true;
    status.textContent = 'Ativando nova versão…';
    try {
      await activate({ config: review.config, baseVersion, reason: justification, password: password.value });
    } catch (error) {
      status.textContent = error.status === 409
        ? 'A versão de referência mudou. Copie os ajustes e a justificativa antes de recarregar para revisar a nova base.'
        : error.message;
    } finally {
      password.value = '';
      saving = false;
      setBusy(false);
      selector.disabled = false;
      editor.inert = false;
      publish.disabled = !review;
    }
  });
  markChanged();
  draw();
}
