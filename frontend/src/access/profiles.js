/** Operational profiles. API and PostgreSQL still authorize each operation. */
const viewerDashboards=Object.freeze([
 'visao','analises','empresas','ranking','acompanhamento','metodologia','diagnostico'
]);
const viewerActions=Object.freeze([
 'startup.read','document.read','workflow.read','evaluation.read','ranking.read',
 'reports.read','methodology.read','criteria.read','captacao.read','questionnaire.read'
]);
// Analista operacional (mesmo conjunto de shared/permissions.mjs roleActions.ANALISTA): opera a Central,
// triagem, cadastro e liberação de empresas; sem Gestão de Pessoas e Análise de Acessos.
const analystActions=Object.freeze([
 'startup.read','startup.create','startup.analysis.create','startup.profile.write','captacao.read','captacao.triage',
 'evaluation.reopen','evaluation.read','evaluation.triage','evaluation.edit','evaluation.flag','evaluation.comment',
 'evaluation.disec.edit','evaluation.submit_review','evaluation.review','evaluation.create','criteria.read',
 'methodology.read','registry.lookup','ranking.read','reports.read','document.read','document.request',
 'document.review','workflow.read','workflow.manage','questionnaire.read'
]);
export const ACCESS_PROFILES=Object.freeze({
 ANALISTA:Object.freeze({title:'Analista',dashboards:viewerDashboards,actions:analystActions}),
 ADMIN_DELEGADO:Object.freeze({title:'Administrador',dashboards:viewerDashboards,actions:viewerActions})
});
export function profileAllowsDashboard(session,id){
 const roles=(session?.assignments||[]).filter(a=>!a.revokedAt&&a.context==='INTERNAL').map(a=>a.role);
 if(roles.includes('SUPERADMIN'))return true;
 if(!roles.length)return true;
 // Áreas exclusivas do Superadmin: nenhum perfil operacional as recebe.
 if(['analytics','pessoas','usuarios','comunicados'].includes(id))return false;
 const profiles=roles.map(role=>ACCESS_PROFILES[role]).filter(Boolean);
 return !profiles.length||profiles.some(profile=>profile.dashboards.includes(id));
}
