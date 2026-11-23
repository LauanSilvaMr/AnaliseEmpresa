import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPortfolio, filterPortfolio, selectPortfolioCompany } from '../shared/portfolio-360.mjs';

test('a carteira usa apenas empresas reais fornecidas pela API e não inventa notas', () => {
  const result = buildPortfolio([
    { id: 'id-1', name: 'Árvore Saúde', sector: 'Saúde digital', state: 'TRIAGE', disecApproved: null },
    { id: 'id-2', name: 'BioTech', sector: 'Diagnóstico', disecApproved: { evaluationId: 'eval-2', methodVersion: 3 } },
  ]);
  assert.equal(result.rows.length, 2);
  assert.deepEqual(result.summary, { total: 2, approvedReferences: 1, withoutApprovedReference: 1 });
  assert.deepEqual(result.rows[0].approvedReference, false);
  assert.equal(result.rows[0].score, null);
  assert.equal(result.rows[1].approvedReference, true);
  assert.equal(result.rows[1].methodVersion, 3);
});

test('filtragem é insensível a acentos e pesquisa nome e setor', () => {
  const { rows } = buildPortfolio([
    { id: 'a', name: 'Árvore Saúde', sector: 'Insumos' },
    { id: 'b', name: 'Nuvem', sector: 'Diagnóstico' },
  ]);
  assert.deepEqual(filterPortfolio(rows, 'arvore').map(x=>x.id), ['a']);
  assert.deepEqual(filterPortfolio(rows, 'diagnostico').map(x=>x.id), ['b']);
});

test('não duplica registros nem seleciona IDs que não estejam na carteira', () => {
  const { rows } = buildPortfolio([{id:'a',name:'Primeira'},{id:'a',name:'Outra'},null, {name:'Sem id'}]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].name, 'Primeira');
  assert.equal(selectPortfolioCompany(rows, 'desconhecido'), 'a');
  assert.equal(selectPortfolioCompany([], 'qualquer'), null);
});

test('não atribui trilha, índice ou publicação quando a API não informa', () => {
  const { rows } = buildPortfolio([{ id:'a', name:'Empresa sem análise' }]);
  assert.equal(rows[0].route, null);
  assert.equal(rows[0].score, null);
  assert.equal(rows[0].methodVersion, null);
  assert.equal(rows[0].approvedReference, false);
});


test('versão desconhecida não vira método v0 por conversão numérica', () => {
  const { rows } = buildPortfolio([{ id:'a', name:'Empresa', disecApproved: {evaluationId: 'e1', methodVersion: null} }]);
  assert.equal(rows[0].methodVersion, null);
});


test('perfil 360 apresenta apenas pontuação e trilha que foram aprovadas pela API',()=>{
 const rows=buildPortfolio([
  {id:'a',name:'Alfa',responsible:'Lia',disecApproved:{evaluationId:'ev1',methodVersion:2,result:{final:72.5,route:'Converter'}}},
  {id:'b',name:'Beta',disecApproved:{result:{final:99,route:'Converter'}}}
 ]).rows;
 assert.equal(rows[0].responsible,'Lia');
 assert.equal(rows[0].score,72.5);
 assert.equal(rows[0].route,'Converter');
 assert.equal(rows[1].score,null);
 assert.equal(rows[1].route,null);
});
