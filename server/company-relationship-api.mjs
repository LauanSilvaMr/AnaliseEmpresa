import { transaction, mutation, shape } from './repository.mjs';
import { insist } from './domain.mjs';
import { strategicCsv } from '../shared/intelligence-csv.mjs';
import { checkLegalDocument } from '../shared/legal-document.mjs';
import { workbook } from './xlsx-report.mjs';

const stages=['IDENTIFIED','CONTACT','NEGOTIATION','WON','LOST'];
const categories=['UNCLASSIFIED','PILOT','PARTNERSHIP','FUNDING','MARKET','TECHNICAL_SUPPORT','OTHER'];
const priorities=['LOW','NORMAL','HIGH'];
// An optimistic revision conflict is a business conflict, not an internal failure.
async function relationshipMutation(...args){
 try{return await mutation(...args);}catch(e){if(e?.code==='40001'&&e.message==='STALE_REVISION')insist(false,409,'STALE_REVISION','O registro foi alterado. Atualize a consulta antes de tentar novamente.');throw e;}
}
export function validOpportunityDate(v){
 return typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&v.slice(0,4)!=='0000'&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
}
export function opportunityFilters(url){
 const p=new URL(url,'http://localhost').searchParams;
 const stage=p.get('stage')||'',category=p.get('category')||'',priority=p.get('priority')||'',query=(p.get('query')||'').trim(),raw=p.get('offset')??'0';
 insist((!stage||stages.includes(stage))&&(!category||categories.includes(category))&&(!priority||priorities.includes(priority))&&query.length<=200&&/^\d{1,7}$/.test(raw)&&Number(raw)<=1000000&&Number(raw)%100===0,400,'INVALID_OPPORTUNITY_FILTER','Confira os filtros de oportunidades.');
 const cursor=p.get('cursor');
 insist(cursor===null||(/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(cursor)&&Number(raw)===0),400,'INVALID_OPPORTUNITY_CURSOR','Cursor inválido.');
 return {stage,category,priority,query,offset:Number(raw),...(cursor?{cursor}:{})};
}
export function portfolioFilters(url){
 const p=new URL(url,'http://localhost').searchParams;
 const f=Object.fromEntries(['city','sector','vertical','route','trl','category','priority','owner','stage','from','to'].map(k=>[k,(p.get(k)||'').trim()]));
 insist(Object.values(f).every(v=>v.length<=200)&&['','Converter','Desenvolver','Conectar','Nutrir','UNKNOWN'].includes(f.route)&&['','1','2','3','4','5','6','7','8','9','UNKNOWN'].includes(f.trl)&&(!f.priority||priorities.includes(f.priority))&&(!f.stage||[...stages,'OPEN','FORMALIZED','RESOLVED','CLOSED'].includes(f.stage))&&(!f.from||validOpportunityDate(f.from))&&(!f.to||validOpportunityDate(f.to))&&(!f.from||!f.to||f.from<=f.to),400,'INVALID_PORTFOLIO_FILTER','Confira os filtros da carteira.');
 return f;
}
// Company-scoped operations: the SECURITY DEFINER functions recheck the actor's
// current company context, permissions and portfolio scope in PostgreSQL.
export async function handleCompanyRelationships({ path, req, res, actor, reply, bodyOf, requestId }) {
  if (!actor.v2) return false;
  const exportMatch=path.match(/^\/api\/workflow\/(?:startups\/([a-f0-9-]{36})\/)?intelligence-export$/);
  if(exportMatch){
    insist(req.method==='GET',405,'METHOD_NOT_ALLOWED','Método não permitido.');
    const sid=exportMatch[1]||null,p=new URL(req.url,'http://localhost').searchParams,kind=p.get('kind')||(sid?'OPPORTUNITIES':'METRICS'),q=(p.get('query')||'').trim(),stage=p.get('stage')||'',category=p.get('category')||'',priority=p.get('priority')||'',from=p.get('from')||null,to=p.get('to')||null;
    insist(q.length<=200&&category.length<=140&&(!priority||priorities.includes(priority))&&(!from||validOpportunityDate(from))&&(!to||validOpportunityDate(to))&&(!from||!to||from<=to)&&
      (sid?['OPPORTUNITIES','NEED','POTENTIAL','PARTNER','TRL','ALL','HISTORY'].includes(kind):['DIRECTORY','METRICS'].includes(kind))&&
      (!stage||(kind==='OPPORTUNITIES'?stages:kind==='METRICS'?[...stages,'OPEN','FORMALIZED','RESOLVED','CLOSED']:['OPEN','CONTACT','NEGOTIATION','FORMALIZED','RESOLVED','CLOSED']).includes(stage))&&
      (kind!=='METRICS'||!q)&&
      (sid||kind==='METRICS'||!stage&&!category&&!priority&&!from&&!to)&&(kind!=='HISTORY'||!stage&&!category&&!priority),400,'INVALID_EXPORT_FILTER','Confira os filtros da exportação.');
    const format=p.get('format')||'csv';insist(['csv','xlsx'].includes(format),400,'INVALID_EXPORT_FORMAT','Formato de exportação inválido.');
    const metricFilters=kind==='METRICS'?portfolioFilters(req.url):null;
    const result=await transaction(actor,async c=>{
      let rows,headers;
      if(kind==='METRICS'){
       const v=(await c.query('SELECT workflow.intelligence_portfolio($1::jsonb) result',[JSON.stringify(metricFilters)])).rows[0].result;
       headers=['Grupo','Indicador','Valor','Período'];rows=[['Carteira','Empresas',v.companies,''],['Carteira','Avaliadas',v.evaluated,''],['Carteira','Sem publicação',v.unpublished,''],['Carteira','Publicação sem acesso',v.publicationUnknown,''],['Carteira','Conversão (%)',v.conversion,''],['Carteira','Média até contato (dias)',v.avgContactDays,''],['Carteira','Média até negociação (dias)',v.avgNegotiationDays,''],['Carteira','Média até ganho (dias)',v.avgWonDays,''],['Carteira','Converter atual (revisar condições)',v.currentConverter,''],['Diretório','Instituições ativas',v.registeredPartners,''],...Object.entries(v.opportunities||{}).filter(([,n])=>typeof n!=='object').map(([k,v])=>['Oportunidades',k,v,'']),...Object.entries(v.strategic||{}).map(([k,v])=>['Estratégia',k,v,'']),...Object.entries({'Município':v.cities,'Setor':v.sectors,'Vertical declarada':v.verticals,'Trilha':v.routes,'TRL':v.trl,'Categoria de oportunidade':v.opportunities.categories,'Prioridade':v.opportunities.priorities,'Necessidade':v.needCategories}).flatMap(([group,values])=>Object.entries(values||{}).map(([k,n])=>[group,k,n,''])),...v.monthly.flatMap(m=>[['Evolução','Criadas',m.created,m.month],['Evolução','Ganhas',m.won,m.month]])];if(v.previousPeriod)rows.push(['Comparação','Oportunidades',v.previousPeriod.opportunities,v.previousPeriod.from+' a '+v.previousPeriod.to],['Comparação','Registros estratégicos',v.previousPeriod.strategic,v.previousPeriod.from+' a '+v.previousPeriod.to]);
      }else{
       rows=(await c.query('SELECT workflow.intelligence_export($1,$2,$3,$4,$5,$6,$7,$8) result',[sid,kind,q,stage,category,priority,from,to])).rows[0].result;
       headers=kind==='DIRECTORY'?['Instituição','CNPJ','Categoria','Categorias atendidas','Município','Competências','Situação','Atualização']:kind==='OPPORTUNITIES'?['Título','Categoria','Prioridade','Etapa','Parceiro','Responsável','Prazo','Objetivo','Próxima ação','Resultado','Criação','Atualização']:kind==='HISTORY'?['Tipo','Título','Justificativa','Responsável','Data']:['Tipo','Título','Categoria','Prioridade','Situação','Validação efetiva','Origem','Descrição','Responsável','Prazo','TRL','Metodologia','Resultado','Instituição','Criação','Atualização'];
      }
      insist(rows.length<=5000,413,'EXPORT_LIMIT','Mais de 5.000 registros. Refine os filtros.');
      const generatedAt=new Date().toISOString(),criteria=JSON.stringify(metricFilters?{kind,...metricFilters}:{kind,query:q,stage,category,priority,from,to,company:sid});
      const columns=['Gerado em','Origem','Critérios',...headers],values=rows.map(row=>[generatedAt,'ADTIS 2.0 / PostgreSQL',criteria,...row]);
      const csv=strategicCsv(columns,values);
      insist(Buffer.byteLength(csv,'utf8')<=20*1024*1024,413,'EXPORT_LIMIT','Arquivo maior que 20 MiB. Refine os filtros.');
      await c.query("SELECT identity.record_api_event('INTELLIGENCE_EXPORTED',$1,$2)",[sid||kind,requestId]);
      const meta={generatedAt,criteria:JSON.parse(criteria),count:rows.length,filename:'adtis-inteligencia-'+kind.toLowerCase()+'.'+format};
      if(format==='xlsx'){const bytes=workbook([columns,...values],'Inteligência');insist(bytes.length<=20*1024*1024,413,'EXPORT_LIMIT','Arquivo maior que 20 MiB. Refine os filtros.');return {...meta,base64:bytes.toString('base64')};}
      return {...meta,csv};
    });
    reply(res,200,result);return true;
  }
  const directory=path.match(/^\/api\/workflow\/partners(?:\/([a-f0-9-]{36}))?$/);
  const link=path.match(/^\/api\/workflow\/startups\/([a-f0-9-]{36})\/intelligence\/([a-f0-9-]{36})\/partner$/);
  const insights=path.match(/^\/api\/workflow\/startups\/([a-f0-9-]{36})\/insights$/);
  const isUuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
  const references=path.match(/^\/api\/workflow\/startups\/([a-f0-9-]{36})\/opportunities\/([a-f0-9-]{36})\/references$/);
  if(references){
    const [,company,opportunity]=references;
    if(req.method==='GET'){
      const p=new URL(req.url,'http://localhost').searchParams,kind=p.get('kind')||'',q=(p.get('query')||'').trim();
      insist(['','INSTITUTION','DOCUMENT','REFERRAL'].includes(kind)&&q.length<=200,400,'INVALID_REFERENCE_FILTER','Confira os filtros de vínculo.');
      const data=await transaction(actor,async c=>(await c.query('SELECT workflow.opportunity_context($1,$2,$3,$4) result',[company,opportunity,kind,q])).rows[0].result);
      reply(res,200,data);return true;
    }
    insist(req.method==='POST',405,'METHOD_NOT_ALLOWED','Método não permitido.');
    const body=await bodyOf(req);
    shape(body,['kind','referenceId','action','revision','reason']);
    insist(['INSTITUTION','DOCUMENT','REFERRAL'].includes(body.kind)&&isUuid(body.referenceId)&&['LINK','UNLINK'].includes(body.action)&&Number.isSafeInteger(body.revision)&&body.revision>0&&typeof body.reason==='string'&&body.reason.trim().length>=8&&body.reason.length<=1000,422,'INVALID_REFERENCE','Informe o vínculo, a revisão e uma justificativa válida.');
    const result=await relationshipMutation(actor,req.method+' '+path,req.headers['idempotency-key'],body,requestId,async c=>({status:200,data:(await c.query('SELECT workflow.save_opportunity_reference($1,$2,$3::jsonb,$4) result',[company,opportunity,JSON.stringify(body),requestId])).rows[0].result}));
    reply(res,result.status,result.data,result.replayed?{'Idempotency-Replayed':'true'}:{});return true;
  }
  if(insights){
    insist(req.method==='GET',405,'METHOD_NOT_ALLOWED','Método não permitido.');
    const result=await transaction(actor,async c=>(await c.query('SELECT workflow.intelligence_insights($1) result',[insights[1]])).rows[0].result);
    reply(res,200,result);return true;
  }
  if(directory&&req.method==='GET'&&!directory[1]){
    const p=new URL(req.url,'http://localhost').searchParams,q=(p.get('query')||'').trim(),cursor=p.get('cursor');
    insist(q.length<=200&&(cursor===null||isUuid(cursor)),400,'INVALID_PARTNER_CURSOR','Confira os filtros.');
    let result;try{result=await transaction(actor,async c=>(await c.query('SELECT workflow.partner_directory($1,$2) result',[q,cursor])).rows[0].result);}catch(e){if(e.message==='INVALID_PARTNER_CURSOR')insist(false,400,'INVALID_PARTNER_CURSOR','Página desatualizada. Retorne ao início.');throw e;}
    reply(res,200,result);return true;
  }
  if(directory||link){
    insist(req.method==='POST',405,'METHOD_NOT_ALLOWED','Método não permitido.');
    const body=await bodyOf(req),bounded=(v,min,max)=>typeof v==='string'&&v.trim().length>=min&&v.length<=max;
    if(link){shape(body,['partnerId','revision','reason']);insist((body.partnerId===null||isUuid(body.partnerId))&&Number.isSafeInteger(body.revision)&&body.revision>0&&bounded(body.reason,8,1000),422,'INVALID_PARTNER_LINK','Confira o vínculo, revisão e justificativa.');}
    else{
      shape(body,['name','legalId','category','profile','tags','privateContact','active','revision','reason']);
      const fields=['area','sectors','verticals','city','territory','competencies','specialties','technology','infrastructure','services','interests','availability','evidenceReference'];
      insist(bounded(body.name,3,180)&&bounded(body.category,1,140)&&(body.legalId===undefined||body.legalId===''||typeof body.legalId==='string'&&Boolean(checkLegalDocument('CNPJ',body.legalId)))&&
       (body.profile===undefined||body.profile&&typeof body.profile==='object'&&!Array.isArray(body.profile)&&Object.entries(body.profile).every(([k,v])=>fields.includes(k)&&bounded(v,0,2000)))&&
       (body.tags===undefined||Array.isArray(body.tags)&&body.tags.length<=30&&body.tags.every(v=>bounded(v,1,140)))&&(body.privateContact===undefined||bounded(body.privateContact,0,2000))&&
       (directory[1]?Number.isSafeInteger(body.revision)&&body.revision>0&&bounded(body.reason,8,1000)&&(body.active===undefined||typeof body.active==='boolean'):body.active===undefined&&body.revision===undefined),422,'INVALID_PARTNER','Confira os campos do parceiro, incluindo o CNPJ.');
      if(body.legalId)body.legalId=checkLegalDocument('CNPJ',body.legalId);
    }
    const response=await relationshipMutation(actor,req.method+' '+path,req.headers['idempotency-key'],body,requestId,async c=>{
      const result=link?(await c.query('SELECT workflow.link_institutional_partner($1,$2,$3,$4,$5,$6) result',[link[1],link[2],body.partnerId,body.revision,body.reason,requestId])).rows[0].result:(await c.query('SELECT workflow.save_institutional_partner($1,$2::jsonb,$3) result',[directory[1]||null,JSON.stringify(body),requestId])).rows[0].result;
      return {status:link||directory[1]?200:201,data:result};
    });reply(res,response.status,response.data,response.replayed?{'Idempotency-Replayed':'true'}:{});return true;
  }
  if(path==='/api/workflow/intelligence'){
    insist(req.method==='GET',405,'METHOD_NOT_ALLOWED','Método não permitido.');
    const filters=portfolioFilters(req.url);
    const result=await transaction(actor,async c=>(await c.query('SELECT workflow.intelligence_portfolio($1::jsonb) result',[JSON.stringify(filters)])).rows[0].result);
    reply(res,200,result);return true;
  }
  const owners=path.match(/^\/api\/workflow\/startups\/([a-f0-9-]{36})\/intelligence-owners$/);
  if(owners){insist(req.method==='GET',405,'METHOD_NOT_ALLOWED','Método não permitido.');const items=await transaction(actor,async c=>(await c.query('SELECT workflow.intelligence_owners($1) result',[owners[1]])).rows[0].result);reply(res,200,{items});return true;}
  const strategic=path.match(/^\/api\/workflow\/startups\/([a-f0-9-]{36})\/(intelligence)(?:\/([a-f0-9-]{36}))?$|^\/api\/workflow\/startups\/([a-f0-9-]{36})\/opportunities\/([a-f0-9-]{36})\/details$/);
  if(strategic){
    const sid=strategic[1]||strategic[4],id=strategic[3]||strategic[5]||null,details=Boolean(strategic[4]);
    if(req.method==='GET'&&!id&&!details){
      const p=new URL(req.url,'http://localhost').searchParams,q=(p.get('query')||'').trim(),kind=p.get('kind')||'',cursor=p.get('cursor');
      insist(q.length<=200&&['','NEED','POTENTIAL','PARTNER','TRL'].includes(kind)&&(cursor===null||/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(cursor)),400,'INVALID_INTELLIGENCE_FILTER','Confira os filtros.');
      let result;try{result=await transaction(actor,async c=>(await c.query('SELECT workflow.company_intelligence($1,$2,$3,$4) result',[sid,q,kind,cursor])).rows[0].result);}catch(e){if(e.message==='INVALID_INTELLIGENCE_FILTER')insist(false,400,'INVALID_INTELLIGENCE_FILTER','Página desatualizada. Retorne ao início.');throw e;}
      reply(res,200,result);return true;
    }
    insist(req.method==='POST',405,'METHOD_NOT_ALLOWED','Método não permitido.');
    const body=await bodyOf(req);
    const keys=details?['title','partner','description','category','priority','dueOn','objective','nextAction','result','ownerId','revision','reason']:['kind','category','title','description','source','priority','state','assessment','dueOn','opportunityId','evidenceId','trlLevel','methodVersion','result','ownerId','partnerContact','partnerInterest','partnerCompetencies','revision','reason'];
    shape(body,keys);
    const bounded=(v,max,min=0)=>typeof v==='string'&&v.trim().length>=min&&v.length<=max;
    const uuid=v=>v==null||v===''||typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
    insist(bounded(body.title,180,3)&&bounded(body.category,140,1)&&priorities.includes(body.priority)&&
      (body.dueOn==null||body.dueOn===''||validOpportunityDate(body.dueOn))&&
      ['description','result','objective','nextAction','source','methodVersion','partner','partnerContact','partnerInterest','partnerCompetencies','ownerId'].every(k=>body[k]===undefined||bounded(body[k],['partner','methodVersion','ownerId'].includes(k)?140:2000))&&
      (!id||(Number.isSafeInteger(body.revision)&&body.revision>0&&bounded(body.reason,1000,8))),
      422,'INVALID_INTELLIGENCE','Confira os campos e a revisão.');
    if(details)insist(categories.includes(body.category),422,'INVALID_OPPORTUNITY','Categoria inválida.');
    else insist(['NEED','POTENTIAL','PARTNER','TRL'].includes(body.kind)&&bounded(body.source,2000,3)&&['DECLARED','ANALYZED','VALIDATED'].includes(body.assessment)&&
      ['OPEN','CONTACT','NEGOTIATION','FORMALIZED','RESOLVED','CLOSED'].includes(body.state)&&uuid(body.opportunityId)&&uuid(body.evidenceId)&&
      (body.kind!=='TRL'||(Number.isInteger(body.trlLevel)&&body.trlLevel>=1&&body.trlLevel<=9&&bounded(body.methodVersion,140,1)))&&
      (body.assessment!=='VALIDATED'||Boolean(body.evidenceId)),
      422,'INVALID_INTELLIGENCE','Informe origem, estado e evidência quando validado.');
    const response=await relationshipMutation(actor,req.method+' '+path,req.headers['idempotency-key'],body,requestId,async c=>{
      const name=details?'edit_opportunity_details':'save_company_intelligence';
      const result=(await c.query('SELECT workflow.'+name+'($1,$2,$3::jsonb,$4) result',[sid,id,JSON.stringify(body),requestId])).rows[0].result;
      return {status:id?200:201,data:result};
    });
    reply(res,response.status,response.data,response.replayed?{'Idempotency-Replayed':'true'}:{});return true;
  }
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
      let result;try{result=await transaction(actor,async c=>(await c.query('SELECT workflow.company_opportunity_page($1,$2,$3,$4,$5,$6,$7) result',[startupId,f.query,f.stage,f.category,f.priority,f.offset,f.cursor||null])).rows[0].result);}catch(e){if(e.message==='INVALID_OPPORTUNITY_CURSOR')insist(false,400,'INVALID_OPPORTUNITY_CURSOR','Página desatualizada. Retorne ao início.');throw e;}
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
  const response = await relationshipMutation(actor, req.method + ' ' + path,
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
      shape(body, ['title', 'partner', 'description', 'dueOn','category','priority','ownerId','objective','nextAction','result']);
      insist(typeof body.title === 'string' && body.title.trim().length >= 3 && body.title.trim().length <= 180
        && (body.partner === undefined || (typeof body.partner === 'string' && body.partner.length <= 140))
        && (body.description === undefined || (typeof body.description === 'string' && body.description.length <= 2000))
        && (body.category===undefined||categories.includes(body.category))&&(body.priority===undefined||priorities.includes(body.priority))&&
        (body.ownerId===undefined||typeof body.ownerId==='string'&&body.ownerId.length<=140)&&['objective','nextAction','result'].every(k=>body[k]===undefined||typeof body[k]==='string'&&body[k].length<=2000)&&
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
