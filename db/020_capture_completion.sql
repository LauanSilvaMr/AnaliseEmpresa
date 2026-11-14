SET search_path=pg_catalog;
UPDATE identity.permission SET global_only=false WHERE action IN ('criteria.read','methodology.read','registry.lookup');
CREATE FUNCTION identity.can_read_catalog(kind_name text,version_value text) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE action_name text;
BEGIN
 action_name:=CASE WHEN kind_name='criteria' THEN 'criteria.read' ELSE 'methodology.read' END;
 IF identity.can(action_name) THEN RETURN true; END IF;
 RETURN EXISTS(SELECT 1 FROM identity.effective_assignments(identity.actor()) g JOIN adtis.analysis a ON a.startup_id=g.startup_id
 WHERE action_name=ANY(g.actions) AND identity.can(action_name,a.startup_id) AND identity.can_analysis('evaluation.read',a.id)
 AND ((kind_name='criteria' AND a.criteria_version=version_value) OR (kind_name='method' AND
 (version_value=(SELECT max(version)::text FROM adtis.disec_method) OR EXISTS(SELECT 1 FROM adtis.disec_evaluation e WHERE e.startup_id=a.startup_id AND e.method_version::text=version_value)))));
END $$;
CREATE FUNCTION identity.latest_criteria() RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT version FROM adtis.criteria_catalog WHERE identity.integrated_create() ORDER BY revision DESC LIMIT 1
$$;
DROP POLICY v2_method_read ON adtis.disec_method;
CREATE POLICY v2_method_read ON adtis.disec_method FOR SELECT TO app_api USING(identity.can_read_catalog('method',version::text));
DROP POLICY v2_criteria_read ON adtis.criteria_catalog;
CREATE POLICY v2_criteria_read ON adtis.criteria_catalog FOR SELECT TO app_api USING(identity.can_read_catalog('criteria',version));
ALTER TABLE workflow.task ADD COLUMN visibility text NOT NULL DEFAULT 'INTERNAL' CHECK(visibility IN ('INTERNAL','ENTERPRISE'));
ALTER TABLE workflow.interaction ADD COLUMN visibility text NOT NULL DEFAULT 'INTERNAL' CHECK(visibility IN ('INTERNAL','ENTERPRISE'));
CREATE FUNCTION workflow.guard_task_plan() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 PERFORM 1 FROM workflow.plan WHERE id=NEW.plan_id AND state='ACTIVE' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'PLAN_NOT_ACTIVE' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER task_plan_guard BEFORE INSERT ON workflow.task FOR EACH ROW EXECUTE FUNCTION workflow.guard_task_plan();
CREATE FUNCTION workflow.assignee_allowed(pid uuid,uid text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT identity.is_active(uid) AND EXISTS(SELECT 1 FROM workflow.plan p WHERE p.id=pid AND p.state='ACTIVE' AND identity.can_startup('workflow.manage',p.startup_id) AND
 (uid=identity.actor() OR EXISTS(SELECT 1 FROM identity.membership m WHERE m.user_id=uid AND m.startup_id=p.startup_id AND m.active)
 OR EXISTS(SELECT 1 FROM adtis.analysis a WHERE a.startup_id=p.startup_id AND a.assigned_to=uid)
 OR EXISTS(SELECT 1 FROM identity.effective_assignments(uid) g WHERE g.startup_id=p.startup_id OR g.role='SUPERADMIN')))
$$;
DROP POLICY task_insert ON workflow.task;
CREATE POLICY task_insert ON workflow.task FOR INSERT TO app_api WITH CHECK(workflow.assignee_allowed(plan_id,assigned_to));
DROP POLICY task_read ON workflow.task;
CREATE POLICY task_read ON workflow.task FOR SELECT TO app_api USING(workflow.can_plan(plan_id) AND (identity.context()='INTERNAL' OR visibility='ENTERPRISE' OR assigned_to=identity.actor()));
DROP POLICY interaction_read ON workflow.interaction;
CREATE POLICY interaction_read ON workflow.interaction FOR SELECT TO app_api USING(workflow.can_plan(plan_id) AND (identity.context()='INTERNAL' OR visibility='ENTERPRISE'));
-- Write privileges in ENTERPRISE also intersect the canonical startup's active state.
DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('identity.can(text,uuid)'::regprocedure) INTO definition;
 definition:=replace(definition,'IF ctx=''ENTERPRISE'' THEN','IF ctx=''ENTERPRISE'' THEN
 IF action_name ~ ''[.](write|manage)$'' AND NOT EXISTS(SELECT 1 FROM adtis.startup WHERE id=target AND archived_at IS NULL) THEN RETURN false; END IF;');
 EXECUTE definition;
END $$;
CREATE OR REPLACE FUNCTION identity.require_permission(action_name text,target uuid DEFAULT NULL) RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF NOT identity.can(action_name,target) OR (target IS NOT NULL AND action_name ~ '^(evaluation\.|startup\.read$|document\.|workflow\.|captacao\.|ranking\.read$|reports\.read$|retention\.)' AND NOT identity.can_startup(action_name,target)) THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 IF EXISTS(SELECT 1 FROM identity.permission WHERE action=action_name AND critical) AND NOT identity.recent() THEN RAISE EXCEPTION 'REAUTH_REQUIRED' USING ERRCODE='42501'; END IF;
END $$;
CREATE OR REPLACE FUNCTION workflow.can_plan(pid uuid,write_access boolean DEFAULT false) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM workflow.plan p WHERE p.id=pid AND p.startup_id IS NOT NULL AND
 (identity.can_startup(CASE WHEN write_access THEN 'workflow.manage' ELSE 'workflow.read' END,p.startup_id)
 OR identity.can(CASE WHEN write_access THEN 'enterprise.workflow.write' ELSE 'enterprise.workflow.read' END,p.startup_id)))
$$;
DROP POLICY document_read ON workflow.document_request;
CREATE POLICY document_read ON workflow.document_request FOR SELECT TO app_api USING(identity.can_startup('document.read',startup_id) OR identity.can('enterprise.document.read',startup_id));
DROP POLICY document_insert ON workflow.document_request;
CREATE POLICY document_insert ON workflow.document_request FOR INSERT TO app_api WITH CHECK(identity.can_startup('document.request',startup_id) AND requested_by=identity.actor());
DROP POLICY revision_read ON workflow.evaluation_revision;
CREATE POLICY revision_read ON workflow.evaluation_revision FOR SELECT TO app_api USING(identity.can_startup('evaluation.read',startup_id));
DROP POLICY revision_insert ON workflow.evaluation_revision;
CREATE POLICY revision_insert ON workflow.evaluation_revision FOR INSERT TO app_api WITH CHECK(identity.can_startup('evaluation.reopen',startup_id) AND requested_by=identity.actor());
DROP POLICY plan_read ON workflow.plan;
CREATE POLICY plan_read ON workflow.plan FOR SELECT TO app_api USING(identity.can_startup('workflow.read',startup_id) OR identity.can('enterprise.workflow.read',startup_id));
DROP POLICY plan_insert ON workflow.plan;
CREATE POLICY plan_insert ON workflow.plan FOR INSERT TO app_api WITH CHECK(identity.can_startup('workflow.manage',startup_id) AND owner_id=identity.actor());
DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('workflow.transition(text,uuid,text,integer,text,uuid)'::regprocedure) INTO definition;
 definition:=replace(definition,'IF NOT identity.can(''workflow.manage'',sid) THEN','IF NOT identity.can_startup(''workflow.manage'',sid) THEN');
 EXECUTE definition;
 SELECT pg_get_functiondef('captacao.can_attachment(uuid,boolean)'::regprocedure) INTO definition;
 EXECUTE replace(definition,'identity.can(''document.read'',d.startup_id)','identity.can_startup(''document.read'',d.startup_id)');
 SELECT pg_get_functiondef('workflow.can_notification(uuid)'::regprocedure) INTO definition;
 definition:=replace(definition,'identity.can(''workflow.read'',s.id)','identity.can_startup(''workflow.read'',s.id)');
 EXECUTE replace(definition,'identity.can(''evaluation.read'',s.id)','identity.can_startup(''evaluation.read'',s.id)');
END $$;
DROP POLICY state_event_read ON workflow.state_event;
CREATE POLICY state_event_read ON workflow.state_event FOR SELECT TO app_api USING(identity.can_startup('workflow.read',startup_id) OR identity.can_startup('evaluation.read',startup_id) OR (kind='document' AND identity.can('enterprise.document.read',startup_id)) OR (kind IN ('task','plan') AND identity.can('enterprise.workflow.read',startup_id)));
DROP POLICY v2_legal_update ON adtis.startup_legal_identity;
CREATE POLICY v2_legal_update ON adtis.startup_legal_identity FOR UPDATE TO app_api
 USING(identity.can_startup('evaluation.triage',startup_id) AND EXISTS(SELECT 1 FROM adtis.analysis a WHERE a.startup_id=adtis.startup_legal_identity.startup_id AND a.assigned_to=identity.actor() AND a.state='EM_TRIAGEM'))
 WITH CHECK(identity.can_startup('evaluation.triage',startup_id));
ALTER TABLE captacao.publication DROP CONSTRAINT publication_audience_check;
ALTER TABLE captacao.publication ADD CONSTRAINT publication_audience_check CHECK(audience IN ('AUTHENTICATED','INVITED','PUBLIC'));
CREATE TABLE captacao.participant(publication_id uuid NOT NULL REFERENCES captacao.publication(id),user_id text NOT NULL REFERENCES adtis.app_user(id),created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(publication_id,user_id));
ALTER TABLE captacao.participant ENABLE ROW LEVEL SECURITY;ALTER TABLE captacao.participant FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_only ON captacao.participant TO app_migrator USING(true) WITH CHECK(true);
CREATE FUNCTION captacao.form_view(public_slug uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE result jsonb;
BEGIN
 IF (SELECT mode FROM identity.authorization_mode WHERE singleton)<>'ENFORCED_V2' THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002'; END IF;
 SELECT jsonb_build_object('id',p.id,'slug',p.slug,'versionId',v.id,'definition',v.definition,'audience',p.audience,'startsAt',p.starts_at,'endsAt',p.ends_at) INTO result
 FROM captacao.publication p JOIN captacao.version v ON v.id=p.version_id
 WHERE p.slug=public_slug AND p.state='OPEN' AND p.starts_at<=now() AND (p.ends_at IS NULL OR p.ends_at>now())
 AND (p.audience='PUBLIC' OR (identity.actor() IS NOT NULL AND (p.audience='AUTHENTICATED' OR EXISTS(SELECT 1 FROM captacao.participant z WHERE z.publication_id=p.id AND z.user_id=identity.actor()))));
 IF result IS NULL THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002'; END IF;
 RETURN result;
END $$;
CREATE FUNCTION captacao.register_prospect(public_slug uuid,email text,digest_value text,ciphertext_value text,key_name text,as_invitation boolean,request uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE p captacao.publication;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));
 IF (SELECT mode FROM identity.authorization_mode WHERE singleton)<>'ENFORCED_V2' THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002'; END IF;
 SELECT * INTO p FROM captacao.publication WHERE slug=public_slug AND state='OPEN' AND starts_at<=now() AND (ends_at IS NULL OR ends_at>now());
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002'; END IF;
 IF as_invitation THEN PERFORM identity.require_permission('questionnaire.publish');PERFORM identity.require_permission('invitation.create');
 ELSIF p.audience<>'PUBLIC' THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002'; END IF;
 email:=lower(trim(email));
 IF email !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' OR length(email)>100 OR digest_value !~ '^[a-f0-9]{64}$' OR length(ciphertext_value)>1000 THEN RAISE EXCEPTION 'INVALID_ACCESS_REQUEST' USING ERRCODE='22023'; END IF;
 IF (SELECT count(*) FROM identity.access_token WHERE login=email AND created_at>now()-interval '15 minutes')>=5 THEN RETURN; END IF;
 IF EXISTS(SELECT 1 FROM identity.principal WHERE login=email AND (user_id='lsnADMIN' OR NOT identity.is_active(user_id))) THEN RETURN; END IF;
 UPDATE identity.access_token SET revoked_at=now() WHERE login=email AND purpose='INVITE' AND template->>'prospectPublication'=p.id::text AND consumed_at IS NULL;
 INSERT INTO identity.access_token(digest,purpose,login,user_id,issued_by,template,expires_at)
 VALUES(digest_value,'INVITE',email,(SELECT user_id FROM identity.principal WHERE login=email),CASE WHEN as_invitation THEN identity.actor() END,jsonb_build_object('prospectPublication',p.id),now()+interval '48 hours');
 INSERT INTO identity.delivery_secret(digest,ciphertext,key_id) VALUES(digest_value,ciphertext_value,key_name);
 PERFORM identity.security_event('CAPTURE_VERIFICATION_QUEUED',p.id::text,request);
END $$;
ALTER FUNCTION identity.accept_access(text,text,text,text,uuid) RENAME TO accept_access_019;
CREATE FUNCTION identity.accept_access(digest_value text,new_hash text,expected_hash text,display_name text,request uuid) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t identity.access_token; uid text; pid uuid;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));
 SELECT * INTO t FROM identity.access_token WHERE digest=digest_value FOR UPDATE;
 IF t.template->>'prospectPublication' IS NULL THEN RETURN identity.accept_access_019(digest_value,new_hash,expected_hash,display_name,request); END IF;
 IF t.revoked_at IS NOT NULL OR t.expires_at<=now() THEN RAISE EXCEPTION 'INVALID_TOKEN' USING ERRCODE='22023'; END IF;
 IF t.consumed_at IS NOT NULL THEN RAISE EXCEPTION 'TOKEN_USED' USING ERRCODE='23514'; END IF;
 pid:=(t.template->>'prospectPublication')::uuid;
 IF NOT EXISTS(SELECT 1 FROM captacao.publication WHERE id=pid AND state='OPEN' AND starts_at<=now() AND (ends_at IS NULL OR ends_at>now())) THEN RAISE EXCEPTION 'INVALID_TOKEN' USING ERRCODE='22023'; END IF;
 IF t.issued_by IS NOT NULL AND NOT EXISTS(SELECT 1 FROM identity.effective_assignments(t.issued_by) a WHERE a.scope_type='GLOBAL' AND 'invitation.create'=ANY(a.actions) AND 'questionnaire.publish'=ANY(a.actions)) THEN RAISE EXCEPTION 'INVITATION_AUTHORITY_REVOKED' USING ERRCODE='42501'; END IF;
 SELECT user_id INTO uid FROM identity.principal WHERE login=t.login;
 IF uid='lsnADMIN' OR (uid IS NOT NULL AND NOT identity.is_active(uid)) THEN RAISE EXCEPTION 'PROTECTED_OR_INACTIVE_ACCOUNT' USING ERRCODE='42501'; END IF;
 IF uid IS NULL THEN
  IF new_hash !~ '^scrypt[$]16384[$]8[$]1[$][a-f0-9]{64}[$][a-f0-9]{128}$' OR length(trim(display_name)) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'INVALID_PASSWORD' USING ERRCODE='22023'; END IF;
  uid:='u_'||gen_random_uuid()::text;
  INSERT INTO adtis.app_user(id,name,role,active) VALUES(uid,display_name,'USUARIO',true);
  INSERT INTO identity.principal(user_id,login) VALUES(uid,t.login);
  INSERT INTO identity.account_state(user_id,state) VALUES(uid,'ACTIVE');
  INSERT INTO adtis.admin_credential(user_id,password_hash) VALUES(uid,new_hash);
 ELSE
  IF NOT EXISTS(SELECT 1 FROM adtis.admin_credential WHERE user_id=uid AND password_hash=expected_hash) THEN RAISE EXCEPTION 'LOGIN_ACCEPTANCE_REQUIRED' USING ERRCODE='42501'; END IF;
 END IF;
 INSERT INTO captacao.participant(publication_id,user_id) VALUES(pid,uid) ON CONFLICT DO NOTHING;
 UPDATE identity.access_token SET consumed_at=now(),user_id=uid WHERE digest=digest_value;
 DELETE FROM identity.delivery_secret WHERE digest=digest_value;
 INSERT INTO identity.security_event(actor_id,action,target,request_id) VALUES(uid,'CAPTURE_ACCESS_VERIFIED',pid::text,request);
 RETURN uid;
END $$;
CREATE FUNCTION captacao.can_respond(sid uuid,write_access boolean DEFAULT false) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM captacao.submission s JOIN captacao.publication p ON p.id=s.publication_id
 WHERE s.id=sid AND s.author_id=identity.actor() AND s.startup_id IS NULL AND s.startup_reference IS NULL AND s.triage_state<>'UNLINKED'
 AND EXISTS(SELECT 1 FROM captacao.participant z WHERE z.publication_id=p.id AND z.user_id=identity.actor())
 AND (NOT write_access OR (s.state='DRAFT' AND p.state='OPEN' AND p.starts_at<=now() AND (p.ends_at IS NULL OR p.ends_at>now()))))
$$;
CREATE OR REPLACE FUNCTION captacao.can_submission(sid uuid,write_access boolean DEFAULT false) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT captacao.can_respond(sid,write_access) OR EXISTS(SELECT 1 FROM captacao.submission s WHERE s.id=sid AND
 ((CASE WHEN s.startup_id IS NULL THEN identity.can(CASE WHEN write_access THEN 'captacao.triage' ELSE 'captacao.read' END) ELSE identity.can_startup(CASE WHEN write_access THEN 'captacao.triage' ELSE 'captacao.read' END,s.startup_id) END)
 OR (s.author_id=identity.actor() AND s.startup_id IS NOT NULL AND identity.can(CASE WHEN write_access THEN 'enterprise.submission.write' ELSE 'enterprise.submission.read' END,s.startup_id))))
$$;
DROP POLICY submission_read ON captacao.submission;
CREATE POLICY submission_read ON captacao.submission FOR SELECT TO app_api USING(
 (CASE WHEN startup_id IS NULL THEN identity.can('captacao.read') ELSE identity.can_startup('captacao.read',startup_id) END) OR (author_id=identity.actor() AND identity.can('enterprise.submission.read',startup_id)) OR captacao.can_respond(id,false));
CREATE FUNCTION captacao.start_prospect(public_slug uuid,request uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE f jsonb; result captacao.submission;
BEGIN
 f:=captacao.form_view(public_slug);
 IF NOT EXISTS(SELECT 1 FROM captacao.participant WHERE publication_id=(f->>'id')::uuid AND user_id=identity.actor()) THEN
  IF f->>'audience' IN ('PUBLIC','AUTHENTICATED') AND EXISTS(SELECT 1 FROM identity.principal WHERE user_id=identity.actor() AND verified_at IS NOT NULL) THEN
   INSERT INTO captacao.participant(publication_id,user_id) VALUES((f->>'id')::uuid,identity.actor()) ON CONFLICT DO NOTHING;
  ELSE RAISE EXCEPTION 'EMAIL_VERIFICATION_REQUIRED' USING ERRCODE='42501'; END IF;
 END IF;
 PERFORM pg_advisory_xact_lock(hashtext('capture:'||identity.actor()||':'||public_slug::text));
 SELECT * INTO result FROM captacao.submission WHERE publication_id=(f->>'id')::uuid AND author_id=identity.actor() ORDER BY created_at DESC LIMIT 1;
 IF NOT FOUND THEN
  INSERT INTO captacao.submission(publication_id,version_id,author_id) VALUES((f->>'id')::uuid,(f->>'versionId')::uuid,identity.actor()) RETURNING * INTO result;
  INSERT INTO captacao.submission_event(submission_id,actor_id,action) VALUES(result.id,identity.actor(),'STARTED');
 END IF;
 IF NOT captacao.can_respond(result.id) THEN RAISE EXCEPTION 'SUBMISSION_ALREADY_LINKED' USING ERRCODE='23514'; END IF;
 RETURN to_jsonb(result)||jsonb_build_object('definition',f->'definition');
END $$;
CREATE FUNCTION captacao.save_prospect(sid uuid,answers_value jsonb,expected_revision integer,final boolean,request uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE s captacao.submission;
BEGIN
 SELECT * INTO s FROM captacao.submission WHERE id=sid FOR UPDATE;
 IF NOT captacao.can_respond(sid,true) THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 IF s.revision<>expected_revision THEN RAISE EXCEPTION 'STALE_REVISION' USING ERRCODE='23514'; END IF;
 UPDATE captacao.submission SET answers=answers_value,state=CASE WHEN final THEN 'SUBMITTED' ELSE 'DRAFT' END,submitted_at=CASE WHEN final THEN now() END,revision=revision+1,updated_at=now() WHERE id=sid;
 INSERT INTO captacao.submission_event(submission_id,actor_id,action) VALUES(sid,identity.actor(),CASE WHEN final THEN 'SUBMITTED' ELSE 'SAVED' END);
 PERFORM identity.security_event('CAPTURE_SAVED',sid::text,request);
 RETURN jsonb_build_object('id',sid,'revision',s.revision+1,'state',CASE WHEN final THEN 'SUBMITTED' ELSE 'DRAFT' END);
END $$;
DROP POLICY version_read ON captacao.version;
CREATE FUNCTION captacao.may_read_publication(pid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT identity.can('questionnaire.read') OR (identity.actor() IS NOT NULL AND EXISTS(SELECT 1 FROM captacao.publication p WHERE p.id=pid AND
 ((p.state='OPEN' AND p.starts_at<=now() AND (p.ends_at IS NULL OR p.ends_at>now()) AND
 (p.audience IN ('AUTHENTICATED','PUBLIC') OR EXISTS(SELECT 1 FROM captacao.participant z WHERE z.publication_id=p.id AND z.user_id=identity.actor())))
 OR EXISTS(SELECT 1 FROM captacao.submission s WHERE s.publication_id=p.id AND captacao.can_submission(s.id,false)))))
$$;
CREATE FUNCTION captacao.may_read_version(vid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT identity.can('questionnaire.read') OR EXISTS(SELECT 1 FROM captacao.version v JOIN captacao.publication p ON p.version_id=v.id WHERE v.id=vid AND v.state='PUBLISHED' AND captacao.may_read_publication(p.id)) OR EXISTS(SELECT 1 FROM captacao.submission s WHERE s.version_id=vid AND captacao.can_submission(s.id,false))
$$;
CREATE FUNCTION captacao.version_published(vid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ SELECT EXISTS(SELECT 1 FROM captacao.version WHERE id=vid AND state='PUBLISHED') $$;
CREATE POLICY version_read ON captacao.version FOR SELECT TO app_api USING(captacao.may_read_version(id));
DROP POLICY publication_read ON captacao.publication;
CREATE POLICY publication_read ON captacao.publication FOR SELECT TO app_api USING(captacao.may_read_publication(id));
DROP POLICY publication_insert ON captacao.publication;
CREATE POLICY publication_insert ON captacao.publication FOR INSERT TO app_api WITH CHECK(identity.can('questionnaire.publish') AND identity.recent() AND created_by=identity.actor() AND captacao.version_published(version_id));
DROP POLICY submission_insert ON captacao.submission;
CREATE POLICY submission_insert ON captacao.submission FOR INSERT TO app_api WITH CHECK(state='DRAFT' AND triage_state='RECEIVED' AND author_id=identity.actor() AND startup_id IS NOT NULL AND identity.can('enterprise.submission.write',startup_id) AND EXISTS(SELECT 1 FROM captacao.publication p WHERE p.id=publication_id AND p.version_id=captacao.submission.version_id AND p.state='OPEN' AND p.starts_at<=now() AND (p.ends_at IS NULL OR p.ends_at>now())));
CREATE POLICY participant_self ON captacao.participant FOR SELECT TO app_api USING(user_id=identity.actor());
GRANT SELECT ON captacao.participant TO app_api;

CREATE FUNCTION captacao.guard_publication() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF (to_jsonb(NEW)-'state') IS DISTINCT FROM (to_jsonb(OLD)-'state') THEN RAISE EXCEPTION 'PUBLICATION_IDENTITY_IMMUTABLE' USING ERRCODE='23514'; END IF;
 IF NOT ((OLD.state='OPEN' AND NEW.state IN ('SUSPENDED','CLOSED','ARCHIVED')) OR (OLD.state='SUSPENDED' AND NEW.state IN ('OPEN','CLOSED','ARCHIVED')) OR (OLD.state='CLOSED' AND NEW.state='ARCHIVED') OR OLD.state=NEW.state) THEN RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER publication_guard BEFORE UPDATE ON captacao.publication FOR EACH ROW EXECUTE FUNCTION captacao.guard_publication();

ALTER TABLE captacao.library ADD COLUMN family_id uuid NOT NULL DEFAULT gen_random_uuid(),ADD COLUMN supersedes uuid REFERENCES captacao.library(id);
CREATE UNIQUE INDEX library_family_version ON captacao.library(family_id,version);
CREATE FUNCTION identity.company_members(target uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF NOT identity.can('membership.manage',target) AND NOT identity.can('enterprise.collaborator.manage',target) THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('id',u.id,'name',u.name,'login',p.login,'active',m.active)) FROM identity.membership m JOIN adtis.app_user u ON u.id=m.user_id LEFT JOIN identity.principal p ON p.user_id=u.id WHERE m.startup_id=target),'[]'::jsonb);
END $$;
CREATE FUNCTION identity.assign_evaluator(aid uuid,uid text,reason text,request uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE a adtis.analysis;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));
 SELECT * INTO a FROM adtis.analysis WHERE id=aid FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002'; END IF;
 PERFORM identity.require_permission('role.grant',a.startup_id);
 IF a.state NOT IN ('EM_TRIAGEM','EM_AUDITORIA') OR EXISTS(SELECT 1 FROM adtis.disec_evaluation WHERE analysis_id=aid) OR length(trim(reason))<8
 OR NOT EXISTS(SELECT 1 FROM identity.effective_assignments(uid) g WHERE g.context='INTERNAL' AND 'evaluation.read'=ANY(g.actions) AND (g.scope_type='GLOBAL' OR g.startup_id=a.startup_id)) THEN RAISE EXCEPTION 'INVALID_ASSIGNMENT' USING ERRCODE='23514'; END IF;
 UPDATE adtis.analysis SET assigned_to=uid,revision=revision+1,updated_at=now() WHERE id=aid;
 UPDATE identity.authorization_revision SET revision=revision+1 WHERE singleton;
 PERFORM identity.security_event('EVALUATOR_ASSIGNED',aid::text,request);
END $$;
CREATE FUNCTION identity.assign_reviewer(aid uuid,uid text,request uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE sid uuid; assessor text;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));
 SELECT startup_id,assigned_to INTO sid,assessor FROM adtis.analysis WHERE id=aid;
 PERFORM identity.require_permission('role.grant',sid);
 IF sid IS NULL OR uid=assessor OR NOT EXISTS(SELECT 1 FROM identity.effective_assignments(uid) g WHERE 'evaluation.review'=ANY(g.actions) AND (g.scope_type='GLOBAL' OR g.startup_id=sid)) THEN RAISE EXCEPTION 'INVALID_REVIEWER' USING ERRCODE='23514'; END IF;
 INSERT INTO identity.review_assignment(analysis_id,reference,reviewer_id) VALUES(aid,aid,uid) ON CONFLICT(reference,reviewer_id) DO UPDATE SET active=true;
 UPDATE identity.authorization_revision SET revision=revision+1 WHERE singleton;
 PERFORM identity.security_event('REVIEWER_ASSIGNED',aid::text,request);
END $$;
INSERT INTO identity.permission VALUES('evaluation.publish','INTERNAL',false,true,true);
UPDATE identity.assignment SET actions=actions||ARRAY['evaluation.publish'] WHERE role='SUPERADMIN' AND parent_id IS NULL;
CREATE TABLE workflow.result_release(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),startup_id uuid REFERENCES adtis.startup(id) ON DELETE SET NULL,startup_reference uuid NOT NULL,evaluation_id uuid REFERENCES adtis.disec_evaluation(id) ON DELETE SET NULL,evaluation_reference uuid NOT NULL,snapshot jsonb NOT NULL,published_by text NOT NULL REFERENCES adtis.app_user(id),published_at timestamptz NOT NULL DEFAULT now(),UNIQUE(evaluation_reference));
ALTER TABLE workflow.result_release ENABLE ROW LEVEL SECURITY;ALTER TABLE workflow.result_release FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_only ON workflow.result_release TO app_migrator USING(true) WITH CHECK(true);
CREATE POLICY release_read ON workflow.result_release FOR SELECT TO app_api USING(identity.can('evaluation.read',startup_id) OR identity.can('enterprise.results.read',startup_id));
GRANT SELECT ON workflow.result_release TO app_api;
CREATE FUNCTION workflow.publish_result(eid uuid,request uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE e adtis.disec_evaluation; result uuid;
BEGIN
 SELECT * INTO e FROM adtis.disec_evaluation WHERE id=eid;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002'; END IF;
 PERFORM identity.require_permission('evaluation.publish',e.startup_id);
 IF NOT EXISTS(SELECT 1 FROM adtis.disec_approval WHERE evaluation_id=e.id) OR NOT EXISTS(SELECT 1 FROM adtis.startup WHERE id=e.startup_id AND archived_at IS NULL)
 OR EXISTS(SELECT 1 FROM adtis.disec_evaluation WHERE startup_id=e.startup_id AND (created_at,id)>(e.created_at,e.id)) THEN RAISE EXCEPTION 'APPROVED_LATEST_REQUIRED' USING ERRCODE='23514'; END IF;
 INSERT INTO workflow.result_release(startup_id,startup_reference,evaluation_id,evaluation_reference,snapshot,published_by)
 VALUES(e.startup_id,e.startup_id,e.id,e.id,jsonb_build_object('evaluationId',e.id,'methodVersion',e.method_version,'score',e.result->'final','pillars',e.result->'notes','route',e.result->'route','completedAt',e.completed_at),identity.actor()) RETURNING id INTO result;
 PERFORM identity.security_event('RESULT_PUBLISHED',result::text,request);RETURN result;
END $$;
ALTER TABLE adtis.startup ADD COLUMN profile_revision integer NOT NULL DEFAULT 1;
CREATE FUNCTION workflow.update_company(target uuid,new_name text,new_city text,new_sector text,request uuid,expected_revision integer DEFAULT 1) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE current_revision integer;
BEGIN
 PERFORM identity.require_permission('enterprise.profile.write',target);
 IF length(trim(new_name)) NOT BETWEEN 1 AND 80 OR length(trim(new_city)) NOT BETWEEN 1 AND 80 OR length(trim(new_sector)) NOT BETWEEN 1 AND 80 THEN RAISE EXCEPTION 'INVALID_PROFILE' USING ERRCODE='22023'; END IF;
 SELECT profile_revision INTO current_revision FROM adtis.startup WHERE id=target AND archived_at IS NULL FOR UPDATE;
 IF current_revision IS DISTINCT FROM expected_revision THEN RAISE EXCEPTION 'STALE_REVISION' USING ERRCODE='23514'; END IF;
 UPDATE adtis.startup SET name=new_name,city=new_city,sector=new_sector,profile_revision=profile_revision+1 WHERE id=target AND archived_at IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002'; END IF;
 PERFORM identity.security_event('COMPANY_PROFILE_UPDATED',target::text,request);
END $$;
CREATE FUNCTION identity.revoke_collaborator(uid text,target uuid,request uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));PERFORM identity.require_permission('enterprise.collaborator.manage',target);
 IF uid='lsnADMIN' OR EXISTS(SELECT 1 FROM identity.effective_assignments(uid) WHERE role='SUPERADMIN' OR (role='GESTOR_STARTUP' AND startup_id=target)) THEN RAISE EXCEPTION 'PROTECTED_ACCOUNT' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM identity.membership WHERE user_id=uid AND startup_id=target AND active) THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002'; END IF;
 UPDATE identity.membership SET active=false WHERE user_id=uid AND startup_id=target;
 UPDATE identity.assignment SET revoked_at=coalesce(revoked_at,now()) WHERE user_id=uid AND startup_id=target AND role='COLABORADOR';
 UPDATE identity.access_token SET revoked_at=now() WHERE login=(SELECT login FROM identity.principal WHERE user_id=uid) AND template->>'startupId'=target::text AND consumed_at IS NULL;
 UPDATE identity.authorization_revision SET revision=revision+1 WHERE singleton;
 PERFORM identity.security_event('COLLABORATOR_REVOKED',target::text,request);
END $$;
CREATE OR REPLACE FUNCTION identity.access_info(digest_value text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t identity.access_token;
BEGIN
 SELECT * INTO t FROM identity.access_token WHERE digest=digest_value;
 IF NOT FOUND OR t.revoked_at IS NOT NULL OR t.expires_at<=now() THEN RAISE EXCEPTION 'INVALID_TOKEN' USING ERRCODE='22023'; END IF;
 IF t.consumed_at IS NOT NULL THEN RAISE EXCEPTION 'TOKEN_USED' USING ERRCODE='23514'; END IF;
 RETURN jsonb_build_object('purpose',t.purpose,'login',t.login,'existingCredential',EXISTS(SELECT 1 FROM adtis.admin_credential WHERE user_id=coalesce(t.user_id,(SELECT user_id FROM identity.principal WHERE login=t.login))),
 'publicationSlug',(SELECT slug FROM captacao.publication WHERE id=nullif(t.template->>'prospectPublication','')::uuid));
END $$;
-- Adding an invitation does not invalidate an existing account's sessions or rotate its credential.
DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('identity.accept_access_019(text,text,text,text,uuid)'::regprocedure) INTO definition;
 definition:=replace(definition,'UPDATE adtis.admin_session SET revoked_at=now() WHERE user_id=uid AND revoked_at IS NULL;',
 'UPDATE adtis.admin_session SET revoked_at=now() WHERE t.purpose=''RECOVERY'' AND user_id=uid AND revoked_at IS NULL;');
 EXECUTE definition;
END $$;
ALTER FUNCTION identity.cached_response(text,uuid) RENAME TO cached_response_019;
CREATE FUNCTION identity.cached_response(route_name text,key_value uuid) RETURNS SETOF adtis.idempotency_record LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE item adtis.idempotency_record; parts text[]; sid uuid; d captacao.attachment;
BEGIN
 IF identity.actor() IS NULL THEN RAISE EXCEPTION 'SESSION_REQUIRED' USING ERRCODE='28000'; END IF;
 SELECT * INTO item FROM adtis.idempotency_record WHERE actor_id=identity.actor() AND route=route_name AND key=key_value;
 IF NOT FOUND THEN RETURN; END IF;
 IF route_name ~ '^POST /api/captacao/(forms/[a-f0-9-]{36}/draft|drafts/[a-f0-9-]{36}/(save|submit))$' THEN
  sid:=(item.response->>'id')::uuid;
  IF NOT captacao.can_respond(sid,false) THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 ELSIF route_name='POST /api/files' THEN
  SELECT * INTO d FROM captacao.attachment WHERE id=(item.response->>'id')::uuid;
  IF NOT captacao.can_attachment(d.id,false) OR NOT (
    (d.submission_id IS NOT NULL AND (captacao.can_respond(d.submission_id,false)
     OR EXISTS(SELECT 1 FROM captacao.submission s WHERE s.id=d.submission_id AND identity.can('enterprise.submission.write',s.startup_id))))
    OR EXISTS(SELECT 1 FROM workflow.document_request r WHERE r.id=d.document_request_id AND identity.can('enterprise.document.write',r.startup_id))
  ) THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 ELSIF route_name ~ '^POST /api/portal/startups/[a-f0-9-]{36}/collaborators/[^/]+/revoke$' THEN
  parts:=regexp_match(route_name,'/startups/([a-f0-9-]{36})/');sid:=parts[1]::uuid;PERFORM identity.require_permission('enterprise.collaborator.manage',sid);
 ELSIF route_name ~ '^POST /api/portal/startups/[a-f0-9-]{36}/profile$' THEN
  parts:=regexp_match(route_name,'/startups/([a-f0-9-]{36})/');sid:=parts[1]::uuid;
  PERFORM identity.require_permission('enterprise.profile.write',sid);PERFORM identity.require_permission('enterprise.profile.read',sid);
 ELSIF route_name ~ '^POST /api/disec/evaluations/[a-f0-9-]{36}/publish$' THEN
  parts:=regexp_match(route_name,'/evaluations/([a-f0-9-]{36})/');SELECT startup_id INTO sid FROM adtis.disec_evaluation WHERE id=parts[1]::uuid;
  PERFORM identity.require_permission('evaluation.publish',sid);PERFORM identity.require_permission('evaluation.read',sid);
 ELSIF route_name ~ '^POST /api/identity/analyses/[a-f0-9-]{36}/(assign|reviewer)$' THEN
  parts:=regexp_match(route_name,'/analyses/([a-f0-9-]{36})/');SELECT startup_id INTO sid FROM adtis.analysis WHERE id=parts[1]::uuid;
  PERFORM identity.require_permission('role.grant',sid);PERFORM identity.require_permission('evaluation.read',sid);
 ELSE RETURN QUERY SELECT * FROM identity.cached_response_019(route_name,key_value);RETURN; END IF;
 IF item.authorization_context IS NOT NULL AND item.authorization_context IS DISTINCT FROM identity.snapshot()->'activeContext' THEN RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT' USING ERRCODE='23514'; END IF;
 RETURN NEXT item;
END $$;
CREATE FUNCTION identity.ranking_source(action_name text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 PERFORM pg_advisory_xact_lock_shared(hashtext('adtis:authorization'));
 IF action_name NOT IN ('ranking.read','reports.read') OR action_name IS NULL THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 PERFORM identity.require_any_permission(action_name);
 RETURN coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (
  SELECT e.id evaluation_id,e.startup_id,s.name,s.sector,s.city,e.method_version,e.evaluator,e.created_at,e.completed_at,a.approved_at,
  jsonb_build_object('complete',e.result->'complete','final',e.result->'final','notes',e.result->'notes','route',e.result->'route','status',e.result->'status') result,
  (SELECT max(published_at) FROM workflow.result_release r WHERE r.evaluation_id=e.id) published_at,
  EXISTS(SELECT 1 FROM workflow.evaluation_revision r WHERE (r.replacement_id=e.id AND r.state='AUTHORIZED') OR (r.original_id=e.id AND r.state='REQUESTED')) in_review,
  EXISTS(SELECT 1 FROM workflow.document_request d WHERE d.startup_id=e.startup_id AND d.state NOT IN ('APPROVED','UNLINKED')) has_pending
  FROM adtis.disec_evaluation e JOIN adtis.startup s ON s.id=e.startup_id LEFT JOIN adtis.disec_approval a ON a.evaluation_id=e.id
  WHERE s.archived_at IS NULL AND identity.can_startup(action_name,s.id) ORDER BY e.created_at DESC,e.id DESC
 )x),'[]'::jsonb);
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA identity,captacao,workflow FROM PUBLIC,app_api,app_auth;
INSERT INTO adtis.schema_migration(version) VALUES('020_capture_completion');
