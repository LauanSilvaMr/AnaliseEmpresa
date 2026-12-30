// Migração 115: Superadmin (perfil antes sujeito a MFA) entra, abre a sessão e reautentica só com a senha.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { testRuntime } from './v2-test-runtime.mjs';
import { hashPassword } from '../server/password.mjs';
const ctx=await testRuntime(process.argv[2]);
try{
 const password='Synthetic-only-password-12345',uid='u_'+randomUUID(),login='semmfa.'+randomUUID().replaceAll('-','').slice(0,16)+'@adtis.org.br';
 await ctx.root.query("INSERT INTO adtis.app_user(id,name,role,active) VALUES($1,'Superadmin sintético','USUARIO',true)",[uid]);
 await ctx.root.query('INSERT INTO identity.principal(user_id,login) VALUES($1,$2)',[uid,login]);
 await ctx.root.query('INSERT INTO adtis.admin_credential(user_id,password_hash) VALUES($1,$2)',[uid,await hashPassword(password)]);
 const parent=(await ctx.root.query("SELECT id FROM identity.assignment WHERE user_id='lsnADMIN' AND parent_id IS NULL")).rows[0].id;
 await ctx.root.query("INSERT INTO identity.assignment(user_id,role,actions,context,scope_type,parent_id,issued_by) VALUES($1,'SUPERADMIN',ARRAY['account.read','superadmin.manage'],'INTERNAL','GLOBAL',$2,'lsnADMIN')",[uid,parent]);
 const r=await ctx.request('/auth/login',{method:'POST',body:{username:login,password},expected:200});
 assert.equal(r.json.mfaRequired,false);assert.equal(r.json.setupRequired,false);
 const cookie=r.response.headers.get('set-cookie').split(';')[0];
 await ctx.request('/identity/context',{cookie,method:'POST',body:{type:'INTERNAL'},expected:200});
 await ctx.request('/session',{cookie,expected:200});
 await ctx.request('/auth/reauthenticate',{cookie,method:'POST',body:{password:'senha-errada-sintetica'},expected:403});
 await ctx.request('/auth/reauthenticate',{cookie,method:'POST',body:{password},expected:200});
 await ctx.request('/identity/accounts',{cookie,expected:200});
 console.log('PASS LOGIN_SEM_MFA: login, sessão e reautenticação só com senha');
}finally{await ctx.close?.();}
