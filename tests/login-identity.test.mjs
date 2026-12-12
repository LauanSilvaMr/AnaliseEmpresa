import test from 'node:test';
import assert from 'node:assert/strict';
import { loginIdentity } from '../frontend/src/access/login-identity.js';
test('institutional login accepts local and complete pasted addresses',()=>{
 assert.equal(loginIdentity(' Joao.Silva '),'joao.silva@adtis.org.br');
 assert.equal(loginIdentity('JOAO.SILVA@ADTIS.ORG.BR'),'joao.silva@adtis.org.br');
});
test('protected original and explicit legacy identities retain their credential names',()=>{
 assert.equal(loginIdentity('lsnADMIN'),'lsnADMIN');
 assert.equal(loginIdentity('legacy@example.invalid'),'legacy@example.invalid');
 assert.equal(loginIdentity('oldLogin',true),'oldLogin');
});
