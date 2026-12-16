-- Operational mailbox requests are not authentication identities or provisioned mailboxes.
SET search_path=pg_catalog;
CREATE TABLE identity.mailbox_request(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 digest text NOT NULL UNIQUE CHECK(digest ~ '^[a-f0-9]{64}$'),
 state text NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','RECEIVED','UNDER_REVIEW','COMPLEMENT_REQUIRED','FORWARDED','CLOSED_WITH_EXTERNAL_RECORD','CLOSED_NOT_PROCEEDED','WITHDRAWN')),
 revision bigint NOT NULL DEFAULT 1 CHECK(revision>0),
 name text CHECK(length(name) BETWEEN 2 AND 100),
 organization text CHECK(length(organization) BETWEEN 2 AND 150),
 purpose text CHECK(length(purpose) BETWEEN 12 AND 500),
 requested_identity text,
 external_contact text CHECK(length(external_contact)<=254),
 external_contact_verified_at timestamptz CHECK(external_contact_verified_at IS NULL),
 consent_at timestamptz,
 contact_consent_at timestamptz,
 notice_version text,
 submission_hash text CHECK(submission_hash ~ '^[a-f0-9]{64}$'),
 created_at timestamptz NOT NULL DEFAULT now(),
 requested_at timestamptz,
 updated_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL DEFAULT now()+interval '30 minutes',
 revoked_at timestamptz,
 responsible_id text REFERENCES adtis.app_user(id),
 closed_at timestamptz,
 redacted_at timestamptz,
 CHECK(state='DRAFT' OR (requested_at IS NOT NULL AND consent_at IS NOT NULL AND notice_version='2026-11-27' AND submission_hash IS NOT NULL)),
 CHECK(state<>'DRAFT' OR (name IS NULL AND organization IS NULL AND purpose IS NULL AND external_contact IS NULL AND requested_identity IS NULL))
);
CREATE INDEX mailbox_request_list ON identity.mailbox_request(requested_at DESC,id DESC) WHERE state<>'DRAFT';
CREATE INDEX mailbox_request_duplicate ON identity.mailbox_request(submission_hash,requested_at) WHERE state<>'DRAFT';
CREATE TABLE identity.mailbox_request_event(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 request_id uuid NOT NULL REFERENCES identity.mailbox_request(id) ON DELETE CASCADE,
 kind text NOT NULL,
 actor_id text REFERENCES adtis.app_user(id),
 source text NOT NULL CHECK(source IN ('REQUESTER','ADMIN','MAINTENANCE')),
 revision bigint NOT NULL,
 public_message text CHECK(length(public_message) BETWEEN 12 AND 2000),
 internal_note text CHECK(length(internal_note) BETWEEN 12 AND 1000),
 metadata jsonb NOT NULL DEFAULT '{}' CHECK(jsonb_typeof(metadata)='object'),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(request_id,revision)
);
CREATE INDEX mailbox_request_history ON identity.mailbox_request_event(request_id,created_at,id);
CREATE TABLE identity.mailbox_request_complement(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 request_id uuid NOT NULL REFERENCES identity.mailbox_request(id) ON DELETE CASCADE,
 message text CHECK(length(message) BETWEEN 12 AND 2000),
 requested_by text NOT NULL REFERENCES adtis.app_user(id),
 requested_at timestamptz NOT NULL DEFAULT now(),
 response text CHECK(length(response) BETWEEN 12 AND 2000),
 responded_at timestamptz,
 cancelled_at timestamptz,
 cancelled_by text REFERENCES adtis.app_user(id),
 cancellation_reason text CHECK(length(cancellation_reason) BETWEEN 12 AND 500),
 CHECK(responded_at IS NULL OR cancelled_at IS NULL)
);
CREATE UNIQUE INDEX mailbox_request_complement_open ON identity.mailbox_request_complement(request_id) WHERE responded_at IS NULL AND cancelled_at IS NULL;
CREATE TABLE identity.mailbox_request_admission(hour_at timestamptz PRIMARY KEY,attempts integer NOT NULL CHECK(attempts BETWEEN 1 AND 500));
DO $$ DECLARE relation_name text; BEGIN
 FOREACH relation_name IN ARRAY ARRAY['mailbox_request','mailbox_request_event','mailbox_request_complement','mailbox_request_admission'] LOOP
  EXECUTE format('ALTER TABLE identity.%I ENABLE ROW LEVEL SECURITY',relation_name);
  EXECUTE format('ALTER TABLE identity.%I FORCE ROW LEVEL SECURITY',relation_name);
  EXECUTE format('CREATE POLICY owner_only ON identity.%I TO app_migrator USING(true) WITH CHECK(true)',relation_name);
  EXECUTE format('REVOKE ALL ON identity.%I FROM PUBLIC,app_api,app_auth,app_worker',relation_name);
 END LOOP;
END $$;

CREATE FUNCTION identity.mailbox_request_owner_id(digest_value text) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT id FROM identity.mailbox_request WHERE digest_value ~ '^[a-f0-9]{64}$' AND digest=digest_value
  AND state<>'DRAFT' AND consent_at IS NOT NULL AND revoked_at IS NULL AND expires_at>now() AND redacted_at IS NULL
$$;
CREATE FUNCTION identity.can_read_mailbox_request(rid uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT identity.actor() IS NOT NULL AND identity.can('account.read') AND identity.can('superadmin.manage')
  AND EXISTS(SELECT 1 FROM identity.mailbox_request WHERE id=rid AND state<>'DRAFT')
$$;
CREATE FUNCTION identity.mailbox_request_responsible(uid text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT identity.is_active(uid)
 AND EXISTS(SELECT 1 FROM identity.effective_assignments(uid) a WHERE a.context='INTERNAL' AND a.scope_type='GLOBAL' AND 'account.review'=ANY(a.actions))
 AND EXISTS(SELECT 1 FROM identity.effective_assignments(uid) a WHERE a.context='INTERNAL' AND a.scope_type='GLOBAL' AND 'superadmin.manage'=ANY(a.actions))
$$;
CREATE FUNCTION identity.notify_mailbox_request(rid uuid,event_name text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE r identity.mailbox_request; dedupe_value text;
BEGIN
 SELECT * INTO r FROM identity.mailbox_request WHERE id=rid;
 dedupe_value:=CASE WHEN event_name='SUBMITTED' THEN 'mailbox-request:new:'||r.submission_hash||':'||to_char(r.requested_at AT TIME ZONE 'UTC','YYYY-MM-DD')
  ELSE 'mailbox-request:'||rid::text||':'||r.revision::text||':'||event_name END;
 INSERT INTO workflow.notification(user_id,kind,target,dedupe)
 SELECT DISTINCT a.user_id,'MAILBOX_REQUEST',rid,dedupe_value||':'||a.user_id
 FROM identity.assignment a WHERE a.role='SUPERADMIN' AND a.context='INTERNAL' AND a.scope_type='GLOBAL'
  AND identity.mailbox_request_responsible(a.user_id)
 ON CONFLICT(dedupe) DO NOTHING;
END $$;
CREATE FUNCTION identity.prepare_mailbox_request(digest_value text,request uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE admitted integer;
BEGIN
 IF digest_value IS NULL OR digest_value !~ '^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'INVALID_TOKEN' USING ERRCODE='22023'; END IF;
 INSERT INTO identity.mailbox_request_admission(hour_at,attempts) VALUES(date_trunc('hour',now()),1)
 ON CONFLICT(hour_at) DO UPDATE SET attempts=identity.mailbox_request_admission.attempts+1
  WHERE identity.mailbox_request_admission.attempts<500 RETURNING attempts INTO admitted;
 IF admitted IS NULL THEN RAISE EXCEPTION 'MAILBOX_RATE_LIMIT' USING ERRCODE='22023'; END IF;
 INSERT INTO identity.mailbox_request(digest) VALUES(digest_value);
END $$;
CREATE FUNCTION identity.submit_mailbox_request(digest_value text,fields jsonb,request uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE r identity.mailbox_request; canonical jsonb; hash_value text; alias_value text; contact_value text;
BEGIN
 IF fields IS NULL OR jsonb_typeof(fields)<>'object'
  OR fields-ARRAY['name','organization','purpose','requestedIdentity','externalContact','requestConsent','contactConsent','noticeVersion']<>'{}'::jsonb
  OR NOT(fields ?& ARRAY['name','organization','purpose','requestedIdentity','externalContact','requestConsent','contactConsent','noticeVersion'])
  OR jsonb_typeof(fields->'name') IS DISTINCT FROM 'string' OR length(btrim(fields->>'name')) NOT BETWEEN 2 AND 100
  OR jsonb_typeof(fields->'organization') IS DISTINCT FROM 'string' OR length(btrim(fields->>'organization')) NOT BETWEEN 2 AND 150
  OR jsonb_typeof(fields->'purpose') IS DISTINCT FROM 'string' OR length(btrim(fields->>'purpose')) NOT BETWEEN 12 AND 500
  OR fields->'requestConsent' IS DISTINCT FROM 'true'::jsonb OR jsonb_typeof(fields->'contactConsent') IS DISTINCT FROM 'boolean'
  OR fields->>'noticeVersion' IS DISTINCT FROM '2026-11-27'
  OR jsonb_typeof(fields->'requestedIdentity') NOT IN ('null','string') OR jsonb_typeof(fields->'externalContact') NOT IN ('null','string')
 THEN RAISE EXCEPTION 'INVALID_MAILBOX_REQUEST' USING ERRCODE='22023'; END IF;
 alias_value:=fields->>'requestedIdentity'; contact_value:=nullif(lower(btrim(fields->>'externalContact')),'');
 IF alias_value IS NOT NULL THEN
  alias_value:=identity.institutional_login(alias_value);
  IF alias_value IS NULL THEN RAISE EXCEPTION 'INVALID_MAILBOX_REQUEST' USING ERRCODE='22023'; END IF;
 END IF;
 IF contact_value IS NOT NULL AND (length(contact_value)>254 OR contact_value COLLATE "C" !~ '^[a-zA-Z0-9.!#$%&''*+/=?^_`{|}~-]+@[a-zA-Z0-9]([a-zA-Z0-9.-]*[a-zA-Z0-9])?[.][a-zA-Z]{2,63}$'
  OR split_part(contact_value,'@',2)='adtis.org.br' OR fields->'contactConsent' IS DISTINCT FROM 'true'::jsonb)
 THEN RAISE EXCEPTION 'INVALID_MAILBOX_REQUEST' USING ERRCODE='22023'; END IF;
 IF contact_value IS NULL AND fields->'contactConsent' IS DISTINCT FROM 'false'::jsonb THEN RAISE EXCEPTION 'INVALID_MAILBOX_REQUEST' USING ERRCODE='22023'; END IF;
 canonical:=jsonb_build_object('name',btrim(fields->>'name'),'organization',btrim(fields->>'organization'),
  'purpose',btrim(fields->>'purpose'),'requestedIdentity',alias_value,'externalContact',contact_value,
  'requestConsent',true,'contactConsent',contact_value IS NOT NULL,'noticeVersion','2026-11-27');
 hash_value:=encode(sha256(convert_to(canonical::text,'UTF8')),'hex');
 SELECT * INTO r FROM identity.mailbox_request WHERE digest=digest_value FOR UPDATE;
 IF NOT FOUND OR r.revoked_at IS NOT NULL OR r.expires_at<=now() OR r.redacted_at IS NOT NULL THEN RAISE EXCEPTION 'INVALID_TOKEN' USING ERRCODE='22023'; END IF;
 IF r.state<>'DRAFT' THEN
  IF r.submission_hash IS DISTINCT FROM hash_value THEN RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT' USING ERRCODE='23514'; END IF;
  RETURN jsonb_build_object('protocol','ADTIS-CAIXA-'||replace(r.id::text,'-',''),'state','RECEIVED','expiresAt',r.expires_at);
 END IF;
 UPDATE identity.mailbox_request SET state='RECEIVED',name=canonical->>'name',organization=canonical->>'organization',purpose=canonical->>'purpose',
  requested_identity=alias_value,external_contact=contact_value,consent_at=now(),contact_consent_at=CASE WHEN contact_value IS NOT NULL THEN now() END,
  notice_version='2026-11-27',submission_hash=hash_value,requested_at=now(),updated_at=now(),expires_at=now()+interval '30 days',revision=revision+1
 WHERE id=r.id RETURNING * INTO r;
 INSERT INTO identity.mailbox_request_event(request_id,kind,source,revision,public_message)
 VALUES(r.id,'SUBMITTED','REQUESTER',r.revision,'Recebimento registrado para análise operacional.');
 PERFORM identity.notify_mailbox_request(r.id,'SUBMITTED');
 PERFORM identity.security_event('MAILBOX_REQUEST_SUBMITTED',r.id::text,request);
 RETURN jsonb_build_object('protocol','ADTIS-CAIXA-'||replace(r.id::text,'-',''),'state','RECEIVED','expiresAt',r.expires_at);
END $$;
CREATE FUNCTION identity.own_mailbox_request(digest_value text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT jsonb_build_object('protocol','ADTIS-CAIXA-'||replace(r.id::text,'-',''),'state',r.state,'revision',r.revision,
  'requestedAt',r.requested_at,'updatedAt',r.updated_at,'expiresAt',r.expires_at,
  'canReply',r.state='COMPLEMENT_REQUIRED','canWithdraw',r.state IN ('RECEIVED','UNDER_REVIEW','COMPLEMENT_REQUIRED','FORWARDED'),
  'events',coalesce((SELECT jsonb_agg(jsonb_build_object('kind',e.kind,'message',e.public_message,'createdAt',e.created_at) ORDER BY e.created_at,e.id)
    FROM identity.mailbox_request_event e WHERE e.request_id=r.id AND e.public_message IS NOT NULL),'[]'::jsonb),
  'complements',coalesce((SELECT jsonb_agg(jsonb_build_object('id',c.id,'message',c.message,'requestedAt',c.requested_at,
    'response',c.response,'respondedAt',c.responded_at,'cancelledAt',c.cancelled_at) ORDER BY c.requested_at,c.id)
    FROM identity.mailbox_request_complement c WHERE c.request_id=r.id),'[]'::jsonb))
 FROM identity.mailbox_request r WHERE r.id=identity.mailbox_request_owner_id(digest_value)
$$;
CREATE FUNCTION identity.reply_mailbox_request(digest_value text,cid uuid,expected_revision bigint,response_value text,request uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE rid uuid; r identity.mailbox_request; c identity.mailbox_request_complement;
BEGIN
 rid:=identity.mailbox_request_owner_id(digest_value);
 IF rid IS NULL THEN RAISE EXCEPTION 'INVALID_TOKEN' USING ERRCODE='22023'; END IF;
 SELECT * INTO r FROM identity.mailbox_request WHERE id=rid FOR UPDATE;
 -- Revalidate after waiting for another transaction's state/revocation update.
 IF identity.mailbox_request_owner_id(digest_value) IS DISTINCT FROM rid THEN RAISE EXCEPTION 'INVALID_TOKEN' USING ERRCODE='22023'; END IF;
 SELECT * INTO c FROM identity.mailbox_request_complement WHERE id=cid AND request_id=rid FOR UPDATE;
 IF NOT FOUND OR response_value IS NULL OR length(btrim(response_value)) NOT BETWEEN 12 AND 2000 THEN RAISE EXCEPTION 'INVALID_COMPLEMENT' USING ERRCODE='22023'; END IF;
 IF c.cancelled_at IS NOT NULL THEN RAISE EXCEPTION 'COMPLEMENT_CLOSED' USING ERRCODE='23514'; END IF;
 IF c.responded_at IS NOT NULL THEN
  IF c.response=btrim(response_value) THEN RETURN; END IF;
  RAISE EXCEPTION 'COMPLEMENT_ALREADY_ANSWERED' USING ERRCODE='23514';
 END IF;
 IF expected_revision IS NULL OR expected_revision<>r.revision OR r.state<>'COMPLEMENT_REQUIRED' THEN RAISE EXCEPTION 'STALE_REVISION' USING ERRCODE='23514'; END IF;
 UPDATE identity.mailbox_request_complement SET response=btrim(response_value),responded_at=now() WHERE id=cid;
 UPDATE identity.mailbox_request SET state='UNDER_REVIEW',revision=revision+1,updated_at=now() WHERE id=rid RETURNING * INTO r;
 INSERT INTO identity.mailbox_request_event(request_id,kind,source,revision,public_message)
 VALUES(rid,'COMPLEMENT_REPLIED','REQUESTER',r.revision,'Resposta recebida para análise operacional.');
 PERFORM identity.notify_mailbox_request(rid,'COMPLEMENT_REPLIED');
 PERFORM identity.security_event('MAILBOX_REQUEST_COMPLEMENT_REPLIED',rid::text,request);
END $$;
CREATE FUNCTION identity.withdraw_mailbox_request(digest_value text,expected_revision bigint,request uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE rid uuid; r identity.mailbox_request;
BEGIN
 rid:=identity.mailbox_request_owner_id(digest_value);
 IF rid IS NULL THEN RAISE EXCEPTION 'INVALID_TOKEN' USING ERRCODE='22023'; END IF;
 SELECT * INTO r FROM identity.mailbox_request WHERE id=rid FOR UPDATE;
 IF identity.mailbox_request_owner_id(digest_value) IS DISTINCT FROM rid THEN RAISE EXCEPTION 'INVALID_TOKEN' USING ERRCODE='22023'; END IF;
 IF r.state='WITHDRAWN' THEN RETURN; END IF;
 IF expected_revision IS NULL OR expected_revision<>r.revision OR r.state NOT IN ('RECEIVED','UNDER_REVIEW','COMPLEMENT_REQUIRED','FORWARDED') THEN RAISE EXCEPTION 'STALE_REVISION' USING ERRCODE='23514'; END IF;
 UPDATE identity.mailbox_request_complement SET cancelled_at=now(),cancellation_reason='Pedido retirado pelo solicitante.' WHERE request_id=rid AND responded_at IS NULL AND cancelled_at IS NULL;
 UPDATE identity.mailbox_request SET state='WITHDRAWN',revision=revision+1,updated_at=now(),closed_at=now() WHERE id=rid RETURNING * INTO r;
 INSERT INTO identity.mailbox_request_event(request_id,kind,source,revision,public_message) VALUES(rid,'WITHDRAWN','REQUESTER',r.revision,'Pedido retirado pelo solicitante.');
 PERFORM identity.notify_mailbox_request(rid,'WITHDRAWN');
 PERFORM identity.security_event('MAILBOX_REQUEST_WITHDRAWN',rid::text,request);
END $$;
CREATE FUNCTION identity.mailbox_requests(max_rows integer DEFAULT 100,state_filter text DEFAULT NULL,cursor_value jsonb DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE cursor_at timestamptz; cursor_id uuid; items jsonb; next_value jsonb;
BEGIN
 PERFORM identity.require_permission('account.read');
 IF NOT identity.can('superadmin.manage') THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 IF max_rows IS NULL OR max_rows NOT BETWEEN 1 AND 100 OR (state_filter IS NOT NULL AND state_filter NOT IN ('RECEIVED','UNDER_REVIEW','COMPLEMENT_REQUIRED','FORWARDED','CLOSED_WITH_EXTERNAL_RECORD','CLOSED_NOT_PROCEEDED','WITHDRAWN')) THEN RAISE EXCEPTION 'INVALID_FILTER' USING ERRCODE='22023'; END IF;
 IF cursor_value IS NOT NULL THEN
  IF jsonb_typeof(cursor_value)<>'object' OR cursor_value-ARRAY['requestedAt','id']<>'{}'::jsonb OR NOT(cursor_value ?& ARRAY['requestedAt','id']) THEN RAISE EXCEPTION 'INVALID_FILTER' USING ERRCODE='22023'; END IF;
  cursor_at:=(cursor_value->>'requestedAt')::timestamptz; cursor_id:=(cursor_value->>'id')::uuid;
  IF cursor_at IS NULL OR cursor_id IS NULL OR NOT isfinite(cursor_at) THEN RAISE EXCEPTION 'INVALID_FILTER' USING ERRCODE='22023'; END IF;
 END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',r.id,'protocol','ADTIS-CAIXA-'||replace(r.id::text,'-',''),'state',r.state,'revision',r.revision,
  'requestedAt',r.requested_at,'updatedAt',r.updated_at,'responsibleId',r.responsible_id,
  'possibleDuplicate',EXISTS(SELECT 1 FROM identity.mailbox_request other WHERE other.submission_hash=r.submission_hash AND other.id<>r.id AND other.state<>'DRAFT')) ORDER BY r.requested_at DESC,r.id DESC),'[]'::jsonb)
 INTO items FROM (SELECT * FROM identity.mailbox_request WHERE state<>'DRAFT' AND (state_filter IS NULL OR state=state_filter)
  AND (cursor_value IS NULL OR (requested_at,id)<(cursor_at,cursor_id)) ORDER BY requested_at DESC,id DESC LIMIT max_rows) r;
 IF jsonb_array_length(items)=max_rows THEN next_value:=jsonb_build_object('requestedAt',items->(max_rows-1)->>'requestedAt','id',items->(max_rows-1)->>'id'); END IF;
 RETURN jsonb_build_object('items',items,'nextCursor',next_value);
END $$;
CREATE FUNCTION identity.mailbox_request_detail(rid uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE result jsonb;
BEGIN
 PERFORM identity.require_permission('account.read');
 IF NOT identity.can('superadmin.manage') THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 SELECT jsonb_build_object('id',r.id,'protocol','ADTIS-CAIXA-'||replace(r.id::text,'-',''),'state',r.state,'revision',r.revision,
  'name',r.name,'organization',r.organization,'purpose',r.purpose,'requestedIdentity',r.requested_identity,
  'externalContact',r.external_contact,'externalContactVerified',false,'consentAt',r.consent_at,'contactConsentAt',r.contact_consent_at,'noticeVersion',r.notice_version,
  'requestedAt',r.requested_at,'updatedAt',r.updated_at,'expiresAt',r.expires_at,'closedAt',r.closed_at,'redactedAt',r.redacted_at,
  'responsibleId',r.responsible_id,'canRequestComplement',r.state='UNDER_REVIEW' AND r.revoked_at IS NULL AND r.expires_at>now()
    AND (SELECT count(*) FROM identity.mailbox_request_complement c WHERE c.request_id=r.id)<10,
  'events',coalesce((SELECT jsonb_agg(jsonb_build_object('id',e.id,'kind',e.kind,'source',e.source,'actorId',e.actor_id,'revision',e.revision,
    'publicMessage',e.public_message,'internalNote',e.internal_note,'metadata',e.metadata,'createdAt',e.created_at) ORDER BY e.created_at,e.id)
    FROM identity.mailbox_request_event e WHERE e.request_id=r.id),'[]'::jsonb),
  'complements',coalesce((SELECT jsonb_agg(jsonb_build_object('id',c.id,'message',c.message,'requestedAt',c.requested_at,'requestedBy',c.requested_by,
    'response',c.response,'respondedAt',c.responded_at,'cancelledAt',c.cancelled_at,'cancelledBy',c.cancelled_by,'cancellationReason',c.cancellation_reason) ORDER BY c.requested_at,c.id)
    FROM identity.mailbox_request_complement c WHERE c.request_id=r.id),'[]'::jsonb),
  'responsibles',coalesce((SELECT jsonb_agg(jsonb_build_object('id',u.id,'name',u.name) ORDER BY u.name,u.id) FROM adtis.app_user u WHERE identity.mailbox_request_responsible(u.id)),'[]'::jsonb))
 INTO result FROM identity.mailbox_request r WHERE r.id=rid AND r.state<>'DRAFT';
 IF result IS NULL THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002'; END IF;
 RETURN result;
END $$;
CREATE FUNCTION identity.act_on_mailbox_request(rid uuid,expected_revision bigint,action_value text,fields jsonb,request uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE r identity.mailbox_request; next_state text; public_value text; note_value text; metadata_value jsonb:='{}'; occurrence timestamptz;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));
 PERFORM identity.require_permission('account.review');
 IF NOT identity.recent() THEN RAISE EXCEPTION 'REAUTH_REQUIRED' USING ERRCODE='42501'; END IF;
 IF NOT identity.can('superadmin.manage') THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 IF fields IS NULL OR jsonb_typeof(fields)<>'object' THEN RAISE EXCEPTION 'INVALID_MAILBOX_ACTION' USING ERRCODE='22023'; END IF;
 SELECT * INTO r FROM identity.mailbox_request WHERE id=rid AND state<>'DRAFT' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002'; END IF;
 IF expected_revision IS NULL OR expected_revision<>r.revision THEN RAISE EXCEPTION 'STALE_REVISION' USING ERRCODE='23514'; END IF;
 IF r.state IN ('CLOSED_WITH_EXTERNAL_RECORD','CLOSED_NOT_PROCEEDED','WITHDRAWN') OR r.redacted_at IS NOT NULL THEN RAISE EXCEPTION 'MAILBOX_REQUEST_CLOSED' USING ERRCODE='23514'; END IF;
 note_value:=btrim(fields->>'internalNote'); public_value:=btrim(fields->>'publicMessage');
 CASE action_value
 WHEN 'START_REVIEW' THEN
  IF fields<>'{}'::jsonb THEN RAISE EXCEPTION 'INVALID_MAILBOX_ACTION' USING ERRCODE='22023'; END IF;
  IF r.state<>'RECEIVED' THEN RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE='23514'; END IF;
  next_state:='UNDER_REVIEW'; public_value:='Pedido em análise operacional.';
 WHEN 'REQUEST_COMPLEMENT' THEN
  IF fields-ARRAY['message','internalNote']<>'{}'::jsonb OR jsonb_typeof(fields->'message') IS DISTINCT FROM 'string'
   OR length(btrim(fields->>'message')) NOT BETWEEN 12 AND 2000 OR (fields ? 'internalNote' AND (jsonb_typeof(fields->'internalNote') IS DISTINCT FROM 'string' OR length(note_value) NOT BETWEEN 12 AND 500)) THEN RAISE EXCEPTION 'INVALID_COMPLEMENT' USING ERRCODE='22023'; END IF;
  IF r.state<>'UNDER_REVIEW' OR r.expires_at<=now() OR r.revoked_at IS NOT NULL OR (SELECT count(*) FROM identity.mailbox_request_complement WHERE request_id=rid)>=10 THEN RAISE EXCEPTION 'TRACKING_PROOF_REQUIRED' USING ERRCODE='23514'; END IF;
  INSERT INTO identity.mailbox_request_complement(request_id,message,requested_by) VALUES(rid,btrim(fields->>'message'),identity.actor());
  next_state:='COMPLEMENT_REQUIRED'; public_value:='Informações adicionais solicitadas para análise operacional.';
 WHEN 'CANCEL_COMPLEMENT' THEN
  IF fields-ARRAY['internalNote']<>'{}'::jsonb OR jsonb_typeof(fields->'internalNote') IS DISTINCT FROM 'string' OR length(note_value) NOT BETWEEN 12 AND 500 THEN RAISE EXCEPTION 'INVALID_COMPLEMENT' USING ERRCODE='22023'; END IF;
  IF r.state<>'COMPLEMENT_REQUIRED' THEN RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE='23514'; END IF;
  UPDATE identity.mailbox_request_complement SET cancelled_at=now(),cancelled_by=identity.actor(),cancellation_reason=note_value WHERE request_id=rid AND responded_at IS NULL AND cancelled_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'STALE_REVISION' USING ERRCODE='23514'; END IF;
  next_state:='UNDER_REVIEW'; public_value:='Pedido de informações encerrado administrativamente.';
 WHEN 'FORWARD' THEN
  IF fields-ARRAY['responsibleId','internalNote','publicMessage']<>'{}'::jsonb OR jsonb_typeof(fields->'responsibleId') IS DISTINCT FROM 'string'
   OR NOT identity.mailbox_request_responsible(fields->>'responsibleId') OR jsonb_typeof(fields->'internalNote') IS DISTINCT FROM 'string'
   OR length(note_value) NOT BETWEEN 12 AND 500 OR jsonb_typeof(fields->'publicMessage') IS DISTINCT FROM 'string' OR length(public_value) NOT BETWEEN 12 AND 500 THEN RAISE EXCEPTION 'INVALID_MAILBOX_ACTION' USING ERRCODE='22023'; END IF;
  IF r.state<>'UNDER_REVIEW' THEN RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE='23514'; END IF;
  UPDATE identity.mailbox_request SET responsible_id=fields->>'responsibleId' WHERE id=rid;
  next_state:='FORWARDED'; metadata_value:=jsonb_build_object('responsibleId',fields->>'responsibleId','delivery','INTERNAL_ASSIGNMENT_ONLY');
 WHEN 'RECORD_EXTERNAL_REPORT' THEN
  IF fields-ARRAY['occurredAt','reference','internalNote','publicMessage']<>'{}'::jsonb
   OR jsonb_typeof(fields->'reference') IS DISTINCT FROM 'string' OR length(btrim(fields->>'reference')) NOT BETWEEN 12 AND 200
   OR jsonb_typeof(fields->'internalNote') IS DISTINCT FROM 'string' OR length(note_value) NOT BETWEEN 12 AND 1000
   OR jsonb_typeof(fields->'publicMessage') IS DISTINCT FROM 'string' OR length(public_value) NOT BETWEEN 12 AND 500
   OR jsonb_typeof(fields->'occurredAt') IS DISTINCT FROM 'string' THEN RAISE EXCEPTION 'INVALID_MAILBOX_ACTION' USING ERRCODE='22023'; END IF;
  BEGIN occurrence:=(fields->>'occurredAt')::timestamptz; EXCEPTION WHEN OTHERS THEN RAISE EXCEPTION 'INVALID_MAILBOX_ACTION' USING ERRCODE='22023'; END;
  IF occurrence IS NULL OR NOT isfinite(occurrence) OR occurrence>now() THEN RAISE EXCEPTION 'INVALID_MAILBOX_ACTION' USING ERRCODE='22023'; END IF;
  IF r.state<>'FORWARDED' OR r.responsible_id IS NULL OR NOT identity.mailbox_request_responsible(r.responsible_id) THEN RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE='23514'; END IF;
  next_state:='CLOSED_WITH_EXTERNAL_RECORD'; metadata_value:=jsonb_build_object('type','MANUAL_EXTERNAL_REPORT','occurredAt',occurrence,'reference',btrim(fields->>'reference'));
 WHEN 'CLOSE' THEN
  IF fields-ARRAY['internalNote','publicMessage']<>'{}'::jsonb OR jsonb_typeof(fields->'internalNote') IS DISTINCT FROM 'string'
   OR length(note_value) NOT BETWEEN 12 AND 500 OR jsonb_typeof(fields->'publicMessage') IS DISTINCT FROM 'string' OR length(public_value) NOT BETWEEN 12 AND 500 THEN RAISE EXCEPTION 'INVALID_MAILBOX_ACTION' USING ERRCODE='22023'; END IF;
  IF r.state NOT IN ('RECEIVED','UNDER_REVIEW','FORWARDED') THEN RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE='23514'; END IF;
  next_state:='CLOSED_NOT_PROCEEDED';
 ELSE RAISE EXCEPTION 'INVALID_MAILBOX_ACTION' USING ERRCODE='22023';
 END CASE;
 UPDATE identity.mailbox_request SET state=next_state,revision=revision+1,updated_at=now(),closed_at=CASE WHEN next_state IN ('CLOSED_WITH_EXTERNAL_RECORD','CLOSED_NOT_PROCEEDED') THEN now() END WHERE id=rid RETURNING * INTO r;
 INSERT INTO identity.mailbox_request_event(request_id,kind,actor_id,source,revision,public_message,internal_note,metadata)
 VALUES(rid,action_value,identity.actor(),'ADMIN',r.revision,public_value,note_value,metadata_value);
 PERFORM identity.notify_mailbox_request(rid,action_value);
 PERFORM identity.security_event('MAILBOX_REQUEST_'||action_value,rid::text,request);
 RETURN jsonb_build_object('ok',true,'state',r.state,'revision',r.revision);
END $$;
-- Owner-only maintenance hook. The shared maintenance scheduler must invoke it;
-- this migration creates no independent worker and makes no claim of scheduled execution.
CREATE FUNCTION identity.purge_mailbox_request_data() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE removed integer; redacted integer; rid uuid;
BEGIN
 DELETE FROM identity.mailbox_request WHERE id IN (SELECT id FROM identity.mailbox_request WHERE state='DRAFT' AND created_at<now()-interval '24 hours' ORDER BY created_at,id LIMIT 100 FOR UPDATE SKIP LOCKED); GET DIAGNOSTICS removed=ROW_COUNT;
 redacted:=0;
 FOR rid IN SELECT id FROM identity.mailbox_request WHERE closed_at<now()-interval '90 days' AND expires_at<=now() AND redacted_at IS NULL ORDER BY closed_at,id LIMIT 100 FOR UPDATE SKIP LOCKED LOOP
  UPDATE identity.mailbox_request SET name=NULL,organization=NULL,purpose=NULL,requested_identity=NULL,external_contact=NULL,submission_hash=encode(sha256(convert_to(id::text,'UTF8')),'hex'),revoked_at=coalesce(revoked_at,now()),redacted_at=now() WHERE id=rid;
  UPDATE identity.mailbox_request_event SET public_message=NULL,internal_note=NULL,metadata='{}' WHERE request_id=rid;
  UPDATE identity.mailbox_request_complement SET message=NULL,response=NULL,cancellation_reason=NULL WHERE request_id=rid;
  redacted:=redacted+1;
 END LOOP;
 DELETE FROM identity.mailbox_request_admission WHERE hour_at<now()-interval '24 hours';
 RETURN jsonb_build_object('draftsDeleted',removed,'requestsRedacted',redacted);
END $$;
-- Replaying a mutation must revalidate today's session, scope and recent authentication.
ALTER FUNCTION identity.cached_response(text,uuid) RENAME TO cached_response_076;
CREATE FUNCTION identity.cached_response(route_name text,key_value uuid) RETURNS SETOF adtis.idempotency_record
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE item adtis.idempotency_record;
BEGIN
 IF route_name !~ '^POST /api/identity/mailbox-requests/[a-f0-9-]{36}/action$' THEN
  RETURN QUERY SELECT * FROM identity.cached_response_076(route_name,key_value); RETURN;
 END IF;
 PERFORM identity.require_permission('account.review');
 IF NOT identity.recent() THEN RAISE EXCEPTION 'REAUTH_REQUIRED' USING ERRCODE='42501'; END IF;
 IF NOT identity.can('superadmin.manage') THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 IF NOT identity.can_read_mailbox_request(split_part(route_name,'/',5)::uuid) THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 SELECT * INTO item FROM adtis.idempotency_record WHERE actor_id=identity.actor() AND route=route_name AND key=key_value;
 IF NOT FOUND THEN RETURN; END IF;
 IF item.authorization_context IS DISTINCT FROM identity.snapshot()->'activeContext' THEN RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT' USING ERRCODE='23514'; END IF;
 RETURN NEXT item;
END $$;
REVOKE ALL ON FUNCTION identity.cached_response_076(text,uuid),identity.cached_response(text,uuid) FROM PUBLIC,app_api,app_auth,app_worker;
REVOKE ALL ON FUNCTION identity.mailbox_request_owner_id(text),identity.can_read_mailbox_request(uuid),identity.mailbox_request_responsible(text),identity.notify_mailbox_request(uuid,text),
 identity.prepare_mailbox_request(text,uuid),identity.submit_mailbox_request(text,jsonb,uuid),identity.own_mailbox_request(text),
 identity.reply_mailbox_request(text,uuid,bigint,text,uuid),identity.withdraw_mailbox_request(text,bigint,uuid),identity.mailbox_requests(integer,text,jsonb),
 identity.mailbox_request_detail(uuid),identity.act_on_mailbox_request(uuid,bigint,text,jsonb,uuid),identity.purge_mailbox_request_data()
 FROM PUBLIC,app_api,app_auth,app_worker;
INSERT INTO adtis.schema_migration(version) VALUES('077_mailbox_request');
