SET search_path=adtis,pg_catalog;
CREATE TABLE v2_account(user_id text PRIMARY KEY REFERENCES app_user(id),access_role text NOT NULL CHECK(access_role IN ('SUPERADMIN','ADMIN','ANALYST','MANAGER','COLLABORATOR')),permissions jsonb NOT NULL DEFAULT '[]' CHECK(jsonb_typeof(permissions)='array'),email text NOT NULL DEFAULT '',active boolean NOT NULL DEFAULT true,created_at timestamptz NOT NULL DEFAULT now());
INSERT INTO v2_account(user_id,access_role,permissions) SELECT id,'SUPERADMIN','["*"]' FROM app_user WHERE id='lsnADMIN' AND role='ADMIN';
CREATE TABLE v2_membership(user_id text REFERENCES v2_account(user_id),startup_id uuid REFERENCES startup(id),can_write boolean NOT NULL DEFAULT false,PRIMARY KEY(user_id,startup_id));
CREATE TABLE v2_credential(user_id text PRIMARY KEY REFERENCES v2_account(user_id),password_hash text,mfa_secret text,mfa_pending text,mfa_enabled boolean NOT NULL DEFAULT false,last_step bigint NOT NULL DEFAULT -1,recovery_hashes jsonb NOT NULL DEFAULT '[]');
CREATE TABLE v2_session(token_hash text PRIMARY KEY,user_id text REFERENCES v2_account(user_id),expires_at timestamptz NOT NULL,revoked_at timestamptz);
CREATE TABLE v2_token(token_hash text PRIMARY KEY,user_id text REFERENCES v2_account(user_id),purpose text NOT NULL CHECK(purpose IN ('challenge','reset','invitation')),expires_at timestamptz NOT NULL,used_at timestamptz,attempts integer NOT NULL DEFAULT 0);
CREATE FUNCTION v2_is_super() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$SELECT EXISTS(SELECT 1 FROM adtis.v2_account a JOIN adtis.app_user u ON u.id=a.user_id WHERE a.user_id=adtis.actor_id() AND a.active AND u.active AND a.access_role='SUPERADMIN')$$;
CREATE FUNCTION v2_has_permission(action text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$SELECT adtis.v2_is_super() OR EXISTS(SELECT 1 FROM adtis.v2_account a JOIN adtis.app_user u ON u.id=a.user_id WHERE a.user_id=adtis.actor_id() AND a.active AND u.active AND a.permissions ? action)$$;
CREATE FUNCTION v2_can_access_startup(sid uuid,write boolean DEFAULT false) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$SELECT adtis.v2_is_super() OR EXISTS(SELECT 1 FROM adtis.v2_membership m JOIN adtis.v2_account a ON a.user_id=m.user_id JOIN adtis.app_user u ON u.id=a.user_id WHERE m.user_id=adtis.actor_id() AND a.active AND u.active AND m.startup_id=sid AND (NOT write OR m.can_write))$$;
CREATE FUNCTION v2_auth_actor(uid text) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$SELECT jsonb_build_object('id',u.id,'name',u.name,'role',u.role,'accessRole',a.access_role,'permissions',a.permissions,'organizationIds',coalesce((SELECT jsonb_agg(startup_id::text) FROM adtis.v2_membership WHERE user_id=uid),'[]'::jsonb)) FROM adtis.v2_account a JOIN adtis.app_user u ON u.id=a.user_id WHERE u.id=uid AND a.active AND u.active$$;
CREATE FUNCTION v2_auth_lookup(login text) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$SELECT jsonb_build_object('actor',adtis.v2_auth_actor(a.user_id),'password_hash',CASE WHEN a.user_id='lsnADMIN' THEN legacy.password_hash ELSE c.password_hash END,'mfa_enabled',coalesce(c.mfa_enabled,false),'mfa_secret',c.mfa_secret,'last_step',c.last_step) FROM adtis.v2_account a LEFT JOIN adtis.v2_credential c ON c.user_id=a.user_id LEFT JOIN adtis.admin_credential legacy ON legacy.user_id=a.user_id WHERE a.user_id=login AND a.active AND adtis.v2_auth_actor(a.user_id) IS NOT NULL$$;
CREATE FUNCTION v2_auth_session(digest text) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$SELECT adtis.v2_auth_actor(user_id) FROM adtis.v2_session WHERE token_hash=digest AND revoked_at IS NULL AND expires_at>now()$$;
CREATE FUNCTION v2_auth_contact(uid text) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$SELECT nullif(email,'') FROM adtis.v2_account WHERE user_id=uid AND active$$;
CREATE FUNCTION v2_auth_issue(uid text,digest text,purpose text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$BEGIN
 PERFORM 1 FROM adtis.v2_account WHERE user_id=uid FOR UPDATE;
 IF purpose NOT IN ('challenge','reset','invitation') OR adtis.v2_auth_actor(uid) IS NULL THEN RETURN false; END IF;
 UPDATE adtis.v2_token SET used_at=now() WHERE user_id=uid AND v2_token.purpose=v2_auth_issue.purpose AND used_at IS NULL;
 INSERT INTO adtis.v2_token(token_hash,user_id,purpose,expires_at) VALUES(digest,uid,purpose,now()+CASE WHEN purpose='challenge' THEN interval '5 minutes' ELSE interval '1 hour' END); RETURN true; END$$;
CREATE FUNCTION v2_auth_challenge(digest text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$DECLARE uid text; BEGIN
 UPDATE adtis.v2_token SET attempts=attempts+1 WHERE token_hash=digest AND purpose='challenge' AND used_at IS NULL AND expires_at>now() AND attempts<5 RETURNING user_id INTO uid;
 IF uid IS NULL THEN RETURN NULL; END IF; RETURN adtis.v2_auth_lookup(uid); END$$;
CREATE FUNCTION v2_auth_finish(uid text,expected text,digest text,ttl integer,challenge text DEFAULT NULL,step bigint DEFAULT NULL,recovery text DEFAULT NULL) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$DECLARE c adtis.v2_credential; actual text; BEGIN
 PERFORM 1 FROM adtis.v2_account WHERE user_id=uid AND active FOR UPDATE; IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO c FROM adtis.v2_credential WHERE user_id=uid FOR UPDATE;
 SELECT adtis.v2_auth_lookup(uid)->>'password_hash' INTO actual;
 IF actual IS NULL OR actual IS DISTINCT FROM expected THEN RETURN false; END IF;
 IF c.mfa_enabled THEN
  PERFORM 1 FROM adtis.v2_token WHERE token_hash=challenge AND user_id=uid AND purpose='challenge' AND used_at IS NULL AND expires_at>now() AND attempts<=5 FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF step IS NOT NULL AND step>c.last_step THEN UPDATE adtis.v2_credential SET last_step=step WHERE user_id=uid;
  ELSIF recovery IS NOT NULL AND c.recovery_hashes ? recovery THEN UPDATE adtis.v2_credential SET recovery_hashes=recovery_hashes-recovery WHERE user_id=uid;
  ELSE RETURN false; END IF;
  UPDATE adtis.v2_token SET used_at=now() WHERE token_hash=challenge;
 END IF;
 INSERT INTO adtis.v2_session VALUES(digest,uid,now()+make_interval(secs=>greatest(900,least(ttl,28800))),NULL); RETURN true;
END$$;
CREATE FUNCTION v2_auth_revoke(digest text) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$UPDATE adtis.v2_session SET revoked_at=now() WHERE token_hash=digest$$;
CREATE FUNCTION v2_auth_mfa(uid text,operation text,secret text DEFAULT NULL,step bigint DEFAULT NULL,recovery jsonb DEFAULT '[]') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$DECLARE c adtis.v2_credential;BEGIN
 PERFORM 1 FROM adtis.v2_account WHERE user_id=uid AND active FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 INSERT INTO adtis.v2_credential(user_id) VALUES(uid) ON CONFLICT DO NOTHING;
 SELECT * INTO c FROM adtis.v2_credential WHERE user_id=uid FOR UPDATE;
 IF operation='read' THEN RETURN to_jsonb(c)-'password_hash';
 ELSIF operation='enroll' AND NOT c.mfa_enabled THEN UPDATE adtis.v2_credential SET mfa_pending=secret WHERE user_id=uid;
 ELSIF operation='confirm' AND NOT c.mfa_enabled AND c.mfa_pending=secret AND step IS NOT NULL THEN UPDATE adtis.v2_credential SET mfa_secret=mfa_pending,mfa_pending=NULL,mfa_enabled=true,last_step=step,recovery_hashes=recovery WHERE user_id=uid;
 ELSIF operation='disable' AND c.mfa_enabled AND step>c.last_step THEN UPDATE adtis.v2_credential SET mfa_secret=NULL,mfa_pending=NULL,mfa_enabled=false,last_step=-1,recovery_hashes='[]' WHERE user_id=uid;
 ELSE RETURN NULL; END IF;
 IF operation IN ('confirm','disable') THEN UPDATE adtis.v2_session SET revoked_at=now() WHERE user_id=uid; UPDATE adtis.admin_session SET revoked_at=now() WHERE user_id=uid; UPDATE adtis.v2_token SET used_at=now() WHERE user_id=uid AND purpose='challenge' AND used_at IS NULL; END IF;
 RETURN '{"ok":true}'::jsonb; END$$;
CREATE FUNCTION v2_auth_reset(digest text,expected_purpose text,new_hash text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$DECLARE uid text; BEGIN
 IF expected_purpose NOT IN ('invitation','reset') THEN RETURN false; END IF;
 SELECT user_id INTO uid FROM adtis.v2_token WHERE token_hash=digest AND purpose=expected_purpose AND used_at IS NULL AND expires_at>now();
 IF uid IS NULL OR uid='lsnADMIN' OR adtis.v2_auth_actor(uid) IS NULL THEN RETURN false; END IF;
 PERFORM 1 FROM adtis.v2_account WHERE user_id=uid FOR UPDATE;
 UPDATE adtis.v2_token SET used_at=now() WHERE token_hash=digest AND purpose=expected_purpose AND used_at IS NULL AND expires_at>now();
 IF NOT FOUND OR adtis.v2_auth_actor(uid) IS NULL THEN RETURN false; END IF;
 UPDATE adtis.v2_token SET used_at=now() WHERE user_id=uid AND used_at IS NULL;
 INSERT INTO adtis.v2_credential(user_id,password_hash) VALUES(uid,new_hash) ON CONFLICT(user_id) DO UPDATE SET password_hash=new_hash;
 UPDATE adtis.v2_session SET revoked_at=now() WHERE user_id=uid; RETURN true; END$$;
CREATE FUNCTION v2_auth_legacy_session(uid text,digest text,expected_hash text,ttl_seconds integer) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$BEGIN
 IF NOT EXISTS(SELECT 1 FROM adtis.app_user u JOIN adtis.admin_credential c ON c.user_id=u.id WHERE u.id=uid AND uid='lsnADMIN' AND u.active AND u.role='ADMIN' AND c.password_hash=expected_hash) OR EXISTS(SELECT 1 FROM adtis.v2_credential WHERE user_id=uid AND mfa_enabled) THEN RETURN false; END IF;
 INSERT INTO adtis.admin_session(token_hash,user_id,expires_at) VALUES(digest,uid,now()+make_interval(secs=>greatest(900,least(ttl_seconds,28800))));RETURN true;END$$;
ALTER TABLE v2_account ENABLE ROW LEVEL SECURITY;
ALTER TABLE v2_membership ENABLE ROW LEVEL SECURITY;
ALTER TABLE v2_credential ENABLE ROW LEVEL SECURITY;
ALTER TABLE v2_session ENABLE ROW LEVEL SECURITY;
ALTER TABLE v2_token ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION v2_can_manage_account(uid text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$SELECT adtis.v2_is_super() OR (adtis.v2_has_permission('accounts.manage') AND EXISTS(SELECT 1 FROM adtis.v2_account WHERE user_id=uid AND access_role<>'SUPERADMIN') AND EXISTS(SELECT 1 FROM adtis.v2_membership WHERE user_id=uid) AND NOT EXISTS(SELECT 1 FROM adtis.v2_membership WHERE user_id=uid AND NOT adtis.v2_can_access_startup(startup_id,false)))$$;
CREATE POLICY v2_account_read ON v2_account FOR SELECT USING(user_id=actor_id() OR v2_can_manage_account(user_id));
CREATE POLICY v2_membership_read ON v2_membership FOR SELECT USING(user_id=actor_id() OR v2_can_manage_account(user_id));
REVOKE ALL ON v2_credential,v2_session,v2_token FROM PUBLIC,app_api,app_auth;
REVOKE ALL ON v2_account,v2_membership FROM PUBLIC,app_auth;
GRANT SELECT ON v2_account,v2_membership TO app_api;
CREATE FUNCTION v2_manage_account(uid text,data jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$DECLARE old adtis.v2_account; org text; own_perms jsonb;BEGIN
 IF NOT adtis.v2_has_permission('accounts.manage') THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('v2_account_management'));
 SELECT * INTO old FROM adtis.v2_account WHERE user_id=uid FOR UPDATE;
 IF uid='lsnADMIN' THEN RAISE EXCEPTION 'Protected account' USING ERRCODE='42501'; END IF;
 IF old.access_role='SUPERADMIN' AND old.active AND (data->>'accessRole'<>'SUPERADMIN' OR NOT coalesce((data->>'active')::boolean,true)) AND NOT EXISTS(SELECT 1 FROM adtis.v2_account a JOIN adtis.app_user u ON u.id=a.user_id WHERE a.user_id<>uid AND a.active AND u.active AND a.access_role='SUPERADMIN') THEN RAISE EXCEPTION 'Last superadmin is protected' USING ERRCODE='42501'; END IF;
 IF NOT adtis.v2_is_super() THEN
  SELECT permissions INTO own_perms FROM adtis.v2_account WHERE user_id=adtis.actor_id();
  IF uid=adtis.actor_id() OR old.access_role='SUPERADMIN' OR data->>'accessRole'='SUPERADMIN' OR jsonb_array_length(data->'organizationIds')=0 OR NOT (coalesce(own_perms,'[]') @> data->'permissions') OR (old.user_id IS NOT NULL AND NOT adtis.v2_can_manage_account(uid)) OR EXISTS(SELECT 1 FROM jsonb_array_elements_text(data->'organizationIds') x WHERE NOT adtis.v2_can_access_startup(x::uuid,false)) THEN RAISE EXCEPTION 'Forbidden delegation' USING ERRCODE='42501'; END IF;
 END IF;
 IF old.user_id IS NULL THEN
 INSERT INTO adtis.app_user(id,name,role,active) VALUES(uid,data->>'name',CASE WHEN data->>'accessRole'='SUPERADMIN' THEN 'ADMIN' WHEN data->>'accessRole' IN ('ADMIN','ANALYST') THEN 'ANALISTA' ELSE 'USUARIO' END,coalesce((data->>'active')::boolean,true));
 INSERT INTO adtis.v2_account(user_id,access_role,permissions,email,active) VALUES(uid,data->>'accessRole',data->'permissions',coalesce(data->>'email',''),coalesce((data->>'active')::boolean,true));
 ELSE
 UPDATE adtis.v2_account SET access_role=data->>'accessRole',permissions=data->'permissions',active=coalesce((data->>'active')::boolean,active),email=coalesce(data->>'email',email) WHERE user_id=uid;
 UPDATE adtis.app_user SET name=coalesce(data->>'name',name),role=CASE WHEN data->>'accessRole'='SUPERADMIN' THEN 'ADMIN' WHEN data->>'accessRole' IN ('ADMIN','ANALYST') THEN 'ANALISTA' ELSE 'USUARIO' END,active=coalesce((data->>'active')::boolean,active) WHERE id=uid;
 UPDATE adtis.v2_session SET revoked_at=now() WHERE user_id=uid;
 UPDATE adtis.v2_token SET used_at=now() WHERE user_id=uid AND used_at IS NULL;
 END IF;
 DELETE FROM adtis.v2_membership WHERE user_id=uid;
 FOR org IN SELECT jsonb_array_elements_text(data->'organizationIds') LOOP INSERT INTO adtis.v2_membership VALUES(uid,org::uuid,(data->'permissions' ?| ARRAY['accounts.manage','questionnaires.manage','submissions.review','portal.write','questionnaires.submit'])); END LOOP;
 RETURN jsonb_build_object('id',uid,'accessRole',data->>'accessRole');END$$;
REVOKE ALL ON FUNCTION v2_manage_account(text,jsonb) FROM PUBLIC,app_auth;
GRANT EXECUTE ON FUNCTION v2_manage_account(text,jsonb) TO app_api;
DO $$DECLARE f record;BEGIN FOR f IN SELECT p.oid::regprocedure sig FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='adtis' AND p.proname LIKE 'v2_auth_%' LOOP EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC,app_api,app_auth',f.sig);EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO app_auth',f.sig); END LOOP;END$$;
GRANT EXECUTE ON FUNCTION v2_is_super(),v2_has_permission(text),v2_can_access_startup(uuid,boolean),v2_can_manage_account(text) TO app_api;
INSERT INTO schema_migration(version) VALUES('014_v2_identity');
