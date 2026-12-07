SET search_path=pg_catalog;
-- Preserve credential and active-account checks; remove only automatic session expiry.
CREATE OR REPLACE FUNCTION adtis.auth_create_session(uid text,digest text,expected_hash text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 PERFORM pg_advisory_xact_lock_shared(hashtext('adtis:authorization'));
 IF NOT identity.is_active(uid) OR NOT EXISTS(SELECT 1 FROM adtis.admin_credential c WHERE c.user_id=uid AND c.password_hash=expected_hash)
 OR (uid<>'lsnADMIN' AND (SELECT mode FROM identity.authorization_mode WHERE singleton)<>'ENFORCED_V2') THEN RETURN false; END IF;
 INSERT INTO adtis.admin_session(token_hash,user_id,expires_at) VALUES(digest,uid,'infinity'::timestamptz);
 INSERT INTO identity.session_security(token_hash,active_context) VALUES(digest,CASE WHEN uid='lsnADMIN' THEN 'INTERNAL' ELSE 'NONE' END);
 RETURN true;
END $$;
-- Never resurrect expired or revoked sessions.
UPDATE adtis.admin_session SET expires_at='infinity'::timestamptz
 WHERE revoked_at IS NULL AND expires_at>clock_timestamp();
INSERT INTO adtis.schema_migration(version) VALUES('092_persistent_login_sessions');
