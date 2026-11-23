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
 const {cookie}=await ctx.session("lsnADMIN");
 const me=await ctx.request("/session",{cookie,expected:200});
 assert.equal(me.json.actor.id,"lsnADMIN");
 const startups=await ctx.request("/startups",{cookie,expected:200});
 assert.ok(Array.isArray(startups.json.items));
 const metrics=await ctx.request("/metrics",{cookie,expected:200});
 assert.ok(Number.isInteger(metrics.json.startups));
 assert.equal(metrics.json.startups,startups.json.items.length);
 const ranking=await ctx.request("/v2/ranking",{cookie,expected:200});
 assert.ok(Array.isArray(ranking.json.items));
 console.log("PASS_UI_API: authenticated PostgreSQL startup, metric and ranking reads");
} finally {
 await ctx.close();
}
