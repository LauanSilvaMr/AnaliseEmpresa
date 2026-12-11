import {readFileSync} from 'node:fs';
import {emailBrand,verificationMessage,email} from './integrations/email-message.mjs';
export const communicationCatalog=JSON.parse(readFileSync(new URL('../shared/communication-catalog.json',import.meta.url),'utf8'));
const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Comunicado institucional (ADMIN_BROADCAST): assunto e texto simples do Superadmin, sempre escapados; sem HTML nem links próprios.
function broadcastText(broadcast){
 if(!broadcast||typeof broadcast!=='object'||typeof broadcast.subject!=='string'||typeof broadcast.body!=='string')throw Error('INVALID_COMMUNICATION_MESSAGE');
 const subject=broadcast.subject.trim(),body=broadcast.body.replace(/\r\n?/g,'\n').trim();
 if(subject.length<4||subject.length>120||/[\r\n]/.test(subject)||body.length<10||body.length>5000)throw Error('INVALID_COMMUNICATION_MESSAGE');
 return {subject,paragraphs:body.split(/\n\s*\n/).map(p=>p.trim()).filter(Boolean)};
}
export function communicationMessage({kind,metadata={},secret=null,origin,broadcast=null}){
 const event=communicationCatalog.find(e=>e.kind===kind);
 if((kind==='ADMIN_BROADCAST')!==Boolean(broadcast))throw Error('INVALID_COMMUNICATION_MESSAGE');
 const custom=broadcast?broadcastText(broadcast):null;if(!event||!metadata||typeof metadata!=='object'||Array.isArray(metadata)||Object.keys(metadata).some(k=>!['protocol','expiresAt'].includes(k))||(metadata.protocol!==undefined&&(typeof metadata.protocol!=='string'||!/^ADTIS-(?:CAIXA-)?[a-f0-9]{32}$/.test(metadata.protocol)))||(metadata.expiresAt!==undefined&&!Number.isFinite(Date.parse(metadata.expiresAt))))throw Error('INVALID_COMMUNICATION_MESSAGE');
 const base=new URL(origin);if(base.origin!==origin||!(base.protocol==='https:'||base.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(base.hostname)))throw Error('INVALID_COMMUNICATION_MESSAGE');
 if(event.secret!==Boolean(secret)||secret&&(!/^\d{8}$/.test(secret.code||'')||typeof secret.urlPath!=='string'||!secret.urlPath.startsWith('/')||secret.urlPath.startsWith('//')||/[\\\x00-\x20]/.test(secret.urlPath)))throw Error('INVALID_COMMUNICATION_MESSAGE');
 const url=new URL(secret?.urlPath||event.path,origin);if(url.origin!==origin||!['/','/pages/acesso.html','/pages/identity-continuity.html','/pages/identidade.html','/pages/portal-empresa.html','/pages/administracao-avancada.html'].includes(url.pathname))throw Error('INVALID_COMMUNICATION_MESSAGE');
 const title=custom?custom.subject:event.title,subject=title+' · '+emailBrand,lines=custom?custom.paragraphs:[event.description,metadata.protocol?'Protocolo: '+metadata.protocol:'',secret?'Código de verificação: '+secret.code:'',metadata.expiresAt?'Validade: '+new Date(metadata.expiresAt).toISOString():''].filter(Boolean);
 const security=custom?'Comunicado enviado pela administração da rede ADTIS. Para deixar de receber comunicados, desligue o e-mail da categoria Administração nas preferências de comunicação da plataforma.':event.critical?'Se você não reconhece esta ação, entre pelo endereço habitual e procure o responsável institucional. Nunca compartilhe códigos, links privados ou senhas.':'A mensagem informa uma atualização. Entre na plataforma para consultar o conteúdo dentro das suas permissões.';
 const text=[emailBrand,title,'',...(custom?[custom.paragraphs.join('\n\n')]:lines),'',url.href,'',security,'','Mensagem automática institucional. Não responda com dados sensíveis.'].join('\n');
 const html='<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+escape(title)+'</title></head><body style="margin:0;background:#f1f5f3;color:#0d2925;font:16px/1.6 Arial,sans-serif"><main style="max-width:560px;margin:auto;padding:24px"><div style="padding:24px;background:#fff;border:1px solid #e1eae6;border-radius:12px"><p style="color:#14574b;font-weight:bold">'+emailBrand+'</p><h1 style="font-size:24px;line-height:1.3">'+escape(title)+'</h1>'+lines.map((line,i)=>'<p'+(secret&&line.startsWith('Código de verificação:')?' style="font-size:28px;font-weight:bold;letter-spacing:2px"':'')+'>'+escape(line).replace(/\n/g,'<br>')+'</p>').join('')+'<p><a href="'+escape(url.href)+'" style="display:inline-block;background:#14574b;color:#fff;padding:12px 18px;text-decoration:none;border-radius:8px">'+(secret?'Confirmar código':custom?'Acessar a plataforma':'Consultar na plataforma')+'</a></p><p>'+escape(security)+'</p><p style="font-size:13px;overflow-wrap:anywhere">'+escape(url.href)+'</p></div><footer style="font-size:13px;color:#4a625d">Mensagem automática institucional · '+emailBrand+'</footer></main></body></html>';
 return {subject,text,html,url:url.href};
}
export function transactionalMessage(input){
 if(!input.communication)return verificationMessage(input);
 if(!email(input.to)||!/^[a-f0-9]{64}$/.test(input.dedupe||''))throw Error('INVALID_COMMUNICATION_MESSAGE');
 const result=communicationMessage(input.communication);if(result.subject!==input.subject||result.url!==input.url)throw Error('INVALID_COMMUNICATION_MESSAGE');return result;
}
