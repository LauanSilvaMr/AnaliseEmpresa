SET search_path=pg_catalog;
-- Enforce one-time email ownership proof for self-registrations as well as invitations.
-- Existing identity.request_registration (six arguments) is no longer callable by app_api.
-- New registration requests enqueue an encrypted 8-digit code and keep the public response
-- indistinguishable for duplicate, rate-limited and existing accounts.
CREATE FUNCTION identity.request_verified_registration(
 email text,display_name text,digest_value text,ciphertext_value text,key_name text,
 verifier_value text,verification_ciphertext_value text,delivery_dedupe_value text,
 ttl_minutes integer,request uuid
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE entry identity.access_token;
BEGIN
 email:=lower(trim(email));
 IF verifier_value IS NULL OR verifier_value !~ '^[a-f0-9]{64}$'
  OR verification_ciphertext_value IS NULL OR length(verification_ciphertext_value)>256
  OR delivery_dedupe_value IS NULL OR delivery_dedupe_value !~ '^[a-f0-9]{64}$'
  OR ttl_minutes IS NULL OR ttl_minutes NOT BETWEEN 5 AND 30
 THEN RAISE EXCEPTION 'INVALID_EMAIL_VERIFICATION' USING ERRCODE='22023'; END IF;

 -- Retains the original anti-enumeration and rate-limit policy.
 PERFORM identity.request_registration(email,display_name,digest_value,ciphertext_value,key_name,request);
 SELECT * INTO entry FROM identity.access_token
 WHERE digest=digest_value AND login=email AND purpose='INVITE'
  AND template ? 'selfRegistration' AND revoked_at IS NULL FOR UPDATE;
 IF NOT FOUND THEN RETURN; END IF;

 INSERT INTO identity.email_verification(access_digest,recipient,verifier,expires_at)
 VALUES(digest_value,email,verifier_value,now()+make_interval(mins=>ttl_minutes));
 UPDATE identity.delivery_secret
 SET verification_ciphertext=verification_ciphertext_value,delivery_dedupe=delivery_dedupe_value
 WHERE digest=digest_value;
 IF NOT FOUND THEN RAISE EXCEPTION 'DELIVERY_QUEUE_MISSING' USING ERRCODE='23514'; END IF;
 PERFORM identity.security_event('SELF_REGISTRATION_EMAIL_QUEUED',email,request);
END $$;

-- Enforce the verification at the database boundary even if the HTTP check is skipped.
CREATE OR REPLACE FUNCTION identity.require_verified_invitation()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF NEW.purpose='INVITE' AND (NEW.template ? 'role' OR NEW.template ? 'selfRegistration')
  AND OLD.consumed_at IS NULL AND NEW.consumed_at IS NOT NULL
  AND NOT EXISTS(
    SELECT 1 FROM identity.email_verification v
    WHERE v.access_digest=NEW.digest AND v.verified_at IS NOT NULL
     AND v.used_at IS NULL AND v.revoked_at IS NULL AND v.expires_at>now()
  )
 THEN RAISE EXCEPTION 'EMAIL_VERIFICATION_REQUIRED' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $$;

-- Preserve the earlier access_info fields (including approvalRequired).
ALTER FUNCTION identity.access_info(text) RENAME TO access_info_040;
CREATE FUNCTION identity.access_info(digest_value text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE info jsonb;
BEGIN
 info:=identity.access_info_040(digest_value);
 RETURN info || jsonb_build_object(
  'requiresEmailVerification',
   coalesce((info->>'requiresEmailVerification')::boolean,false)
   OR EXISTS(SELECT 1 FROM identity.access_token a
             WHERE a.digest=digest_value AND a.template ? 'selfRegistration')
 );
END $$;

REVOKE EXECUTE ON FUNCTION identity.request_registration(text,text,text,text,text,uuid)
 FROM PUBLIC,app_api,app_auth,app_worker;
REVOKE ALL ON FUNCTION identity.request_verified_registration(text,text,text,text,text,text,text,text,integer,uuid)
 FROM PUBLIC,app_api,app_auth,app_worker;
INSERT INTO adtis.schema_migration(version) VALUES('041_verified_self_registration');
