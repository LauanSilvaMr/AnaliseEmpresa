const counts=['requests','emailVerified','securityCompleted','pendingEmail','pendingSecurity','pendingReview','approved','rejected'];
const number=value=>value.toLocaleString('pt-BR',{maximumFractionDigits:2});
function valid(report,days){
 return report?.periodDays===days&&counts.every(key=>Number.isSafeInteger(report[key])&&report[key]>=0)&&
  ['active','suspended','disabled'].every(key=>Number.isSafeInteger(report.accounts?.[key])&&report.accounts[key]>=0)&&
  (report.completionPercent===null||Number.isFinite(report.completionPercent)&&report.completionPercent>=0&&report.completionPercent<=100)&&
  (report.averageApprovalHours===null||Number.isFinite(report.averageApprovalHours)&&report.averageApprovalHours>=0)&&
  Number.isFinite(Date.parse(report.asOf))&&Number.isFinite(Date.parse(report.since));
}
export async function renderRegistrationMetrics({api,panel,node,label,can,isCurrent}){
 if(!['environment.read','account.read','superadmin.manage'].every(can))return;
 const root=panel('Identidade e cadastro'),period=node('select'),result=node('div');
 let sequence=0;
 for(const days of [7,30,90]){
  const option=node('option','Últimos '+days+' dias');option.value=String(days);period.append(option);
 }
 period.value='30';
 result.setAttribute('aria-live','polite');
 root.append(node('p','Acompanhe a conclusão dos cadastros institucionais e a análise administrativa.'),label('Período das solicitações',period),result);
 const stats=entries=>{
  const dl=node('dl',undefined,'integration-stats');
  for(const [term,value] of entries){const entry=node('div');entry.append(node('dt',term),node('dd',value));dl.append(entry);}
  return dl;
 };
 async function load(){
  const current=++sequence,days=Number(period.value);
  result.replaceChildren(node('p','Consultando indicadores…'));
  try{
   const report=await api('/api/identity/registration-metrics?days='+days);
   if(!isCurrent()||current!==sequence)return;
   if(!valid(report,days))throw Error('INVALID_REGISTRATION_METRICS');
   result.replaceChildren();
   result.append(node('p','Primeira solicitação nos últimos '+days+' dias. Situação atual desses cadastros; convites administrativos e contas legadas ficam fora desta coorte.','meta'));
   if(!report.requests)result.append(node('p','Nenhuma solicitação institucional no período.'));
   result.append(stats([
    ['Solicitações no período',number(report.requests)],
    ['Identidades verificadas',number(report.emailVerified)],
    ['Aguardando verificação',number(report.pendingEmail)],
    ['Aguardando definição de segurança',number(report.pendingSecurity)],
    ['Cadastros concluídos',number(report.securityCompleted)],
    ['Aguardando análise ou complemento',number(report.pendingReview)],
    ['Solicitações aprovadas',number(report.approved)],
    ['Solicitações rejeitadas',number(report.rejected)],
    ['Conclusão do cadastro',report.completionPercent===null?'Sem solicitações para calcular':number(report.completionPercent)+'%'],
    ['Tempo médio até a aprovação',report.averageApprovalHours===null?'Sem intervalo registrado':number(report.averageApprovalHours)+' horas'],
   ]));
   result.append(node('p','Conclusão significa credencial e consentimento registrados. Aprovação e permissões são decisões separadas. O tempo de aprovação começa na conclusão do cadastro.','meta'),
    node('h3','Estado global das contas'),node('p','Todas as contas, incluindo as legadas, independentemente do período selecionado.','meta'),
    stats([['Contas ativas',number(report.accounts.active)],['Contas suspensas',number(report.accounts.suspended)],['Contas desativadas',number(report.accounts.disabled)]]),
    node('p','Consulta em '+new Date(report.asOf).toLocaleString('pt-BR')+'. Provas expiradas ou revogadas ainda sem conta exigem nova verificação.','meta'));
  }catch{
   if(isCurrent()&&current===sequence)result.replaceChildren(node('p','Indicadores indisponíveis. Atualize o período para tentar novamente.'));
  }
 }
 period.onchange=()=>load();
 await load();
}
