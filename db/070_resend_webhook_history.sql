SET search_path=pg_catalog;
CREATE TABLE identity.resend_webhook_event(
 event_id text PRIMARY KEY CHECK(event_id ~ '^[A-Za-z0-9_-]{1,128}$'),
 payload_hash text NOT NULL CHECK(payload_hash ~ '^[a-f0-9]{64}$'),
 message_id uuid NOT NULL,
 state text NOT NULL CHECK(state IN ('ACCEPTED','DEFERRED','FAILED','DELIVERED','BOUNCED','SUPPRESSED','COMPLAINED')),
 occurred_at timestamptz NOT NULL,
 received_at timestamptz NOT NULL DEFAULT now(),
 processed_at timestamptz,
 outcome text NOT NULL DEFAULT 'PENDING' CHECK(outcome IN ('PENDING','APPLIED','IGNORED'))
);
ALTER TABLE identity.resend_webhook_event ENABLE ROW LEVEL SECURITY;
ALTER TABLE identity.resend_webhook_event FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_only ON identity.resend_webhook_event TO app_migrator USING(true) WITH CHECK(true);
CREATE INDEX resend_webhook_pending ON identity.resend_webhook_event(message_id,received_at,event_id) WHERE outcome='PENDING';
CREATE INDEX resend_webhook_retention ON identity.resend_webhook_event(received_at);

CREATE FUNCTION identity.apply_resend_event(id_value text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE item identity.resend_webhook_event; receipt identity.resend_delivery_receipt;
 precedence constant text[]:=ARRAY['ACCEPTED','DEFERRED','FAILED','DELIVERED','BOUNCED','SUPPRESSED','COMPLAINED'];
 advances boolean;
BEGIN
 SELECT * INTO item FROM identity.resend_webhook_event WHERE event_id=id_value AND outcome='PENDING' FOR UPDATE;
 IF NOT FOUND THEN RETURN; END IF;
 SELECT * INTO receipt FROM identity.resend_delivery_receipt WHERE message_id=item.message_id FOR UPDATE;
 IF NOT FOUND THEN RETURN; END IF;
 advances:=array_position(precedence,item.state)>array_position(precedence,receipt.state);
 IF advances THEN
  UPDATE identity.resend_delivery_receipt SET state=item.state,event_at=item.occurred_at WHERE message_id=item.message_id;
  UPDATE identity.email_verification SET delivery_state=item.state,
   delivered_at=CASE WHEN item.state='DELIVERED' THEN item.occurred_at ELSE delivered_at END
  WHERE access_digest=receipt.access_digest AND delivery_state NOT IN ('REVOKED','EXPIRED');
 END IF;
 UPDATE identity.resend_webhook_event SET outcome=CASE WHEN advances THEN 'APPLIED' ELSE 'IGNORED' END,processed_at=now() WHERE event_id=id_value;
END $$;

CREATE FUNCTION identity.record_resend_event(id_value text,hash_value text,message uuid,receipt_state text,occurred_at_value timestamptz) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE stored identity.resend_webhook_event;
BEGIN
 IF id_value IS NULL OR id_value !~ '^[A-Za-z0-9_-]{1,128}$' OR hash_value IS NULL OR hash_value !~ '^[a-f0-9]{64}$'
  OR message IS NULL OR occurred_at_value IS NULL OR occurred_at_value>now()+interval '5 minutes' OR occurred_at_value<now()-interval '30 days'
  OR receipt_state IS NULL OR receipt_state NOT IN ('ACCEPTED','DEFERRED','FAILED','DELIVERED','BOUNCED','SUPPRESSED','COMPLAINED') THEN
  RAISE EXCEPTION 'INVALID_DELIVERY_RECEIPT' USING ERRCODE='22023';
 END IF;
 -- Both ingress paths take this lock BEFORE insertion. In READ COMMITTED,
 -- a waiting transaction then sees the counterpart's committed row.
 PERFORM pg_advisory_xact_lock(hashtextextended('adtis:resend:'||message::text,0));
 INSERT INTO identity.resend_webhook_event(event_id,payload_hash,message_id,state,occurred_at)
 VALUES(id_value,hash_value,message,receipt_state,occurred_at_value) ON CONFLICT DO NOTHING;
 SELECT * INTO STRICT stored FROM identity.resend_webhook_event WHERE event_id=id_value;
 IF stored.payload_hash<>hash_value OR stored.message_id<>message OR stored.state<>receipt_state OR stored.occurred_at<>occurred_at_value THEN
  RAISE EXCEPTION 'WEBHOOK_EVENT_CONFLICT' USING ERRCODE='23514';
 END IF;
 PERFORM identity.apply_resend_event(id_value);
 RETURN true;
END $$;

CREATE FUNCTION identity.resend_receipt_before_insert() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('adtis:resend:'||NEW.message_id::text,0));
 RETURN NEW;
END $$;
CREATE FUNCTION identity.resend_receipt_after_insert() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE pending record;
BEGIN
 FOR pending IN SELECT event_id FROM identity.resend_webhook_event WHERE message_id=NEW.message_id AND outcome='PENDING' ORDER BY received_at,event_id LOOP
  PERFORM identity.apply_resend_event(pending.event_id);
 END LOOP;
 RETURN NEW;
END $$;
CREATE TRIGGER resend_event_lock BEFORE INSERT ON identity.resend_delivery_receipt FOR EACH ROW EXECUTE FUNCTION identity.resend_receipt_before_insert();
CREATE TRIGGER resend_event_flush AFTER INSERT ON identity.resend_delivery_receipt FOR EACH ROW EXECUTE FUNCTION identity.resend_receipt_after_insert();

ALTER FUNCTION workflow.integration_management_view() RENAME TO integration_management_view_069;
CREATE FUNCTION workflow.integration_management_view() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE report jsonb; history jsonb;
BEGIN
 report:=workflow.integration_management_view_069();
 SELECT jsonb_build_object('pending',count(*) FILTER(WHERE outcome='PENDING'),'applied',count(*) FILTER(WHERE outcome='APPLIED'),
  'ignored',count(*) FILTER(WHERE outcome='IGNORED'),'lastReceivedAt',max(received_at),'retentionDays',30) INTO history
 FROM identity.resend_webhook_event WHERE received_at>=now()-interval '30 days';
 RETURN jsonb_set(report,'{delivery}',report->'delivery'||jsonb_build_object('webhookHistory',history));
END $$;
ALTER FUNCTION identity.record_delivery_worker(text,text) RENAME TO record_delivery_worker_069;
CREATE FUNCTION identity.record_delivery_worker(provider_name text,outcome text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 PERFORM identity.record_delivery_worker_069(provider_name,outcome);
 DELETE FROM identity.resend_webhook_event WHERE event_id IN(SELECT event_id FROM identity.resend_webhook_event
  WHERE received_at<now()-interval '30 days' ORDER BY received_at LIMIT 200);
END $$;
REVOKE ALL ON FUNCTION identity.record_resend_receipt(uuid,text,timestamptz),identity.record_resend_event(text,text,uuid,text,timestamptz),
 identity.apply_resend_event(text),identity.resend_receipt_before_insert(),identity.resend_receipt_after_insert(),
 workflow.integration_management_view_069(),workflow.integration_management_view(),identity.record_delivery_worker_069(text,text),identity.record_delivery_worker(text,text)
 FROM PUBLIC,app_api,app_auth,app_worker;
INSERT INTO adtis.schema_migration(version) VALUES('070_resend_webhook_history');
