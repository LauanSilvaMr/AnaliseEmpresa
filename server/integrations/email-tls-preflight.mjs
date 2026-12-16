import { X509Certificate } from 'node:crypto';
import { createSecureContext } from 'node:tls';
import { readFileSync, existsSync } from 'node:fs';

export function inspectEmailTls(env, provider, {readFile = readFileSync, exists = existsSync} = {}) {
  const invalid = [];
  const checkCa = (name, read) => {
    try {
      const ca = read();
      const blocks = [...ca.matchAll(/-----BEGIN (CERTIFICATE|X509 CERTIFICATE|TRUSTED CERTIFICATE)-----[\s\S]*?-----END \1-----/g)].map(match => match[0]);
      const begins = ca.match(/-----BEGIN [^-]+-----/g) || [];
      const ends = ca.match(/-----END [^-]+-----/g) || [];
      if (!blocks.length || blocks.length !== begins.length || blocks.length !== ends.length) throw Error('INVALID_CA');
      for (const block of blocks) new X509Certificate(block);
      createSecureContext({ca});
    }
    catch { invalid.push(name); }
  };
  if (env.DB_CA_CERT) checkCa('DB_CA_CERT', () => env.DB_CA_CERT.replace(/\\n/g, '\n'));
  else if (env.DB_CA_PATH) checkCa('DB_CA_PATH', () => readFile(env.DB_CA_PATH, 'utf8'));
  else if (exists('.local/certs/server.crt')) checkCa('DB_CA_PATH', () => readFile('.local/certs/server.crt', 'utf8'));
  if (provider === 'smtp' && env.SMTP_CA_CERT) checkCa('SMTP_CA_CERT', () => env.SMTP_CA_CERT.replace(/\\n/g, '\n'));
  return {status: invalid.length ? 'CONFIG_INVALID' : 'TLS_REQUIRED', invalid};
}
