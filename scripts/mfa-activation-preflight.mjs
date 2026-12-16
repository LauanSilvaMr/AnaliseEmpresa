import { pathToFileURL } from 'node:url';

// Allowlist only non-secret facts. Never return a database row directly.
export function assessMfaActivation(state) {
 const blockers=[];
 if(state?.active!==true)blockers.push('ROOT_ACTIVE_REQUIRED');
 if(state?.enrolled!==true)blockers.push('ROOT_ENROLLMENT_REQUIRED');
 if(!Number.isInteger(state?.recovery_remaining)||state.recovery_remaining<1)blockers.push('ROOT_RECOVERY_CODES_REQUIRED');
 return {account:'lsnADMIN',active:state?.active===true,required:state?.required===true,enrolled:state?.enrolled===true,recoveryRemaining:Number.isInteger(state?.recovery_remaining)?state.recovery_remaining:0,ready:blockers.length===0,blockers};
}

export async function checkMfaActivation(client) {
 // Read-only transaction also rejects accidental future writes in this check.
 await client.query('BEGIN READ ONLY');
 try {
  const {rows}=await client.query(`SELECT identity.is_active(u.id) AS active,
   identity.mfa_needed(u.id) AS required,
   EXISTS(SELECT 1 FROM identity.mfa_device d WHERE d.user_id=u.id AND d.confirmed_at IS NOT NULL) AS enrolled,
   coalesce((SELECT cardinality(d.recovery_hashes) FROM identity.mfa_device d WHERE d.user_id=u.id AND d.confirmed_at IS NOT NULL),0) AS recovery_remaining
   FROM adtis.app_user u WHERE u.id='lsnADMIN'`);
  return assessMfaActivation(rows[0]);
 } finally { await client.query('ROLLBACK'); }
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 let client;
 try {
  const [{default:pg},{connection}]=await Promise.all([import('pg'),import('../server/config.mjs')]);
  client=new pg.Client(connection(true));
  await client.connect();
  const report=await checkMfaActivation(client);
  console.log(JSON.stringify(report,null,2));
  if(!report.ready)process.exitCode=2;
 } catch {
  // Driver errors may embed connection strings or SQL details.
  console.error('MFA_PREFLIGHT_UNAVAILABLE: verifique a conexão administrativa e as migrações; nenhum segredo foi exibido.');
  process.exitCode=1;
 } finally { if(client)await client.end(); }
}
