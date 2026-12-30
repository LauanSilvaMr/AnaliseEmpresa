// Explicit allowlist: never accept arbitrary Docker targets or data directories.
function refuse() { throw Error('LOCAL_DB_REFUSED: perfil ou configuração local incompatível; preserve os recursos existentes.'); }
export function localDbProfile(args) {
  if (args.length === 0) return Object.freeze({ id: 'default', name: 'adtis-postgres', volume: 'adtis_pgdata', port: 55432, database: 'adtis', certDir: '.local/certs' });
  if (args.length === 1 && args[0] === '--email-homologacao') return Object.freeze({ id: 'email-homologacao', name: 'adtis-email-homologacao-db-55434', volume: 'adtis_email_homologacao_pgdata_55434', port: 55434, database: 'adtis_email_homologacao', certDir: '.local/email-homologacao/certs' });
  refuse();
}
export function profileSettings(profile) {
  return { ADTIS_LOCAL_PROFILE: profile.id, DB_HOST: 'localhost', DB_PORT: String(profile.port), DB_NAME: profile.database, DB_ADMIN_USER: 'adtis_bootstrap', DB_CA_PATH: `${profile.certDir}/server.crt` };
}
const secrets = ['DB_ADMIN_PASSWORD', 'DB_APP_PASSWORD', 'DB_AUTH_PASSWORD', 'DB_WORKER_PASSWORD', 'ADTIS_DELIVERY_KEY'];
export function assertProfileEnvironment(profile, fileEnv, inheritedEnv) {
  const expected = profileSettings(profile);
  if (profile.id === 'default') {
    for (const env of [fileEnv, inheritedEnv]) if (env?.ADTIS_LOCAL_PROFILE && env.ADTIS_LOCAL_PROFILE !== 'default') refuse();
    return;
  }
  for (const key of ['DB_CA_CERT', 'DB_TLS_SERVERNAME']) if (fileEnv?.[key] || inheritedEnv[key]) refuse();
  if (fileEnv) {
    for (const [key, value] of Object.entries(expected)) if (fileEnv[key] !== value) refuse();
    for (const key of secrets) if (!/^[a-f0-9]{64}$/.test(fileEnv[key] || '')) refuse();
  }
  for (const key of [...Object.keys(expected), ...secrets]) {
    if (inheritedEnv[key] !== undefined && (!fileEnv || inheritedEnv[key] !== fileEnv[key])) refuse();
  }
}
