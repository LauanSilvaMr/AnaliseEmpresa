import {spawn} from 'node:child_process';

export function classifyResult({code, signal, timedOut, output=''}) {
  if(timedOut || signal || code !== 0) return 'FALHOU';
  const skipped=[...output.matchAll(/^# skipped (\d+)/gm)].some(m=>Number(m[1])>0);
  return skipped || /--- SKIP:|\bNOT_CHECKED\b|STOPPED \(não configurado\/desabilitado\)/.test(output) ? 'AVISO' : 'OK';
}
export function runCommand(command,args,{cwd,env=process.env,timeoutMs=120000,signal}={}) {
  return new Promise(resolve=>{
    if(signal?.aborted){resolve({code:null,signal:'SIGINT',output:'Interrompido.',timedOut:false});return;}
    let output='',timedOut=false,done=false,killTimer;
    const child=spawn(command,args,{cwd,env,stdio:['ignore','pipe','pipe'],detached:process.platform!=='win32'});
    const stop=()=>{
      if(!child.pid)return;
      const kill=s=>{try{if(process.platform!=='win32')process.kill(-child.pid,s);else child.kill(s);}catch{}};
      kill('SIGTERM');killTimer=setTimeout(()=>kill('SIGKILL'),2000);killTimer.unref();
    };
    const timer=setTimeout(()=>{timedOut=true;stop();},timeoutMs);
    const abort=()=>stop();signal?.addEventListener('abort',abort,{once:true});
    const append=data=>{output=(output+data.toString()).slice(-8*1024*1024);};
    child.stdout.on('data',append);child.stderr.on('data',append);
    const finish=(code,childSignal,error)=>{
      if(done)return;done=true;clearTimeout(timer);clearTimeout(killTimer);signal?.removeEventListener('abort',abort);
      resolve({code,signal:childSignal,output:output+(error?'\n'+error.message:''),timedOut});
    };
    child.once('error',error=>finish(null,null,error));child.once('close',(code,s)=>finish(code,s));
  });
}
export function checkPlan(mode,scripts) {
  const checks=[
    {id:'services',label:'Node, Go, PostgreSQL e worker',script:'reload:status',timeout:30000},
    {id:'database',label:'Segurança e estrutura do banco ativo',script:'db:check',timeout:60000},
    {id:'email',label:'Configuração e contrato do worker de e-mail',script:'email:preflight',args:['--database'],timeout:60000},
    {id:'frontend',label:'Integridade do frontend',script:'frontend:verify'},
  ];
  if(mode!=='quick')checks.push(
    {id:'types',label:'Tipagem do Web Analytics',script:'web-analytics:typecheck'},
    {id:'frontend-types',label:'Tipagem do frontend',script:'frontend:typecheck'},
    {id:'unit',label:'Regras, segurança e módulos (suíte padrão)',script:'test'},
    {id:'session',label:'Sessões persistentes',direct:['--test','tests/persistent-login.test.mjs']},
    {id:'browser',label:'Empresas, ranking e acompanhamento no navegador',direct:['--test','tests/dash-geral-browser.test.mjs','tests/ranking-browser.test.mjs','tests/acompanhamento-browser.test.mjs'],timeout:300000},
    {id:'disec-python',label:'Cálculo DISEC em Python',script:'test:disec:python'},
    {id:'disec-portfolio',label:'Impacto DISEC na carteira',script:'test:disec:portfolio'},
    {id:'child-python',label:'Armazenamento do Sistema Filho',script:'test:child:python'},
    {id:'go',label:'Motor Go e concorrência',script:'go:test',timeout:300000},
    {id:'build',label:'Compilação integrada',script:'build',timeout:300000},
  );
  if(mode==='complete'){
    const seen=new Set();
    for(const [script,command]of Object.entries(scripts)){
      if(!script.endsWith(':isolated')||seen.has(command))continue;
      seen.add(command);checks.push({id:script,label:'Integração isolada: '+script,script,timeout:1200000});
    }
    checks.push({id:'child-browser',label:'Sistema Filho no navegador (banco descartável)',script:'test:child:browser',timeout:600000});
  }
  return checks;
}
