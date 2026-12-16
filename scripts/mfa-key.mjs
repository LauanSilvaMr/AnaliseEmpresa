import { randomBytes } from 'node:crypto';
import { mkdir,open,lstat,readFile } from 'node:fs/promises';
import { dirname,resolve } from 'node:path';
// Local encryption material, never a provider credential. Existing files are preserved.
const path=resolve(process.env.ADTIS_MFA_KEY_PATH||'.local/auth/mfa.key');
await mkdir(dirname(path),{recursive:true,mode:0o700});
try {
 const file=await open(path,'wx',0o600);
 try { await file.writeFile(randomBytes(32).toString('hex')+'\n'); await file.sync(); } finally { await file.close(); }
 console.log('Chave MFA criada em arquivo privado. Preserve uma cópia segura para restauração.');
} catch(error) {
 if(error.code!=='EEXIST')throw Error('Não foi possível preparar o arquivo privado MFA.');
 const info=await lstat(path);
 if(!info.isFile()||(info.mode&0o077)!==0||!/^[a-f0-9]{64}$/.test((await readFile(path,'utf8')).trim()))throw Error('Arquivo MFA existente não alterado; revise formato e permissões.');
 console.log('Chave MFA existente validada e preservada.');
}
