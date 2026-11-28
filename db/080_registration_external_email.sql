SET search_path=pg_catalog;
-- Public registration accepts explicit email addresses; reserved institutional
-- aliases, mailbox requests, institutional invitations and identity transitions keep
-- their original restrictions. No historic principals or registrations are modified.
CREATE FUNCTION identity.registration_email(value text) RETURNS text
LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE normalized text:=lower(btrim(value)); local_name text; domain_name text; part text;
BEGIN
 IF value IS NULL OR length(btrim(value))>100 OR btrim(value) COLLATE "C" ~ '[^!-~]'
  OR normalized COLLATE "C" !~ '^[a-z0-9_+%-]+([.][a-z0-9_+%-]+)*@[a-z0-9.-]+$' THEN RETURN NULL; END IF;
 local_name:=split_part(normalized,'@',1); domain_name:=split_part(normalized,'@',2);
 IF domain_name='adtis.org.br' THEN RETURN identity.institutional_login(normalized); END IF;
 IF length(local_name)>64 OR domain_name COLLATE "C" !~ '[.][a-z]{2,63}$' THEN RETURN NULL; END IF;
 FOREACH part IN ARRAY string_to_array(domain_name,'.') LOOP
  IF part COLLATE "C" !~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$' THEN RETURN NULL; END IF;
 END LOOP;
 RETURN normalized;
END $$;

CREATE OR REPLACE FUNCTION identity.guard_new_institutional_identity() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE canonical text;
BEGIN
 IF TG_TABLE_NAME='access_token' THEN
  IF NEW.purpose<>'INVITE' OR EXISTS(SELECT 1 FROM identity.principal WHERE login=NEW.login) THEN RETURN NEW; END IF;
  IF NEW.template->'selfRegistration'='true'::jsonb THEN canonical:=identity.registration_email(NEW.login);
  ELSE canonical:=identity.institutional_login(NEW.login); END IF;
 ELSE
  IF TG_OP='UPDATE' AND NEW.login IS NOT DISTINCT FROM OLD.login THEN RETURN NEW; END IF;
  canonical:=identity.institutional_login(NEW.login);
  -- External identities can only be created through a verified, consented
  -- self-registration. The existing consume trigger still checks the OTP.
  IF canonical IS NULL AND TG_OP='INSERT' THEN
   canonical:=identity.registration_email(NEW.login);
   IF canonical IS NULL OR NOT EXISTS(
    SELECT 1 FROM identity.registration r
    JOIN identity.access_token t ON t.id=r.access_id AND t.login=r.login
    JOIN identity.email_verification v ON v.access_digest=t.digest AND v.recipient=t.login
    WHERE r.login=canonical AND r.user_id IS NULL AND r.consent_at IS NOT NULL
      AND t.purpose='INVITE' AND t.template->'selfRegistration'='true'::jsonb
      AND NOT(t.template ? 'registrationDecoy') AND t.revoked_at IS NULL
      AND t.consumed_at IS NULL AND t.expires_at>now() AND v.verified_at IS NOT NULL
      AND v.revoked_at IS NULL AND v.expires_at>now()
   ) THEN canonical:=NULL; END IF;
  END IF;
 END IF;
 IF canonical IS NULL THEN RAISE EXCEPTION 'INVALID_INSTITUTIONAL_IDENTITY' USING ERRCODE='22023'; END IF;
 NEW.login:=canonical;
 RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION identity.request_verified_registration(
 email text,display_name text,digest_value text,ciphertext_value text,key_name text,
 verifier_value text,verification_ciphertext_value text,delivery_dedupe_value text,
 ttl_minutes integer,request uuid
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 email:=identity.registration_email(email);
 IF email IS NULL THEN RAISE EXCEPTION 'INVALID_INSTITUTIONAL_IDENTITY' USING ERRCODE='22023'; END IF;
 PERFORM identity.request_verified_registration_065(email,display_name,digest_value,ciphertext_value,key_name,
  verifier_value,verification_ciphertext_value,delivery_dedupe_value,ttl_minutes,request);
END $$;

CREATE OR REPLACE FUNCTION identity.start_inline_registration_070(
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
  VALUES(digest_value,'INVITE',identity.registration_email(email),
   jsonb_build_object('selfRegistration',true,'registrationDecoy',true,'fullName',display_name),now()+interval '48 hours');
 ELSE
  UPDATE identity.registration SET declared_profile=profile_value WHERE access_id=aid AND user_id IS NULL;
 END IF;
END $$;

CREATE OR REPLACE FUNCTION identity.registration_has_historical_proof(rid uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM identity.registration r
 JOIN identity.access_token t ON t.id=r.access_id AND t.user_id=r.user_id AND t.login=r.login
 JOIN identity.principal p ON p.user_id=r.user_id AND p.login=r.login
 JOIN identity.email_verification v ON v.access_digest=t.digest AND v.recipient=t.login
 WHERE r.id=rid AND identity.registration_email(r.login)=r.login AND t.purpose='INVITE'
 AND t.template->'selfRegistration'='true'::jsonb AND NOT(t.template ? 'registrationDecoy')
 AND r.source IN ('SELF','CAPTURE') AND r.state IN ('PENDING_REVIEW','COMPLEMENT_REQUIRED','APPROVED','REJECTED')
 AND t.revoked_at IS NULL AND t.consumed_at IS NOT NULL AND t.created_at<=t.consumed_at AND t.consumed_at<=t.expires_at
 AND r.consent_at IS NOT NULL AND r.consent_at<=t.consumed_at AND r.verified_at IS NOT NULL AND r.verified_at<=t.consumed_at
 AND v.revoked_at IS NULL AND v.verified_at IS NOT NULL AND v.used_at IS NOT NULL
 AND v.created_at<=v.verified_at AND v.verified_at<=v.used_at AND v.used_at<=v.expires_at AND v.used_at<=t.consumed_at)
$$;

CREATE OR REPLACE FUNCTION identity.start_tracking_renewal(email_value text,protocol_value text,challenge_digest text,subject_value text,verifier_value text,ciphertext_value text,dedupe_value text,request uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE r identity.registration; ch uuid; blocked boolean; total integer;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));
 IF to_regprocedure('identity.enqueue_communication(text,text,text,uuid,jsonb,text,text,timestamp with time zone)') IS NULL THEN RAISE EXCEPTION 'DELIVERY_UNAVAILABLE' USING ERRCODE='55000'; END IF;
 IF identity.registration_email(email_value) IS DISTINCT FROM email_value OR protocol_value !~ '^ADTIS-[a-f0-9]{32}$'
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

REVOKE ALL ON FUNCTION identity.registration_email(text) FROM PUBLIC,app_api,app_auth,app_worker;
INSERT INTO adtis.schema_migration(version) VALUES('080_registration_external_email');
