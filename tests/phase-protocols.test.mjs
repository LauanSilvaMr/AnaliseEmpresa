import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PHASE_ORDER,
  PHASE_PRESETS,
  PHASE_PROTOCOLS,
  buildProtocolsCsv,
  elapsedBetweenProtocols,
  formatProtocolSummaryText,
  manualPhaseList,
  phaseProtocolNumber,
  protocolSpecsForFlowTransition,
  suggestPhaseForCompany,
} from '../shared/phase-protocols.mjs';
import { routeContract } from '../server/authorization.mjs';
import { internalSearchFilters } from '../server/operations-api.mjs';

test('phaseProtocolNumber formats all 11 phases and rejects invalid inputs', () => {
  for (const phase of PHASE_ORDER) {
    const num = phaseProtocolNumber(phase, 2026, 42);
    assert.match(num, new RegExp(`^ADTIS-${PHASE_PROTOCOLS[phase].code}-2026-000042$`));
  }
  assert.throws(() => phaseProtocolNumber('INEXISTENTE', 2026, 1), /inválida/i);
  assert.throws(() => phaseProtocolNumber('N1', 1999, 1), /Ano de protocolo inválido/);
  assert.throws(() => phaseProtocolNumber('N1', 2026, 0), /Sequência de protocolo inválida/);
});

test('manualPhaseList excludes TRIAGEM so the 4-filter triage gate is never bypassed', () => {
  const list = manualPhaseList();
  assert.equal(list.includes('TRIAGEM'), false);
  for (const expected of ['CADASTRO', 'DADOS', 'N1', 'AGENDA', 'N2', 'REVISAO', 'VALIDACAO', 'CONFIRMACAO', 'PUBLICACAO', 'ACOMPANHAMENTO']) {
    assert.equal(list.includes(expected), true, `missing ${expected}`);
  }
});

test('protocolSpecsForFlowTransition emits expected phase protocols without firing on drafts', () => {
  assert.deepEqual(
    protocolSpecsForFlowTransition('dados', 1, { stage: 1, analysts: ['a1'], data: {} }, { concluir: false }),
    [],
  );
  assert.deepEqual(
    protocolSpecsForFlowTransition('n1', 2, { stage: 2, analysts: ['a1'], data: {} }, { concluir: false }),
    [],
  );

  const dados = protocolSpecsForFlowTransition(
    'dados',
    1,
    { stage: 2, analysts: ['a1'], data: { dados: { campos: { cnpj: '12.345.678/0001-90', setor: 'Saúde' } } } },
    { concluir: true },
  );
  assert.equal(dados.length, 1);
  assert.equal(dados[0].phase, 'DADOS');
  assert.equal(dados[0].metadata.cnpj, '12.345.678/0001-90');

  const n1 = protocolSpecsForFlowTransition(
    'n1',
    2,
    { stage: 3, data: { n1: { avaliacao: 'ev-1', preliminar: { trilha: 'Converter', alinhamento: 80 } } } },
    { concluir: true },
  );
  assert.equal(n1.length, 1);
  assert.equal(n1[0].phase, 'N1');
  assert.equal(n1[0].metadata.route, 'Converter');

  const n1q = protocolSpecsForFlowTransition('n1q', 2, { stage: 3, data: { n1: { questionario: true, nota: 70, preliminar: { trilha: null, alinhamento: 80 } } } }, { concluir: true });
  assert.equal(n1q.length, 1, 'questionário N1 também emite o protocolo da fase');
  assert.equal(n1q[0].phase, 'N1');
  assert.deepEqual(protocolSpecsForFlowTransition('n1q', 2, { stage: 2, data: {} }, { concluir: false }), []);

  const agd = protocolSpecsForFlowTransition(
    'iniciar-n2',
    3,
    { stage: 4, data: { reuniao: { data: '2026-12-15', hora: '10:00' } } },
  );
  assert.equal(agd.length, 1);
  assert.equal(agd[0].phase, 'AGENDA');

  const n2 = protocolSpecsForFlowTransition(
    'n2',
    4,
    { stage: 5, data: { n2: { avaliacao: 'ev-1', nota: 78.5, rota: 'Converter' } } },
    { concluir: true },
  );
  assert.equal(n2.length, 1);
  assert.equal(n2[0].phase, 'N2');
  assert.equal(n2[0].metadata.score, 78.5);

  const revComVal = protocolSpecsForFlowTransition('revisao', 5, { stage: 6, data: { revisao: { analistas: ['a1'] } } }, { concluir: true });
  assert.equal(revComVal.length, 1);
  assert.equal(revComVal[0].phase, 'REVISAO');
  assert.equal(revComVal[0].metadata.validationSkipped, false);

  const revSeletiva = protocolSpecsForFlowTransition('revisao', 5, { stage: 7, data: { revisao: { analistas: ['a1'] } } }, { concluir: true });
  assert.equal(revSeletiva.length, 1);
  assert.equal(revSeletiva[0].metadata.validationSkipped, true);

  const val = protocolSpecsForFlowTransition('validacao', 6, { stage: 7, data: { validacao: { analistas: ['a2'] } } }, { concluir: true });
  assert.equal(val.length, 1);
  assert.equal(val[0].phase, 'VALIDACAO');

  const conf = protocolSpecsForFlowTransition(
    'confirmar',
    7,
    { stage: 8, data: {} },
    {},
    { evaluation: { id: 'ev-1', result: { final: 81.2, status: 'Converter' } } },
  );
  assert.deepEqual(conf.map((x) => x.phase), ['CONFIRMACAO', 'PUBLICACAO']);

  const devolv = protocolSpecsForFlowTransition('nao-publicar', 7, { stage: 6, data: {} }, { motivo: 'Falta evidência complementar' });
  assert.equal(devolv.length, 1);
  assert.equal(devolv[0].phase, 'CONFIRMACAO');
  assert.equal(devolv[0].metadata.decision, 'RETURNED_TO_VALIDATION');
});

test('routeContract enforces startup.read on GET and evaluation.triage on POST /api/startups/{id}/protocols', () => {
  const id = '12345678-1234-4234-8234-123456789abc';
  assert.deepEqual(routeContract(`GET /api/startups/${id}/protocols`), { action: 'startup.read', startupId: id });
  assert.deepEqual(routeContract(`POST /api/startups/${id}/protocols`), { action: 'evaluation.triage', startupId: id });
});

test('PHASE_PRESETS, suggestPhaseForCompany, and buildProtocolsCsv behave as expected', () => {
  for (const phase of manualPhaseList()) {
    const presets = PHASE_PRESETS[phase];
    assert.ok(Array.isArray(presets) && presets.length >= 2, `missing presets for ${phase}`);
    for (const p of presets) assert.ok(p.length >= 10, `preset too short for ${phase}`);
  }
  assert.equal(suggestPhaseForCompany('CADASTRADA', []), 'CADASTRO');
  assert.equal(suggestPhaseForCompany('CADASTRADA', ['CADASTRO']), 'DADOS');
  assert.equal(suggestPhaseForCompany('EM_TRIAGEM', ['CADASTRO', 'DADOS']), 'N1');
  assert.equal(suggestPhaseForCompany('PUBLICADA', ['CADASTRO']), 'ACOMPANHAMENTO');

  const csv = buildProtocolsCsv('Empresa "X"', [
    {
      phase: 'DADOS',
      protocol: 'ADTIS-DAD-2026-000010',
      origin: 'MANUAL',
      createdAt: '2026-12-13T12:00:00Z',
      createdByName: 'Ana',
      metadata: { reference: 'DOC-1' },
      summary: '=cmd|calc',
    },
  ]);
  assert.equal(csv.startsWith('\uFEFF'), true);
  assert.match(csv, /"Empresa ""X"""/);
  assert.match(csv, /"'=cmd\|calc"/);
});

test('formatProtocolSummaryText, elapsedBetweenProtocols, and protocol search kind work cleanly', () => {
  const txt = formatProtocolSummaryText(
    { name: 'BioSaúde Ltda', documentType: 'CNPJ', document: '11.222.333/0001-81' },
    {
      phase: 'N1',
      protocol: 'ADTIS-N1-2026-000015',
      dateLabel: '13/12/2026 15:00',
      createdByName: 'Analista N1',
      metadata: { reference: 'PARECER-N1' },
      summary: 'Triagem de mesa concluída.',
    },
  );
  assert.match(txt, /Protocolo ADTIS: ADTIS-N1-2026-000015/);
  assert.match(txt, /BioSaúde Ltda \(CNPJ 11\.222\.333\/0001-81\)/);
  assert.match(txt, /Fase: N1 · Triagem de mesa/);
  assert.match(txt, /Referência: PARECER-N1/);
  assert.match(txt, /Registro: Triagem de mesa concluída\./);

  assert.equal(elapsedBetweenProtocols('2026-12-10T10:00:00Z', '2026-12-10T10:00:10Z'), 'mesmo momento');
  assert.equal(elapsedBetweenProtocols('2026-12-10T10:00:00Z', '2026-12-10T10:25:00Z'), '+25 min');
  assert.equal(elapsedBetweenProtocols('2026-12-10T10:00:00Z', '2026-12-10T15:00:00Z'), '+5 h');
  assert.equal(elapsedBetweenProtocols('2026-12-10T10:00:00Z', '2026-12-14T10:00:00Z'), '+4 dias');
  assert.equal(elapsedBetweenProtocols('2026-12-14T10:00:00Z', '2026-12-10T10:00:00Z'), '');

  assert.deepEqual(
    internalSearchFilters(new URLSearchParams('q=ADTIS-DAD&kind=protocol')),
    { terms: ['adtis-dad'], kind: 'protocol', offset: 0 },
  );
});
