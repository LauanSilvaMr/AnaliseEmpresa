import test from 'node:test';
import assert from 'node:assert/strict';
import { localDbProfile, profileSettings, assertProfileEnvironment } from '../scripts/local-db-profile.mjs';

const secret = 'a'.repeat(64);
const emailConfig = {
  ADTIS_LOCAL_PROFILE: 'email-homologacao', DB_HOST: 'localhost', DB_PORT: '55434',
  DB_NAME: 'adtis_email_homologacao', DB_ADMIN_USER: 'adtis_bootstrap',
  DB_CA_PATH: '.local/email-homologacao/certs/server.crt',
  DB_ADMIN_PASSWORD: secret, DB_APP_PASSWORD: secret, DB_AUTH_PASSWORD: secret,
  DB_WORKER_PASSWORD: secret, ADTIS_DELIVERY_KEY: secret,
};
test('explicit email profile has independent database, volume, container, port and CA path', () => {
  const profile = localDbProfile(['--email-homologacao']);
  assert.deepEqual(profile, { id: 'email-homologacao', name: 'adtis-email-homologacao-db-55434', volume: 'adtis_email_homologacao_pgdata_55434', port: 55434, database: 'adtis_email_homologacao', certDir: '.local/email-homologacao/certs' });
  assert.equal(profileSettings(profile).DB_CA_PATH, emailConfig.DB_CA_PATH);
});
test('default target remains unchanged and unknown arguments are rejected', () => {
  const profile = localDbProfile([]);
  assert.equal(profile.name, 'adtis-postgres');
  assert.equal(profile.volume, 'adtis_pgdata');
  assert.equal(profile.port, 55432);
  assert.throws(() => localDbProfile(['--anything']), /LOCAL_DB_REFUSED/);
  assert.throws(() => localDbProfile(['--email-homologacao','--extra']), /LOCAL_DB_REFUSED/);
});
test('new profile never accepts a legacy env file or allows default use of email configuration', () => {
  assert.throws(() => assertProfileEnvironment(localDbProfile(['--email-homologacao']), {DB_HOST:'localhost',DB_NAME:'adtis'}, {}), /LOCAL_DB_REFUSED/);
  assert.throws(() => assertProfileEnvironment(localDbProfile([]), emailConfig, {}), /LOCAL_DB_REFUSED/);
  assert.doesNotThrow(() => assertProfileEnvironment(localDbProfile([]), {}, {}));
});
test('new profile refuses inherited connection overrides, missing secrets and CA overrides', () => {
  const p = localDbProfile(['--email-homologacao']);
  assert.doesNotThrow(() => assertProfileEnvironment(p, null, {}));
  assert.doesNotThrow(() => assertProfileEnvironment(p, emailConfig, {}));
  for (const env of [{ DB_PORT:'55432' }, { DB_HOST:'external.example' }, { DB_WORKER_PASSWORD:'other' }, { DB_CA_CERT:'secret' }, { DB_TLS_SERVERNAME:'other' }]) {
    assert.throws(() => assertProfileEnvironment(p, emailConfig, env), /LOCAL_DB_REFUSED/);
    assert.throws(() => assertProfileEnvironment(p, null, env), /LOCAL_DB_REFUSED/);
  }
  assert.throws(() => assertProfileEnvironment(p, {...emailConfig, DB_WORKER_PASSWORD:''}, {}), /LOCAL_DB_REFUSED/);
  assert.throws(() => assertProfileEnvironment(p, {...emailConfig, DB_CA_CERT:'custom'}, {}), /LOCAL_DB_REFUSED/);
});
test('refuses the previous conflicting port even with otherwise valid credentials', () => {
  assert.throws(() => assertProfileEnvironment(localDbProfile(['--email-homologacao']), {...emailConfig, DB_PORT:'55433'}, {}), /LOCAL_DB_REFUSED/);
});
