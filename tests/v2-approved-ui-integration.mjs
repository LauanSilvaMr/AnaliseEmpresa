import assert from "node:assert/strict";
import { testRuntime } from "./v2-test-runtime.mjs";

const ctx=await testRuntime(process.argv[2]);
const pages=[
 ["/","Visão Geral"],
 ["/pages/analises.html","Central de Análise"],
 ["/pages/gestao-pessoas.html","Gestão de Pessoas"],
 ["/pages/ranking-geral.html","Ranking Geral"],
 ["/pages/acompanhamento-360.html","Acompanhamento"]
];
try {
 for(const [route,title] of pages){
  const response=await fetch(ctx.origin+route);
  assert.equal(response.status,200,route);
  const html=await response.text();
  assert.match(html,/\/src\/integrations\/live\.js/,route+" live adapter");
  assert.ok(!html.includes('srcdoc='),route+" no embedded duplicate HTML");
  console.log("PASS_UI_PAGE",route,title);
 }
 const adapter=await fetch(ctx.origin+"/src/integrations/live.js");
 assert.equal(adapter.status,200);
 assert.match(adapter.headers.get("content-type")||"",/javascript/);
 const source=await adapter.text();
 assert.match(source,/\/api\/session/);
 assert.match(source,/\/api\/startups/);
 assert.match(source,/\/api\/metrics/);
 assert.match(source,/\/api\/identity\/accounts/);
 assert.match(source,/\/api\/v2\/ranking/);
 assert.ok(!source.includes("RESEND_API_KEY"));
 // Serving static assets does NOT grant any permission to data APIs.
 await ctx.request("/startups",{expected:401});
 await ctx.request("/metrics",{expected:401});
 await ctx.request("/identity/accounts",{expected:401});
 const {cookie,digest}=await ctx.session("lsnADMIN");
 const me=await ctx.request("/session",{cookie,expected:200});
 assert.equal(me.json.actor.id,"lsnADMIN");
 const startups=await ctx.request("/startups",{cookie,expected:200});
 assert.ok(Array.isArray(startups.json.items));
 const metrics=await ctx.request("/metrics",{cookie,expected:200});
 assert.ok(Number.isInteger(metrics.json.startups));
 assert.equal(metrics.json.startups,startups.json.items.length);
 const ranking=await ctx.request("/v2/ranking",{cookie,expected:200});
 assert.ok(Array.isArray(ranking.json.items));
 const path='/v2/institution';
 assert.equal((await ctx.request(path,{cookie,expected:200})).json.revision,0);
 const update={revision:0,name:'Instituição sintética',supportEmail:'suporte@example.invalid'};
 await ctx.root.query("UPDATE identity.session_security SET recent_auth_at=now()-interval '6 minutes' WHERE token_hash=$1",[digest]);
 await ctx.request(path,{cookie,method:'POST',body:update,expected:403});
 await ctx.request('/auth/reauthenticate',{cookie,method:'POST',body:{password:'Synthetic-only-password-12345'},expected:200});
 assert.equal((await ctx.request(path,{cookie,method:'POST',body:update,expected:200})).json.revision,1);
 await ctx.request(path,{cookie,method:'POST',body:{...update,name:'Escrita concorrente'},expected:409});
 assert.deepEqual((await ctx.request(path,{cookie,expected:200})).json,{revision:1,name:update.name,supportEmail:update.supportEmail});
 assert.equal((await ctx.root.query("SELECT count(*)::int n FROM workflow.institution_settings")).rows[0].n,1);
 console.log('PASS_INSTITUTION_CONFIGURATION: authorized read, fresh authentication and revision conflict');
 const integrations='/environment/integrations';
 await ctx.request(integrations,{expected:401});
 const initial=(await ctx.request(integrations,{cookie,expected:200})).json.management;
 assert.deepEqual(initial.enabled,{cnpj:true,cep:true,search:true});
 assert.equal(initial.delivery.online,false);
 const change={id:'cep',enabled:false,revision:initial.revision};
 await ctx.root.query("UPDATE identity.session_security SET recent_auth_at=now()-interval '6 minutes' WHERE token_hash=$1",[digest]);
 await ctx.request(integrations,{cookie,method:'POST',body:change,expected:403});
 await ctx.request('/auth/reauthenticate',{cookie,method:'POST',body:{password:'Synthetic-only-password-12345'},expected:200});
 const paused=(await ctx.request(integrations,{cookie,method:'POST',body:change,expected:200})).json.management;
 assert.deepEqual(paused.enabled,{cnpj:true,cep:false,search:true});
 assert.equal(paused.revision,initial.revision+1);
 const lookup=await ctx.request('/registry/cep',{cookie,method:'POST',body:{cep:'60000000'},expected:503});
 assert.equal(lookup.json.code,'INTEGRATION_PAUSED');
 await ctx.request(integrations,{cookie,method:'POST',body:{...change,enabled:true},expected:409});
 const restored=(await ctx.request(integrations,{cookie,method:'POST',body:{...change,enabled:true,revision:paused.revision},expected:200})).json.management;
 assert.deepEqual(restored.enabled,initial.enabled);
 const worker=await ctx.target.client('app_worker');
 try {
  await assert.rejects(worker.query('SELECT * FROM identity.delivery_worker_status'),{code:'42501'});
  await worker.query("SELECT identity.record_delivery_worker('resend','accepted')");
  const delivery=(await ctx.request(integrations,{cookie,expected:200})).json.management.delivery;
  assert.equal(delivery.online,true);
  assert.equal(delivery.provider,'resend');
  assert.ok(delivery.lastAcceptedAt);
 } finally { await worker.end(); }
 console.log('PASS_INTEGRATIONS: persisted activation, reauthentication, revision conflict, paused lookup and worker status');
 const readiness=(await ctx.request('/readiness',{expected:200})).json;
 assert.deepEqual(readiness,{ready:true});
 await ctx.request('/environment/operations',{expected:401});
 const operational=(await ctx.request('/environment/operations',{cookie,expected:200})).json;
 assert.ok(operational.requests>0);
 assert.ok(operational.database.connections>=0);
 assert.equal(typeof operational.delivery.online,'boolean');
 assert.ok(!JSON.stringify(operational).includes('lsnADMIN'));
 console.log('PASS_OPERATIONS: readiness, authorized aggregate request telemetry and worker status');

 console.log("PASS_UI_API: authenticated PostgreSQL startup, metric and ranking reads");
} finally {
 await ctx.close();
}
