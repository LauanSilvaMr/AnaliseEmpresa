import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

export function workerIsReady(file, now=Date.now()) {
  try {
    const state=JSON.parse(fs.readFileSync(file,'utf8'));
    const age=now-Date.parse(state.checkedAt);
    if (!Number.isSafeInteger(state.pid)||state.pid<1||age<0||age>45000||!['idle','accepted','failed'].includes(state.outcome)) return false;
    process.kill(state.pid,0);
    return true;
  } catch { return false; }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 process.exitCode=workerIsReady(process.env.ADTIS_WORKER_STATUS_FILE||'/tmp/adtis-delivery-status.json')?0:1;
}
