SET search_path=pg_catalog;
-- A consumed continuation permits only this minimal, expiring status read.
CREATE FUNCTION identity.own_registration_status(digest_value text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT jsonb_build_object('protocol','ADTIS-'||replace(r.id::text,'-',''),
  'state',r.state,'requestedAt',r.requested_at,'verifiedAt',r.verified_at,
  'reviewedAt',r.reviewed_at,'expiresAt',t.expires_at)
 FROM identity.access_token t
 JOIN identity.registration r ON r.access_id=t.id AND r.user_id=t.user_id AND r.login=t.login
 JOIN identity.principal p ON p.user_id=r.user_id AND p.login=r.login
 JOIN identity.email_verification v ON v.access_digest=t.digest AND v.recipient=t.login
 WHERE digest_value ~ '^[a-f0-9]{64}$' AND t.digest=digest_value
  AND t.purpose='INVITE' AND t.template->'selfRegistration'='true'::jsonb
  AND NOT(t.template ? 'registrationDecoy')
  AND r.source IN ('SELF','CAPTURE') AND r.state IN ('PENDING_REVIEW','APPROVED','REJECTED')
  AND t.revoked_at IS NULL AND t.expires_at>now() AND t.consumed_at IS NOT NULL
  AND t.consumed_at<=t.expires_at AND r.consent_at IS NOT NULL AND r.consent_at<=t.consumed_at
  AND r.verified_at IS NOT NULL AND r.verified_at<=t.consumed_at
  AND v.revoked_at IS NULL AND v.verified_at IS NOT NULL AND v.used_at IS NOT NULL
  AND v.verified_at<=v.used_at AND v.used_at<=v.expires_at AND v.used_at<=t.consumed_at
$$;
REVOKE ALL ON FUNCTION identity.own_registration_status(text) FROM PUBLIC,app_api,app_auth,app_worker;
INSERT INTO adtis.schema_migration(version) VALUES('074_registration_own_status');
