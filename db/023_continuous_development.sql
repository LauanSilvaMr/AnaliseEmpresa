SET search_path=pg_catalog;
ALTER TABLE workflow.plan ALTER COLUMN route DROP NOT NULL;
DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('captacao.finish_admission(uuid,uuid,uuid,uuid)'::regprocedure) INTO definition;
 definition:=replace(definition,'''Plano inicial de admissão'',''Nutrir''','''Plano inicial de admissão'',NULL');EXECUTE definition;
END $$;
-- A re-evaluation gets its own analysis. Supersession is metadata, never a grade edit.
ALTER TABLE adtis.analysis ADD COLUMN superseded_by uuid REFERENCES adtis.analysis(id) DEFERRABLE INITIALLY DEFERRED;
DROP INDEX adtis.analysis_current_startup;
CREATE UNIQUE INDEX analysis_current_startup ON adtis.analysis(startup_id) WHERE state NOT IN ('SUBSTITUIDA','REPROVADA_TRIAGEM') AND superseded_by IS NULL;
CREATE FUNCTION workflow.protect_supersession() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF NEW.superseded_by IS DISTINCT FROM OLD.superseded_by AND (current_user<>'app_migrator' OR OLD.superseded_by IS NOT NULL) THEN RAISE EXCEPTION 'SUPERSESSION_REQUIRES_AUTHORIZED_REVISION' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER protect_supersession BEFORE UPDATE OF superseded_by ON adtis.analysis FOR EACH ROW EXECUTE FUNCTION workflow.protect_supersession();
DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('identity.can_analysis(text,uuid)'::regprocedure) INTO definition;
 definition:=replace(definition,'a.id=target AND','a.id=target AND (action_name=''evaluation.read'' OR a.superseded_by IS NULL) AND');EXECUTE definition;
 SELECT pg_get_functiondef('identity.can_startup(text,uuid)'::regprocedure) INTO definition;
 definition:=replace(definition,'assigned.startup_id=target AND','assigned.startup_id=target AND assigned.superseded_by IS NULL AND');EXECUTE definition;
END $$;
INSERT INTO identity.permission VALUES('enterprise.evaluation.request','ENTERPRISE',false,false,true);
UPDATE identity.assignment SET actions=actions||ARRAY['enterprise.evaluation.request'] WHERE role='SUPERADMIN' AND parent_id IS NULL;
INSERT INTO identity.permission VALUES('enterprise.meeting.schedule','ENTERPRISE',false,false,true);
UPDATE identity.assignment SET actions=actions||ARRAY['enterprise.meeting.schedule'] WHERE role='SUPERADMIN' AND parent_id IS NULL;
CREATE FUNCTION workflow.guard_institutional_weights() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF NOT identity.legacy_mode() AND (NEW.config->'weights') IS DISTINCT FROM '{"maturity":40,"alignment":40,"readiness":20}'::jsonb THEN RAISE EXCEPTION 'DISEC_WEIGHTS_REQUIRED' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER institutional_weights BEFORE INSERT ON adtis.disec_method FOR EACH ROW EXECUTE FUNCTION workflow.guard_institutional_weights();
DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('workflow.publish_result(uuid,uuid)'::regprocedure) INTO definition;
 definition:=replace(definition,'''route'',e.result->''route''','''route'',e.result->''status'',''recommendation'',e.result->''route''');
 definition:=replace(definition,'PERFORM identity.security_event(''RESULT_PUBLISHED'',result::text,request);RETURN result;',
 'UPDATE workflow.plan SET route=e.result->>''status'',revision=revision+1 WHERE startup_id=e.startup_id AND state=''ACTIVE'' AND route IS NULL AND e.result->>''status'' IN (''Converter'',''Desenvolver'',''Conectar'',''Nutrir'');
  INSERT INTO workflow.interaction(plan_id,kind,body,actor_id,visibility) SELECT id,''ROUTE_CHANGE'',''Resultado DISEC publicado: ''||(e.result->>''status''),identity.actor(),''ENTERPRISE'' FROM workflow.plan WHERE startup_id=e.startup_id AND state=''ACTIVE'';
  PERFORM identity.security_event(''RESULT_PUBLISHED'',result::text,request);RETURN result;');EXECUTE definition;
END $$;
CREATE UNIQUE INDEX one_open_evaluation_revision ON workflow.evaluation_revision(original_reference) WHERE state IN ('REQUESTED','AUTHORIZED');
CREATE FUNCTION workflow.request_reevaluation(target uuid,reason text,request uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE original uuid;result uuid;
BEGIN
 PERFORM identity.require_permission('enterprise.evaluation.request',target);
 IF NOT EXISTS(SELECT 1 FROM adtis.startup WHERE id=target AND archived_at IS NULL) THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002'; END IF;
 SELECT evaluation_id INTO original FROM workflow.result_release WHERE startup_id=target ORDER BY published_at DESC LIMIT 1;
 IF original IS NULL THEN RAISE EXCEPTION 'PUBLISHED_RESULT_REQUIRED' USING ERRCODE='23514'; END IF;
 INSERT INTO workflow.evaluation_revision(startup_id,startup_reference,original_id,original_reference,reason,requested_by) VALUES(target,target,original,original,reason,identity.actor()) RETURNING id INTO result;
 PERFORM identity.security_event('EVALUATION_REOPEN_REQUESTED',result::text,request);RETURN result;
END $$;
ALTER TABLE workflow.task DROP CONSTRAINT task_state_check;
ALTER TABLE workflow.task ADD CONSTRAINT task_state_check CHECK(state IN ('OPEN','DOING','WAITING_EVIDENCE','REVIEW','DONE','CANCELLED'));
ALTER TABLE workflow.task ADD COLUMN description text NOT NULL DEFAULT '',ADD COLUMN requires_evidence boolean NOT NULL DEFAULT false;
GRANT INSERT(description,requires_evidence) ON workflow.task TO app_api;
ALTER TABLE workflow.plan ADD COLUMN objectives text NOT NULL DEFAULT '',ADD COLUMN risks text NOT NULL DEFAULT '',ADD COLUMN next_evaluation_at timestamptz;
CREATE FUNCTION workflow.can_task(tid uuid,write_access boolean DEFAULT false) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM workflow.task t JOIN workflow.plan p ON p.id=t.plan_id WHERE t.id=tid AND workflow.can_plan(p.id,write_access)
 AND (identity.context()='INTERNAL' OR t.assigned_to=identity.actor() OR
 (t.visibility='ENTERPRISE' AND EXISTS(SELECT 1 FROM identity.effective_assignments(identity.actor()) g WHERE g.role='GESTOR_STARTUP' AND g.startup_id=p.startup_id))))
$$;
DROP POLICY task_read ON workflow.task;
CREATE FUNCTION workflow.company_manager(pid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM workflow.plan p JOIN identity.effective_assignments(identity.actor()) g ON g.startup_id=p.startup_id WHERE p.id=pid AND g.role='GESTOR_STARTUP' AND workflow.can_plan(pid))
$$;
CREATE POLICY task_read ON workflow.task FOR SELECT TO app_api USING(workflow.can_plan(plan_id) AND
 (identity.context()='INTERNAL' OR assigned_to=identity.actor() OR
 (visibility='ENTERPRISE' AND workflow.company_manager(plan_id))));

ALTER TABLE captacao.attachment ADD COLUMN task_id uuid REFERENCES workflow.task(id),ADD COLUMN supplement_id uuid REFERENCES captacao.supplement(id);
ALTER TABLE captacao.attachment DROP CONSTRAINT attachment_one_parent;
ALTER TABLE captacao.attachment ADD CONSTRAINT attachment_one_parent CHECK(num_nonnulls(submission_id,document_request_id,task_id,supplement_id)=1);
ALTER FUNCTION captacao.can_attachment(uuid,boolean) RENAME TO can_attachment_022;
CREATE FUNCTION captacao.can_attachment(aid uuid,write_access boolean DEFAULT false) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT captacao.can_attachment_022(aid,write_access) OR EXISTS(SELECT 1 FROM captacao.attachment a WHERE a.id=aid AND a.task_id IS NOT NULL AND workflow.can_task(a.task_id,write_access))
 OR EXISTS(SELECT 1 FROM captacao.attachment a JOIN captacao.supplement x ON x.id=a.supplement_id WHERE a.id=aid AND (x.created_by=identity.actor() OR (NOT write_access AND captacao.can_process(x.submission_id))))
$$;
-- PostgreSQL policies store function OIDs; explicitly bind the new wrapper.
DROP POLICY attachment_read ON captacao.attachment;
CREATE POLICY attachment_read ON captacao.attachment FOR SELECT TO app_api USING(captacao.can_attachment(id));
CREATE FUNCTION captacao.register_supplement_attachment(supid uuid,object_name text,file_name text,file_size bigint,file_hash text,file_mime text,request uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE result uuid;
BEGIN
 PERFORM 1 FROM captacao.process p JOIN captacao.supplement x ON x.submission_id=p.submission_id WHERE x.id=supid AND x.created_by=identity.actor() AND p.stage='COMPLEMENT_REQUIRED' FOR UPDATE OF p;
 IF NOT FOUND THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 IF file_mime NOT IN ('application/pdf','image/png','image/jpeg') OR length(file_name)>200 OR (SELECT count(*) FROM captacao.attachment WHERE supplement_id=supid)>=20 THEN RAISE EXCEPTION 'INVALID_ATTACHMENT' USING ERRCODE='22023'; END IF;
 INSERT INTO captacao.attachment(supplement_id,question_id,object_key,name,size,sha256,mime,state,uploaded_by) VALUES(supid,'supplement',object_name,file_name,file_size,file_hash,file_mime,'CLEAN',identity.actor()) RETURNING id INTO result;
 PERFORM identity.security_event('SUPPLEMENT_SUBMITTED',(SELECT submission_id::text FROM captacao.supplement WHERE id=supid),request);RETURN result;
END $$;
DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('captacao.prospect_status(uuid)'::regprocedure) INTO definition;
 definition:=replace(definition,'''body'',x.body,''createdAt'',x.created_at','''body'',x.body,''createdAt'',x.created_at,''evidence'',coalesce((SELECT jsonb_agg(jsonb_build_object(''id'',a.id,''name'',a.name)) FROM captacao.attachment a WHERE a.supplement_id=x.id AND a.state=''CLEAN''),''[]''::jsonb)');EXECUTE definition;
END $$;
CREATE FUNCTION captacao.register_task_attachment(tid uuid,object_name text,file_name text,file_size bigint,file_hash text,file_mime text,request uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE result uuid;
BEGIN
 PERFORM 1 FROM workflow.task WHERE id=tid AND state IN ('OPEN','DOING','WAITING_EVIDENCE') FOR UPDATE;
 IF NOT FOUND OR NOT workflow.can_task(tid,true) THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 IF file_mime NOT IN ('application/pdf','image/png','image/jpeg') OR length(file_name)>200 OR (SELECT count(*) FROM captacao.attachment WHERE task_id=tid)>=20 THEN RAISE EXCEPTION 'INVALID_ATTACHMENT' USING ERRCODE='22023'; END IF;
 INSERT INTO captacao.attachment(task_id,question_id,object_key,name,size,sha256,mime,state,uploaded_by) VALUES(tid,'evidence',object_name,file_name,file_size,file_hash,file_mime,'CLEAN',identity.actor()) RETURNING id INTO result;
 PERFORM identity.security_event('TASK_EVIDENCE_SUBMITTED',tid::text,request);RETURN result;
END $$;
ALTER FUNCTION workflow.transition(text,uuid,text,integer,text,uuid) RENAME TO transition_022;
DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('workflow.transition_022(text,uuid,text,integer,text,uuid)'::regprocedure) INTO definition;
 definition:=replace(definition,'IF NOT FOUND OR EXISTS(SELECT 1 FROM workflow.evaluation_revision',
 'IF NOT FOUND OR (SELECT superseded_by FROM adtis.analysis WHERE id=original.analysis_id) IS NOT NULL OR EXISTS(SELECT 1 FROM workflow.evaluation_revision');
 definition:=replace(definition,'INSERT INTO adtis.analysis(id,startup_id,assigned_to,criteria_version,engine_version,triage)',
 'UPDATE adtis.analysis SET superseded_by=analysis_id,revision=revision+1,updated_at=now() WHERE id=original.analysis_id;
   INSERT INTO adtis.analysis(id,startup_id,assigned_to,criteria_version,engine_version,triage)');
 EXECUTE definition;
END $$;
CREATE FUNCTION workflow.transition(kind_name text,tid uuid,next_state text,expected_revision integer,reason text,request uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t workflow.task;p workflow.plan;
BEGIN
 IF kind_name<>'task' THEN
  IF kind_name='plan' AND EXISTS(SELECT 1 FROM workflow.task WHERE plan_id=tid AND state NOT IN ('DONE','CANCELLED')) THEN RAISE EXCEPTION 'OPEN_TASKS' USING ERRCODE='23514'; END IF;
  RETURN workflow.transition_022(kind_name,tid,next_state,expected_revision,reason,request);
 END IF;
 SELECT * INTO t FROM workflow.task WHERE id=tid FOR UPDATE;
 SELECT * INTO p FROM workflow.plan WHERE id=t.plan_id AND state='ACTIVE' FOR UPDATE;
 IF NOT FOUND OR NOT workflow.can_task(tid,true) THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 IF t.revision IS DISTINCT FROM expected_revision OR reason IS NULL OR length(trim(reason)) NOT BETWEEN 8 AND 2000 THEN RAISE EXCEPTION 'STALE_REVISION_OR_REASON' USING ERRCODE='23514'; END IF;
 IF next_state IS NULL OR next_state=t.state OR NOT (
  (t.state IN ('OPEN','DOING','WAITING_EVIDENCE') AND next_state IN ('DOING','WAITING_EVIDENCE','REVIEW','DONE','CANCELLED')) OR
  (t.state='REVIEW' AND next_state IN ('DONE','WAITING_EVIDENCE','CANCELLED'))
 ) THEN RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE='23514'; END IF;
 IF (t.state='REVIEW' OR next_state='CANCELLED' OR (next_state='DONE' AND t.requires_evidence)) AND NOT identity.can_startup('workflow.manage',p.startup_id) THEN RAISE EXCEPTION 'REVIEWER_REQUIRED' USING ERRCODE='42501'; END IF;
 IF (next_state='REVIEW' OR (next_state='DONE' AND t.requires_evidence)) AND NOT EXISTS(SELECT 1 FROM captacao.attachment WHERE task_id=tid AND state='CLEAN') THEN RAISE EXCEPTION 'EVIDENCE_REQUIRED' USING ERRCODE='23514'; END IF;
 UPDATE workflow.task SET state=next_state,revision=revision+1 WHERE id=tid;
 INSERT INTO workflow.state_event(kind,target,startup_id,startup_reference,previous_state,next_state,reason,actor_id) VALUES('task',tid,p.startup_id,p.startup_reference,t.state,next_state,reason,identity.actor());
 PERFORM identity.security_event('TASK_'||next_state,tid::text,request);
 RETURN jsonb_build_object('id',tid,'state',next_state,'revision',t.revision+1);
END $$;
CREATE TABLE workflow.goal(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),plan_id uuid NOT NULL REFERENCES workflow.plan(id),title text NOT NULL CHECK(length(title) BETWEEN 1 AND 200),
 indicator text NOT NULL CHECK(length(indicator) BETWEEN 1 AND 200),unit text NOT NULL CHECK(length(unit) BETWEEN 1 AND 40),
 baseline numeric NOT NULL,target numeric NOT NULL,current_value numeric NOT NULL,due_at timestamptz,
 state text NOT NULL DEFAULT 'ACTIVE' CHECK(state IN ('ACTIVE','COMPLETED','CANCELLED')),revision integer NOT NULL DEFAULT 1,
 created_by text NOT NULL REFERENCES adtis.app_user(id),created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE workflow.mentor(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),name text NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 100),
 specialties text NOT NULL CHECK(length(trim(specialties)) BETWEEN 3 AND 2000),availability text NOT NULL CHECK(length(availability) BETWEEN 1 AND 2000),
 active boolean NOT NULL DEFAULT true,created_by text NOT NULL REFERENCES adtis.app_user(id),created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE workflow.meeting(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),plan_id uuid NOT NULL REFERENCES workflow.plan(id),mentor_id uuid REFERENCES workflow.mentor(id),
 kind text NOT NULL CHECK(kind IN ('MEETING','MENTORING')),title text NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 200),
 starts_at timestamptz NOT NULL,ends_at timestamptz NOT NULL,objectives text NOT NULL CHECK(length(trim(objectives)) BETWEEN 8 AND 2000),participants text NOT NULL CHECK(length(trim(participants)) BETWEEN 3 AND 2000),
 state text NOT NULL DEFAULT 'SCHEDULED' CHECK(state IN ('SCHEDULED','COMPLETED','CANCELLED')),minutes text,recommendations text,deliverables text,
 revision integer NOT NULL DEFAULT 1,created_by text NOT NULL REFERENCES adtis.app_user(id),created_at timestamptz NOT NULL DEFAULT now(),
 CHECK(ends_at>starts_at),CHECK((kind='MENTORING')=(mentor_id IS NOT NULL)));
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['goal','mentor','meeting'] LOOP
  EXECUTE format('ALTER TABLE workflow.%I ENABLE ROW LEVEL SECURITY',t);EXECUTE format('ALTER TABLE workflow.%I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('CREATE POLICY owner_only ON workflow.%I TO app_migrator USING(true) WITH CHECK(true)',t);
 END LOOP;
END $$;
CREATE POLICY goal_read ON workflow.goal FOR SELECT TO app_api USING(workflow.can_plan(plan_id) AND (identity.context()='INTERNAL' OR workflow.company_manager(plan_id)));
CREATE POLICY meeting_read ON workflow.meeting FOR SELECT TO app_api USING(workflow.can_plan(plan_id) AND (identity.context()='INTERNAL' OR workflow.company_manager(plan_id)));
DROP POLICY interaction_read ON workflow.interaction;
CREATE POLICY interaction_read ON workflow.interaction FOR SELECT TO app_api USING(workflow.can_plan(plan_id) AND (identity.context()='INTERNAL' OR (visibility='ENTERPRISE' AND workflow.company_manager(plan_id))));
CREATE FUNCTION workflow.can_read_mentors() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT identity.context()='INTERNAL' AND EXISTS(SELECT 1 FROM identity.effective_assignments(identity.actor()) a WHERE a.context='INTERNAL' AND 'workflow.manage'=ANY(a.actions))
$$;
CREATE POLICY mentor_read ON workflow.mentor FOR SELECT TO app_api USING(workflow.can_read_mentors());
GRANT SELECT ON workflow.goal,workflow.mentor,workflow.meeting TO app_api;
CREATE FUNCTION workflow.record_goal(pid uuid,body jsonb,request uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE p workflow.plan;result uuid;
BEGIN
 SELECT * INTO p FROM workflow.plan WHERE id=pid AND state='ACTIVE' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002'; END IF;
 PERFORM identity.require_permission('workflow.manage',p.startup_id);
 INSERT INTO workflow.goal(plan_id,title,indicator,unit,baseline,target,current_value,due_at,created_by)
 VALUES(pid,body->>'title',body->>'indicator',body->>'unit',(body->>'baseline')::numeric,(body->>'target')::numeric,(body->>'baseline')::numeric,(body->>'dueAt')::timestamptz,identity.actor()) RETURNING id INTO result;
 PERFORM identity.security_event('GOAL_CREATED',result::text,request);RETURN result;
END $$;
CREATE FUNCTION workflow.update_goal(gid uuid,new_value numeric,next_state text,expected_revision integer,reason text,request uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE g workflow.goal;p workflow.plan;
BEGIN
 SELECT * INTO g FROM workflow.goal WHERE id=gid FOR UPDATE;SELECT * INTO p FROM workflow.plan WHERE id=g.plan_id AND state='ACTIVE';
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002'; END IF;
 PERFORM identity.require_permission('workflow.manage',p.startup_id);
 IF g.state<>'ACTIVE' OR g.revision IS DISTINCT FROM expected_revision OR next_state IS NULL OR next_state NOT IN ('ACTIVE','COMPLETED','CANCELLED') OR reason IS NULL OR length(trim(reason))<8 THEN RAISE EXCEPTION 'INVALID_GOAL_UPDATE' USING ERRCODE='23514'; END IF;
 UPDATE workflow.goal SET current_value=new_value,state=next_state,revision=revision+1 WHERE id=gid;
 INSERT INTO workflow.state_event(kind,target,startup_id,startup_reference,previous_state,next_state,reason,actor_id) VALUES('goal',gid,p.startup_id,p.startup_reference,g.state,next_state,reason,identity.actor());
 PERFORM identity.security_event('GOAL_UPDATED',gid::text,request);
END $$;
CREATE FUNCTION workflow.record_mentor(body jsonb,request uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE result uuid;
BEGIN
 PERFORM identity.require_any_permission('workflow.manage');
 INSERT INTO workflow.mentor(name,specialties,availability,created_by) VALUES(body->>'name',body->>'specialties',body->>'availability',identity.actor()) RETURNING id INTO result;
 PERFORM identity.security_event('MENTOR_CREATED',result::text,request);RETURN result;
END $$;
CREATE FUNCTION workflow.schedule_meeting(pid uuid,body jsonb,request uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE p workflow.plan;result uuid;mid uuid:=(body->>'mentorId')::uuid;
BEGIN
 SELECT * INTO p FROM workflow.plan WHERE id=pid AND state='ACTIVE' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002'; END IF;
 PERFORM identity.require_permission('workflow.manage',p.startup_id);
 IF mid IS NOT NULL THEN
  PERFORM pg_advisory_xact_lock(hashtext('mentor:'||mid));
  IF NOT EXISTS(SELECT 1 FROM workflow.mentor WHERE id=mid AND active) OR EXISTS(SELECT 1 FROM workflow.meeting WHERE mentor_id=mid AND state='SCHEDULED' AND starts_at<(body->>'endsAt')::timestamptz AND ends_at>(body->>'startsAt')::timestamptz) THEN RAISE EXCEPTION 'MENTOR_UNAVAILABLE' USING ERRCODE='23514'; END IF;
 END IF;
 INSERT INTO workflow.meeting(plan_id,mentor_id,kind,title,starts_at,ends_at,objectives,participants,created_by)
 VALUES(pid,mid,CASE WHEN mid IS NULL THEN 'MEETING' ELSE 'MENTORING' END,body->>'title',(body->>'startsAt')::timestamptz,(body->>'endsAt')::timestamptz,body->>'objectives',body->>'participants',identity.actor()) RETURNING id INTO result;
 PERFORM identity.security_event('MEETING_SCHEDULED',result::text,request);RETURN result;
END $$;
CREATE FUNCTION workflow.complete_meeting(mid uuid,body jsonb,request uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE m workflow.meeting;sid uuid;
BEGIN
 SELECT * INTO m FROM workflow.meeting WHERE id=mid FOR UPDATE;SELECT startup_id INTO sid FROM workflow.plan WHERE id=m.plan_id;
 PERFORM identity.require_permission('workflow.manage',sid);
 IF m.state<>'SCHEDULED' OR m.revision IS DISTINCT FROM (body->>'revision')::integer OR body->>'state' IS NULL OR body->>'state' NOT IN ('COMPLETED','CANCELLED') THEN RAISE EXCEPTION 'INVALID_MEETING_STATE' USING ERRCODE='23514'; END IF;
 IF body->>'state'='COMPLETED' AND (length(trim(coalesce(body->>'minutes','')))<8 OR length(trim(coalesce(body->>'recommendations','')))<8 OR length(trim(coalesce(body->>'deliverables','')))<3) THEN RAISE EXCEPTION 'MEETING_REPORT_REQUIRED' USING ERRCODE='23514'; END IF;
 UPDATE workflow.meeting SET state=body->>'state',minutes=body->>'minutes',recommendations=body->>'recommendations',deliverables=body->>'deliverables',revision=revision+1 WHERE id=mid;
 INSERT INTO workflow.interaction(plan_id,kind,body,actor_id,visibility) VALUES(m.plan_id,'MEETING',m.title||': '||coalesce(body->>'minutes','Cancelada'),identity.actor(),'ENTERPRISE');
 PERFORM identity.security_event('MEETING_'||(body->>'state'),mid::text,request);
END $$;
DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('workflow.schedule_meeting(uuid,jsonb,uuid)'::regprocedure) INTO definition;
 definition:=replace(definition,'PERFORM identity.require_permission(''workflow.manage'',p.startup_id);',
 'IF identity.context()=''ENTERPRISE'' THEN
  PERFORM identity.require_permission(''enterprise.meeting.schedule'',p.startup_id);
  IF NOT workflow.company_manager(pid) OR mid IS NOT NULL THEN RAISE EXCEPTION ''FORBIDDEN'' USING ERRCODE=''42501''; END IF;
 ELSE PERFORM identity.require_permission(''workflow.manage'',p.startup_id); END IF;');EXECUTE definition;
END $$;

ALTER TABLE workflow.notification ADD COLUMN priority text NOT NULL DEFAULT 'NORMAL' CHECK(priority IN ('NORMAL','HIGH'));
CREATE OR REPLACE FUNCTION workflow.can_notification(nid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM workflow.notification n WHERE n.id=nid AND n.user_id=identity.actor() AND
 CASE WHEN n.kind='account' THEN identity.can('account.read') OR identity.can('enterprise.collaborator.manage',n.startup_reference)
 WHEN n.kind='application' THEN captacao.can_process(n.target) OR EXISTS(SELECT 1 FROM captacao.submission s WHERE s.id=n.target AND s.author_id=identity.actor())
 WHEN n.kind='task' THEN workflow.can_task(n.target)
 WHEN n.startup_reference IS NULL THEN identity.context()='INTERNAL' AND identity.can('account.read')
 ELSE EXISTS(SELECT 1 FROM adtis.startup s WHERE s.id=n.startup_reference AND
 (identity.can_startup('workflow.read',s.id) OR identity.can_startup('evaluation.read',s.id) OR
 (n.kind='document' AND identity.can('enterprise.document.read',s.id)) OR
 (n.kind='result' AND identity.can('enterprise.results.read',s.id)) OR
 (n.kind IN ('plan','goal','meeting','profile') AND identity.can('enterprise.workflow.read',s.id) AND EXISTS(SELECT 1 FROM identity.effective_assignments(identity.actor()) g WHERE g.role='GESTOR_STARTUP' AND g.startup_id=s.id)))) END)
$$;
DROP POLICY notification_read ON workflow.notification;
CREATE POLICY notification_read ON workflow.notification FOR SELECT TO app_api USING(workflow.can_notification(id));
CREATE FUNCTION workflow.emit_notification(kind_value text,target_value uuid,sid uuid,event_key text,enterprise_visible boolean DEFAULT false,priority_value text DEFAULT 'NORMAL') RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE uid text;
BEGIN
 FOR uid IN
  SELECT a.assigned_to FROM adtis.analysis a WHERE a.startup_id=sid
  UNION SELECT p.owner_id FROM workflow.plan p WHERE p.startup_id=sid
  UNION SELECT p.responsible_id FROM captacao.process p WHERE kind_value='application' AND p.submission_id=target_value
  UNION SELECT a.user_id FROM identity.assignment a WHERE a.role='SUPERADMIN' AND a.revoked_at IS NULL
  UNION SELECT m.user_id FROM identity.membership m WHERE enterprise_visible AND m.startup_id=sid AND m.active
  UNION SELECT s.author_id FROM captacao.submission s WHERE enterprise_visible AND kind_value='application' AND s.id=target_value
  UNION SELECT t.assigned_to FROM workflow.task t WHERE kind_value='task' AND t.id=target_value
 LOOP
  IF uid IS NOT NULL AND uid IS DISTINCT FROM identity.actor() AND identity.is_active(uid) THEN
   INSERT INTO workflow.notification(user_id,startup_reference,kind,target,dedupe,priority) VALUES(uid,sid,kind_value,target_value,event_key||':'||uid,priority_value) ON CONFLICT(dedupe) DO NOTHING;
  END IF;
 END LOOP;
END $$;
CREATE FUNCTION workflow.notify_process() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 PERFORM workflow.emit_notification('application',NEW.submission_id,(SELECT startup_id FROM captacao.submission WHERE id=NEW.submission_id),'process:'||NEW.id,true);
 RETURN NEW;
END $$;
CREATE TRIGGER notify_process AFTER INSERT ON captacao.process_event FOR EACH ROW EXECUTE FUNCTION workflow.notify_process();
CREATE FUNCTION workflow.notify_audit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE sid uuid;tid uuid;kind_value text;visible boolean:=false;
BEGIN
 IF NEW.target !~ '^[a-f0-9-]{36}$' THEN RETURN NEW; END IF;
 tid:=NEW.target::uuid;
 IF NEW.action IN ('SUBMISSION_SUBMIT','CAPTURE_SAVED','SUPPLEMENT_SUBMITTED') THEN
  SELECT startup_id INTO sid FROM captacao.submission WHERE id=tid AND state='SUBMITTED';
  IF NOT FOUND THEN RETURN NEW; END IF;kind_value:='application';
 ELSIF NEW.action='COMPANY_PROFILE_UPDATED' THEN sid:=tid;kind_value:='profile';
 ELSIF NEW.action='EVALUATOR_ASSIGNED' THEN SELECT startup_id INTO sid FROM adtis.analysis WHERE id=tid;kind_value:='assignment';
 ELSIF NEW.action='EVALUATION_REOPEN_REQUESTED' THEN SELECT startup_id INTO sid FROM workflow.evaluation_revision WHERE id=tid;kind_value:='revision';
 ELSIF NEW.action LIKE 'TASK_%' THEN SELECT p.startup_id INTO sid FROM workflow.task t JOIN workflow.plan p ON p.id=t.plan_id WHERE t.id=tid;kind_value:='task';visible:=true;
 ELSIF NEW.action LIKE 'GOAL_%' THEN SELECT p.startup_id INTO sid FROM workflow.goal g JOIN workflow.plan p ON p.id=g.plan_id WHERE g.id=tid;kind_value:='goal';visible:=true;
 ELSIF NEW.action LIKE 'MEETING_%' THEN SELECT p.startup_id INTO sid FROM workflow.meeting m JOIN workflow.plan p ON p.id=m.plan_id WHERE m.id=tid;kind_value:='meeting';visible:=true;
 ELSIF NEW.action='RESULT_PUBLISHED' THEN SELECT startup_id INTO sid FROM workflow.result_release WHERE id=tid;kind_value:='result';visible:=true;
 ELSIF NEW.action='EVIDENCE_REGISTERED' THEN
  SELECT d.startup_id,a.document_request_id INTO sid,tid FROM captacao.attachment a JOIN workflow.document_request d ON d.id=a.document_request_id WHERE a.id=tid;kind_value:='document';
 ELSE RETURN NEW; END IF;
 IF sid IS NOT NULL OR kind_value='application' THEN PERFORM workflow.emit_notification(kind_value,tid,sid,TG_TABLE_SCHEMA||':'||TG_TABLE_NAME||':'||NEW.id,visible); END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER notify_audit AFTER INSERT ON adtis.audit_event FOR EACH ROW EXECUTE FUNCTION workflow.notify_audit();
CREATE TRIGGER notify_security_event AFTER INSERT ON identity.security_event FOR EACH ROW EXECUTE FUNCTION workflow.notify_audit();
CREATE FUNCTION workflow.notify_activation() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF NEW.consumed_at IS NOT NULL AND OLD.consumed_at IS NULL AND NEW.issued_by IS NOT NULL THEN
  INSERT INTO workflow.notification(user_id,startup_reference,kind,target,dedupe) VALUES(NEW.issued_by,nullif(NEW.template->>'startupId','')::uuid,'account',NEW.id,'activation:'||NEW.id) ON CONFLICT(dedupe) DO NOTHING;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER notify_activation AFTER UPDATE ON identity.access_token FOR EACH ROW EXECUTE FUNCTION workflow.notify_activation();
CREATE FUNCTION workflow.refresh_deadlines() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t record;
BEGIN
 FOR t IN SELECT x.id,x.due_at,p.startup_id FROM workflow.task x JOIN workflow.plan p ON p.id=x.plan_id
 WHERE x.state NOT IN ('DONE','CANCELLED') AND p.state='ACTIVE' AND x.due_at<now()+interval '2 days' AND workflow.can_task(x.id) LOOP
  INSERT INTO workflow.notification(user_id,startup_reference,kind,target,dedupe,priority)
   VALUES(identity.actor(),t.startup_id,'task',t.id,'due:'||t.id||':'||t.due_at||':'||(t.due_at<now())||':'||identity.actor(),CASE WHEN t.due_at<now() THEN 'HIGH' ELSE 'NORMAL' END) ON CONFLICT(dedupe) DO NOTHING;
 END LOOP;
END $$;
CREATE FUNCTION workflow.update_plan_details(pid uuid,body jsonb,request uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE p workflow.plan;
BEGIN
 SELECT * INTO p FROM workflow.plan WHERE id=pid AND state='ACTIVE' FOR UPDATE;
 PERFORM identity.require_permission('workflow.manage',p.startup_id);
 IF NOT FOUND OR p.revision IS DISTINCT FROM (body->>'revision')::integer OR length(coalesce(body->>'objectives',''))>10000 OR length(coalesce(body->>'risks',''))>10000 THEN RAISE EXCEPTION 'INVALID_PLAN_OR_REVISION' USING ERRCODE='23514'; END IF;
 UPDATE workflow.plan SET objectives=coalesce(body->>'objectives',''),risks=coalesce(body->>'risks',''),next_evaluation_at=(body->>'nextEvaluationAt')::timestamptz,revision=revision+1 WHERE id=pid;
 PERFORM identity.security_event('PLAN_UPDATED',pid::text,request);
END $$;
ALTER FUNCTION identity.cached_response(text,uuid) RENAME TO cached_response_022;
CREATE FUNCTION identity.cached_response(route_name text,key_value uuid) RETURNS SETOF adtis.idempotency_record LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE item adtis.idempotency_record;parts text[];sid uuid;pid uuid;action_name text;
BEGIN
 IF identity.actor() IS NULL THEN RAISE EXCEPTION 'SESSION_REQUIRED' USING ERRCODE='28000'; END IF;
 SELECT * INTO item FROM adtis.idempotency_record WHERE actor_id=identity.actor() AND route=route_name AND key=key_value;
 IF NOT FOUND THEN RETURN; END IF;
 IF route_name ~ '^POST /api/portal/startups/[a-f0-9-]{36}/reevaluation$' THEN
  parts:=regexp_match(route_name,'/startups/([a-f0-9-]{36})/');PERFORM identity.require_permission('enterprise.evaluation.request',parts[1]::uuid);PERFORM identity.require_permission('enterprise.results.read',parts[1]::uuid);
 ELSIF route_name='POST /api/identity/permission-groups' THEN PERFORM identity.require_permission('role.grant');PERFORM identity.require_permission('account.read');
 ELSIF route_name ~ '^POST /api/journey/submissions/[a-f0-9-]{36}/(assign|advance|interviews|decision|supplements)$' THEN
  parts:=regexp_match(route_name,'/submissions/([a-f0-9-]{36})/(.*)$');sid:=parts[1]::uuid;
  IF parts[2]='supplements' THEN PERFORM captacao.prospect_status(sid);
  ELSE
   action_name:=CASE parts[2] WHEN 'assign' THEN 'captacao.assign' WHEN 'decision' THEN 'captacao.decide' ELSE 'captacao.triage' END;
   IF NOT captacao.can_process(sid,action_name) OR NOT captacao.can_process(sid) THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
   IF action_name IN ('captacao.assign','captacao.decide') THEN PERFORM identity.require_permission(action_name,(SELECT startup_id FROM captacao.submission WHERE id=sid)); END IF;
  END IF;
 ELSIF route_name ~ '^POST /api/journey/interviews/[a-f0-9-]{36}/complete$' THEN
  parts:=regexp_match(route_name,'/interviews/([a-f0-9-]{36})/');SELECT submission_id INTO sid FROM captacao.interview WHERE id=parts[1]::uuid;
  IF NOT captacao.can_process(sid,'captacao.triage') OR NOT captacao.can_process(sid) THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 ELSIF route_name='POST /api/v2/campaigns' THEN PERFORM identity.require_permission('questionnaire.publish');PERFORM identity.require_permission('questionnaire.read');
 ELSIF route_name='POST /api/development/mentors' THEN PERFORM identity.require_any_permission('workflow.manage');
 ELSIF route_name ~ '^POST /api/development/plans/[a-f0-9-]{36}/(goals|meetings|details)$' THEN
  parts:=regexp_match(route_name,'/plans/([a-f0-9-]{36})/');pid:=parts[1]::uuid;
 ELSIF route_name ~ '^POST /api/development/(goals|meetings)/[a-f0-9-]{36}/update$' THEN
  parts:=regexp_match(route_name,'/development/(goals|meetings)/([a-f0-9-]{36})/');
  IF parts[1]='goals' THEN SELECT plan_id INTO pid FROM workflow.goal WHERE id=parts[2]::uuid;
  ELSE SELECT plan_id INTO pid FROM workflow.meeting WHERE id=parts[2]::uuid;END IF;
 ELSIF route_name='POST /api/files' THEN
  IF NOT captacao.can_attachment((item.response->>'id')::uuid,true) OR NOT captacao.can_attachment((item.response->>'id')::uuid) THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 ELSIF route_name ~ '^POST /api/identity/accounts/[^/]+/(edit|state|sessions|principal)$' THEN
  parts:=regexp_match(route_name,'/accounts/([^/]+)/(edit|state|sessions|principal)$');PERFORM identity.require_permission(CASE parts[2] WHEN 'sessions' THEN 'account.sessions.revoke' WHEN 'principal' THEN 'principal.manage' ELSE 'account.status' END);PERFORM identity.require_permission('account.read');
  IF NOT identity.manages_account(parts[1]) THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 ELSE RETURN QUERY SELECT * FROM identity.cached_response_022(route_name,key_value);RETURN; END IF;
 IF pid IS NOT NULL THEN
  SELECT startup_id INTO sid FROM workflow.plan WHERE id=pid;
  IF identity.context()='ENTERPRISE' AND route_name ~ '/meetings$' THEN PERFORM identity.require_permission('enterprise.meeting.schedule',sid);PERFORM identity.require_permission('enterprise.workflow.read',sid);
  ELSE PERFORM identity.require_permission('workflow.manage',sid);PERFORM identity.require_permission('workflow.read',sid);END IF;
 END IF;
 IF item.authorization_context IS NOT NULL AND item.authorization_context IS DISTINCT FROM identity.snapshot()->'activeContext' THEN RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT' USING ERRCODE='23514'; END IF;
 RETURN NEXT item;
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA captacao,workflow,identity FROM PUBLIC,app_api,app_auth;
INSERT INTO adtis.schema_migration(version) VALUES('023_continuous_development');
