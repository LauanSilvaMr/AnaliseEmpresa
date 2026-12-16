import { inspectEmailConfiguration, inspectWorkerContract } from '../server/integrations/email-preflight.mjs';
import { inspectEmailTls } from '../server/integrations/email-tls-preflight.mjs';

async function main() {
  const args = process.argv.slice(2);
  if (args.some(arg => arg !== '--database') || args.length > 1) {
    console.error('Uso: npm run email:preflight [-- --database]');
    process.exitCode = 2;
    return;
  }
  const { workerConnection } = await import('../server/config.mjs');
  const report = inspectEmailConfiguration();
  report.tls = inspectEmailTls(process.env, report.provider);
  const invalidTls = report.tls.invalid;
  try { import.meta.resolve('pg'); report.dependency = 'AVAILABLE'; }
  catch { report.dependency = 'MISSING_PG'; }
  report.database = {status: 'NOT_CHECKED'};
  if (args.includes('--database')) {
    if (report.worker.status !== 'CONFIGURED' || invalidTls.length || report.dependency !== 'AVAILABLE') {
      report.database = {status: 'CHECK_BLOCKED'};
    } else {
      let pool;
      try {
        const { default: pg } = await import('pg');
        pool = new pg.Pool(workerConnection());
        report.database = await inspectWorkerContract(sql => pool.query(sql));
      } catch { report.database = {status: 'DATABASE_UNAVAILABLE'}; }
      finally { if (pool) await pool.end(); }
    }
  }
  console.log(JSON.stringify(report, null, 2));
  if (report.status !== 'CONFIGURED' || invalidTls.length || report.dependency !== 'AVAILABLE' || report.webhook.status === 'CONFIG_INVALID' || (args.length && report.database.status !== 'CONTRACT_READY')) process.exitCode = 1;
}
main().catch(() => { console.error('EMAIL_PREFLIGHT_UNAVAILABLE'); process.exitCode = 1; });
