import { randomBytes, createHash, createHmac, createCipheriv, createDecipheriv, timingSafeEqual } from 'node:crypto';
const decodeKey=value=>{
 if(typeof value!=='string'||!/^[a-f0-9]{64}$/.test(value))throw Error('MFA_KEY_REQUIRED');
 return Buffer.from(value,'hex');
};
function base32(bytes){
 const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';let bits=0,value=0,result='';
 for(const byte of bytes){value=(value<<8)|byte;bits+=8;while(bits>=5){result+=alphabet[(value>>>(bits-5))&31];bits-=5;}}
 if(bits)result+=alphabet[(value<<(5-bits))&31];return result;
}
export function newTotpSecret(){const bytes=randomBytes(20);return {secret:bytes.toString('hex'),base32:base32(bytes)};}
export function secretBase32(secret){return base32(Buffer.from(secret,'hex'));}
export function totp(secret,now=Date.now(),digits=6){
 if(typeof secret!=='string'||!/^[a-f0-9]{40}$/.test(secret)||!Number.isSafeInteger(now)||now<0||![6,8].includes(digits))throw Error('INVALID_TOTP_PARAMETERS');
 const bytes=Buffer.alloc(8);bytes.writeBigUInt64BE(BigInt(Math.floor(now/30000)));
 const digest=createHmac('sha1',Buffer.from(secret,'hex')).update(bytes).digest(),offset=digest.at(-1)&15;
 return String((digest.readUInt32BE(offset)&0x7fffffff)%(10**digits)).padStart(digits,'0');
}
export function verifyTotp(secret,code,now=Date.now(),lastCounter=-1){
 if(typeof code!=='string'||!/^\d{6}$/.test(code))return null;
 let matched=null;
 for(const delta of [-1,0,1]){const at=now+delta*30000;if(at<0)continue;const counter=Math.floor(at/30000),valid=timingSafeEqual(Buffer.from(totp(secret,at)),Buffer.from(code));if(valid&&counter>lastCounter)matched=counter;}
 return matched;
}
export function sealMfaSecret(secret,uid,key){
 if(!/^[a-f0-9]{40}$/.test(secret)||typeof uid!=='string'||uid.length>100)throw Error('INVALID_MFA_SECRET');
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',decodeKey(key),iv);cipher.setAAD(Buffer.from('ADTIS-MFA-v1:'+uid));
 const content=Buffer.concat([cipher.update(secret,'utf8'),cipher.final()]);
 return Buffer.concat([iv,cipher.getAuthTag(),content]).toString('base64');
}
export function openMfaSecret(ciphertext,uid,key){
 const data=Buffer.from(ciphertext,'base64');if(data.length!==68)throw Error('INVALID_MFA_SECRET');
 const decipher=createDecipheriv('aes-256-gcm',decodeKey(key),data.subarray(0,12));decipher.setAAD(Buffer.from('ADTIS-MFA-v1:'+uid));decipher.setAuthTag(data.subarray(12,28));
 const secret=Buffer.concat([decipher.update(data.subarray(28)),decipher.final()]).toString('utf8');if(!/^[a-f0-9]{40}$/.test(secret))throw Error('INVALID_MFA_SECRET');return secret;
}
export function recoveryCodes(){return Array.from({length:10},()=>randomBytes(10).toString('hex'));}
export function recoveryVerifier(code,uid,key){
 if(typeof code!=='string'||!/^[a-f0-9]{20}$/i.test(code))throw Error('INVALID_RECOVERY_CODE');
 return createHmac('sha256',decodeKey(key)).update('ADTIS-MFA-RECOVERY-v1\0'+uid+'\0'+code.toLowerCase()).digest('hex');
}

export function mfaProof(secret,uid,key){return createHmac('sha256',decodeKey(key)).update('ADTIS-MFA-PROOF-v1\0'+uid+'\0'+secret).digest('hex');}
export function mfaProofVerifier(proof){return createHash('sha256').update(proof).digest('hex');}
