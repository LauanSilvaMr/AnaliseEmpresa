import test from 'node:test';
import assert from 'node:assert/strict';
import {sessionCookie} from '../server/auth.mjs';
test('cookie de acesso é persistente, protegido e não vence após quinze minutos',()=>{
 const cookie=sessionCookie('a'.repeat(64));
 assert.match(cookie,/HttpOnly; SameSite=Strict; Path=\//);
 assert.match(cookie,/Max-Age=34560000(?:;|$)/);
 assert.match(sessionCookie(),/Max-Age=0(?:;|$)/);
});
