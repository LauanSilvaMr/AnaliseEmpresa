// Real PostgreSQL smoke test: isolated networkless disposable container only.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { testRuntime } from './v2-test-runtime.mjs';

const ctx = await testRuntime(process.argv[2]);
const { root, request, session, sql } = ctx;
const start = (id, area) => '/workflow/startups/' + id + '/' + area;
const record = async (name, fn) => { await fn(); console.log('PASS COMPANY_RELATIONSHIP ' + name); };
let companyA, companyB;
try {
  const rootSession = await session('lsnADMIN');
  companyA = randomUUID(); companyB = randomUUID();
  await root.query("INSERT INTO adtis.startup(id,name,sector,city) VALUES($1,'Empresa sintética A','Teste','Fortaleza'),($2,'Empresa sintética B','Teste','Fortaleza')", [companyA, companyB]);

  await record('RLS_NO_DIRECT_TABLE_ACCESS', async () => {
    await assert.rejects(
      sql('lsnADMIN',rootSession.digest,c=>c.query('SELECT * FROM workflow.company_message')), { code: '42501' },
    );
    await assert.rejects(
      sql('lsnADMIN',rootSession.digest,c=>c.query('SELECT * FROM workflow.company_opportunity')), { code: '42501' },
    );
  });

  await record('INITIAL_STATE', async () => {
    const a = await request(start(companyA,'messages'),{cookie:rootSession.cookie,expected:200});
    assert.deepEqual(a.json.items,[]);
    const o = await request(start(companyA,'opportunities'),{cookie:rootSession.cookie,expected:200});
    assert.deepEqual(o.json.items,[]);
    const e = await request(start(companyA,'engagement'),{cookie:rootSession.cookie,expected:200});
    assert.equal(Number(e.json.messages30),0);
    assert.equal(Number(e.json.activeOpportunities),0);
  });

  let originalKey,originalMessageId,opportunityId;
  await record('PERSISTED_MESSAGE_AND_IDEMPOTENCY', async () => {
    originalKey=randomUUID();
    const a = await request(start(companyA,'messages'),{cookie:rootSession.cookie,method:'POST',key:originalKey,body:{body:'Mensagem institucional de teste'},expected:201});
    originalMessageId=a.json.id; assert.ok(originalMessageId);
    const replay=await request(start(companyA,'messages'),{cookie:rootSession.cookie,method:'POST',key:originalKey,body:{body:'Mensagem institucional de teste'},expected:201});
    assert.equal(replay.json.id,originalMessageId);
    const messages=await request(start(companyA,'messages'),{cookie:rootSession.cookie,expected:200});
    assert.equal(messages.json.items.length,1);
    assert.equal(messages.json.items[0].body,'Mensagem institucional de teste');
    assert.equal(messages.json.items[0].author_context,'INTERNAL');
  });

  await record('OPPORTUNITY_LIFECYCLE_AND_HISTORY', async () => {
    const added=await request(start(companyA,'opportunities'),{cookie:rootSession.cookie,method:'POST',body:{title:'Projeto piloto',partner:'Instituição parceira',description:'Avaliação de viabilidade',dueOn:'2027-02-20'},expected:201});
    opportunityId=added.json.id;assert.ok(opportunityId);
    const changed=await request(start(companyA,'opportunities')+'/'+opportunityId+'/state',{
      cookie:rootSession.cookie,method:'POST',body:{stage:'CONTACT',revision:1,reason:'Contato institucional inicial'},expected:200,
    });
    assert.equal(changed.json.revision,2);
    const list=await request(start(companyA,'opportunities'),{cookie:rootSession.cookie,expected:200});
    assert.equal(list.json.items.length,1); assert.equal(list.json.items[0].stage,'CONTACT');
    assert.equal(list.json.items[0].history.length,1);
    assert.equal(list.json.items[0].history[0].reason,'Contato institucional inicial');
  });

  await record('ENGAGEMENT_DERIVED_FROM_REAL_RECORDS', async () => {
    const e=await request(start(companyA,'engagement'),{cookie:rootSession.cookie,expected:200});
    assert.equal(Number(e.json.messages30),1);
    assert.equal(Number(e.json.activeOpportunities),1);
    assert.ok(e.json.timeline.some(x=>x.kind==='MESSAGE'));
    assert.ok(e.json.timeline.some(x=>x.kind==='OPPORTUNITY'));
    const other=await request(start(companyB,'engagement'),{cookie:rootSession.cookie,expected:200});
    assert.equal(Number(other.json.messages30),0);
    assert.equal(Number(other.json.activeOpportunities),0);
  });

  await root.query("INSERT INTO adtis.app_user(id,name,role,active) VALUES('company-external-test','Colaborador sintético','USUARIO',true)");
  const parent=(await root.query("SELECT id FROM identity.assignment WHERE user_id='lsnADMIN' AND parent_id IS NULL")).rows[0].id;
  await root.query("INSERT INTO identity.membership(user_id,startup_id,reference) VALUES('company-external-test',$1,$1)",[companyA]);
  await root.query("INSERT INTO identity.assignment(user_id,role,actions,context,scope_type,startup_id,scope_reference,parent_id,issued_by) VALUES('company-external-test','GESTOR_STARTUP',ARRAY['enterprise.workflow.read','enterprise.workflow.write'],'ENTERPRISE','STARTUP',$1,$1,$2,'lsnADMIN')",[companyA,parent]);
  const enterprise=await session('company-external-test','ENTERPRISE',companyA);

  await record('COMPANY_PARTICIPANT_CAN_READ_AND_SEND_MESSAGES', async () => {
    const visible=await request(start(companyA,'messages'),{cookie:enterprise.cookie,expected:200});
    assert.equal(visible.json.items.length,1);
    const sent=await request(start(companyA,'messages'),{cookie:enterprise.cookie,method:'POST',body:{body:'Resposta do colaborador'},expected:201});
    assert.ok(sent.json.id);
    const received=await request(start(companyA,'messages'),{cookie:rootSession.cookie,expected:200});
    assert.equal(received.json.items.length,2);
    assert.equal(received.json.items[1].author_context,'ENTERPRISE');
  });

  await record('CROSS_COMPANY_AND_INTERNAL_ONLY_ACCESS_DENIED', async () => {
    for(const url of [start(companyB,'messages'),start(companyA,'opportunities'),start(companyA,'engagement')]){
      const denied=await request(url,{cookie:enterprise.cookie});
      assert.ok([403,404].includes(denied.response.status), url+' => '+denied.response.status);
    }
    const denied=await request(start(companyB,'messages'),{cookie:enterprise.cookie,method:'POST',body:{body:'Tentativa não autorizada'}});
    assert.ok([403,404].includes(denied.response.status));
  });

  await record('REVOKED_WRITE_AND_CACHED_REPLAY_DENIED', async () => {
    const key=randomUUID();
    const old=await request(start(companyA,'messages'),{cookie:enterprise.cookie,method:'POST',key,body:{body:'Mensagem antes da revogação'},expected:201});
    assert.ok(old.json.id);
    await root.query("UPDATE identity.assignment SET actions=ARRAY['enterprise.workflow.read']::text[] WHERE user_id='company-external-test'");
    const replay=await request(start(companyA,'messages'),{cookie:enterprise.cookie,method:'POST',key,body:{body:'Mensagem antes da revogação'}});
    assert.ok([403,404].includes(replay.response.status),JSON.stringify(replay.json));
    const read=await request(start(companyA,'messages'),{cookie:enterprise.cookie,expected:200});
    assert.ok(read.json.items.length>=3);
  });
} finally {
  await ctx.close();
}
