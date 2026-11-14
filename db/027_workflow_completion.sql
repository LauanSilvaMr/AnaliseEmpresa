SET search_path=pg_catalog;
CREATE TABLE workflow.draft_handoff(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),startup_reference uuid NOT NULL,previous_evaluation uuid NOT NULL REFERENCES adtis.disec_evaluation(id),replacement_evaluation uuid NOT NULL REFERENCES adtis.disec_evaluation(id),issued_by text NOT NULL REFERENCES adtis.app_user(id),reason text NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE workflow.draft_handoff ENABLE ROW LEVEL SECURITY;ALTER TABLE workflow.draft_handoff FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_only ON workflow.draft_handoff TO app_migrator USING(true) WITH CHECK(true);
CREATE FUNCTION workflow.handoff_draft(sid uuid,uid text,reason text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE a adtis.analysis;e adtis.disec_evaluation;aid uuid;eid uuid;
BEGIN
 SELECT x.* INTO a FROM adtis.analysis x WHERE x.startup_id=sid AND x.superseded_by IS NULL AND x.state NOT IN ('SUBSTITUIDA','REPROVADA_TRIAGEM') FOR UPDATE;
 SELECT x.* INTO e FROM adtis.disec_evaluation x WHERE x.analysis_id=a.id AND x.completed_at IS NULL ORDER BY x.created_at DESC LIMIT 1 FOR UPDATE;
 IF NOT FOUND OR a.assigned_to=uid THEN RETURN; END IF;
 aid:=gen_random_uuid();eid:=gen_random_uuid();
 UPDATE adtis.analysis SET superseded_by=aid WHERE id=a.id;
 INSERT INTO adtis.analysis(id,startup_id,assigned_to,criteria_version,engine_version,triage) VALUES(aid,sid,uid,a.criteria_version,a.engine_version,a.triage);
 IF a.state IN ('EM_AUDITORIA','EM_REVISAO') THEN UPDATE adtis.analysis SET state='EM_AUDITORIA',revision=revision+1 WHERE id=aid; END IF;
 INSERT INTO adtis.disec_evaluation(id,startup_id,analysis_id,method_version,evaluator,supersedes,payload,result) VALUES(eid,sid,aid,e.method_version,uid,e.id,e.payload,e.result);
 INSERT INTO workflow.draft_handoff(startup_reference,previous_evaluation,replacement_evaluation,issued_by,reason) VALUES(sid,e.id,eid,identity.actor(),reason);
 UPDATE workflow.evaluation_revision SET replacement_id=eid,replacement_analysis_id=aid,revision=revision+1 WHERE state='AUTHORIZED' AND replacement_id=e.id;
END $$;
DO $$ DECLARE definition text;BEGIN
 SELECT pg_get_functiondef('identity.transfer_portfolio(uuid,text,text,uuid)'::regprocedure) INTO definition;
 definition:=replace(definition,'IF EXISTS(SELECT 1 FROM adtis.disec_evaluation WHERE startup_id=target AND completed_at IS NULL) THEN RAISE EXCEPTION ''COMPLETE_OR_REVIEW_DRAFT_BEFORE_TRANSFER'' USING ERRCODE=''23514''; END IF;','PERFORM workflow.handoff_draft(target,uid,reason);');EXECUTE definition;
END $$;
ALTER TABLE workflow.mentor ADD COLUMN timezone text NOT NULL DEFAULT 'America/Fortaleza',ADD COLUMN revision integer NOT NULL DEFAULT 1;
CREATE TABLE workflow.mentor_window(mentor_id uuid NOT NULL REFERENCES workflow.mentor(id),weekday integer NOT NULL CHECK(weekday BETWEEN 1 AND 7),starts_at time NOT NULL,ends_at time NOT NULL,CHECK(ends_at>starts_at),PRIMARY KEY(mentor_id,weekday,starts_at));
ALTER TABLE workflow.mentor_window ENABLE ROW LEVEL SECURITY;ALTER TABLE workflow.mentor_window FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_only ON workflow.mentor_window TO app_migrator USING(true) WITH CHECK(true);
CREATE POLICY mentor_window_read ON workflow.mentor_window FOR SELECT TO app_api USING(workflow.can_read_mentors());
GRANT SELECT ON workflow.mentor_window TO app_api;
CREATE FUNCTION workflow.set_mentor_availability(mid uuid,zone text,slots jsonb,expected_revision integer,request uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE m workflow.mentor;s jsonb;
BEGIN
 PERFORM identity.require_any_permission('workflow.manage');
 PERFORM pg_advisory_xact_lock(hashtext('mentor:'||mid));
 SELECT * INTO m FROM workflow.mentor WHERE id=mid FOR UPDATE;
 IF NOT FOUND OR NOT(m.created_by=identity.actor() OR identity.can('superadmin.manage') OR identity.manages_account(m.created_by)) THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 IF m.revision IS DISTINCT FROM expected_revision OR zone IS NULL OR NOT EXISTS(SELECT 1 FROM pg_timezone_names WHERE name=zone) OR jsonb_typeof(slots)<>'array' OR jsonb_array_length(slots)>21 THEN RAISE EXCEPTION 'INVALID_AVAILABILITY' USING ERRCODE='23514'; END IF;
 DELETE FROM workflow.mentor_window WHERE mentor_id=mid;
 FOR s IN SELECT jsonb_array_elements(slots) LOOP
  INSERT INTO workflow.mentor_window VALUES(mid,(s->>'weekday')::integer,(s->>'start')::time,(s->>'end')::time);
 END LOOP;
 UPDATE workflow.mentor SET timezone=zone,revision=revision+1 WHERE id=mid;
 PERFORM identity.security_event('MENTOR_AVAILABILITY_UPDATED',mid::text,request);
END $$;
DO $$ DECLARE definition text;BEGIN
 SELECT pg_get_functiondef('workflow.schedule_meeting(uuid,jsonb,uuid)'::regprocedure) INTO definition;
 definition:=replace(definition,'PERFORM pg_advisory_xact_lock(hashtext(''mentor:''||mid));','PERFORM pg_advisory_xact_lock(hashtext(''mentor:''||mid));
 IF EXISTS(SELECT 1 FROM workflow.mentor_window WHERE mentor_id=mid) AND NOT EXISTS(
 SELECT 1 FROM workflow.mentor_window w JOIN workflow.mentor x ON x.id=w.mentor_id WHERE w.mentor_id=mid
 AND extract(isodow FROM (body->>''startsAt'')::timestamptz AT TIME ZONE x.timezone)=w.weekday
 AND ((body->>''startsAt'')::timestamptz AT TIME ZONE x.timezone)::date=((body->>''endsAt'')::timestamptz AT TIME ZONE x.timezone)::date
 AND ((body->>''startsAt'')::timestamptz AT TIME ZONE x.timezone)::time>=w.starts_at AND ((body->>''endsAt'')::timestamptz AT TIME ZONE x.timezone)::time<=w.ends_at)
 THEN RAISE EXCEPTION ''OUTSIDE_MENTOR_AVAILABILITY'' USING ERRCODE=''23514''; END IF;');EXECUTE definition;
END $$;
-- Plans may finish only after every activity is resolved, including evidence/review states.
DO $$ DECLARE definition text;BEGIN
 SELECT pg_get_functiondef('workflow.transition_022(text,uuid,text,integer,text,uuid)'::regprocedure) INTO definition;
 definition:=replace(definition,'state IN (''OPEN'',''DOING'')','state NOT IN (''DONE'',''CANCELLED'')');EXECUTE definition;
END $$;
ALTER FUNCTION identity.cached_response(text,uuid) RENAME TO cached_response_026;
CREATE FUNCTION identity.cached_response(route_name text,key_value uuid) RETURNS SETOF adtis.idempotency_record LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE item adtis.idempotency_record;
BEGIN
 IF route_name !~ '^POST /api/development/mentors/[a-f0-9-]{36}/availability$' THEN RETURN QUERY SELECT * FROM identity.cached_response_026(route_name,key_value);RETURN; END IF;
 PERFORM identity.require_any_permission('workflow.manage');
 SELECT * INTO item FROM adtis.idempotency_record WHERE actor_id=identity.actor() AND route=route_name AND key=key_value;
 IF NOT FOUND THEN RETURN; END IF;
 IF NOT EXISTS(SELECT 1 FROM workflow.mentor m WHERE m.id=(item.response->>'id')::uuid AND (m.created_by=identity.actor() OR identity.can('superadmin.manage') OR identity.manages_account(m.created_by))) THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 IF item.authorization_context IS DISTINCT FROM identity.snapshot()->'activeContext' THEN RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT' USING ERRCODE='23514'; END IF;
 RETURN NEXT item;
END $$;
REVOKE ALL ON FUNCTION workflow.handoff_draft(uuid,text,text),workflow.set_mentor_availability(uuid,text,jsonb,integer,uuid) FROM PUBLIC,app_api,app_auth;
INSERT INTO adtis.schema_migration(version) VALUES('027_workflow_completion');
