/** Operational profiles. API and PostgreSQL still authorize each operation. */
const analystActions=Object.freeze([
 'startup.read','evaluation.read','evaluation.create','evaluation.triage','evaluation.edit',
 'evaluation.flag','evaluation.comment','evaluation.disec.edit','evaluation.submit_review',
 'evaluation.review','ranking.read','reports.read','workflow.read','document.read',
 'methodology.read','methodology.simulate','criteria.read'
]);
export const ACCESS_PROFILES=Object.freeze({
 ANALISTA:Object.freeze({title:'Analista',dashboards:Object.freeze(['visao','analises','ranking','metodologia']),actions:analystActions}),
 ADMIN_DELEGADO:Object.freeze({title:'Administrador',dashboards:Object.freeze(['visao','analises','ranking','metodologia','diagnostico','analytics','empresas']),actions:Object.freeze([...analystActions,'captacao.read','captacao.triage','questionnaire.read','questionnaire.manage','analytics.access'])})
});
export function profileAllowsDashboard(session,id){
 const roles=(session?.assignments||[]).filter(a=>!a.revokedAt&&a.context==='INTERNAL').map(a=>a.role);
 if(roles.includes('SUPERADMIN'))return true;
 const profiles=roles.map(role=>ACCESS_PROFILES[role]).filter(Boolean);
 return !profiles.length||profiles.some(profile=>profile.dashboards.includes(id));
}
