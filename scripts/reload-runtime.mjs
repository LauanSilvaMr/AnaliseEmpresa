import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

export function resolveDbEnv(source, root) {
  const env = { ...source };
  env.DB_HOST ||= 'localhost';
  env.DB_PORT ||= '55432';
  env.DB_NAME ||= 'adtis';
  env.DB_APP_USER ||= 'app_api';
  env.DB_CA_PATH = path.resolve(root, env.DB_CA_PATH || '.local/certs/server.crt');
  return env;
}

// Linux: identity includes start time, not just PID (which can be reused).
export function processIdentity(pid) {
  if (!Number.isSafeInteger(pid) || pid <= 1) return null;
  try {
    const stat = fs.readFileSync(`/proc/${pid}/stat`, 'utf8');
    const fields = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
    if (fields[0] === 'Z' || fields[0] === 'X') return null;
    return {pid, start: fields[19], cwd: fs.realpathSync(`/proc/${pid}/cwd`),
      exe: fs.readlinkSync(`/proc/${pid}/exe`),
      argv: fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8')};
  } catch { return null; }
}

export function sameProcess(record, root) {
  if (!record || typeof record.start !== 'string') return false;
  const current = processIdentity(record.pid);
  try {
    return !!current && current.cwd === fs.realpathSync(root) &&
      current.start === record.start && current.exe === record.exe && current.argv === record.argv;
  } catch { return false; }
}

export async function assertPortFree(host, port) {
  if (!Number.isInteger(Number(port)) || Number(port) < 1 || Number(port) > 65535) throw new Error('INVALID_PORT');
  const server = net.createServer();
  await new Promise((resolve, reject) => {
    server.once('error', err => reject(new Error(`PORT_UNAVAILABLE ${host}:${port} (${err.code || 'UNKNOWN'})`)));
    server.listen({host, port:Number(port), exclusive:true}, () => server.close(err => err ? reject(err) : resolve()));
  });
}

export async function waitForReady({label, timeoutMs=15000, alive, probe, accept=s=>s.ok, detail=()=>''}) {
  const deadline = Date.now() + timeoutMs;
  let last = {status:0};
  let interval=100;
  while (Date.now() < deadline) {
    if (!alive()) throw new Error(`${label} PROCESS_EXITED. ${detail()}`);
    last = await probe();
    if (!alive()) throw new Error(`${label} PROCESS_EXITED. ${detail()}`);
    if (accept(last)) return last;
    await sleep(Math.min(interval, Math.max(0, deadline-Date.now())));
    interval=Math.min(500, interval*2);
  }
  throw new Error(`${label} READINESS_TIMEOUT ${timeoutMs}ms (HTTP ${last.status || 0}). ${detail()}`);
}

export function isFreshHeartbeat(status, now=Date.now(), maxAgeMs=60000) {
  const age=now-Date.parse(status?.checkedAt || '');
  return Number.isFinite(age)&&age>=0&&age<=maxAgeMs;
}
