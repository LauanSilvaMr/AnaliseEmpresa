import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { testRuntime } from './v2-test-runtime.mjs';
const ctx = await testRuntime(process.argv[2]);
try {
  for (const email of ['joao','joao@@gmail.com','joao@-gmail.com','joao@gmail..com','joão.silva@adtis.org.br','admin@adtis.org.br']) {
    await ctx.request('/identity/register',{method:'POST',body:{email,name:'Teste institucional',phone:'85999990000',organization:'Instituição sintética',purpose:'Homologação institucional'},expected:422});
  }
  const email = 'identity.'+randomBytes(8).toString('hex')+'@adtis.org.br';
  const responses = await Promise.all(Array.from({length:6},()=>ctx.request('/identity/register',{method:'POST',body:{email:email.toUpperCase(),name:'Teste institucional',phone:'85999990000',organization:'Instituição sintética',purpose:'Homologação institucional'},expected:202})));
  for (const r of responses) assert.deepEqual(r.json,responses[0].json);
  const registrations = (await ctx.root.query('SELECT count(*)::int n FROM identity.registration WHERE login=$1',[email])).rows[0].n;
  assert.equal(registrations,1,'Concurrent requests must have one registration');
  assert.equal((await ctx.root.query("SELECT count(*)::int n FROM identity.access_token WHERE login=$1 AND revoked_at IS NULL AND NOT (template ? 'registrationDecoy')",[email])).rows[0].n,1);
  assert.equal((await ctx.root.query("SELECT count(*)::int n FROM identity.email_verification v JOIN identity.access_token t ON t.digest=v.access_digest WHERE t.login=$1 AND t.template ? 'registrationDecoy'",[email])).rows[0].n,0,'privacy continuations must not create active email challenges');
  // app_api cannot bypass the policy through public SQL functions.
  const api = await ctx.target.client('app_api');
  try {
    await assert.rejects(api.query('SELECT identity.request_verified_registration($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',[
      'invalid-email','Bypass attempt',randomBytes(32).toString('hex'),'encrypted','env-v1',randomBytes(32).toString('hex'),'encrypted',randomBytes(32).toString('hex'),10,randomUUID()
    ]), /INVALID_INSTITUTIONAL_IDENTITY/);
    await assert.rejects(api.query('SELECT identity.request_registration($1,$2,$3,$4,$5,$6)', ['bypass@example.invalid','Bypass',randomBytes(32).toString('hex'),'encrypted','env-v1',randomUUID()]), /permission denied/);
  } finally { await api.end(); }
  // Every new principal and invitation path is protected, independently from HTTP.
  await assert.rejects(ctx.root.query("INSERT INTO identity.access_token(digest,purpose,login,template,expires_at) VALUES($1,'INVITE','bypass@example.invalid','{}',now()+interval '1 hour')",[randomBytes(32).toString('hex')]), /INVALID_INSTITUTIONAL_IDENTITY/);
  const original = (await ctx.root.query("SELECT u.active FROM adtis.app_user u WHERE u.id='lsnADMIN'")).rows[0];
  assert.equal(original.active,true);
  const originalSession=await ctx.session('lsnADMIN');
  await ctx.request('/session',{cookie:originalSession.cookie,expected:200});
  console.log('PASS INSTITUTIONAL_IDENTITY: reserved institutional aliases, SQL boundary, concurrent uniqueness, legacy original account');
} finally { await ctx.close(); }
