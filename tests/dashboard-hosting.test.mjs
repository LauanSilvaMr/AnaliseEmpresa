import test from 'node:test';import assert from 'node:assert/strict';
import {createServer} from 'node:http';import {mkdtemp,writeFile,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {frontendHandler} from '../server/frontend.mjs';import {DASHBOARDS} from '../frontend/src/shell/dashboard-registry.js';
test('os paths independentes e links administrativos antigos apontam para um destino autorizado pelo shell',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'adtis-routes-'));await writeFile(join(dir,'index.html'),'<html>shell</html>');t.after(()=>rm(dir,{recursive:true,force:true}));
 const serve=frontendHandler(dir);const server=createServer(async(req,res)=>{if(!await serve(req,res,new URL(req.url,'http://localhost').pathname)){res.writeHead(404);res.end();}});await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)));
 const base='http://127.0.0.1:'+server.address().port;
 for(const d of DASHBOARDS.filter(d=>!d.protected)){const r=await fetch(base+d.path,{redirect:'manual'});assert.equal(r.status,302,d.path);assert.equal(r.headers.get('location'),'/'+d.hash);}
 const uuid='00000000-0000-4000-8000-000000000001';const legacy=await fetch(base+'/pages/administracao-avancada.html?area=methods',{redirect:'manual'});assert.equal(legacy.headers.get('location'),'/#metodologia-disec');
 for(const path of ['/relatorios-oficiais','/auditoria-seguranca','/caixas-institucionais','/pessoas-convites']){const r=await fetch(base+path,{redirect:'manual'});assert.notEqual(r.status,302,path);}
 const removed=await fetch(base+'/pages/administracao-avancada.html?area=reports&empresa='+uuid,{redirect:'manual'});assert.notEqual(removed.status,302);
 const api=await fetch(base+'/api/does-not-exist');assert.equal(api.status,404);
});
