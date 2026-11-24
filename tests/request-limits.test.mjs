import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequestLimiter} from '../server/request-limits.mjs';
test('saturação do limitador não reinicia bloqueios de clientes existentes',()=>{
 ((create,assert)=>{
 let now=0;
 const limit=create({clock:()=>now,capacity:2,maxRequests:3});
 assert(limit.allow("a"),"first request");
 assert(limit.allow("a")&&limit.allow("a"),"up to per-client limit");
 assert(!limit.allow("a"),"limit enforced");
 assert(limit.allow("b"),"second client admitted");
 assert(!limit.allow("c"),"new key rejected at capacity");
 assert(!limit.allow("a"),"capacity does not clear prior limit");
 assert(limit.allow("b"),"existing client remains available");
 now=60000;
 assert(limit.allow("a")&&limit.allow("c"),"new window recovers capacity");
 assert(!limit.allow("b"),"capacity stays bounded");
 now=61000;
 assert(limit.allow("a"),"same window counts preserved");
})(createRequestLimiter,(ok,message)=>assert.ok(ok,message));
});
test('rejeita limites inválidos',()=>{assert.throws(()=>createRequestLimiter({capacity:0}),/INVALID_REQUEST_LIMITS/);assert.throws(()=>createRequestLimiter({maxRequests:0}),/INVALID_REQUEST_LIMITS/);});
