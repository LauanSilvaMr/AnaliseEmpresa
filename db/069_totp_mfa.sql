SET search_path=pg_catalog;
ALTER TABLE identity.session_security ADD COLUMN mfa_verified_at timestamptz;
ALTER TABLE identity.session_security ADD COLUMN password_verified_at timestamptz;
ALTER TABLE identity.security_event ADD COLUMN reason varchar(500);
CREATE TABLE identity.mfa_device(
 user_id text PRIMARY KEY REFERENCES adtis.app_user(id),
 -- The authentication role can obtain ciphertext but cannot manufacture the
 -- server's HMAC proof for an already confirmed secret using ciphertext alone.
 proof_verifier text NOT NULL CHECK(proof_verifier ~ '^[a-f0-9]{64}$'),
 secret_ciphertext text NOT NULL CHECK(length(secret_ciphertext) BETWEEN 80 AND 128),
 created_at timestamptz NOT NULL DEFAULT now(),
 confirmed_at timestamptz,
 last_counter bigint NOT NULL DEFAULT -1,
 recovery_hashes text[] NOT NULL DEFAULT '{}',
 failed_attempts integer NOT NULL DEFAULT 0,
 window_at timestamptz NOT NULL DEFAULT now(),
 blocked_until timestamptz,
 CHECK(cardinality(recovery_hashes)<=10)
);
ALTER TABLE identity.mfa_device ENABLE ROW LEVEL SECURITY;
ALTER TABLE identity.mfa_device FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_only ON identity.mfa_device TO app_migrator USING(true) WITH CHECK(true);
CREATE FUNCTION identity.mfa_needed(uid text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM identity.auth_requirement WHERE user_id=uid AND mfa_required)
 OR EXISTS(SELECT 1 FROM identity.mfa_device WHERE user_id=uid AND confirmed_at IS NOT NULL)
$$;
CREATE FUNCTION identity.require_privileged_mfa() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF NEW.user_id<>'lsnADMIN' AND NEW.revoked_at IS NULL AND (NEW.role IN ('SUPERADMIN','ADMIN_DELEGADO')
  OR EXISTS(SELECT 1 FROM identity.permission p WHERE p.action=ANY(NEW.actions) AND p.critical)) THEN
  INSERT INTO identity.auth_requirement(user_id,mfa_required) VALUES(NEW.user_id,true)
  ON CONFLICT(user_id) DO UPDATE SET mfa_required=true;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER require_privileged_mfa AFTER INSERT OR UPDATE OF role,revoked_at,actions ON identity.assignment
 FOR EACH ROW EXECUTE FUNCTION identity.require_privileged_mfa();
-- Existing privileged accounts retain the explicit enrollment transition.
-- Confirming their own device makes subsequent sessions require MFA as well.

ALTER FUNCTION adtis.auth_credential(text) RENAME TO auth_credential_068;
CREATE FUNCTION adtis.auth_credential(login text)
RETURNS TABLE(id text,name text,role text,password_hash text,mfa_required boolean,mfa_enrolled boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT u.id,u.name,CASE WHEN u.id='lsnADMIN' OR left(u.id,2)='u_' THEN identity.projected_role(u.id) ELSE u.role END,c.password_hash,identity.mfa_needed(u.id),EXISTS(SELECT 1 FROM identity.mfa_device WHERE user_id=u.id AND confirmed_at IS NOT NULL)
 FROM adtis.app_user u JOIN adtis.admin_credential c ON c.user_id=u.id LEFT JOIN identity.principal p ON p.user_id=u.id
 WHERE identity.is_active(u.id) AND ((u.id='lsnADMIN' AND $1='lsnADMIN' AND u.role='ADMIN') OR (u.id<>'lsnADMIN' AND p.login=lower(trim($1)) AND (SELECT mode FROM identity.authorization_mode WHERE singleton)='ENFORCED_V2'))
$$;
ALTER FUNCTION adtis.auth_session(text) RENAME TO auth_session_068;
CREATE FUNCTION adtis.auth_session(digest text) RETURNS TABLE(id text,name text,role text,mfa_required boolean)
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT s.*,identity.mfa_needed(s.id) FROM adtis.auth_session_068(digest) s
 WHERE NOT identity.mfa_needed(s.id) OR EXISTS(SELECT 1 FROM identity.session_security WHERE token_hash=digest AND factor_level=2)
$$;
CREATE OR REPLACE FUNCTION identity.actor() RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE uid text:=nullif(current_setting('adtis.actor_id',true),''); digest text:=nullif(current_setting('adtis.session_hash',true),'');
BEGIN
 IF NOT identity.is_active(uid) THEN RETURN NULL; END IF;
 IF (SELECT mode FROM identity.authorization_mode WHERE singleton)='LEGACY_ADMIN_ONLY' AND uid<>'lsnADMIN' THEN RETURN NULL; END IF;
 IF (SELECT mode FROM identity.authorization_mode WHERE singleton)='LEGACY_ADMIN_ONLY' AND uid='lsnADMIN' AND NOT identity.mfa_needed(uid) THEN RETURN uid; END IF;
 IF EXISTS(SELECT 1 FROM adtis.admin_session s LEFT JOIN identity.session_security ss ON ss.token_hash=s.token_hash
  WHERE s.token_hash=digest AND s.user_id=uid AND s.revoked_at IS NULL AND s.expires_at>now()
   AND (NOT identity.mfa_needed(uid) OR ss.factor_level=2)) THEN RETURN uid; END IF;
 RETURN NULL;
END $$;
CREATE OR REPLACE FUNCTION identity.recent() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT ((SELECT mode FROM identity.authorization_mode WHERE singleton)='LEGACY_ADMIN_ONLY' AND identity.actor()='lsnADMIN' AND NOT identity.mfa_needed('lsnADMIN'))
 OR EXISTS(SELECT 1 FROM adtis.admin_session s JOIN identity.session_security ss ON ss.token_hash=s.token_hash
  WHERE s.token_hash=nullif(current_setting('adtis.session_hash',true),'') AND s.user_id=identity.actor() AND s.revoked_at IS NULL AND s.expires_at>clock_timestamp()
  AND ss.recent_auth_at>=clock_timestamp()-interval '5 minutes'
  AND (NOT identity.mfa_needed(s.user_id) OR (ss.factor_level=2 AND ss.mfa_verified_at>=clock_timestamp()-interval '5 minutes')))
$$;
CREATE OR REPLACE FUNCTION adtis.auth_confirm_recent_session(digest text,expected_hash text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE uid text;
BEGIN
 PERFORM pg_advisory_xact_lock_shared(hashtext('adtis:authorization'));
 SELECT s.user_id INTO uid FROM adtis.admin_session s JOIN adtis.admin_credential c ON c.user_id=s.user_id JOIN identity.session_security ss ON ss.token_hash=s.token_hash
 WHERE s.token_hash=digest AND c.password_hash=expected_hash AND s.revoked_at IS NULL AND s.expires_at>now() AND identity.is_active(s.user_id)
 AND (NOT identity.mfa_needed(s.user_id) OR (ss.factor_level=2 AND ss.mfa_verified_at>=now()-interval '5 minutes'));
 IF uid IS NULL THEN RETURN false; END IF;
 UPDATE identity.session_security SET recent_auth_at=now() WHERE token_hash=digest;
 RETURN true;
END $$;

CREATE FUNCTION identity.mfa_context(digest text) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT jsonb_build_object('id',s.user_id,'login',coalesce(p.login,s.user_id),'ciphertext',d.secret_ciphertext,
  'enrolled',d.confirmed_at IS NOT NULL,'lastCounter',d.last_counter,'factorLevel',ss.factor_level,
  'blocked',coalesce(d.blocked_until>now(),false),'recentPassword',coalesce(ss.password_verified_at,s.created_at)>now()-interval '5 minutes',
  'recentMfa',ss.factor_level=2 AND ss.mfa_verified_at>=now()-interval '5 minutes','required',identity.mfa_needed(s.user_id),'recoveryRemaining',coalesce(cardinality(d.recovery_hashes),0))
 FROM adtis.admin_session s JOIN identity.session_security ss ON ss.token_hash=s.token_hash
 LEFT JOIN identity.principal p ON p.user_id=s.user_id LEFT JOIN identity.mfa_device d ON d.user_id=s.user_id
 WHERE s.token_hash=digest AND s.revoked_at IS NULL AND s.expires_at>now() AND identity.is_active(s.user_id)
$$;
CREATE FUNCTION identity.mfa_password_confirm(digest text,expected_hash text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 PERFORM pg_advisory_xact_lock_shared(hashtext('adtis:authorization'));
 UPDATE identity.session_security ss SET password_verified_at=now()
 FROM adtis.admin_session s JOIN adtis.admin_credential c ON c.user_id=s.user_id
 WHERE ss.token_hash=digest AND s.token_hash=ss.token_hash AND s.revoked_at IS NULL AND s.expires_at>now() AND identity.is_active(s.user_id) AND c.password_hash=expected_hash;
 RETURN FOUND;
END $$;
CREATE FUNCTION identity.mfa_begin(digest text,ciphertext text,verifier_value text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE context jsonb; stored text;
BEGIN
 PERFORM pg_advisory_xact_lock_shared(hashtext('adtis:authorization'));
 context:=identity.mfa_context(digest);
 IF context IS NULL OR (context->>'recentPassword')::boolean IS DISTINCT FROM true OR (context->>'enrolled')::boolean
  OR ciphertext IS NULL OR length(ciphertext) NOT BETWEEN 80 AND 128 OR verifier_value IS NULL OR verifier_value !~ '^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'MFA_SETUP_DENIED' USING ERRCODE='42501'; END IF;
 INSERT INTO identity.mfa_device(user_id,secret_ciphertext,proof_verifier) VALUES(context->>'id',ciphertext,verifier_value)
 ON CONFLICT(user_id) DO UPDATE SET proof_verifier=CASE WHEN identity.mfa_device.created_at<now()-interval '10 minutes' THEN excluded.proof_verifier ELSE identity.mfa_device.proof_verifier END,secret_ciphertext=CASE WHEN identity.mfa_device.confirmed_at IS NULL AND identity.mfa_device.created_at<now()-interval '10 minutes' THEN excluded.secret_ciphertext ELSE identity.mfa_device.secret_ciphertext END,
 created_at=CASE WHEN identity.mfa_device.confirmed_at IS NULL AND identity.mfa_device.created_at<now()-interval '10 minutes' THEN now() ELSE identity.mfa_device.created_at END
 WHERE identity.mfa_device.confirmed_at IS NULL
 RETURNING secret_ciphertext INTO stored;
 IF stored IS NULL THEN RAISE EXCEPTION 'MFA_SETUP_DENIED' USING ERRCODE='42501'; END IF;
 RETURN stored;
END $$;
CREATE FUNCTION identity.mfa_failure(digest text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE context jsonb:=identity.mfa_context(digest);
BEGIN
 UPDATE identity.mfa_device SET failed_attempts=CASE WHEN window_at<now()-interval '15 minutes' THEN 1 ELSE failed_attempts+1 END,
 blocked_until=CASE WHEN window_at>=now()-interval '15 minutes' AND failed_attempts>=4 THEN now()+interval '15 minutes' ELSE blocked_until END,
 window_at=CASE WHEN window_at<now()-interval '15 minutes' THEN now() ELSE window_at END
 WHERE user_id=context->>'id';
END $$;
CREATE FUNCTION identity.mfa_finish(digest text,expected_ciphertext text,counter_value bigint,proof_value text,recovery_values text[],request uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE context jsonb; device identity.mfa_device; first_enrollment boolean;
BEGIN
 PERFORM pg_advisory_xact_lock_shared(hashtext('adtis:authorization'));
 context:=identity.mfa_context(digest);
 IF context IS NULL OR ((context->>'factorLevel')::integer=1 AND (context->>'recentPassword')::boolean IS DISTINCT FROM true) THEN RETURN false; END IF;
 SELECT * INTO device FROM identity.mfa_device WHERE user_id=context->>'id' FOR UPDATE;
 IF NOT FOUND OR device.blocked_until>now() OR device.secret_ciphertext<>expected_ciphertext OR proof_value IS NULL OR device.proof_verifier<>encode(sha256(convert_to(proof_value,'UTF8')),'hex') OR counter_value IS NULL
  OR counter_value<=device.last_counter OR abs(counter_value-floor(extract(epoch from clock_timestamp())/30)::bigint)>1 THEN RETURN false; END IF;
 first_enrollment:=device.confirmed_at IS NULL;
 IF first_enrollment AND (device.created_at<now()-interval '10 minutes' OR recovery_values IS NULL) THEN RETURN false; END IF;
 IF recovery_values IS NOT NULL AND (cardinality(recovery_values)<>10
  OR EXISTS(SELECT 1 FROM unnest(recovery_values) value WHERE value !~ '^[a-f0-9]{64}$')
  OR (SELECT count(DISTINCT value) FROM unnest(recovery_values) value)<>10) THEN RETURN false; END IF;
 UPDATE identity.mfa_device SET confirmed_at=coalesce(confirmed_at,now()),last_counter=counter_value,failed_attempts=0,blocked_until=NULL,
 recovery_hashes=coalesce(recovery_values,recovery_hashes) WHERE user_id=device.user_id;
 UPDATE identity.session_security SET factor_level=2,mfa_verified_at=now(),recent_auth_at=now() WHERE token_hash=digest;
 IF first_enrollment THEN UPDATE adtis.admin_session SET revoked_at=now() WHERE user_id=device.user_id AND token_hash<>digest AND revoked_at IS NULL; END IF;
 INSERT INTO identity.security_event(actor_id,action,target,request_id) VALUES(device.user_id,CASE WHEN first_enrollment THEN 'MFA_ENROLLED' WHEN recovery_values IS NOT NULL THEN 'MFA_RECOVERY_CODES_REPLACED' ELSE 'MFA_VERIFIED' END,device.user_id,request);
 RETURN true;
END $$;
CREATE FUNCTION identity.mfa_recover(digest text,candidate text,recovery_values text[],request uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE context jsonb; device identity.mfa_device;
BEGIN
 PERFORM pg_advisory_xact_lock_shared(hashtext('adtis:authorization'));
 context:=identity.mfa_context(digest);
 IF context IS NULL OR (context->>'recentPassword')::boolean IS DISTINCT FROM true OR candidate IS NULL OR candidate !~ '^[a-f0-9]{64}$' THEN RETURN false; END IF;
 SELECT * INTO device FROM identity.mfa_device WHERE user_id=context->>'id' FOR UPDATE;
 IF NOT FOUND OR device.confirmed_at IS NULL OR device.blocked_until>now() OR NOT candidate=ANY(device.recovery_hashes) THEN RETURN false; END IF;
 IF recovery_values IS NOT NULL AND (cardinality(recovery_values)<>10 OR EXISTS(SELECT 1 FROM unnest(recovery_values) value WHERE value !~ '^[a-f0-9]{64}$') OR (SELECT count(DISTINCT value) FROM unnest(recovery_values) value)<>10) THEN RETURN false; END IF;
 UPDATE identity.mfa_device SET recovery_hashes=coalesce(recovery_values,array_remove(recovery_hashes,candidate)),failed_attempts=0,blocked_until=NULL WHERE user_id=device.user_id;
 UPDATE identity.session_security SET factor_level=2,mfa_verified_at=now(),recent_auth_at=now() WHERE token_hash=digest;
 INSERT INTO identity.security_event(actor_id,action,target,request_id) VALUES(device.user_id,CASE WHEN recovery_values IS NULL THEN 'MFA_RECOVERY_CODE_USED' ELSE 'MFA_RECOVERY_CODES_REPLACED' END,device.user_id,request);
 RETURN true;
END $$;
ALTER FUNCTION identity.account_page(integer,text,text) RENAME TO account_page_068;
CREATE FUNCTION identity.account_page(max_rows integer,after_id text,search_term text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE page jsonb;
BEGIN
 page:=identity.account_page_068(max_rows,after_id,search_term);
 RETURN jsonb_set(page,'{items}',coalesce((SELECT jsonb_agg(item||jsonb_build_object('mfaRequired',identity.mfa_needed(item->>'id'),'mfaEnrolled',EXISTS(SELECT 1 FROM identity.mfa_device WHERE user_id=item->>'id' AND confirmed_at IS NOT NULL))) FROM jsonb_array_elements(page->'items') item),'[]'::jsonb));
END $$;
CREATE OR REPLACE FUNCTION identity.account_sessions(uid text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 PERFORM identity.require_permission('account.read');
 IF NOT identity.manages_account(uid) AND uid<>identity.actor() THEN RAISE EXCEPTION 'ACCOUNT_OUTSIDE_AUTHORITY' USING ERRCODE='42501'; END IF;
 RETURN coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (
  SELECT s.created_at,s.expires_at,s.revoked_at,coalesce(ss.active_context,'NONE') context,ss.context_startup_id,
   s.revoked_at IS NULL AND s.expires_at>now() AND identity.is_active(uid) active,
   coalesce(ss.factor_level=2 AND ss.mfa_verified_at IS NOT NULL,false) "mfaVerified",ss.mfa_verified_at "mfaVerifiedAt"
  FROM adtis.admin_session s LEFT JOIN identity.session_security ss ON ss.token_hash=s.token_hash WHERE s.user_id=uid ORDER BY s.created_at DESC LIMIT 30
 ) x),'[]'::jsonb);
END $$;
CREATE OR REPLACE FUNCTION identity.account_audit(uid text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 PERFORM identity.require_permission('audit.read');
 IF uid<>'lsnADMIN' AND NOT identity.manages_account(uid) THEN RAISE EXCEPTION 'ACCOUNT_OUTSIDE_AUTHORITY' USING ERRCODE='42501'; END IF;
 RETURN coalesce((SELECT jsonb_agg(to_jsonb(e) ORDER BY e.created_at DESC) FROM (
  SELECT id,actor_id,action,target,request_id,created_at,reason FROM identity.security_event
  WHERE actor_id=uid OR target=uid OR target IN (SELECT id::text FROM identity.assignment WHERE user_id=uid)
  ORDER BY created_at DESC LIMIT 100
 ) e),'[]'::jsonb);
END $$;
CREATE FUNCTION identity.require_mfa_reset_authority(uid text) RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 PERFORM identity.require_permission('account.recovery.request');
 IF uid='lsnADMIN' OR uid=identity.actor() OR NOT identity.manages_account(uid) OR NOT identity.recent()
  OR NOT EXISTS(SELECT 1 FROM identity.session_security WHERE token_hash=current_setting('adtis.session_hash',true) AND factor_level=2 AND mfa_verified_at>=now()-interval '5 minutes') THEN RAISE EXCEPTION 'MFA_RESET_DENIED' USING ERRCODE='42501'; END IF;
END $$;
CREATE FUNCTION identity.reset_mfa(uid text,reason_value text,request uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));
 PERFORM identity.require_mfa_reset_authority(uid);
 IF reason_value IS NULL OR length(trim(reason_value)) NOT BETWEEN 12 AND 500 THEN RAISE EXCEPTION 'MFA_RESET_REASON_REQUIRED' USING ERRCODE='22023'; END IF;
 IF NOT EXISTS(SELECT 1 FROM identity.mfa_device WHERE user_id=uid AND confirmed_at IS NOT NULL) THEN RAISE EXCEPTION 'MFA_DEVICE_NOT_FOUND' USING ERRCODE='P0002'; END IF;
 INSERT INTO identity.auth_requirement(user_id,mfa_required) VALUES(uid,true) ON CONFLICT(user_id) DO UPDATE SET mfa_required=true;
 DELETE FROM identity.mfa_device WHERE user_id=uid;
 UPDATE adtis.admin_session SET revoked_at=now() WHERE user_id=uid AND revoked_at IS NULL;
 INSERT INTO identity.security_event(actor_id,action,target,request_id,reason) VALUES(identity.actor(),'MFA_ADMIN_RESET',uid,request,trim(reason_value));
END $$;
ALTER FUNCTION identity.cached_response(text,uuid) RENAME TO cached_response_068;
CREATE FUNCTION identity.cached_response(route_name text,key_value uuid) RETURNS SETOF adtis.idempotency_record LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE parts text[];item adtis.idempotency_record;
BEGIN
 parts:=regexp_match(route_name,'^POST /api/identity/accounts/([^/]+)/mfa-reset$');
 IF parts IS NULL THEN RETURN QUERY SELECT * FROM identity.cached_response_068(route_name,key_value);RETURN;END IF;
 PERFORM pg_advisory_xact_lock_shared(hashtext('adtis:authorization'));
 PERFORM identity.require_mfa_reset_authority(parts[1]);
 SELECT * INTO item FROM adtis.idempotency_record WHERE actor_id=identity.actor() AND route=route_name AND key=key_value;
 IF NOT FOUND THEN RETURN;END IF;
 IF item.authorization_context IS DISTINCT FROM identity.snapshot()->'activeContext' THEN RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT' USING ERRCODE='23514';END IF;
 RETURN NEXT item;
END $$;
REVOKE ALL ON FUNCTION identity.cached_response_068(text,uuid),identity.cached_response(text,uuid),identity.require_mfa_reset_authority(text),identity.account_page_068(integer,text,text),identity.account_page(integer,text,text),identity.reset_mfa(text,text,uuid),adtis.auth_credential_068(text),adtis.auth_credential(text),adtis.auth_session_068(text),adtis.auth_session(text),
 identity.mfa_needed(text),identity.require_privileged_mfa(),identity.mfa_context(text),identity.mfa_password_confirm(text,text),identity.mfa_begin(text,text,text),identity.mfa_failure(text),
 identity.mfa_finish(text,text,bigint,text,text[],uuid),identity.mfa_recover(text,text,text[],uuid) FROM PUBLIC,app_api,app_auth,app_worker;
INSERT INTO adtis.schema_migration(version) VALUES('069_totp_mfa');
