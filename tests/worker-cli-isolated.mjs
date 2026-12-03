// Starts the documented CLI against only a guarded, volume-free disposable DB.
import assert from 'node:assert/strict';
import {execFileSync,spawn} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {testRuntime} from './v2-test-runtime.mjs';
const ctx=await testRuntime(process.argv[2]);
const dir=mkdtempSync(join(tmpdir(),'adtis-worker-cli-'));
const tunnels=new Set(),sockets=new Set();
let child,proxy;
try{
 ctx.target.inspect();
 assert.equal(Number((await ctx.root.query('SELECT count(*) FROM identity.delivery_secret')).rows[0].count),0);
 assert.equal(Number((await ctx.root.query("SELECT count(*) FROM identity.communication WHERE state IN ('QUEUED','SENDING')")).rows[0].count),0);
 execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=localhost','-addext','subjectAltName=DNS:localhost,IP:127.0.0.1','-keyout',join(dir,'key.pem'),'-out',join(dir,'cert.pem')],{stdio:'ignore'});
 for(const name of ['key.pem','cert.pem'])execFileSync('docker',['cp',join(dir,name),process.argv[2]+':/tmp/'+name],{stdio:'ignore'});
 execFileSync('docker',['exec',process.argv[2],'chown','postgres:postgres','/tmp/key.pem','/tmp/cert.pem']);
 execFileSync('docker',['exec',process.argv[2],'chmod','600','/tmp/key.pem']);
 await ctx.root.query("ALTER SYSTEM SET ssl_cert_file='/tmp/cert.pem'");
 await ctx.root.query("ALTER SYSTEM SET ssl_key_file='/tmp/key.pem'");
 await ctx.root.query("ALTER SYSTEM SET ssl=on");
 await ctx.root.query('SELECT pg_reload_conf()');
 for(let i=0;i<50;i++){
  if((await ctx.root.query('SHOW ssl')).rows[0].ssl==='on')break;
  await new Promise(resolve=>setTimeout(resolve,100));
 }
 assert.equal((await ctx.root.query('SHOW ssl')).rows[0].ssl,'on');
 proxy=createServer(socket=>{
  sockets.add(socket);socket.on('error',()=>{});socket.on('close',()=>sockets.delete(socket));
  ctx.target.inspect();
  const tunnel=spawn('docker',['exec','-i',process.argv[2],'bash','-c','exec 3<>/dev/tcp/127.0.0.1/5432; cat <&3 & reader=$!; cat >&3; kill "$reader" 2>/dev/null; wait "$reader" 2>/dev/null'],{stdio:['pipe','pipe','ignore']});
  tunnels.add(tunnel);tunnel.stdin.on('error',()=>{});socket.pipe(tunnel.stdin);tunnel.stdout.pipe(socket);
  socket.on('close',()=>tunnel.kill());tunnel.on('close',()=>{tunnels.delete(tunnel);socket.destroy();});
 });
 await new Promise(resolve=>proxy.listen(0,'127.0.0.1',resolve));
 await ctx.root.query('DELETE FROM identity.delivery_worker_status');
 let output='';
 child=spawn(process.execPath,['scripts/delivery-worker.mjs'],{env:{...process.env,NODE_ENV:'test',DB_HOST:'127.0.0.1',DB_PORT:String(proxy.address().port),DB_NAME:'adtis_v2_test',DB_WORKER_PASSWORD:'disposable-trust-only',DB_CA_CERT:readFileSync(join(dir,'cert.pem'),'utf8'),DB_TLS_SERVERNAME:'localhost',EMAIL_PROVIDER:'resend',RESEND_API_KEY:'re_synthetic123456',RESEND_FROM:'ADTIS <token@adtis.app.br>',ADTIS_WORKER_STATUS_FILE:join(dir,'heartbeat.json')},stdio:['ignore','pipe','pipe']});
 child.stdout.on('data',data=>output+=data);child.stderr.on('data',data=>output+=data);
 let ready=false;
 for(let i=0;i<100;i++){
  const rows=(await ctx.root.query("SELECT provider FROM identity.delivery_worker_status WHERE checked_at>now()-interval '15 seconds'")).rows;
  if(rows.length){assert.equal(rows[0].provider,'resend');ready=true;break;}
  if(child.exitCode!==null)break;
  await new Promise(resolve=>setTimeout(resolve,100));
 }
 assert.ok(ready,'CLI must persist heartbeat in API disposable database; '+output);
 assert.match(output,/DELIVERY_WORKER_STARTED/);
 const stopped=once(child,'exit');child.kill('SIGTERM');await stopped;
 assert.equal(child.exitCode,0);
 console.log('PASS WORKER_CLI: documented entry point, TLS, app_worker, API database heartbeat and graceful shutdown; no external send');
}finally{
 child?.kill();for(const socket of sockets)socket.destroy();for(const tunnel of tunnels)tunnel.kill();
 if(proxy)await new Promise(resolve=>proxy.close(resolve));
 await ctx.close();rmSync(dir,{recursive:true,force:true});
}
