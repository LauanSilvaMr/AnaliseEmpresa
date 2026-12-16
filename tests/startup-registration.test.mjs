import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { renderToStaticMarkup } from 'react-dom/server';
import React from 'react';
import { cleanProfile } from '../server/startup-onboarding.mjs';

// Modal "Adicionar startup" (React/TS): utilitários puros e montagem estática.
// Nenhuma chamada ao servidor acontece aqui; o contrato é conferido contra cleanProfile do próprio servidor.
const work = resolve(import.meta.dirname, '../work');
await mkdir(work, { recursive: true });
const dir = await mkdtemp(resolve(work, 'cadastro-'));
test.after(() => rm(dir, { recursive: true, force: true }));
const outfile = resolve(dir, 'cadastro.mjs');
await build({
  stdin: {
    contents: "export * from './lib/masks';export * from './lib/validation';export * from './lib/registry';export * from './lib/payload';export {AddStartupModal} from './AddStartupModal';",
    resolveDir: resolve(import.meta.dirname, '../frontend/src/features/startup-registration'),
    loader: 'ts',
  },
  outfile, bundle: true, format: 'esm', platform: 'browser', jsx: 'automatic',
  external: ['react', 'react-dom', 'react/jsx-runtime'], logLevel: 'silent',
});
const C = await import(pathToFileURL(outfile).href);

const form = (text = {}, extra = {}) => { const f = C.emptyForm(); return { ...f, ...extra, text: { ...f.text, ...text } }; };
const complete = () => form(
  { cnpj: '11.222.333/0001-81', nome: 'Empresa Teste', setor: 'Desenvolvimento tecnológico e inovação', cidade: 'Fortaleza', uf: 'CE', grupo: 'Software e plataformas digitais', faz: 'Plataforma de triagem', ajuda: 'Reduz a fila de espera', rnome: 'Marina Souza', email: 'marina@example.invalid', tel: '(85) 99999-9999' },
  { estagio: 'MVP / protótipo', vende: ['Empresas'] },
);
const registry = (over = {}) => ({
  source: 'BrasilAPI', queriedAt: '2026-12-07T12:00:00.000Z', legalName: 'EMPRESA CONSULTADA LTDA', tradeName: 'EMPRESA CONSULTADA', status: 'ATIVA',
  cnae: '6201501', cnaeDescription: 'Desenvolvimento de programas', city: 'FORTALEZA', state: 'CE', foundationDate: '2018-06-04', postalCode: '60115-221',
  neighborhood: 'ALDEOTA', street: 'DOM LUIS', streetType: 'AVENIDA', streetNumber: '807', complement: 'SALA 1204', companySize: 'EMPRESA DE PEQUENO PORTE',
  legalNature: 'Sociedade Empresária Limitada', statusDate: '2021-03-15', statusReason: 'SEM MOTIVO', ...over,
});

test('CNPJ e CPF são validados pelos dígitos verificadores', () => {
  assert.equal(C.cnpjOk('11.222.333/0001-81'), true);
  assert.equal(C.cnpjOk('11222333000180'), false);
  assert.equal(C.cnpjOk('00000000000000'), false);
  assert.equal(C.cnpjOk('1122233300018'), false);
  assert.equal(C.cpfOk('529.982.247-25'), true);
  assert.equal(C.cpfOk('52998224724'), false);
  assert.equal(C.cpfOk('11111111111'), false);
});

test('máscaras formatam progressivamente e limitam o tamanho', () => {
  assert.equal(C.maskCnpj('11222333000181999'), '11.222.333/0001-81');
  assert.equal(C.maskCnpj('11222'), '11.222');
  assert.equal(C.maskCep('60115221'), '60115-221');
  assert.equal(C.maskPhone('85999999999'), '(85) 99999-9999');
  assert.equal(C.maskPhone('8532221100'), '(85) 3222-1100');
  assert.equal(C.maskPhone('859'), '(85) 9');
  assert.equal(C.maskCpf('52998224725'), '529.982.247-25');
  assert.equal(C.maskDate('04062018'), '04/06/2018');
  assert.equal(C.maskUf('ce1'), 'CE');
  assert.equal(C.brToIso('31/02/2024'), '');
  assert.equal(C.brToIso('29/02/2024'), '2024-02-29');
  assert.equal(C.titleCase('RUA SAO JOSE DE ALENCAR'), 'Rua Sao Jose de Alencar');
});

test('consulta do CNPJ vira sugestões, inclusive com campos vazios na fonte', () => {
  const v = C.registryToValues(registry());
  assert.deepEqual(v, {
    nome: 'EMPRESA CONSULTADA', setor: 'Desenvolvimento tecnológico e inovação', ano: '2018', razao: 'EMPRESA CONSULTADA LTDA', abertura: '04/06/2018', porte: 'Empresa de Pequeno Porte',
    natureza: 'Sociedade Empresária Limitada', cep: '60115-221', logr: 'Avenida Dom Luis', num: '807', comp: 'Sala 1204', bairro: 'Aldeota', cidade: 'Fortaleza', uf: 'CE',
  });
  // Sem nome fantasia usa a razão social; campos vazios (e ausentes no snapshot antigo) não geram sugestão.
  const vazio = C.registryToValues(registry({ tradeName: '', streetType: undefined, streetNumber: '', complement: '', companySize: undefined, legalNature: '', postalCode: '', foundationDate: '', neighborhood: '' }));
  assert.equal(vazio.nome, 'EMPRESA CONSULTADA LTDA');
  for (const k of ['num', 'comp', 'porte', 'natureza', 'cep', 'ano', 'abertura', 'bairro']) assert.equal(k in vazio, false, k);
  assert.equal(vazio.logr, 'Dom Luis');
  // Setor sugerido pela natureza jurídica e pelo CNAE.
  assert.equal(C.sectorFromCnae('7210000', 'Associação Privada'), 'Desenvolvimento tecnológico e inovação');
  assert.equal(C.sectorFromCnae('8630503'), 'Saúde');
  assert.equal(C.sectorFromCnae('4711301'), '');
  assert.equal(C.sectorFromCnae(''), '');
});

test('preenchimento automático nunca sobrescreve o que o usuário digitou', () => {
  const f = form({ nome: 'Nome digitado', cidade: '' });
  const r = C.applyAuto(f, {}, { nome: 'Da Receita', cidade: 'Fortaleza', uf: 'CE' }, 'cnpj');
  assert.equal(r.form.text.nome, 'Nome digitado');
  assert.equal(r.form.text.cidade, 'Fortaleza');
  assert.deepEqual(r.auto, { cidade: 'cnpj', uf: 'cnpj' });
  // Campo ainda marcado AUTO é atualizado por nova consulta (CEP depois do CNPJ).
  const r2 = C.applyAuto(r.form, r.auto, { cidade: 'Eusébio' }, 'cep');
  assert.equal(r2.form.text.cidade, 'Eusébio');
  assert.equal(r2.auto.cidade, 'cep');
  // Desfazer limpa só o que veio da consulta indicada.
  const u = C.clearAuto(r2.form, r2.auto, 'cnpj');
  assert.equal(u.form.text.uf, '');
  assert.equal(u.form.text.cidade, 'Eusébio');
  assert.equal(u.form.text.nome, 'Nome digitado');
});

test('bloqueios por etapa: obrigatórios, CPF só sem CNPJ e formatos opcionais', () => {
  const vazio = C.emptyForm();
  assert.deepEqual(C.invalidFields(0, vazio), ['nome', 'setor', 'cidade', 'uf', 'estagio', 'vende', 'grupo', 'faz', 'ajuda']);
  assert.deepEqual(C.invalidFields(1, vazio), ['rnome', 'email', 'tel', 'cpf']);
  assert.deepEqual(C.invalidFields(2, vazio), []);
  assert.equal(C.firstBlockedStep(0, 3, vazio), 0);
  const ok = complete();
  assert.deepEqual(C.invalidFields(0, ok), []);
  assert.deepEqual(C.invalidFields(1, ok), []);
  assert.equal(C.firstBlockedStep(0, 3, ok), -1);
  // Sem CNPJ, o CPF passa a bloquear a etapa 2.
  const semCnpj = { ...ok, text: { ...ok.text, cnpj: '' } };
  assert.deepEqual(C.invalidFields(1, semCnpj), ['cpf']);
  assert.deepEqual(C.invalidFields(1, { ...semCnpj, text: { ...semCnpj.text, cpf: '529.982.247-25' } }), []);
  // CNPJ inválido, data futura, ano fora da faixa, UF e site inválidos bloqueiam.
  const ruim = { ...ok, text: { ...ok.text, cnpj: '11.222.333/0001-80', abertura: '01/01/2999', ano: '1800', uf: 'XX', site: 'site sem protocolo' } };
  assert.deepEqual(C.invalidFields(0, ruim), ['cnpj', 'abertura', 'uf', 'ano']);
  assert.deepEqual(C.invalidFields(1, ruim), ['site']);
  // Texto curto e nenhum público.
  assert.deepEqual(C.invalidFields(0, { ...ok, vende: [], text: { ...ok.text, faz: 'curto' } }), ['vende', 'faz']);
  assert.equal(C.missingRequired(ok).length, 0);
});

test('site sem https é aceito e completado; o aviso de bloqueio diz o que falta', () => {
  assert.equal(C.normalizeSite(''), '');
  assert.equal(C.normalizeSite(' www.empresa.com.br '), 'https://www.empresa.com.br');
  assert.equal(C.normalizeSite('linkedin.com/company/x'), 'https://linkedin.com/company/x');
  assert.equal(C.normalizeSite('http://empresa.com.br'), 'http://empresa.com.br');
  const ok = complete();
  for (const site of ['www.empresa.com.br', 'empresa.com.br', 'linkedin.com/company/empresa', 'HTTPS://empresa.com.br'])
    assert.deepEqual(C.invalidFields(1, { ...ok, text: { ...ok.text, site } }), [], site);
  assert.deepEqual(C.invalidFields(1, { ...ok, text: { ...ok.text, site: 'empresa' } }), ['site']);
  const p = C.buildPayload({ ...ok, text: { ...ok.text, site: 'www.empresa.com.br' } }, null, false);
  assert.equal(p.profile.website, 'https://www.empresa.com.br');
  assert.equal(cleanProfile(p.profile).website, 'https://www.empresa.com.br');
  assert.equal(C.blockedMessage(['estagio']), 'Revise: Momento do produto');
  assert.equal(C.blockedMessage(['estagio', 'vende', 'grupo']), 'Revise: Momento do produto, Para quem vende e Segmento da empresa');
  assert.equal(C.blockedMessage(['nome', 'setor', 'cidade', 'uf', 'estagio']), 'Revise: Nome da startup, Setor de atuação, Cidade e mais 2');
  assert.equal(C.blockedMessage([]), 'Complete os campos obrigatórios para continuar');
});

test('payload segue o contrato de POST /api/startups e é aceito por cleanProfile', () => {
  const f = { ...complete(), text: { ...complete().text, razao: 'EMPRESA LTDA', abertura: '04/06/2018', cep: '60115-221', logr: 'Avenida Dom Luis', num: '807', comp: 'Sala 1204', bairro: 'Aldeota', ano: '2018', cargo: 'CEO', site: 'https://empresa.example', cliente: 'Pessoas', tec: 'Aplicativo', obs: 'Indicação do parceiro' } };
  const lookup = { cnpj: '11222333000181', registry: registry(), token: 'token-1' };
  const p = C.buildPayload(f, lookup, false);
  assert.deepEqual(Object.keys(p).sort(), ['city', 'document', 'documentType', 'lookupToken', 'name', 'profile', 'sector']);
  assert.equal(p.documentType, 'CNPJ');
  assert.equal(p.document, '11222333000181');
  assert.equal(p.lookupToken, 'token-1');
  assert.equal(p.profile.stage, 'Validação');
  assert.equal(p.profile.address, 'Avenida Dom Luis, 807, Sala 1204, Aldeota');
  assert.equal(p.profile.foundationDate, '2018-06-04');
  assert.equal(p.profile.market, 'Vende para: Empresas · Quem usa: Pessoas');
  assert.equal(p.profile.businessModel, 'Software e plataformas digitais');
  assert.equal(p.profile.problemStatement, 'Reduz a fila de espera');
  assert.ok(p.profile.summary.length >= 30, 'summary atende ao mínimo da API');
  assert.equal(p.profile.intakeNotes, 'Indicação do parceiro');
  const clean = cleanProfile(p.profile);
  assert.equal(clean.phone.replace(/\D/g, ''), '5585999999999');
  assert.equal(clean.summaryMode, 'DESCRIBED');
  // Os mínimos do protótipo (10 + 10) já garantem os 30 caracteres exigidos pela API.
  const minimo = C.buildPayload({ ...f, text: { ...f.text, faz: 'a'.repeat(10), ajuda: 'b'.repeat(10) } }, null, false);
  assert.ok(minimo.profile.summary.length >= 30);
  for (const [estagio, stage] of [['Ideia / concepção', 'Ideação'], ['Em operação', 'Operação'], ['Em escala', 'Escala']])
    assert.equal(C.buildPayload({ ...f, estagio }, null, false).profile.stage, stage);
});

test('sem CNPJ usa o CPF e descarta consulta de outro documento; ciência vai para as observações', () => {
  const f = complete();
  const lookup = { cnpj: '99999999000191', registry: registry(), token: 'outro' };
  assert.equal(C.buildPayload(f, lookup, false).lookupToken, undefined, 'token de outro CNPJ não é enviado');
  const cpf = C.buildPayload({ ...f, text: { ...f.text, cnpj: '', cpf: '529.982.247-25' } }, { ...lookup, cnpj: '11222333000181' }, false);
  assert.equal(cpf.documentType, 'CPF');
  assert.equal(cpf.document, '52998224725');
  assert.equal(cpf.lookupToken, undefined);
  const suspensa = { cnpj: '11222333000181', registry: registry({ status: 'SUSPENSA', statusDate: '2024-09-02' }), token: 't' };
  const p = C.buildPayload(f, suspensa, true);
  assert.match(p.profile.intakeNotes, /Ciência registrada: empresa SUSPENSA na Receita desde 02\/09\/2024/);
  assert.equal(C.buildPayload(f, { ...suspensa, registry: registry() }, true).profile.intakeNotes, undefined, 'ATIVA não gera nota');
  cleanProfile(p.profile);
});

test('o modal monta com cabeçalho, 4 etapas, resumo lateral e rodapé', () => {
  const html = renderToStaticMarkup(React.createElement(C.AddStartupModal, { open: false, lookupAllowed: false, onClose() {} }));
  for (const t of ['Dash Empresas · Cadastro', 'Adicionar startup', 'Etapa 1 de 4', 'Empresa', 'Contato', 'Detalhes', 'Revisão', 'Resumo do cadastro', 'Alterações não salvas', 'Continuar', 'Identificação da empresa', 'Situação cadastral e dados da Receita', 'Obrigatório · não pode ser pulado'])
    assert.ok(html.includes(t), t);
  assert.match(html, /<dialog[^>]*id="adtis-add-dialog"/);
  assert.match(html, /<label for="adtis-new-cnpj"/);
  assert.ok(!html.includes('Criar startup'));
});

 test('nome da startup vem em maiúsculas da consulta e é salvo em maiúsculas com acentos', () => {
  assert.equal(C.registryToValues(registry({ tradeName: 'Inovação Saúde' })).nome, 'INOVAÇÃO SAÚDE');
  const f = complete();
  f.text.nome = '  Inovação   Saúde  ';
  assert.equal(C.buildPayload(f, null, false).name, 'INOVAÇÃO SAÚDE');
  assert.equal(C.previewEntry(f).nome, 'INOVAÇÃO   SAÚDE');
 });
