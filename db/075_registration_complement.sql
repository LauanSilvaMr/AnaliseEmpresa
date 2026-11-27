SET search_path=pg_catalog;
ALTER TABLE identity.registration DROP CONSTRAINT registration_state_check;
ALTER TABLE identity.registration ADD CONSTRAINT registration_state_check
 CHECK(state IN ('EMAIL_PENDING','PENDING_REVIEW','COMPLEMENT_REQUIRED','APPROVED','REJECTED'));
CREATE TABLE identity.registration_complement(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 registration_id uuid NOT NULL REFERENCES identity.registration(id),
 message text NOT NULL CHECK(length(btrim(message)) BETWEEN 12 AND 2000),
 requested_by text NOT NULL REFERENCES adtis.app_user(id),
 requested_at timestamptz NOT NULL DEFAULT now(),
 response text CHECK(length(btrim(response)) BETWEEN 12 AND 2000),
 responded_at timestamptz,
 cancelled_at timestamptz,
 cancelled_by text REFERENCES adtis.app_user(id),
 cancellation_reason text CHECK(length(btrim(cancellation_reason)) BETWEEN 12 AND 500),
 CHECK((cancelled_at IS NULL)=(cancelled_by IS NULL) AND (cancelled_at IS NULL)=(cancellation_reason IS NULL)),
 CHECK(cancelled_at IS NULL OR responded_at IS NULL),
 CHECK((response IS NULL)=(responded_at IS NULL))
);
CREATE UNIQUE INDEX registration_complement_open ON identity.registration_complement(registration_id) WHERE responded_at IS NULL AND cancelled_at IS NULL;
CREATE INDEX registration_complement_history ON identity.registration_complement(registration_id,requested_at,id);
ALTER TABLE identity.registration_complement ENABLE ROW LEVEL SECURITY;
ALTER TABLE identity.registration_complement FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_only ON identity.registration_complement TO app_migrator USING(true) WITH CHECK(true);

-- Private authority helper. A consumed OTP is historical proof; the original
-- continuation must still be live and bound to this registration and identity.
CREATE FUNCTION identity.own_registration_id(digest_value text) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT r.id FROM identity.access_token t
 JOIN identity.registration r ON r.access_id=t.id AND r.user_id=t.user_id AND r.login=t.login
 JOIN identity.principal p ON p.user_id=r.user_id AND p.login=r.login
 JOIN identity.email_verification v ON v.access_digest=t.digest AND v.recipient=t.login
 WHERE digest_value ~ '^[a-f0-9]{64}$' AND t.digest=digest_value
  AND t.purpose='INVITE' AND t.template->'selfRegistration'='true'::jsonb
  AND NOT(t.template ? 'registrationDecoy') AND r.source IN ('SELF','CAPTURE')
  AND r.state IN ('PENDING_REVIEW','COMPLEMENT_REQUIRED','APPROVED','REJECTED')
  AND t.revoked_at IS NULL AND t.expires_at>now() AND t.consumed_at IS NOT NULL
  AND t.consumed_at<=t.expires_at AND r.consent_at IS NOT NULL AND r.consent_at<=t.consumed_at
  AND r.verified_at IS NOT NULL AND r.verified_at<=t.consumed_at
  AND v.revoked_at IS NULL AND v.verified_at IS NOT NULL AND v.used_at IS NOT NULL
  AND v.verified_at<=v.used_at AND v.used_at<=v.expires_at AND v.used_at<=t.consumed_at
$$;
CREATE OR REPLACE FUNCTION identity.own_registration_status(digest_value text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT jsonb_build_object('protocol','ADTIS-'||replace(r.id::text,'-',''),
  'state',r.state,'requestedAt',r.requested_at,'verifiedAt',r.verified_at,
  'reviewedAt',r.reviewed_at,'expiresAt',t.expires_at)
 FROM identity.registration r JOIN identity.access_token t ON t.id=r.access_id
 WHERE r.id=identity.own_registration_id(digest_value)
$$;
CREATE FUNCTION identity.registration_complement_view(digest_value text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT jsonb_build_object('state',r.state,'revision',r.revision,'expiresAt',t.expires_at,
  'canReply',r.state='COMPLEMENT_REQUIRED','items',coalesce((SELECT jsonb_agg(jsonb_build_object(
   'id',c.id,'message',c.message,'requestedAt',c.requested_at,'response',c.response,'respondedAt',c.responded_at,'cancelledAt',c.cancelled_at)
   ORDER BY c.requested_at,c.id) FROM identity.registration_complement c WHERE c.registration_id=r.id),'[]'::jsonb))
 FROM identity.registration r JOIN identity.access_token t ON t.id=r.access_id WHERE r.id=identity.own_registration_id(digest_value)
$$;
CREATE FUNCTION identity.request_registration_complement(rid uuid,expected_revision bigint,message_value text,request uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE r identity.registration; digest_value text;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));
 PERFORM identity.require_permission('account.review');
 IF NOT identity.can('superadmin.manage') THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 SELECT * INTO r FROM identity.registration WHERE id=rid FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002'; END IF;
 IF expected_revision IS NULL OR expected_revision<>r.revision THEN RAISE EXCEPTION 'STALE_REVISION' USING ERRCODE='23514'; END IF;
 IF r.state<>'PENDING_REVIEW' OR r.source NOT IN ('SELF','CAPTURE') OR r.user_id IS NULL
  OR message_value IS NULL OR length(btrim(message_value)) NOT BETWEEN 12 AND 2000
  OR (SELECT count(*) FROM identity.registration_complement WHERE registration_id=rid)>=10
 THEN RAISE EXCEPTION 'INVALID_COMPLEMENT' USING ERRCODE='22023'; END IF;
 SELECT digest INTO digest_value FROM identity.access_token WHERE id=r.access_id;
 IF identity.own_registration_id(digest_value) IS DISTINCT FROM rid THEN
  RAISE EXCEPTION 'TRACKING_PROOF_REQUIRED' USING ERRCODE='23514';
 END IF;
 INSERT INTO identity.registration_complement(registration_id,message,requested_by) VALUES(rid,btrim(message_value),identity.actor());
 UPDATE identity.registration SET state='COMPLEMENT_REQUIRED',revision=revision+1 WHERE id=rid;
 PERFORM identity.security_event('REGISTRATION_COMPLEMENT_REQUESTED',r.user_id,request);
END $$;
CREATE FUNCTION identity.reply_registration_complement(digest_value text,cid uuid,expected_revision bigint,response_value text,request uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE rid uuid; r identity.registration; c identity.registration_complement;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));
 rid:=identity.own_registration_id(digest_value);
 IF rid IS NULL THEN RAISE EXCEPTION 'INVALID_TOKEN' USING ERRCODE='22023'; END IF;
 SELECT * INTO r FROM identity.registration WHERE id=rid FOR UPDATE;
 SELECT * INTO c FROM identity.registration_complement WHERE id=cid AND registration_id=rid FOR UPDATE;
 IF NOT FOUND OR response_value IS NULL OR length(btrim(response_value)) NOT BETWEEN 12 AND 2000 THEN
  RAISE EXCEPTION 'INVALID_COMPLEMENT' USING ERRCODE='22023'; END IF;
 IF c.cancelled_at IS NOT NULL THEN RAISE EXCEPTION 'COMPLEMENT_CLOSED' USING ERRCODE='23514'; END IF;
 IF c.responded_at IS NOT NULL THEN
  IF c.response=btrim(response_value) THEN RETURN; END IF;
  RAISE EXCEPTION 'COMPLEMENT_ALREADY_ANSWERED' USING ERRCODE='23514';
 END IF;
 IF expected_revision IS NULL OR expected_revision<>r.revision OR r.state<>'COMPLEMENT_REQUIRED' THEN
  RAISE EXCEPTION 'STALE_REVISION' USING ERRCODE='23514'; END IF;
 UPDATE identity.registration_complement SET response=btrim(response_value),responded_at=now() WHERE id=cid;
 UPDATE identity.registration SET state='PENDING_REVIEW',revision=revision+1 WHERE id=rid;
 INSERT INTO workflow.notification(user_id,kind,target,dedupe)
 SELECT DISTINCT a.user_id,'REGISTRATION',rid,'registration-complement:'||cid::text||':'||a.user_id
 FROM identity.assignment a WHERE a.role='SUPERADMIN' AND a.revoked_at IS NULL AND a.expires_at>now() AND identity.is_active(a.user_id)
 ON CONFLICT(dedupe) DO NOTHING;
 PERFORM identity.security_event('REGISTRATION_COMPLEMENT_ANSWERED',r.user_id,request);
END $$;

CREATE FUNCTION identity.cancel_registration_complement(rid uuid,expected_revision bigint,reason_value text,request uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE r identity.registration;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));
 PERFORM identity.require_permission('account.review');
 IF NOT identity.can('superadmin.manage') THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 SELECT * INTO r FROM identity.registration WHERE id=rid FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002'; END IF;
 IF expected_revision IS NULL OR expected_revision<>r.revision THEN RAISE EXCEPTION 'STALE_REVISION' USING ERRCODE='23514'; END IF;
 IF r.state<>'COMPLEMENT_REQUIRED' OR reason_value IS NULL OR length(btrim(reason_value)) NOT BETWEEN 12 AND 500 THEN
  RAISE EXCEPTION 'INVALID_COMPLEMENT' USING ERRCODE='22023'; END IF;
 UPDATE identity.registration_complement SET cancelled_at=now(),cancelled_by=identity.actor(),cancellation_reason=btrim(reason_value)
 WHERE registration_id=rid AND responded_at IS NULL AND cancelled_at IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'STALE_REVISION' USING ERRCODE='23514'; END IF;
 UPDATE identity.registration SET state='PENDING_REVIEW',revision=revision+1 WHERE id=rid;
 PERFORM identity.security_event('REGISTRATION_COMPLEMENT_CANCELLED',r.user_id,request);
END $$;
ALTER FUNCTION identity.cached_response(text,uuid) RENAME TO cached_response_074;
CREATE FUNCTION identity.cached_response(route_name text,key_value uuid) RETURNS SETOF adtis.idempotency_record
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE item adtis.idempotency_record;
BEGIN
 IF route_name !~ '^POST /api/identity/registrations/[a-f0-9-]{36}/complements(/cancel)?$' THEN
  RETURN QUERY SELECT * FROM identity.cached_response_074(route_name,key_value); RETURN;
 END IF;
 PERFORM identity.require_permission('account.review');
 IF NOT identity.can('superadmin.manage') THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 SELECT * INTO item FROM adtis.idempotency_record WHERE actor_id=identity.actor() AND route=route_name AND key=key_value;
 IF NOT FOUND THEN RETURN; END IF;
 IF item.authorization_context IS DISTINCT FROM identity.snapshot()->'activeContext' THEN
  RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT' USING ERRCODE='23514'; END IF;
 RETURN NEXT item;
END $$;

-- Preserve original projection/enrichment, updating only its state inventory.
CREATE OR REPLACE FUNCTION identity.registrations_066(max_rows integer DEFAULT 100,state_filter text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 PERFORM identity.require_permission('account.read');
 IF NOT identity.can('superadmin.manage') THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 IF max_rows IS NULL OR max_rows NOT BETWEEN 1 AND 100 OR (state_filter IS NOT NULL AND state_filter NOT IN ('EMAIL_PENDING','PENDING_REVIEW','COMPLEMENT_REQUIRED','APPROVED','REJECTED')) THEN RAISE EXCEPTION 'INVALID_FILTER' USING ERRCODE='22023'; END IF;
 RETURN coalesce((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.requested_at DESC,r.id DESC) FROM (
  SELECT id,login,full_name,user_id,source,state,revision,requested_at,verified_at,reviewed_at,reviewed_by,reason
  FROM identity.registration WHERE state_filter IS NULL OR state=state_filter ORDER BY requested_at DESC,id DESC LIMIT max_rows
 )r),'[]'::jsonb);
END $$;
ALTER FUNCTION identity.registrations(integer,text) RENAME TO registrations_074;
CREATE FUNCTION identity.registrations(max_rows integer DEFAULT 100,state_filter text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE items jsonb;
BEGIN
 items:=identity.registrations_074(max_rows,state_filter);
 RETURN coalesce((SELECT jsonb_agg(item||jsonb_build_object(
  'trackingExpiresAt',t.expires_at,'canRequestComplement',r.state='PENDING_REVIEW' AND identity.own_registration_id(t.digest)=r.id AND (SELECT count(*) FROM identity.registration_complement WHERE registration_id=r.id)<10,
  'complements',coalesce((SELECT jsonb_agg(jsonb_build_object('id',c.id,'message',c.message,'requestedAt',c.requested_at,
   'requestedBy',c.requested_by,'response',c.response,'respondedAt',c.responded_at,'cancelledAt',c.cancelled_at,'cancelledBy',c.cancelled_by,'cancellationReason',c.cancellation_reason) ORDER BY c.requested_at,c.id)
   FROM identity.registration_complement c WHERE c.registration_id=r.id),'[]'::jsonb)) ORDER BY ordinal)
  FROM jsonb_array_elements(items) WITH ORDINALITY AS records(item,ordinal)
  JOIN identity.registration r ON r.id=(item->>'id')::uuid LEFT JOIN identity.access_token t ON t.id=r.access_id),'[]'::jsonb);
END $$;
ALTER FUNCTION identity.set_state(text,text,bigint,text,uuid) RENAME TO set_state_074;
CREATE FUNCTION identity.set_state(uid text,next_state text,expected_revision bigint,reason text,request uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));
 PERFORM identity.require_permission('account.status');
 IF next_state='ACTIVE' AND EXISTS(SELECT 1 FROM identity.registration WHERE user_id=uid AND state='COMPLEMENT_REQUIRED') THEN
  RAISE EXCEPTION 'REGISTRATION_REVIEW_REQUIRED' USING ERRCODE='23514'; END IF;
 PERFORM identity.set_state_074(uid,next_state,expected_revision,reason,request);
END $$;
REVOKE ALL ON FUNCTION identity.cancel_registration_complement(uuid,bigint,text,uuid),identity.cached_response_074(text,uuid),identity.cached_response(text,uuid),
 identity.own_registration_id(text),identity.own_registration_status(text),identity.registration_complement_view(text),
 identity.request_registration_complement(uuid,bigint,text,uuid),identity.reply_registration_complement(text,uuid,bigint,text,uuid),
 identity.registrations_066(integer,text),identity.registrations_074(integer,text),identity.registrations(integer,text),
 identity.set_state_074(text,text,bigint,text,uuid),identity.set_state(text,text,bigint,text,uuid)
 FROM PUBLIC,app_api,app_auth,app_worker;
CREATE OR REPLACE FUNCTION identity.registration_metrics(period_days integer DEFAULT 30) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE report jsonb;
BEGIN
 PERFORM identity.require_permission('environment.read');
 PERFORM identity.require_permission('account.read');
 IF NOT identity.can('superadmin.manage') THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 IF period_days IS NULL OR period_days NOT IN (7,30,90) THEN RAISE EXCEPTION 'INVALID_PERIOD' USING ERRCODE='22023'; END IF;
 WITH cohort AS (
  SELECT r.*,r.user_id IS NOT NULL OR (v.verified_at IS NOT NULL AND v.revoked_at IS NULL AND v.expires_at>now()) AS email_verified
  FROM identity.registration r JOIN identity.access_token t ON t.id=r.access_id
  LEFT JOIN identity.email_verification v ON v.access_digest=t.digest
  WHERE r.requested_at>=now()-make_interval(days=>period_days) AND r.requested_at<=now()
   AND r.source IN ('SELF','CAPTURE') AND r.declared_profile ?& ARRAY['phone','organization','purpose']
   AND t.template ? 'selfRegistration' AND NOT(t.template ? 'registrationDecoy')
 ), totals AS (
  SELECT count(*) requests,count(*) FILTER(WHERE email_verified) email_verified,
   count(*) FILTER(WHERE user_id IS NOT NULL AND consent_at IS NOT NULL) security_completed,
   count(*) FILTER(WHERE user_id IS NULL AND NOT email_verified) pending_email,
   count(*) FILTER(WHERE user_id IS NULL AND email_verified) pending_security,
   count(*) FILTER(WHERE state IN ('PENDING_REVIEW','COMPLEMENT_REQUIRED')) pending_review,
   count(*) FILTER(WHERE state='APPROVED') approved,count(*) FILTER(WHERE state='REJECTED') rejected,
   avg(extract(epoch FROM (reviewed_at-verified_at))/3600) FILTER(WHERE state='APPROVED' AND reviewed_at>=verified_at) approval_hours
  FROM cohort
 ) SELECT jsonb_build_object('periodDays',period_days,'asOf',now(),'since',now()-make_interval(days=>period_days),
  'requests',requests,'emailVerified',email_verified,'securityCompleted',security_completed,'pendingEmail',pending_email,
  'pendingSecurity',pending_security,'pendingReview',pending_review,'approved',approved,'rejected',rejected,
  'completionPercent',round(100.0*security_completed/nullif(requests,0),2),'averageApprovalHours',round(approval_hours,2),
  'accounts',(SELECT jsonb_build_object('active',count(*) FILTER(WHERE state='ACTIVE'),
   'suspended',count(*) FILTER(WHERE state='SUSPENDED'),'disabled',count(*) FILTER(WHERE state='DISABLED'))
   FROM (SELECT coalesce(s.state,CASE WHEN u.active THEN 'ACTIVE' ELSE 'DISABLED' END) state
    FROM adtis.app_user u LEFT JOIN identity.account_state s ON s.user_id=u.id) accounts))
 INTO report FROM totals;
 RETURN report;
END $$;
INSERT INTO adtis.schema_migration(version) VALUES('075_registration_complement');
