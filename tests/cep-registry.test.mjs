import test from 'node:test';
import assert from 'node:assert/strict';
import {createCepLookup,normalizeCep} from '../server/cep-registry.mjs';
import {routeContract} from '../server/authorization.mjs';
const data={cep:'01001-000',localidade:'São Paulo',uf:'SP',logradouro:'Praça da Sé',bairro:'Sé',ignored:'not returned'};
const response=d=>new Response(JSON.stringify(d),{status:200});
test('CEP validates exact format, fixed provider and sanitizes result',async()=>{
 assert.throws(()=>normalizeCep('https://example.com'),{status:422});
 let count=0;
 const lookup=createCepLookup({fetcher:async(url,opts)=>{count++;assert.equal(url,'https://viacep.com.br/ws/01001000/json/');assert.equal(opts.redirect,'error');return response(data);}});
 const value=await lookup('01001-000','synthetic');
 assert.deepEqual(value,{postalCode:'01001-000',city:'São Paulo',state:'SP',street:'Praça da Sé',neighborhood:'Sé',source:'ViaCEP',cached:false});
 assert.equal((await lookup('01001000','synthetic')).cached,true);assert.equal(count,1);
});
test('CEP misses, malformed responses and network errors never return invented data',async()=>{
 for(const [d,status] of [[{erro:true},404],[{...data,cep:'99999-999'},503],[{...data,uf:'XX'},503]]){
  const lookup=createCepLookup({fetcher:async()=>response(d)});
  await assert.rejects(lookup('01001000','synthetic'),{status});
 }
 const failure=createCepLookup({fetcher:async()=>{throw Error('offline');}});
 await assert.rejects(failure('01001000','synthetic'),{status:503});
 const large=createCepLookup({fetcher:async()=>new Response('x'.repeat(33000))});
 await assert.rejects(large('01001000','synthetic'),{status:503});
});
test('CEP cache does not bypass actor quota and route requires registry permission',async()=>{
 const lookup=createCepLookup({fetcher:async()=>response(data)});
 for(let i=0;i<10;i++)await lookup('01001000','synthetic');
 await assert.rejects(lookup('01001000','synthetic'),{status:429});
 assert.equal(routeContract('POST /api/registry/cep').action,'registry.lookup');
});
