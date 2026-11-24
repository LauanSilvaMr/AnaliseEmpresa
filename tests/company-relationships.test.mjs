import test from 'node:test';
import assert from 'node:assert/strict';
import { routeContract } from '../server/authorization.mjs';
import { portfolioTabs } from '../shared/portfolio-tabs.mjs';

const company = '12345678-1234-4234-8234-123456789abc';
const root = '/api/workflow/startups/' + company;

test('the 17 approved company profile sections remain ordered, with relationship areas permission-gated', () => {
  const onlyProfile = portfolioTabs(new Set(['startup.read']));
  assert.equal(onlyProfile.length, 17);
  for (const id of ['mensagens', 'engajamento', 'projetos'])
    assert.equal(onlyProfile.find(item => item.id === id)?.enabled, false, id + ' must not become public');
  const canManage = portfolioTabs(new Set(['startup.read', 'workflow.read', 'workflow.manage']));
  for (const id of ['mensagens', 'engajamento', 'projetos'])
    assert.equal(canManage.find(item => item.id === id)?.enabled, true, id);
});

test('company messaging routes require a matching company and an explicitly scoped read/write capability', () => {
  assert.deepEqual(routeContract('GET ' + root + '/messages'), {
    action: 'workflow.read', alternatives: ['enterprise.workflow.read'], startupId: company,
  });
  assert.deepEqual(routeContract('POST ' + root + '/messages', { body: 'hello' }), {
    action: 'workflow.manage', alternatives: ['enterprise.workflow.write'], startupId: company,
  });
  assert.equal(routeContract('GET /api/workflow/startups/../../private/messages'), null);
});

test('opportunities and engagement cannot inherit enterprise message writing privileges', () => {
  assert.deepEqual(routeContract('GET ' + root + '/engagement'), {
    action: 'workflow.read', alternatives: [], startupId: company,
  });
  assert.deepEqual(routeContract('GET ' + root + '/opportunities'), {
    action: 'workflow.read', alternatives: [], startupId: company,
  });
  assert.deepEqual(routeContract('POST ' + root + '/opportunities'), {
    action: 'workflow.manage', alternatives: [], startupId: company,
  });
  assert.deepEqual(routeContract('POST ' + root + '/opportunities/' + company + '/state'), {
    action: 'workflow.manage', alternatives: [], startupId: company,
  });
});

test('non-v2 sessions cannot reach the company relationship handler', async () => {
  const { handleCompanyRelationships } = await import('../server/company-relationship-api.mjs');
  const result = await handleCompanyRelationships({ actor: { v2: false }, path: root + '/messages' });
  assert.equal(result, false);
});

test('opportunity filters and creation reject ambiguous dates and out-of-range pages',async()=>{
 const { opportunityFilters,validOpportunityDate }=await import('../server/company-relationship-api.mjs');
 assert.deepEqual(opportunityFilters('/x?stage=CONTACT&category=PILOT&priority=HIGH&query=ABC&offset=100'),{stage:'CONTACT',category:'PILOT',priority:'HIGH',query:'ABC',offset:100});
 for(const q of ['offset=-1','offset=1','stage=BAD','priority=BAD','category=BAD'])assert.throws(()=>opportunityFilters('/x?'+q));
 assert.equal(validOpportunityDate('2028-02-29'),true);
 assert.equal(validOpportunityDate('2027-02-29'),false);
 assert.equal(validOpportunityDate('2027-02-30'),false);
 assert.equal(validOpportunityDate('0000-01-01'),false);
});

test('strategic intelligence and opportunity editing remain scoped and internal',()=>{
 for(const area of ['intelligence','intelligence/'+company,'opportunities/'+company+'/details'])assert.deepEqual(routeContract('POST '+root+'/'+area),{action:'workflow.manage',startupId:company});
 assert.deepEqual(routeContract('GET /api/workflow/intelligence'),{action:'workflow.read',any:true});
});
test('opportunity cursors cannot mix with a legacy offset',async()=>{const {opportunityFilters}=await import('../server/company-relationship-api.mjs');assert.equal(opportunityFilters('/x?cursor='+company).cursor,company);assert.throws(()=>opportunityFilters('/x?cursor=bad'));assert.throws(()=>opportunityFilters('/x?cursor='+company+'&offset=100'));});

test('directory and insights contracts distinguish shared and company-specific operations',()=>{
 for(const [route,expected] of [["GET /api/workflow/partners",{"action":"workflow.read","any":true}],["POST /api/workflow/partners",{"action":"workflow.manage","any":true}],["POST /api/workflow/partners/12345678-1234-4234-8234-123456789abc",{"action":"workflow.manage","any":true}],["GET /api/workflow/startups/12345678-1234-4234-8234-123456789abc/insights",{"action":"workflow.read","startupId":"12345678-1234-4234-8234-123456789abc"}],["POST /api/workflow/startups/12345678-1234-4234-8234-123456789abc/intelligence/12345678-1234-4234-8234-123456789abc/partner",{"action":"workflow.manage","startupId":"12345678-1234-4234-8234-123456789abc"}]])assert.deepEqual(routeContract(route),expected);
});

test('strategic CSV quotes fields and neutralizes spreadsheet formulas without changing numeric data',async()=>{
 const { csvCell,strategicCsv }=await import('../shared/intelligence-csv.mjs');
 for(const v of ['=1+1',' +CMD','\t@SUM(1)','\r-1','\uFEFF=1'])assert.equal(csvCell(v),'"\''+v+'"');
 assert.equal(csvCell(-3),'"-3"');assert.equal(csvCell('a"b'),'"a""b"');
 assert.equal(strategicCsv(['Título','Nota'],[['a; b',0]]),'\uFEFF"Título";"Nota"\r\n"a; b";"0"\r\n');
});

test('opportunity reference routes enforce company scoped access',()=>{
 const path='/api/workflow/startups/'+company+'/opportunities/'+company+'/references';assert.deepEqual(routeContract('GET '+path),{action:'workflow.read',startupId:company});assert.deepEqual(routeContract('POST '+path),{action:'workflow.manage',startupId:company});
});

test('notification pagination validates cursors and keeps the database scope',async()=>{
 const {notificationCursor,notificationPage}=await import('../server/operations-api.mjs');
 assert.equal(notificationCursor(new URLSearchParams()),null);
 assert.equal(notificationCursor(new URLSearchParams('cursor='+company)),company);
 for(const q of ['cursor=','cursor=bad','cursor='+company+'&cursor='+company])assert.throws(()=>notificationCursor(new URLSearchParams(q)));
 const calls=[],records=Array.from({length:101},(_,i)=>({id:String(i)}));
 const c={query:async(sql,args)=>{calls.push({sql,args});if(sql.startsWith('SELECT identity.context'))return {rows:[{context:'ENTERPRISE',company}]};if(sql.startsWith('SELECT 1'))return {rowCount:1};return {rows:records};}};
 const page=await notificationPage(c,company);
 assert.equal(page.items.length,100);assert.equal(page.nextCursor,'99');
 assert.deepEqual(calls[1].args,[company,company]);assert.deepEqual(calls[2].args,[company,company]);
 assert.match(calls[2].sql,/ORDER BY \(n\.resolved_at IS NULL\) DESC,n\.created_at DESC,n\.id DESC LIMIT 101/);
 await assert.rejects(()=>notificationPage({query:async sql=>sql.startsWith('SELECT identity.context')?{rows:[{context:'ENTERPRISE',company}]}:{rowCount:0}},company),e=>e.status===400||e.code==='INVALID_NOTIFICATION_CURSOR');
});

test('internal search validates literal terms and pagination and refuses enterprise contexts',async()=>{
 const {internalSearchFilters,internalSearchPage}=await import('../server/operations-api.mjs');
 assert.deepEqual(internalSearchFilters(new URLSearchParams('q=Sa%C3%BAde+Digital&kind=task&offset=50')),{terms:['saude','digital'],kind:'task',offset:50});
 for(const q of ['q=a','q=abc&kind=bad','q=abc&offset=1','q=abc&offset=10050','q=a+b+c+d+e+f+g+h+i'])assert.throws(()=>internalSearchFilters(new URLSearchParams(q)));
 let calls=0;await assert.rejects(()=>internalSearchPage({query:async()=>{calls++;return {rows:[{context:'ENTERPRISE'}]};}},{terms:['teste'],kind:'all',offset:0}),{status:403});assert.equal(calls,1);
 const input={terms:['%_','literal'],kind:'all',offset:0},queries=[],records=Array.from({length:51},(_,i)=>({id:String(i)}));
 const result=await internalSearchPage({query:async(sql,args)=>{queries.push({sql,args});return {rows:queries.length===1?[{context:'INTERNAL'}]:records};}},input);
 assert.equal(result.items.length,50);assert.equal(result.nextOffset,50);
 assert.deepEqual(queries[1].args,[input.terms,'all',0]);assert.match(queries[1].sql,/strpos\(/);assert.doesNotMatch(queries[1].sql,/%_/);assert.match(queries[1].sql,/LIMIT 51 OFFSET \$3/);
});
