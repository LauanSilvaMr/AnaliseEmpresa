/** Operational profiles. API and PostgreSQL still authorize each operation. */
const viewerDashboards=Object.freeze([
 'visao','analises','empresas','ranking','acompanhamento','metodologia','diagnostico'
]);
const viewerActions=Object.freeze([
 'startup.read','document.read','workflow.read','evaluation.read','ranking.read',
 'reports.read','methodology.read','criteria.read','captacao.read','questionnaire.read'
]);
export const ACCESS_PROFILES=Object.freeze({
 ANALISTA:Object.freeze({title:'Analista',dashboards:viewerDashboards,actions:viewerActions}),
 ADMIN_DELEGADO:Object.freeze({title:'Administrador',dashboards:viewerDashboards,actions:viewerActions})
});
export function profileAllowsDashboard(session,id){
 const roles=(session?.assignments||[]).filter(a=>!a.revokedAt&&a.context==='INTERNAL').map(a=>a.role);
 if(roles.includes('SUPERADMIN'))return true;
 if(!roles.length)return true;
 if(id==='analytics'||id==='pessoas')return false;
 const profiles=roles.map(role=>ACCESS_PROFILES[role]).filter(Boolean);
 return !profiles.length||profiles.some(profile=>profile.dashboards.includes(id));
}
