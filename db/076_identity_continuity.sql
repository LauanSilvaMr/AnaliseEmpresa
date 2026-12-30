SET search_path=pg_catalog;
CREATE TABLE identity.continuity_challenge(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),kind text NOT NULL CHECK(kind IN ('TRACKING_RENEWAL','IDENTITY_CHANGE')),
 digest text NOT NULL UNIQUE CHECK(digest ~ '^[a-f0-9]{64}$'),subject_key text NOT NULL CHECK(subject_key ~ '^[a-f0-9]{64}$'),
 registration_id uuid REFERENCES identity.registration(id),user_id text REFERENCES adtis.app_user(id),recipient text,source_login text,
 session_hash text,credential_fingerprint text CHECK(credential_fingerprint IS NULL OR credential_fingerprint ~ '^[a-f0-9]{64}$'),
 verifier text NOT NULL CHECK(verifier ~ '^[a-f0-9]{64}$'),delivery_dedupe text NOT NULL UNIQUE CHECK(delivery_dedupe ~ '^[a-f0-9]{64}$'),
 created_at timestamptz NOT NULL DEFAULT now(),expires_at timestamptz NOT NULL DEFAULT now()+interval '10 minutes',
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 5),consumed_at timestamptz,revoked_at timestamptz,decoy boolean NOT NULL,
 CHECK(expires_at>created_at AND expires_at<=created_at+interval '10 minutes'),
 CHECK((decoy AND registration_id IS NULL AND user_id IS NULL AND recipient IS NULL AND source_login IS NULL AND session_hash IS NULL AND credential_fingerprint IS NULL)
  OR (NOT decoy AND user_id IS NOT NULL AND recipient IS NOT NULL AND ((kind='TRACKING_RENEWAL' AND registration_id IS NOT NULL AND session_hash IS NULL AND credential_fingerprint IS NULL)
   OR(kind='IDENTITY_CHANGE' AND registration_id IS NULL AND source_login IS NOT NULL AND session_hash IS NOT NULL AND credential_fingerprint IS NOT NULL))))
);
CREATE INDEX continuity_challenge_subject ON identity.continuity_challenge(subject_key,created_at);
CREATE INDEX continuity_challenge_registration ON identity.continuity_challenge(registration_id);
CREATE INDEX continuity_challenge_user ON identity.continuity_challenge(user_id);
CREATE TABLE identity.registration_tracking_grant(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),registration_id uuid NOT NULL REFERENCES identity.registration(id),
 user_id text NOT NULL REFERENCES adtis.app_user(id),login text NOT NULL,digest text NOT NULL UNIQUE CHECK(digest ~ '^[a-f0-9]{64}$'),
 challenge_id uuid NOT NULL UNIQUE REFERENCES identity.continuity_challenge(id),created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL DEFAULT now()+interval '48 hours',revoked_at timestamptz,
 CHECK(expires_at=created_at+interval '48 hours')
);
CREATE INDEX registration_tracking_grant_registration ON identity.registration_tracking_grant(registration_id);
CREATE TABLE identity.principal_transition(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id text NOT NULL REFERENCES adtis.app_user(id),old_login text NOT NULL,new_login text NOT NULL,
 challenge_id uuid NOT NULL UNIQUE REFERENCES identity.continuity_challenge(id),request_id uuid NOT NULL,changed_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE identity.continuity_challenge ENABLE ROW LEVEL SECURITY;
ALTER TABLE identity.continuity_challenge FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_only ON identity.continuity_challenge TO app_migrator USING(true) WITH CHECK(true);
ALTER TABLE identity.registration_tracking_grant ENABLE ROW LEVEL SECURITY;
ALTER TABLE identity.registration_tracking_grant FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_only ON identity.registration_tracking_grant TO app_migrator USING(true) WITH CHECK(true);
ALTER TABLE identity.principal_transition ENABLE ROW LEVEL SECURITY;
ALTER TABLE identity.principal_transition FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_only ON identity.principal_transition TO app_migrator USING(true) WITH CHECK(true);

-- Historical mailbox proof is separate from a currently usable tracking capability.
CREATE FUNCTION identity.registration_has_historical_proof(rid uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM identity.registration r
 JOIN identity.access_token t ON t.id=r.access_id AND t.user_id=r.user_id AND t.login=r.login
 JOIN identity.principal p ON p.user_id=r.user_id AND p.login=r.login
 JOIN identity.email_verification v ON v.access_digest=t.digest AND v.recipient=t.login
 WHERE r.id=rid AND identity.institutional_login(r.login)=r.login AND t.purpose='INVITE'
 AND t.template->'selfRegistration'='true'::jsonb AND NOT(t.template ? 'registrationDecoy')
 AND r.source IN ('SELF','CAPTURE') AND r.state IN ('PENDING_REVIEW','COMPLEMENT_REQUIRED','APPROVED','REJECTED')
 AND t.revoked_at IS NULL AND t.consumed_at IS NOT NULL AND t.created_at<=t.consumed_at AND t.consumed_at<=t.expires_at
 AND r.consent_at IS NOT NULL AND r.consent_at<=t.consumed_at AND r.verified_at IS NOT NULL AND r.verified_at<=t.consumed_at
 AND v.revoked_at IS NULL AND v.verified_at IS NOT NULL AND v.used_at IS NOT NULL
 AND v.created_at<=v.verified_at AND v.verified_at<=v.used_at AND v.used_at<=v.expires_at AND v.used_at<=t.consumed_at)
$$;
ALTER FUNCTION identity.own_registration_id(text) RENAME TO own_registration_id_075;
CREATE FUNCTION identity.own_registration_id(digest_value text) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT coalesce(identity.own_registration_id_075(digest_value),(SELECT g.registration_id FROM identity.registration_tracking_grant g
 JOIN identity.registration r ON r.id=g.registration_id AND r.user_id=g.user_id AND r.login=g.login
 WHERE digest_value ~ '^[a-f0-9]{64}$' AND g.digest=digest_value AND g.revoked_at IS NULL AND g.expires_at>now()
 AND identity.registration_has_historical_proof(r.id)))
$$;
CREATE FUNCTION identity.registration_tracking_token_expiry(digest_value text) RETURNS timestamptz
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT coalesce((SELECT t.expires_at FROM identity.access_token t WHERE t.digest=digest_value AND identity.own_registration_id_075(digest_value) IS NOT NULL),
 (SELECT g.expires_at FROM identity.registration_tracking_grant g WHERE g.digest=digest_value AND g.registration_id=identity.own_registration_id(digest_value)))
$$;
CREATE FUNCTION identity.registration_tracking_expiry(rid uuid) RETURNS timestamptz
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT max(expiry) FROM(
 SELECT t.expires_at expiry FROM identity.registration r JOIN identity.access_token t ON t.id=r.access_id WHERE r.id=rid AND identity.own_registration_id_075(t.digest)=r.id
 UNION ALL SELECT g.expires_at FROM identity.registration_tracking_grant g JOIN identity.registration r ON r.id=g.registration_id AND r.user_id=g.user_id AND r.login=g.login WHERE g.registration_id=rid AND g.revoked_at IS NULL AND g.expires_at>now()
 AND identity.registration_has_historical_proof(rid)) sources
$$;
CREATE OR REPLACE FUNCTION identity.own_registration_status(digest_value text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT jsonb_build_object('protocol','ADTIS-'||replace(r.id::text,'-',''),'state',r.state,'requestedAt',r.requested_at,
 'verifiedAt',r.verified_at,'reviewedAt',r.reviewed_at,'expiresAt',identity.registration_tracking_token_expiry(digest_value))
 FROM identity.registration r WHERE r.id=identity.own_registration_id(digest_value)
$$;
CREATE OR REPLACE FUNCTION identity.registration_complement_view(digest_value text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT jsonb_build_object('state',r.state,'revision',r.revision,'expiresAt',identity.registration_tracking_token_expiry(digest_value),
 'canReply',r.state='COMPLEMENT_REQUIRED','items',coalesce((SELECT jsonb_agg(jsonb_build_object(
 'id',c.id,'message',c.message,'requestedAt',c.requested_at,'response',c.response,'respondedAt',c.responded_at,'cancelledAt',c.cancelled_at)
 ORDER BY c.requested_at,c.id) FROM identity.registration_complement c WHERE c.registration_id=r.id),'[]'::jsonb))
 FROM identity.registration r WHERE r.id=identity.own_registration_id(digest_value)
$$;
CREATE OR REPLACE FUNCTION identity.request_registration_complement(rid uuid,expected_revision bigint,message_value text,request uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE r identity.registration;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));
 PERFORM identity.require_permission('account.review');
 IF NOT identity.can('superadmin.manage') THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 SELECT * INTO r FROM identity.registration WHERE id=rid FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002'; END IF;
 IF expected_revision IS NULL OR expected_revision<>r.revision THEN RAISE EXCEPTION 'STALE_REVISION' USING ERRCODE='23514'; END IF;
 IF r.state<>'PENDING_REVIEW' OR r.source NOT IN ('SELF','CAPTURE') OR r.user_id IS NULL OR message_value IS NULL
 OR length(btrim(message_value)) NOT BETWEEN 12 AND 2000 OR (SELECT count(*) FROM identity.registration_complement WHERE registration_id=rid)>=10
 THEN RAISE EXCEPTION 'INVALID_COMPLEMENT' USING ERRCODE='22023'; END IF;
 IF identity.registration_tracking_expiry(rid) IS NULL THEN RAISE EXCEPTION 'TRACKING_PROOF_REQUIRED' USING ERRCODE='23514'; END IF;
 INSERT INTO identity.registration_complement(registration_id,message,requested_by) VALUES(rid,btrim(message_value),identity.actor());
 UPDATE identity.registration SET state='COMPLEMENT_REQUIRED',revision=revision+1 WHERE id=rid;
 PERFORM identity.security_event('REGISTRATION_COMPLEMENT_REQUESTED',r.user_id,request);
END $$;
ALTER FUNCTION identity.registrations(integer,text) RENAME TO registrations_075;
CREATE FUNCTION identity.registrations(max_rows integer DEFAULT 100,state_filter text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE items jsonb;
BEGIN
 items:=identity.registrations_075(max_rows,state_filter);
 RETURN coalesce((SELECT jsonb_agg(item||jsonb_build_object('trackingExpiresAt',identity.registration_tracking_expiry(r.id),
 'canRequestComplement',r.state='PENDING_REVIEW' AND identity.registration_tracking_expiry(r.id) IS NOT NULL
 AND (SELECT count(*) FROM identity.registration_complement WHERE registration_id=r.id)<10) ORDER BY ordinal)
 FROM jsonb_array_elements(items) WITH ORDINALITY records(item,ordinal) JOIN identity.registration r ON r.id=(item->>'id')::uuid),'[]'::jsonb);
END $$;

CREATE FUNCTION identity.continuity_transition_authorized(uid text,session_value text,old_login text,fingerprint text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT uid IS NOT NULL AND uid<>'lsnADMIN' AND (SELECT mode FROM identity.authorization_mode WHERE singleton)='ENFORCED_V2'
 AND identity.is_active(uid) AND identity.institutional_login(old_login) IS NULL AND EXISTS(
 SELECT 1 FROM identity.principal p JOIN adtis.admin_credential c ON c.user_id=p.user_id
 JOIN adtis.admin_session s ON s.user_id=p.user_id JOIN identity.session_security ss ON ss.token_hash=s.token_hash
 WHERE p.user_id=uid AND p.login=old_login AND encode(sha256(convert_to(c.password_hash,'UTF8')),'hex')=fingerprint
 AND s.token_hash=session_value AND s.revoked_at IS NULL AND s.expires_at>now()
 AND ss.password_verified_at>=now()-interval '5 minutes'
 AND (NOT identity.mfa_needed(uid) OR (ss.factor_level=2 AND ss.mfa_verified_at>=now()-interval '5 minutes'
 AND EXISTS(SELECT 1 FROM identity.mfa_device d WHERE d.user_id=uid AND d.confirmed_at IS NOT NULL))))
$$;
CREATE FUNCTION identity.continuity_delivery_valid(kind_value text,reference_value uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM identity.continuity_challenge c WHERE c.id=reference_value AND NOT c.decoy AND c.consumed_at IS NULL AND c.revoked_at IS NULL
 AND c.attempts<5 AND c.expires_at>now() AND (
 (kind_value='TRACKING_RENEWAL_CODE' AND c.kind='TRACKING_RENEWAL' AND identity.registration_has_historical_proof(c.registration_id)
 AND EXISTS(SELECT 1 FROM identity.registration r WHERE r.id=c.registration_id AND r.user_id=c.user_id AND r.login=c.recipient))
 OR(kind_value='IDENTITY_CHANGE_CODE' AND c.kind='IDENTITY_CHANGE' AND identity.continuity_transition_authorized(c.user_id,c.session_hash,c.source_login,c.credential_fingerprint)
 AND NOT EXISTS(SELECT 1 FROM identity.principal p WHERE p.login=c.recipient))))
$$;
CREATE FUNCTION identity.start_tracking_renewal(email_value text,protocol_value text,challenge_digest text,subject_value text,verifier_value text,ciphertext_value text,dedupe_value text,request uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE r identity.registration; ch uuid; blocked boolean; total integer;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));
 IF to_regprocedure('identity.enqueue_communication(text,text,text,uuid,jsonb,text,text,timestamp with time zone)') IS NULL THEN RAISE EXCEPTION 'DELIVERY_UNAVAILABLE' USING ERRCODE='55000'; END IF;
 IF identity.institutional_login(email_value) IS DISTINCT FROM email_value OR protocol_value !~ '^ADTIS-[a-f0-9]{32}$'
 OR challenge_digest !~ '^[a-f0-9]{64}$' OR subject_value !~ '^[a-f0-9]{64}$' OR verifier_value !~ '^[a-f0-9]{64}$'
 OR dedupe_value !~ '^[a-f0-9]{64}$' OR ciphertext_value IS NULL OR length(ciphertext_value) NOT BETWEEN 80 AND 2200 OR request IS NULL
 THEN RAISE EXCEPTION 'INVALID_CONTINUITY_INPUT' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('adtis:continuity:'||subject_value));
 SELECT count(*),coalesce(bool_or(created_at>now()-interval '60 seconds'),false) INTO total,blocked FROM identity.continuity_challenge WHERE subject_key=subject_value AND created_at>now()-interval '15 minutes';
 -- One bounded decoy can represent cooldown; subsequent throttled probes remain response-only.
 IF total>=4 THEN RETURN; END IF;
 SELECT * INTO r FROM identity.registration WHERE login=email_value AND 'ADTIS-'||replace(id::text,'-','')=protocol_value;
 blocked:=blocked OR total>=3 OR r.id IS NULL OR NOT identity.registration_has_historical_proof(r.id);
 IF NOT blocked THEN UPDATE identity.continuity_challenge SET revoked_at=now() WHERE kind='TRACKING_RENEWAL' AND registration_id=r.id AND consumed_at IS NULL AND revoked_at IS NULL; END IF;
 INSERT INTO identity.continuity_challenge(kind,digest,subject_key,registration_id,user_id,recipient,verifier,delivery_dedupe,decoy)
 VALUES('TRACKING_RENEWAL',challenge_digest,subject_value,CASE WHEN NOT blocked THEN r.id END,CASE WHEN NOT blocked THEN r.user_id END,
 CASE WHEN NOT blocked THEN r.login END,verifier_value,dedupe_value,blocked) RETURNING id INTO ch;
 IF NOT blocked THEN PERFORM identity.enqueue_communication('TRACKING_RENEWAL_CODE',r.user_id,r.login,ch,jsonb_build_object('protocol',protocol_value,'expiresAt',now()+interval '10 minutes'),ciphertext_value,dedupe_value,now()+interval '10 minutes'); END IF;
END $$;
CREATE FUNCTION identity.confirm_tracking_renewal(challenge_digest text,candidate_verifier text,tracking_digest text,request uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE c identity.continuity_challenge;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));
 IF challenge_digest IS NULL OR candidate_verifier IS NULL OR tracking_digest IS NULL OR challenge_digest !~ '^[a-f0-9]{64}$'
 OR candidate_verifier !~ '^[a-f0-9]{64}$' OR tracking_digest !~ '^[a-f0-9]{64}$' OR request IS NULL THEN RETURN false; END IF;
 SELECT * INTO c FROM identity.continuity_challenge WHERE digest=challenge_digest FOR UPDATE;
 IF NOT FOUND OR c.kind<>'TRACKING_RENEWAL' OR c.consumed_at IS NOT NULL OR c.revoked_at IS NOT NULL OR c.expires_at<=now() OR c.attempts>=5 THEN RETURN false; END IF;
 IF c.verifier<>candidate_verifier OR c.decoy THEN UPDATE identity.continuity_challenge SET attempts=attempts+1 WHERE id=c.id; RETURN false; END IF;
 IF NOT identity.continuity_delivery_valid('TRACKING_RENEWAL_CODE',c.id) THEN RETURN false; END IF;
 UPDATE identity.registration_tracking_grant SET revoked_at=now() WHERE registration_id=c.registration_id AND revoked_at IS NULL;
 INSERT INTO identity.registration_tracking_grant(registration_id,user_id,login,digest,challenge_id) VALUES(c.registration_id,c.user_id,c.recipient,tracking_digest,c.id);
 UPDATE identity.continuity_challenge SET consumed_at=now() WHERE id=c.id;
 INSERT INTO identity.security_event(actor_id,action,target,request_id) VALUES(c.user_id,'REGISTRATION_TRACKING_RENEWED',c.registration_id::text,request);
 RETURN true;
END $$;
CREATE FUNCTION identity.start_principal_transition(new_login text,challenge_digest text,subject_value text,fingerprint text,verifier_value text,ciphertext_value text,dedupe_value text,request uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE uid text; session_value text:=nullif(current_setting('adtis.session_hash',true),''); old_login text; blocked boolean; total integer; ch uuid;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));
 IF to_regprocedure('identity.enqueue_communication(text,text,text,uuid,jsonb,text,text,timestamp with time zone)') IS NULL THEN RAISE EXCEPTION 'DELIVERY_UNAVAILABLE' USING ERRCODE='55000'; END IF;
 uid:=identity.actor();
 SELECT login INTO old_login FROM identity.principal WHERE user_id=uid FOR UPDATE;
 IF NOT coalesce(identity.continuity_transition_authorized(uid,session_value,old_login,fingerprint),false) THEN RAISE EXCEPTION 'TRANSITION_DENIED' USING ERRCODE='42501'; END IF;
 IF identity.institutional_login(new_login) IS DISTINCT FROM new_login OR new_login IS NULL OR challenge_digest IS NULL OR subject_value IS NULL
 OR verifier_value IS NULL OR dedupe_value IS NULL OR challenge_digest !~ '^[a-f0-9]{64}$' OR subject_value !~ '^[a-f0-9]{64}$'
 OR verifier_value !~ '^[a-f0-9]{64}$' OR dedupe_value !~ '^[a-f0-9]{64}$' OR ciphertext_value IS NULL OR length(ciphertext_value) NOT BETWEEN 80 AND 2200 OR request IS NULL
 THEN RAISE EXCEPTION 'INVALID_CONTINUITY_INPUT' USING ERRCODE='22023'; END IF;
 -- Per-owner throttling cannot be bypassed by changing the requested destination.
 PERFORM pg_advisory_xact_lock(hashtext('adtis:transition:'||uid));
 SELECT count(*),coalesce(bool_or(created_at>now()-interval '60 seconds'),false) INTO total,blocked FROM identity.continuity_challenge WHERE kind='IDENTITY_CHANGE' AND (user_id=uid OR subject_key=subject_value) AND created_at>now()-interval '15 minutes';
 IF total>=4 THEN RETURN; END IF;
 blocked:=blocked OR total>=3 OR EXISTS(SELECT 1 FROM identity.principal WHERE login=new_login);
 IF NOT blocked THEN UPDATE identity.continuity_challenge SET revoked_at=now() WHERE kind='IDENTITY_CHANGE' AND user_id=uid AND consumed_at IS NULL AND revoked_at IS NULL; END IF;
 INSERT INTO identity.continuity_challenge(kind,digest,subject_key,user_id,recipient,source_login,session_hash,credential_fingerprint,verifier,delivery_dedupe,decoy)
 VALUES('IDENTITY_CHANGE',challenge_digest,subject_value,CASE WHEN NOT blocked THEN uid END,CASE WHEN NOT blocked THEN new_login END,
 CASE WHEN NOT blocked THEN old_login END,CASE WHEN NOT blocked THEN session_value END,CASE WHEN NOT blocked THEN fingerprint END,verifier_value,dedupe_value,blocked) RETURNING id INTO ch;
 IF NOT blocked THEN PERFORM identity.enqueue_communication('IDENTITY_CHANGE_CODE',uid,new_login,ch,jsonb_build_object('expiresAt',now()+interval '10 minutes'),ciphertext_value,dedupe_value,now()+interval '10 minutes'); END IF;
END $$;
CREATE FUNCTION identity.confirm_principal_transition(challenge_digest text,new_login text,candidate_verifier text,request uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE uid text; c identity.continuity_challenge; session_value text:=nullif(current_setting('adtis.session_hash',true),'');
BEGIN
 -- Global authorization lock, principal, credential, then challenge: one lock order for all commits.
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));
 uid:=identity.actor();
 IF uid IS NULL OR uid='lsnADMIN' OR challenge_digest IS NULL OR candidate_verifier IS NULL OR request IS NULL THEN RETURN false; END IF;
 PERFORM 1 FROM identity.principal WHERE user_id=uid FOR UPDATE;
 PERFORM 1 FROM adtis.admin_credential WHERE user_id=uid FOR UPDATE;
 SELECT * INTO c FROM identity.continuity_challenge WHERE digest=challenge_digest FOR UPDATE;
 IF NOT FOUND OR c.kind<>'IDENTITY_CHANGE' OR c.consumed_at IS NOT NULL OR c.revoked_at IS NOT NULL OR c.expires_at<=now() OR c.attempts>=5 THEN RETURN false; END IF;
 -- Another session may not burn attempts on the owner's challenge.
 IF NOT c.decoy AND (c.user_id<>uid OR c.session_hash IS DISTINCT FROM session_value) THEN RETURN false; END IF;
 IF c.verifier<>candidate_verifier OR c.decoy OR c.recipient IS DISTINCT FROM new_login THEN UPDATE identity.continuity_challenge SET attempts=attempts+1 WHERE id=c.id; RETURN false; END IF;
 IF NOT identity.continuity_delivery_valid('IDENTITY_CHANGE_CODE',c.id) THEN RETURN false; END IF;
 BEGIN
  UPDATE identity.principal SET login=c.recipient,verified_at=now() WHERE user_id=uid AND login=c.source_login;
  IF NOT FOUND THEN RETURN false; END IF;
  INSERT INTO identity.principal_transition(user_id,old_login,new_login,challenge_id,request_id) VALUES(uid,c.source_login,c.recipient,c.id,request);
  UPDATE identity.continuity_challenge SET consumed_at=now() WHERE id=c.id;
  UPDATE identity.continuity_challenge SET revoked_at=now() WHERE user_id=uid AND id<>c.id AND consumed_at IS NULL AND revoked_at IS NULL;
  UPDATE identity.registration_tracking_grant SET revoked_at=now() WHERE user_id=uid AND revoked_at IS NULL;
  UPDATE identity.access_token SET revoked_at=coalesce(revoked_at,now()) WHERE user_id=uid OR login=c.source_login;
  UPDATE identity.email_verification SET revoked_at=coalesce(revoked_at,now()),delivery_state='REVOKED' WHERE access_digest IN(SELECT digest FROM identity.access_token WHERE user_id=uid OR login=c.source_login);
  DELETE FROM identity.delivery_secret WHERE digest IN(SELECT digest FROM identity.access_token WHERE user_id=uid OR login=c.source_login);
  INSERT INTO identity.security_event(actor_id,action,target,request_id) VALUES(uid,'PRINCIPAL_TRANSITION_COMPLETED',uid,request);
  UPDATE adtis.admin_session SET revoked_at=coalesce(revoked_at,now()) WHERE user_id=uid;
 EXCEPTION WHEN unique_violation THEN RETURN false;
 END;
 RETURN true;
END $$;
CREATE FUNCTION identity.prune_identity_continuity(max_rows integer DEFAULT 1000) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE grants_removed integer; challenges_removed integer;
BEGIN
 IF max_rows IS NULL OR max_rows NOT BETWEEN 1 AND 1000 THEN RAISE EXCEPTION 'INVALID_RETENTION_LIMIT' USING ERRCODE='22023'; END IF;
 WITH gone AS(DELETE FROM identity.registration_tracking_grant WHERE id IN(SELECT id FROM identity.registration_tracking_grant WHERE expires_at<now()-interval '7 days' ORDER BY expires_at,id LIMIT max_rows) RETURNING id)
 SELECT count(*) INTO grants_removed FROM gone;
 WITH gone AS(DELETE FROM identity.continuity_challenge c WHERE c.id IN(
 SELECT ch.id FROM identity.continuity_challenge ch WHERE ch.expires_at<now()-interval '7 days'
 AND NOT EXISTS(SELECT 1 FROM identity.registration_tracking_grant g WHERE g.challenge_id=ch.id)
 AND NOT EXISTS(SELECT 1 FROM identity.principal_transition t WHERE t.challenge_id=ch.id)
 ORDER BY ch.expires_at,ch.id LIMIT (max_rows-grants_removed)) RETURNING id)
 SELECT count(*) INTO challenges_removed FROM gone;
 RETURN jsonb_build_object('grants',grants_removed,'challenges',challenges_removed);
END $$;
REVOKE ALL ON TABLE identity.continuity_challenge,identity.registration_tracking_grant,identity.principal_transition FROM PUBLIC,app_api,app_auth,app_worker;
REVOKE ALL ON FUNCTION identity.registration_has_historical_proof(uuid),identity.own_registration_id_075(text),identity.own_registration_id(text),
 identity.registration_tracking_token_expiry(text),identity.registration_tracking_expiry(uuid),identity.own_registration_status(text),identity.registration_complement_view(text),
 identity.request_registration_complement(uuid,bigint,text,uuid),identity.registrations_075(integer,text),identity.registrations(integer,text),
 identity.continuity_transition_authorized(text,text,text,text),identity.continuity_delivery_valid(text,uuid),
 identity.start_tracking_renewal(text,text,text,text,text,text,text,uuid),identity.confirm_tracking_renewal(text,text,text,uuid),
 identity.start_principal_transition(text,text,text,text,text,text,text,uuid),identity.confirm_principal_transition(text,text,text,uuid),identity.prune_identity_continuity(integer)
 FROM PUBLIC,app_api,app_auth,app_worker;
INSERT INTO adtis.schema_migration(version) VALUES('076_identity_continuity');
