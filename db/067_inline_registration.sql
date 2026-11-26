SET search_path=pg_catalog;
ALTER TABLE identity.registration ADD COLUMN declared_profile jsonb NOT NULL DEFAULT '{}' CHECK(jsonb_typeof(declared_profile)='object');
ALTER TABLE identity.registration ADD COLUMN consent_at timestamptz;
ALTER TABLE identity.registration ADD COLUMN terms_version text;
ALTER TABLE identity.registration ADD COLUMN privacy_version text;

-- A decoy is only an opaque public request, never a principal or an email delivery.
DROP TRIGGER track_registration ON identity.access_token;
CREATE TRIGGER track_registration AFTER INSERT OR UPDATE OF consumed_at ON identity.access_token
 FOR EACH ROW WHEN (NEW.template->>'registrationDecoy' IS DISTINCT FROM 'true') EXECUTE FUNCTION identity.track_registration();

CREATE FUNCTION identity.start_inline_registration(
 email text,display_name text,digest_value text,ciphertext_value text,key_name text,
 verifier_value text,verification_ciphertext_value text,delivery_dedupe_value text,
 ttl_minutes integer,profile_value jsonb,request uuid
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE aid uuid;
BEGIN
 IF profile_value IS NULL OR jsonb_typeof(profile_value)<>'object'
  OR profile_value - ARRAY['phone','organization','purpose'] <> '{}'::jsonb
  OR jsonb_typeof(profile_value->'phone') IS DISTINCT FROM 'string'
  OR jsonb_typeof(profile_value->'organization') IS DISTINCT FROM 'string'
  OR jsonb_typeof(profile_value->'purpose') IS DISTINCT FROM 'string'
  OR length(btrim(profile_value->>'phone')) NOT BETWEEN 8 AND 30
  OR length(btrim(profile_value->>'organization')) NOT BETWEEN 2 AND 150
  OR length(btrim(profile_value->>'purpose')) NOT BETWEEN 8 AND 500
 THEN RAISE EXCEPTION 'INVALID_REGISTRATION_PROFILE' USING ERRCODE='22023'; END IF;
 PERFORM identity.request_verified_registration(email,display_name,digest_value,ciphertext_value,key_name,
  verifier_value,verification_ciphertext_value,delivery_dedupe_value,ttl_minutes,request);
 SELECT id INTO aid FROM identity.access_token WHERE digest=digest_value;
 IF NOT FOUND THEN
  -- Duplicate and throttled requests receive the same public continuation contract.
  INSERT INTO identity.access_token(digest,purpose,login,template,expires_at)
  VALUES(digest_value,'INVITE',identity.institutional_login(email),
   jsonb_build_object('selfRegistration',true,'registrationDecoy',true,'fullName',display_name),now()+interval '48 hours');
 ELSE
  UPDATE identity.registration SET declared_profile=profile_value WHERE access_id=aid AND user_id IS NULL;
 END IF;
END $$;

ALTER FUNCTION identity.access_info(text) RENAME TO access_info_066;
CREATE FUNCTION identity.access_info(digest_value text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE info jsonb; t identity.access_token;
BEGIN
 info:=identity.access_info_066(digest_value);
 SELECT * INTO t FROM identity.access_token WHERE digest=digest_value;
 RETURN info||jsonb_build_object('selfRegistration',t.template ? 'selfRegistration',
  'verificationExpiresAt',(SELECT expires_at FROM identity.email_verification WHERE access_digest=digest_value));
END $$;

ALTER FUNCTION identity.verify_email(text,text,text,uuid) RENAME TO verify_email_066;
CREATE FUNCTION identity.verify_email(digest_value text,recipient_value text,candidate_verifier text,request uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE result jsonb; is_public boolean;
BEGIN
 SELECT template ? 'selfRegistration' INTO is_public FROM identity.access_token WHERE digest=digest_value;
 result:=identity.verify_email_066(digest_value,recipient_value,candidate_verifier,request);
 RETURN result||jsonb_build_object('publicRegistration',coalesce(is_public,false));
END $$;

CREATE FUNCTION identity.require_registration_consent() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF NEW.template ? 'selfRegistration' AND OLD.consumed_at IS NULL AND NEW.consumed_at IS NOT NULL
  AND NOT EXISTS(SELECT 1 FROM identity.registration WHERE access_id=NEW.id AND consent_at IS NOT NULL)
 THEN RAISE EXCEPTION 'REGISTRATION_CONSENT_REQUIRED' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER require_registration_consent BEFORE UPDATE OF consumed_at ON identity.access_token
 FOR EACH ROW EXECUTE FUNCTION identity.require_registration_consent();

CREATE FUNCTION identity.complete_registration(digest_value text,new_hash text,display_name text,terms boolean,privacy boolean,request uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t identity.access_token; rid uuid; uid text;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));
 SELECT * INTO t FROM identity.access_token WHERE digest=digest_value FOR UPDATE;
 IF NOT FOUND OR NOT (t.template ? 'selfRegistration') OR t.template ? 'registrationDecoy'
  OR terms IS DISTINCT FROM true OR privacy IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'REGISTRATION_CONSENT_REQUIRED' USING ERRCODE='22023'; END IF;
 UPDATE identity.registration SET consent_at=now(),terms_version='2026-11-26',privacy_version='2026-11-26'
 WHERE access_id=t.id AND user_id IS NULL
  AND length(declared_profile->>'phone') BETWEEN 8 AND 30
  AND length(declared_profile->>'organization') BETWEEN 2 AND 150
  AND length(declared_profile->>'purpose') BETWEEN 8 AND 500
 RETURNING id INTO rid;
 IF rid IS NULL THEN RAISE EXCEPTION 'INVALID_TOKEN' USING ERRCODE='22023'; END IF;
 uid:=identity.accept_access(digest_value,new_hash,NULL,display_name,request);
 RETURN jsonb_build_object('id',uid,'protocol','ADTIS-'||replace(rid::text,'-',''));
END $$;

CREATE FUNCTION identity.resend_registration(digest_value text,ciphertext_value text,verifier_value text,
 verification_ciphertext_value text,dedupe_value text,ttl integer,request uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t identity.access_token; resends integer; leased_until timestamptz;
BEGIN
 SELECT * INTO t FROM identity.access_token WHERE digest=digest_value FOR UPDATE;
 IF NOT FOUND OR NOT(t.template ? 'selfRegistration') OR t.consumed_at IS NOT NULL OR t.revoked_at IS NOT NULL OR t.expires_at<=now()
 THEN RAISE EXCEPTION 'INVALID_TOKEN' USING ERRCODE='22023'; END IF;
 resends:=coalesce((t.template->>'publicResends')::integer,0);
 IF coalesce((t.template->>'lastPublicResend')::timestamptz,t.created_at)>now()-interval '60 seconds' OR resends>=3
 THEN RAISE EXCEPTION 'REGISTRATION_RESEND_WAIT' USING ERRCODE='P0001'; END IF;
 IF verifier_value IS NULL OR verifier_value !~ '^[a-f0-9]{64}$' OR dedupe_value IS NULL OR dedupe_value !~ '^[a-f0-9]{64}$'
  OR verification_ciphertext_value IS NULL OR length(verification_ciphertext_value)>256
  OR ciphertext_value IS NULL OR length(ciphertext_value)>1000 OR ttl IS NULL OR ttl NOT BETWEEN 5 AND 30
 THEN RAISE EXCEPTION 'INVALID_EMAIL_VERIFICATION' USING ERRCODE='22023'; END IF;
 -- Follow claim/settlement lock order: delivery first, verification second.
 SELECT lease_until INTO leased_until FROM identity.delivery_secret WHERE digest=digest_value FOR UPDATE;
 UPDATE identity.access_token SET template=template||jsonb_build_object('publicResends',resends+1,'lastPublicResend',now()) WHERE digest=digest_value;
 -- Public response stays identical for duplicates and an already queued/in-flight send.
 IF leased_until>now() OR t.template ? 'registrationDecoy' THEN RETURN; END IF;
 UPDATE identity.email_verification SET verifier=verifier_value,expires_at=now()+make_interval(mins=>ttl),
  verified_at=NULL,attempts=0,resend_count=resends+1,delivery_state='QUEUED'
 WHERE access_digest=digest_value AND (verified_at IS NULL OR expires_at<=now()) AND used_at IS NULL AND revoked_at IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'INVALID_TOKEN' USING ERRCODE='22023'; END IF;
 INSERT INTO identity.delivery_secret(digest,ciphertext,key_id,verification_ciphertext,delivery_dedupe)
 VALUES(digest_value,ciphertext_value,'env-v1',verification_ciphertext_value,dedupe_value)
 ON CONFLICT(digest) DO UPDATE SET ciphertext=excluded.ciphertext,verification_ciphertext=excluded.verification_ciphertext,
  delivery_dedupe=excluded.delivery_dedupe,lease_id=NULL,lease_until=NULL,attempts=0,next_attempt_at=now(),last_error_code=NULL;
 PERFORM identity.security_event('REGISTRATION_CODE_REPLACED',t.id::text,request);
END $$;

ALTER FUNCTION identity.registrations(integer,text) RENAME TO registrations_066;
CREATE FUNCTION identity.registrations(max_rows integer DEFAULT 100,state_filter text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE items jsonb;
BEGIN
 items:=identity.registrations_066(max_rows,state_filter);
 RETURN coalesce((SELECT jsonb_agg(item||jsonb_build_object('declaredProfile',r.declared_profile,'consentAt',r.consent_at,
  'protocol','ADTIS-'||replace(r.id::text,'-',''))) FROM jsonb_array_elements(items) item
  JOIN identity.registration r ON r.id=(item->>'id')::uuid),'[]'::jsonb);
END $$;
REVOKE ALL ON FUNCTION identity.start_inline_registration(text,text,text,text,text,text,text,text,integer,jsonb,uuid),
 identity.access_info_066(text),identity.access_info(text),identity.verify_email_066(text,text,text,uuid),
 identity.verify_email(text,text,text,uuid),identity.require_registration_consent(),
 identity.complete_registration(text,text,text,boolean,boolean,uuid),identity.resend_registration(text,text,text,text,text,integer,uuid),
 identity.registrations_066(integer,text),identity.registrations(integer,text) FROM PUBLIC,app_api,app_auth,app_worker;
INSERT INTO adtis.schema_migration(version) VALUES('067_inline_registration');
