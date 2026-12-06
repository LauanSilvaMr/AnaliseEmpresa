import {profileAllowsDashboard} from '../access/profiles.js';
/** Single presentation registry. Backend/RLS remain authoritative for every operation. */
export const GROUPS=Object.freeze([
 {id:'principal',title:'Operações principais'},
 {id:'intelligence',title:'Monitoramento e inteligência'}
]);
const GLOBAL_DASHBOARDS=new Set(['analytics','empresas']);
const entries=[
 ['visao','Visão Geral','visao-geral','principal','overview',['reports.read']],
 ['analises','Central de Análise','central-analise','principal','analyses',['evaluation.read']],
 // Dash Geral: todas as empresas, liberações, fase de cadastro e encaminhamentos em um só painel (escopo GLOBAL).
 ['empresas','Dash Geral de Empresas','dash-geral','principal',null,['startup.read','captacao.read','account.read']],
 ['ranking','Ranking Geral','ranking-geral','principal','ranking',['ranking.read']],
 ['acompanhamento','Acompanhamento 360°','acompanhamento-empresarial','principal','acompanhamento',['startup.read']],
 ['metodologia','Metodologia DISEC','metodologia-disec','principal','metodologia',['methodology.read','methodology.manage','criteria.manage']],
 ['analytics','Web Analytics Global','web-analytics','intelligence',null,['analytics.access','superadmin.manage']],
 ['diagnostico','Diagnóstico Empresarial','diagnostico-empresarial','intelligence',null,['captacao.read']],
 ['pessoas','Gestão de Pessoas','gestao-de-pessoas','intelligence','people',['account.read','invitation.create','team.manage','role.grant','account.sessions.revoke']],
];
export const DASHBOARDS=Object.freeze(entries.map(([id,title,slug,group,page,anyOf,allOf=[]],i)=>Object.freeze({
 id,title,slug,group,page,order:i+1,hash:'#'+slug,path:'/'+slug,protected:page!==null,anyOf:Object.freeze(anyOf),allOf:Object.freeze(allOf),
 // Painéis com página protegida (manifesto) vs. módulos independentes; escopo GLOBAL só onde a leitura é de toda a rede.
 global:GLOBAL_DASHBOARDS.has(id)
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
const legacyAreas={methods:'metodologia',filho:'diagnostico',child:'diagnostico'};
// Áreas de módulos administrativos removidos: o link antigo não abre mais nenhum destino.
const retiredAreas=new Set(['audit','health','integrations','caixas','mailboxes','institution','reports','client_portals','email_center','scheduler','webhooks','bulk_import','approvals','inspect','sla_benchmark']);
const legacyTabs={global_analytics:'analytics',child_diagnostics:'diagnostico'};
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
/** Resolve known routes only. No alternate-module fallback on permission denial. */
export function resolveDashboardRoute(input=''){
 let value=String(input);
 if(value.startsWith('http:')||value.startsWith('https:')){try{const url=new URL(value);value=url.hash||url.pathname+url.search;}catch{return null;}}
 if(value.startsWith('/#'))value=value.slice(1);
 const [route,search='']=value.split('?');const params=new URLSearchParams(search);
 let id;
 if(route==='#administracao'||route==='#administracao-disec'||route==='/pages/administracao-avancada.html'){
  if(retiredAreas.has(params.get('area')))return null;
  id=legacyAreas[params.get('area')]||'metodologia';
 }else if(route==='/web-analytics/index.html'){
  id=getDashboard(params.get('module'))?.id||legacyTabs[params.get('tab')]||'analytics';
 }else if(!route||route==='/')id='visao';
 else id=DASHBOARDS.find(d=>d.hash===route||d.path===route)?.id;
 // Módulos removidos (ex.: Relatórios Oficiais, Auditoria) não resolvem mais para nenhuma rota.
 if(!id||!getDashboard(id))return null;
 const companies=params.getAll('empresa');
 const companyId=companies.length===1&&uuid.test(companies[0])?companies[0].toLowerCase():null;
 // Links antigos com ?empresa= abriam Relatórios Oficiais, módulo removido: não há mais destino.
 if(companyId&&(route.startsWith('#administracao')||route==='/pages/administracao-avancada.html'))return null;
 const mailboxRequests=params.getAll('mailboxRequest');
 const mailboxRequestId=id==='mailboxes'&&mailboxRequests.length===1&&uuid.test(mailboxRequests[0])?mailboxRequests[0].toLowerCase():null;
 // ?empresa= abre o perfil da empresa no Dash Geral.
 return {id,companyId:id==='empresas'?companyId:null,...(mailboxRequestId?{mailboxRequestId}:{})};
}
export function moduleFrameUrl(id,{companyId,mailboxRequestId}={}){
 const d=getDashboard(id);if(!d||d.protected)throw Error('Dashboard independente inválido.');
 const params=new URLSearchParams({module:id});if(id==='empresas'&&companyId&&uuid.test(companyId))params.set('empresa',companyId);
 if(id==='mailboxes'&&mailboxRequestId&&uuid.test(mailboxRequestId))params.set('mailboxRequest',mailboxRequestId);
 return '/web-analytics/index.html?'+params;
}
export function dashboardHash(id,options={}){
 const d=getDashboard(id);if(!d)return null;
 const params=new URLSearchParams();
 if(id==='empresas'&&options.companyId&&uuid.test(options.companyId))params.set('empresa',options.companyId);
 if(id==='mailboxes'&&options.mailboxRequestId&&uuid.test(options.mailboxRequestId))params.set('mailboxRequest',options.mailboxRequestId);
 return d.hash+(params.size?'?'+params:'');
}
