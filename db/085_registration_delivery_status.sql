SET search_path=pg_catalog;
-- A continuation is a bearer secret. Never return recipient, provider IDs or failure details.
CREATE FUNCTION identity.registration_delivery_status(digest_value text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT jsonb_build_object('state',coalesce((
  SELECT CASE WHEN v.last_failure_at IS NOT NULL AND v.delivery_state='QUEUED' THEN 'RETRYING' ELSE v.delivery_state END
  FROM identity.access_token t JOIN identity.email_verification v ON v.access_digest=t.digest
  WHERE t.digest=digest_value AND t.purpose='INVITE'
   AND t.template->'selfRegistration'='true'::jsonb AND NOT(t.template ? 'registrationDecoy')
   AND t.revoked_at IS NULL AND t.consumed_at IS NULL AND t.expires_at>now()
 ),'QUEUED'))
$$;
REVOKE ALL ON FUNCTION identity.registration_delivery_status(text) FROM PUBLIC,app_auth,app_worker;
GRANT EXECUTE ON FUNCTION identity.registration_delivery_status(text) TO app_api;
-- Acknowledging a resend must mean the previous OTP was replaced. Never steal
-- an active worker lease or consume a resend allowance for a deferred request.
CREATE OR REPLACE FUNCTION identity.resend_registration(digest_value text,ciphertext_value text,verifier_value text,
 verification_ciphertext_value text,dedupe_value text,ttl integer,request uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE previous_dedupe text; active_lease timestamptz;
BEGIN
 PERFORM 1 FROM identity.access_token WHERE digest=digest_value FOR UPDATE;
 SELECT delivery_dedupe,lease_until INTO previous_dedupe,active_lease
 FROM identity.delivery_secret WHERE digest=digest_value FOR UPDATE;
 IF active_lease>now() THEN
  RAISE EXCEPTION 'REGISTRATION_RESEND_WAIT' USING ERRCODE='P0001';
 END IF;
 PERFORM identity.resend_registration_067(digest_value,ciphertext_value,verifier_value,verification_ciphertext_value,dedupe_value,ttl,request);
 UPDATE identity.delivery_secret SET first_attempt_at=NULL,transport_provider=NULL
 WHERE digest=digest_value AND delivery_dedupe=dedupe_value AND delivery_dedupe IS DISTINCT FROM previous_dedupe;
END $$;
INSERT INTO adtis.schema_migration(version) VALUES('085_registration_delivery_status');
