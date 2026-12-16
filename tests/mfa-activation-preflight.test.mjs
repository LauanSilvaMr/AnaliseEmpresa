import assert from 'node:assert/strict';
import test from 'node:test';
import { assessMfaActivation } from '../scripts/mfa-activation-preflight.mjs';

test('unconfirmed root enrollment cannot authorize mandatory MFA', () => {
 const result=assessMfaActivation({active:true,required:false,enrolled:false,recovery_remaining:0});
 assert.equal(result.ready,false);
 assert.ok(result.blockers.includes('ROOT_ENROLLMENT_REQUIRED'));
});
test('confirmed enrollment needs recovery codes and an active root', () => {
 assert.equal(assessMfaActivation({active:true,required:true,enrolled:true,recovery_remaining:10}).ready,true);
 assert.equal(assessMfaActivation({active:true,enrolled:true,recovery_remaining:0}).ready,false);
 assert.equal(assessMfaActivation({active:false,enrolled:true,recovery_remaining:10}).ready,false);
 assert.equal(assessMfaActivation(undefined).ready,false);
});
test('report excludes sensitive or unexpected input values', () => {
 const report=JSON.stringify(assessMfaActivation({active:true,required:false,enrolled:false,recovery_remaining:0,secret_ciphertext:'SENSITIVE',password_hash:'SENSITIVE'}));
 assert.equal(report.includes('SENSITIVE'),false);
 assert.equal(report.includes('ciphertext'),false);
});
