-- Reconciles F01-F05/F11 without rewriting a previously prepared migration.
SET search_path=pg_catalog;
-- Old invoker triggers used their caller's path. Pin it, with pg_temp explicitly last.
DO $$ DECLARE f record; BEGIN
 FOR f IN SELECT p.oid::regprocedure signature FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='adtis' AND p.proname NOT LIKE 'auth_%' LOOP
  EXECUTE format('ALTER FUNCTION %s SET search_path=adtis,pg_catalog,pg_temp',f.signature);
 END LOOP;
 EXECUTE format('REVOKE TEMPORARY ON DATABASE %I FROM PUBLIC,app_api,app_auth',current_database());
END $$;

CREATE OR REPLACE FUNCTION identity.effective_assignments(uid text) RETURNS SETOF identity.assignment
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 WITH RECURSIVE chain AS (
  SELECT a item,ARRAY[a.id] path,1 depth FROM identity.assignment a
  WHERE a.parent_id IS NULL AND a.role='SUPERADMIN' AND a.context='INTERNAL'
    AND a.scope_type='GLOBAL' AND a.revoked_at IS NULL AND a.expires_at>now() AND identity.is_active(a.user_id)
  UNION ALL
  SELECT a,c.path||a.id,c.depth+1 FROM identity.assignment a JOIN chain c ON a.parent_id=(c.item).id
  WHERE c.depth<8 AND NOT a.id=ANY(c.path) AND a.revoked_at IS NULL AND a.expires_at>now()
    AND identity.is_active(a.user_id) AND identity.is_active(a.issued_by)
    AND a.issued_by=(c.item).user_id AND a.actions<@(c.item).actions AND a.expires_at<=(c.item).expires_at
    AND ((c.item).context=a.context OR (c.item).role='SUPERADMIN')
    AND ((c.item).scope_type='GLOBAL' OR ((c.item).startup_id=a.startup_id AND a.scope_type='STARTUP'))
    AND (a.scope_type='GLOBAL' OR a.startup_id IS NOT NULL)
 ) SELECT (c.item).* FROM chain c WHERE (c.item).user_id=uid
$$;
CREATE FUNCTION identity.projected_role(uid text) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER
SET search_path=pg_catalog,pg_temp AS $$
 SELECT CASE WHEN uid='lsnADMIN' THEN 'ADMIN'
 WHEN EXISTS(SELECT 1 FROM identity.effective_assignments(uid) WHERE role='SUPERADMIN') THEN 'ADMIN'
 WHEN EXISTS(SELECT 1 FROM identity.effective_assignments(uid) WHERE role='ANALISTA') THEN 'ANALISTA' ELSE 'USUARIO' END
$$;
CREATE FUNCTION identity.refresh_projections() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 -- Historical identities and the protected account are never rewritten.
 UPDATE adtis.app_user u SET role=identity.projected_role(u.id)
 WHERE left(u.id,2)='u_' AND u.role IS DISTINCT FROM identity.projected_role(u.id);
 RETURN NULL;
END $$;
CREATE TRIGGER refresh_projections AFTER INSERT OR UPDATE OR DELETE ON identity.assignment
FOR EACH STATEMENT EXECUTE FUNCTION identity.refresh_projections();
-- grant_role's historical UPDATE followed its INSERT, overriding the trigger projection.
DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('identity.grant_role(text,text,text[],text,uuid,uuid,timestamptz,uuid)'::regprocedure) INTO definition;
 definition:=replace(definition,
  'CASE WHEN new_role=''SUPERADMIN'' THEN ''ADMIN'' WHEN new_role=''ANALISTA'' OR role=''ANALISTA'' THEN ''ANALISTA'' ELSE role END',
  'identity.projected_role(uid)');
 EXECUTE definition;
END $$;
CREATE OR REPLACE FUNCTION adtis.auth_credential(login text) RETURNS TABLE(id text,name text,role text,password_hash text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT u.id,u.name,CASE WHEN u.id='lsnADMIN' OR left(u.id,2)='u_' THEN identity.projected_role(u.id) ELSE u.role END,c.password_hash
 FROM adtis.app_user u JOIN adtis.admin_credential c ON c.user_id=u.id LEFT JOIN identity.principal p ON p.user_id=u.id
 WHERE identity.is_active(u.id) AND ((u.id='lsnADMIN' AND $1='lsnADMIN' AND u.role='ADMIN')
 OR (u.id<>'lsnADMIN' AND p.login=lower(trim($1)) AND (SELECT mode FROM identity.authorization_mode WHERE singleton)='ENFORCED_V2'))
$$;
CREATE OR REPLACE FUNCTION adtis.auth_session(digest text) RETURNS TABLE(id text,name text,role text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT u.id,u.name,CASE WHEN u.id='lsnADMIN' OR left(u.id,2)='u_' THEN identity.projected_role(u.id) ELSE u.role END
 FROM adtis.admin_session s JOIN adtis.app_user u ON u.id=s.user_id
 WHERE s.token_hash=digest AND s.revoked_at IS NULL AND s.expires_at>now() AND identity.is_active(u.id)
 AND (u.id='lsnADMIN' OR (SELECT mode FROM identity.authorization_mode WHERE singleton)='ENFORCED_V2')
$$;
CREATE OR REPLACE FUNCTION identity.recent() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path=pg_catalog,pg_temp AS $$
 SELECT ((SELECT mode FROM identity.authorization_mode WHERE singleton)='LEGACY_ADMIN_ONLY'
   AND identity.actor()='lsnADMIN')
 OR EXISTS(SELECT 1 FROM adtis.admin_session s LEFT JOIN identity.session_security ss ON ss.token_hash=s.token_hash
 WHERE s.token_hash=nullif(current_setting('adtis.session_hash',true),'') AND s.user_id=identity.actor()
 AND s.revoked_at IS NULL AND s.expires_at>now() AND coalesce(ss.recent_auth_at,s.created_at)>=now()-interval '5 minutes'
 AND coalesce(ss.factor_level,1)=1)
$$;
CREATE FUNCTION identity.require_any_permission(action_name text) RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF NOT identity.can(action_name) AND NOT EXISTS(
  SELECT 1 FROM identity.effective_assignments(identity.actor()) a WHERE a.startup_id IS NOT NULL
   AND action_name=ANY(a.actions) AND identity.can(action_name,a.startup_id)
 ) THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
END $$;
CREATE OR REPLACE FUNCTION adtis.can_edit(a adtis.analysis) RETURNS boolean LANGUAGE sql STABLE
SET search_path=pg_catalog,pg_temp AS $$
 SELECT a.assigned_to=identity.actor() AND a.state IN ('EM_TRIAGEM','EM_AUDITORIA')
 AND EXISTS(SELECT 1 FROM adtis.startup s WHERE s.id=a.startup_id AND s.archived_at IS NULL)
 AND (identity.can_analysis('evaluation.edit',a.id) OR identity.can_analysis('evaluation.triage',a.id)
 OR identity.can_analysis('evaluation.flag',a.id) OR identity.can_analysis('evaluation.comment',a.id)
 OR identity.can_analysis('evaluation.disec.edit',a.id) OR identity.can_analysis('evaluation.submit_review',a.id))
$$;
-- Change only the obsolete role gate; all original state, revision and independence checks stay.
DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('adtis.protect_disec_approval()'::regprocedure) INTO definition;
 definition:=replace(definition,'IF actor_role() IS DISTINCT FROM ''ADMIN''',
 'IF NOT identity.can(''evaluation.approve'',(SELECT e.startup_id FROM adtis.disec_evaluation e WHERE e.id=NEW.evaluation_id)) OR NOT identity.recent()');
 EXECUTE definition;
 SELECT pg_get_functiondef('adtis.permanently_delete_startup_v1(uuid,text,integer,uuid)'::regprocedure) INTO definition;
 definition:=replace(definition,'IF actor_role() IS DISTINCT FROM ''ADMIN''',
 'IF NOT identity.can(''retention.purge'',target_id) OR NOT identity.recent()');
 EXECUTE definition;
END $$;

-- Runtime has no unrestricted SELECT over cached private payloads in ENFORCED_V2.
CREATE FUNCTION identity.legacy_mode() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT mode='LEGACY_ADMIN_ONLY' FROM identity.authorization_mode WHERE singleton
$$;
DROP POLICY v2_idempotency ON adtis.idempotency_record;
CREATE POLICY cache_legacy_read ON adtis.idempotency_record FOR SELECT TO app_api
 USING(actor_id='lsnADMIN' AND identity.actor()='lsnADMIN'
  AND identity.legacy_mode());
CREATE POLICY cache_insert ON adtis.idempotency_record FOR INSERT TO app_api WITH CHECK(actor_id=identity.actor());
CREATE FUNCTION identity.cached_response(route_name text,key_value uuid) RETURNS SETOF adtis.idempotency_record
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE item adtis.idempotency_record; parts text[]; action_name text; read_action text; target uuid; analysis_target uuid; snapshot jsonb;
BEGIN
 PERFORM pg_advisory_xact_lock_shared(hashtext('adtis:authorization'));
 IF identity.actor() IS NULL THEN RAISE EXCEPTION 'SESSION_REQUIRED' USING ERRCODE='28000'; END IF;
 SELECT * INTO item FROM adtis.idempotency_record WHERE actor_id=identity.actor() AND route=route_name AND key=key_value;
 IF NOT FOUND THEN RETURN; END IF;
 IF route_name='POST /api/startups' THEN
  IF NOT identity.integrated_create() THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
  target:=(item.response->>'id')::uuid;analysis_target:=(item.response->>'analysisId')::uuid;
  IF target IS NULL OR analysis_target IS NULL THEN RAISE EXCEPTION 'REPLAY_REVALIDATION_REQUIRED' USING ERRCODE='23514'; END IF;
  PERFORM identity.require_permission('startup.read',target);
  IF NOT identity.can_analysis('evaluation.read',analysis_target) THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 ELSIF route_name IN ('POST /api/criteria','POST /api/disec/methods') THEN
  action_name:=CASE WHEN route_name='POST /api/criteria' THEN 'criteria.manage' ELSE 'methodology.manage' END;
  read_action:=CASE WHEN route_name='POST /api/criteria' THEN 'criteria.read' ELSE 'methodology.read' END;
 ELSIF route_name ~ '^POST /api/captacao/(questionnaires|library|versions/|publications/)' THEN
  action_name:=CASE WHEN route_name ~ '/(publish|suspend|close|archive)$' THEN 'questionnaire.publish' WHEN route_name='POST /api/captacao/library' THEN 'questionnaire.library' ELSE 'questionnaire.manage' END;
  read_action:='questionnaire.read';
 ELSIF route_name ~ '^POST /api/(disec/)?analyses/[a-f0-9-]{36}' THEN
  parts:=regexp_match(route_name,'^POST /api/(disec/)?analyses/([a-f0-9-]{36})(?:/(.*))?$');
  analysis_target:=parts[2]::uuid;
  SELECT startup_id INTO target FROM adtis.analysis WHERE id=analysis_target;
  action_name:=CASE WHEN parts[1] IS NOT NULL THEN 'evaluation.disec.edit'
   WHEN parts[3] LIKE 'triage%' THEN 'evaluation.triage' WHEN parts[3]='scores' THEN 'evaluation.edit'
   WHEN parts[3] LIKE 'flags%' THEN 'evaluation.flag' WHEN parts[3]='comments' THEN 'evaluation.comment'
   WHEN parts[3]='transition' THEN CASE WHEN item.response->>'state'='EM_REVISAO' THEN 'evaluation.submit_review' WHEN item.response->>'state'='CONCLUIDA' THEN 'evaluation.review' ELSE 'evaluation.triage' END END;
  read_action:='evaluation.read';
 ELSIF route_name ~ '^POST /api/disec/evaluations/[a-f0-9-]{36}/approve$' THEN
  parts:=regexp_match(route_name,'/evaluations/([a-f0-9-]{36})');
  SELECT startup_id INTO target FROM adtis.disec_evaluation WHERE id=parts[1]::uuid;
  action_name:='evaluation.approve';read_action:='evaluation.read';
 ELSIF route_name ~ '^POST /api/startups/[a-f0-9-]{36}/' THEN
  parts:=regexp_match(route_name,'/startups/([a-f0-9-]{36})/(.*)$');target:=parts[1]::uuid;
  action_name:=CASE parts[2] WHEN 'identity' THEN 'evaluation.triage' WHEN 'archive' THEN 'retention.archive' WHEN 'delete' THEN 'retention.delete' WHEN 'permanent-delete' THEN 'retention.purge' ELSE 'retention.restore' END;
  read_action:=CASE WHEN parts[2]='identity' THEN 'evaluation.read' ELSE 'retention.read' END;
 ELSIF route_name ~ '^POST /api/captacao/submissions' THEN
  IF route_name='POST /api/captacao/submissions' THEN
   SELECT startup_id INTO target FROM captacao.submission WHERE id=(item.response->>'id')::uuid;
  ELSE
   parts:=regexp_match(route_name,'/submissions/([a-f0-9-]{36})/');
   SELECT startup_id INTO target FROM captacao.submission WHERE id=parts[1]::uuid;
  END IF;
  action_name:=CASE WHEN route_name ~ '/(triage|link|convert)$' THEN 'captacao.triage' ELSE 'enterprise.submission.write' END;
  read_action:=CASE WHEN action_name='captacao.triage' THEN 'captacao.read' ELSE 'enterprise.submission.read' END;
 ELSIF route_name ~ '^POST /api/identity/accounts/[^/]+/state$' THEN action_name:='account.status';read_action:='account.read';
 ELSIF route_name='POST /api/identity/grants' THEN action_name:='role.grant';read_action:='account.read';
 ELSIF route_name ~ '^POST /api/identity/grants/[a-f0-9-]{36}/revoke$' THEN action_name:='role.revoke';read_action:='account.read';
 ELSIF route_name ~ '^POST /api/workflow/startups/[a-f0-9-]{36}/(plans|documents|revisions)$' THEN
  parts:=regexp_match(route_name,'/startups/([a-f0-9-]{36})/(.*)$');target:=parts[1]::uuid;
  action_name:=CASE parts[2] WHEN 'plans' THEN 'workflow.manage' WHEN 'documents' THEN 'document.request' ELSE 'evaluation.reopen' END;
  read_action:=CASE parts[2] WHEN 'plans' THEN 'workflow.read' WHEN 'documents' THEN 'document.read' ELSE 'evaluation.read' END;
 ELSIF route_name ~ '^POST /api/workflow/plans/[a-f0-9-]{36}/(tasks|interactions)$' THEN
  parts:=regexp_match(route_name,'/plans/([a-f0-9-]{36})/');SELECT startup_id INTO target FROM workflow.plan WHERE id=parts[1]::uuid;
  action_name:='workflow.manage';read_action:='workflow.read';
 ELSE RAISE EXCEPTION 'REPLAY_REVALIDATION_REQUIRED' USING ERRCODE='23514'; END IF;
 IF action_name IS NOT NULL THEN
  PERFORM identity.require_permission(action_name,target);PERFORM identity.require_permission(read_action,target);
 ELSE
  IF route_name<>'POST /api/startups' THEN RAISE EXCEPTION 'REPLAY_REVALIDATION_REQUIRED' USING ERRCODE='23514'; END IF;
 END IF;
 IF analysis_target IS NOT NULL AND NOT identity.can_analysis('evaluation.read',analysis_target) THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 snapshot:=identity.snapshot();
 IF item.authorization_context IS NOT NULL AND item.authorization_context IS DISTINCT FROM snapshot->'activeContext' THEN
  RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT' USING ERRCODE='23514';
 END IF;
 RETURN NEXT item;
END $$;

REVOKE ALL ON FUNCTION identity.projected_role(text),identity.refresh_projections(),identity.require_any_permission(text),identity.cached_response(text,uuid),identity.legacy_mode() FROM PUBLIC,app_api,app_auth;
GRANT EXECUTE ON FUNCTION identity.require_any_permission(text),identity.cached_response(text,uuid),identity.legacy_mode() TO app_api;
INSERT INTO adtis.schema_migration(version) VALUES('018_security_reconciliation');
