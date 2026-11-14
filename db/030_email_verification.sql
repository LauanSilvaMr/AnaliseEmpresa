SET search_path=pg_catalog;

-- Administrative invitations require proof that the recipient controls the
-- destination mailbox. Only an HMAC verifier is persisted; the short-lived
-- code is encrypted exclusively for the delivery worker.
CREATE TABLE identity.email_verification(
 access_digest text PRIMARY KEY REFERENCES identity.access_token(digest) ON DELETE CASCADE,
 recipient text NOT NULL,
 verifier text NOT NULL CHECK(verifier ~ '^[a-f0-9]{64}$'),
 expires_at timestamptz NOT NULL,
 verified_at timestamptz,
 used_at timestamptz,
 revoked_at timestamptz,
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts>=0),
 max_attempts integer NOT NULL DEFAULT 5 CHECK(max_attempts BETWEEN 3 AND 10),
 resend_count integer NOT NULL DEFAULT 0 CHECK(resend_count BETWEEN 0 AND 3),
 delivery_state text NOT NULL DEFAULT 'QUEUED' CHECK(delivery_state IN ('QUEUED','SENDING','DELIVERED','FAILED','EXPIRED','REVOKED')),
 delivered_at timestamptz,
 last_failure_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK(expires_at>created_at)
);
ALTER TABLE identity.email_verification ENABLE ROW LEVEL SECURITY;
ALTER TABLE identity.email_verification FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_only ON identity.email_verification TO app_migrator USING(true) WITH CHECK(true);

ALTER TABLE identity.delivery_secret
 ADD COLUMN verification_ciphertext text,
 ADD COLUMN delivery_dedupe text CHECK(delivery_dedupe IS NULL OR delivery_dedupe ~ '^[a-f0-9]{64}$');

CREATE FUNCTION identity.attach_email_verification(
 digest_value text, recipient_value text, verifier_value text,
 verification_ciphertext_value text, delivery_dedupe_value text,
 ttl_minutes integer, resend_value integer, request uuid
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE token_record identity.access_token;
BEGIN
 SELECT * INTO token_record FROM identity.access_token WHERE digest=digest_value FOR UPDATE;
 recipient_value:=lower(trim(recipient_value));
 IF NOT FOUND OR token_record.purpose<>'INVITE' OR NOT (token_record.template ? 'role')
  OR token_record.issued_by<>identity.actor() OR token_record.login<>recipient_value
  OR verifier_value !~ '^[a-f0-9]{64}$' OR delivery_dedupe_value !~ '^[a-f0-9]{64}$'
  OR length(verification_ciphertext_value)>256 OR ttl_minutes NOT BETWEEN 5 AND 30
  OR resend_value NOT BETWEEN 0 AND 3
 THEN RAISE EXCEPTION 'INVALID_EMAIL_VERIFICATION' USING ERRCODE='22023'; END IF;
 UPDATE identity.email_verification v SET revoked_at=coalesce(v.revoked_at,now()),delivery_state='REVOKED'
 FROM identity.access_token previous
 WHERE previous.digest=v.access_digest AND previous.login=recipient_value AND v.access_digest<>digest_value
  AND v.used_at IS NULL AND v.revoked_at IS NULL;
 INSERT INTO identity.email_verification(access_digest,recipient,verifier,expires_at,resend_count)
 VALUES(digest_value,recipient_value,verifier_value,now()+make_interval(mins=>ttl_minutes),resend_value);
 UPDATE identity.delivery_secret SET verification_ciphertext=verification_ciphertext_value,delivery_dedupe=delivery_dedupe_value
 WHERE digest=digest_value;
 IF NOT FOUND THEN RAISE EXCEPTION 'DELIVERY_QUEUE_MISSING' USING ERRCODE='23514'; END IF;
 INSERT INTO identity.security_event(actor_id,action,target,request_id)
 VALUES(token_record.issued_by,'EMAIL_VERIFICATION_QUEUED',token_record.id::text,request);
END $$;

CREATE FUNCTION identity.verify_email(
 digest_value text, recipient_value text, candidate_verifier text, request uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE verification identity.email_verification; token_record identity.access_token; reason text:='INVALID';
BEGIN
 SELECT v.* INTO verification FROM identity.email_verification v WHERE v.access_digest=digest_value FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('verified',false,'reason',reason); END IF;
 SELECT * INTO token_record FROM identity.access_token WHERE digest=digest_value;
 IF token_record.revoked_at IS NOT NULL OR token_record.consumed_at IS NOT NULL OR verification.revoked_at IS NOT NULL OR verification.used_at IS NOT NULL THEN
  RETURN jsonb_build_object('verified',false,'reason',reason);
 END IF;
 IF verification.expires_at<=now() THEN
  UPDATE identity.email_verification SET delivery_state='EXPIRED' WHERE access_digest=digest_value;
  RETURN jsonb_build_object('verified',false,'reason','EXPIRED');
 END IF;
 IF verification.verified_at IS NOT NULL THEN RETURN jsonb_build_object('verified',true); END IF;
 IF verification.attempts>=verification.max_attempts THEN
  RETURN jsonb_build_object('verified',false,'reason','ATTEMPTS_EXHAUSTED');
 END IF;
 IF lower(trim(recipient_value))<>verification.recipient OR candidate_verifier<>verification.verifier THEN
  UPDATE identity.email_verification SET attempts=attempts+1 WHERE access_digest=digest_value;
  INSERT INTO identity.security_event(actor_id,action,target,request_id)
  VALUES(token_record.issued_by,'EMAIL_VERIFICATION_FAILED',token_record.id::text,request);
  IF verification.attempts+1>=verification.max_attempts THEN reason:='ATTEMPTS_EXHAUSTED'; END IF;
  RETURN jsonb_build_object('verified',false,'reason',reason);
 END IF;
 UPDATE identity.email_verification SET verified_at=now() WHERE access_digest=digest_value;
 INSERT INTO identity.security_event(actor_id,action,target,request_id)
 VALUES(token_record.issued_by,'EMAIL_VERIFICATION_CONFIRMED',token_record.id::text,request);
 RETURN jsonb_build_object('verified',true);
END $$;

CREATE OR REPLACE FUNCTION identity.access_info(digest_value text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t identity.access_token; verification identity.email_verification;
BEGIN
 SELECT * INTO t FROM identity.access_token WHERE digest=digest_value;
 IF NOT FOUND OR t.revoked_at IS NOT NULL OR t.expires_at<=now() THEN RAISE EXCEPTION 'INVALID_TOKEN' USING ERRCODE='22023'; END IF;
 IF t.consumed_at IS NOT NULL THEN RAISE EXCEPTION 'TOKEN_USED' USING ERRCODE='23514'; END IF;
 SELECT * INTO verification FROM identity.email_verification WHERE access_digest=digest_value;
 RETURN jsonb_build_object(
  'purpose',t.purpose,'login',t.login,'fullName',t.template->>'fullName',
  'existingCredential',EXISTS(SELECT 1 FROM adtis.admin_credential WHERE user_id=coalesce(t.user_id,(SELECT user_id FROM identity.principal WHERE login=t.login))),
  'publicationSlug',(SELECT slug FROM captacao.publication WHERE id=nullif(t.template->>'prospectPublication','')::uuid),
  'requiresEmailVerification',(t.purpose='INVITE' AND t.template ? 'role'),
  'emailVerified',(verification.verified_at IS NOT NULL AND verification.used_at IS NULL AND verification.revoked_at IS NULL AND verification.expires_at>now())
 );
END $$;

CREATE FUNCTION identity.require_verified_invitation() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF NEW.purpose='INVITE' AND NEW.template ? 'role' AND OLD.consumed_at IS NULL AND NEW.consumed_at IS NOT NULL
  AND NOT EXISTS(SELECT 1 FROM identity.email_verification v WHERE v.access_digest=NEW.digest AND v.verified_at IS NOT NULL AND v.used_at IS NULL AND v.revoked_at IS NULL AND v.expires_at>now())
 THEN RAISE EXCEPTION 'EMAIL_VERIFICATION_REQUIRED' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER require_verified_invitation BEFORE UPDATE OF consumed_at ON identity.access_token FOR EACH ROW EXECUTE FUNCTION identity.require_verified_invitation();

CREATE FUNCTION identity.finalize_email_verification() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF OLD.consumed_at IS NULL AND NEW.consumed_at IS NOT NULL THEN
  UPDATE identity.email_verification SET used_at=now() WHERE access_digest=NEW.digest AND used_at IS NULL;
 END IF;
 IF OLD.revoked_at IS NULL AND NEW.revoked_at IS NOT NULL THEN
  UPDATE identity.email_verification SET revoked_at=coalesce(revoked_at,now()),delivery_state='REVOKED' WHERE access_digest=NEW.digest AND used_at IS NULL;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER finalize_email_verification AFTER UPDATE OF consumed_at,revoked_at ON identity.access_token FOR EACH ROW EXECUTE FUNCTION identity.finalize_email_verification();

CREATE OR REPLACE FUNCTION identity.invitation_operation(tid uuid,operation text,request uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t identity.access_token; target uuid; resend_value integer;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));
 SELECT * INTO t FROM identity.access_token WHERE id=tid AND purpose='INVITE' FOR UPDATE;
 IF NOT FOUND OR (t.issued_by<>identity.actor() AND NOT identity.can('superadmin.manage')) THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002'; END IF;
 target:=nullif(t.template->>'startupId','')::uuid;
 IF identity.context()='ENTERPRISE' THEN PERFORM identity.require_permission('enterprise.collaborator.manage',target);
 ELSE PERFORM identity.require_permission(CASE WHEN operation='revoke' THEN 'invitation.revoke' ELSE 'invitation.resend' END,target); END IF;
 IF NOT identity.recent() THEN RAISE EXCEPTION 'REAUTH_REQUIRED' USING ERRCODE='42501'; END IF;
 IF t.consumed_at IS NOT NULL THEN RAISE EXCEPTION 'TOKEN_USED' USING ERRCODE='23514'; END IF;
 IF operation='revoke' THEN
  UPDATE identity.access_token SET revoked_at=now() WHERE id=tid;
  DELETE FROM identity.delivery_secret WHERE digest=t.digest;
  PERFORM identity.security_event('INVITATION_REVOKED',tid::text,request);
 ELSIF operation='resend' THEN
  resend_value:=coalesce((t.template->>'verificationResends')::integer,0)+1;
  IF resend_value>3 OR (SELECT count(*) FROM identity.access_token WHERE login=t.login AND purpose='INVITE' AND created_at>now()-interval '1 hour')>=4
  THEN RAISE EXCEPTION 'RESEND_LIMIT' USING ERRCODE='23514'; END IF;
  t.template:=t.template||jsonb_build_object('verificationResends',resend_value);
  PERFORM identity.security_event('INVITATION_RESEND_REQUESTED',tid::text,request);
 ELSE RAISE EXCEPTION 'INVALID_OPERATION' USING ERRCODE='22023'; END IF;
 RETURN jsonb_build_object('login',t.login,'template',t.template,'parentId',t.parent_id);
END $$;

CREATE OR REPLACE FUNCTION identity.invitation_list() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF NOT identity.can('invitation.create') AND NOT EXISTS(SELECT 1 FROM identity.effective_assignments(identity.actor()) a WHERE identity.can('enterprise.collaborator.manage',a.startup_id) OR identity.can('invitation.create',a.startup_id))
 THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 RETURN coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (
  SELECT t.id,t.login,t.template,t.expires_at,t.consumed_at,t.revoked_at,t.created_at,
   v.delivery_state "deliveryState",v.expires_at "verificationExpiresAt",v.verified_at "verifiedAt",
   v.attempts "verificationAttempts",v.max_attempts "verificationMaxAttempts",v.resend_count "resendCount"
  FROM identity.access_token t LEFT JOIN identity.email_verification v ON v.access_digest=t.digest
  WHERE t.purpose='INVITE' AND (t.issued_by=identity.actor() OR identity.can('superadmin.manage'))
  ORDER BY t.created_at DESC LIMIT 100
 )x),'[]'::jsonb);
END $$;

CREATE OR REPLACE FUNCTION identity.claim_delivery() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE d identity.delivery_secret; token_record identity.access_token; verification identity.email_verification; lease uuid:=gen_random_uuid();
BEGIN
 UPDATE identity.email_verification SET delivery_state='EXPIRED'
 WHERE expires_at<=now() AND verified_at IS NULL AND revoked_at IS NULL AND delivery_state NOT IN ('EXPIRED','REVOKED');
 DELETE FROM identity.delivery_secret s USING identity.access_token t
 WHERE s.digest=t.digest AND (t.expires_at<=now() OR t.revoked_at IS NOT NULL OR t.consumed_at IS NOT NULL
  OR EXISTS(SELECT 1 FROM identity.email_verification v WHERE v.access_digest=s.digest AND v.expires_at<=now()));
 SELECT s.* INTO d FROM identity.delivery_secret s JOIN identity.access_token a ON a.digest=s.digest
 LEFT JOIN identity.email_verification v ON v.access_digest=s.digest
 WHERE s.next_attempt_at<=now() AND (s.lease_until IS NULL OR s.lease_until<now()) AND s.attempts<8
  AND a.revoked_at IS NULL AND a.consumed_at IS NULL AND a.expires_at>now()
  AND (v.access_digest IS NULL OR (v.expires_at>now() AND v.revoked_at IS NULL))
 ORDER BY a.created_at FOR UPDATE OF s SKIP LOCKED LIMIT 1;
 IF NOT FOUND THEN RETURN NULL; END IF;
 UPDATE identity.delivery_secret SET lease_id=lease,lease_until=now()+interval '2 minutes',attempts=attempts+1 WHERE digest=d.digest;
 SELECT * INTO token_record FROM identity.access_token WHERE digest=d.digest;
 SELECT * INTO verification FROM identity.email_verification WHERE access_digest=d.digest;
 IF FOUND THEN UPDATE identity.email_verification SET delivery_state='SENDING' WHERE access_digest=d.digest; END IF;
 RETURN jsonb_build_object('digest',d.digest,'ciphertext',d.ciphertext,'verificationCiphertext',d.verification_ciphertext,
  'deliveryDedupe',d.delivery_dedupe,'keyId',d.key_id,'purpose',token_record.purpose,'login',token_record.login,
  'leaseId',lease,'expiresAt',token_record.expires_at);
END $$;

CREATE OR REPLACE FUNCTION identity.finish_delivery(digest_value text,lease uuid,success boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE attempt_count integer;
BEGIN
 SELECT attempts INTO attempt_count FROM identity.delivery_secret WHERE digest=digest_value AND lease_id=lease;
 IF NOT FOUND THEN RETURN; END IF;
 IF success THEN
  UPDATE identity.email_verification SET delivery_state='DELIVERED',delivered_at=now() WHERE access_digest=digest_value;
  DELETE FROM identity.delivery_secret WHERE digest=digest_value AND lease_id=lease;
 ELSE
  UPDATE identity.delivery_secret SET lease_id=NULL,lease_until=NULL,last_error_code='DELIVERY_FAILED',next_attempt_at=now()+least(attempts,60)*interval '1 minute' WHERE digest=digest_value AND lease_id=lease;
  UPDATE identity.email_verification SET delivery_state=CASE WHEN attempt_count>=8 THEN 'FAILED' ELSE 'QUEUED' END,last_failure_at=now() WHERE access_digest=digest_value;
 END IF;
END $$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA identity FROM PUBLIC,app_api,app_auth;
REVOKE ALL ON ALL TABLES IN SCHEMA identity FROM PUBLIC,app_api,app_auth;
INSERT INTO adtis.schema_migration(version) VALUES('030_email_verification');
