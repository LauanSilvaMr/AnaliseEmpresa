export const adminAreas = [
  {id:'methods',area:'methods',label:'Metodologia DISEC'},
  {id:'audit',area:'audit',label:'Auditoria'},
  {id:'health',area:'health',label:'Diagnóstico'},
  {id:'integrations',area:'integrations',label:'APIs e integrações'},
  {id:'mailboxes',area:'caixas',label:'Caixas institucionais'},
  {id:'institution',area:'institution',label:'Instituição'},
  {id:'reports',area:'reports',label:'Relatórios'},
  {id:'child',area:'filho',label:'Analítica do Sistema Filho'},
];
export const compactAdminLabels={methods:'DISEC',audit:'Auditoria',health:'Saúde',integrations:'APIs',mailboxes:'Caixas',institution:'Instituição',reports:'Relatórios',child:'Filho'};
export function adminDestination(search=''){
  const source=new URLSearchParams(search),params=new URLSearchParams();
  for(const key of ['area','empresa','mailboxRequest'])if(source.has(key))params.set(key,source.get(key));
  return '/#administracao'+(params.size?'?'+params:'');
}
export function adminTabs(session){
  if(session?.activeContext?.type!=='INTERNAL')return [];
  const can=action=>session.capabilities?.some(c=>c.action===action&&c.context==='INTERNAL'&&c.scope?.type==='GLOBAL');
  const admin=['methodology.manage','criteria.manage','audit.read','superadmin.manage','methodology.simulate'].some(can);
  const allowed={methods:admin,audit:admin,health:admin||can('environment.read'),integrations:can('environment.read'),
    mailboxes:can('account.read')&&can('superadmin.manage'),institution:can('environment.read'),child:can('captacao.read'),
    reports:session.capabilities?.some(c=>c.action==='reports.read'&&c.context==='INTERNAL')};
  return adminAreas.filter(a=>allowed[a.id]);
}
