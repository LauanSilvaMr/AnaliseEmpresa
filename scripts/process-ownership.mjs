import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

function inspect(pid) {
  if (!Number.isSafeInteger(pid) || pid <= 1 || process.platform !== 'linux') return null;
  try {
    const base=`/proc/${pid}`;
    const stat=fs.readFileSync(`${base}/stat`,'utf8');
    const fields=stat.slice(stat.lastIndexOf(')')+2).split(' ');
    if (fields[0]==='Z') return null;
    const env=fs.readFileSync(`${base}/environ`,'utf8').split('\0');
    return {
      pid,
      uid:fs.statSync(base).uid,
      root:fs.realpathSync(`${base}/cwd`),
      executable:fs.realpathSync(`${base}/exe`),
      argv:fs.readFileSync(`${base}/cmdline`,'utf8').split('\0').filter(Boolean),
      startTicks:fields[19],
      bootId:fs.readFileSync('/proc/sys/kernel/random/boot_id','utf8').trim(),
      instance:env.find(v=>v.startsWith('ADTIS_RUNTIME_INSTANCE='))?.slice('ADTIS_RUNTIME_INSTANCE='.length),
    };
  } catch { return null; }
}

export function captureProcessIdentity(pid,{root,argv,instance}) {
  const record=inspect(pid);
  if (!record || !instance || record.instance!==instance || record.uid!==process.getuid() ||
      record.root!==fs.realpathSync(root) || JSON.stringify(record.argv)!==JSON.stringify(argv) ||
      record.executable!==fs.realpathSync(argv[0])) return null;
  return record;
}

export function matchesProcessIdentity(record,{root,argv}) {
  if (!record || typeof record!=='object' || !path.isAbsolute(root)) return false;
  const current=captureProcessIdentity(record.pid,{root,argv,instance:record.instance});
  return Boolean(current && current.startTicks===record.startTicks && current.bootId===record.bootId &&
    current.executable===record.executable && current.uid===record.uid && current.root===record.root &&
    JSON.stringify(current.argv)===JSON.stringify(record.argv));
}

export async function stopOwnedProcess(record,expected,{graceMs=5000}={}) {
  if (!matchesProcessIdentity(record,expected)) return false;
  try { process.kill(record.pid,'SIGTERM'); } catch { return false; }
  const deadline=Date.now()+graceMs;
  while (Date.now()<deadline && matchesProcessIdentity(record,expected)) await delay(50);
  // Recheck boot, start time, command, cwd, owner and instance immediately before escalation.
  if (matchesProcessIdentity(record,expected)) {
    try { process.kill(record.pid,'SIGKILL'); } catch {}
  }
  return true;
}
