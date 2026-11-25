export const emailBrand = 'SICE_WORKSPACE';

export const email = value =>
  typeof value === 'string' &&
  value.length <= 254 &&
  !/[\r\n<>]/.test(value) &&
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
export const senderAddress = value => {
  if (typeof value !== 'string' || /[\r\n]/.test(value)) return null;
  if (email(value)) return value;
  const match = value.match(/^([^\r\n<>]{1,80}) <([^<>\r\n]+)>$/);
  return match && email(match[2]) ? match[2] : null;
};
const validLocation = value => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ||
      (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname));
  } catch { return false; }
};


const escapeHtml=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function verificationMessage({to,subject,url,dedupe,code}){
 if(!email(to)||typeof subject!=='string'||subject.length<1||subject.length>180||/[\r\n]/.test(subject)||!validLocation(url)||typeof dedupe!=='string'||!/^[a-f0-9]{64}$/.test(dedupe)||(code!==undefined&&(typeof code!=='string'||!/^\d{8}$/.test(code))))throw Error('INVALID_VERIFICATION_EMAIL');
 const text=[emailBrand+' — acesso seguro','',code?'Código de verificação: '+code:'Solicitação de acesso à plataforma '+emailBrand+'.',code?'O código é pessoal, tem validade limitada e pode ser utilizado apenas uma vez.':'','','Link para continuar o acesso:',url,'','Se você não solicitou esta ação, ignore esta mensagem.','Nunca compartilhe este código ou link com terceiros.'].join('\n');
 const html='<!doctype html><html lang="pt-BR"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#f1f5f3;color:#0d2925;font:16px/1.6 Arial,sans-serif"><div style="max-width:560px;margin:0 auto;padding:24px"><div style="background:#fff;border:1px solid #e1eae6;border-radius:12px;padding:24px"><p style="color:#14574b;font-weight:bold;margin:0 0 12px">'+emailBrand+'</p><h1 style="font-size:22px;line-height:1.3;margin:0 0 16px">'+escapeHtml(subject)+'</h1>'+
 (code?'<p>Seu código de verificação:</p><p style="font-size:28px;letter-spacing:3px;font-weight:bold;color:#14574b;background:#eef3f1;padding:12px;text-align:center;border-radius:8px">'+escapeHtml(code)+'</p><p>O código é pessoal, tem validade limitada e só pode ser utilizado uma vez.</p>':'<p>Uma solicitação de acesso à plataforma foi registrada.</p>')+
 '<p><a href="'+escapeHtml(url)+'" style="display:inline-block;background:#14574b;color:#fff;text-decoration:none;padding:12px 18px;border-radius:8px;font-weight:bold">Continuar acesso</a></p><p style="font-size:13px;overflow-wrap:anywhere;color:#4a625d">Se o botão não abrir, copie o link:<br>'+escapeHtml(url)+'</p><p>Se você não solicitou esta ação, ignore esta mensagem. Nunca compartilhe o código ou o link com terceiros.</p></div><p style="color:#4a625d;font-size:12px">Mensagem automática de segurança · '+emailBrand+'</p></div></body></html>';
 return {text,html};
}
