SET search_path=pg_catalog;

-- Shared predicate for the candidate picker and the authoritative write.
CREATE FUNCTION identity.evaluator_allowed(target uuid,uid text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT identity.is_active(uid)
 AND EXISTS(SELECT 1 FROM identity.effective_assignments(uid) g WHERE g.context='INTERNAL' AND 'evaluation.read'=ANY(g.actions) AND (g.scope_type='GLOBAL' OR g.startup_id=target))
 AND EXISTS(SELECT 1 FROM identity.effective_assignments(uid) g WHERE g.context='INTERNAL' AND 'evaluation.edit'=ANY(g.actions) AND (g.scope_type='GLOBAL' OR g.startup_id=target))
 AND EXISTS(SELECT 1 FROM identity.effective_assignments(uid) g WHERE g.context='INTERNAL' AND 'evaluation.disec.edit'=ANY(g.actions) AND (g.scope_type='GLOBAL' OR g.startup_id=target))
 AND (identity.can('superadmin.manage') OR uid=identity.actor() OR identity.manages_account(uid))
$$;
REVOKE ALL ON FUNCTION identity.evaluator_allowed(uuid,text) FROM PUBLIC,app_api,app_auth,app_worker;

-- Remove the unversioned entry point so callers cannot bypass stale-write checks.
DROP FUNCTION identity.assign_evaluator(uuid,text,text,uuid);
CREATE FUNCTION identity.assign_evaluator(aid uuid,uid text,reason text,request uuid,expected_revision integer) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE a adtis.analysis;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));
 SELECT * INTO a FROM adtis.analysis WHERE id=aid FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002'; END IF;
 PERFORM identity.require_permission('role.grant',a.startup_id);
 IF expected_revision IS NULL OR a.revision IS DISTINCT FROM expected_revision THEN RAISE EXCEPTION 'REVISION_CONFLICT' USING ERRCODE='23514'; END IF;
 IF a.state NOT IN ('EM_TRIAGEM','EM_AUDITORIA') OR a.superseded_by IS NOT NULL
 OR NOT EXISTS(SELECT 1 FROM adtis.startup WHERE id=a.startup_id AND archived_at IS NULL AND deleted_at IS NULL)
 OR EXISTS(SELECT 1 FROM adtis.disec_evaluation WHERE analysis_id=aid)
 OR reason IS NULL OR length(trim(reason)) NOT BETWEEN 8 AND 2000
 OR NOT identity.evaluator_allowed(a.startup_id,uid) THEN RAISE EXCEPTION 'INVALID_ASSIGNMENT' USING ERRCODE='23514'; END IF;
 UPDATE adtis.analysis SET assigned_to=uid,revision=revision+1,updated_at=now() WHERE id=aid;
 UPDATE identity.authorization_revision SET revision=revision+1 WHERE singleton;
 PERFORM identity.security_event('EVALUATOR_ASSIGNED',aid::text,request);
END $$;
REVOKE ALL ON FUNCTION identity.assign_evaluator(uuid,text,text,uuid,integer) FROM PUBLIC,app_auth,app_worker;
GRANT EXECUTE ON FUNCTION identity.assign_evaluator(uuid,text,text,uuid,integer) TO app_api;

-- Keep the general people list for workflow selectors; advertise evaluator eligibility.
ALTER FUNCTION identity.company_people(uuid) RENAME TO company_people_086;
CREATE FUNCTION identity.company_people(target uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 RETURN coalesce((SELECT jsonb_agg(person||jsonb_build_object('canEvaluate',identity.evaluator_allowed(target,person->>'id')) ORDER BY person->>'name',person->>'id')
 FROM jsonb_array_elements(identity.company_people_086(target)) person),'[]'::jsonb);
END $$;
REVOKE ALL ON FUNCTION identity.company_people_086(uuid) FROM PUBLIC,app_api,app_auth,app_worker;
REVOKE ALL ON FUNCTION identity.company_people(uuid) FROM PUBLIC,app_auth,app_worker;
GRANT EXECUTE ON FUNCTION identity.company_people(uuid) TO app_api;
INSERT INTO adtis.schema_migration(version) VALUES('087_analysis_assignment_concurrency');
