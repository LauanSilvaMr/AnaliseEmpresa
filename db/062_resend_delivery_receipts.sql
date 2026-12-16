SET search_path=pg_catalog;

ALTER TABLE identity.email_verification DROP CONSTRAINT email_verification_delivery_state_check;
-- The previous worker used DELIVERED for transport acceptance. No receipt exists for those rows.
UPDATE identity.email_verification SET delivery_state='ACCEPTED',delivered_at=NULL
WHERE delivery_state='DELIVERED';
ALTER TABLE identity.email_verification ADD CONSTRAINT email_verification_delivery_state_check
CHECK (delivery_state IN (
  'QUEUED','SENDING','RETRYING','ACCEPTED','DEFERRED','DELIVERED','BOUNCED','COMPLAINED',
  'SUPPRESSED','FAILED','EXPIRED','REVOKED'
));

CREATE TABLE identity.resend_delivery_receipt (
  message_id uuid PRIMARY KEY,
  access_digest text NOT NULL REFERENCES identity.access_token(digest) ON DELETE CASCADE,
  accepted_at timestamptz NOT NULL DEFAULT now(),
  event_at timestamptz,
  state text NOT NULL DEFAULT 'ACCEPTED' CHECK (state IN (
    'ACCEPTED','DEFERRED','FAILED','DELIVERED','BOUNCED','SUPPRESSED','COMPLAINED'
  ))
);
ALTER TABLE identity.resend_delivery_receipt ENABLE ROW LEVEL SECURITY;
ALTER TABLE identity.resend_delivery_receipt FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_only ON identity.resend_delivery_receipt TO app_migrator USING (true) WITH CHECK (true);
CREATE INDEX resend_delivery_receipt_accepted_at ON identity.resend_delivery_receipt(accepted_at);
CREATE INDEX resend_delivery_receipt_access_digest ON identity.resend_delivery_receipt(access_digest);

CREATE FUNCTION identity.settle_delivery(digest_value text, lease uuid, success boolean, message_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE attempt_count integer;
BEGIN
  SELECT attempts INTO attempt_count
  FROM identity.delivery_secret
  WHERE digest=digest_value AND lease_id=lease
  FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF success THEN
    IF message_id IS NOT NULL THEN
      INSERT INTO identity.resend_delivery_receipt(message_id,access_digest) VALUES(message_id,digest_value);
    END IF;
    UPDATE identity.email_verification SET delivery_state='ACCEPTED'
    WHERE access_digest=digest_value AND delivery_state='SENDING';
    DELETE FROM identity.delivery_secret WHERE digest=digest_value;
  ELSE
    UPDATE identity.delivery_secret
    SET lease_id=NULL,lease_until=NULL,last_error_code='DELIVERY_FAILED',
      next_attempt_at=now()+power(2,least(attempt_count-1,6))::integer*interval '1 minute'
    WHERE digest=digest_value;
    UPDATE identity.email_verification
    SET delivery_state=CASE WHEN attempt_count>=8 THEN 'FAILED' ELSE 'RETRYING' END,
      last_failure_at=now()
    WHERE access_digest=digest_value AND delivery_state='SENDING';
  END IF;
  RETURN true;
END $$;

CREATE OR REPLACE FUNCTION identity.finish_delivery(digest_value text, lease uuid, success boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
  PERFORM identity.settle_delivery(digest_value,lease,success,NULL);
END $$;

CREATE FUNCTION identity.record_resend_receipt(message uuid, receipt_state text, occurred_at timestamptz)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE
  known identity.resend_delivery_receipt;
  precedence constant text[] := ARRAY['ACCEPTED','DEFERRED','FAILED','DELIVERED','BOUNCED','SUPPRESSED','COMPLAINED'];
BEGIN
  IF occurred_at IS NULL OR occurred_at>now()+interval '5 minutes'
     OR array_position(precedence,receipt_state) IS NULL THEN
    RAISE EXCEPTION 'INVALID_DELIVERY_RECEIPT' USING ERRCODE='22023';
  END IF;
  SELECT * INTO known FROM identity.resend_delivery_receipt WHERE message_id=message FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF coalesce(known.event_at, '-infinity'::timestamptz)>occurred_at OR
     array_position(precedence,known.state)>=array_position(precedence,receipt_state) THEN
    RETURN true;
  END IF;
  UPDATE identity.resend_delivery_receipt SET state=receipt_state,event_at=occurred_at WHERE message_id=message;
  UPDATE identity.email_verification
  SET delivery_state=receipt_state,
    delivered_at=CASE WHEN receipt_state='DELIVERED' THEN occurred_at ELSE delivered_at END
  WHERE access_digest=known.access_digest
    AND delivery_state NOT IN ('REVOKED','EXPIRED');
  RETURN true;
END $$;

CREATE OR REPLACE FUNCTION workflow.integration_management_view() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE
  settings workflow.integration_settings;
  worker identity.delivery_worker_status;
  queue jsonb;
  receipts jsonb;
BEGIN
  PERFORM identity.require_permission('environment.read');
  SELECT * INTO STRICT settings FROM workflow.integration_settings WHERE singleton;
  SELECT * INTO worker FROM identity.delivery_worker_status WHERE singleton;
  SELECT jsonb_build_object(
    'pending',count(*) FILTER (WHERE s.attempts<8 AND s.next_attempt_at<=now() AND coalesce(s.lease_until<=now(),true)),
    'retrying',count(*) FILTER (WHERE s.attempts<8 AND s.next_attempt_at>now() AND s.lease_id IS NULL),
    'sending',count(*) FILTER (WHERE s.lease_until>now()),
    'failed',count(*) FILTER (WHERE s.attempts>=8 AND coalesce(s.lease_until<=now(),true))
  ) INTO queue
  FROM identity.delivery_secret s
  JOIN identity.access_token t ON t.digest=s.digest
  LEFT JOIN identity.email_verification v ON v.access_digest=s.digest
  WHERE t.revoked_at IS NULL AND t.consumed_at IS NULL AND t.expires_at>now()
    AND (v.access_digest IS NULL OR (v.revoked_at IS NULL AND v.expires_at>now()));
  SELECT jsonb_build_object(
    'accepted',count(*) FILTER (WHERE state='ACCEPTED'),
    'deferred',count(*) FILTER (WHERE state='DEFERRED'),
    'delivered',count(*) FILTER (WHERE state='DELIVERED'),
    'bounced',count(*) FILTER (WHERE state='BOUNCED'),
    'complained',count(*) FILTER (WHERE state='COMPLAINED'),
    'suppressed',count(*) FILTER (WHERE state='SUPPRESSED'),
    'providerFailed',count(*) FILTER (WHERE state='FAILED')
  ) INTO receipts
  FROM identity.resend_delivery_receipt WHERE accepted_at>now()-interval '30 days';
  RETURN jsonb_build_object(
    'revision',settings.revision,
    'enabled',jsonb_build_object('cnpj',settings.cnpj,'cep',settings.cep,'search',settings.search),
    'delivery',queue || jsonb_build_object(
      'resendReceipts',receipts,
      'online',coalesce(worker.checked_at>=now()-interval '1 minute',false),
      'provider',worker.provider,'lastCheckAt',worker.checked_at,
      'lastAcceptedAt',worker.accepted_at,'lastFailureAt',worker.failed_at
    )
  );
END $$;

CREATE OR REPLACE FUNCTION identity.record_delivery_worker(provider_name text, outcome text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE reported_at timestamptz := clock_timestamp();
BEGIN
  IF outcome IS NULL OR outcome NOT IN ('idle','accepted','failed') THEN
    RAISE EXCEPTION 'INVALID_DELIVERY_STATUS' USING ERRCODE='22023';
  END IF;
  DELETE FROM identity.resend_delivery_receipt r
  WHERE r.message_id IN (
    SELECT message_id FROM identity.resend_delivery_receipt
    WHERE accepted_at<reported_at-interval '30 days' ORDER BY accepted_at LIMIT 200
  );
  INSERT INTO identity.delivery_worker_status AS old(provider,checked_at,accepted_at,failed_at)
  VALUES (provider_name,reported_at,
    CASE WHEN outcome='accepted' THEN reported_at END,
    CASE WHEN outcome='failed' THEN reported_at END)
  ON CONFLICT(singleton) DO UPDATE SET
    provider=CASE WHEN excluded.checked_at>=old.checked_at THEN excluded.provider ELSE old.provider END,
    checked_at=greatest(excluded.checked_at,old.checked_at),
    accepted_at=greatest(excluded.accepted_at,old.accepted_at),
    failed_at=greatest(excluded.failed_at,old.failed_at);
END $$;

REVOKE ALL ON FUNCTION identity.settle_delivery(text,uuid,boolean,uuid),
  identity.record_resend_receipt(uuid,text,timestamptz) FROM PUBLIC,app_api,app_auth,app_worker;
GRANT EXECUTE ON FUNCTION identity.settle_delivery(text,uuid,boolean,uuid) TO app_worker;
GRANT EXECUTE ON FUNCTION identity.record_resend_receipt(uuid,text,timestamptz) TO app_api;
INSERT INTO adtis.schema_migration(version) VALUES('062_resend_delivery_receipts');
