const loopback = host => ['localhost', '127.0.0.1', '[::1]'].includes(host);

export function validateMailOrigin(origin, environment = process.env) {
  let url;
  try { url = new URL(origin); } catch { throw Error('INVALID_MAIL_ORIGIN'); }
  const hosted = environment.NODE_ENV === 'production' || environment.VERCEL === '1' ||
    Boolean(environment.RAILWAY_ENVIRONMENT_ID || environment.RAILWAY_PROJECT_ID);
  const allowed = String(environment.APP_ORIGIN_ALLOWED_DOMAINS || 'adtis.app.br')
    .split(',').map(host => host.trim().toLowerCase()).filter(Boolean);
  if (url.origin !== origin ||
      !(url.protocol === 'https:' || url.protocol === 'http:' && loopback(url.hostname)) ||
      hosted && (url.protocol !== 'https:' || loopback(url.hostname) || !allowed.includes(url.hostname))) {
    throw Error('INVALID_MAIL_ORIGIN');
  }
  return url;
}

// Local installations can explicitly allow public registration delivery.
export function validateMailDestination(actionUrl, recipient, environment = process.env) {
  let url;
  try { url = new URL(actionUrl); } catch { throw Error('INVALID_MAIL_ORIGIN'); }
  validateMailOrigin(url.origin, environment);
  if (loopback(url.hostname) && environment.EMAIL_LOCAL_ALLOW_ALL !== '1') {
    const allowed = String(environment.EMAIL_LOCAL_RECIPIENTS || '').split(',').map(v => v.trim().toLowerCase());
    if (!allowed.includes(String(recipient).trim().toLowerCase())) throw Error('LOCAL_MAIL_RECIPIENT_NOT_AUTHORIZED');
  }
}
