SET search_path=pg_catalog;
INSERT INTO identity.permission VALUES ('captacao.assign','INTERNAL',false,true,true),('captacao.decide','INTERNAL',false,true,true);
UPDATE identity.assignment SET actions=actions||ARRAY['captacao.assign','captacao.decide'] WHERE role='SUPERADMIN' AND parent_id IS NULL;

CREATE TABLE captacao.campaign(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),publication_id uuid NOT NULL UNIQUE REFERENCES captacao.publication(id),
 name text NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 200),objective text NOT NULL CHECK(length(objective) BETWEEN 8 AND 2000),
 description text NOT NULL DEFAULT '',audience text NOT NULL DEFAULT '',criteria text NOT NULL DEFAULT '',
 responsible_id text NOT NULL REFERENCES adtis.app_user(id),created_by text NOT NULL REFERENCES adtis.app_user(id),created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE captacao.process(
 submission_id uuid PRIMARY KEY REFERENCES captacao.submission(id),responsible_id text REFERENCES adtis.app_user(id),
 stage text NOT NULL DEFAULT 'RECEIVED' CHECK(stage IN ('RECEIVED','IN_TRIAGE','COMPLEMENT_REQUIRED','READY_FOR_INTERVIEW','INTERVIEW_SCHEDULED','INTERVIEW_DONE','AWAITING_DECISION','ADMITTED','NOT_ADMITTED','CLOSED')),
 revision integer NOT NULL DEFAULT 1,decision text CHECK(decision IN ('ADMIT','COMPLEMENT','DEFER','REJECT','REFER')),
 justification text,decided_by text REFERENCES adtis.app_user(id),decided_at timestamptz,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE captacao.process_event(
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,submission_id uuid NOT NULL REFERENCES captacao.submission(id),
 kind text NOT NULL,previous_stage text,next_stage text,reason text NOT NULL,actor_id text NOT NULL REFERENCES adtis.app_user(id),created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE captacao.interview(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),submission_id uuid NOT NULL REFERENCES captacao.submission(id),
 starts_at timestamptz NOT NULL,participants text NOT NULL CHECK(length(trim(participants)) BETWEEN 3 AND 2000),agenda text NOT NULL CHECK(length(trim(agenda)) BETWEEN 8 AND 2000),
 minutes text,survey jsonb,opinion text,evidence text,completed_at timestamptz,created_by text NOT NULL REFERENCES adtis.app_user(id),created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE captacao.supplement(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),submission_id uuid NOT NULL REFERENCES captacao.submission(id),
 body text NOT NULL CHECK(length(trim(body)) BETWEEN 8 AND 10000),created_by text NOT NULL REFERENCES adtis.app_user(id),created_at timestamptz NOT NULL DEFAULT now());
INSERT INTO captacao.process(submission_id) SELECT id FROM captacao.submission ON CONFLICT DO NOTHING;
CREATE FUNCTION captacao.initialize_process() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN INSERT INTO captacao.process(submission_id) VALUES(NEW.id);RETURN NEW;END $$;
CREATE TRIGGER initialize_process AFTER INSERT ON captacao.submission FOR EACH ROW EXECUTE FUNCTION captacao.initialize_process();

CREATE FUNCTION captacao.can_process(sid uuid,action_name text DEFAULT 'captacao.read') RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT action_name IN ('captacao.read','captacao.triage','captacao.assign','captacao.decide') AND EXISTS(
 SELECT 1 FROM captacao.submission s JOIN captacao.process p ON p.submission_id=s.id
 WHERE s.id=sid AND identity.actor() IS NOT NULL AND identity.context()='INTERNAL'
 AND CASE WHEN s.startup_id IS NULL THEN identity.can(action_name) ELSE identity.can_startup(action_name,s.startup_id) END
 AND (identity.can('superadmin.manage') OR (s.state='SUBMITTED' AND
 (p.responsible_id=identity.actor() OR identity.manages_account(p.responsible_id)
  OR (s.startup_id IS NOT NULL AND EXISTS(SELECT 1 FROM identity.effective_assignments(identity.actor()) a WHERE a.role<>'ANALISTA' AND a.startup_id=s.startup_id)))))
 )
$$;
CREATE OR REPLACE FUNCTION captacao.can_submission(sid uuid,write_access boolean DEFAULT false) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT captacao.can_respond(sid,write_access) OR captacao.can_process(sid,CASE WHEN write_access THEN 'captacao.triage' ELSE 'captacao.read' END)
 OR EXISTS(SELECT 1 FROM captacao.submission s WHERE s.id=sid AND s.author_id=identity.actor() AND s.startup_id IS NOT NULL
 AND identity.can(CASE WHEN write_access THEN 'enterprise.submission.write' ELSE 'enterprise.submission.read' END,s.startup_id))
$$;
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['campaign','process','process_event','interview','supplement'] LOOP
  EXECUTE format('ALTER TABLE captacao.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE captacao.%I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('CREATE POLICY owner_only ON captacao.%I TO app_migrator USING(true) WITH CHECK(true)',t);
 END LOOP;
END $$;
CREATE POLICY campaign_read ON captacao.campaign FOR SELECT TO app_api USING(identity.can('questionnaire.read'));
CREATE POLICY process_read ON captacao.process FOR SELECT TO app_api USING(captacao.can_process(submission_id));
CREATE POLICY process_event_read ON captacao.process_event FOR SELECT TO app_api USING(captacao.can_process(submission_id));
CREATE POLICY interview_read ON captacao.interview FOR SELECT TO app_api USING(captacao.can_process(submission_id));
CREATE POLICY supplement_read ON captacao.supplement FOR SELECT TO app_api USING(captacao.can_process(submission_id) OR EXISTS(SELECT 1 FROM captacao.submission s WHERE s.id=submission_id AND s.author_id=identity.actor()));
GRANT SELECT ON captacao.campaign,captacao.process,captacao.process_event,captacao.interview,captacao.supplement TO app_api;

CREATE FUNCTION captacao.assign_process(sid uuid,uid text,expected_revision integer,reason text,request uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE p captacao.process;s captacao.submission;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));
 SELECT * INTO p FROM captacao.process WHERE submission_id=sid FOR UPDATE;
 SELECT * INTO s FROM captacao.submission WHERE id=sid;
 IF NOT captacao.can_process(sid,'captacao.assign') THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 PERFORM identity.require_permission('captacao.assign',s.startup_id);
 IF p.revision IS DISTINCT FROM expected_revision OR s.state<>'SUBMITTED' OR length(trim(reason)) NOT BETWEEN 8 AND 2000 OR NOT identity.is_active(uid)
 OR NOT EXISTS(SELECT 1 FROM identity.effective_assignments(uid) a WHERE a.context='INTERNAL' AND 'captacao.triage'=ANY(a.actions) AND (a.scope_type='GLOBAL' OR a.startup_id=s.startup_id))
 OR (NOT identity.can('superadmin.manage') AND uid<>identity.actor() AND NOT identity.manages_account(uid)) THEN RAISE EXCEPTION 'INVALID_ASSIGNMENT_OR_REVISION' USING ERRCODE='23514'; END IF;
 UPDATE captacao.process SET responsible_id=uid,revision=revision+1 WHERE submission_id=sid;
 INSERT INTO captacao.process_event(submission_id,kind,reason,actor_id) VALUES(sid,'ASSIGNED',reason,identity.actor());
 PERFORM identity.security_event('CAPTURE_ASSIGNED',sid::text,request);
END $$;
CREATE FUNCTION captacao.advance_process(sid uuid,next_stage text,expected_revision integer,reason text,request uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE p captacao.process;
BEGIN
 SELECT * INTO p FROM captacao.process WHERE submission_id=sid FOR UPDATE;
 IF NOT captacao.can_process(sid,'captacao.triage') THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 IF p.revision IS DISTINCT FROM expected_revision OR reason IS NULL OR length(trim(reason)) NOT BETWEEN 8 AND 2000 THEN RAISE EXCEPTION 'INVALID_REVISION_OR_REASON' USING ERRCODE='23514'; END IF;
 IF NOT ((p.stage='RECEIVED' AND next_stage='IN_TRIAGE') OR (p.stage='IN_TRIAGE' AND next_stage IN ('COMPLEMENT_REQUIRED','READY_FOR_INTERVIEW'))
 OR (p.stage='COMPLEMENT_REQUIRED' AND next_stage='IN_TRIAGE' AND EXISTS(SELECT 1 FROM captacao.supplement WHERE submission_id=sid))
 OR (p.stage='INTERVIEW_DONE' AND next_stage='AWAITING_DECISION')) THEN RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE='23514'; END IF;
 UPDATE captacao.process SET stage=next_stage,revision=revision+1 WHERE submission_id=sid;
 INSERT INTO captacao.process_event(submission_id,kind,previous_stage,next_stage,reason,actor_id) VALUES(sid,'STAGE_CHANGED',p.stage,next_stage,reason,identity.actor());
 PERFORM identity.security_event('CAPTURE_STAGE_CHANGED',sid::text,request);
END $$;
CREATE FUNCTION captacao.schedule_interview(sid uuid,starts timestamptz,participants_value text,agenda_value text,expected_revision integer,request uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE p captacao.process;result uuid;
BEGIN
 SELECT * INTO p FROM captacao.process WHERE submission_id=sid FOR UPDATE;
 IF NOT captacao.can_process(sid,'captacao.triage') THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 IF p.stage<>'READY_FOR_INTERVIEW' OR p.revision IS DISTINCT FROM expected_revision THEN RAISE EXCEPTION 'INVALID_STAGE_OR_REVISION' USING ERRCODE='23514'; END IF;
 INSERT INTO captacao.interview(submission_id,starts_at,participants,agenda,created_by) VALUES(sid,starts,participants_value,agenda_value,identity.actor()) RETURNING id INTO result;
 UPDATE captacao.process SET stage='INTERVIEW_SCHEDULED',revision=revision+1 WHERE submission_id=sid;
 INSERT INTO captacao.process_event(submission_id,kind,previous_stage,next_stage,reason,actor_id) VALUES(sid,'INTERVIEW_SCHEDULED',p.stage,'INTERVIEW_SCHEDULED',agenda_value,identity.actor());
 PERFORM identity.security_event('INTERVIEW_SCHEDULED',sid::text,request);RETURN result;
END $$;
CREATE FUNCTION captacao.complete_interview(iid uuid,minutes_value text,survey_value jsonb,opinion_value text,evidence_value text,expected_revision integer,request uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE interview_record captacao.interview;p captacao.process;key_name text;
BEGIN
 SELECT * INTO interview_record FROM captacao.interview WHERE id=iid FOR UPDATE;
 SELECT * INTO p FROM captacao.process WHERE submission_id=interview_record.submission_id FOR UPDATE;
 IF NOT captacao.can_process(p.submission_id,'captacao.triage') THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 IF p.stage<>'INTERVIEW_SCHEDULED' OR p.revision IS DISTINCT FROM expected_revision OR interview_record.completed_at IS NOT NULL OR minutes_value IS NULL OR opinion_value IS NULL OR length(trim(minutes_value)) NOT BETWEEN 8 AND 10000 OR length(trim(opinion_value)) NOT BETWEEN 8 AND 2000 OR jsonb_typeof(survey_value) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'INCOMPLETE_INTERVIEW' USING ERRCODE='23514'; END IF;
 FOREACH key_name IN ARRAY ARRAY['technology','traction','team','capital','regulatory','ip','vertical','synergy','susImpact','persona','territory','intention','agenda','decisionMaker'] LOOP
  IF length(trim(coalesce(survey_value->>key_name,''))) NOT BETWEEN 1 AND 2000 THEN RAISE EXCEPTION 'DISEC_SURVEY_REQUIRED' USING ERRCODE='23514'; END IF;
 END LOOP;
 UPDATE captacao.interview SET minutes=minutes_value,survey=survey_value,opinion=opinion_value,evidence=evidence_value,completed_at=now() WHERE id=iid;
 UPDATE captacao.process SET stage='INTERVIEW_DONE',revision=revision+1 WHERE submission_id=p.submission_id;
 INSERT INTO captacao.process_event(submission_id,kind,previous_stage,next_stage,reason,actor_id) VALUES(p.submission_id,'INTERVIEW_COMPLETED',p.stage,'INTERVIEW_DONE',opinion_value,identity.actor());
 PERFORM identity.security_event('INTERVIEW_COMPLETED',p.submission_id::text,request);
END $$;
CREATE FUNCTION captacao.decide(sid uuid,outcome text,reason text,expected_revision integer,request uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE p captacao.process;next_stage text;
BEGIN
 SELECT * INTO p FROM captacao.process WHERE submission_id=sid FOR UPDATE;
 IF NOT captacao.can_process(sid,'captacao.decide') THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 PERFORM identity.require_permission('captacao.decide',(SELECT startup_id FROM captacao.submission WHERE id=sid));
 IF p.stage<>'AWAITING_DECISION' OR p.revision IS DISTINCT FROM expected_revision OR reason IS NULL OR length(trim(reason)) NOT BETWEEN 8 AND 2000 OR outcome IS NULL OR outcome NOT IN ('ADMIT','COMPLEMENT','DEFER','REJECT','REFER') THEN RAISE EXCEPTION 'INVALID_DECISION' USING ERRCODE='23514'; END IF;
 next_stage:=CASE outcome WHEN 'ADMIT' THEN 'ADMITTED' WHEN 'COMPLEMENT' THEN 'COMPLEMENT_REQUIRED' WHEN 'DEFER' THEN 'IN_TRIAGE' WHEN 'REJECT' THEN 'NOT_ADMITTED' ELSE 'CLOSED' END;
 UPDATE captacao.process SET stage=next_stage,decision=outcome,justification=reason,decided_by=identity.actor(),decided_at=now(),revision=revision+1 WHERE submission_id=sid;
 INSERT INTO captacao.process_event(submission_id,kind,previous_stage,next_stage,reason,actor_id) VALUES(sid,'DECISION_'||outcome,p.stage,next_stage,reason,identity.actor());
 PERFORM identity.security_event('ADMISSION_DECIDED',sid::text,request);
END $$;
CREATE FUNCTION captacao.prospect_status(sid uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM captacao.submission WHERE id=sid AND author_id=identity.actor()) THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002'; END IF;
 RETURN (SELECT jsonb_build_object('id',s.id,'protocol',s.id,'state',s.state,'stage',p.stage,'startupId',s.startup_id,
 'decision',p.decision,'justification',p.justification,'requests',coalesce((SELECT jsonb_agg(jsonb_build_object('reason',e.reason,'createdAt',e.created_at)) FROM captacao.process_event e WHERE e.submission_id=sid AND e.next_stage='COMPLEMENT_REQUIRED'),'[]'::jsonb),
 'supplements',coalesce((SELECT jsonb_agg(jsonb_build_object('id',x.id,'body',x.body,'createdAt',x.created_at)) FROM captacao.supplement x WHERE x.submission_id=sid),'[]'::jsonb),
 'interviews',coalesce((SELECT jsonb_agg(jsonb_build_object('startsAt',i.starts_at,'agenda',i.agenda)) FROM captacao.interview i WHERE i.submission_id=sid),'[]'::jsonb)) FROM captacao.submission s JOIN captacao.process p ON p.submission_id=s.id WHERE s.id=sid);
END $$;
CREATE FUNCTION captacao.add_supplement(sid uuid,body_value text,request uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE result uuid;
BEGIN
 PERFORM 1 FROM captacao.process WHERE submission_id=sid AND stage='COMPLEMENT_REQUIRED' FOR UPDATE;
 IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM captacao.submission WHERE id=sid AND author_id=identity.actor()) THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002'; END IF;
 INSERT INTO captacao.supplement(submission_id,body,created_by) VALUES(sid,body_value,identity.actor()) RETURNING id INTO result;
 PERFORM identity.security_event('SUPPLEMENT_SUBMITTED',sid::text,request);RETURN result;
END $$;
-- Submitted answers remain frozen. Admission adds a separately versioned process.
CREATE FUNCTION captacao.require_admission() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF NEW.triage_state='LINKED' AND OLD.triage_state<>'LINKED' AND EXISTS(SELECT 1 FROM captacao.process WHERE submission_id=NEW.id AND stage<>'ADMITTED') THEN RAISE EXCEPTION 'ADMISSION_REQUIRED' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER admission_required BEFORE UPDATE ON captacao.submission FOR EACH ROW EXECUTE FUNCTION captacao.require_admission();
CREATE FUNCTION captacao.finish_admission(sid uuid,target uuid,aid uuid,request uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE responsible text;
BEGIN
 IF NOT captacao.can_process(sid,'captacao.triage') OR NOT EXISTS(SELECT 1 FROM captacao.process WHERE submission_id=sid AND stage='ADMITTED') THEN RAISE EXCEPTION 'ADMISSION_REQUIRED' USING ERRCODE='42501'; END IF;
 PERFORM identity.require_permission('captacao.triage',target);
 SELECT responsible_id INTO responsible FROM captacao.process WHERE submission_id=sid;
 IF aid IS NOT NULL AND responsible IS NOT NULL AND EXISTS(SELECT 1 FROM identity.effective_assignments(responsible) a WHERE 'evaluation.read'=ANY(a.actions) AND (a.scope_type='GLOBAL' OR a.startup_id=target)) THEN
  UPDATE adtis.analysis SET assigned_to=responsible,revision=revision+1 WHERE id=aid AND startup_id=target;
 END IF;
 INSERT INTO workflow.plan(startup_id,startup_reference,title,route,reason,owner_id)
 SELECT target,target,'Plano inicial de admissão','Nutrir','Plano inicial para levantamento de necessidades; classificação DISEC depende de avaliação aprovada.',coalesce(responsible,identity.actor())
 WHERE NOT EXISTS(SELECT 1 FROM workflow.plan WHERE startup_id=target AND state='ACTIVE');
 PERFORM identity.security_event('ADMISSION_LINKED',sid::text,request);
END $$;
CREATE FUNCTION captacao.create_campaign(body jsonb,request uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE pub captacao.publication;
BEGIN
 PERFORM identity.require_permission('questionnaire.publish');
 IF NOT EXISTS(SELECT 1 FROM captacao.version WHERE id=(body->>'versionId')::uuid AND state='PUBLISHED') THEN RAISE EXCEPTION 'PUBLISHED_VERSION_REQUIRED' USING ERRCODE='23514'; END IF;
 IF NOT identity.is_active(body->>'responsibleId') THEN RAISE EXCEPTION 'RESPONSIBLE_REQUIRED' USING ERRCODE='23514'; END IF;
 INSERT INTO captacao.publication(version_id,starts_at,ends_at,audience,created_by) VALUES((body->>'versionId')::uuid,coalesce((body->>'startsAt')::timestamptz,now()),(body->>'endsAt')::timestamptz,coalesce(body->>'access','PUBLIC'),identity.actor()) RETURNING * INTO pub;
 INSERT INTO captacao.campaign(publication_id,name,objective,description,audience,criteria,responsible_id,created_by)
 VALUES(pub.id,body->>'name',body->>'objective',coalesce(body->>'description',''),coalesce(body->>'audience',''),coalesce(body->>'criteria',''),body->>'responsibleId',identity.actor());
 PERFORM identity.security_event('CAMPAIGN_CREATED',pub.id::text,request);
 RETURN jsonb_build_object('id',pub.id,'slug',pub.slug,'link','#captacao/'||pub.slug);
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA captacao FROM PUBLIC,app_api,app_auth;
INSERT INTO adtis.schema_migration(version) VALUES('022_admission_journey');
