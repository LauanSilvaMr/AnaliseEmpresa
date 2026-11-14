-- ADTIS v2: prepared additive identity migration. Never run at application startup.
SET search_path=pg_catalog;
CREATE SCHEMA identity AUTHORIZATION app_migrator;
REVOKE ALL ON SCHEMA identity FROM PUBLIC,app_auth;
ALTER TABLE adtis.idempotency_record ADD COLUMN authorization_context jsonb;
CREATE TABLE identity.authorization_mode(singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),mode text NOT NULL CHECK(mode IN ('LEGACY_ADMIN_ONLY','ENFORCED_V2')),revision bigint NOT NULL DEFAULT 1);
INSERT INTO identity.authorization_mode(singleton,mode) VALUES(true,'LEGACY_ADMIN_ONLY');
CREATE TABLE identity.permission(action text PRIMARY KEY,context text NOT NULL CHECK(context IN ('INTERNAL','ENTERPRISE')),global_only boolean NOT NULL,critical boolean NOT NULL,delegable boolean NOT NULL);
INSERT INTO identity.permission VALUES
('startup.read','INTERNAL',false,false,true),
('startup.create','INTERNAL',false,false,true),
('evaluation.create','INTERNAL',false,false,true),
('evaluation.read','INTERNAL',false,false,true),
('evaluation.triage','INTERNAL',false,false,true),
('evaluation.edit','INTERNAL',false,false,true),
('evaluation.flag','INTERNAL',false,false,true),
('evaluation.comment','INTERNAL',false,false,true),
('evaluation.disec.edit','INTERNAL',false,false,true),
('evaluation.submit_review','INTERNAL',false,false,true),
('evaluation.review','INTERNAL',false,false,true),
('evaluation.reopen','INTERNAL',false,false,true),
('ranking.read','INTERNAL',false,false,true),
('reports.read','INTERNAL',false,false,true),
('retention.read','INTERNAL',false,false,true),
('retention.archive','INTERNAL',false,false,true),
('retention.delete','INTERNAL',false,false,true),
('retention.restore','INTERNAL',false,false,true),
('workflow.read','INTERNAL',false,false,true),
('workflow.manage','INTERNAL',false,false,true),
('document.read','INTERNAL',false,false,true),
('document.request','INTERNAL',false,false,true),
('document.review','INTERNAL',false,false,true),
('captacao.read','INTERNAL',false,false,true),
('captacao.triage','INTERNAL',false,false,true),
('startup.analysis.create','INTERNAL',true,false,true),
('registry.lookup','INTERNAL',true,false,true),
('criteria.read','INTERNAL',true,false,true),
('methodology.read','INTERNAL',true,false,true),
('methodology.simulate','INTERNAL',true,false,true),
('evaluation.approve','INTERNAL',false,true,true),
('retention.purge','INTERNAL',false,true,true),
('criteria.manage','INTERNAL',true,true,true),
('methodology.manage','INTERNAL',true,true,true),
('audit.export','INTERNAL',true,true,true),
('audit.read','INTERNAL',true,false,true),
('environment.read','INTERNAL',true,false,true),
('account.read','INTERNAL',true,false,true),
('team.manage','INTERNAL',true,false,true),
('questionnaire.read','INTERNAL',true,false,true),
('questionnaire.manage','INTERNAL',true,false,true),
('questionnaire.library','INTERNAL',true,false,true),
('captacao.metrics','INTERNAL',true,false,true),
('account.status','INTERNAL',false,true,true),
('account.sessions.revoke','INTERNAL',false,true,true),
('invitation.create','INTERNAL',false,true,true),
('invitation.resend','INTERNAL',false,true,true),
('invitation.revoke','INTERNAL',false,true,true),
('role.grant','INTERNAL',false,true,true),
('role.revoke','INTERNAL',false,true,true),
('membership.manage','INTERNAL',false,true,true),
('superadmin.manage','INTERNAL',true,true,false),
('principal.manage','INTERNAL',true,true,false),
('questionnaire.publish','INTERNAL',true,true,true),
('enterprise.profile.read','ENTERPRISE',false,false,true),
('enterprise.profile.write','ENTERPRISE',false,false,true),
('enterprise.submission.read','ENTERPRISE',false,false,true),
('enterprise.submission.write','ENTERPRISE',false,false,true),
('enterprise.document.read','ENTERPRISE',false,false,true),
('enterprise.document.write','ENTERPRISE',false,false,true),
('enterprise.workflow.read','ENTERPRISE',false,false,true),
('enterprise.workflow.write','ENTERPRISE',false,false,true),
('enterprise.results.read','ENTERPRISE',false,false,true),
('enterprise.collaborator.manage','ENTERPRISE',false,false,true);

CREATE TABLE identity.principal(user_id text PRIMARY KEY REFERENCES adtis.app_user(id),login text NOT NULL UNIQUE CHECK(login=lower(trim(login)) AND length(login) BETWEEN 3 AND 100),verified_at timestamptz NOT NULL DEFAULT now(),created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE identity.account_state(user_id text PRIMARY KEY REFERENCES adtis.app_user(id),state text NOT NULL CHECK(state IN ('ACTIVE','SUSPENDED','DISABLED')),revision bigint NOT NULL DEFAULT 1,reason text NOT NULL DEFAULT '',changed_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE identity.authorization_revision(singleton boolean PRIMARY KEY CHECK(singleton),revision bigint NOT NULL);
INSERT INTO identity.authorization_revision VALUES(true,1);
CREATE TABLE identity.assignment(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id text NOT NULL REFERENCES adtis.app_user(id),role text NOT NULL CHECK(role IN ('SUPERADMIN','ADMIN_DELEGADO','ANALISTA','GESTOR_STARTUP','COLABORADOR')),actions text[] NOT NULL,context text NOT NULL CHECK(context IN ('INTERNAL','ENTERPRISE')),scope_type text NOT NULL CHECK(scope_type IN ('GLOBAL','STARTUP')),startup_id uuid REFERENCES adtis.startup(id) ON DELETE SET NULL,scope_reference uuid,parent_id uuid REFERENCES identity.assignment(id),issued_by text NOT NULL REFERENCES adtis.app_user(id),expires_at timestamptz NOT NULL DEFAULT 'infinity',revoked_at timestamptz,created_at timestamptz NOT NULL DEFAULT now(),CHECK((scope_type='GLOBAL' AND startup_id IS NULL AND scope_reference IS NULL AND context='INTERNAL') OR (scope_type='STARTUP' AND scope_reference IS NOT NULL)));
CREATE INDEX identity_assignment_user ON identity.assignment(user_id);
CREATE INDEX identity_assignment_startup ON identity.assignment(startup_id);
CREATE TABLE identity.membership(user_id text NOT NULL REFERENCES adtis.app_user(id),startup_id uuid REFERENCES adtis.startup(id) ON DELETE SET NULL,reference uuid NOT NULL,active boolean NOT NULL DEFAULT true,created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(user_id,reference));
CREATE TABLE identity.team(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),name text NOT NULL CHECK(length(name) BETWEEN 1 AND 100),startup_id uuid REFERENCES adtis.startup(id) ON DELETE SET NULL,reference uuid,active boolean NOT NULL DEFAULT true);
CREATE TABLE identity.team_member(team_id uuid REFERENCES identity.team(id),user_id text REFERENCES adtis.app_user(id),PRIMARY KEY(team_id,user_id));
CREATE TABLE identity.review_assignment(analysis_id uuid REFERENCES adtis.analysis(id) ON DELETE SET NULL,reference uuid NOT NULL,reviewer_id text NOT NULL REFERENCES adtis.app_user(id),active boolean NOT NULL DEFAULT true,UNIQUE(reference,reviewer_id));
CREATE TABLE identity.session_security(token_hash text PRIMARY KEY REFERENCES adtis.admin_session(token_hash) ON DELETE CASCADE,recent_auth_at timestamptz NOT NULL DEFAULT now(),factor_level integer NOT NULL DEFAULT 1 CHECK(factor_level BETWEEN 1 AND 2),active_context text NOT NULL DEFAULT 'NONE' CHECK(active_context IN ('NONE','INTERNAL','ENTERPRISE')),context_startup_id uuid REFERENCES adtis.startup(id) ON DELETE SET NULL);
CREATE TABLE identity.login_throttle(login text PRIMARY KEY,failures integer NOT NULL DEFAULT 0,window_at timestamptz NOT NULL DEFAULT now(),blocked_until timestamptz);
-- Existing credential/session rows are intentionally not rewritten.
INSERT INTO identity.assignment(user_id,role,actions,context,scope_type,issued_by)
 SELECT id,'SUPERADMIN',ARRAY(SELECT action FROM identity.permission),'INTERNAL','GLOBAL',id FROM adtis.app_user WHERE id='lsnADMIN' AND role='ADMIN' AND active;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM identity.assignment WHERE user_id='lsnADMIN' AND role='SUPERADMIN') THEN
 RAISE EXCEPTION 'LSN_BASELINE_PRECONDITION: active original lsnADMIN required'; END IF;
END $$;
-- The owner reads bounded tables through qualified helpers, avoiding recursive runtime RLS.
CREATE FUNCTION identity.is_active(uid text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM adtis.app_user u LEFT JOIN identity.account_state s ON s.user_id=u.id WHERE u.id=uid AND u.active AND (s.state IS NULL OR s.state='ACTIVE'))
$$;
CREATE FUNCTION identity.effective_assignments(uid text) RETURNS SETOF identity.assignment LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 WITH RECURSIVE chain AS (
 SELECT root AS item,ARRAY[root.id] path,1 depth FROM identity.assignment root WHERE root.parent_id IS NULL AND root.role='SUPERADMIN' AND root.scope_type='GLOBAL' AND root.context='INTERNAL' AND root.revoked_at IS NULL AND root.expires_at>now() AND identity.is_active(root.user_id)
 UNION ALL
 SELECT child AS item,c.path||child.id,c.depth+1 FROM identity.assignment child JOIN chain c ON child.parent_id=(c.item).id WHERE c.depth<8 AND NOT child.id=ANY(c.path) AND child.revoked_at IS NULL AND child.expires_at>now() AND identity.is_active(child.user_id) AND identity.is_active(child.issued_by)
 ) SELECT (c.item).* FROM chain c WHERE (c.item).user_id=uid
$$;
CREATE FUNCTION identity.actor() RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE uid text; digest text; gate text;
BEGIN
 uid:=nullif(current_setting('adtis.actor_id',true),'');
 SELECT mode INTO gate FROM identity.authorization_mode WHERE singleton;
 IF gate='LEGACY_ADMIN_ONLY' THEN
  IF uid='lsnADMIN' AND identity.is_active(uid) THEN RETURN uid; END IF;
  RETURN NULL;
 END IF;
 digest:=nullif(current_setting('adtis.session_hash',true),'');
 IF EXISTS(SELECT 1 FROM adtis.admin_session s WHERE s.token_hash=digest AND s.user_id=uid AND s.revoked_at IS NULL AND s.expires_at>now()) AND identity.is_active(uid) THEN RETURN uid; END IF;
 RETURN NULL;
END $$;
CREATE FUNCTION identity.context() RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT coalesce((SELECT active_context FROM identity.session_security WHERE token_hash=nullif(current_setting('adtis.session_hash',true),'')),CASE WHEN identity.actor()='lsnADMIN' THEN 'INTERNAL' ELSE 'NONE' END)
$$;
CREATE FUNCTION identity.can(action_name text,target uuid DEFAULT NULL) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE uid text; p identity.permission; ctx text; selected uuid;
BEGIN
 uid:=identity.actor(); IF uid IS NULL THEN RETURN false; END IF;
 SELECT * INTO p FROM identity.permission WHERE action=action_name; IF NOT FOUND THEN RETURN false; END IF;
 ctx:=identity.context(); IF ctx<>p.context THEN RETURN false; END IF;
 IF ctx='ENTERPRISE' THEN
  SELECT context_startup_id INTO selected FROM identity.session_security WHERE token_hash=nullif(current_setting('adtis.session_hash',true),'');
  IF target IS NULL OR selected IS DISTINCT FROM target OR NOT EXISTS(SELECT 1 FROM identity.membership m WHERE m.user_id=uid AND m.startup_id=target AND m.active) THEN RETURN false; END IF;
 END IF;
 RETURN EXISTS(SELECT 1 FROM identity.effective_assignments(uid) a WHERE a.context=ctx AND action_name=ANY(a.actions) AND (a.scope_type='GLOBAL' OR (NOT p.global_only AND a.startup_id=target AND target IS NOT NULL)));
END $$;
CREATE FUNCTION identity.can_startup(action_name text,target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT identity.can(action_name,target)
 AND EXISTS(SELECT 1 FROM adtis.startup s WHERE s.id=target AND (s.archived_at IS NULL OR identity.can('retention.read',target)))
 AND (EXISTS(SELECT 1 FROM identity.effective_assignments(identity.actor()) grantrow WHERE grantrow.role<>'ANALISTA' AND grantrow.context=identity.context() AND action_name=ANY(grantrow.actions) AND (grantrow.scope_type='GLOBAL' OR grantrow.startup_id=target))
 OR EXISTS(SELECT 1 FROM adtis.analysis assigned WHERE assigned.startup_id=target AND (assigned.assigned_to=identity.actor() OR EXISTS(SELECT 1 FROM identity.review_assignment r WHERE r.analysis_id=assigned.id AND r.reviewer_id=identity.actor() AND r.active))))
$$;
CREATE FUNCTION identity.can_analysis(action_name text,target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM adtis.analysis a JOIN adtis.startup s ON s.id=a.startup_id WHERE a.id=target AND identity.can_startup(action_name,a.startup_id) AND (action_name='evaluation.read' OR (s.archived_at IS NULL AND ((action_name='evaluation.review' AND a.state='EM_REVISAO' AND a.assigned_to<>identity.actor() AND (EXISTS(SELECT 1 FROM identity.review_assignment r WHERE r.analysis_id=a.id AND r.reviewer_id=identity.actor() AND r.active) OR EXISTS(SELECT 1 FROM identity.effective_assignments(identity.actor()) root_role WHERE root_role.role='SUPERADMIN'))) OR (a.assigned_to=identity.actor() AND a.state IN ('EM_TRIAGEM','EM_AUDITORIA'))))))
$$;
CREATE FUNCTION identity.integrated_create() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ SELECT identity.can('startup.analysis.create') AND identity.can('startup.create') AND identity.can('evaluation.create') $$;
CREATE FUNCTION identity.recent() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM adtis.admin_session s LEFT JOIN identity.session_security ss ON ss.token_hash=s.token_hash WHERE s.token_hash=nullif(current_setting('adtis.session_hash',true),'') AND s.user_id=identity.actor() AND s.revoked_at IS NULL AND s.expires_at>now() AND coalesce(ss.recent_auth_at,s.created_at)>now()-interval '5 minutes' AND coalesce(ss.factor_level,1)=1)
$$;
CREATE FUNCTION identity.require_permission(action_name text,target uuid DEFAULT NULL) RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF NOT identity.can(action_name,target) THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 IF EXISTS(SELECT 1 FROM identity.permission WHERE action=action_name AND critical) AND NOT identity.recent() THEN RAISE EXCEPTION 'REAUTH_REQUIRED' USING ERRCODE='42501'; END IF;
END $$;
CREATE OR REPLACE FUNCTION adtis.actor_role() RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT CASE WHEN EXISTS(SELECT 1 FROM identity.effective_assignments(identity.actor()) WHERE role='SUPERADMIN') THEN 'ADMIN'
 WHEN EXISTS(SELECT 1 FROM identity.effective_assignments(identity.actor()) WHERE role='ANALISTA') THEN 'ANALISTA'
 WHEN identity.actor() IS NOT NULL THEN 'USUARIO' END
$$;
-- Owner-only read policies are preserved. All PUBLIC/runtime policies are replaced, not OR-combined.
DO $$ DECLARE p record; BEGIN
 FOR p IN SELECT schemaname,tablename,policyname FROM pg_policies WHERE schemaname='adtis' AND tablename NOT IN ('admin_credential','admin_session') AND ('public'=ANY(roles) OR 'app_api'=ANY(roles)) LOOP
 EXECUTE format('DROP POLICY %I ON %I.%I',p.policyname,p.schemaname,p.tablename); END LOOP;
END $$;
ALTER TABLE adtis.app_user ENABLE ROW LEVEL SECURITY;
ALTER TABLE adtis.app_user FORCE ROW LEVEL SECURITY;
CREATE POLICY identity_owner_user ON adtis.app_user TO app_migrator USING(true) WITH CHECK(true);
CREATE POLICY identity_owner_method ON adtis.disec_method TO app_migrator USING(true) WITH CHECK(true);
CREATE POLICY identity_owner_criteria ON adtis.criteria_catalog TO app_migrator USING(true) WITH CHECK(true);
CREATE POLICY identity_user_read ON adtis.app_user FOR SELECT TO app_api USING(id=identity.actor() OR identity.can('account.read') OR EXISTS(SELECT 1 FROM adtis.analysis a WHERE a.assigned_to=adtis.app_user.id AND identity.can('evaluation.read',a.startup_id)));
CREATE POLICY v2_startup_read ON adtis.startup FOR SELECT TO app_api USING(identity.can_startup('startup.read',id) OR identity.can('enterprise.profile.read',id) OR identity.can('retention.read',id));
CREATE POLICY v2_startup_insert ON adtis.startup FOR INSERT TO app_api WITH CHECK(identity.integrated_create());
CREATE POLICY v2_startup_update ON adtis.startup FOR UPDATE TO app_api USING(identity.can('retention.archive',id) OR identity.can('retention.delete',id) OR identity.can('retention.restore',id)) WITH CHECK(identity.can('retention.archive',id) OR identity.can('retention.delete',id) OR identity.can('retention.restore',id));
CREATE POLICY v2_analysis_read ON adtis.analysis FOR SELECT TO app_api USING(identity.can_startup('evaluation.read',startup_id));
CREATE POLICY v2_analysis_insert ON adtis.analysis FOR INSERT TO app_api WITH CHECK(identity.integrated_create() AND assigned_to=identity.actor());
CREATE POLICY v2_analysis_update ON adtis.analysis FOR UPDATE TO app_api USING(identity.can_analysis('evaluation.edit',id) OR identity.can_analysis('evaluation.triage',id) OR identity.can_analysis('evaluation.review',id) OR identity.can_analysis('evaluation.submit_review',id)) WITH CHECK(identity.can('evaluation.read',startup_id));
CREATE POLICY v2_score_read ON adtis.score FOR SELECT TO app_api USING(identity.can_analysis('evaluation.read',analysis_id));
CREATE POLICY v2_score_insert ON adtis.score FOR INSERT TO app_api WITH CHECK(identity.can_analysis('evaluation.edit',analysis_id));
CREATE POLICY v2_score_update ON adtis.score FOR UPDATE TO app_api USING(identity.can_analysis('evaluation.edit',analysis_id)) WITH CHECK(identity.can_analysis('evaluation.edit',analysis_id));
CREATE POLICY v2_flag_read ON adtis.red_flag FOR SELECT TO app_api USING(identity.can_analysis('evaluation.read',analysis_id));
CREATE POLICY v2_flag_insert ON adtis.red_flag FOR INSERT TO app_api WITH CHECK(identity.can_analysis('evaluation.flag',analysis_id));
CREATE POLICY v2_flag_update ON adtis.red_flag FOR UPDATE TO app_api USING(identity.can_analysis('evaluation.flag',analysis_id)) WITH CHECK(identity.can_analysis('evaluation.flag',analysis_id));
CREATE POLICY v2_comment_read ON adtis.analysis_comment FOR SELECT TO app_api USING(identity.can_analysis('evaluation.read',analysis_id));
CREATE POLICY v2_comment_write ON adtis.analysis_comment FOR INSERT TO app_api WITH CHECK(identity.can_analysis('evaluation.comment',analysis_id) AND actor_id=identity.actor());
CREATE POLICY v2_legal_read ON adtis.startup_legal_identity FOR SELECT TO app_api USING(identity.can_startup('evaluation.read',startup_id));
CREATE POLICY v2_legal_insert ON adtis.startup_legal_identity FOR INSERT TO app_api WITH CHECK(identity.integrated_create());
CREATE POLICY v2_legal_update ON adtis.startup_legal_identity FOR UPDATE TO app_api USING(identity.can('evaluation.triage',startup_id)) WITH CHECK(identity.can('evaluation.triage',startup_id));
CREATE POLICY v2_method_read ON adtis.disec_method FOR SELECT TO app_api USING(identity.can('methodology.read'));
CREATE POLICY v2_method_write ON adtis.disec_method FOR INSERT TO app_api WITH CHECK(identity.can('methodology.manage') AND identity.recent() AND created_by=identity.actor());
CREATE POLICY v2_criteria_read ON adtis.criteria_catalog FOR SELECT TO app_api USING(identity.can('criteria.read'));
CREATE POLICY v2_criteria_write ON adtis.criteria_catalog FOR INSERT TO app_api WITH CHECK(identity.can('criteria.manage') AND identity.recent() AND created_by=identity.actor());
CREATE POLICY v2_disec_read ON adtis.disec_evaluation FOR SELECT TO app_api USING(identity.can_startup('evaluation.read',startup_id));
CREATE POLICY v2_disec_insert ON adtis.disec_evaluation FOR INSERT TO app_api WITH CHECK(identity.can_analysis('evaluation.disec.edit',analysis_id) AND evaluator=identity.actor());
CREATE POLICY v2_disec_update ON adtis.disec_evaluation FOR UPDATE TO app_api USING(identity.can_analysis('evaluation.disec.edit',analysis_id) AND evaluator=identity.actor() AND completed_at IS NULL) WITH CHECK(identity.can('evaluation.disec.edit',startup_id) AND evaluator=identity.actor());
CREATE POLICY v2_approval_read ON adtis.disec_approval FOR SELECT TO app_api USING(EXISTS(SELECT 1 FROM adtis.disec_evaluation e WHERE e.id=evaluation_id AND identity.can('evaluation.read',e.startup_id)));
CREATE POLICY v2_approval_write ON adtis.disec_approval FOR INSERT TO app_api WITH CHECK(approved_by=identity.actor() AND identity.recent() AND EXISTS(SELECT 1 FROM adtis.disec_evaluation e WHERE e.id=evaluation_id AND identity.can('evaluation.approve',e.startup_id)));
CREATE POLICY v2_audit_read ON adtis.audit_event FOR SELECT TO app_api USING(identity.can('audit.read'));
CREATE POLICY v2_audit_insert ON adtis.audit_event FOR INSERT TO app_api WITH CHECK(actor_id=identity.actor() AND role=adtis.actor_role());
CREATE POLICY v2_outbox_insert ON adtis.outbox_event FOR INSERT TO app_api WITH CHECK(identity.actor() IS NOT NULL);
CREATE POLICY v2_idempotency ON adtis.idempotency_record TO app_api USING(actor_id=identity.actor()) WITH CHECK(actor_id=identity.actor());
-- Field changes require their exact action, in addition to row visibility.
CREATE FUNCTION identity.guard_legacy_action() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF current_user<>'app_api' THEN RETURN NEW; END IF;
 IF TG_TABLE_NAME='startup' THEN
  IF OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN PERFORM identity.require_permission('retention.delete',OLD.id);
  ELSIF (OLD.deleted_at IS NOT NULL AND NEW.deleted_at IS NULL) OR (OLD.archived_at IS NOT NULL AND NEW.archived_at IS NULL) THEN PERFORM identity.require_permission('retention.restore',OLD.id);
  ELSIF OLD.archived_at IS NULL AND NEW.archived_at IS NOT NULL THEN PERFORM identity.require_permission('retention.archive',OLD.id); END IF;
 ELSE
  IF NEW.state IS DISTINCT FROM OLD.state THEN
   IF OLD.state='EM_REVISAO' THEN
    IF NOT identity.can_analysis('evaluation.review',OLD.id) THEN RAISE EXCEPTION 'REVIEW_ASSIGNMENT_REQUIRED' USING ERRCODE='42501'; END IF;
   ELSIF NEW.state='EM_REVISAO' THEN PERFORM identity.require_permission('evaluation.submit_review',OLD.startup_id);
   ELSE PERFORM identity.require_permission('evaluation.triage',OLD.startup_id); END IF;
  END IF;
  IF NEW.result IS DISTINCT FROM OLD.result THEN PERFORM identity.require_permission('evaluation.edit',OLD.startup_id); END IF;
  IF NEW.triage IS DISTINCT FROM OLD.triage THEN PERFORM identity.require_permission('evaluation.triage',OLD.startup_id); END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER v2_startup_action BEFORE UPDATE ON adtis.startup FOR EACH ROW EXECUTE FUNCTION identity.guard_legacy_action();
CREATE TRIGGER v2_analysis_action BEFORE UPDATE ON adtis.analysis FOR EACH ROW EXECUTE FUNCTION identity.guard_legacy_action();
-- Every identity table is closed to direct runtime access; only bounded functions are exposed.
DO $$ DECLARE t record; BEGIN
 FOR t IN SELECT tablename FROM pg_tables WHERE schemaname='identity' LOOP
 EXECUTE format('ALTER TABLE identity.%I ENABLE ROW LEVEL SECURITY',t.tablename);
 EXECUTE format('ALTER TABLE identity.%I FORCE ROW LEVEL SECURITY',t.tablename);
 EXECUTE format('CREATE POLICY owner_only ON identity.%I TO app_migrator USING(true) WITH CHECK(true)',t.tablename);
 END LOOP;
END $$;
REVOKE ALL ON ALL TABLES IN SCHEMA identity FROM PUBLIC,app_api,app_auth;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA identity FROM PUBLIC,app_api,app_auth;
GRANT USAGE ON SCHEMA identity TO app_api;
GRANT EXECUTE ON FUNCTION identity.can(text,uuid),identity.can_analysis(text,uuid),identity.integrated_create(),identity.actor(),identity.context(),identity.recent(),identity.require_permission(text,uuid) TO app_api;
INSERT INTO adtis.schema_migration(version) VALUES('014_identity');
