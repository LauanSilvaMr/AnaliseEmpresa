import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { processIdentity, sameProcess, waitForReady, assertPortFree, isFreshHeartbeat, resolveDbEnv } from '../scripts/reload-runtime.mjs';

test('PID de outro workspace não é aceito', async () => {
  const cwd = await mkdtemp(path.join(tmpdir(), 'adtis-other-'));
  const child = spawn(process.execPath, ['-e', 'setInterval(()=>{},1000)'], {cwd});
  try {
    await once(child, 'spawn');
    const id = processIdentity(child.pid);
    assert.ok(id);
    assert.equal(sameProcess(id, cwd), true);
    assert.equal(sameProcess(id, process.cwd()), false);
    assert.equal(sameProcess({...id, start: '0'}, cwd), false);
  } finally { child.kill(); await once(child, 'exit'); await rm(cwd, {recursive:true, force:true}); }
});

test('porta ocupada é rejeitada sem encerrar o dono', async () => {
  const server = net.createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try { await assert.rejects(assertPortFree('127.0.0.1', server.address().port), /PORT_UNAVAILABLE/); }
  finally { await new Promise(resolve => server.close(resolve)); }
});

test('readiness não espera timeout quando o processo já encerrou', async () => {
  let probes = 0;
  await assert.rejects(waitForReady({label:'GO', timeoutMs:15000, alive:()=>false, probe:async()=>{probes++;return {ok:false,status:0};}}), /PROCESS_EXITED/);
  assert.equal(probes,0);
});

test('readiness rejeita resposta HTTP 200 em modo memória obrigatório', async () => {
  await assert.rejects(waitForReady({label:'GO',timeoutMs:30,alive:()=>true,probe:async()=>({ok:true,status:200,data:{ready:true,storage_mode:'memory'}}),accept:s=>s.ok&&s.data?.ready===true&&s.data?.storage_mode==='postgres'}), /READINESS_TIMEOUT/);
});

test('readiness aceita somente condição esperada', async () => {
  let n=0;
  const res=await waitForReady({label:'GO',timeoutMs:1500,alive:()=>true,probe:async()=>++n===1?{ok:false,status:503}:{ok:true,status:200,data:{ready:true,storage_mode:'postgres'}},accept:s=>s.ok&&s.data?.storage_mode==='postgres'});
  assert.equal(res.status,200);
  assert.equal(n,2);
});

test('heartbeat velho, futuro ou inválido não é ativo', () => {
  const now=Date.now();
  assert.equal(isFreshHeartbeat({checkedAt:new Date(now-1000).toISOString()},now),true);
  assert.equal(isFreshHeartbeat({checkedAt:new Date(now-61000).toISOString()},now),false);
  assert.equal(isFreshHeartbeat({checkedAt:new Date(now+1000).toISOString()},now),false);
  assert.equal(isFreshHeartbeat({checkedAt:'invalid'},now),false);
});

test('defaults do banco são os mesmos do Node e CA de outra instalação não é usada', () => {
  const env=resolveDbEnv({DB_APP_PASSWORD:'test'},'/tmp/workspace');
  assert.equal(env.DB_HOST,'localhost');
  assert.equal(env.DB_PORT,'55432');
  assert.equal(env.DB_NAME,'adtis');
  assert.equal(env.DB_APP_USER,'app_api');
  assert.equal(env.DB_CA_PATH,'/tmp/workspace/.local/certs/server.crt');
});
