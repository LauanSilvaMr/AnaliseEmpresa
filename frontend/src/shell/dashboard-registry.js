import {profileAllowsDashboard} from '../access/profiles.js';
/** Single presentation registry. Backend/RLS remain authoritative for every operation. */
export const GROUPS=Object.freeze([
 {id:'principal',title:'Operações principais'},
 {id:'intelligence',title:'Monitoramento e inteligência'},
 {id:'governance',title:'Governança e segurança'},
 {id:'institutional',title:'Operações institucionais'},
 {id:'infrastructure',title:'Infraestrutura e integrações'}
]);
const entries=[
 ['visao','Visão Geral','visao-geral','principal','overview',['reports.read']],
 ['analises','Central de Análise','central-analise','principal','analyses',['evaluation.read']],
 ['pessoas','Gestão de Pessoas','gestao-de-pessoas','principal','people',['account.read','invitation.create','team.manage','role.grant','account.sessions.revoke']],
 ['ranking','Ranking Geral','ranking-geral','principal','ranking',['ranking.read']],
 ['acompanhamento','Acompanhamento 360°','acompanhamento-empresarial','principal','acompanhamento',['startup.read']],
 ['metodologia','Metodologia DISEC','metodologia-disec','principal','metodologia',['methodology.read','methodology.manage','criteria.manage']],
 ['analytics','Web Analytics Global','web-analytics','intelligence',null,['analytics.access','superadmin.manage']],
 ['diagnostico','Diagnóstico Empresarial','diagnostico-empresarial','intelligence',null,['captacao.read']],
 ['people_governance','Gestão de Pessoas e Convites','pessoas-convites','intelligence',null,['account.read']],
 ['audit','Auditoria e Segurança','auditoria-seguranca','governance',null,['audit.read']],
 ['health','Diagnóstico e Saúde','diagnostico-saude','governance',null,[],['environment.read','superadmin.manage']],
 ['institution','Gestão Institucional','gestao-institucional','governance',null,['environment.read']],
 ['approvals','Aprovações — Maker-Checker','aprovacoes','governance',null,['superadmin.manage']],
 ['reports','Relatórios Oficiais','relatorios-oficiais','governance',null,['reports.read']],
 ['mailboxes','Caixas Institucionais','caixas-institucionais','institutional',null,[],['account.read','superadmin.manage']],
 ['client_portals','Painéis de Clientes','paineis-clientes','institutional',null,['superadmin.manage']],
 ['email_center','E-mails e Entregas','emails-entregas','institutional',null,['superadmin.manage']],
 ['bulk_import','Importação em Lote','importacao-lote','institutional',null,[],['superadmin.manage','startup.analysis.create']],
 ['integrations','APIs e Integrações','apis-integracoes','infrastructure',null,['environment.read']],
 ['scheduler','Automação','automacao','infrastructure',null,['superadmin.manage']],
 ['sla_benchmark','SLA e Benchmarking','sla-benchmarking','infrastructure',null,['superadmin.manage']],
 ['webhooks','Webhooks — HMAC','webhooks','infrastructure',null,['superadmin.manage']],
 ['inspect','Inspeção Técnica — API','inspecao-tecnica','infrastructure',null,[],['superadmin.manage','startup.read','methodology.read']],
];
export const DASHBOARDS=Object.freeze(entries.map(([id,title,slug,group,page,anyOf,allOf=[]],i)=>Object.freeze({
 id,title,slug,group,page,order:i+1,hash:'#'+slug,path:'/'+slug,protected:i<6,anyOf:Object.freeze(anyOf),allOf:Object.freeze(allOf),
 global:id==='analytics'||(!['diagnostico','reports'].includes(id)&&i>=8)
})));
export function getDashboard(id){return DASHBOARDS.find(d=>d.id===id)||null;}
export function canAccessDashboard(session,id){
 const d=getDashboard(id);if(!d||!session)return false;
 if(!profileAllowsDashboard(session,id))return false;
 if(!Array.isArray(session.capabilities))return session.actor?.role==='ADMIN';
 if(session.activeContext?.type!=='INTERNAL')return false;
 const has=action=>session.capabilities.some(c=>c.action===action&&c.context==='INTERNAL'&&(!d.global||c.scope?.type==='GLOBAL'));
 return d.allOf.every(has)&&(!d.anyOf.length||d.anyOf.some(has));
}
const legacyAreas={methods:'metodologia',audit:'audit',health:'health',integrations:'integrations',caixas:'mailboxes',mailboxes:'mailboxes',institution:'institution',reports:'reports',filho:'diagnostico',child:'diagnostico',client_portals:'client_portals',email_center:'email_center',scheduler:'scheduler',sla_benchmark:'sla_benchmark',webhooks:'webhooks',bulk_import:'bulk_import',approvals:'approvals',inspect:'inspect'};
const legacyTabs={global_analytics:'analytics',child_diagnostics:'diagnostico',people_governance:'people_governance',admin_disec:'audit'};
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
/** Resolve known routes only. No alternate-module fallback on permission denial. */
export function resolveDashboardRoute(input=''){
 let value=String(input);
 if(value.startsWith('http:')||value.startsWith('https:')){try{const url=new URL(value);value=url.hash||url.pathname+url.search;}catch{return null;}}
 if(value.startsWith('/#'))value=value.slice(1);
 const [route,search='']=value.split('?');const params=new URLSearchParams(search);
 let id;
 if(route==='#administracao'||route==='#administracao-disec'||route==='/pages/administracao-avancada.html'){
  id=legacyAreas[params.get('area')]||'audit';
 }else if(route==='/web-analytics/index.html'){
  id=getDashboard(params.get('module'))?.id||legacyTabs[params.get('tab')]||'analytics';
 }else if(!route||route==='/')id='visao';
 else id=DASHBOARDS.find(d=>d.hash===route||d.path===route)?.id;
 if(!id)return null;
 const companies=params.getAll('empresa');
 const companyId=companies.length===1&&uuid.test(companies[0])?companies[0].toLowerCase():null;
 if(companyId&&(id==='reports'||route.startsWith('#administracao')||route==='/pages/administracao-avancada.html'))id='reports';
 const mailboxRequests=params.getAll('mailboxRequest');
 const mailboxRequestId=id==='mailboxes'&&mailboxRequests.length===1&&uuid.test(mailboxRequests[0])?mailboxRequests[0].toLowerCase():null;
 return {id,companyId:id==='reports'?companyId:null,...(mailboxRequestId?{mailboxRequestId}:{})};
}
export function moduleFrameUrl(id,{companyId,mailboxRequestId}={}){
 const d=getDashboard(id);if(!d||d.protected)throw Error('Dashboard independente inválido.');
 const params=new URLSearchParams({module:id});if(id==='reports'&&companyId&&uuid.test(companyId))params.set('empresa',companyId);
 if(id==='mailboxes'&&mailboxRequestId&&uuid.test(mailboxRequestId))params.set('mailboxRequest',mailboxRequestId);
 return '/web-analytics/index.html?'+params;
}
export function dashboardHash(id,options={}){
 const d=getDashboard(id);if(!d)return null;
 const params=new URLSearchParams();
 if(id==='reports'&&options.companyId&&uuid.test(options.companyId))params.set('empresa',options.companyId);
 if(id==='mailboxes'&&options.mailboxRequestId&&uuid.test(options.mailboxRequestId))params.set('mailboxRequest',options.mailboxRequestId);
 return d.hash+(params.size?'?'+params:'');
}
