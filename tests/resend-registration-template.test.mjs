import test from 'node:test';
import assert from 'node:assert/strict';
import {createResendTransport} from '../server/integrations/resend.mjs';
test('public registration uses published Resend template, not inline HTML', async()=>{
 const bodies=[];
 const send=createResendTransport({apiKey:'re_test12345678',from:'ADTIS <acesso@example.org>',fetchImpl:async(_url,options)=>{
  bodies.push(JSON.parse(options.body));
  return {ok:true,json:async()=>({id:'4d38c01b-1111-4111-8111-bdd21ad25e3f'})};
 }});
 const input={to:'user@example.org',subject:'Convite ADTIS',url:'https://example.org/#acesso/invite/test',dedupe:'a'.repeat(64),code:'00412837'};
 await send({...input,selfRegistration:true});
 assert.deepEqual(bodies[0].template,{id:'adtis-validacao-cadastro',variables:{CODE:'00412837',LOGO_URL:'https://assets.adtis.app.br/logo.svg'}});
 assert.equal(bodies[0].html,undefined);
 assert.equal(bodies[0].text,undefined);
 await send(input);
 assert.equal(bodies[1].template,undefined);
 assert.match(bodies[1].html,/00412837/);
});

test('custom registration template keeps its CODE-only contract and authorized sender',async()=>{
 let body;
 const send=createResendTransport({apiKey:'re_test12345678',from:'ADTIS <authorized@example.org>',templateId:'custom-template',fetchImpl:async(_url,options)=>{
  body=JSON.parse(options.body);
  return {ok:true,json:async()=>({id:'4d38c01b-1111-4111-8111-bdd21ad25e3f'})};
 }});
 await send({to:'person@example.org',subject:'Cadastro',url:'https://example.org',dedupe:'b'.repeat(64),code:'00412837',selfRegistration:true});
 assert.deepEqual(body.template,{id:'custom-template',variables:{CODE:'00412837'}});
 assert.match(body.from,/<authorized@example.org>$/);
 assert.deepEqual(body.to,['person@example.org']);
});
