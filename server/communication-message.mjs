import {readFileSync} from 'node:fs';
import {emailBrand,verificationMessage,email} from './integrations/email-message.mjs';
import {
 BROADCAST_CTA_PATHS,
 BROADCAST_DENSITIES,
 BROADCAST_FONTS,
 BROADCAST_FONT_SIZES,
 BROADCAST_HEADER_BADGES,
 BROADCAST_LINE_HEIGHTS,
 BROADCAST_LOGO_SIZES,
 BROADCAST_RADII,
 BROADCAST_WIDTHS,
 DEFAULT_BROADCAST_DESIGN,
 interpolateBroadcastText,
 sanitizeBroadcastDesign,
} from '../shared/broadcast-template.mjs';
export const communicationCatalog=JSON.parse(readFileSync(new URL('../shared/communication-catalog.json',import.meta.url),'utf8'));
const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ALLOWED_INTERNAL_PATHS=new Set([
 ...BROADCAST_CTA_PATHS.map(p=>p.path),
 '/pages/identity-continuity.html',
]);

const CALLOUT_TONES={
 info:{bg:'#eff6ff',bd:'#3b82f6',fg:'#1e3a8a'},
 success:{bg:'#ecfdf5',bd:'#10b981',fg:'#065f46'},
 warning:{bg:'#fffbeb',bd:'#f59e0b',fg:'#92400e'},
};

function brandInitials(brand){
 const words=String(brand||'').replace(/[^a-zA-Z0-9À-ÿ\s]/g,' ').trim().split(/\s+/).filter(Boolean);
 if(!words.length)return 'AD';
 if(words.length===1)return words[0].slice(0,2).toUpperCase();
 return (words[0][0]+words[1][0]).toUpperCase();
}

function formatSentDatePtBr(now=new Date()){
 try{
  return new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit',year:'numeric'}).format(now);
 }catch{
  return now.toISOString().slice(0,10);
 }
}

function ctaButtonCss(style,align,accent,ctaTextColor){
 const radius=style==='pill'?999:8;
 const bg=style==='outline'?'transparent':accent;
 const fg=style==='outline'?accent:ctaTextColor;
 const border=style==='outline'?`2px solid ${escape(accent)}`:'none';
 const display=align==='full'?'block':'inline-block';
 const alignCss=align==='center'||align==='full'?'center':'left';
 return {radius,bg,fg,border,display,alignCss};
}

function renderBlocksHtml(blocks,accent,textColor,ctaTextColor,origin){
 if(!blocks?.length)return '';
 return blocks.map(b=>{
  if(b.type==='divider')return '<hr style="border:none;border-top:1px solid #d5e2dd;margin:16px 0">';
  if(b.type==='callout'){
   const t=b.tone==='accent'?{bg:'#eef6f2',bd:accent,fg:textColor}:(CALLOUT_TONES[b.tone]||CALLOUT_TONES.info);
   return `<div style="margin:14px 0;padding:12px 16px;border-radius:8px;border-left:4px solid ${escape(t.bd)};background:${escape(t.bg)};color:${escape(t.fg)};text-align:left">${b.title?`<p style="margin:0 0 4px;font-weight:bold">${escape(b.title)}</p>`:''}<p style="margin:0">${escape(b.text).replace(/\n/g,'<br>')}</p></div>`;
  }
  if(b.type==='bullets'){
   return `<div style="margin:14px 0;text-align:left">${b.title?`<p style="margin:0 0 6px;font-weight:bold">${escape(b.title)}</p>`:''}<ul style="margin:0;padding-left:20px">${b.items.map(it=>`<li style="margin:4px 0">${escape(it)}</li>`).join('')}</ul></div>`;
  }
  if(b.type==='stats'){
   return `<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="margin:14px 0;border-collapse:separate;border-spacing:8px 0"><tr>${b.items.map(st=>`<td style="padding:10px 12px;border:1px solid #d5e2dd;border-radius:8px;text-align:center;vertical-align:top"><div style="font-size:11px;opacity:.78;text-transform:uppercase">${escape(st.label)}</div><div style="font-size:18px;font-weight:bold;color:${escape(accent)};margin-top:2px">${escape(st.value)}</div></td>`).join('')}</tr></table>`;
  }
  if(b.type==='quote'){
   return `<blockquote style="margin:14px 0;padding:10px 16px;border-left:3px solid ${escape(accent)};font-style:italic;opacity:.92;text-align:left"><p style="margin:0">“${escape(b.text).replace(/\n/g,'<br>')}”</p>${b.author?`<footer style="margin-top:6px;font-size:13px;font-style:normal;opacity:.8">— ${escape(b.author)}</footer>`:''}</blockquote>`;
  }
  if(b.type==='steps'){
   const rows=b.items.map((st,idx)=>`<tr><td style="width:28px;vertical-align:top;padding:6px 10px 6px 0"><span style="display:inline-block;width:24px;height:24px;line-height:24px;text-align:center;border-radius:999px;background:${escape(accent)};color:${escape(ctaTextColor)};font-size:12px;font-weight:bold">${idx+1}</span></td><td style="padding:6px 0;vertical-align:top"><div style="font-weight:bold">${escape(st.title)}</div>${st.text?`<div style="font-size:14px;opacity:.86;margin-top:2px">${escape(st.text).replace(/\n/g,'<br>')}</div>`:''}</td></tr>`).join('');
   return `<div style="margin:14px 0;text-align:left">${b.title?`<p style="margin:0 0 8px;font-weight:bold">${escape(b.title)}</p>`:''}<table role="presentation" cellpadding="0" cellspacing="0" width="100%">${rows}</table></div>`;
  }
  if(b.type==='keyvalue'){
   const rows=b.items.map(kv=>`<tr><td style="padding:7px 10px 7px 0;border-bottom:1px solid #d5e2dd;font-weight:bold;width:36%;vertical-align:top">${escape(kv.label)}</td><td style="padding:7px 0;border-bottom:1px solid #d5e2dd;vertical-align:top">${escape(kv.value)}</td></tr>`).join('');
   return `<div style="margin:14px 0;text-align:left">${b.title?`<p style="margin:0 0 6px;font-weight:bold">${escape(b.title)}</p>`:''}<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:collapse;font-size:14px">${rows}</table></div>`;
  }
  if(b.type==='button'){
   const btnUrl=new URL(b.path,origin);
   if(btnUrl.origin!==origin||!ALLOWED_INTERNAL_PATHS.has(btnUrl.pathname))throw Error('INVALID_COMMUNICATION_MESSAGE');
   const st=ctaButtonCss(b.style,b.align,accent,ctaTextColor);
   return `<p style="margin:14px 0;text-align:${st.alignCss}"><a href="${escape(btnUrl.href)}" style="display:${st.display};text-align:center;background:${escape(st.bg)};color:${escape(st.fg)};border:${st.border};padding:10px 16px;text-decoration:none;border-radius:${st.radius}px;font-weight:bold">${escape(b.label)}</a></p>`;
  }
  return '';
 }).join('');
}

function renderBlocksText(blocks,origin){
 if(!blocks?.length)return [];
 const out=[];
 for(const b of blocks){
  if(b.type==='divider'){out.push('---');continue;}
  if(b.type==='callout'){out.push([b.title?`[${b.title}]`:'',b.text].filter(Boolean).join('\n'));continue;}
  if(b.type==='bullets'){out.push([b.title||'',...b.items.map(it=>`* ${it}`)].filter(Boolean).join('\n'));continue;}
  if(b.type==='stats'){out.push(b.items.map(st=>`${st.label}: ${st.value}`).join(' · '));continue;}
  if(b.type==='quote'){out.push(`"${b.text}"${b.author?` — ${b.author}`:''}`);continue;}
  if(b.type==='steps'){out.push([b.title||'',...b.items.map((st,i)=>`${i+1}. ${st.title}${st.text?` — ${st.text}`:''}`)].filter(Boolean).join('\n'));continue;}
  if(b.type==='keyvalue'){out.push([b.title||'',...b.items.map(kv=>`${kv.label}: ${kv.value}`)].filter(Boolean).join('\n'));continue;}
  if(b.type==='button'){
   const btnUrl=new URL(b.path,origin);
   out.push(`${b.label}: ${btnUrl.href}`);
  }
 }
 return out;
}

function interpolateDesign(design,recipient,now){
 const t=val=>interpolateBroadcastText(val,recipient,now);
 return {
  ...design,
  brandLabel:t(design.brandLabel),
  eyebrow:t(design.eyebrow),
  subtitle:t(design.subtitle),
  preheader:t(design.preheader),
  ctaLabel:t(design.ctaLabel),
  signatureName:t(design.signatureName),
  signatureRole:t(design.signatureRole),
  footerText:t(design.footerText),
  blocks:(design.blocks||[]).map(b=>{
   if(b.type==='callout')return {...b,title:t(b.title),text:t(b.text)};
   if(b.type==='bullets')return {...b,title:t(b.title),items:b.items.map(t)};
   if(b.type==='stats')return {...b,items:b.items.map(it=>({label:t(it.label),value:t(it.value)}))};
   if(b.type==='quote')return {...b,text:t(b.text),author:t(b.author)};
   if(b.type==='steps')return {...b,title:t(b.title),items:b.items.map(it=>({title:t(it.title),text:t(it.text)}))};
   if(b.type==='keyvalue')return {...b,title:t(b.title),items:b.items.map(it=>({label:t(it.label),value:t(it.value)}))};
   if(b.type==='button')return {...b,label:t(b.label)};
   return b;
  }),
 };
}

// Comunicado institucional (ADMIN_BROADCAST): assunto, texto simples e design restrito sem HTML nem links externos.
function broadcastText(broadcast,now){
 if(!broadcast||typeof broadcast!=='object'||typeof broadcast.subject!=='string'||typeof broadcast.body!=='string')throw Error('INVALID_COMMUNICATION_MESSAGE');
 const rawSubject=broadcast.subject.trim(),rawBody=broadcast.body.replace(/\r\n?/g,'\n').trim();
 if(rawSubject.length<4||rawSubject.length>120||/[\r\n]/.test(rawSubject)||rawBody.length<10||rawBody.length>5000)throw Error('INVALID_COMMUNICATION_MESSAGE');
 let design={...DEFAULT_BROADCAST_DESIGN,blocks:[]};
 if(broadcast.design!==undefined&&broadcast.design!==null){
  try{design=sanitizeBroadcastDesign(broadcast.design);}
  catch{throw Error('INVALID_COMMUNICATION_MESSAGE');}
 }
 const recipient=broadcast.recipient&&typeof broadcast.recipient==='object'
  ?{name:typeof broadcast.recipient.name==='string'?broadcast.recipient.name:'',role:typeof broadcast.recipient.role==='string'?broadcast.recipient.role:''}
  :null;
 // A interpolação acontece em texto puro ANTES do escape HTML em communicationMessage.
 const subject=interpolateBroadcastText(rawSubject,recipient,now).replace(/[\r\n]+/g,' ').trim();
 const paragraphs=rawBody.split(/\n\s*\n/).map(p=>interpolateBroadcastText(p,recipient,now).trim()).filter(Boolean);
 return {subject,paragraphs,design:interpolateDesign(design,recipient,now)};
}

export function communicationMessage({kind,metadata={},secret=null,origin,broadcast=null}){
 const event=communicationCatalog.find(e=>e.kind===kind);
 if((kind==='ADMIN_BROADCAST')!==Boolean(broadcast))throw Error('INVALID_COMMUNICATION_MESSAGE');
 const now=new Date();
 const custom=broadcast?broadcastText(broadcast,now):null;
 if(!event||!metadata||typeof metadata!=='object'||Array.isArray(metadata)||Object.keys(metadata).some(k=>!['protocol','expiresAt'].includes(k))||(metadata.protocol!==undefined&&(typeof metadata.protocol!=='string'||!/^ADTIS-(?:CAIXA-)?[a-f0-9]{32}$/.test(metadata.protocol)))||(metadata.expiresAt!==undefined&&!Number.isFinite(Date.parse(metadata.expiresAt))))throw Error('INVALID_COMMUNICATION_MESSAGE');
 const base=new URL(origin);
 if(base.origin!==origin||!(base.protocol==='https:'||base.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(base.hostname)))throw Error('INVALID_COMMUNICATION_MESSAGE');
 if(event.secret!==Boolean(secret)||secret&&(!/^\d{8}$/.test(secret.code||'')||typeof secret.urlPath!=='string'||!secret.urlPath.startsWith('/')||secret.urlPath.startsWith('//')||/[\\\x00-\x20]/.test(secret.urlPath)))throw Error('INVALID_COMMUNICATION_MESSAGE');
 const url=new URL(secret?.urlPath||(custom?custom.design.ctaPath:event.path),origin);
 if(url.origin!==origin||!ALLOWED_INTERNAL_PATHS.has(url.pathname))throw Error('INVALID_COMMUNICATION_MESSAGE');

 const design=custom?.design??null;
 const brand=design?design.brandLabel:emailBrand;
 const accent=design?design.accentColor:'#14574b';
 const canvasBg=design?design.canvasBg:'#f1f5f3';
 const cardBg=design?design.cardBg:'#ffffff';
 const textColor=design?design.textColor:'#0d2925';
 const ctaTextColor=design?design.ctaTextColor:'#ffffff';
 const fontStack=design?BROADCAST_FONTS[design.fontFamily]:'Arial,sans-serif';
 const fontSizePx=design?BROADCAST_FONT_SIZES[design.fontSize]:16;
 const radiusPx=design?BROADCAST_RADII[design.borderRadius]:12;
 const padPx=design?BROADCAST_DENSITIES[design.density]:24;
 const maxWidthPx=design?BROADCAST_WIDTHS[design.contentWidth]:560;
 const lineHeightNum=design?BROADCAST_LINE_HEIGHTS[design.lineHeight]:1.6;
 const bodyAlign=design?.bodyAlign==='center'?'center':'left';
 const align=design?.headerAlign==='center'?'center':'left';
 const cardFrameCss=design?.cardShadow==='none'
  ?'border:none;box-shadow:none'
  :design?.cardShadow==='soft'
   ?'border:1px solid #d5e2dd;box-shadow:0 8px 24px rgba(15,23,42,.08)'
   :'border:1px solid #d5e2dd';

 const badgeObj=design?.headerBadge?BROADCAST_HEADER_BADGES.find(x=>x.id===design.headerBadge):null;
 const sentDateLabel=design?.showDateStamp?`Enviado em ${formatSentDatePtBr(now)}`:'';
 const contactLine=design?.contactEmail?`Contato institucional: ${design.contactEmail}`:'';

 const title=custom?custom.subject:event.title;
 const subject=title+' · '+emailBrand;
 const lines=custom?custom.paragraphs:[event.description,metadata.protocol?'Protocolo: '+metadata.protocol:'',secret?'Código de verificação: '+secret.code:'',metadata.expiresAt?'Validade: '+new Date(metadata.expiresAt).toISOString():''].filter(Boolean);
 const security=custom?'Comunicado enviado pela administração da rede ADTIS. Para deixar de receber comunicados, desligue o e-mail da categoria Administração nas preferências de comunicação da plataforma.':event.critical?'Se você não reconhece esta ação, entre pelo endereço habitual e procure o responsável institucional. Nunca compartilhe códigos, links privados ou senhas.':'A mensagem informa uma atualização. Entre na plataforma para consultar o conteúdo dentro das suas permissões.';
 const extraFooter=design?.footerText||'';
 const blocksText=renderBlocksText(design?.blocks,origin);
 const orderedTextBody=custom?(design?.blocksPosition==='before'?[...blocksText,custom.paragraphs.join('\n\n')]:[custom.paragraphs.join('\n\n'),...blocksText]):lines;
 const signatureLines=design&&(design.signatureName||design.signatureRole)?[[design.signatureName,design.signatureRole].filter(Boolean).join(' · ')]:[];
 const footerMetaLines=[extraFooter,contactLine,sentDateLabel].filter(Boolean);
 const text=[
  brand,
  ...(badgeObj?.id?[`[${badgeObj.label}]`]:[]),
  ...(design?.eyebrow?[design.eyebrow]:[]),
  title,
  ...(design?.subtitle?[design.subtitle]:[]),
  '',
  ...orderedTextBody,
  ...(signatureLines.length?['',...signatureLines]:[]),
  ...(footerMetaLines.length?['',...footerMetaLines]:[]),
  ...(design&&!design.showCta?[]:['',url.href]),
  '',
  security,
  '',
  'Mensagem automática institucional. Não responda com dados sensíveis.',
 ].join('\n');

 const bodyParagraphsHtml=lines.map(line=>'<p'+(secret&&line.startsWith('Código de verificação:')?' style="font-size:28px;font-weight:bold;letter-spacing:2px"':'')+'>'+escape(line).replace(/\n/g,'<br>')+'</p>').join('');
 const blocksHtml=renderBlocksHtml(design?.blocks,accent,textColor,ctaTextColor,origin);
 const combinedBodyHtml=design?.blocksPosition==='before'?(blocksHtml+bodyParagraphsHtml):(bodyParagraphsHtml+blocksHtml);
 const bodyHtml=bodyAlign==='center'?`<div style="text-align:center">${combinedBodyHtml}</div>`:combinedBodyHtml;

 const cta=ctaButtonCss(design?.ctaStyle,design?.ctaAlign,accent,ctaTextColor);
 const ctaHtml=design&&!design.showCta?'':`<p style="text-align:${cta.alignCss}"><a href="${escape(url.href)}" style="display:${cta.display};text-align:center;background:${escape(cta.bg)};color:${escape(cta.fg)};border:${cta.border};padding:12px 18px;text-decoration:none;border-radius:${cta.radius}px;font-weight:bold">${secret?'Confirmar código':design?escape(design.ctaLabel):'Consultar na plataforma'}</a></p><p style="font-size:13px;overflow-wrap:anywhere;text-align:${cta.alignCss}">${escape(url.href)}</p>`;

 const isBanner=design?.layout==='banner';
 const logoPx=design?.showLogo?(BROADCAST_LOGO_SIZES[design.logoSize]||36):0;
 const logoHtml=logoPx?`<div style="margin:0 0 10px"><span style="display:inline-block;width:${logoPx}px;height:${logoPx}px;line-height:${logoPx}px;text-align:center;border-radius:10px;background:${isBanner?'rgba(255,255,255,0.22)':escape(accent)};color:${isBanner?'#ffffff':escape(ctaTextColor)};font-weight:bold;font-size:${Math.round(logoPx*0.42)}px;letter-spacing:.04em">${escape(brandInitials(brand))}</span></div>`:'';
 const badgeHtml=badgeObj?.id?`<div style="margin:0 0 8px"><span style="display:inline-block;padding:3px 10px;border-radius:999px;font-size:11px;font-weight:bold;letter-spacing:.04em;text-transform:uppercase;background:${isBanner?'rgba(255,255,255,0.22)':escape(badgeObj.bg)};color:${isBanner?'#ffffff':escape(badgeObj.fg)}">${escape(badgeObj.label)}</span></div>`:'';
 const eyebrowHtml=design?.eyebrow?`<p style="margin:0 0 6px;font-size:11px;font-weight:bold;letter-spacing:.08em;text-transform:uppercase;color:${isBanner?'#ffffff':escape(accent)}">${escape(design.eyebrow)}</p>`:'';
 const subtitleHtml=design?.subtitle?`<p style="margin:6px 0 0;font-size:14px;opacity:.85">${escape(design.subtitle)}</p>`:'';
 const signatureHtml=design&&(design.signatureName||design.signatureRole)?`<div style="margin-top:14px;padding-top:12px;border-top:1px solid #d5e2dd;font-size:14px;text-align:${bodyAlign}">${design.signatureName?`<strong>${escape(design.signatureName)}</strong>`:''}${design.signatureRole?`<div style="font-size:13px;opacity:.8">${escape(design.signatureRole)}</div>`:''}</div>`:'';
 const footerDetailsHtml=(extraFooter||contactLine||sentDateLabel)?`<div style="font-size:13px;opacity:.85;border-top:1px solid #d5e2dd;padding-top:12px;margin-top:12px">${extraFooter?`<p style="margin:0 0 6px">${escape(extraFooter).replace(/\n/g,'<br>')}</p>`:''}${contactLine?`<p style="margin:0 0 4px">${escape(contactLine)}</p>`:''}${sentDateLabel?`<p style="margin:0;opacity:.8">${escape(sentDateLabel)}</p>`:''}</div>`:'';
 const preheaderHtml=design?.preheader?`<span style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">${escape(design.preheader)}</span>`:'';

 let cardHtml='';
 if(isBanner){
  cardHtml=`<div style="background:${escape(cardBg)};color:${escape(textColor)};${cardFrameCss};border-radius:${radiusPx}px;overflow:hidden"><div style="background:${escape(accent)};color:#ffffff;padding:${padPx}px;text-align:${align}">${logoHtml}${badgeHtml}${eyebrowHtml}<p style="margin:0 0 6px;font-size:13px;font-weight:bold;opacity:.92">${escape(brand)}</p><h1 style="margin:0;font-size:24px;line-height:1.3;color:#ffffff">${escape(title)}</h1>${subtitleHtml}</div><div style="padding:${padPx}px">${bodyHtml}${ctaHtml}${signatureHtml}${footerDetailsHtml}<p style="font-size:13px;opacity:.82">${escape(security)}</p></div></div>`;
 }else if(design?.layout==='minimal'){
  cardHtml=`<div style="padding:${padPx}px;background:${escape(cardBg)};color:${escape(textColor)};${cardFrameCss};border-left:4px solid ${escape(accent)};border-radius:${radiusPx}px"><div style="text-align:${align}">${logoHtml}${badgeHtml}${eyebrowHtml}<p style="color:${escape(accent)};font-weight:bold;margin-top:0">${escape(brand)}</p><h1 style="font-size:22px;line-height:1.3">${escape(title)}</h1>${subtitleHtml}</div>${bodyHtml}${ctaHtml}${signatureHtml}${footerDetailsHtml}<p style="opacity:.78;font-size:14px">${escape(security)}</p></div>`;
 }else if(design?.layout==='centered'){
  cardHtml=`<div style="padding:${padPx}px;background:${escape(cardBg)};color:${escape(textColor)};${cardFrameCss};border-top:4px solid ${escape(accent)};border-bottom:4px solid ${escape(accent)};border-radius:${radiusPx}px"><div style="text-align:center;margin-bottom:16px">${logoHtml}${badgeHtml}${eyebrowHtml}<p style="color:${escape(accent)};font-weight:bold;margin-top:0">${escape(brand)}</p><h1 style="font-size:24px;line-height:1.3">${escape(title)}</h1>${subtitleHtml}</div>${bodyHtml}${ctaHtml}${signatureHtml}${footerDetailsHtml}<p style="font-size:13px;opacity:.82;text-align:center">${escape(security)}</p></div>`;
 }else{
  cardHtml=`<div style="padding:${padPx}px;background:${escape(cardBg)};color:${escape(textColor)};${cardFrameCss};border-top:4px solid ${escape(accent)};border-radius:${radiusPx}px"><div style="text-align:${align}">${logoHtml}${badgeHtml}${eyebrowHtml}<p style="color:${escape(accent)};font-weight:bold;margin-top:0">${escape(brand)}</p><h1 style="font-size:24px;line-height:1.3">${escape(title)}</h1>${subtitleHtml}</div>${bodyHtml}${ctaHtml}${signatureHtml}${footerDetailsHtml}<p>${escape(security)}</p></div>`;
 }

 const html=`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(title)}</title></head><body style="margin:0;background:${escape(canvasBg)};color:${escape(textColor)};font:${fontSizePx}px/${lineHeightNum} ${fontStack}">${preheaderHtml}<main style="max-width:${maxWidthPx}px;margin:auto;padding:24px">${cardHtml}<footer style="font-size:13px;color:#4a625d;margin-top:12px">Mensagem automática institucional · ${escape(emailBrand)}</footer></main></body></html>`;
 return {subject,text,html,url:url.href};
}

export function transactionalMessage(input){
 if(!input.communication)return verificationMessage(input);
 if(!email(input.to)||!/^[a-f0-9]{64}$/.test(input.dedupe||''))throw Error('INVALID_COMMUNICATION_MESSAGE');
 const result=communicationMessage(input.communication);if(result.subject!==input.subject||result.url!==input.url)throw Error('INVALID_COMMUNICATION_MESSAGE');return result;
}
