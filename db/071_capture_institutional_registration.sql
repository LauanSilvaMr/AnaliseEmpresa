SET search_path=pg_catalog;
ALTER TABLE identity.registration ADD COLUMN requires_account_activation boolean NOT NULL DEFAULT false;
ALTER FUNCTION identity.start_inline_registration(text,text,text,text,text,text,text,text,integer,jsonb,uuid) RENAME TO start_inline_registration_070;
CREATE FUNCTION identity.start_inline_registration(email text,display_name text,digest_value text,ciphertext_value text,key_name text,
 verifier_value text,verification_ciphertext_value text,delivery_dedupe_value text,ttl_minutes integer,profile_value jsonb,request uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));
 PERFORM identity.start_inline_registration_070(email,display_name,digest_value,ciphertext_value,key_name,
  verifier_value,verification_ciphertext_value,delivery_dedupe_value,ttl_minutes,profile_value,request);
 -- A restarted unconsumed legacy capture request now follows the chosen identity flow.
 -- Decoys have no registration row and cannot alter another request.
 UPDATE identity.registration SET source='SELF',requires_account_activation=true
 WHERE access_id=(SELECT id FROM identity.access_token WHERE digest=digest_value) AND user_id IS NULL;
END $$;
ALTER FUNCTION identity.set_state(text,text,bigint,text,uuid) RENAME TO set_state_070;
CREATE FUNCTION identity.set_state(uid text,next_state text,expected_revision bigint,reason text,request uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));
 PERFORM identity.require_permission('account.status');
 IF next_state='ACTIVE' AND EXISTS(SELECT 1 FROM identity.registration WHERE user_id=uid
  AND requires_account_activation AND state='PENDING_REVIEW') THEN
  RAISE EXCEPTION 'REGISTRATION_REVIEW_REQUIRED' USING ERRCODE='23514';
 END IF;
 PERFORM identity.set_state_070(uid,next_state,expected_revision,reason,request);
END $$;
CREATE FUNCTION captacao.start_institutional_registration(public_slug uuid,email text,display_name text,digest_value text,ciphertext_value text,key_name text,
 verifier_value text,verification_ciphertext_value text,delivery_dedupe_value text,ttl_minutes integer,profile_value jsonb,request uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE publication_id uuid;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));
 SELECT id INTO publication_id FROM captacao.publication WHERE slug=public_slug AND audience='PUBLIC' AND state='OPEN'
  AND starts_at<=now() AND (ends_at IS NULL OR ends_at>now());
 IF publication_id IS NULL THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002'; END IF;
 PERFORM identity.start_inline_registration(email,display_name,digest_value,ciphertext_value,key_name,
  verifier_value,verification_ciphertext_value,delivery_dedupe_value,ttl_minutes,profile_value,request);
 UPDATE identity.access_token SET template=template||jsonb_build_object('prospectPublication',publication_id) WHERE digest=digest_value;
 UPDATE identity.registration SET source='CAPTURE',requires_account_activation=true WHERE access_id=(SELECT id FROM identity.access_token WHERE digest=digest_value) AND user_id IS NULL;
END $$;

ALTER FUNCTION captacao.register_prospect(uuid,text,text,text,text,boolean,uuid) RENAME TO register_prospect_070;
CREATE FUNCTION captacao.register_prospect(public_slug uuid,email text,digest_value text,ciphertext_value text,key_name text,as_invitation boolean,request uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));
 IF NOT EXISTS(SELECT 1 FROM identity.principal WHERE login=lower(trim(email))) THEN
  RAISE EXCEPTION 'INSTITUTIONAL_REGISTRATION_REQUIRED' USING ERRCODE='42501';
 END IF;
 PERFORM captacao.register_prospect_070(public_slug,email,digest_value,ciphertext_value,key_name,as_invitation,request);
END $$;
ALTER FUNCTION identity.accept_access(text,text,text,text,uuid) RENAME TO accept_access_070;
CREATE FUNCTION identity.accept_access(digest_value text,new_hash text,expected_hash text,display_name text,request uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE token identity.access_token;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));
 SELECT * INTO token FROM identity.access_token WHERE digest=digest_value FOR UPDATE;
 IF token.template ? 'prospectPublication' AND NOT(token.template ? 'selfRegistration')
  AND NOT EXISTS(SELECT 1 FROM identity.principal WHERE login=token.login) THEN
  RAISE EXCEPTION 'INSTITUTIONAL_REGISTRATION_REQUIRED' USING ERRCODE='42501';
 END IF;
 RETURN identity.accept_access_070(digest_value,new_hash,expected_hash,display_name,request);
END $$;
CREATE FUNCTION captacao.link_institutional_participant() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF OLD.consumed_at IS NULL AND NEW.consumed_at IS NOT NULL AND NEW.template ? 'selfRegistration' AND NEW.template ? 'prospectPublication' THEN
  INSERT INTO captacao.participant(publication_id,user_id) VALUES((NEW.template->>'prospectPublication')::uuid,NEW.user_id) ON CONFLICT DO NOTHING;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER link_institutional_participant AFTER UPDATE OF consumed_at ON identity.access_token FOR EACH ROW EXECUTE FUNCTION captacao.link_institutional_participant();
ALTER FUNCTION identity.review_registration(uuid,text,bigint,text,uuid) RENAME TO review_registration_070;
CREATE FUNCTION identity.review_registration(rid uuid,decision text,expected_revision bigint,reason_value text,request uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE registration identity.registration;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));
 SELECT * INTO registration FROM identity.registration WHERE id=rid;
 PERFORM identity.review_registration_070(rid,decision,expected_revision,reason_value,request);
 IF registration.source='CAPTURE' AND registration.requires_account_activation THEN
  PERFORM identity.set_state_038(registration.user_id,CASE WHEN decision='APPROVED' THEN 'ACTIVE' ELSE 'DISABLED' END,
   (SELECT revision FROM identity.account_state WHERE user_id=registration.user_id),reason_value,request);
 END IF;
END $$;
ALTER FUNCTION identity.access_info(text) RENAME TO access_info_070;
CREATE FUNCTION identity.access_info(digest_value text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE info jsonb;
BEGIN
 info:=identity.access_info_070(digest_value);
 RETURN info||jsonb_build_object('requiresInstitutionalRegistration',EXISTS(SELECT 1 FROM identity.access_token t
  WHERE t.digest=digest_value AND t.template ? 'prospectPublication' AND NOT(t.template ? 'selfRegistration')
  AND NOT EXISTS(SELECT 1 FROM identity.principal WHERE login=t.login)));
END $$;
REVOKE ALL ON FUNCTION captacao.start_institutional_registration(uuid,text,text,text,text,text,text,text,text,integer,jsonb,uuid),
 identity.start_inline_registration_070(text,text,text,text,text,text,text,text,integer,jsonb,uuid),
 identity.start_inline_registration(text,text,text,text,text,text,text,text,integer,jsonb,uuid),
 identity.set_state_070(text,text,bigint,text,uuid),identity.set_state(text,text,bigint,text,uuid),
 captacao.register_prospect_070(uuid,text,text,text,text,boolean,uuid),captacao.register_prospect(uuid,text,text,text,text,boolean,uuid),
 identity.accept_access_070(text,text,text,text,uuid),identity.accept_access(text,text,text,text,uuid),captacao.link_institutional_participant(),identity.access_info_070(text),identity.access_info(text),
 identity.review_registration_070(uuid,text,bigint,text,uuid),identity.review_registration(uuid,text,bigint,text,uuid)
 FROM PUBLIC,app_api,app_auth,app_worker;
INSERT INTO adtis.schema_migration(version) VALUES('071_capture_institutional_registration');
