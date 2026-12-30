import test from 'node:test';
import assert from 'node:assert/strict';
import { totp, verifyTotp, newTotpSecret, sealMfaSecret, openMfaSecret, recoveryCodes, recoveryVerifier } from '../server/mfa-crypto.mjs';
test('RFC6238 SHA1 vectors use a 64-bit moving counter beyond 2038',()=>{
 const secret=Buffer.from('12345678901234567890').toString('hex');
 for(const [seconds,code] of [[59,'94287082'],[1111111109,'07081804'],[1111111111,'14050471'],[1234567890,'89005924'],[2000000000,'69279037'],[20000000000,'65353130']]) assert.equal(totp(secret,seconds*1000,8),code);
});
test('TOTP verification tolerates one time step and forbids counter replay',()=>{
 const {secret}=newTotpSecret(),now=1800000000000,counter=Math.floor(now/30000),code=totp(secret,now);
 assert.equal(verifyTotp(secret,code,now,-1),counter);
 assert.equal(verifyTotp(secret,code,now,counter),null);
 assert.equal(verifyTotp(secret,totp(secret,now-60000),now,-1),null);
 for(const invalid of ['12345','1234567','abcdef',null]) assert.equal(verifyTotp(secret,invalid,now,-1),null);
});
test('MFA encryption binds the secret to its identity and uses a separate key',()=>{
 const key='a'.repeat(64),{secret,base32}=newTotpSecret();assert.match(base32,/^[A-Z2-7]{32}$/);
 const ciphertext=sealMfaSecret(secret,'user-a',key);
 assert.equal(openMfaSecret(ciphertext,'user-a',key),secret);
 assert.throws(()=>openMfaSecret(ciphertext,'user-b',key));
 assert.throws(()=>openMfaSecret(ciphertext,'user-a','b'.repeat(64)));
 assert.throws(()=>sealMfaSecret(secret,'user-a',''));
 assert.ok(!ciphertext.includes(secret));
});
test('recovery codes have independent high entropy verifiers bound to identity',()=>{
 const codes=recoveryCodes(),key='c'.repeat(64);assert.equal(codes.length,10);assert.equal(new Set(codes).size,10);
 for(const code of codes){assert.match(code,/^[a-f0-9]{20}$/);assert.match(recoveryVerifier(code,'user-a',key),/^[a-f0-9]{64}$/);assert.notEqual(recoveryVerifier(code,'user-a',key),recoveryVerifier(code,'user-b',key));}
});
