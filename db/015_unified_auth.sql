-- Compatible source of credentials and sessions; no credential is rewritten on migration.
SET search_path=pg_catalog;
CREATE TABLE identity.access_token(digest text PRIMARY KEY CHECK(digest ~ '^[a-f0-9]{64}$'),purpose text NOT NULL CHECK(purpose IN ('INVITE','RECOVERY')),login text NOT NULL,user_id text REFERENCES adtis.app_user(id),issued_by text REFERENCES adtis.app_user(id),parent_id uuid REFERENCES identity.assignment(id),template jsonb NOT NULL DEFAULT '{}',expires_at timestamptz NOT NULL,consumed_at timestamptz,revoked_at timestamptz,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE identity.delivery_secret(digest text PRIMARY KEY REFERENCES identity.access_token(digest),ciphertext text NOT NULL,key_id text NOT NULL,delivered_at timestamptz,attempts integer NOT NULL DEFAULT 0);
CREATE TABLE identity.security_event(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,actor_id text,action text NOT NULL,target text NOT NULL,request_id uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
CREATE FUNCTION identity.security_event(action_name text,target_name text,request uuid) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 INSERT INTO identity.security_event(actor_id,action,target,request_id) VALUES(identity.actor(),action_name,left(target_name,200),request)
$$;
CREATE OR REPLACE FUNCTION adtis.auth_credential(login text) RETURNS TABLE(id text,name text,role text,password_hash text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT u.id,u.name,u.role,c.password_hash FROM adtis.app_user u JOIN adtis.admin_credential c ON c.user_id=u.id LEFT JOIN identity.principal p ON p.user_id=u.id
 WHERE identity.is_active(u.id) AND ((u.id='lsnADMIN' AND $1='lsnADMIN' AND u.role='ADMIN') OR (u.id<>'lsnADMIN' AND p.login=lower(trim($1)) AND (SELECT mode FROM identity.authorization_mode WHERE singleton)='ENFORCED_V2'))
$$;
CREATE OR REPLACE FUNCTION adtis.auth_create_session(uid text,digest text,expected_hash text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 PERFORM pg_advisory_xact_lock_shared(hashtext('adtis:authorization'));
 IF NOT identity.is_active(uid) OR NOT EXISTS(SELECT 1 FROM adtis.admin_credential c WHERE c.user_id=uid AND c.password_hash=expected_hash) OR (uid<>'lsnADMIN' AND (SELECT mode FROM identity.authorization_mode WHERE singleton)<>'ENFORCED_V2') THEN RETURN false; END IF;
 INSERT INTO adtis.admin_session(token_hash,user_id,expires_at) VALUES(digest,uid,now()+interval '15 minutes');
 INSERT INTO identity.session_security(token_hash,active_context) VALUES(digest,CASE WHEN uid='lsnADMIN' THEN 'INTERNAL' ELSE 'NONE' END);
 RETURN true;
END $$;
CREATE OR REPLACE FUNCTION adtis.auth_session(digest text) RETURNS TABLE(id text,name text,role text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT u.id,u.name,u.role FROM adtis.admin_session s JOIN adtis.app_user u ON u.id=s.user_id WHERE s.token_hash=digest AND s.revoked_at IS NULL AND s.expires_at>now() AND identity.is_active(u.id) AND (u.id='lsnADMIN' OR (SELECT mode FROM identity.authorization_mode WHERE singleton)='ENFORCED_V2')
$$;
CREATE OR REPLACE FUNCTION adtis.auth_revoke_session(digest text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));
 UPDATE adtis.admin_session SET revoked_at=now() WHERE token_hash=digest AND revoked_at IS NULL;
END $$;
CREATE FUNCTION adtis.auth_confirm_recent_session(digest text,expected_hash text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE uid text;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));
 SELECT s.user_id INTO uid FROM adtis.admin_session s JOIN adtis.admin_credential c ON c.user_id=s.user_id WHERE s.token_hash=digest AND s.revoked_at IS NULL AND s.expires_at>now() AND c.password_hash=expected_hash AND identity.is_active(s.user_id);
 IF uid IS NULL THEN RETURN false; END IF;
 INSERT INTO identity.session_security(token_hash,recent_auth_at,active_context) VALUES(digest,now(),CASE WHEN uid='lsnADMIN' THEN 'INTERNAL' ELSE 'NONE' END) ON CONFLICT(token_hash) DO UPDATE SET recent_auth_at=now() WHERE identity.session_security.factor_level=1;
 RETURN FOUND;
END $$;
CREATE FUNCTION adtis.auth_login_gate(alias text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT NOT EXISTS(SELECT 1 FROM identity.login_throttle WHERE login=lower(trim(alias)) AND blocked_until>now())
$$;
CREATE FUNCTION adtis.auth_record_login_result(alias text,success boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 INSERT INTO identity.login_throttle(login,failures) VALUES(lower(trim(alias)),CASE WHEN success THEN 0 ELSE 1 END) ON CONFLICT(login) DO UPDATE SET failures=CASE WHEN success THEN 0 WHEN identity.login_throttle.window_at<now()-interval '15 minutes' THEN 1 ELSE identity.login_throttle.failures+1 END,window_at=CASE WHEN success OR identity.login_throttle.window_at<now()-interval '15 minutes' THEN now() ELSE identity.login_throttle.window_at END,blocked_until=CASE WHEN success THEN NULL WHEN identity.login_throttle.window_at>=now()-interval '15 minutes' AND identity.login_throttle.failures>=4 THEN now()+interval '15 minutes' ELSE NULL END;
END $$;
CREATE FUNCTION identity.snapshot() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE uid text; result jsonb;
BEGIN
 uid:=identity.actor(); IF uid IS NULL THEN RAISE EXCEPTION 'SESSION_REQUIRED' USING ERRCODE='28000'; END IF;
 SELECT jsonb_build_object('login',coalesce((SELECT login FROM identity.principal WHERE user_id=uid),uid),'assignments',coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'role',a.role,'actions',a.actions,'context',a.context,'startupId',a.startup_id,'expiresAt',a.expires_at)) FROM identity.effective_assignments(uid) a),'[]'::jsonb),'state','ACTIVE','activeContext',jsonb_build_object('type',identity.context(),'startupId',ss.context_startup_id),'authorizationVersion',(SELECT revision FROM identity.authorization_revision WHERE singleton),'membershipActive',CASE WHEN ss.active_context='ENTERPRISE' THEN EXISTS(SELECT 1 FROM identity.membership m WHERE m.user_id=uid AND m.startup_id=ss.context_startup_id AND m.active) ELSE true END,'expiresAt',s.expires_at,'recentAuthUntil',coalesce(ss.recent_auth_at,s.created_at)+interval '5 minutes','contexts',coalesce((SELECT jsonb_agg(DISTINCT jsonb_build_object('type',a.context,'startupId',a.startup_id)) FROM identity.effective_assignments(uid) a WHERE a.context='INTERNAL' OR EXISTS(SELECT 1 FROM identity.membership m WHERE m.user_id=uid AND m.startup_id=a.startup_id AND m.active)),'[]'::jsonb),'capabilities',coalesce((SELECT jsonb_agg(DISTINCT jsonb_build_object('action',p.action,'context',a.context,'scope',jsonb_build_object('type',a.scope_type,'id',a.startup_id))) FROM identity.effective_assignments(uid) a CROSS JOIN LATERAL unnest(a.actions) p(action) WHERE identity.can(p.action,a.startup_id)),'[]'::jsonb)) INTO result FROM adtis.admin_session s LEFT JOIN identity.session_security ss ON ss.token_hash=s.token_hash WHERE s.token_hash=nullif(current_setting('adtis.session_hash',true),'') AND s.user_id=uid AND s.revoked_at IS NULL AND s.expires_at>now();
 IF result IS NULL THEN RAISE EXCEPTION 'SESSION_REQUIRED' USING ERRCODE='28000'; END IF;
 RETURN result;
END $$;
CREATE FUNCTION identity.select_context(ctx text,target uuid,request uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF identity.actor() IS NULL THEN RAISE EXCEPTION 'SESSION_REQUIRED' USING ERRCODE='28000'; END IF;
 IF ctx NOT IN ('INTERNAL','ENTERPRISE') OR NOT EXISTS(SELECT 1 FROM identity.effective_assignments(identity.actor()) a WHERE a.context=ctx AND (ctx='INTERNAL' OR (a.startup_id=target AND EXISTS(SELECT 1 FROM identity.membership m WHERE m.user_id=identity.actor() AND m.startup_id=target AND m.active)))) THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 INSERT INTO identity.session_security(token_hash,active_context,context_startup_id,recent_auth_at) SELECT s.token_hash,ctx,CASE WHEN ctx='ENTERPRISE' THEN target END,s.created_at FROM adtis.admin_session s WHERE s.token_hash=current_setting('adtis.session_hash',true) ON CONFLICT(token_hash) DO UPDATE SET active_context=excluded.active_context,context_startup_id=excluded.context_startup_id;
 PERFORM identity.security_event('CONTEXT_SELECTED',coalesce(target::text,ctx),request);
 RETURN identity.snapshot();
END $$;
CREATE FUNCTION identity.set_state(uid text,next_state text,expected_revision bigint,reason text,request uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE current_revision bigint;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));
 PERFORM identity.require_permission('account.status');
 IF uid='lsnADMIN' OR next_state NOT IN ('ACTIVE','SUSPENDED','DISABLED') OR length(trim(reason)) NOT BETWEEN 8 AND 500 THEN RAISE EXCEPTION 'PROTECTED_ACCOUNT_OR_INVALID_STATE' USING ERRCODE='42501'; END IF;
 IF EXISTS(SELECT 1 FROM identity.effective_assignments(uid) WHERE role='SUPERADMIN') AND NOT identity.can('superadmin.manage') THEN RAISE EXCEPTION 'PROTECTED_ACCOUNT' USING ERRCODE='42501'; END IF;
 IF next_state<>'ACTIVE' AND EXISTS(SELECT 1 FROM identity.effective_assignments(uid) WHERE role='SUPERADMIN') AND NOT EXISTS(SELECT 1 FROM identity.assignment a WHERE a.role='SUPERADMIN' AND a.user_id<>uid AND a.revoked_at IS NULL AND a.expires_at>now() AND identity.is_active(a.user_id)) THEN RAISE EXCEPTION 'LAST_SUPERADMIN' USING ERRCODE='42501'; END IF;
 SELECT coalesce((SELECT revision FROM identity.account_state WHERE user_id=uid),1) INTO current_revision;
 IF current_revision<>expected_revision THEN RAISE EXCEPTION 'STALE_REVISION' USING ERRCODE='23514'; END IF;
 UPDATE adtis.app_user SET active=(next_state='ACTIVE') WHERE id=uid;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002'; END IF;
 INSERT INTO identity.account_state(user_id,state,reason,revision) VALUES(uid,next_state,reason,current_revision+1) ON CONFLICT(user_id) DO UPDATE SET state=excluded.state,reason=excluded.reason,revision=excluded.revision,changed_at=now();
 UPDATE adtis.admin_session SET revoked_at=now() WHERE user_id=uid AND revoked_at IS NULL;
 UPDATE identity.access_token SET revoked_at=now() WHERE user_id=uid AND consumed_at IS NULL;
 UPDATE identity.authorization_revision SET revision=revision+1 WHERE singleton;
 PERFORM identity.security_event('ACCOUNT_STATE_CHANGED',uid,request);
END $$;
CREATE FUNCTION identity.grant_role(uid text,new_role text,new_actions text[],ctx text,target uuid,parent uuid,expires timestamptz,request uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE p identity.assignment; result uuid; is_sa boolean; depth integer;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));
 is_sa:=identity.can('superadmin.manage');
 PERFORM identity.require_permission('role.grant',target);
 IF uid='lsnADMIN' OR expires<=now() OR cardinality(new_actions)=0 OR new_role NOT IN ('SUPERADMIN','ADMIN_DELEGADO','ANALISTA','GESTOR_STARTUP','COLABORADOR') OR ctx NOT IN ('INTERNAL','ENTERPRISE') THEN RAISE EXCEPTION 'INVALID_GRANT' USING ERRCODE='42501'; END IF;
 IF new_role='SUPERADMIN' THEN
  IF NOT is_sa OR target IS NOT NULL OR ctx<>'INTERNAL' THEN RAISE EXCEPTION 'PROTECTED_ROLE' USING ERRCODE='42501'; END IF;
  new_actions:=ARRAY(SELECT action FROM identity.permission); parent:=NULL;
 ELSE
  SELECT * INTO p FROM identity.effective_assignments(identity.actor()) WHERE id=parent;
  IF NOT FOUND OR NOT new_actions<@p.actions OR expires>p.expires_at OR (p.scope_type<>'GLOBAL' AND p.startup_id IS DISTINCT FROM target) OR (p.context<>ctx AND p.role<>'SUPERADMIN') OR p.role='COLABORADOR' OR (p.role='GESTOR_STARTUP' AND new_role<>'COLABORADOR') THEN RAISE EXCEPTION 'GRANT_EXCEEDS_AUTHORITY' USING ERRCODE='42501'; END IF;
  IF EXISTS(SELECT 1 FROM unnest(new_actions) a LEFT JOIN identity.permission c ON c.action=a WHERE c.action IS NULL OR NOT c.delegable OR c.context<>ctx OR (c.global_only AND target IS NOT NULL)) THEN RAISE EXCEPTION 'INVALID_CAPABILITY' USING ERRCODE='42501'; END IF;
  WITH RECURSIVE ancestors AS (SELECT id,parent_id,1 d FROM identity.assignment WHERE id=parent UNION ALL SELECT a.id,a.parent_id,x.d+1 FROM identity.assignment a JOIN ancestors x ON a.id=x.parent_id WHERE x.d<9) SELECT max(d) INTO depth FROM ancestors;
  IF depth>=8 THEN RAISE EXCEPTION 'MAX_DELEGATION_DEPTH' USING ERRCODE='42501'; END IF;
 END IF;
 IF (ctx='ENTERPRISE') IS DISTINCT FROM (new_role IN ('GESTOR_STARTUP','COLABORADOR')) OR (ctx='ENTERPRISE' AND NOT EXISTS(SELECT 1 FROM identity.membership WHERE user_id=uid AND startup_id=target AND active)) THEN RAISE EXCEPTION 'MEMBERSHIP_REQUIRED' USING ERRCODE='42501'; END IF;
 INSERT INTO identity.assignment(user_id,role,actions,context,scope_type,startup_id,scope_reference,parent_id,issued_by,expires_at) VALUES(uid,new_role,new_actions,ctx,CASE WHEN target IS NULL THEN 'GLOBAL' ELSE 'STARTUP' END,target,target,parent,identity.actor(),expires) RETURNING id INTO result;
 IF left(uid,2)='u_' THEN
  UPDATE adtis.app_user SET role=CASE WHEN new_role='SUPERADMIN' THEN 'ADMIN' WHEN new_role='ANALISTA' OR role='ANALISTA' THEN 'ANALISTA' ELSE role END WHERE id=uid;
 END IF;
 UPDATE identity.authorization_revision SET revision=revision+1 WHERE singleton;
 PERFORM identity.security_event('ROLE_GRANTED',result::text,request);
 RETURN result;
END $$;
CREATE FUNCTION identity.revoke_assignment(target uuid,request uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE a identity.assignment;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));
 SELECT * INTO a FROM identity.assignment WHERE id=target FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002'; END IF;
 PERFORM identity.require_permission('role.revoke',a.startup_id);
 IF a.user_id='lsnADMIN' OR (a.role='SUPERADMIN' AND (NOT identity.can('superadmin.manage') OR NOT EXISTS(SELECT 1 FROM identity.effective_assignments('lsnADMIN')))) THEN RAISE EXCEPTION 'PROTECTED_SUPERADMIN' USING ERRCODE='42501'; END IF;
 IF NOT identity.can('superadmin.manage') AND (a.issued_by<>identity.actor() OR NOT EXISTS(SELECT 1 FROM identity.effective_assignments(identity.actor()) p WHERE p.id=a.parent_id)) THEN RAISE EXCEPTION 'GRANT_EXCEEDS_AUTHORITY' USING ERRCODE='42501'; END IF;
 UPDATE identity.assignment SET revoked_at=now() WHERE id=target AND revoked_at IS NULL;
 UPDATE identity.authorization_revision SET revision=revision+1 WHERE singleton;
 PERFORM identity.security_event('ROLE_REVOKED',target::text,request);
END $$;
CREATE FUNCTION identity.accounts(max_rows integer DEFAULT 100) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 PERFORM identity.require_permission('account.read');
 IF max_rows NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'INVALID_LIMIT' USING ERRCODE='22023'; END IF;
 RETURN coalesce((SELECT jsonb_agg(row_to_json(x)) FROM (SELECT u.id,u.name,u.role,u.active,p.login,coalesce(s.state,CASE WHEN u.active THEN 'ACTIVE' ELSE 'DISABLED' END) state,coalesce(s.revision,1) revision FROM adtis.app_user u LEFT JOIN identity.principal p ON p.user_id=u.id LEFT JOIN identity.account_state s ON s.user_id=u.id ORDER BY u.id LIMIT max_rows) x),'[]'::jsonb);
END $$;
-- Included by 015 before its final privilege closure. Not an independent migration.
CREATE FUNCTION identity.issue_access(purpose_name text,login_name text,digest_value text,ciphertext_value text,key_name text,template_value jsonb,parent uuid,request uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE p identity.assignment; uid text; ctx text; target uuid; actions text[]; proposed_role text;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));
 login_name:=lower(trim(login_name));
 IF login_name !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' OR length(login_name)>100 OR digest_value !~ '^[a-f0-9]{64}$' OR length(ciphertext_value)>1000 THEN RAISE EXCEPTION 'INVALID_ACCESS_REQUEST' USING ERRCODE='22023'; END IF;
 SELECT user_id INTO uid FROM identity.principal WHERE login=login_name;
 IF purpose_name='RECOVERY' THEN
  IF uid IS NULL OR uid='lsnADMIN' OR NOT identity.is_active(uid) OR (SELECT count(*) FROM identity.access_token WHERE login=login_name AND purpose='RECOVERY' AND created_at>now()-interval '15 minutes')>=5 THEN RETURN; END IF;
 ELSE
  IF purpose_name<>'INVITE' OR uid='lsnADMIN' THEN RAISE EXCEPTION 'PROTECTED_ACCOUNT' USING ERRCODE='42501'; END IF;
  proposed_role:=template_value->>'role';ctx:=template_value->>'context';target:=nullif(template_value->>'startupId','')::uuid;
  SELECT array_agg(value) INTO actions FROM jsonb_array_elements_text(template_value->'actions');
  IF ctx='ENTERPRISE' AND identity.context()='ENTERPRISE' THEN
   PERFORM identity.require_permission('enterprise.collaborator.manage',target);
   IF proposed_role<>'COLABORADOR' THEN RAISE EXCEPTION 'GRANT_EXCEEDS_AUTHORITY' USING ERRCODE='42501'; END IF;
  ELSE
   PERFORM identity.require_permission('invitation.create',target);PERFORM identity.require_permission('role.grant',target);
   IF ctx='ENTERPRISE' THEN PERFORM identity.require_permission('membership.manage',target); END IF;
  END IF;
  SELECT * INTO p FROM identity.effective_assignments(identity.actor()) WHERE id=parent;
  IF NOT FOUND OR actions IS NULL OR cardinality(actions)=0 OR NOT actions<@p.actions OR p.expires_at<now()+interval '48 hours' OR (p.context<>ctx AND p.role<>'SUPERADMIN') OR (p.scope_type<>'GLOBAL' AND p.startup_id IS DISTINCT FROM target) OR p.role='COLABORADOR' OR (p.role='GESTOR_STARTUP' AND proposed_role<>'COLABORADOR') THEN RAISE EXCEPTION 'GRANT_EXCEEDS_AUTHORITY' USING ERRCODE='42501'; END IF;
  IF proposed_role NOT IN ('SUPERADMIN','ADMIN_DELEGADO','ANALISTA','GESTOR_STARTUP','COLABORADOR') OR (ctx='ENTERPRISE') IS DISTINCT FROM (proposed_role IN ('GESTOR_STARTUP','COLABORADOR')) OR (ctx='ENTERPRISE' AND target IS NULL) OR EXISTS(SELECT 1 FROM unnest(actions) a LEFT JOIN identity.permission c ON c.action=a WHERE c.action IS NULL OR NOT c.delegable OR c.context<>ctx OR (c.global_only AND target IS NOT NULL)) THEN RAISE EXCEPTION 'INVALID_CAPABILITY' USING ERRCODE='42501'; END IF;
  IF proposed_role='SUPERADMIN' THEN RAISE EXCEPTION 'USE_EXPLICIT_SUPERADMIN_GRANT_AFTER_ACCEPTANCE' USING ERRCODE='42501'; END IF;
  IF uid IS NOT NULL AND NOT identity.is_active(uid) THEN RAISE EXCEPTION 'ACCOUNT_NOT_ACTIVE' USING ERRCODE='42501'; END IF;
 END IF;
 UPDATE identity.access_token SET revoked_at=now() WHERE login=login_name AND purpose=purpose_name AND consumed_at IS NULL AND revoked_at IS NULL;
 DELETE FROM identity.delivery_secret WHERE digest IN (SELECT digest FROM identity.access_token WHERE revoked_at IS NOT NULL OR expires_at<=now());
 INSERT INTO identity.access_token(digest,purpose,login,user_id,issued_by,parent_id,template,expires_at) VALUES(digest_value,purpose_name,login_name,uid,CASE WHEN purpose_name='INVITE' THEN identity.actor() END,parent,template_value,now()+CASE WHEN purpose_name='INVITE' THEN interval '48 hours' ELSE interval '15 minutes' END);
 INSERT INTO identity.delivery_secret(digest,ciphertext,key_id) VALUES(digest_value,ciphertext_value,key_name);
 PERFORM identity.security_event(CASE WHEN purpose_name='INVITE' THEN 'INVITATION_CREATED' ELSE 'RECOVERY_REQUESTED' END,coalesce(uid,'new-account'),request);
END $$;
CREATE FUNCTION identity.access_info(digest_value text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t identity.access_token;
BEGIN
 SELECT * INTO t FROM identity.access_token WHERE digest=digest_value;
 IF NOT FOUND OR t.revoked_at IS NOT NULL OR t.expires_at<=now() THEN RAISE EXCEPTION 'INVALID_TOKEN' USING ERRCODE='22023'; END IF;
 IF t.consumed_at IS NOT NULL THEN RAISE EXCEPTION 'TOKEN_USED' USING ERRCODE='23514'; END IF;
 RETURN jsonb_build_object('purpose',t.purpose,'login',t.login,'existingCredential',EXISTS(SELECT 1 FROM adtis.admin_credential WHERE user_id=coalesce(t.user_id,(SELECT user_id FROM identity.principal WHERE login=t.login))));
END $$;
CREATE FUNCTION identity.accept_access(digest_value text,new_hash text,expected_hash text,display_name text,request uuid) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t identity.access_token; uid text; p identity.assignment; actions text[]; ctx text; target uuid; proposed_role text; depth integer;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));
 SELECT * INTO t FROM identity.access_token WHERE digest=digest_value FOR UPDATE;
 IF NOT FOUND OR t.revoked_at IS NOT NULL OR t.expires_at<=now() THEN RAISE EXCEPTION 'INVALID_TOKEN' USING ERRCODE='22023'; END IF;
 IF t.consumed_at IS NOT NULL THEN RAISE EXCEPTION 'TOKEN_USED' USING ERRCODE='23514'; END IF;
 uid:=coalesce(t.user_id,(SELECT user_id FROM identity.principal WHERE login=t.login));
 IF uid='lsnADMIN' OR (uid IS NOT NULL AND NOT identity.is_active(uid)) THEN RAISE EXCEPTION 'PROTECTED_OR_INACTIVE_ACCOUNT' USING ERRCODE='42501'; END IF;
 IF t.purpose='RECOVERY' THEN
  IF new_hash !~ '^scrypt[$]16384[$]8[$]1[$][a-f0-9]{64}[$][a-f0-9]{128}$' OR uid IS NULL THEN RAISE EXCEPTION 'INVALID_PASSWORD' USING ERRCODE='22023'; END IF;
  UPDATE adtis.admin_credential SET password_hash=new_hash,updated_at=now() WHERE user_id=uid;
  IF NOT FOUND THEN RAISE EXCEPTION 'INVALID_TOKEN' USING ERRCODE='22023'; END IF;
 ELSE
  SELECT * INTO p FROM identity.effective_assignments(t.issued_by) WHERE id=t.parent_id;
  SELECT array_agg(value) INTO actions FROM jsonb_array_elements_text(t.template->'actions');
  IF p.id IS NULL OR NOT actions<@p.actions OR NOT identity.is_active(t.issued_by) THEN RAISE EXCEPTION 'INVITATION_AUTHORITY_REVOKED' USING ERRCODE='42501'; END IF;
  WITH RECURSIVE ancestors AS (SELECT id,parent_id,1 d FROM identity.assignment WHERE id=p.id UNION ALL SELECT a.id,a.parent_id,x.d+1 FROM identity.assignment a JOIN ancestors x ON a.id=x.parent_id WHERE x.d<9) SELECT max(d) INTO depth FROM ancestors;
  IF depth>=8 THEN RAISE EXCEPTION 'MAX_DELEGATION_DEPTH' USING ERRCODE='42501'; END IF;
  ctx:=t.template->>'context';target:=nullif(t.template->>'startupId','')::uuid;proposed_role:=t.template->>'role';
  -- Recheck the grantor's current management authority, beyond possession of the delegated actions.
  IF NOT EXISTS(SELECT 1 FROM identity.effective_assignments(t.issued_by) a WHERE a.context=p.context AND (a.scope_type='GLOBAL' OR a.startup_id=target) AND (CASE WHEN p.role='GESTOR_STARTUP' THEN 'enterprise.collaborator.manage' ELSE 'invitation.create' END)=ANY(a.actions)) THEN RAISE EXCEPTION 'INVITATION_AUTHORITY_REVOKED' USING ERRCODE='42501'; END IF;
  IF uid IS NULL THEN
   IF new_hash !~ '^scrypt[$]16384[$]8[$]1[$][a-f0-9]{64}[$][a-f0-9]{128}$' OR length(trim(display_name)) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'INVALID_PASSWORD_OR_NAME' USING ERRCODE='22023'; END IF;
   uid:='u_'||gen_random_uuid()::text;
   INSERT INTO adtis.app_user(id,name,role,active) VALUES(uid,display_name,CASE WHEN proposed_role='ANALISTA' THEN 'ANALISTA' ELSE 'USUARIO' END,true);
   INSERT INTO identity.principal(user_id,login) VALUES(uid,t.login);
   INSERT INTO identity.account_state(user_id,state) VALUES(uid,'ACTIVE');
   INSERT INTO adtis.admin_credential(user_id,password_hash) VALUES(uid,new_hash);
  ELSE
   IF NOT EXISTS(SELECT 1 FROM adtis.admin_credential WHERE user_id=uid AND password_hash=expected_hash) THEN RAISE EXCEPTION 'LOGIN_ACCEPTANCE_REQUIRED' USING ERRCODE='42501'; END IF;
  END IF;
  IF ctx='ENTERPRISE' THEN
   IF NOT EXISTS(SELECT 1 FROM adtis.startup WHERE id=target AND archived_at IS NULL) THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002'; END IF;
   INSERT INTO identity.membership(user_id,startup_id,reference) VALUES(uid,target,target) ON CONFLICT(user_id,reference) DO UPDATE SET active=true,startup_id=excluded.startup_id;
  END IF;
  INSERT INTO identity.assignment(user_id,role,actions,context,scope_type,startup_id,scope_reference,parent_id,issued_by,expires_at) VALUES(uid,proposed_role,actions,ctx,CASE WHEN target IS NULL THEN 'GLOBAL' ELSE 'STARTUP' END,target,target,p.id,t.issued_by,p.expires_at);
 END IF;
 UPDATE identity.access_token SET consumed_at=now() WHERE digest=digest_value;
 UPDATE identity.access_token SET revoked_at=now() WHERE user_id=uid AND digest<>digest_value AND purpose='RECOVERY' AND consumed_at IS NULL;
 UPDATE adtis.admin_session SET revoked_at=now() WHERE user_id=uid AND revoked_at IS NULL;
 DELETE FROM identity.delivery_secret WHERE digest=digest_value;
 UPDATE identity.authorization_revision SET revision=revision+1 WHERE singleton;
 INSERT INTO identity.security_event(actor_id,action,target,request_id) VALUES(uid,CASE WHEN t.purpose='INVITE' THEN 'INVITATION_ACCEPTED' ELSE 'RECOVERY_COMPLETED' END,uid,request);
 RETURN uid;
END $$;

DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['access_token','delivery_secret','security_event'] LOOP
 EXECUTE format('ALTER TABLE identity.%I ENABLE ROW LEVEL SECURITY',t); EXECUTE format('ALTER TABLE identity.%I FORCE ROW LEVEL SECURITY',t); EXECUTE format('CREATE POLICY owner_only ON identity.%I TO app_migrator USING(true) WITH CHECK(true)',t);
 END LOOP;
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA identity FROM PUBLIC,app_api,app_auth;
REVOKE ALL ON ALL TABLES IN SCHEMA identity FROM PUBLIC,app_api,app_auth;
INSERT INTO adtis.schema_migration(version) VALUES('015_unified_auth');
