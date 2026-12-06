(function(){
'use strict';
if(window.__adtisCadastroBridgeV2)return;
window.__adtisCadastroBridgeV2=true;
var $=function(id){return document.getElementById(id)};
var FORM_KEY='adtis-startup-draft-v3', step=0, maxVisited=0, pendente=null, contador=0, permissao=true, toastTimer=null, timeoutId=null, dirty=false, stored=false, logoData='', frozenScroll=0, backgroundLocked=false;
var lookupToken=null,lookupDocument='',lookupEpoch=0;
var steps=['Empresa','Contato','Acompanhamento','Revisão'];
var descriptions=[
 'Informe o nome, a área de atuação e uma pessoa de contato. Os demais dados podem ficar para depois.',
 'Site e preferências são opcionais. Se não souber, clique em Continuar.',
 'Se estiver em dúvida, mantenha as opções selecionadas e continue.',
 'Confira nome e contato antes de confirmar o cadastro.'
];
var ids=['adtis-new-name','adtis-new-sector','adtis-new-cnpj','adtis-new-other','adtis-new-stage','adtis-new-city','adtis-new-site','adtis-new-contact','adtis-new-role','adtis-new-email','adtis-new-phone','adtis-new-owner','adtis-new-priority','adtis-new-origin','adtis-new-notes','adtis-new-summary','adtis-new-foundation','adtis-new-model','adtis-new-audience','adtis-new-problem','adtis-new-channel','adtis-new-decision','adtis-new-contact-window','adtis-new-pilot','adtis-new-urgency','adtis-new-need'];
function setText(id,v){var e=$(id);if(e)e.textContent=String(v==null?'':v)}
function field(id){var e=$(id);return e?e.value.trim():''}
function opt(id){var e=$(id);return e&&e.selectedOptions.length?e.selectedOptions[0].textContent:''}
function goal(){var e=document.querySelector('#adtis-add-form input[name="objetivo"]:checked');return e?e.value:'Avaliação DISEC'}
function sector(){return field('adtis-new-sector')==='Outro'?field('adtis-new-other'):field('adtis-new-sector')}
function maskCnpj(v){return String(v||'').replace(/\D/g,'').slice(0,14).replace(/(\d{2})(\d)/,'$1.$2').replace(/(\d{3})(\d)/,'$1.$2').replace(/(\d{3})(\d)/,'$1/$2').replace(/(\d{4})(\d{1,2})$/,'$1-$2')}
function maskPhone(v){var x=String(v||'').replace(/\D/g,'').slice(0,11);if(x.length<=10)return x.replace(/(\d{2})(\d)/,'($1) $2').replace(/(\d{4})(\d)/,'$1-$2');return x.replace(/(\d{2})(\d)/,'($1) $2').replace(/(\d{5})(\d)/,'$1-$2')}
function logoMode(){var r=document.querySelector('#adtis-add-form input[name="adtis-logo-mode"]:checked');return r?r.value:'later'}
function brandUpdate(){
 var show=logoMode()==='now',btn=$('adtis-logo-file-label'),status=$('adtis-logo-status');if(btn)btn.hidden=!show;
 if(status)status.textContent=window.ADTIS_LIVE?'Envio de logo indisponível no cadastro inicial.':!show?'Você poderá enviar a marca posteriormente.':logoData?'Logo pronta para o cadastro.':'Selecione PNG, JPG ou WebP (até 3 MB).';
 var name=field('adtis-new-name').trim();var initials=name?name.split(/\s+/).slice(0,2).map(function(a){return a[0]}).join('').toUpperCase():'ST';
 ['adtis-logo-placeholder','adtis-aside-initials'].forEach(function(id){setText(id,initials)});
 [['adtis-logo-image','adtis-logo-placeholder'],['adtis-aside-logo-image','adtis-aside-initials']].forEach(function(pair){var img=$(pair[0]),fallback=$(pair[1]);if(img){img.hidden=!logoData;if(logoData)img.src=logoData;else img.removeAttribute('src')}if(fallback)fallback.hidden=!!logoData});
 setText('adtis-review-logo',logoData?'Logo adicionada':show?'Logo pendente':'Adicionar depois');setText('adtis-summary-logo',logoData?'Logo adicionada':show?'Logo pendente':'Adicionar depois');
 setText('adtis-review-site',field('adtis-new-site')||'Não informado');
}
function loadLogo(file){
 if(!file)return;
 if(!/^image\/(png|jpeg|webp)$/.test(file.type)||file.size>3000000){error('Selecione uma imagem PNG, JPG ou WebP de até 3 MB.');return}
 var reader=new FileReader();reader.onload=function(){
  var img=new Image();img.onload=function(){try{
    var c=document.createElement('canvas'),ratio=Math.min(1,250/Math.max(img.width,img.height));
    c.width=Math.max(1,Math.round(img.width*ratio));c.height=Math.max(1,Math.round(img.height*ratio));
    c.getContext('2d').drawImage(img,0,0,c.width,c.height);
    logoData=c.toDataURL('image/png');brandUpdate();dirty=true;stored=false;draftStatus('Alterações não salvas');error('');
  }catch(e){error('Não foi possível processar essa imagem.')}};
  img.onerror=function(){error('A imagem selecionada não pôde ser aberta.')};img.src=String(reader.result||'');
 };reader.onerror=function(){error('Não foi possível ler a imagem.')};reader.readAsDataURL(file)
}
function lockBackground(){
 if(backgroundLocked)return;frozenScroll=window.scrollY||document.documentElement.scrollTop||0;
 document.body.style.position='fixed';document.body.style.top=(-frozenScroll)+'px';document.body.style.left='0';document.body.style.right='0';document.body.style.width='100%';
 document.documentElement.style.overflow='hidden';backgroundLocked=true;
}
function unlockBackground(){
 if(!backgroundLocked)return;document.body.style.position='';document.body.style.top='';document.body.style.left='';document.body.style.right='';document.body.style.width='';
 document.documentElement.style.overflow='';backgroundLocked=false;window.scrollTo(0,frozenScroll);
}
function error(msg){var el=$('adtis-add-error');if(!el)return;el.textContent=msg||'';el.hidden=!msg}
function announce(msg){var el=$('adtis-cadastro-toast');if(!el)return;el.textContent=msg;el.hidden=false;if(toastTimer)clearTimeout(toastTimer);toastTimer=setTimeout(function(){el.hidden=true},5000)}
function draftStatus(msg){setText('adtis-draft-state',msg)}
function readDraft(){if(window.ADTIS_LIVE)return null;try{var v=localStorage.getItem(FORM_KEY);return v?JSON.parse(v):null}catch(e){return null}}
function saveDraft(){if(window.ADTIS_LIVE){error('Por segurança, cadastros reais não são salvos como rascunhos no navegador. Conclua o cadastro ou retorne depois.');return false}var data={version:3,step:step,fields:{},goal:goal(),logoMode:logoMode(),logoData:logoData,timestamp:new Date().toISOString()};ids.forEach(function(id){var el=$(id);if(el)data.fields[id]=el.value});try{localStorage.setItem(FORM_KEY,JSON.stringify(data));stored=true;dirty=false;draftStatus('Salvo neste navegador');announce('Rascunho salvo. Você pode sair e continuar depois.');return true}catch(e){try{var blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});var url=URL.createObjectURL(blob);var link=document.createElement('a');link.href=url;link.download='ADTIS_rascunho_startup.json';document.body.appendChild(link);link.click();link.remove();setTimeout(function(){URL.revokeObjectURL(url)},1000);stored=true;dirty=false;draftStatus('Arquivo de rascunho baixado');announce('Rascunho baixado. Para recuperar, use Abrir rascunho.');return true}catch(err){draftStatus('Não foi possível salvar o rascunho');error('O navegador bloqueou o salvamento do rascunho.');return false}}}
function removeDraft(){try{localStorage.removeItem(FORM_KEY)}catch(e){}stored=false}
function resetForm(){lookupEpoch++;lookupToken=null;lookupDocument='';var status=$('adtis-registry-status');if(status)status.textContent='';var apply=$('adtis-registry-apply');if(apply)apply.hidden=true;var results=$('adtis-registry-search-results');if(results)results.replaceChildren();var form=$('adtis-add-form');if(form)form.reset();logoData='';var file=$('adtis-new-logo');if(file)file.value='';var other=$('adtis-new-other-wrap');if(other)other.hidden=true;var fld=$('adtis-new-other');if(fld)fld.required=false;dirty=false;step=0;maxVisited=0;error('');updateSummary();brandUpdate();showStep(0)}
function restoreDraft(){var d=readDraft();if(!d||d.version!==3||!d.fields)return false;ids.forEach(function(id){var el=$(id);if(el&&Object.prototype.hasOwnProperty.call(d.fields,id))el.value=String(d.fields[id])});var radio=document.querySelector('#adtis-add-form input[name="objetivo"][value="'+String(d.goal||'Avaliação DISEC').replace(/"/g,'')+'"]');if(radio)radio.checked=true;var lr=document.querySelector('#adtis-add-form input[name="adtis-logo-mode"][value="'+(d.logoMode==='now'?'now':'later')+'"]');if(lr)lr.checked=true;logoData=typeof d.logoData==='string'&&d.logoData.startsWith('data:image/png;base64,')?d.logoData:'';updateOther();brandUpdate();stored=true;dirty=false;maxVisited=Math.min(3,Math.max(0,Number(d.step)||0));showStep(maxVisited);draftStatus('Rascunho recuperado');return true}
function importDraft(d){if(window.ADTIS_LIVE)throw Error('Importação local indisponível no modo real.');if(!d||d.version!==3||!d.fields||typeof d.fields!=='object')throw Error('Formato de rascunho inválido');ids.forEach(function(id){var el=$(id);if(el&&Object.prototype.hasOwnProperty.call(d.fields,id)&&typeof d.fields[id]==='string')el.value=d.fields[id].slice(0,900)});var chosen=Array.prototype.slice.call(document.querySelectorAll('#adtis-add-form input[name="objetivo"]')).find(function(x){return x.value===d.goal});if(chosen)chosen.checked=true;var lr=document.querySelector('#adtis-add-form input[name="adtis-logo-mode"][value="'+(d.logoMode==='now'?'now':'later')+'"]');if(lr)lr.checked=true;logoData=typeof d.logoData==='string'&&d.logoData.startsWith('data:image/png;base64,')?d.logoData:'';updateOther();brandUpdate();stored=true;dirty=false;maxVisited=Math.min(3,Math.max(0,Number(d.step)||0));showStep(maxVisited);draftStatus('Rascunho importado');announce('Rascunho carregado com sucesso.')}
function updateOther(){var visible=field('adtis-new-sector')==='Outro';var wrap=$('adtis-new-other-wrap'),other=$('adtis-new-other');if(wrap)wrap.hidden=!visible;if(other){other.required=visible;if(!visible)other.value=''}}
function updateIntakeCoverage(){
 var checks=[
  ['identificação',Boolean(field('adtis-new-cnpj')||field('adtis-new-cpf'))],
  ['endereço',Boolean(field('adtis-new-city')&&field('adtis-registry-cep'))],
  ['responsável',Boolean(field('adtis-new-contact')&&field('adtis-new-email')&&field('adtis-new-phone'))],
  ['estágio e modelo',Boolean(field('adtis-new-stage')&&field('adtis-new-model'))],
  ['problema e necessidade',Boolean(field('adtis-new-problem')&&field('adtis-new-need'))]
 ];
 var pending=checks.filter(function(check){return !check[1]}).map(function(check){return check[0]});
 setText('adtis-intake-coverage','Completude do cadastro: '+((checks.length-pending.length)*100/checks.length)+'%. '+(pending.length?'Para complementar: '+pending.join(', ')+'. ':'Todos os grupos preenchidos. ')+'A nota DISEC é calculada durante a avaliação.');
}
function updateSummary(){updateIntakeCoverage();setText('adtis-summary-name',field('adtis-new-name')||'Nova startup');setText('adtis-summary-sector',sector()||'Setor ainda não informado');setText('adtis-summary-owner',opt('adtis-new-owner')||'Atribuir depois');setText('adtis-summary-priority',field('adtis-new-priority')||'Normal');setText('adtis-summary-origin',field('adtis-new-origin')||'Captação direta');setText('adtis-summary-goal',goal());
 setText('adtis-summary-stage',field('adtis-new-stage')||'A definir');setText('adtis-summary-city',field('adtis-new-city')||'Não informada');var pairs={'adtis-review-name':field('adtis-new-name')||'—','adtis-review-sector':sector()||'—','adtis-review-cnpj':field('adtis-new-cnpj')||'Não informado','adtis-review-city':field('adtis-new-city')||'Não informada','adtis-review-stage':field('adtis-new-stage')||'Não informado','adtis-review-contact':field('adtis-new-contact')||'—','adtis-review-email':field('adtis-new-email')||'—','adtis-review-phone':field('adtis-new-phone')||'—','adtis-review-owner':opt('adtis-new-owner')||'Atribuir depois','adtis-review-priority':field('adtis-new-priority')||'Normal','adtis-review-origin':field('adtis-new-origin')||'Captação direta','adtis-review-goal':goal(),'adtis-review-foundation':field('adtis-new-foundation')||'Não informado','adtis-review-model':field('adtis-new-model')||'Não informado','adtis-review-audience':field('adtis-new-audience')||'Não informado','adtis-review-problem':field('adtis-new-problem')||'Não informado','adtis-review-channel':field('adtis-new-channel')||'Sem preferência','adtis-review-decision':field('adtis-new-decision')||'Não informado','adtis-review-pilot':field('adtis-new-pilot')||'Não informado','adtis-review-need':field('adtis-new-need')||'Não informado','adtis-review-urgency':field('adtis-new-urgency')||'A definir'};Object.keys(pairs).forEach(function(id){setText(id,pairs[id])});brandUpdate()}
function showStep(n){step=Math.max(0,Math.min(3,n));maxVisited=Math.max(maxVisited,step);document.querySelectorAll('#adtis-add-dialog [data-step-panel]').forEach(function(el){el.hidden=Number(el.getAttribute('data-step-panel'))!==step});document.querySelectorAll('#adtis-add-dialog [data-step-button]').forEach(function(el){var i=Number(el.getAttribute('data-step-button'));el.dataset.active=String(i===step);el.dataset.done=String(i<step);el.disabled=i>maxVisited;if(i===step)el.setAttribute('aria-current','step');else el.removeAttribute('aria-current')});setText('adtis-step-count','Etapa '+(step+1)+' de 4');var bar=$('adtis-wizard-progress');if(bar)bar.style.width=((step+1)*25)+'%';setText('adtis-aside-title',step===3?'Pronto para cadastrar':'Próxima etapa');setText('adtis-aside-message',descriptions[step]);var btn=$('adtis-wizard-back'),next=$('adtis-wizard-next'),send=$('adtis-wizard-submit');if(btn){btn.hidden=step===0;btn.textContent='Voltar'}if(next)next.hidden=step===3;if(send)send.hidden=step!==3;var scroll=$('adtis-wizard-scroll');if(scroll)scroll.scrollTop=0;updateSummary();error('')}
function validStep(n){var panel=document.querySelector('#adtis-add-dialog [data-step-panel="'+n+'"]');if(!panel)return false;var elems=Array.prototype.slice.call(panel.querySelectorAll('input,select,textarea'));for(var i=0;i<elems.length;i++){var el=elems[i];if(el.disabled||el.closest('[hidden]'))continue;if(!el.checkValidity()){showStep(n);error(el.id==='adtis-new-cpf'?'Informe o CPF do responsável legal quando a empresa não tiver CNPJ.':'Confira o campo destacado antes de continuar.');el.reportValidity();el.focus();return false}}if(n===0){var name=field('adtis-new-name'),sec=sector(),cnpj=field('adtis-new-cnpj').replace(/\D/g,'');if(name.length<2||sec.length<2){showStep(n);error('Informe um nome e um setor válidos.');return false}if(cnpj&&cnpj.length!==14){showStep(n);error('Informe um CNPJ com 14 dígitos ou deixe o campo em branco.');$('adtis-new-cnpj').focus();return false}var phone=field('adtis-new-phone').replace(/\D/g,'');if(phone.length<10||phone.length>11){showStep(n);error('Informe um telefone válido com DDD.');$('adtis-new-phone').focus();return false}}return true}
function nextStep(){if(!validStep(step))return;showStep(step+1)}
function closeModal(force){if(pendente)return;var dialog=$('adtis-add-dialog');if(!dialog||!dialog.open)return;if(!force&&dirty&&!stored&&!window.confirm('Há alterações não salvas. Deseja sair sem salvar o rascunho?'))return;dialog.close();unlockBackground();resetForm()}
function mountRegistry(){
 if(!window.ADTIS_LIVE)return;
 for(const id of ['adtis-new-vertical-wrap','adtis-new-technology-wrap','adtis-evidence-intake']){const fieldWrap=$(id);if(fieldWrap)fieldWrap.hidden=false;}
 // The server assigns the initial analysis to the authenticated creator; demo identities and logo uploads are not supported here.
 var owner=$('adtis-new-owner');
 if(owner&&!owner.dataset.realSetup){owner.dataset.realSetup='true';var initial=document.createElement('option');initial.value='';initial.textContent='Responsável pelo cadastro (atribuição inicial)';owner.replaceChildren(initial);owner.disabled=true;}
 var nowLogo=document.querySelector('#adtis-add-form input[name="adtis-logo-mode"][value="now"]');if(nowLogo)nowLogo.disabled=true;
 var laterLogo=document.querySelector('#adtis-add-form input[name="adtis-logo-mode"][value="later"]');if(laterLogo)laterLogo.checked=true;
 var year=$('adtis-new-foundation');if(year)year.max=String(new Date().getFullYear());
 var session=window.adtisApiReal?.getSession();
 var allowed=session?.activeContext?.type==='INTERNAL'&&session.capabilities?.some(function(c){return c.action==='registry.lookup'});
 var city=$('adtis-new-city'),cnpj=$('adtis-new-cnpj');
 var cpfWrap=$('adtis-new-cpf-wrap'),cpf=$('adtis-new-cpf');
 if(cnpj&&cpfWrap&&cpf&&!cpf.dataset.realSetup){
  cpf.dataset.realSetup='true';
  var syncDocument=function(){
   var hasCnpj=Boolean(cnpj.value.trim());
   cpfWrap.hidden=hasCnpj;cpf.disabled=hasCnpj;cpf.required=!hasCnpj;
   if(hasCnpj)cpf.value='';
  };
  cnpj.addEventListener('input',syncDocument);
  $('adtis-add-form').addEventListener('reset',function(){queueMicrotask(syncDocument)});
  syncDocument();
 }
 if(!city||!cnpj||$('adtis-registry-assist'))return;
 var wrap=document.createElement('div');wrap.id='adtis-registry-assist';wrap.className='adtis-wizard-field';wrap.style.gridColumn='1/-1';
 var make=function(tag,text){var el=document.createElement(tag);if(text)el.textContent=text;return el};
 var title=make('strong','Identificação e endereço complementar');wrap.append(title);
 var desc=make('p','Informe um CNPJ ou CEP válido para consultar os dados automaticamente. Revise as informações antes de salvar.');desc.style.margin='6px 0';wrap.append(desc);
 var field=function(id,label,max){var box=make('div');box.className='adtis-wizard-field';var lab=make('label',label);lab.htmlFor=id;var input=make('input');input.id=id;input.maxLength=max;box.append(lab,input);wrap.append(box);return input};
 var legal=field('adtis-registry-legal','Razão social',160),cep=field('adtis-registry-cep','CEP',9),uf=field('adtis-registry-uf','UF',2),address=field('adtis-registry-address','Endereço completo',300);
 cep.inputMode='numeric';cep.pattern='[0-9]{5}-?[0-9]{3}';uf.pattern='[A-Z]{2}';uf.addEventListener('input',function(){uf.value=uf.value.toUpperCase()});
 var controls=make('div');controls.style.cssText='display:flex;flex-wrap:wrap;gap:8px;margin-top:10px';
 var status=make('p');status.id='adtis-registry-status';status.setAttribute('role','status');status.style.cssText='overflow-wrap:anywhere;margin:8px 0';
 var apply=make('button','Aplicar sugestões aos campos vazios');apply.type='button';apply.id='adtis-registry-apply';apply.hidden=true;
 var result=null,fingerprint=null,lookupTimer=null,activeLookup=null,runCnpj=null,currentCnpj='';
 var autoValues=new Map(),cepValues=new Map(),applying=false;
 var cepTimer=null,cepController=null,cepRevision=0,currentCep='',cepButton=null;
 var cepStatus=make('p');cepStatus.id='adtis-cep-status';cepStatus.setAttribute('role','status');
 cepStatus.style.cssText='overflow-wrap:anywhere;margin:8px 0';cepStatus.hidden=true;
 function showCep(message){cepStatus.textContent=message;cepStatus.hidden=!message}
 function cancelCep(){
  clearTimeout(cepTimer);cepTimer=null;cepRevision++;
  if(cepController)cepController.abort();cepController=null;
  if(cepButton)cepButton.disabled=false;
  showCep('');
 }
 function clearCepValues(){
  cepValues.forEach(function(value,el){if(el.value===value)el.value=''});cepValues.clear();
 }
 function validCnpj(value){
  if(!/^\d{14}$/.test(value)||/^(\d)\1{13}$/.test(value))return false;
  function digit(part,weights){var sum=[...part].reduce(function(n,c,i){return n+Number(c)*weights[i]},0),r=sum%11;return r<2?0:11-r}
  return digit(value.slice(0,12),[5,4,3,2,9,8,7,6,5,4,3,2])===Number(value[12])&&digit(value.slice(0,13),[6,5,4,3,2,9,8,7,6,5,4,3,2])===Number(value[13]);
 }
 function invalidate(){
  clearTimeout(lookupTimer);lookupTimer=null;
  if(activeLookup)activeLookup.abort();
  lookupEpoch++;result=null;fingerprint=null;apply.hidden=true;status.textContent='';
 }
 function clear(){
  invalidate();cancelCep();clearCepValues();lookupToken=null;lookupDocument='';
  autoValues.forEach(function(value,el){if(el.value===value)el.value=''});
  autoValues.clear();currentCep=cep.value.replace(/\D/g,'');updateSummary();brandUpdate();
 }
 [legal,city,uf,cep,address,$('adtis-new-name'),year].filter(Boolean).forEach(function(el){
  el.addEventListener('input',function(){if(!applying){autoValues.delete(el);cepValues.delete(el)}});
 });
 cnpj.addEventListener('input',function(){
  var digits=cnpj.value.replace(/\D/g,'');
  if(digits===currentCnpj)return;
  currentCnpj=digits;clear();
  if(!allowed||digits.length!==14)return;
  if(!validCnpj(digits)){status.textContent='CNPJ inválido. Confira os números.';return}
  var epoch=lookupEpoch;
  status.textContent='CNPJ válido. Preparando consulta cadastral…';
  lookupTimer=setTimeout(function(){
   if(epoch===lookupEpoch&&$('adtis-add-dialog').open&&cnpj.value.replace(/\D/g,'')===digits)runCnpj?.();
  },400);
 });
 async function consultCep(){
  var digits=cep.value.replace(/\D/g,'');
  if(!allowed||!$('adtis-add-dialog').open)return;
  cancelCep();
  if(digits.length!==8){showCep('Informe um CEP de oito dígitos.');return}
  var controller=new AbortController(),revision=cepRevision;cepController=controller;
  cepButton.disabled=true;showCep('Consultando CEP…');
  try{
   var data=await window.adtisApiReal.request('/api/registry/cep',{method:'POST',signal:controller.signal,body:{cep:digits}});
   if(revision!==cepRevision||controller.signal.aborted||!$('adtis-add-dialog').open||cep.value.replace(/\D/g,'')!==digits)return;
   if(!data||typeof data.city!=='string'||typeof data.state!=='string')throw Error('Resposta de CEP inválida.');
   applying=true;
   try{[[city,data.city],[uf,data.state]].forEach(function(pair){
    var el=pair[0],value=pair[1].trim();
    if(!el.value.trim()&&value){
     el.value=el.maxLength>0?value.slice(0,el.maxLength):value;
     cepValues.set(el,el.value);
     el.dispatchEvent(new Event('input',{bubbles:true}));
    }
   })}finally{applying=false}
   showCep('CEP consultado. '+[data.source,data.street,data.neighborhood,data.city,data.state].filter(Boolean).join(' · ')+'. Confira o endereço completo e informe o número do imóvel.');
  }catch(e){
   if(revision===cepRevision&&!controller.signal.aborted)showCep((e.message||'Consulta de CEP indisponível.')+' Continue com o preenchimento manual.');
  }finally{if(cepController===controller){cepController=null;cepButton.disabled=false}}
 }
 cep.addEventListener('input',function(){
  var digits=cep.value.replace(/\D/g,'');
  if(applying){currentCep=digits;return}
  if(digits===currentCep)return;
  currentCep=digits;cancelCep();clearCepValues();
  [city,uf,address].forEach(function(el){
   if(autoValues.has(el)){if(el.value===autoValues.get(el))el.value='';autoValues.delete(el)}
  });
  updateSummary();
  if(allowed&&digits.length===8)cepTimer=setTimeout(consultCep,400);
 });
 $('adtis-add-form').addEventListener('reset',function(){currentCnpj='';clear();currentCep=''});
 if(allowed){
  var searchBox=make('div');searchBox.className='adtis-wizard-field';
  var searchLabel=make('label','Localizar empresa por nome');searchLabel.htmlFor='adtis-registry-query';
  var searchInput=make('input');searchInput.id='adtis-registry-query';searchInput.maxLength=100;searchInput.placeholder='Razão social ou nome fantasia';
  var searchButton=make('button','Pesquisar empresa');searchButton.type='button';
  var searchResults=make('div');searchResults.id='adtis-registry-search-results';searchResults.setAttribute('aria-live','polite');
  var attribution=make('a','Fonte: Consulta Data Stone');attribution.href='https://www.datastone.com.br/consulta';attribution.target='_blank';attribution.rel='noopener noreferrer';
  searchBox.append(searchLabel,searchInput,searchButton,searchResults,attribution);wrap.append(searchBox);
  var searchSequence=0;
  searchInput.addEventListener('input',function(){searchSequence++;searchResults.replaceChildren()});
  searchButton.onclick=async function(){
   var q=searchInput.value.trim(),seq=++searchSequence,epoch=lookupEpoch;searchResults.textContent='Consultando fonte pública…';searchButton.disabled=true;
   try{
    var data=await window.adtisApiReal.request('/api/registry/search',{method:'POST',body:{query:q}});
    if(seq!==searchSequence||epoch!==lookupEpoch||!$('adtis-add-dialog').open||searchInput.value.trim()!==q)return;
    searchResults.replaceChildren();
    if(!Array.isArray(data.items)||!data.items.length){searchResults.textContent='Nenhum resultado. Você pode preencher o CNPJ manualmente.';return;}
    for(var item of data.items){
     if(!/^\d{14}$/.test(item.cnpj||''))continue;
     (function(candidate){
      var row=make('div');row.style.cssText='padding:10px 0;border-bottom:1px solid #e1eae6;overflow-wrap:anywhere';
      row.append(make('strong',candidate.legalName),make('p',[maskCnpj(candidate.cnpj),candidate.tradeName,candidate.city,candidate.state,candidate.status].filter(Boolean).join(' · ')));
      var use=make('button','Usar CNPJ '+maskCnpj(candidate.cnpj));use.type='button';
      use.onclick=function(){if(cnpj.value.replace(/\D/g,'')&&cnpj.value.replace(/\D/g,'')!==candidate.cnpj){status.textContent='O CNPJ já está preenchido. Apague-o antes de selecionar outra empresa.';return;}cnpj.value=maskCnpj(candidate.cnpj);cnpj.dispatchEvent(new Event('input',{bubbles:true}));searchResults.replaceChildren();status.textContent='CNPJ selecionado. A consulta cadastral será automática.';};
      row.append(use);searchResults.append(row);
     })(item);
    }
   }catch(e){if(seq===searchSequence&&epoch===lookupEpoch)searchResults.textContent=(e.message||'Pesquisa indisponível.')+' Continue manualmente.';}
   finally{searchButton.disabled=false;}
  };
  var lookup=function(kind){
   var btn=make('button',kind==='cnpj'?'Consultar CNPJ':'Consultar CEP');btn.type='button';
   var sequence=0;
   async function consult(){
    var input=kind==='cnpj'?cnpj:cep,digits=input.value.replace(/\D/g,'');
    if(digits.length!==(kind==='cnpj'?14:8)||(kind==='cnpj'&&!validCnpj(digits))){status.textContent='Confira o documento antes da consulta.';return}
    clearTimeout(lookupTimer);lookupTimer=null;
    if(activeLookup)activeLookup.abort();
    var controller=new AbortController();activeLookup=controller;
    var epoch=++lookupEpoch,requestId=++sequence;
    result=null;fingerprint=null;apply.hidden=true;status.textContent='Consultando fonte cadastral…';btn.disabled=true;
    if(kind==='cnpj'){lookupToken=null;lookupDocument=''}
    try{
     var data=await window.adtisApiReal.request('/api/registry/'+kind,{method:'POST',signal:controller.signal,body:kind==='cnpj'?{document:digits}:{cep:digits}});
     if(epoch!==lookupEpoch||controller.signal.aborted||!$('adtis-add-dialog').open||input.value.replace(/\D/g,'')!==digits)return;
     result=kind==='cnpj'?data.registry:data;
     if(!result)throw Error('Fonte sem dados.');
     fingerprint={kind,digits};
     if(kind==='cnpj'&&data.lookupToken){lookupToken=data.lookupToken;lookupDocument=digits}
     if(kind==='cnpj')apply.onclick();
     else{
      status.textContent=[result.source,result.street,result.neighborhood,result.city,result.state,result.postalCode].filter(Boolean).join(' · ')+'. Confira as sugestões.';
      apply.hidden=false;
     }
    }catch(e){if(epoch===lookupEpoch&&!controller.signal.aborted)status.textContent=(e.message||'Consulta indisponível.')+' Continue com o preenchimento manual.'}
    finally{if(requestId===sequence)btn.disabled=false;if(activeLookup===controller)activeLookup=null}
   }
   btn.onclick=consult;if(kind==='cnpj')runCnpj=consult;return btn;
  };
  cepButton=make('button','Consultar CEP');cepButton.type='button';cepButton.onclick=consultCep;
  controls.append(lookup('cnpj'),cepButton,apply);
  apply.onclick=function(){
   if(!result||!fingerprint)return;
   var kind=fingerprint.kind,input=kind==='cnpj'?cnpj:cep;
   if(input.value.replace(/\D/g,'')!==fingerprint.digits){invalidate();return}
   var pairs=[[legal,result.legalName],[city,result.city],[uf,result.state],[cep,result.postalCode],[address,result.address]];
   if(kind==='cnpj'){
    pairs.push([$('adtis-new-name'),result.tradeName||result.legalName]);
    if(/^\d{4}-\d{2}-\d{2}$/.test(result.foundationDate||''))pairs.push([year,result.foundationDate.slice(0,4)]);
    var enteredCep=cep.value.replace(/\D/g,''),sourceCep=String(result.postalCode||'').replace(/\D/g,'');
    if(enteredCep&&enteredCep!==sourceCep)pairs=pairs.filter(function(pair){return ![city,uf,cep,address].includes(pair[0])});
   }
   else pairs=pairs.filter(function(p){return p[0]!==address});
   applying=true;
   try{pairs.forEach(function(pair){
    var el=pair[0],value=pair[1];
    if(el&&!el.value.trim()&&typeof value==='string'&&value.trim()){
     el.value=el.maxLength>0?value.slice(0,el.maxLength):value;
     if(kind==='cnpj')autoValues.set(el,el.value);
     el.dispatchEvent(new Event('input',{bubbles:true}));
    }
   })}finally{applying=false}
   apply.hidden=true;
   status.textContent=(kind==='cnpj'?'Dados cadastrais preenchidos nos campos vazios. ':'Sugestões aplicadas aos campos vazios. ')+
    [result.source,result.status,result.cnaeDescription].filter(Boolean).join(' · ')+
    '. Confira as informações antes de salvar.';
  };
 }
 wrap.append(controls,status,cepStatus);(cpfWrap||cnpj.closest('.adtis-wizard-field')).after(wrap);
 // Real customer data is never persisted by the old demo draft mechanisms.
 for(var id of ['adtis-save-draft','adtis-load-draft']){var el=$(id);if(el)el.hidden=true;}
}

function openModal(){mountRegistry();var d=$('adtis-add-dialog');if(!d){announce('Formulário indisponível. Reabra o HTML.');return}if(!permissao){announce('Seu perfil não tem permissão para adicionar startups.');return}resetForm();restoreDraft();if(!d.open){try{d.showModal();lockBackground()}catch(e){error('O navegador não conseguiu abrir a janela de cadastro.');return}}if(step===0){var el=$('adtis-new-cnpj');if(el)el.focus()}else{var panel=document.querySelector('#adtis-add-dialog [data-step-panel="'+step+'"]');if(panel){var first=panel.querySelector('input:not([type="radio"]),select,textarea');if(first)first.focus()}}}
function buildStartup(){return {nome:field('adtis-new-name').replace(/\s+/g,' '),setor:sector(),cnpj:field('adtis-new-cnpj').replace(/\D/g,''),cpf:field('adtis-new-cpf'),vertical:field('adtis-new-vertical'),technology:field('adtis-new-technology'),contato:field('adtis-new-contact'),email:field('adtis-new-email'),telefone:field('adtis-new-phone'),analista:field('adtis-new-owner'),observacoes:field('adtis-new-notes'),estagio:field('adtis-new-stage'),site:field('adtis-new-site'),cargo:field('adtis-new-role'),prioridade:field('adtis-new-priority'),origem:field('adtis-new-origin'),cidade:field('adtis-new-city'),objetivo:goal(),logo:logoData,logoEscolha:logoMode(),resumo:field('adtis-new-summary'),fundacao:field('adtis-new-foundation'),modelo:field('adtis-new-model'),publico:field('adtis-new-audience'),problema:field('adtis-new-problem'),canal:field('adtis-new-channel'),decisor:field('adtis-new-decision'),periodoContato:field('adtis-new-contact-window'),piloto:field('adtis-new-pilot'),prazo:field('adtis-new-urgency'),necessidade:field('adtis-new-need'),legalName:field('adtis-registry-legal'),postalCode:field('adtis-registry-cep'),state:field('adtis-registry-uf'),address:field('adtis-registry-address'),lookupToken:lookupDocument===field('adtis-new-cnpj').replace(/\D/g,'')?lookupToken:null}}
function submit(){if(pendente)return;for(var i=0;i<3;i++){if(!validStep(i))return}showStep(3);
 if(window.ADTIS_LIVE){
  var realButton=$('adtis-wizard-submit');
  if(realButton){realButton.disabled=true;realButton.textContent='Salvando no PostgreSQL...'}
  pendente=String(++contador);
  const draft=buildStartup(),title=field('adtis-evidence-title'),reference=field('adtis-evidence-source');
  if(title||reference)draft.evidence=[{type:field('adtis-evidence-type'),title,reference}];
  window.adtisCriarStartupReal(draft).then(function(created){
   pendente=null;
   if(realButton){realButton.disabled=false;realButton.textContent='Adicionar à fila'}
   removeDraft();dirty=false;stored=false;closeModal(true);
   announce('Startup cadastrada com sucesso no PostgreSQL.');
   void window.adtisApiReal.refresh().then(()=>window.adtisConcluirCadastroReal?.(created,draft));
  }).catch(function(ex){
   pendente=null;
   if(realButton){realButton.disabled=false;realButton.textContent='Adicionar à fila'}
   error(ex.message||'Falha ao salvar a startup na API. Nenhum cadastro local foi criado.');
  });
  return;
 }
var fr=$('adtis-analises-frame');if(!fr||!fr.contentWindow){error('A Central de Análises ainda não está pronta para concluir o cadastro.');return}var btn=$('adtis-wizard-submit');if(btn){btn.disabled=true;btn.textContent='Cadastrando...'}pendente=String(++contador);fr.contentWindow.postMessage({tipo:'adtis:registrar-startup',id:pendente,startup:buildStartup()},'*');if(timeoutId)clearTimeout(timeoutId);timeoutId=setTimeout(function(){if(!pendente)return;pendente=null;if(btn){btn.disabled=false;btn.textContent='Adicionar à fila'}error('Não foi possível confirmar o cadastro. Tente novamente.')},6500)}
function permissionCheck(){var frame=$('adtis-analises-frame');if(frame&&frame.contentWindow)frame.contentWindow.postMessage({tipo:'adtis:consultar-permissao'},'*')}
// Captura delegada: continua funcional mesmo se o painel reconstruir seus botões.
document.addEventListener('click',function(e){var el=e.target instanceof Element?e.target.closest('#adtis-home-add-btn,#adtis-add-close,#adtis-add-cancel,#adtis-wizard-back,#adtis-wizard-next,#adtis-save-draft,#adtis-load-draft,#adtis-add-dialog [data-step-button]'):null;if(!el)return;e.preventDefault();var id=el.id;if(id==='adtis-home-add-btn')openModal();else if(id==='adtis-add-close'||id==='adtis-add-cancel')closeModal(false);else if(id==='adtis-wizard-back'){if(step===0)closeModal(false);else showStep(step-1)}else if(id==='adtis-wizard-next')nextStep();else if(id==='adtis-save-draft')saveDraft();else if(id==='adtis-load-draft'){var input=$('adtis-draft-file');if(input)input.click()}else if(el.hasAttribute('data-step-button')){var next=Number(el.getAttribute('data-step-button'));if(next<=maxVisited)showStep(next)}},true);
document.addEventListener('submit',function(e){if(e.target&&e.target.id==='adtis-add-form'){e.preventDefault();e.stopPropagation();submit()}},true);
document.addEventListener('input',function(e){var el=e.target;if(!el||!el.closest||!el.closest('#adtis-add-form'))return;if(el.id==='adtis-new-cnpj')el.value=maskCnpj(el.value);if(el.id==='adtis-new-phone')el.value=maskPhone(el.value);dirty=true;stored=false;draftStatus('Alterações não salvas');updateSummary();error('')},true);
document.addEventListener('change',function(e){var el=e.target;if(el&&el.id==='adtis-draft-file'){var file=el.files&&el.files[0];if(!file)return;if(file.size>100000){error('Rascunho maior que o limite permitido.');return}var reader=new FileReader();reader.onload=function(){try{importDraft(JSON.parse(String(reader.result||'')))}catch(err){error('O arquivo selecionado não é um rascunho válido do ADTIS.')}el.value=''};reader.readAsText(file);return}if(!el||!el.closest||!el.closest('#adtis-add-form'))return;if(el.id==='adtis-new-sector')updateOther();if(el.id==='adtis-new-logo'){loadLogo(el.files&&el.files[0]);return}if(el.name==='adtis-logo-mode'&&el.value==='later')logoData='';if(el.name==='adtis-logo-mode')brandUpdate();dirty=true;stored=false;draftStatus('Alterações não salvas');updateSummary();error('')},true);
document.addEventListener('wheel',function(e){var modal=$('adtis-add-dialog');if(modal&&modal.open&&!modal.contains(e.target))e.preventDefault()},{capture:true,passive:false});
document.addEventListener('close',function(e){if(e.target&&e.target.id==='adtis-add-dialog')unlockBackground()},true);
document.addEventListener('cancel',function(e){if(e.target&&e.target.id==='adtis-add-dialog'){e.preventDefault();closeModal(false)}},true);
window.addEventListener('message',function(e){var fr=$('adtis-analises-frame');if(!fr||e.source!==fr.contentWindow||!e.data||typeof e.data!=='object')return;var msg=e.data;if(msg.tipo==='adtis:permissao-cadastro'){var context=window.adtisApiReal&&window.adtisApiReal.getSession();permissao=window.ADTIS_LIVE?Boolean(context?.capabilities?.some(function(c){return c.action==='startup.analysis.create'})||context?.actor?.role==='ADMIN'):!!msg.permitido;var home=$('adtis-home-add-btn');if(home)home.hidden=!permissao;return}if(msg.tipo!=='adtis:resultado-cadastro'||String(msg.id)!==pendente)return;pendente=null;if(timeoutId){clearTimeout(timeoutId);timeoutId=null}var btn=$('adtis-wizard-submit');if(btn){btn.disabled=false;btn.textContent='Adicionar à fila'}if(!msg.ok){error(msg.erro||'Não foi possível cadastrar a startup.');return}removeDraft();dirty=false;stored=false;closeModal(true);announce(msg.saved?'Startup adicionada à Triagem e salva neste navegador.':'Startup adicionada à Triagem nesta sessão. Armazenamento local indisponível.')});
document.addEventListener('load',function(e){if(e.target&&e.target.id==='adtis-analises-frame')permissionCheck()},true);
permissionCheck();
})();
