export const evidenceByStage = {
  '1': {
    heading: 'Princípios observados',
    checks: [
      'A fonte que sustenta o princípio está identificada.',
      'A observação está documentada e pode ser conferida.',
      'A relação entre a observação e o problema está descrita.',
    ],
  },
  '2': {
    heading: 'Conceito formulado',
    checks: [
      'O uso pretendido e o público estão definidos.',
      'O mecanismo proposto e suas premissas estão registrados.',
      'O teste que colocará o conceito à prova está descrito.',
    ],
  },
  '3': {
    heading: 'Prova de conceito',
    checks: [
      'O protocolo descreve como a medição foi feita.',
      'As condições do teste e a amostra estão registradas.',
      'Os resultados e as limitações estão documentados.',
    ],
  },
};

export function measure(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export function evaluateExperiment({ stage, title, hypothesis, procedure, metric, direction, target, observed, reference, checks }) {
  const criterion = evidenceByStage[stage];
  if (!criterion || !title || !hypothesis || !procedure || !metric || !['at-least', 'at-most'].includes(direction) || target === null) {
    return { decision: 'Definir o teste', reason: 'Preencha o nome, a hipótese, o procedimento, o indicador e a meta.' };
  }
  if (observed === null) {
    return { decision: 'Executar o teste', reason: 'Registre o valor observado na mesma unidade da meta.' };
  }
  if (!reference.trim() || !criterion.checks.every((_, index) => checks.includes(String(index)))) {
    return { decision: 'Completar as evidências', reason: 'Registre a referência do resultado e confira os itens de evidência da etapa.' };
  }
  const reached = direction === 'at-least' ? observed >= target : observed <= target;
  return reached
    ? { decision: 'Submeter à revisão', reason: 'A medição atingiu a meta registrada. Encaminhe a evidência para revisão no acompanhamento.' }
    : { decision: 'Ajustar e repetir', reason: 'A medição ficou fora da meta. Registre o que foi aprendido e revise a hipótese ou o desenho do teste.' };
}

const format = new Intl.NumberFormat('pt-BR', { maximumSignificantDigits: 16 });

export function comparison({ baseline, observed, unit }) {
  if (baseline === null || observed === null) return '';
  const difference = observed - baseline;
  if (!Number.isFinite(difference)) return '';
  const change = difference > 0 ? '+' + format.format(difference) : format.format(difference);
  return 'Variação em relação à linha de base: ' + [change, unit].filter(Boolean).join(' ') + '.';
}

export function experimentReport(experiment, result) {
  const { stage, title, hypothesis, procedure, metric, unit, baseline, target, observed, direction, reference, checks, learning } = experiment;
  const criterion = evidenceByStage[stage];
  const measurement = value => value === null ? 'Pendente' : [format.format(value), unit].filter(Boolean).join(' ');
  return [
    'Ficha de experimento de inovação · ADTIS',
    '',
    'Experimento: ' + title,
    'Evidência a produzir: TRL ' + stage + ' · ' + criterion.heading,
    'Hipótese: ' + hypothesis,
    'Procedimento: ' + procedure,
    'Indicador: ' + metric,
    'Linha de base: ' + measurement(baseline),
    'Meta: ' + (direction === 'at-least' ? 'pelo menos ' : 'no máximo ') + measurement(target),
    'Resultado observado: ' + measurement(observed),
    comparison(experiment),
    'Referência da evidência: ' + (reference || 'Pendente'),
    '',
    'Checklist de evidências',
    ...criterion.checks.map((description, index) => (checks.includes(String(index)) ? '[x] ' : '[ ] ') + description),
    '',
    'Aprendizado: ' + (learning || 'Pendente'),
    'Próximo passo sugerido: ' + result.decision,
    result.reason,
    '',
    'Ficha de trabalho para revisão. A classificação oficial TRL e a nota DISEC seguem o fluxo de avaliação do ADTIS.',
    '',
  ].join('\n');
}
