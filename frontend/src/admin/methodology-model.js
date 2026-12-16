import { validateMethod } from '../../../shared/disec-method.mjs';

export const pillars = {
  maturity: 'Maturidade',
  alignment: 'Alinhamento ao DISEC',
  readiness: 'Prontidão',
};

export const routes = ['Converter', 'Desenvolver', 'Conectar', 'Nutrir'];

export function prepareMethod(config) {
  const method = structuredClone(config);
  // Pesos dos pilares são configuráveis (Meta 4): só precisam somar 100%.
  const pillarTotal = Object.keys(pillars).reduce((sum, key) => sum + method.weights?.[key], 0);
  if (!Object.keys(pillars).every(key => Number.isFinite(method.weights?.[key]) && method.weights[key] >= 0 && method.weights[key] <= 100) || Math.abs(pillarTotal - 100) >= 1e-8) {
    throw Error('Os pesos de Maturidade, Alinhamento e Prontidão devem somar 100%.');
  }
  for (const pillar of ['maturity', 'alignment']) {
    const cutoff = method.thresholds?.[pillar];
    if (!Number.isFinite(cutoff) || cutoff < 0 || cutoff > 100) {
      throw Error('Os cortes devem estar entre 0 e 100.');
    }
  }
  if (!method.name.trim()) throw Error('Informe o nome da metodologia.');
  if (!routes.every(route => method.routes[route]?.trim())) throw Error('Descreva os quatro encaminhamentos.');
  if (method.criteria.length > 100) throw Error('Use até 100 critérios.');
  const ids = new Set();
  for (const criterion of method.criteria) {
    if (!/^[a-z][a-z0-9_-]{0,59}$/.test(criterion.id) || ids.has(criterion.id)) {
      throw Error('Identificador de critério inválido ou repetido.');
    }
    if (!criterion.name.trim()) throw Error('Informe o nome de todos os critérios.');
    ids.add(criterion.id);
    if (criterion.questions !== undefined) {
      const qs=criterion.questions;
      if (!Array.isArray(qs)||qs.length>20||qs.some(q=>!q||typeof q.id!=='string'||!/^[a-z][a-z0-9_-]{0,59}$/.test(q.id)||typeof q.text!=='string'||!q.text.trim()||q.text.length>500||typeof q.required!=='boolean')||new Set(qs.map(q=>q.id)).size!==qs.length) throw Error('Revise as perguntas manuais do critério.');
    }
  }
  for (const [pillar, label] of Object.entries(pillars)) {
    const criteria = method.criteria.filter(criterion => criterion.pillar === pillar);
    const total = criteria.reduce((sum, criterion) => sum + criterion.weight, 0);
    if (!criteria.length || !criteria.every(criterion => Number.isFinite(criterion.weight) && criterion.weight >= 0.01 && criterion.weight <= 100)
      || Math.abs(total - 100) >= 1e-8) {
      throw Error('Os pesos internos de ' + label + ' devem somar 100%.');
    }
  }
  return validateMethod(method);
}

export function diffMethod(base, proposal) {
  const changes = [];
  const describe = (field, before, after) => {
    if (before !== after) changes.push({ field, before: String(before), after: String(after) });
  };
  const required = value => value ? 'Obrigatório' : 'Opcional';
  describe('Nome', base.name, proposal.name);
  for(const [key,title] of [['minCoverage','Cobertura mínima'],['reviewBand','Zona de revisão'],['validityMonths','Validade em meses'],['decisionPolicy','Requisitos de decisão'],['calibration','Calibração']])describe(title,JSON.stringify(base[key]??null),JSON.stringify(proposal[key]??null));
  for (const key of ['maturity', 'alignment']) {
    describe('Corte de ' + pillars[key], base.thresholds[key], proposal.thresholds[key]);
  }
  for (const key of Object.keys(pillars)) {
    describe('Peso de ' + pillars[key], (base.weights?.[key] ?? '—') + '%', (proposal.weights?.[key] ?? '—') + '%');
  }
  describe('Evidência obrigatória acima da nota', base.evidenceAboveScore ?? '—', proposal.evidenceAboveScore ?? '—');
  describe('Triagem de mesa (N1)', (base.phases?.desk || []).join(', '), (proposal.phases?.desk || []).join(', '));
  for (const route of routes) describe('Trilha ' + route, base.routes[route], proposal.routes[route]);
  const after = new Map(proposal.criteria.map(criterion => [criterion.id, criterion]));
  const beforeIds = new Set();
  for (const before of base.criteria) {
    beforeIds.add(before.id);
    const current = after.get(before.id);
    if (!current) {
      describe('Remoção de critério', before.name, 'Removido');
      continue;
    }
    describe('Nome do critério ' + before.id, before.name, current.name);
    describe('Peso de ' + current.name, before.weight + '%', current.weight + '%');
    describe('Obrigatoriedade de ' + current.name, required(before.required), required(current.required));
    describe('Orientação de ' + current.name, before.guidance, current.guidance);
    describe('Pergunta guia de ' + current.name, before.question ?? '', current.question ?? '');
    describe('Código de ' + current.name, before.code ?? '', current.code ?? '');
    describe('Âncoras de ' + current.name, JSON.stringify(before.anchors??{}), JSON.stringify(current.anchors??{}));
    describe('Pergunta-chave de ' + current.name, JSON.stringify(before.keyQuestion??null), JSON.stringify(current.keyQuestion??null));
    const questions = c => (c.questions || []).map(q=>q.id+' · '+q.text+(q.required?' (obrigatória)':' (opcional)')).join('\n');
    describe('Perguntas de ' + current.name, questions(before), questions(current));
  }
  for (const criterion of proposal.criteria) {
    if (!beforeIds.has(criterion.id)) {
      describe('Novo critério em ' + pillars[criterion.pillar], 'Ausente',
        criterion.name + ' · ' + criterion.weight + '% · ' + required(criterion.required));
    }
  }
  return changes;
}
