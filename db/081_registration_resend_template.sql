SET search_path=pg_catalog;
CREATE OR REPLACE FUNCTION identity.claim_delivery(provider_name text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE item jsonb;
BEGIN
 provider_name:=coalesce(provider_name,'unknown');
 IF provider_name NOT IN ('resend','brevo','smtp','unknown') THEN RAISE EXCEPTION 'INVALID_DELIVERY_PROVIDER' USING ERRCODE='22023'; END IF;
 -- Persisted provider fences the crash window before any transport is invoked.
 WITH uncertain AS (
  UPDATE identity.delivery_secret SET attempts=8,ciphertext='',verification_ciphertext=NULL,
   last_error_code='ACCEPTANCE_UNCERTAIN',lease_id=NULL,lease_until=NULL
  WHERE attempts<8 AND (
   (lease_id IS NOT NULL AND lease_until<=now() AND transport_provider IS DISTINCT FROM 'resend')
   OR (transport_provider IS NOT NULL AND transport_provider<>provider_name AND attempts>0))
  RETURNING digest,attempts
 ), marked AS (
  UPDATE identity.email_verification v SET delivery_state='FAILED',last_failure_at=now()
  FROM uncertain WHERE v.access_digest=uncertain.digest AND v.delivery_state NOT IN ('REVOKED','EXPIRED') RETURNING v.access_digest
 ) INSERT INTO identity.delivery_failure(access_digest,category,transient,acceptance_uncertain,attempt)
 SELECT digest,'ACCEPTANCE_UNCERTAIN',false,true,attempts FROM uncertain;
 -- Never reuse a provider idempotency key after the safe retry window.
 WITH expired AS (
  UPDATE identity.delivery_secret SET attempts=8,ciphertext='',verification_ciphertext=NULL,last_error_code='IDEMPOTENCY_EXPIRED'
  WHERE attempts<8 AND first_attempt_at<=now()-interval '23 hours' AND coalesce(lease_until<=now(),true)
  RETURNING digest,attempts
 ), marked AS (
  UPDATE identity.email_verification v SET delivery_state='FAILED',last_failure_at=now()
  FROM expired WHERE v.access_digest=expired.digest AND v.delivery_state NOT IN ('REVOKED','EXPIRED') RETURNING v.access_digest
 ) INSERT INTO identity.delivery_failure(access_digest,category,transient,acceptance_uncertain,attempt)
 SELECT digest,'IDEMPOTENCY_EXPIRED',false,true,attempts FROM expired;
 item:=identity.claim_delivery_067();
 IF item IS NOT NULL THEN
  item:=item||jsonb_build_object('selfRegistration', EXISTS(
   SELECT 1 FROM identity.access_token t
   WHERE t.digest=item->>'digest' AND t.purpose='INVITE'
    AND t.template->'selfRegistration'='true'::jsonb
    AND NOT(t.template ? 'registrationDecoy')
  ));
  UPDATE identity.delivery_secret SET first_attempt_at=coalesce(first_attempt_at,now()),transport_provider=provider_name WHERE digest=item->>'digest';
 END IF;
 RETURN item;
END $$;


INSERT INTO adtis.schema_migration(version) VALUES('081_registration_resend_template');
