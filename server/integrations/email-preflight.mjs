import { validateMailOrigin } from '../email-origin.mjs';
// Read-only diagnostics. Never return configuration values or raw errors.
const present = value => typeof value === 'string' && value.trim().length > 0;
const validPort = value => /^\d{1,5}$/.test(value) && Number(value) >= 1 && Number(value) <= 65535;
const email = value => typeof value === 'string' && value.length <= 254 && !/[\r\n<>]/.test(value) && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
const sender = value => email(value) || (typeof value === 'string' && email(value.match(/^([^\r\n<>]{1,80}) <([^<>\r\n]+)>$/)?.[2]));
const webhookSecret = value => /^whsec_[A-Za-z0-9+/]+={0,2}$/.test(value) && Buffer.from(value.slice(6), 'base64').length >= 16 && Buffer.from(value.slice(6), 'base64').length <= 128;
const safeHost = value => !/[\s\x00-\x1f/]/.test(value);
const providers = ['resend', 'brevo', 'smtp'];

export function inspectEmailConfiguration(env = process.env) {
  const selected = (env.EMAIL_PROVIDER?.trim() || (env.RESEND_API_KEY?.trim() ? 'resend' : 'smtp')).toLowerCase();
  const provider = providers.includes(selected) ? selected : null;
  const section = (required, optional = {}) => {
    const missing = [], invalid = [];
    for (const [name, validate] of Object.entries(required)) {
      if (!present(env[name])) missing.push(name);
      else if (!validate(env[name])) invalid.push(name);
    }
    for (const [name, validate] of Object.entries(optional)) {
      if (present(env[name]) && !validate(env[name])) invalid.push(name);
    }
    return {missing, invalid, status: invalid.length ? 'CONFIG_INVALID' : missing.length ? 'CONFIG_INCOMPLETE' : 'CONFIGURED'};
  };
  const transport = provider === 'resend'
    ? section({RESEND_API_KEY: v => /^re_[A-Za-z0-9_-]{8,}$/.test(v), RESEND_FROM: sender})
    : provider === 'brevo'
      ? section({BREVO_API_KEY: v => v.length >= 16 && !/[\s\x00-\x1f]/.test(v), BREVO_FROM_EMAIL: email})
      : provider === 'smtp'
        ? section({SMTP_HOST: safeHost, SMTP_FROM: sender, ...(present(env.SMTP_USER) ? {SMTP_PASSWORD: present} : {}), ...(present(env.SMTP_PASSWORD) ? {SMTP_USER: present} : {})}, {SMTP_PORT: validPort, SMTP_SECURE: v => ['true','false'].includes(v), SMTP_STARTTLS: v => ['true','false'].includes(v)})
        : {missing: [], invalid: ['EMAIL_PROVIDER'], status: 'CONFIG_INVALID'};
  const isHosted = env.NODE_ENV === 'production' || env.VERCEL === '1' || Boolean(env.RAILWAY_ENVIRONMENT_ID || env.RAILWAY_PROJECT_ID);
  if (provider === 'resend' && isHosted && transport.status === 'CONFIGURED') {
    const allowed = String(env.RESEND_ALLOWED_DOMAINS || 'adtis.app.br').split(',').map(d => d.trim().toLowerCase()).filter(Boolean);
    const matchedSender = env.RESEND_FROM?.match(/<([^<>\r\n]+)>$/)?.[1] || env.RESEND_FROM;
    const domain = matchedSender?.split('@')[1]?.toLowerCase() || '';
    if (!allowed.includes(domain)) {
      if (!transport.invalid.includes('RESEND_FROM')) transport.invalid.push('RESEND_FROM');
      transport.status = 'CONFIG_INVALID';
    }
  }
  if (provider === 'smtp' && env.SMTP_SECURE === 'false' && env.SMTP_STARTTLS !== 'true' && (!['localhost','127.0.0.1','::1'].includes(env.SMTP_HOST) || present(env.SMTP_USER))) {
    if (!transport.invalid.includes('SMTP_SECURE')) transport.invalid.push('SMTP_SECURE');
    transport.status = 'CONFIG_INVALID';
  }
  let localOrigin = false;
  try { localOrigin = ['localhost', '127.0.0.1', '[::1]'].includes(new URL(env.APP_ORIGIN).hostname); } catch {}
  const application = section({APP_ORIGIN: value => { try { validateMailOrigin(value, env); return true; } catch { return false; } }, ADTIS_DELIVERY_KEY: v => /^[a-f0-9]{64}$/.test(v),
    ...(localOrigin && env.EMAIL_LOCAL_ALLOW_ALL !== '1' ? {EMAIL_LOCAL_RECIPIENTS: value => value.split(',').every(address => email(address.trim()))} : {})});
  const worker = section({DB_HOST: safeHost, DB_NAME: present, DB_WORKER_PASSWORD: present}, {DB_PORT: validPort});
  const webhook = provider === 'resend' || present(env.RESEND_WEBHOOK_SECRET) ? section({RESEND_WEBHOOK_SECRET: webhookSecret}) : {missing: [], invalid: [], status: 'NOT_APPLICABLE'};
  if (provider === 'resend' && !present(env.RESEND_WEBHOOK_SECRET)) webhook.status = 'NOT_CONFIGURED';
  const hasProviderSettings = ['EMAIL_PROVIDER','RESEND_API_KEY','RESEND_FROM','BREVO_API_KEY','BREVO_FROM_EMAIL','SMTP_HOST','SMTP_FROM'].some(k => present(env[k]));
  const sections = [transport, application, worker];
  const status = !hasProviderSettings ? 'NOT_CONFIGURED' : sections.some(s => s.invalid.length) ? 'CONFIG_INVALID' : sections.some(s => s.missing.length) ? 'CONFIG_INCOMPLETE' : 'CONFIGURED';
  return {provider, selection: present(env.EMAIL_PROVIDER) ? 'EXPLICIT' : 'DEFAULT', status, transport, application, worker, webhook, databaseTls: 'REQUIRED_BY_WORKER', connectivity: 'NOT_CHECKED', delivery: 'NOT_CHECKED'};
}

// Catalog and session inspection only: no call to claim_delivery, settle_delivery or a heartbeat mutation.
export async function inspectWorkerContract(query) {
  try {
    const {rows} = await query(`SELECT current_user = 'app_worker' AS role_ok,
      coalesce(has_function_privilege(to_regprocedure('identity.claim_delivery(text)'), 'EXECUTE')
        OR has_function_privilege(to_regprocedure('identity.claim_delivery()'), 'EXECUTE'), false) AS claim_ok,
      coalesce(has_function_privilege(to_regprocedure('identity.settle_delivery(text,uuid,boolean,uuid)'), 'EXECUTE'), false) AS settle_ok,
      coalesce(has_function_privilege(to_regprocedure('identity.fail_delivery(text,uuid,text,boolean,boolean,integer)'), 'EXECUTE'), false) AS fail_ok,
      coalesce(has_function_privilege(to_regprocedure('identity.claim_communication(text)'), 'EXECUTE'), false) AS communication_claim_ok,
      coalesce(has_function_privilege(to_regprocedure('identity.record_delivery_worker(text,text)'), 'EXECUTE'), false) AS heartbeat_ok,
      coalesce((SELECT ssl FROM pg_stat_ssl WHERE pid = pg_backend_pid()), false) AS tls_ok`);
    const row = rows?.[0] || {};
    const requiredKeys = ['role_ok','claim_ok','settle_ok','heartbeat_ok','tls_ok'];
    const optionalKeys = ['fail_ok','communication_claim_ok'].filter(k => Object.hasOwn(row, k));
    const checks = Object.fromEntries([...requiredKeys, ...optionalKeys].map(k => [k, row[k] === true]));
    return {status: Object.values(checks).every(Boolean) ? 'CONTRACT_READY' : 'CONTRACT_INCOMPLETE', checks};
  } catch { return {status: 'DATABASE_UNAVAILABLE'}; }
}
