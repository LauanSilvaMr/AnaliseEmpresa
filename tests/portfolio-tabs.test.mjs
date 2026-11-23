import test from 'node:test';
import assert from 'node:assert/strict';
import { portfolioTabs } from '../shared/portfolio-tabs.mjs';

test('o perfil mantém as 17 áreas da referência ADTIS 2.0', () => {
  const all = portfolioTabs(new Set(['startup.read','workflow.read','document.read','evaluation.read','reports.read']));
  assert.equal(all.length, 17);
  assert.deepEqual(all.map(x=>x.id),[
    'resumo','inteligencia','comparativo','evidencias','mensagens','gestao','plano',
    'historico','avaliacoes','jornada','documentos','relacionamento','engajamento',
    'projetos','pendencias','anotacoes','relatorios'
  ]);
});

test('dados operacionais só ficam acessíveis com a permissão do servidor', () => {
  const tabs=portfolioTabs(new Set(['startup.read']));
  assert.equal(tabs.find(x=>x.id==='documentos').enabled,false);
  assert.equal(tabs.find(x=>x.id==='avaliacoes').enabled,false);
  assert.equal(tabs.find(x=>x.id==='resumo').enabled,true);
  assert.equal(tabs.find(x=>x.id==='mensagens').enabled,false);
});
