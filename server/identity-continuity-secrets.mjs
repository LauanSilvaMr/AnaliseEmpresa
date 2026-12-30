import {createHash,createHmac,randomBytes,randomInt} from 'node:crypto';
import {normalizeInstitutionalIdentity} from '../shared/institutional-identity.mjs';
const hex=/^[a-f0-9]{64}$/;
export function strictInstitutionalLogin(value){
 if(typeof value!=='string'||!value.trim().includes('@')||value.trim().length>100)return null;
 return normalizeInstitutionalIdentity(value);
}
export function continuityTokenDigest(value){
 if(typeof value!=='string'||!hex.test(value))throw Error('INVALID_CONTINUITY_TOKEN');
 return createHash('sha256').update(value).digest('hex');
}
function mac(parts,key){
 if(typeof key!=='string'||!hex.test(key))throw Error('CONTINUITY_UNAVAILABLE');
 return createHmac('sha256',Buffer.from(key,'hex')).update(parts.join('\0')).digest('hex');
}
function purpose(kind){if(!['TRACKING_RENEWAL','IDENTITY_CHANGE'].includes(kind))throw Error('INVALID_CONTINUITY_KIND');}
export function continuityCodeVerifier({kind,digest,recipient,protocol='',code},key){
 purpose(kind);
 if(!hex.test(digest||'')||typeof recipient!=='string'||recipient.includes('\0')||typeof protocol!=='string'||protocol.includes('\0')||typeof code!=='string'||!/^\d{8}$/.test(code))throw Error('INVALID_CONTINUITY_PROOF');
 return mac(['adtis-continuity-code-v1',kind,digest,recipient,protocol,code],key);
}
export function continuitySubjectKey({kind,recipient,protocol=''},key){
 purpose(kind);
 if(typeof recipient!=='string'||recipient.includes('\0')||typeof protocol!=='string'||protocol.includes('\0'))throw Error('INVALID_CONTINUITY_SUBJECT');
 return mac(['adtis-continuity-subject-v1',kind,recipient,protocol],key);
}
export const continuityToken=()=>randomBytes(32).toString('hex');
export const continuityCode=()=>String(randomInt(0,100000000)).padStart(8,'0');
export function continuityCredentialFingerprint(hash){if(typeof hash!=='string'||!hash)throw Error('INVALID_CONTINUITY_CREDENTIAL');return createHash('sha256').update(hash).digest('hex');}
