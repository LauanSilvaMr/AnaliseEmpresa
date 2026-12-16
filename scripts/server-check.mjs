#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseEnv} from 'node:util';
import {randomUUID} from 'node:crypto';
import {checkPlan,classifyResult,runCommand} from './server-check-core.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const args=process.argv.slice(2);
if(args.includes('--help')){
 console.log('Uso: npm run server:check [-- --full | --complete] [--list]\nRápido: serviços, banco, e-mail e frontend.\n--full: acrescenta testes locais, navegador, Python, Go e build.\n--complete: acrescenta suítes com banco descartável (Docker/Playwright).\n--list: apenas lista as verificações, sem executá-las.\nSaída: 0=OK, 1=falhas, 2=avisos/incompleto, 130=interrompido.');
 process.exit(0);
}
if(args.some(a=>!['--full','--complete','--list'].includes(a)) || args.includes('--full')&&args.includes('--complete')){
 console.error('Argumentos inválidos. Use npm run server:check -- --help');process.exit(1);
}
const mode=args.includes('--complete')?'complete':args.includes('--full')?'full':'quick';
const scripts=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8')).scripts;
const plan=checkPlan(mode,scripts);
if(args.includes('--list')){
 console.log(`ADTIS · plano de verificação (${mode})`);
 for(const c of plan)console.log(' - '+c.label+' → '+(c.script?'npm run '+c.script+(c.args?' -- '+c.args.join(' '):''):'node '+c.direct.join(' ')));
 process.exit(0);
}
const dir=path.join(root,'.local','diagnostics',new Date().toISOString().replace(/[:.]/g,'-')+'-'+randomUUID().slice(0,8));
fs.mkdirSync(dir,{recursive:true,mode:0o700});
const secrets=new Set();
for(const file of ['.env','.env.local']){
 try{for(const [key,value]of Object.entries(parseEnv(fs.readFileSync(path.join(root,file),'utf8'))))if(/PASSWORD|SECRET|TOKEN|API_KEY|DELIVERY_KEY|CA_CERT/i.test(key)&&value.length>=6)secrets.add(value);}catch{}
}
for(const [key,value]of Object.entries(process.env))if(/PASSWORD|SECRET|TOKEN|API_KEY|DELIVERY_KEY|CA_CERT/i.test(key)&&value.length>=6)secrets.add(value);
const redact=text=>{
 let out=text;
 for(const secret of [...secrets].sort((a,b)=>b.length-a.length))out=out.replaceAll(secret,'[REDACTED]');
 return out.replace(/(postgres(?:ql)?:\/\/)[^\s@]+@/gi,'$1[REDACTED]@');
};
const controller=new AbortController();let interrupted=false;
const onInterrupt=()=>{interrupted=true;controller.abort();};
process.once('SIGINT',onInterrupt);process.once('SIGTERM',onInterrupt);
const startedAt=new Date().toISOString(),results=[];
console.log(`\nADTIS · DIAGNÓSTICO DO SERVIDOR · ${mode.toUpperCase()}\n`);
console.log('Não aplica migrações, não reinicia serviços e não executa seed.');
console.log('Configuração de e-mail não comprova recebimento em uma caixa real.\n');
for(let i=0;i<plan.length;i++){
 const check=plan[i];
 if(interrupted){results.push({id:check.id,label:check.label,status:'NÃO VERIFICADO'});continue;}
 console.log(`[${i+1}/${plan.length}] Verificando: ${check.label}…`);
 const start=Date.now();
 const command=check.direct?process.execPath:(process.platform==='win32'?'npm.cmd':'npm');
 const commandArgs=check.direct||['run',check.script,...(check.args?['--',...check.args]:[])];
 const run=await runCommand(command,commandArgs,{cwd:root,timeoutMs:check.timeout||120000,signal:controller.signal});
 const output=redact(run.output);
 const status=interrupted?'NÃO VERIFICADO':classifyResult({...run,output});
 const log=path.join(dir,`${String(i+1).padStart(2,'0')}-${check.id.replaceAll(':','-')}.log`);
 fs.writeFileSync(log,output,{mode:0o600});
 const result={id:check.id,label:check.label,status,code:run.code,signal:run.signal,timedOut:run.timedOut,durationMs:Date.now()-start,log:path.relative(root,log)};
 results.push(result);
 console.log(`  [${status}] ${check.label} (${(result.durationMs/1000).toFixed(1)}s)`);
 if(check.id==='services')for(const line of output.split('\n').filter(l=>/^(GO|NODE|POSTGRESQL|WORKER):/.test(l)))console.log('    '+line);
 if(status!=='OK'){
  if(run.timedOut)console.log('    Prazo excedido; processo de verificação encerrado.');
  console.log('    Detalhes: '+result.log);
 }
}
const counts=Object.fromEntries(['OK','AVISO','FALHOU','NÃO VERIFICADO'].map(s=>[s,results.filter(r=>r.status===s).length]));
const exitCode=interrupted?130:counts.FALHOU?1:counts.AVISO||counts['NÃO VERIFICADO']?2:0;
const report={mode,startedAt,finishedAt:new Date().toISOString(),status:exitCode===0?'OK':exitCode===1?'FALHOU':'INCOMPLETO',exitCode,counts,results,scope:'Resultado somente das verificações executadas. Não comprova entrega externa de e-mail nem operação em produção.'};
const reportPath=path.join(dir,'report.json');
fs.writeFileSync(reportPath,JSON.stringify(report,null,2)+'\n',{mode:0o600});
console.log('\n────────────────────────────────────────────────────');
console.log(`RESUMO: ${counts.OK} OK · ${counts.AVISO} AVISO · ${counts.FALHOU} FALHOU · ${counts['NÃO VERIFICADO']} NÃO VERIFICADO`);
console.log(`RESULTADO: ${report.status}`);
console.log('Relatório: '+path.relative(root,reportPath));
if(mode==='quick')console.log('Testes funcionais não executados neste modo. Use npm run server:check:full.');
if(mode!=='complete')console.log('Integrações descartáveis: npm run server:check:complete.');
process.removeListener('SIGINT',onInterrupt);process.removeListener('SIGTERM',onInterrupt);
process.exitCode=exitCode;
