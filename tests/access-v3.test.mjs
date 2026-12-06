import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {normalizeRegistrationEmail} from '../frontend/src/access/identity-policy.js';
const html=readFileSync(new URL('../frontend/pages/acesso.html',import.meta.url),'utf8');
const script=readFileSync(new URL('../frontend/src/access/auth-v3.js',import.meta.url),'utf8');
const access=readFileSync(new URL('../frontend/src/access/access.js',import.meta.url),'utf8');
const live=readFileSync(new URL('../frontend/src/integrations/live.js',import.meta.url),'utf8');

test('V3 uses the approved hero, tabs and required legal consent',()=>{
 for(const id of ['adtis-auth-v3','tabs','login','signup','s-terms','terms-dialog','adtis-otp-stage','adtis-access-stage'])
  assert.match(html,new RegExp('id="'+id+'"'));
 assert.match(html,/class="hero"/);
 assert.match(html,/id="s-terms"[^>]*required/);
 assert.match(html,/Versão 26\/11\/2026/);
 assert.doesNotMatch(html,/SICE|Conecte este formulário ao backend|Prévia: o conteúdo oficial/);
});

test('V3 delegates login, MFA, registration, OTP and acceptance to real endpoints',()=>{
 for(const route of ['/api/auth/login','/api/identity/registration/start','/api/identity/verify-email',
   '/api/identity/registration/resend','/api/identity/accept','/api/captacao/register'])
  assert.ok(script.includes(route),route);
 assert.match(script,/completeMfa/);
 assert.match(script,/PENDING_APPROVAL/);
 assert.match(script,/termsAccepted: true, privacyAcknowledged: true/);
 assert.doesNotMatch(script,/Conecte este formulário ao backend|setTimeout.*Conta pronta/);
});

test('external email is accepted while protected institutional alias rules remain',()=>{
 assert.equal(normalizeRegistrationEmail(' pessoa+adtis@gmail.com '),'pessoa+adtis@gmail.com');
 assert.equal(normalizeRegistrationEmail('nome.sobrenome@outlook.com'),'nome.sobrenome@outlook.com');
 assert.equal(normalizeRegistrationEmail('admin@adtis.org.br'),null);
});

test('legacy recovery, invitation and tracking stages remain reachable',()=>{
 assert.match(access,/function trackingForm\(\)/);
 assert.match(access,/function requestForm\(\)/);
 assert.match(access,/function renderStage\(\)/);
 assert.match(access,/adtis-access-stage/);
 assert.match(access,/mode==='recovery'/);
});

test('unauthenticated main workspace sends users to the V3 access page',()=>{
 assert.match(live,/if\(root&&standalone\)\{location\.replace\('\/pages\/acesso\.html\?mode=login'\);return;\}/);
});

test('o painel de login oferece apenas "Entrar"; cadastro só por link de publicação',()=>{
 assert.doesNotMatch(html,/data-t="signup"/);
 assert.doesNotMatch(html,/data-go="signup"/);
 assert.doesNotMatch(html,/Ainda não tem conta/);
 assert.doesNotMatch(live,/mode=register|Solicitar cadastro/);
 assert.match(script,/tabs\.hidden = true/);
 assert.match(script,/view === 'signup' && !publicationLink/);
 assert.match(script,/&& publicationLink\) visible\('signup'\)/);
});
