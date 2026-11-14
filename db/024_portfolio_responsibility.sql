SET search_path=pg_catalog;
CREATE TABLE identity.portfolio(
 startup_reference uuid PRIMARY KEY,startup_id uuid REFERENCES adtis.startup(id) ON DELETE SET NULL,
 analyst_id text NOT NULL REFERENCES adtis.app_user(id),assigned_by text NOT NULL REFERENCES adtis.app_user(id),
 reason text NOT NULL CHECK(length(trim(reason)) BETWEEN 8 AND 2000),revision integer NOT NULL DEFAULT 1,updated_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE identity.portfolio ENABLE ROW LEVEL SECURITY;ALTER TABLE identity.portfolio FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_only ON identity.portfolio TO app_migrator USING(true) WITH CHECK(true);
CREATE OR REPLACE FUNCTION identity.can_startup(action_name text,target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT identity.can(action_name,target)
 AND EXISTS(SELECT 1 FROM adtis.startup s WHERE s.id=target AND (s.archived_at IS NULL OR identity.can('retention.read',target)))
 AND (EXISTS(SELECT 1 FROM identity.effective_assignments(identity.actor()) g WHERE g.role<>'ANALISTA' AND g.context=identity.context() AND action_name=ANY(g.actions) AND (g.scope_type='GLOBAL' OR g.startup_id=target))
 OR EXISTS(SELECT 1 FROM identity.portfolio p WHERE p.startup_id=target AND p.analyst_id=identity.actor())
 OR EXISTS(SELECT 1 FROM identity.review_assignment r JOIN adtis.analysis a ON a.id=r.analysis_id WHERE a.startup_id=target AND a.superseded_by IS NULL AND r.reviewer_id=identity.actor() AND r.active)
 OR (NOT EXISTS(SELECT 1 FROM identity.portfolio p WHERE p.startup_id=target) AND EXISTS(SELECT 1 FROM adtis.analysis a WHERE a.startup_id=target AND a.superseded_by IS NULL AND a.assigned_to=identity.actor())))
$$;
CREATE OR REPLACE FUNCTION captacao.can_process(sid uuid,action_name text DEFAULT 'captacao.read') RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT action_name IN ('captacao.read','captacao.triage','captacao.assign','captacao.decide') AND identity.actor() IS NOT NULL AND identity.context()='INTERNAL'
 AND EXISTS(SELECT 1 FROM captacao.submission s JOIN captacao.process p ON p.submission_id=s.id WHERE s.id=sid
 AND CASE WHEN s.startup_id IS NULL THEN identity.can(action_name) ELSE identity.can_startup(action_name,s.startup_id) END
 AND (identity.can('superadmin.manage') OR (s.state='SUBMITTED' AND (s.startup_id IS NOT NULL OR p.responsible_id=identity.actor() OR identity.manages_account(p.responsible_id)))))
$$;
CREATE FUNCTION identity.transfer_portfolio(target uuid,uid text,reason text,request uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE current_analysis adtis.analysis;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));
 PERFORM identity.require_permission('role.grant',target);
 PERFORM 1 FROM adtis.startup WHERE id=target AND archived_at IS NULL FOR UPDATE;
 IF NOT FOUND OR NOT identity.is_active(uid) OR reason IS NULL OR length(trim(reason)) NOT BETWEEN 8 AND 2000
 OR NOT EXISTS(SELECT 1 FROM identity.effective_assignments(uid) g WHERE g.role='ANALISTA' AND g.context='INTERNAL' AND 'evaluation.read'=ANY(g.actions) AND (g.scope_type='GLOBAL' OR g.startup_id=target))
 OR (NOT identity.can('superadmin.manage') AND NOT identity.manages_account(uid)) THEN RAISE EXCEPTION 'INVALID_PORTFOLIO_ASSIGNMENT' USING ERRCODE='42501'; END IF;
 SELECT * INTO current_analysis FROM adtis.analysis WHERE startup_id=target AND superseded_by IS NULL AND state NOT IN ('SUBSTITUIDA','REPROVADA_TRIAGEM') FOR UPDATE;
 IF EXISTS(SELECT 1 FROM adtis.disec_evaluation WHERE startup_id=target AND completed_at IS NULL) THEN RAISE EXCEPTION 'COMPLETE_OR_REVIEW_DRAFT_BEFORE_TRANSFER' USING ERRCODE='23514'; END IF;
 INSERT INTO identity.portfolio(startup_reference,startup_id,analyst_id,assigned_by,reason) VALUES(target,target,uid,identity.actor(),reason)
 ON CONFLICT(startup_reference) DO UPDATE SET analyst_id=excluded.analyst_id,assigned_by=excluded.assigned_by,reason=excluded.reason,revision=identity.portfolio.revision+1,updated_at=now();
 IF current_analysis.state IN ('EM_TRIAGEM','EM_AUDITORIA') AND NOT EXISTS(SELECT 1 FROM adtis.disec_evaluation WHERE analysis_id=current_analysis.id) THEN UPDATE adtis.analysis SET assigned_to=uid,revision=revision+1,updated_at=now() WHERE id=current_analysis.id; END IF;
 UPDATE identity.authorization_revision SET revision=revision+1 WHERE singleton;
 INSERT INTO workflow.state_event(kind,target,startup_id,startup_reference,previous_state,next_state,reason,actor_id) VALUES('assignment',target,target,target,current_analysis.assigned_to,uid,reason,identity.actor());
 PERFORM workflow.emit_notification('assignment',target,target,'portfolio:'||target||':'||(SELECT revision FROM identity.portfolio WHERE startup_id=target));
 INSERT INTO workflow.notification(user_id,startup_reference,kind,target,dedupe) VALUES(uid,target,'assignment',target,'portfolio-owner:'||target||':'||(SELECT revision FROM identity.portfolio WHERE startup_id=target)) ON CONFLICT(dedupe) DO NOTHING;
 PERFORM identity.security_event('PORTFOLIO_TRANSFERRED',target::text,request);
END $$;
CREATE FUNCTION identity.company_people(target uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF NOT identity.can_startup('workflow.manage',target) AND NOT identity.can('role.grant',target) THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('id',u.id,'name',u.name)) FROM adtis.app_user u WHERE u.active AND
 (u.id=identity.actor() OR EXISTS(SELECT 1 FROM identity.membership m WHERE m.user_id=u.id AND m.startup_id=target AND m.active)
 OR EXISTS(SELECT 1 FROM identity.portfolio p WHERE p.startup_id=target AND p.analyst_id=u.id)
 OR EXISTS(SELECT 1 FROM adtis.analysis a WHERE a.startup_id=target AND a.superseded_by IS NULL AND a.assigned_to=u.id)
 OR ((identity.can('superadmin.manage') OR identity.manages_account(u.id)) AND EXISTS(SELECT 1 FROM identity.effective_assignments(u.id) g WHERE g.role='ANALISTA' AND (g.scope_type='GLOBAL' OR g.startup_id=target))))),'[]'::jsonb);
END $$;
DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('workflow.transition_022(text,uuid,text,integer,text,uuid)'::regprocedure) INTO definition;
 definition:=replace(definition,'evaluator:=a.assigned_to;','evaluator:=coalesce((SELECT analyst_id FROM identity.portfolio WHERE startup_id=sid),a.assigned_to);');EXECUTE definition;
END $$;
ALTER FUNCTION identity.cached_response(text,uuid) RENAME TO cached_response_023;
CREATE FUNCTION identity.cached_response(route_name text,key_value uuid) RETURNS SETOF adtis.idempotency_record LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE item adtis.idempotency_record;parts text[];
BEGIN
 IF route_name !~ '^POST /api/identity/startups/[a-f0-9-]{36}/portfolio$' THEN RETURN QUERY SELECT * FROM identity.cached_response_023(route_name,key_value);RETURN; END IF;
 IF identity.actor() IS NULL THEN RAISE EXCEPTION 'SESSION_REQUIRED' USING ERRCODE='28000'; END IF;
 SELECT * INTO item FROM adtis.idempotency_record WHERE actor_id=identity.actor() AND route=route_name AND key=key_value;
 IF NOT FOUND THEN RETURN; END IF;
 parts:=regexp_match(route_name,'/startups/([a-f0-9-]{36})/');PERFORM identity.require_permission('role.grant',parts[1]::uuid);PERFORM identity.require_permission('startup.read',parts[1]::uuid);
 IF item.authorization_context IS NOT NULL AND item.authorization_context IS DISTINCT FROM identity.snapshot()->'activeContext' THEN RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT' USING ERRCODE='23514'; END IF;
 RETURN NEXT item;
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA identity FROM PUBLIC,app_api,app_auth;
INSERT INTO adtis.schema_migration(version) VALUES('024_portfolio_responsibility');
