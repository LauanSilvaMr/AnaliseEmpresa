import test from 'node:test';
import assert from 'node:assert/strict';
import { rootCertificates } from 'node:tls';
import { inspectEmailTls } from '../server/integrations/email-tls-preflight.mjs';

const noLocal = {exists: () => false};
const valid = rootCertificates[0];
const bad = '-----BEGIN CERTIFICATE-----\ninvalid\n-----END CERTIFICATE-----';

test('recusa conteúdo sem certificado, sem revelar o valor', () => {
  const value = 'segredo-invalido';
  const result = inspectEmailTls({DB_CA_CERT: value}, 'resend', noLocal);
  assert.deepEqual(result, {status:'CONFIG_INVALID',invalid:['DB_CA_CERT']});
  assert.ok(!JSON.stringify(result).includes(value));
});

test('recusa bundle com certificado posterior malformado ou incompleto', () => {
  for (const cert of [valid+'\n'+bad, valid+'\n-----BEGIN CERTIFICATE-----\ninvalid']) {
    assert.deepEqual(inspectEmailTls({DB_CA_CERT:cert}, 'resend', noLocal).invalid,['DB_CA_CERT']);
  }
});

test('aceita bundle de certificados e quebras escapadas sem afirmar conexão TLS', () => {
  assert.deepEqual(inspectEmailTls({DB_CA_CERT: [valid,rootCertificates[1]].join('\n').replaceAll('\n','\\n')}, 'resend', noLocal), {status:'TLS_REQUIRED',invalid:[]});
});

test('inspeciona caminho explícito e CA local implícita, respeitando precedência', () => {
  const files = {exists: () => true, readFile: () => 'invalid'};
  assert.deepEqual(inspectEmailTls({DB_CA_PATH:'/nonexistent'}, 'smtp', files).invalid,['DB_CA_PATH']);
  assert.deepEqual(inspectEmailTls({}, 'smtp', files).invalid,['DB_CA_PATH']);
  assert.deepEqual(inspectEmailTls({DB_CA_CERT:valid,DB_CA_PATH:'/nonexistent'}, 'smtp', files).invalid,[]);
  assert.deepEqual(inspectEmailTls({DB_CA_PATH:'/nonexistent'}, 'smtp', {readFile:()=>{throw Error('secret-path');}}).invalid,['DB_CA_PATH']);
});

test('valida certificado SMTP apenas quando transporte selecionado é SMTP', () => {
  assert.deepEqual(inspectEmailTls({SMTP_CA_CERT:'invalid'}, 'smtp', noLocal).invalid,['SMTP_CA_CERT']);
  assert.deepEqual(inspectEmailTls({SMTP_CA_CERT:'invalid'}, 'resend', noLocal).invalid,[]);
  assert.deepEqual(inspectEmailTls({}, 'resend', noLocal),{status:'TLS_REQUIRED',invalid:[]});
});
