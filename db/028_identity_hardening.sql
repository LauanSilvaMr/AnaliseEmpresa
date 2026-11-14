SET search_path=pg_catalog;
CREATE TABLE identity.auth_requirement(user_id text PRIMARY KEY REFERENCES adtis.app_user(id),mfa_required boolean NOT NULL DEFAULT false);
ALTER TABLE identity.auth_requirement ENABLE ROW LEVEL SECURITY;ALTER TABLE identity.auth_requirement FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_only ON identity.auth_requirement TO app_migrator USING(true) WITH CHECK(true);
-- No MFA enrollment/verification provider is shipped. An externally enabled requirement fails closed.
DO $$ DECLARE definition text;BEGIN
 SELECT pg_get_functiondef('adtis.auth_credential(text)'::regprocedure) INTO definition;
 definition:=replace(definition,'WHERE identity.is_active(u.id) AND','WHERE NOT EXISTS(SELECT 1 FROM identity.auth_requirement r WHERE r.user_id=u.id AND r.mfa_required) AND identity.is_active(u.id) AND');EXECUTE definition;
 SELECT pg_get_functiondef('adtis.auth_confirm_recent_session(text,text)'::regprocedure) INTO definition;
 definition:=replace(definition,'IF uid IS NULL THEN RETURN false; END IF;','IF uid IS NULL OR EXISTS(SELECT 1 FROM identity.auth_requirement WHERE user_id=uid AND mfa_required) THEN RETURN false; END IF;');EXECUTE definition;
 SELECT pg_get_functiondef('identity.recent()'::regprocedure) INTO definition;
 definition:=replace(definition,'SELECT (','SELECT NOT EXISTS(SELECT 1 FROM identity.auth_requirement WHERE user_id=identity.actor() AND mfa_required) AND (');
 -- Wrap the existing OR expression explicitly before combining the account requirement.
 definition:=replace(definition,'SELECT NOT EXISTS(SELECT 1 FROM identity.auth_requirement WHERE user_id=identity.actor() AND mfa_required) AND ((SELECT mode', 'SELECT ((SELECT mode');
 -- Replace body directly below; no implicit OR precedence.
END $$;
CREATE OR REPLACE FUNCTION identity.recent() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT NOT EXISTS(SELECT 1 FROM identity.auth_requirement WHERE user_id=identity.actor() AND mfa_required) AND (
 ((SELECT mode FROM identity.authorization_mode WHERE singleton)='LEGACY_ADMIN_ONLY' AND identity.actor()='lsnADMIN') OR EXISTS(
 SELECT 1 FROM adtis.admin_session s LEFT JOIN identity.session_security ss ON ss.token_hash=s.token_hash WHERE s.token_hash=nullif(current_setting('adtis.session_hash',true),'') AND s.user_id=identity.actor() AND s.revoked_at IS NULL AND s.expires_at>clock_timestamp() AND coalesce(ss.recent_auth_at,s.created_at)>=clock_timestamp()-interval '5 minutes' AND coalesce(ss.factor_level,1)=1))
$$;
CREATE OR REPLACE FUNCTION adtis.auth_session(digest text) RETURNS TABLE(id text,name text,role text) LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE inconsistent text;
BEGIN
 SELECT u.id INTO inconsistent FROM adtis.admin_session s JOIN adtis.app_user u ON u.id=s.user_id JOIN identity.account_state a ON a.user_id=u.id WHERE s.token_hash=digest AND s.revoked_at IS NULL AND s.expires_at>clock_timestamp() AND u.active IS DISTINCT FROM (a.state='ACTIVE');
 IF inconsistent IS NOT NULL AND NOT EXISTS(SELECT 1 FROM identity.security_event WHERE action='ACCOUNT_STATE_INCONSISTENT' AND target=inconsistent AND created_at>now()-interval '1 minute') THEN
  INSERT INTO identity.security_event(action,target,request_id) VALUES('ACCOUNT_STATE_INCONSISTENT',inconsistent,gen_random_uuid());
 END IF;
 RETURN QUERY SELECT u.id,u.name,CASE WHEN u.id='lsnADMIN' OR left(u.id,2)='u_' THEN identity.projected_role(u.id) ELSE u.role END FROM adtis.admin_session s JOIN adtis.app_user u ON u.id=s.user_id WHERE s.token_hash=digest AND s.revoked_at IS NULL AND s.expires_at>clock_timestamp() AND identity.is_active(u.id) AND (u.id='lsnADMIN' OR (SELECT mode FROM identity.authorization_mode WHERE singleton)='ENFORCED_V2');
END $$;
DROP FUNCTION adtis.auth_record_login_result(text,boolean);
CREATE FUNCTION adtis.auth_record_login_result(alias text,success boolean) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE key_value text:=lower(trim(alias));t identity.login_throttle;
BEGIN
 IF key_value IS NULL OR length(key_value)>107 THEN RETURN false; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('adtis:login:'||key_value));
 SELECT * INTO t FROM identity.login_throttle WHERE login=key_value FOR UPDATE;
 IF t.blocked_until>clock_timestamp() THEN
  INSERT INTO identity.security_event(action,target,request_id) VALUES('LOGIN_THROTTLED',key_value,gen_random_uuid());RETURN false;
 END IF;
 IF t.window_at IS NULL OR t.window_at<=clock_timestamp()-interval '15 minutes' THEN t.failures:=0;t.window_at:=clock_timestamp(); END IF;
 IF success THEN t.failures:=0;t.window_at:=clock_timestamp(); ELSE t.failures:=coalesce(t.failures,0)+1; END IF;
 INSERT INTO identity.login_throttle(login,failures,window_at,blocked_until) VALUES(key_value,t.failures,t.window_at,CASE WHEN t.failures>=5 THEN clock_timestamp()+interval '15 minutes' END)
 ON CONFLICT(login) DO UPDATE SET failures=excluded.failures,window_at=excluded.window_at,blocked_until=excluded.blocked_until;
 RETURN true;
END $$;
DO $$ DECLARE definition text;BEGIN
 SELECT pg_get_functiondef('identity.effective_assignments(text)'::regprocedure) INTO definition;
 definition:=replace(definition,'SELECT (c.item).* FROM chain c WHERE (c.item).user_id=uid',
 'SELECT (jsonb_populate_record(NULL::identity.assignment,to_jsonb(c.item)||CASE WHEN (c.item).role=''COLABORADOR'' THEN jsonb_build_object(''actions'',coalesce((SELECT jsonb_agg(x) FROM unnest((c.item).actions) x WHERE x=ANY(ARRAY[''enterprise.workflow.read'',''enterprise.workflow.write'',''enterprise.fields.read'',''enterprise.fields.write''])),''[]''::jsonb)) ELSE ''{}''::jsonb END)).* FROM chain c WHERE (c.item).user_id=uid');EXECUTE definition;
END $$;
DROP POLICY identity_user_read ON adtis.app_user;
CREATE POLICY identity_user_read ON adtis.app_user FOR SELECT TO app_api USING(id=identity.actor() OR identity.manages_account(id) OR EXISTS(SELECT 1 FROM adtis.analysis a WHERE a.assigned_to=adtis.app_user.id AND identity.can_startup('evaluation.read',a.startup_id)));
-- Direct SQL cannot create cycles, attach an unrelated parent or exceed eight levels.
CREATE FUNCTION identity.guard_assignment_tree() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE p identity.assignment;depth integer;
BEGIN
 IF NEW.role='COLABORADOR' AND NOT NEW.actions<@ARRAY['enterprise.workflow.read','enterprise.workflow.write','enterprise.fields.read','enterprise.fields.write'] THEN RAISE EXCEPTION 'COLLABORATOR_REQUIRES_RESOURCE_DELEGATION' USING ERRCODE='42501'; END IF;
 IF NEW.parent_id IS NOT NULL THEN
  IF NEW.parent_id=NEW.id THEN RAISE EXCEPTION 'DELEGATION_CYCLE' USING ERRCODE='23514'; END IF;
  WITH RECURSIVE chain AS(SELECT a.id,a.parent_id,ARRAY[a.id] path,1 n FROM identity.assignment a WHERE a.id=NEW.parent_id UNION ALL SELECT a.id,a.parent_id,c.path||a.id,c.n+1 FROM identity.assignment a JOIN chain c ON a.id=c.parent_id WHERE c.n<=8 AND NOT a.id=ANY(c.path)) SELECT max(n) INTO depth FROM chain;
  IF depth>=8 OR EXISTS(WITH RECURSIVE c AS(SELECT id,parent_id,1 n FROM identity.assignment WHERE id=NEW.parent_id UNION ALL SELECT a.id,a.parent_id,c.n+1 FROM identity.assignment a JOIN c ON a.id=c.parent_id WHERE c.n<=8)SELECT 1 FROM c WHERE id=NEW.id) THEN RAISE EXCEPTION 'MAX_DEPTH_OR_CYCLE' USING ERRCODE='23514'; END IF;
  SELECT * INTO p FROM identity.assignment WHERE id=NEW.parent_id;
  IF p.user_id IS DISTINCT FROM NEW.issued_by OR NOT NEW.actions<@p.actions OR NEW.expires_at>p.expires_at OR (p.context<>NEW.context AND p.role<>'SUPERADMIN') OR (p.scope_type<>'GLOBAL' AND p.startup_id IS DISTINCT FROM NEW.startup_id) THEN RAISE EXCEPTION 'INVALID_PARENT' USING ERRCODE='23514'; END IF;
 ELSIF NEW.role<>'SUPERADMIN' THEN RAISE EXCEPTION 'PARENT_REQUIRED' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER assignment_tree_guard BEFORE INSERT OR UPDATE OF parent_id,actions,expires_at,issued_by ON identity.assignment FOR EACH ROW EXECUTE FUNCTION identity.guard_assignment_tree();
DO $$ DECLARE definition text;BEGIN
 SELECT pg_get_functiondef('identity.issue_access(text,text,text,text,text,jsonb,uuid,uuid)'::regprocedure) INTO definition;
 definition:=regexp_replace(definition,'BEGIN','BEGIN
 IF template_value->>''role''=''COLABORADOR'' AND NOT ARRAY(SELECT jsonb_array_elements_text(template_value->''actions''))<@ARRAY[''enterprise.workflow.read'',''enterprise.workflow.write'',''enterprise.fields.read'',''enterprise.fields.write''] THEN RAISE EXCEPTION ''COLLABORATOR_REQUIRES_RESOURCE_DELEGATION'' USING ERRCODE=''42501''; END IF;');EXECUTE definition;
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA identity FROM PUBLIC,app_api,app_auth;
REVOKE ALL ON FUNCTION adtis.auth_record_login_result(text,boolean) FROM PUBLIC,app_api,app_auth;
INSERT INTO adtis.schema_migration(version) VALUES('028_identity_hardening');
