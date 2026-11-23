/** Counts lifecycle states without granting or assuming access. */
export function peopleSummary(accounts=[],invitations=[],clock=new Date()) {
 const users=Array.isArray(accounts)?accounts:[];
 const invites=Array.isArray(invitations)?invitations:[];
 return {
  accounts:users.length,
  active:users.filter(x=>x.active===true&&!x.activationPending).length,
  pending:users.filter(x=>Boolean(x.activationPending)).length,
  suspended:users.filter(x=>!x.active&&!x.activationPending).length,
  invitationsPending:invites.filter(x=>!x.consumed_at&&!x.revoked_at&&Number.isFinite(Date.parse(x.expires_at||""))&&Date.parse(x.expires_at)>clock.getTime()).length,
 };
}
