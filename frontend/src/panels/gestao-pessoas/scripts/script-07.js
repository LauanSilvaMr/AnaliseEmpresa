/** ADTIS 2.0 — contrato de integração Superadmin (preparação, sem operações reais).
 *
 * Endpoints esperados (todos protegidos no SERVIDOR; jamais confiar no papel do HTML):
 * GET    /api/v1/superadmin/session
 * GET    /api/v1/superadmin/people
 * GET    /api/v1/superadmin/people/:id/permissions
 * PATCH  /api/v1/superadmin/people/:id/permissions
 * POST   /api/v1/superadmin/invitations
 * GET    /api/v1/superadmin/teams
 * GET    /api/v1/superadmin/requests
 * GET    /api/v1/superadmin/audit
 *
 * Resposta da sessão (exemplo):
 * { authenticated:true, role:"SUPERADMIN", mfaVerified:true,
 *   capabilities:["people:manage","permissions:manage","teams:manage",
 *                 "invitations:manage","requests:manage","audit:read"] }
 * Em produção: exigir sessão httpOnly+Secure+SameSite, CSRF nas mudanças,
 * autorização por endpoint, contexto organizacional, versionamento/ETag,
 * transação + trilha de auditoria e idempotência em convites.
 *
 * IMPORTANTE: Este arquivo é um PROTÓTIPO. Seus dados e mutações são locais;
 * mesmo com sessão válida, a interface permanece bloqueada em modo production
 * até ser ligada a operações reais e testadas. Veja guia de implementação.
 */
(function(){
  'use strict';
  const cfg=window.ADTIS_SUPERADMIN_CONFIG;
  const endpoints=Object.freeze({
    session:'/superadmin/session',people:'/superadmin/people',
    invitations:'/superadmin/invitations',teams:'/superadmin/teams',
    requests:'/superadmin/requests',audit:'/superadmin/audit'
  });
  const API_BASE=String(cfg.apiBaseUrl||'/api/v1').replace(/\/$/,'');
  async function request(path,opts={}){
    const {method='GET',body,version,idempotencyKey}=opts;
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),cfg.requestTimeoutMs||12000);
    const csrf=document.querySelector('meta[name="csrf-token"]')?.content;
    const headers={'Accept':'application/json'};
    if(body!==undefined){headers['Content-Type']='application/json'}
    if(csrf && method!=='GET'){headers['X-CSRF-Token']=csrf}
    if(version!==undefined && version!==null){headers['If-Match']=String(version)}
    if(idempotencyKey){headers['Idempotency-Key']=String(idempotencyKey)}
    try{
      const resp=await fetch(API_BASE+path,{
        method,credentials:'same-origin',mode:'same-origin',cache:'no-store',
        headers,body:body===undefined?undefined:JSON.stringify(body),signal:controller.signal
      });
      if(!resp.ok){
        const err=new Error('Serviço indisponível ou requisição rejeitada ('+resp.status+').');
        err.status=resp.status;throw err;
      }
      if(resp.status===204)return null;
      return resp.json();
    }finally{clearTimeout(timeout)}
  }
  function encodeId(id){return encodeURIComponent(String(id))}
  window.ADTIS_SUPERADMIN_API=Object.freeze({
    getSession:()=>request(endpoints.session),
    listPeople:()=>request(endpoints.people),
    getPermissions:(id)=>request(endpoints.people+'/'+encodeId(id)+'/permissions'),
    updatePermissions:(id,payload,version)=>request(endpoints.people+'/'+encodeId(id)+'/permissions',{method:'PATCH',body:payload,version}),
    createInvitation:(payload,idempotencyKey)=>request(endpoints.invitations,{method:'POST',body:payload,idempotencyKey}),
    listTeams:()=>request(endpoints.teams),
    listRequests:()=>request(endpoints.requests),
    listAudit:()=>request(endpoints.audit)
  });

  function setGate(state,title,message,status){
    document.documentElement.dataset.adtisAccess=state;
    document.getElementById('saGateTitle').textContent=title;
    document.getElementById('saGateMessage').textContent=message;
    document.getElementById('saGateStatus').textContent=status;
    const main=document.getElementById('inicio');if(main)main.inert=state!=='demo';
    const nav=document.querySelector('.topbar');if(nav)nav.inert=state!=='demo';
  }
  async function verifyAccess(){
    if(cfg.mode==='demo'){
      setGate('demo','','','');
      const mode=document.getElementById('saContextMode');if(mode)mode.textContent='Demonstração local';
      return;
    }
    if(cfg.mode!=='production'){
      setGate('denied','Modo de execução inválido',
        'O modo configurado não é reconhecido.', 'Use somente demo ou production.');return;
    }
    setGate('checking','Validando sessão administrativa',
      'Confirmando identidade, autenticação multifator e privilégios no servidor.',
      'Consultando serviço de sessão protegido.');
    try{
      const session=await window.ADTIS_SUPERADMIN_API.getSession();
      const caps=new Set(Array.isArray(session?.capabilities)?session.capabilities:[]);
      const must=['people:manage','permissions:manage','invitations:manage',
                  'teams:manage','requests:manage','audit:read'];
      if(session?.authenticated!==true || session?.role!=='SUPERADMIN' ||
         session?.mfaVerified!==true || !must.every(c=>caps.has(c))){
        setGate('denied','Acesso não autorizado',
          'É necessária uma sessão Superadmin válida, MFA concluído e permissões administrativas completas.',
          'Acesso negado. Verifique sua conta e as políticas do servidor.');return;
      }
      setGate('pending-integration','Autenticação validada · integração pendente',
        'O backend confirmou o perfil Superadmin. A interface de demonstração continua bloqueada para evitar que dados fictícios sejam confundidos com dados reais.',
        'Próximo passo: conectar as operações à API, persistência, auditoria e verificações de autorização do servidor.');
    }catch(e){
      setGate('denied','Não foi possível validar a sessão',
        'A central permanece bloqueada enquanto a autenticação e a autorização não forem confirmadas.',
        e?.status===401||e?.status===403?'Sessão expirada ou sem permissão.':'Serviço de autenticação indisponível.');
    }
  }
  document.getElementById('saGateRetry')?.addEventListener('click',verifyAccess);
  verifyAccess();
})();
