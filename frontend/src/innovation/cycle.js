import { evaluateExperiment, experimentReport } from './experiment.js';

export const cyclePrefix = '[Experimento TRL] ';

export function buildCycleActivity({ experiment, gap, origin, planId, assignedTo, due }) {
  const decision = evaluateExperiment(experiment);
  if (decision.decision === 'Definir o teste') throw Error(decision.reason);
  if (!gap.trim()) throw Error('Descreva a lacuna que o experimento deve investigar.');
  if (!planId || !assignedTo) throw Error('Selecione o plano e o responsável pela atividade.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(due)) throw Error('Informe a data de entrega.');
  const date = new Date(due + 'T00:00:00Z');
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== due) {
    throw Error('Informe uma data de entrega válida.');
  }
  const dueAt = new Date(due + 'T23:59:59-03:00').toISOString();
  const description = [
    'Lacuna investigada: ' + gap.trim(),
    'Prazo local: ' + due,
    origin ? 'Referência da avaliação: ' + origin : 'Referência da avaliação: sem critério vinculado',
    '',
    experimentReport(experiment, decision),
  ].join('\n');
  if (description.length > 2000) {
    throw Error('A atividade aceita até 2.000 caracteres de descrição. Resuma o texto ou baixe a ficha completa antes de registrar.');
  }
  return {
    planId,
    due,
    body: {
      title: cyclePrefix + experiment.title,
      description,
      assignedTo,
      dueAt,
      visibility: 'INTERNAL',
      requiresEvidence: true,
    },
  };
}
