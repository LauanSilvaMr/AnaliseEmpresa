import { internalDestination } from '../access/session-ui.js';
export function hasGlobal(session,action){
 return session?.activeContext?.type==='INTERNAL'&&Array.isArray(session.capabilities)&&session.capabilities.some(c=>c.action===action&&c.context==='INTERNAL'&&c.scope?.type==='GLOBAL');
}
export function prepareMethod(config){
 const m=structuredClone(config);
 if(m.weights?.maturity!==40||m.weights?.alignment!==40||m.weights?.readiness!==20)throw Error('Pesos institucionais devem ser 40%, 40% e 20%.');
 const ids=new Set();for(const c of m.criteria){if(!/^[a-z][a-z0-9_-]{0,59}$/.test(c.id)||ids.has(c.id))throw Error('Identificador de critério inválido ou repetido.');ids.add(c.id);}
 for(const p of ['maturity','alignment','readiness']){const cs=m.criteria.filter(c=>c.pillar===p);if(!cs.length||cs.some(c=>!Number.isFinite(c.weight)||c.weight<=0||c.weight>100)||Math.abs(cs.reduce((sum,c)=>sum+c.weight,0)-100)>1e-8)throw Error('Os pesos internos de cada pilar devem somar 100%.');}
 return m;
}
export function reportCompany(search){
 const value=new URLSearchParams(search).get('empresa');
 return typeof value==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value)?value.toLowerCase():null;
}
if(typeof document!=='undefined'){
 const $=id=>document.getElementById(id),content=$('content'),status=$('status');
 const rows=v=>Array.isArray(v)?v:[],node=(tag,text,cls)=>{const x=document.createElement(tag);if(text!==undefined)x.textContent=String(text??'');if(cls)x.className=cls;return x;};
 const pill={maturity:'Maturidade',alignment:'Alinhamento ao DISEC',readiness:'Prontidão'};
 const requestedCompany=reportCompany(location.search);
 let session=null,tab=requestedCompany?'reports':'methods',busy=false,generation=0;
 const can=a=>hasGlobal(session,a),notify=(m,e=false)=>{status.textContent=m;status.dataset.error=String(e);};
 const accountSlot=()=>sessionStorage.getItem('adtis-account-tab-v1')??'legacy';
 const accountUrl=path=>path+(path.includes('?')?'&':'?')+'account='+encodeURIComponent(accountSlot());
 async function api(path,body){const r=await fetch(path,{method:body===undefined?'GET':'POST',credentials:'same-origin',cache:'no-store',headers:{'X-ADTIS-Account':accountSlot(),...(body===undefined?{}:{'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()})},...(body===undefined?{}:{body:JSON.stringify(body)})});const data=await r.json().catch(()=>null);if(!r.ok||!data){const e=Error(data?.message||'Operação indisponível.');e.status=r.status;throw e;}return data;}
 function panel(title){const p=node('section',undefined,'panel');p.append(node('h2',title));content.append(p);return p;}
 function label(text,input){const w=node('label',text);input.setAttribute('aria-label',text);w.append(input);return w;}
 function input(value,type='text',max=120){const i=node('input');i.type=type;i.value=value??'';i.required=true;i.maxLength=max;return i;}
 function button(name,fn){const b=node('button',name,'secondary');b.type='button';b.onclick=fn;return b;}
 async function methods(){
  const currentGeneration=generation,p=panel('Metodologia e versões');
  const data=await api('/api/disec/methods');if(currentGeneration!==generation)return;
  const list=rows(data.items),current=list[0],version=current?.version??0;
  if(!current&&!data.initial){p.append(node('p','Nenhuma metodologia disponível.'));return;}
  let draft=structuredClone(current?.config||data.initial);
  const writable=can('methodology.manage')&&can('criteria.manage');
  p.append(node('p','Versão ativa: '+(version||'Ainda não publicada')+'. A ativação cria uma nova versão; avaliações anteriores são preservadas.'));
  const select=node('select');const init=node('option',current?'Versão '+version+' (ativa)':'Configuração inicial');init.value=String(version);select.append(init);
  for(const v of list.slice(1)){const o=node('option','Versão '+v.version+' — '+(v.config?.name||''));o.value=String(v.version);select.append(o);}p.append(label('Consultar versão',select));
  const editor=node('div');p.append(editor);
  function draw(readonly){
   editor.replaceChildren();const name=input(draft.name);name.disabled=readonly;name.oninput=()=>draft.name=name.value;editor.append(label('Nome da metodologia',name));
   const weights=node('p','Pesos institucionais: Maturidade 40% · Alinhamento 40% · Prontidão 20%. Cortes vigentes: '+draft.thresholds.maturity+' / '+draft.thresholds.alignment+'.');editor.append(weights);
   for(const [key,title] of Object.entries(pill)){
    const group=node('section',undefined,'panel');group.append(node('h3',title));const all=draft.criteria.filter(c=>c.pillar===key);
    for(const c of all){const row=node('div',undefined,'item'),grid=node('div',undefined,'field-grid');const n=input(c.name),w=input(c.weight,'number');w.min='0.01';w.max='100';w.step='0.01';const guidance=node('textarea');guidance.value=c.guidance||'';guidance.maxLength=2000;const required=node('input');required.type='checkbox';required.checked=c.required;required.style.cssText='width:24px;height:24px;justify-self:start';for(const el of [n,w,guidance,required])el.disabled=readonly;n.oninput=()=>c.name=n.value;w.oninput=()=>c.weight=w.value===''?NaN:Number(w.value);guidance.oninput=()=>c.guidance=guidance.value;required.onchange=()=>c.required=required.checked;row.append(node('p',c.id,'meta'));grid.append(label('Critério',n),label('Peso interno (%)',w),label('Orientação',guidance),label('Obrigatório',required));row.append(grid);if(!readonly&&all.length>1)row.append(button('Remover critério',()=>{draft.criteria=draft.criteria.filter(x=>x.id!==c.id);draw(false);}));group.append(row);}
    if(!readonly)group.append(button('Adicionar critério',()=>{let index=1;while(draft.criteria.some(c=>c.id===key+'_'+index))index++;draft.criteria.push({id:key+'_'+index,pillar:key,name:'Novo critério',weight:1,guidance:'',required:true});draw(false);}));editor.append(group);
   }
   const routes=node('section',undefined,'panel');routes.append(node('h3','Encaminhamentos'));for(const key of ['Converter','Desenvolver','Conectar','Nutrir']){const area=node('textarea');area.value=draft.routes[key];area.maxLength=1000;area.disabled=readonly;area.oninput=()=>draft.routes[key]=area.value;routes.append(label(key,area));}editor.append(routes);
   if(!readonly){const form=node('form'),reason=node('textarea');reason.required=true;reason.minLength=10;reason.maxLength=2000;const password=input('','password',1024);password.autocomplete='current-password';const save=node('button','Ativar nova versão');save.type='submit';form.append(label('Justificativa da alteração (mínimo 10 caracteres)',reason),label('Confirme sua senha',password),save);form.onsubmit=async e=>{e.preventDefault();if(busy)return;busy=true;save.disabled=true;try{const config=prepareMethod(draft);await api('/api/auth/reauthenticate',{password:password.value});password.value='';await api('/api/disec/methods',{config,baseVersion:version,reason:reason.value.trim()});notify('Nova versão registrada.');await render();}catch(e){notify(e.message,true);}finally{password.value='';busy=false;save.disabled=false;}};editor.append(form);}
  }
  draw(!writable);select.onchange=()=>{const selected=list.find(v=>v.version===Number(select.value));draft=structuredClone(selected?.config||data.initial);draw(!writable||Number(select.value)!==version);};
  if(can('methodology.simulate')){
   const sim=panel('Simulação de classificação'),form=node('form'),fields={};
   for(const [key,title] of Object.entries(pill)){const i=input('60','number');i.min='0';i.max='100';i.step='any';fields[key]=i;form.append(label(title+' (0 a 100)',i));}
   const b=node('button','Simular'),out=node('p');b.type='submit';form.append(b,out);sim.append(form);form.onsubmit=async e=>{e.preventDefault();if(busy)return;busy=true;b.disabled=true;try{const notes=Object.fromEntries(Object.entries(fields).map(([k,i])=>[k,Number(i.value)]));const r=await api('/api/disec/simulate',{config:prepareMethod(draft),notes});out.textContent='Nota final: '+r.final+' · '+r.status+' — '+r.route;}catch(e){out.textContent=e.message;}finally{busy=false;b.disabled=false;}};
  }
 }
 async function audit(){const gen=generation,p=panel('Histórico de auditoria');if(!can('audit.read')){p.append(node('p','Sem autorização.'));return;}const data=await api('/api/audit-events');if(gen!==generation)return;const list=rows(data.items);if(!list.length)p.append(node('p','Nenhum registro disponível.'));for(const e of list){const a=node('article',undefined,'item');a.append(node('h3',e.action||e.event||'Evento'),node('p',[e.created_at||e.at,e.actor_name||e.actor_id||e.actor,e.target||e.entity_id].filter(Boolean).join(' · ')));p.append(a);}}
 async function reports(){
  const gen=generation,p=panel('Relatórios DISEC');
  const allowed=rows(session?.capabilities).some(c=>c.action==='reports.read'&&c.context==='INTERNAL');if(!allowed){p.append(node('p','Sem autorização de relatórios.'));return;}
  const form=node('form'),grid=node('div',undefined,'field-grid'),search=input('','search'),version=input('','number'),state=node('select'),route=node('select'),result=node('div');
  let selectedCompany=requestedCompany,requestSequence=0;
  const mode=node('select'),since=input('','date'),until=input('','date');since.required=false;until.required=false;
  for(const [v,l] of [['current','Resultado mais recente por versão'],['history','Histórico de todas as avaliações']]){const o=node('option',l);o.value=v;mode.append(o);}
  search.required=false;version.required=false;version.min='1';version.step='1';
  if(selectedCompany){const selection=node('div',undefined,'row');selection.append(node('p','Relatório individual: empresa selecionada no Ranking.'),button('Mostrar todas as empresas',()=>{selectedCompany=null;history.replaceState(null,'',location.pathname);selection.remove();fetchRows();}));p.append(selection);}
  for(const [v,l] of [['','Todos os estados'],['PUBLISHED','Publicados'],['OFFICIAL','Aprovados'],['IN_REVIEW','Em revisão'],['INCOMPLETE','Incompletos'],['NOT_EVALUATED','Não avaliados'],['PRELIMINARY','Preliminares'],['PENDING','Pendentes']]){const o=node('option',l);o.value=v;state.append(o);}
  for(const v of ['','Converter','Desenvolver','Conectar','Nutrir']){const o=node('option',v||'Todas as trilhas');o.value=v;route.append(o);}
  grid.append(label('Empresa, setor ou município',search),label('Versão metodológica',version),label('Situação',state),label('Trilha',route),label('Exibição',mode),label('Criadas a partir de',since),label('Criadas até',until));
  const submit=node('button','Aplicar filtros');submit.type='submit';const exportLink=node('a','Exportar CSV (Excel / LibreOffice)','action secondary');exportLink.href=accountUrl('/api/v2/reports/export');const xlsxLink=node('a','Exportar Excel (.xlsx)','action secondary');const print=button('Imprimir / salvar PDF',()=>window.print());
  const controls=node('div',undefined,'row');controls.append(submit,xlsxLink,exportLink,print);form.append(grid,controls);p.append(form,result);
  const filters=()=>{const params=new URLSearchParams();if(selectedCompany)params.set('ids',selectedCompany);for(const [k,v] of [['q',search.value.trim()],['method',version.value],['status',state.value],['route',route.value],['mode',mode.value],['since',since.value],['until',until.value]])if(v)params.set(k,v);return params.toString();};
  async function fetchRows(){const seq=++requestSequence;const query=filters(),url='/api/v2/reports'+(query?'?'+query:'');submit.disabled=true;exportLink.removeAttribute('href');xlsxLink.removeAttribute('href');print.disabled=true;result.textContent='Consultando dados autorizados...';try{
   const data=await api(url);if(gen!==generation||seq!==requestSequence)return;result.replaceChildren();exportLink.href=accountUrl('/api/v2/reports/export'+(query?'?'+query:''));xlsxLink.href=accountUrl('/api/v2/reports/xlsx'+(query?'?'+query:''));print.disabled=false;
   result.append(node('p',rows(data.items).length+' registro(s) · notas de versões diferentes não são diretamente comparáveis.'));
   if(data.mode==='history')result.append(node('p','Evolução calculada apenas entre resultados publicados da mesma empresa e versão. Nenhuma posição é atribuída ao histórico.'));
   const status={PUBLISHED:'Publicado',OFFICIAL:'Aprovado',IN_REVIEW:'Em revisão',INCOMPLETE:'Incompleto',NOT_EVALUATED:'Não avaliado',PRELIMINARY:'Preliminar',PENDING:'Pendente'};
   for(const r of rows(data.items)){const a=node('article',undefined,'item');a.append(node('h3',r.name),node('p',[r.city,r.sector,'Versão '+(r.methodVersion??'não informada'),status[r.resultStatus]||r.resultStatus].filter(Boolean).join(' · ')));const show=v=>v==null?'Não informado':Number.isFinite(v)?v.toLocaleString('pt-BR',{maximumFractionDigits:4}):String(v);a.append(node('p','Nota: '+show(r.score)+' · Trilha: '+(r.route||'Não informada')),node('p','Maturidade: '+show(r.pillars?.maturity)+' · Alinhamento: '+show(r.pillars?.alignment)+' · Prontidão: '+show(r.pillars?.readiness)));if(data.mode==='history'){a.append(node('p','Avaliação: '+r.evaluationId+' · Criada em: '+String(r.createdAt||'Não informado').slice(0,10)),node('p','Publicação: '+(r.publicationAt?String(r.publicationAt).slice(0,10):'Não publicada')+' · Variação: '+(r.scoreDelta==null?'Não comparável':show(r.scoreDelta)+' pontos')));}result.append(a);}
   if(!rows(data.items).length)result.append(node('p','Nenhum registro corresponde aos filtros.'));
  }catch(e){if(gen===generation&&seq===requestSequence)result.textContent=e.message;}finally{if(seq===requestSequence)submit.disabled=false;}}
  form.onsubmit=e=>{e.preventDefault();fetchRows();};await fetchRows();
 }
 async function health(){const gen=generation,p=panel('Diagnóstico da aplicação');const d=await api('/api/health');if(gen!==generation)return;for(const [name,v] of [['API',d.status],['Banco de dados',d.database],['Conexão TLS',d.tlsVerified===true?'Verificada':'Não verificada'],['Modo de autenticação',d.mode]]){const a=node('article',undefined,'item');a.append(node('h3',name),node('p',v||'Não informado'));p.append(a);}p.append(node('p','O diagnóstico não testa a entrega de e-mails nem expõe credenciais.'));
 if(can('environment.read')){
  const integrations=panel('Integrações e IA'),note=node('p','Indicadores desde a inicialização desta instância da API. Não representam cotas comerciais, disponibilidade atual ou confirmação de entrega de e-mails.');integrations.append(note);
  const result=node('div');result.setAttribute('role','status');result.textContent='Consultando integrações…';integrations.append(result);
  try{
   const data=await api('/api/environment/integrations');if(gen!==generation)return;
   if(!Array.isArray(data.items))throw Error('Resposta de integrações inválida.');result.textContent='Monitoramento local desde '+new Date(data.since).toLocaleString('pt-BR');
   const labels={UNVERIFIED:'Sem consulta observada',SUCCESS_OBSERVED:'Último resultado observado: sucesso',ERROR_OBSERVED:'Último resultado observado: falha',CONFIG_PRESENT:'Configuração presente neste processo',CONFIG_INCOMPLETE:'Configuração incompleta neste processo',NOT_IMPLEMENTED:'Não implementada'};
   for(const r of data.items){const a=node('article',undefined,'item');a.append(node('h3',r.name),node('p',r.purpose),node('p',labels[r.status]||'Situação desconhecida'));
    if(r.provider)a.append(node('p','Provedor selecionado: '+r.provider));
    if(Number.isInteger(r.requests))a.append(node('p','Consultas: '+r.requests+' · Sucessos: '+r.success+' · Limites atingidos: '+r.rateLimited+' · Falhas: '+r.failures+' · Rejeitadas: '+r.rejected),node('p','Limites locais por minuto: '+r.perActor+' por usuário / '+r.perInstance+' por instância'),node('p','Último sucesso: '+(r.lastSuccessAt?new Date(r.lastSuccessAt).toLocaleString('pt-BR'):'Não observado')));
    a.append(node('p',r.scope));integrations.append(a);
   }
  }catch(e){if(gen!==generation)return;result.textContent='Diagnóstico das integrações indisponível.';}
 }
 if(can('registry.lookup')){
  const lookup=panel('Consulta de CEP · ViaCEP'),form=node('form'),cep=input('','text',9),result=node('div');cep.inputMode='numeric';cep.pattern='[0-9]{5}-?[0-9]{3}';result.setAttribute('role','status');
  const submit=node('button','Consultar CEP');submit.type='submit';form.append(label('CEP',cep),submit,result);lookup.append(form);
  form.onsubmit=async e=>{e.preventDefault();submit.disabled=true;result.textContent='Consultando endereço…';try{const d=await api('/api/registry/cep',{cep:cep.value});if(gen!==generation)return;result.replaceChildren(node('p',[d.street,d.neighborhood,d.city,d.state,d.postalCode].filter(Boolean).join(' · ')),node('p','Fonte: ViaCEP. Confira os dados antes de utilizar no cadastro. Nenhuma alteração foi gravada.'));}catch(e){result.textContent=e.message;}finally{submit.disabled=false;}};
 }}
 async function institution(){
  const gen=generation,p=panel('Configuração institucional');
  const data=await api('/api/v2/institution');if(gen!==generation)return;
  p.append(node('p',data.revision?'Revisão '+data.revision:'Configuração inicial'));
  const edit=can('superadmin.manage'),form=node('form'),grid=node('div',undefined,'field-grid');
  const name=input(data.name),email=input(data.supportEmail,'email');email.required=false;
  name.disabled=email.disabled=!edit;
  grid.append(label('Nome da instituição',name),label('E-mail de atendimento no Portal',email));
  form.append(grid);p.append(form);
  if(!edit)return;
  const password=input('','password'),save=node('button','Salvar configuração');
  password.autocomplete='current-password';save.type='submit';
  form.append(label('Confirme sua senha',password),save);
  form.onsubmit=async event=>{
   event.preventDefault();if(busy)return;
   busy=true;save.disabled=true;notify('');
   try{
    await api('/api/auth/reauthenticate',{password:password.value});
    await api('/api/v2/institution',{revision:data.revision,name:name.value,supportEmail:email.value.trim()||null});
    notify('Configuração institucional salva.');await render();
   }catch(error){notify(error.message,true);}
   finally{busy=false;save.disabled=false;password.value='';}
  };
 }
 async function render(){generation++;content.replaceChildren();for(const b of document.querySelectorAll('[data-tab]'))b.setAttribute('aria-current',b.dataset.tab===tab?'page':'false');try{await ({methods,audit,health,reports,institution})[tab]();}catch(e){notify(e.message,true);}}
 async function load(){session=await api('/api/session');const destination=internalDestination(session);if(destination){location.replace(destination);return;}if(!['methodology.manage','criteria.manage','audit.read','superadmin.manage','methodology.simulate'].some(can)&&!rows(session?.capabilities).some(c=>c.action==='reports.read'&&c.context==='INTERNAL')){content.replaceChildren(node('p','Acesso administrativo não autorizado.','panel'));document.body.dataset.adminState='denied';return;} $('identity').textContent=session.actor?.name||'Conta administrativa';const reportOnly=!['methodology.manage','criteria.manage','audit.read','superadmin.manage','methodology.simulate'].some(can);document.querySelector('[data-tab=institution]').hidden=reportOnly||!can('environment.read');document.querySelector('[data-tab=reports]').hidden=!rows(session.capabilities).some(c=>c.action==='reports.read'&&c.context==='INTERNAL');if(reportOnly){tab='reports';for(const name of ['methods','audit','health'])document.querySelector('[data-tab='+name+']').hidden=true;}document.body.dataset.adminState='ready';await render();}
 for(const b of document.querySelectorAll('[data-tab]'))b.onclick=()=>{if(document.body.dataset.adminState==='ready'&&!busy){tab=b.dataset.tab;notify('');render();}};
 $('reload').onclick=()=>{if(!busy)load().catch(e=>notify(e.message,true));};
 load().catch(e=>{document.body.dataset.adminState='error';notify(e.message,true);if(e.status===401)location.replace('/');});
}
