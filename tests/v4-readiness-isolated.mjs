import assert from 'node:assert/strict';
import { testRuntime } from './v2-test-runtime.mjs';
const ctx=await testRuntime(process.argv[2]);
try{
 await ctx.request('/readiness',{expected:200});
 await ctx.root.query("DELETE FROM adtis.schema_migration WHERE version='081_registration_resend_template'");
 await ctx.request('/readiness',{expected:503});
 await ctx.root.query("INSERT INTO adtis.schema_migration(version) VALUES('081_registration_resend_template')");
 await ctx.request('/readiness',{expected:200});
 await ctx.request('/liveness',{expected:200});
 console.log('PASS READINESS_SCHEMA: missing migration refuses readiness, restored migration recovers');
}finally{await ctx.close();}
