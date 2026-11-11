-- Prepared only: execute later through the migration runner, never at server startup.
SET search_path = adtis, pg_catalog;
-- app_auth must not inherit EXECUTE on legacy functions through PUBLIC.
-- A schema-local default REVOKE alone does not override global function defaults.
ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA adtis FROM PUBLIC;
CREATE TABLE IF NOT EXISTS admin_credential (
 user_id text PRIMARY KEY REFERENCES app_user(id) ON DELETE CASCADE,
 password_hash text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS admin_session (
 token_hash text PRIMARY KEY CHECK(token_hash ~ '^[a-f0-9]{64}$'),
 user_id text NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
 expires_at timestamptz NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 revoked_at timestamptz
);
CREATE INDEX IF NOT EXISTS admin_session_user_idx ON admin_session(user_id);
CREATE INDEX IF NOT EXISTS admin_session_expiry_idx ON admin_session(expires_at);
REVOKE ALL ON admin_credential, admin_session FROM PUBLIC, app_api, app_auth;
ALTER TABLE admin_credential ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_session ENABLE ROW LEVEL SECURITY;
-- Owner app_migrator accesses these tables exclusively through fixed functions.
CREATE OR REPLACE FUNCTION auth_credential(login text)
RETURNS TABLE(id text, name text, role text, password_hash text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT u.id,u.name,u.role,c.password_hash FROM adtis.app_user u
 JOIN adtis.admin_credential c ON c.user_id=u.id
 WHERE u.id=login AND u.id='lsnADMIN' AND u.role='ADMIN' AND u.active
$$;
CREATE OR REPLACE FUNCTION auth_create_session(uid text, digest text, expected_hash text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM adtis.app_user u JOIN adtis.admin_credential c ON c.user_id=u.id
 WHERE u.id=uid AND u.id='lsnADMIN' AND u.active AND u.role='ADMIN' AND c.password_hash=expected_hash)
 THEN RETURN false; END IF;
 INSERT INTO adtis.admin_session(token_hash,user_id,expires_at) VALUES(digest,uid,now()+interval '15 minutes');
 RETURN true;
END $$;
CREATE OR REPLACE FUNCTION auth_session(digest text)
RETURNS TABLE(id text,name text,role text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT u.id,u.name,u.role FROM adtis.admin_session s JOIN adtis.app_user u ON u.id=s.user_id
 WHERE s.token_hash=digest AND s.revoked_at IS NULL AND s.expires_at>now()
 AND u.id='lsnADMIN' AND u.active AND u.role='ADMIN'
$$;
CREATE OR REPLACE FUNCTION auth_revoke_session(digest text)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 UPDATE adtis.admin_session SET revoked_at=now() WHERE token_hash=digest AND revoked_at IS NULL
$$;
CREATE OR REPLACE FUNCTION cleanup_admin_sessions()
RETURNS integer LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE removed integer;
BEGIN
 DELETE FROM adtis.admin_session WHERE expires_at<now() OR revoked_at IS NOT NULL;
 GET DIAGNOSTICS removed=ROW_COUNT;
 RETURN removed;
END $$;
REVOKE ALL ON FUNCTION auth_credential(text),auth_create_session(text,text,text),auth_session(text),auth_revoke_session(text),cleanup_admin_sessions() FROM PUBLIC,app_api,app_auth;
GRANT USAGE ON SCHEMA adtis TO app_auth;
GRANT EXECUTE ON FUNCTION auth_credential(text),auth_create_session(text,text,text),auth_session(text),auth_revoke_session(text) TO app_auth;
INSERT INTO schema_migration(version) VALUES ('013_admin_auth');
