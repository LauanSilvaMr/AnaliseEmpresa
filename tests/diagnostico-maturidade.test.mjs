import test from 'node:test';
import assert from 'node:assert/strict';
import { nivelMaturidade } from '../shared/diagnostico-plano.mjs';

test('maturidade usa exatamente as quatro faixas do formulário', () => {
  for (const [nota, nivel] of [[0, 'Inicial'], [34, 'Inicial'], [34.99, 'Inicial'], [35, 'Em desenvolvimento'], [47, 'Em desenvolvimento'], [59.99, 'Em desenvolvimento'], [60, 'Estruturada'], [79.99, 'Estruturada'], [80, 'Avançada'], [100, 'Avançada']]) {
    assert.equal(nivelMaturidade(nota), nivel);
  }
});
test('não inventa nível sem resultado válido', () => {
  for (const nota of [null, undefined, NaN, Infinity, -1, 101, '47']) assert.equal(nivelMaturidade(nota), null);
});

const { build } = await import('esbuild');
const { outputFiles } = await build({ entryPoints: ['server/analytics/evaluationInnovationService.ts'], bundle: true, write: false, format: 'esm', platform: 'node' });
const { scoreChildLead } = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64'));

test('formulário define maturidade antes do encaminhamento; trilha aguarda N1', () => {
  const form = scoreChildLead({ stage: 5, percentual: 47 });
  assert.equal(form.percentual, 47);
  assert.equal(form.projected_track, null);
  assert.equal(form.n1_alignment, null);
});
test('trilha provável combina maturidade do formulário com alinhamento N1 (corte 60); a oficial não', () => {
  for (const [percentual, n1_alignment, trilha] of [[60,60,'CONVERTER'],[59,60,'DESENVOLVER'],[60,59,'CONECTAR'],[59,59,'NUTRIR'],[47,100,'DESENVOLVER'],[100,0,'CONECTAR']]) {
    for (const requested_contact of [false,true]) {
      const scored=scoreChildLead({stage:5,percentual,n1_alignment,n1_completed_at:'2026-12-10T12:00:00Z',requested_contact,active_seconds:requested_contact?240:0});
      assert.equal(scored.probable_track,trilha);
      assert.equal(scored.projected_track,null,'formulário + N1 nunca vira trilha oficial');
      assert.equal(scored.n1_alignment,n1_alignment);
    }
  }
});
test('notas ausentes, inválidas ou N1 ainda não concluída não recebem trilha', () => {
  for (const input of [{stage:4},{percentual:null},{percentual:NaN},{percentual:-1},{n1_alignment:NaN},{n1_alignment:-1},{n1_alignment:101},{n1_alignment:null},{n1_completed_at:null},{n1_completed_at:'inválido'}]) {
    assert.equal(scoreChildLead({stage:5,percentual:80,n1_alignment:70,n1_completed_at:'2026-12-10T12:00:00Z',...input}).probable_track,null);
  }
});
test('trilha oficial vem só da rota DISEC publicada, independente do formulário', () => {
  for (const [official_track, esperado] of [['converter','CONVERTER'],['NUTRIR','NUTRIR'],['Conectar','CONECTAR'],[null,null],['','' || null],['inventada',null]]) {
    const scored=scoreChildLead({stage:5,percentual:10,n1_alignment:10,n1_completed_at:'2026-12-10T12:00:00Z',official_track});
    assert.equal(scored.projected_track,esperado);
    assert.equal(scored.probable_track,'NUTRIR');
  }
  assert.equal(scoreChildLead({stage:2,percentual:null,official_track:'desenvolver'}).projected_track,'DESENVOLVER');
});

const uiBuild = await build({ entryPoints: ['web-analytics/src/modules/diagnosis/painel/dadosCaptacao.ts'], bundle: true, write: false, format: 'esm', platform: 'node' });
const { montarLinhas } = await import('data:text/javascript;base64,' + Buffer.from(uiBuild.outputFiles[0].text).toString('base64'));
test('níveis do formulário aparecem antes da N1 sem bloquear encaminhamento', () => {
  const diag = { instancia: 'teste', id: '1', etapa: 5, nivel: 'Em desenvolvimento', organizacao: 'Empresa Teste', setor: 'Saúde' };
  const p = { percentual: 47, responsavel: 'Pessoa Teste', email: 'teste@example.invalid', telefone: '85999999999', tipo: 'Startup', porte: 'Pequena', projected_track: null };
  const [linha] = montarLinhas([diag], new Map([['teste:1', p]]), new Map());
  assert.equal(linha.nivel, 'Em desenvolvimento');
  assert.equal(linha.trilha, null);
  assert.equal(linha.sistema, 'rdy');
  const [semPontuacao] = montarLinhas([diag], new Map(), new Map());
  assert.equal(semPontuacao.nivel, 'Em desenvolvimento');
  const [emAndamento] = montarLinhas([{ ...diag, etapa: 3 }], new Map([['teste:1', p]]), new Map());
  assert.equal(emAndamento.nivel, null);
});
