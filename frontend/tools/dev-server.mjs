import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const base = resolve(fileURLToPath(new URL('..',import.meta.url)));
const port = Number(process.env.PORT || 4173);
const types = { '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8', '.json':'application/json; charset=utf-8', '.svg':'image/svg+xml', '.png':'image/png', '.ico':'image/x-icon' };
createServer(async(req,res)=>{
 try {
  const path = new URL(req.url,'http://localhost').pathname;
  const requested = decodeURIComponent(path==='/'?'/index.html':path);
  const full = resolve(base,'.'+requested);
  if(full!==base && !full.startsWith(base+sep)) {res.writeHead(403);res.end('Forbidden');return;}
  const f = await stat(full);
  if(!f.isFile()) throw new Error('not a file');
  const data=await readFile(full);
  res.writeHead(200, {'Content-Type':types[extname(full)]||'application/octet-stream','Cache-Control':'no-cache'});
  res.end(data);
 }catch(err){res.writeHead(404,{'Content-Type':'text/plain; charset=utf-8'});res.end('404 - Arquivo não encontrado');}
}).listen(port,()=>console.log(`ADTIS 2.0 em http://localhost:${port}`));
