import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeInstitutionalIdentity, institutionalLogin, normalizeRegistrationEmail } from '../shared/institutional-identity.mjs';

test('normalizes ASCII institutional identities and local names', () => {
  assert.equal(normalizeInstitutionalIdentity('  Joao.Silva@ADTIS.ORG.BR  '), 'joao.silva@adtis.org.br');
  assert.equal(normalizeInstitutionalIdentity(' Maria.Santos '), 'maria.santos@adtis.org.br');
  assert.equal(normalizeInstitutionalIdentity('a'.repeat(64)), 'a'.repeat(64)+'@adtis.org.br');
});
test('rejects other domains, suffix tricks, Unicode, whitespace and invalid local parts', () => {
  for (const value of ['joao@gmail.com','joao@adtis.com.br','joao@adtis.org.br.exemplo.com','joao@falsoadtis.org.br','joao@teste.adtis.org.br','joao@@adtis.org.br','joão.silva','jоao.silva','joao\u200bsilva','joao silva','joao..silva','.joao','joao.','joao+silva','ab','a'.repeat(65),'JOÃO.SILVA@adtis.org.br','',null,{},'joao\n@adtis.org.br']) {
    assert.equal(normalizeInstitutionalIdentity(value), null, String(value));
  }
});
test('protects service identities and first segments independently from case', () => {
  for (const value of ['admin','Admin.Silva','lsnadmin','root','suporte','seguranca','acesso','notificacoes','postmaster','abuse','sistema','adtis','noreply','no.reply']) assert.equal(normalizeInstitutionalIdentity(value), null, value);
});
test('login expands institutional local names while retaining explicit legacy identities', () => {
  assert.equal(institutionalLogin(' Joao.Silva '),'joao.silva@adtis.org.br');
  assert.equal(institutionalLogin('lsnADMIN'),'lsnADMIN');
  assert.equal(institutionalLogin('legacy@example.invalid'),'legacy@example.invalid');
});

test('public registration accepts complete external email without relaxing institutional aliases',()=>{
  for(const [input,expected] of [[' Joao.Silva@GMAIL.COM ','joao.silva@gmail.com'],['usuario+cadastro@empresa.com.br','usuario+cadastro@empresa.com.br'],['ab@outlook.com','ab@outlook.com'],['joao.silva@adtis.org.br','joao.silva@adtis.org.br']]) assert.equal(normalizeRegistrationEmail(input),expected);
  for(const input of ['joao','joao@@gmail.com','joao..silva@gmail.com','joao@-gmail.com','joao@gmail..com','joao@gmail.com.','joão@gmail.com','admin@adtis.org.br','joao\n@gmail.com',null]) assert.equal(normalizeRegistrationEmail(input),null,String(input));
  assert.equal(normalizeInstitutionalIdentity('joao@gmail.com'),null);
});
