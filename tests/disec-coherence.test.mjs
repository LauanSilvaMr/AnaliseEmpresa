import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultMethod as m } from '../shared/disec-method.mjs';
import { alertasCoerencia, bloqueiosCoerencia, mensagemBloqueio } from '../shared/disec-coherence.mjs';

const ids = m.criteria.map((c) => c.id);
const base = (over = {}, extra = {}) => ({
  scores: ids.map((id) => ({ id, value: 3, filledBy: 'analyst', justification: '', evidence: '', ...(over[id] || {}) })),
  primaryVertical: 'V4', secondaryVerticals: [], verticalFit: 'complementary', verticalReason: 'Plataforma para a rede.', ...extra,
});
const codigos = (p, ctx) => alertasCoerencia(p, m, ctx).map((a) => a.code);

test('caso coerente não gera alerta', () => assert.deepEqual(codigos(base(), { uf: 'CE', concluindoN1: true }), []));

test('COH-A4-EVID: A4 ≥ 4 sem fonte ANVISA/INPI', () => {
  assert.ok(codigos(base({ regulatory: { value: 4, evidence: 'site da empresa' } })).includes('COH-A4-EVID'));
  assert.ok(!codigos(base({ regulatory: { value: 4, evidence: 'https://consultas.anvisa.gov.br/#/saude/123' } })).includes('COH-A4-EVID'));
});

test('COH-A5-EVID: A5 ≥ 4 sem fomento ou rodada', () => {
  assert.ok(codigos(base({ capital: { value: 5, evidence: 'faturamento' } })).includes('COH-A5-EVID'));
  assert.ok(!codigos(base({ capital: { value: 5, evidence: 'Edital FUNCAP Centelha 2025' } })).includes('COH-A5-EVID'));
});

test('COH-B5-UF: B5 ≥ 4 fora do CE sem vínculo descrito', () => {
  const p = base({ territory: { value: 4, evidence: 'x' } });
  assert.ok(codigos(p, { uf: 'SP' }).includes('COH-B5-UF'));
  assert.ok(!codigos(p, { uf: 'CE' }).includes('COH-B5-UF'));
  assert.ok(!codigos(base({ territory: { value: 4, justification: 'Filial em Sobral com a UVA.' } }), { uf: 'SP' }).includes('COH-B5-UF'));
});

test('COH-B1-VERT: B1 diferente da régua sem justificativa bloqueia', () => {
  const a = alertasCoerencia(base({ vertical: { value: 5 } }), m).find((x) => x.code === 'COH-B1-VERT');
  assert.equal(a.level, 'bloqueio');
  assert.ok(!codigos(base({ vertical: { value: 3 } })).includes('COH-B1-VERT'), 'régua V4 complementar = 3');
  assert.ok(!codigos(base({ vertical: { value: 5, justification: 'Função clínica confirmada na entrevista.' } })).includes('COH-B1-VERT'));
});

test('COH-SUG-DIF: diferença > 1 da sugestão sem justificativa bloqueia', () => {
  const sug = { value: 2, rule: 'r', version: '1', source: 'f', at: '2026-12-11T00:00:00Z' };
  assert.ok(codigos(base({ technology: { value: 4, suggested: sug } })).includes('COH-SUG-DIF'));
  assert.ok(!codigos(base({ technology: { value: 3, suggested: sug } })).includes('COH-SUG-DIF'));
});

test('COH-VERIF: vertical a verificar bloqueia só ao concluir a N1', () => {
  assert.ok(codigos(base({}, { primaryVertical: 'VERIFICAR' }), { concluindoN1: true }).includes('COH-VERIF'));
  assert.ok(!codigos(base({}, { primaryVertical: 'VERIFICAR' }), { concluindoN1: false }).includes('COH-VERIF'));
});

test('avisos não bloqueiam; bloqueios geram a mensagem do 422', () => {
  const avisos = alertasCoerencia(base({ capital: { value: 5 } }), m);
  assert.deepEqual(bloqueiosCoerencia(avisos), []);
  assert.equal(mensagemBloqueio(avisos), null);
  assert.match(mensagemBloqueio(alertasCoerencia(base({ vertical: { value: 1 } }), m)), /COH-B1-VERT \(B1\)/);
});
