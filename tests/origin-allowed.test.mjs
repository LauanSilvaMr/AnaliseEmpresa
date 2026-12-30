import test from 'node:test';
import assert from 'node:assert/strict';
import { originAllowed } from '../server/app.mjs';

// Proteção contra CSRF nas requisições que gravam dados (ex.: envio público do diagnóstico).
const req = (origin, host) => ({ headers: { origin, host } });
const env = { APP_ORIGIN: 'http://localhost:3000' };

test('local: aceita a própria origem por localhost, 127.0.0.1 e IP da rede', () => {
  assert.equal(originAllowed(req('http://localhost:3000', 'localhost:3000'), env, false), true);
  assert.equal(originAllowed(req('http://127.0.0.1:3000', '127.0.0.1:3000'), env, false), true);
  assert.equal(originAllowed(req('http://192.168.0.10:3000', '192.168.0.10:3000'), env, false), true);
  assert.equal(originAllowed(req('http://[::1]:3000', '[::1]:3000'), env, false), true);
});

test('recusa outro site, domínio (DNS rebinding), ausência de origem e produção sem configuração', () => {
  assert.equal(originAllowed(req('http://evil.example', '192.168.0.10:3000'), env, false), false);
  assert.equal(originAllowed(req('http://evil.example:3000', 'evil.example:3000'), env, false), false);
  assert.equal(originAllowed(req(undefined, 'localhost:3000'), env, false), false);
  assert.equal(originAllowed(req('null', 'localhost:3000'), env, false), false);
  assert.equal(originAllowed(req('http://192.168.0.10:3000', '192.168.0.10:3000'), env, true), false);
});

test('APP_ORIGIN e ADTIS_ALLOWED_ORIGINS valem também em produção', () => {
  assert.equal(originAllowed(req('http://localhost:3000', 'x'), env, true), true);
  const extra = { ...env, ADTIS_ALLOWED_ORIGINS: 'https://app.exemplo.org, https://outro.exemplo.org' };
  assert.equal(originAllowed(req('https://outro.exemplo.org', 'y'), extra, true), true);
  assert.equal(originAllowed(req('https://terceiro.exemplo.org', 'y'), extra, true), false);
});
