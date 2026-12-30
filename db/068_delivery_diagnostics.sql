SET search_path=pg_catalog;
ALTER TABLE identity.delivery_secret ADD COLUMN first_attempt_at timestamptz;
ALTER TABLE identity.delivery_secret ADD COLUMN transport_provider text CHECK(transport_provider IN ('resend','brevo','smtp','unknown'));
-- Existing retries have no reliable first-send timestamp; use the earlier issuance conservatively.
UPDATE identity.delivery_secret s SET first_attempt_at=t.created_at FROM identity.access_token t WHERE t.digest=s.digest AND s.attempts>0;
CREATE TABLE identity.delivery_failure(
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 access_digest text NOT NULL REFERENCES identity.access_token(digest) ON DELETE CASCADE,
 category text NOT NULL CHECK(category ~ '^HTTP_[45][0-9]{2}$' OR category IN
  ('DNS','CONNECTION','TLS','TIMEOUT','NETWORK','INVALID_RESPONSE','SMTP_REJECTED','SMTP_AUTHENTICATION','DECRYPTION','PERSISTENCE','LEASE_RELEASE','IDEMPOTENCY_EXPIRED','ACCEPTANCE_UNCERTAIN','UNKNOWN')),
 transient boolean NOT NULL,
 acceptance_uncertain boolean NOT NULL,
 attempt integer NOT NULL CHECK(attempt BETWEEN 1 AND 8),
 occurred_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE identity.delivery_failure ENABLE ROW LEVEL SECURITY;
ALTER TABLE identity.delivery_failure FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_only ON identity.delivery_failure TO app_migrator USING(true) WITH CHECK(true);
CREATE INDEX delivery_failure_occurred_at ON identity.delivery_failure(occurred_at);
CREATE INDEX delivery_secret_first_attempt_at ON identity.delivery_secret(first_attempt_at) WHERE attempts<8;

ALTER FUNCTION identity.claim_delivery() RENAME TO claim_delivery_067;
CREATE FUNCTION identity.claim_delivery(provider_name text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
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
  UPDATE identity.delivery_secret SET first_attempt_at=coalesce(first_attempt_at,now()),transport_provider=provider_name WHERE digest=item->>'digest';
 END IF;
 RETURN item;
END $$;

CREATE FUNCTION identity.claim_delivery() RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT identity.claim_delivery(NULL::text)
$$;

-- A new OTP has a fresh provider deduplication key and its own retry horizon.
ALTER FUNCTION identity.resend_registration(text,text,text,text,text,integer,uuid) RENAME TO resend_registration_067;
CREATE FUNCTION identity.resend_registration(digest_value text,ciphertext_value text,verifier_value text,
 verification_ciphertext_value text,dedupe_value text,ttl integer,request uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE previous_dedupe text;
BEGIN
 SELECT delivery_dedupe INTO previous_dedupe FROM identity.delivery_secret WHERE digest=digest_value;
 PERFORM identity.resend_registration_067(digest_value,ciphertext_value,verifier_value,verification_ciphertext_value,dedupe_value,ttl,request);
 UPDATE identity.delivery_secret SET first_attempt_at=NULL,transport_provider=NULL
 WHERE digest=digest_value AND delivery_dedupe=dedupe_value AND delivery_dedupe IS DISTINCT FROM previous_dedupe;
END $$;

CREATE FUNCTION identity.fail_delivery(digest_value text,lease uuid,category_value text,retryable_value boolean,uncertain_value boolean,retry_after integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE d identity.delivery_secret; retry_allowed boolean; delay_seconds integer;
BEGIN
 IF category_value IS NULL OR NOT(category_value ~ '^HTTP_[45][0-9]{2}$' OR category_value=ANY(ARRAY[
  'DNS','CONNECTION','TLS','TIMEOUT','NETWORK','INVALID_RESPONSE','SMTP_REJECTED','SMTP_AUTHENTICATION','DECRYPTION','PERSISTENCE','LEASE_RELEASE','IDEMPOTENCY_EXPIRED','ACCEPTANCE_UNCERTAIN','UNKNOWN']))
  OR retryable_value IS NULL OR uncertain_value IS NULL OR retry_after IS NULL OR retry_after NOT BETWEEN 0 AND 86400
 THEN RAISE EXCEPTION 'INVALID_DELIVERY_DIAGNOSTIC' USING ERRCODE='22023'; END IF;
 SELECT * INTO d FROM identity.delivery_secret WHERE digest=digest_value AND lease_id=lease FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 retry_allowed:=retryable_value AND d.attempts<8
  AND (category_value !~ '^HTTP_4' OR category_value='HTTP_429')
  AND coalesce(d.first_attempt_at,now())>now()-interval '23 hours';
 delay_seconds:=greatest(retry_after,(60*power(2,least(greatest(d.attempts-1,0),6)))::integer)+floor(random()*15)::integer;
 retry_allowed:=retry_allowed AND now()+make_interval(secs=>delay_seconds)<coalesce(d.first_attempt_at,now())+interval '23 hours';
 INSERT INTO identity.delivery_failure(access_digest,category,transient,acceptance_uncertain,attempt)
 VALUES(digest_value,category_value,retry_allowed,uncertain_value,greatest(d.attempts,1));
 UPDATE identity.delivery_secret SET lease_id=NULL,lease_until=NULL,last_error_code=category_value,
  next_attempt_at=now()+make_interval(secs=>delay_seconds),
  attempts=CASE WHEN retry_allowed THEN attempts ELSE 8 END,
  ciphertext=CASE WHEN retry_allowed THEN ciphertext ELSE '' END,
  verification_ciphertext=CASE WHEN retry_allowed THEN verification_ciphertext ELSE NULL END
 WHERE digest=digest_value;
 UPDATE identity.email_verification SET delivery_state=CASE WHEN retry_allowed THEN 'RETRYING' ELSE 'FAILED' END,last_failure_at=now()
 WHERE access_digest=digest_value AND delivery_state='SENDING';
 RETURN true;
END $$;

ALTER FUNCTION workflow.integration_management_view() RENAME TO integration_management_view_067;
CREATE FUNCTION workflow.integration_management_view() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE report jsonb; diagnostics jsonb;
BEGIN
 report:=workflow.integration_management_view_067();
 SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) INTO diagnostics FROM (
  SELECT category,count(*) count,bool_or(transient) transient,bool_or(acceptance_uncertain) "acceptanceUncertain",max(occurred_at) "lastOccurredAt"
  FROM identity.delivery_failure WHERE occurred_at>now()-interval '30 days' GROUP BY category ORDER BY max(occurred_at) DESC
 )x;
 RETURN jsonb_set(report,'{delivery}',report->'delivery'||jsonb_build_object('diagnostics',diagnostics,'diagnosticRetentionDays',30));
END $$;

ALTER FUNCTION identity.record_delivery_worker(text,text) RENAME TO record_delivery_worker_067;
CREATE FUNCTION identity.record_delivery_worker(provider_name text,outcome text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 PERFORM identity.record_delivery_worker_067(provider_name,outcome);
 DELETE FROM identity.delivery_failure WHERE id IN (
  SELECT id FROM identity.delivery_failure WHERE occurred_at<now()-interval '30 days' ORDER BY occurred_at LIMIT 200
 );
END $$;
REVOKE ALL ON FUNCTION identity.claim_delivery_067(),identity.claim_delivery(),identity.claim_delivery(text),
 identity.resend_registration_067(text,text,text,text,text,integer,uuid),identity.resend_registration(text,text,text,text,text,integer,uuid),
 identity.fail_delivery(text,uuid,text,boolean,boolean,integer),workflow.integration_management_view_067(),workflow.integration_management_view(),
 identity.record_delivery_worker_067(text,text),identity.record_delivery_worker(text,text) FROM PUBLIC,app_api,app_auth,app_worker;
INSERT INTO adtis.schema_migration(version) VALUES('068_delivery_diagnostics');
