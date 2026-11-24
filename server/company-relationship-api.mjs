import { transaction, mutation, shape } from './repository.mjs';
import { insist } from './domain.mjs';

const stages=['IDENTIFIED','CONTACT','NEGOTIATION','WON','LOST'];
const categories=['UNCLASSIFIED','PILOT','PARTNERSHIP','FUNDING','MARKET','TECHNICAL_SUPPORT','OTHER'];
const priorities=['LOW','NORMAL','HIGH'];
export function validOpportunityDate(v){
 return typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&v.slice(0,4)!=='0000'&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
}
export function opportunityFilters(url){
 const p=new URL(url,'http://localhost').searchParams;
 const stage=p.get('stage')||'',category=p.get('category')||'',priority=p.get('priority')||'',query=(p.get('query')||'').trim(),raw=p.get('offset')??'0';
 insist((!stage||stages.includes(stage))&&(!category||categories.includes(category))&&(!priority||priorities.includes(priority))&&query.length<=200&&/^\d{1,7}$/.test(raw)&&Number(raw)<=1000000&&Number(raw)%100===0,400,'INVALID_OPPORTUNITY_FILTER','Confira os filtros de oportunidades.');
 return {stage,category,priority,query,offset:Number(raw)};
}
// Company-scoped operations: the SECURITY DEFINER functions recheck the actor's
// current company context, permissions and portfolio scope in PostgreSQL.
export async function handleCompanyRelationships({ path, req, res, actor, reply, bodyOf, requestId }) {
  if (!actor.v2) return false;
  const match = path.match(/^\/api\/workflow\/startups\/([a-f0-9-]{36})\/(messages|opportunities|engagement)(?:\/([a-f0-9-]{36})\/state)?$/i);
  if (!match) return false;
  const [, startupId, kind, opportunityId] = match;
  const methods = {
    messages: { GET: true, POST: true },
    opportunities: { GET: !opportunityId, POST: true },
    engagement: { GET: !opportunityId },
  };
  insist(Boolean(methods[kind]?.[req.method]) && (!opportunityId || (kind === 'opportunities' && req.method === 'POST')),
    405, 'METHOD_NOT_ALLOWED', 'Método não permitido.');

  if (req.method === 'GET') {
    if(kind==='opportunities'){
      const f=opportunityFilters(req.url);
      const result=await transaction(actor,async c=>(await c.query('SELECT workflow.company_opportunity_page($1,$2,$3,$4,$5,$6) result',[startupId,f.query,f.stage,f.category,f.priority,f.offset])).rows[0].result);
      reply(res,200,result);return true;
    }
    const functionName = {
      messages: 'list_company_messages',
      opportunities: 'list_company_opportunities',
      engagement: 'company_engagement',
    }[kind];
    const result = await transaction(actor, async c =>
      (await c.query('SELECT workflow.' + functionName + '($1) result', [startupId])).rows[0].result
    );
    reply(res, 200, kind === 'engagement' ? result : { items: result });
    return true;
  }

  const body = await bodyOf(req);
  const response = await mutation(actor, req.method + ' ' + path,
    req.headers['idempotency-key'], body, requestId, async c => {
      if (kind === 'messages') {
        shape(body, ['body']);
        insist(typeof body.body === 'string' && body.body.trim().length >= 1 && body.body.trim().length <= 3000,
          422, 'INVALID_MESSAGE', 'Informe uma mensagem de até 3.000 caracteres.');
        const result = (await c.query('SELECT workflow.post_company_message($1,$2,$3) result',
          [startupId, body.body, requestId])).rows[0].result;
        return { status: 201, data: result };
      }
      if (opportunityId) {
        shape(body, ['stage', 'revision', 'reason']);
        insist(Number.isInteger(body.revision) && body.revision >= 1,
          422, 'INVALID_REVISION', 'Recarregue a oportunidade.');
        insist(typeof body.reason === 'string' && body.reason.trim().length >= 8 && body.reason.trim().length <= 1000,
          422, 'INVALID_REASON', 'A mudança exige justificativa entre 8 e 1.000 caracteres.');
        insist(['IDENTIFIED', 'CONTACT', 'NEGOTIATION', 'WON', 'LOST'].includes(body.stage),
          422, 'INVALID_STAGE', 'Etapa de oportunidade inválida.');
        const result = (await c.query('SELECT workflow.change_company_opportunity($1,$2,$3,$4,$5,$6) result',
          [startupId, opportunityId, body.stage, body.revision, body.reason, requestId])).rows[0].result;
        return { status: 200, data: result };
      }
      shape(body, ['title', 'partner', 'description', 'dueOn','category','priority']);
      insist(typeof body.title === 'string' && body.title.trim().length >= 3 && body.title.trim().length <= 180
        && (body.partner === undefined || (typeof body.partner === 'string' && body.partner.length <= 140))
        && (body.description === undefined || (typeof body.description === 'string' && body.description.length <= 2000))
        && (body.category===undefined||categories.includes(body.category))&&(body.priority===undefined||priorities.includes(body.priority))&&
        (body.dueOn === undefined || body.dueOn === '' || validOpportunityDate(body.dueOn)),
        422, 'INVALID_OPPORTUNITY', 'Confira os campos e a data da oportunidade.');
      const result = (await c.query('SELECT workflow.create_company_opportunity($1,$2::jsonb,$3) result',
        [startupId, JSON.stringify(body), requestId])).rows[0].result;
      return { status: 201, data: result };
    });
  reply(res, response.status, response.data,
    response.replayed ? { 'Idempotency-Replayed': 'true' } : {});
  return true;
}
