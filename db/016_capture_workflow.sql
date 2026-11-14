SET search_path=pg_catalog;
CREATE SCHEMA captacao AUTHORIZATION app_migrator;
CREATE SCHEMA workflow AUTHORIZATION app_migrator;
REVOKE ALL ON SCHEMA captacao,workflow FROM PUBLIC,app_auth;
CREATE TABLE captacao.questionnaire(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),title text NOT NULL CHECK(length(title) BETWEEN 1 AND 200),created_by text NOT NULL REFERENCES adtis.app_user(id),created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE captacao.version(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),questionnaire_id uuid NOT NULL REFERENCES captacao.questionnaire(id),number integer NOT NULL CHECK(number>0),definition jsonb NOT NULL CHECK(jsonb_typeof(definition)='object'),state text NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','REVIEW','PUBLISHED')),revision integer NOT NULL DEFAULT 1,published_at timestamptz,created_by text NOT NULL REFERENCES adtis.app_user(id),created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(questionnaire_id,number));
CREATE TABLE captacao.publication(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),version_id uuid NOT NULL REFERENCES captacao.version(id),slug uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),audience text NOT NULL DEFAULT 'AUTHENTICATED' CHECK(audience IN ('AUTHENTICATED','INVITED')),state text NOT NULL DEFAULT 'OPEN' CHECK(state IN ('OPEN','SUSPENDED','CLOSED','ARCHIVED')),starts_at timestamptz NOT NULL DEFAULT now(),ends_at timestamptz,created_by text NOT NULL REFERENCES adtis.app_user(id),created_at timestamptz NOT NULL DEFAULT now(),CHECK(ends_at IS NULL OR ends_at>starts_at),UNIQUE(id,version_id));
CREATE TABLE captacao.library(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),label text NOT NULL,definition jsonb NOT NULL,version integer NOT NULL DEFAULT 1,created_by text NOT NULL REFERENCES adtis.app_user(id),created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE captacao.submission(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),publication_id uuid NOT NULL,version_id uuid NOT NULL,FOREIGN KEY(publication_id,version_id) REFERENCES captacao.publication(id,version_id),author_id text NOT NULL REFERENCES adtis.app_user(id),startup_id uuid REFERENCES adtis.startup(id) ON DELETE SET NULL,startup_reference uuid,state text NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','SUBMITTED')),triage_state text NOT NULL DEFAULT 'RECEIVED' CHECK(triage_state IN ('RECEIVED','INCOMPLETE','DOCUMENTS','VERIFYING','VALIDATED','INELIGIBLE','LINKED','ARCHIVED','UNLINKED')),answers jsonb NOT NULL DEFAULT '{}',revision integer NOT NULL DEFAULT 1,submitted_at timestamptz,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now());
CREATE UNIQUE INDEX submission_draft_unique ON captacao.submission(publication_id,author_id) WHERE state='DRAFT';
CREATE INDEX submission_startup_idx ON captacao.submission(startup_id);
CREATE TABLE captacao.submission_event(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,submission_id uuid NOT NULL REFERENCES captacao.submission(id),actor_id text NOT NULL REFERENCES adtis.app_user(id),action text NOT NULL,reason text,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE captacao.attachment(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),submission_id uuid NOT NULL REFERENCES captacao.submission(id),question_id text NOT NULL,object_key text UNIQUE NOT NULL CHECK(object_key ~ '^[a-f0-9]{64}$'),name text NOT NULL,size bigint NOT NULL CHECK(size BETWEEN 1 AND 10485760),sha256 text NOT NULL CHECK(sha256 ~ '^[a-f0-9]{64}$'),mime text NOT NULL,state text NOT NULL DEFAULT 'QUARANTINE' CHECK(state IN ('QUARANTINE','CLEAN','REJECTED')),uploaded_by text NOT NULL REFERENCES adtis.app_user(id),created_at timestamptz NOT NULL DEFAULT now());
CREATE FUNCTION captacao.protect_version() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF TG_OP='DELETE' OR OLD.state='PUBLISHED' THEN RAISE EXCEPTION 'PUBLISHED_VERSION_IMMUTABLE' USING ERRCODE='23514'; END IF;
 IF NEW.state='PUBLISHED' AND (OLD.state<>'REVIEW' OR NEW.definition IS DISTINCT FROM OLD.definition) THEN RAISE EXCEPTION 'REVIEW_REQUIRED' USING ERRCODE='23514'; END IF;
 IF OLD.state='REVIEW' AND NEW.definition IS DISTINCT FROM OLD.definition AND NEW.state<>'DRAFT' THEN RAISE EXCEPTION 'REVIEW_INVALIDATED' USING ERRCODE='23514'; END IF;
 IF NEW.id<>OLD.id OR NEW.questionnaire_id<>OLD.questionnaire_id OR NEW.number<>OLD.number THEN RAISE EXCEPTION 'VERSION_ID_IMMUTABLE' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER protect_version BEFORE UPDATE OR DELETE ON captacao.version FOR EACH ROW EXECUTE FUNCTION captacao.protect_version();
CREATE FUNCTION captacao.protect_submission() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF current_user='app_api' AND TG_OP='UPDATE' THEN
  IF NEW.revision<>OLD.revision+1 THEN RAISE EXCEPTION 'STALE_REVISION' USING ERRCODE='23514'; END IF;
  IF NEW.triage_state IS DISTINCT FROM OLD.triage_state OR NEW.startup_id IS DISTINCT FROM OLD.startup_id THEN
   PERFORM identity.require_permission('captacao.triage',OLD.startup_id);
   PERFORM identity.require_permission('captacao.triage',NEW.startup_id);
  END IF;
  IF NEW.answers IS DISTINCT FROM OLD.answers OR NEW.state IS DISTINCT FROM OLD.state THEN
   PERFORM identity.require_permission('enterprise.submission.write',OLD.startup_id);
   IF OLD.author_id IS DISTINCT FROM identity.actor() THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
  END IF;
 END IF;
 IF TG_OP='DELETE' OR NEW.version_id<>OLD.version_id OR NEW.publication_id<>OLD.publication_id OR NEW.author_id<>OLD.author_id OR (OLD.state='SUBMITTED' AND (NEW.answers<>OLD.answers OR NEW.state<>OLD.state OR NEW.submitted_at IS DISTINCT FROM OLD.submitted_at)) THEN RAISE EXCEPTION 'SUBMISSION_ORIGINAL_IMMUTABLE' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER protect_submission BEFORE UPDATE OR DELETE ON captacao.submission FOR EACH ROW EXECUTE FUNCTION captacao.protect_submission();
CREATE FUNCTION captacao.can_submission(sid uuid,write_access boolean DEFAULT false) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM captacao.submission s WHERE s.id=sid AND (identity.can(CASE WHEN write_access THEN 'captacao.triage' ELSE 'captacao.read' END,s.startup_id) OR (s.author_id=identity.actor() AND s.startup_id IS NOT NULL AND identity.can(CASE WHEN write_access THEN 'enterprise.submission.write' ELSE 'enterprise.submission.read' END,s.startup_id))))
$$;
CREATE TABLE workflow.document_request(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),startup_id uuid REFERENCES adtis.startup(id) ON DELETE SET NULL,startup_reference uuid NOT NULL,analysis_id uuid REFERENCES adtis.analysis(id) ON DELETE SET NULL,analysis_reference uuid,title text NOT NULL CHECK(length(title) BETWEEN 1 AND 200),reason text NOT NULL CHECK(length(reason) BETWEEN 8 AND 2000),state text NOT NULL DEFAULT 'REQUESTED' CHECK(state IN ('REQUESTED','SENT','REVIEWING','APPROVED','REJECTED','CORRECTION','UNLINKED')),due_at timestamptz,requested_by text NOT NULL REFERENCES adtis.app_user(id),revision integer NOT NULL DEFAULT 1,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE workflow.document_evidence(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),request_id uuid NOT NULL REFERENCES workflow.document_request(id),attachment_id uuid NOT NULL REFERENCES captacao.attachment(id),submitted_by text NOT NULL REFERENCES adtis.app_user(id),created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE workflow.evaluation_revision(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),startup_id uuid REFERENCES adtis.startup(id) ON DELETE SET NULL,startup_reference uuid NOT NULL,original_id uuid REFERENCES adtis.disec_evaluation(id) ON DELETE SET NULL,original_reference uuid NOT NULL,replacement_id uuid REFERENCES adtis.disec_evaluation(id) ON DELETE SET NULL,reason text NOT NULL CHECK(length(reason) BETWEEN 10 AND 2000),requested_by text NOT NULL REFERENCES adtis.app_user(id),authorized_by text REFERENCES adtis.app_user(id),state text NOT NULL DEFAULT 'REQUESTED' CHECK(state IN ('REQUESTED','AUTHORIZED','REJECTED','COMPLETED','UNLINKED')),created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE workflow.plan(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),startup_id uuid REFERENCES adtis.startup(id) ON DELETE SET NULL,startup_reference uuid NOT NULL,title text NOT NULL CHECK(length(title) BETWEEN 1 AND 200),route text NOT NULL CHECK(route IN ('Converter','Desenvolver','Conectar','Nutrir')),reason text NOT NULL,owner_id text NOT NULL REFERENCES adtis.app_user(id),state text NOT NULL DEFAULT 'ACTIVE' CHECK(state IN ('ACTIVE','COMPLETED','UNLINKED')),revision integer NOT NULL DEFAULT 1,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE workflow.task(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),plan_id uuid NOT NULL REFERENCES workflow.plan(id),title text NOT NULL CHECK(length(title) BETWEEN 1 AND 200),assigned_to text NOT NULL REFERENCES adtis.app_user(id),due_at timestamptz,state text NOT NULL DEFAULT 'OPEN' CHECK(state IN ('OPEN','DOING','DONE','CANCELLED')),revision integer NOT NULL DEFAULT 1,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE workflow.interaction(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),plan_id uuid NOT NULL REFERENCES workflow.plan(id),kind text NOT NULL CHECK(kind IN ('MEETING','REFERRAL','NOTE','RECOMMENDATION','ROUTE_CHANGE')),body text NOT NULL CHECK(length(body) BETWEEN 1 AND 2000),actor_id text NOT NULL REFERENCES adtis.app_user(id),created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE workflow.notification(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id text NOT NULL REFERENCES adtis.app_user(id),startup_reference uuid,kind text NOT NULL,target uuid NOT NULL,read_at timestamptz,dedupe text NOT NULL UNIQUE,created_at timestamptz NOT NULL DEFAULT now());
CREATE FUNCTION workflow.can_plan(pid uuid,write_access boolean DEFAULT false) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM workflow.plan p WHERE p.id=pid AND p.startup_id IS NOT NULL AND (identity.can(CASE WHEN write_access THEN 'workflow.manage' ELSE 'workflow.read' END,p.startup_id) OR identity.can(CASE WHEN write_access THEN 'enterprise.workflow.write' ELSE 'enterprise.workflow.read' END,p.startup_id)))
$$;
DO $$ DECLARE t record; BEGIN
 FOR t IN SELECT schemaname,tablename FROM pg_tables WHERE schemaname IN ('captacao','workflow') LOOP
 EXECUTE format('ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY',t.schemaname,t.tablename);
 EXECUTE format('ALTER TABLE %I.%I FORCE ROW LEVEL SECURITY',t.schemaname,t.tablename);
 EXECUTE format('CREATE POLICY owner_only ON %I.%I TO app_migrator USING(true) WITH CHECK(true)',t.schemaname,t.tablename);
 END LOOP;
END $$;
CREATE POLICY questionnaire_read ON captacao.questionnaire FOR SELECT TO app_api USING(identity.can('questionnaire.read'));
CREATE POLICY questionnaire_insert ON captacao.questionnaire FOR INSERT TO app_api WITH CHECK(identity.can('questionnaire.manage') AND created_by=identity.actor());
CREATE POLICY version_read ON captacao.version FOR SELECT TO app_api USING(identity.can('questionnaire.read') OR (state='PUBLISHED' AND EXISTS(SELECT 1 FROM captacao.publication p WHERE p.version_id=captacao.version.id AND p.state='OPEN')));
CREATE POLICY version_insert ON captacao.version FOR INSERT TO app_api WITH CHECK(identity.can('questionnaire.manage') AND created_by=identity.actor() AND state='DRAFT');
CREATE POLICY version_update ON captacao.version FOR UPDATE TO app_api USING(identity.can('questionnaire.manage')) WITH CHECK(identity.can('questionnaire.manage') AND (state<>'PUBLISHED' OR (identity.can('questionnaire.publish') AND identity.recent())));
CREATE POLICY publication_read ON captacao.publication FOR SELECT TO app_api USING(identity.can('questionnaire.read') OR (audience='AUTHENTICATED' AND state='OPEN' AND starts_at<=now() AND (ends_at IS NULL OR ends_at>now()) AND identity.actor() IS NOT NULL));
CREATE POLICY publication_insert ON captacao.publication FOR INSERT TO app_api WITH CHECK(identity.can('questionnaire.publish') AND identity.recent() AND created_by=identity.actor() AND EXISTS(SELECT 1 FROM captacao.version v WHERE v.id=version_id AND v.state='PUBLISHED'));
CREATE POLICY publication_update ON captacao.publication FOR UPDATE TO app_api USING(identity.can('questionnaire.publish') AND identity.recent()) WITH CHECK(identity.can('questionnaire.publish') AND identity.recent());
CREATE POLICY library_read ON captacao.library FOR SELECT TO app_api USING(identity.can('questionnaire.read'));
CREATE POLICY library_insert ON captacao.library FOR INSERT TO app_api WITH CHECK(identity.can('questionnaire.library') AND created_by=identity.actor());
CREATE POLICY submission_read ON captacao.submission FOR SELECT TO app_api USING(identity.can('captacao.read',startup_id) OR (author_id=identity.actor() AND identity.can('enterprise.submission.read',startup_id)));
CREATE POLICY submission_insert ON captacao.submission FOR INSERT TO app_api WITH CHECK(state='DRAFT' AND triage_state='RECEIVED' AND author_id=identity.actor() AND startup_id IS NOT NULL AND identity.can('enterprise.submission.write',startup_id) AND EXISTS(SELECT 1 FROM captacao.publication p WHERE p.id=publication_id AND p.version_id=captacao.submission.version_id AND p.audience='AUTHENTICATED' AND p.state='OPEN' AND p.starts_at<=now() AND (p.ends_at IS NULL OR p.ends_at>now())));
CREATE POLICY submission_update ON captacao.submission FOR UPDATE TO app_api USING(identity.can('captacao.triage',startup_id) OR (author_id=identity.actor() AND identity.can('enterprise.submission.write',startup_id))) WITH CHECK(identity.can('captacao.triage',startup_id) OR (author_id=identity.actor() AND identity.can('enterprise.submission.write',startup_id)));
CREATE POLICY submission_event_read ON captacao.submission_event FOR SELECT TO app_api USING(captacao.can_submission(submission_id));
CREATE POLICY submission_event_insert ON captacao.submission_event FOR INSERT TO app_api WITH CHECK(captacao.can_submission(submission_id,true) AND actor_id=identity.actor());
CREATE POLICY attachment_read ON captacao.attachment FOR SELECT TO app_api USING(captacao.can_submission(submission_id));
CREATE POLICY attachment_insert ON captacao.attachment FOR INSERT TO app_api WITH CHECK(captacao.can_submission(submission_id,true) AND uploaded_by=identity.actor() AND state='QUARANTINE');
CREATE POLICY document_read ON workflow.document_request FOR SELECT TO app_api USING(identity.can('document.read',startup_id) OR identity.can('enterprise.document.read',startup_id));
CREATE POLICY document_insert ON workflow.document_request FOR INSERT TO app_api WITH CHECK(identity.can('document.request',startup_id) AND requested_by=identity.actor());
CREATE POLICY document_update ON workflow.document_request FOR UPDATE TO app_api USING(identity.can('document.review',startup_id) OR identity.can('enterprise.document.write',startup_id)) WITH CHECK(identity.can('document.review',startup_id) OR identity.can('enterprise.document.write',startup_id));
CREATE POLICY evidence_read ON workflow.document_evidence FOR SELECT TO app_api USING(EXISTS(SELECT 1 FROM workflow.document_request d WHERE d.id=request_id));
CREATE POLICY evidence_insert ON workflow.document_evidence FOR INSERT TO app_api WITH CHECK(submitted_by=identity.actor() AND EXISTS(SELECT 1 FROM workflow.document_request d JOIN captacao.attachment a ON a.id=attachment_id JOIN captacao.submission s ON s.id=a.submission_id WHERE d.id=request_id AND d.startup_id=s.startup_id AND a.state='CLEAN' AND identity.can('enterprise.document.write',d.startup_id)));
CREATE POLICY revision_read ON workflow.evaluation_revision FOR SELECT TO app_api USING(identity.can('evaluation.read',startup_id));
CREATE POLICY revision_insert ON workflow.evaluation_revision FOR INSERT TO app_api WITH CHECK(identity.can('evaluation.reopen',startup_id) AND requested_by=identity.actor());
CREATE POLICY revision_update ON workflow.evaluation_revision FOR UPDATE TO app_api USING(identity.can('evaluation.approve',startup_id) AND identity.recent()) WITH CHECK(identity.can('evaluation.approve',startup_id) AND identity.recent());
CREATE POLICY plan_read ON workflow.plan FOR SELECT TO app_api USING(identity.can('workflow.read',startup_id) OR identity.can('enterprise.workflow.read',startup_id));
CREATE POLICY plan_insert ON workflow.plan FOR INSERT TO app_api WITH CHECK(identity.can('workflow.manage',startup_id) AND owner_id=identity.actor());
CREATE POLICY plan_update ON workflow.plan FOR UPDATE TO app_api USING(workflow.can_plan(id,true)) WITH CHECK(workflow.can_plan(id,true));
CREATE POLICY task_read ON workflow.task FOR SELECT TO app_api USING(workflow.can_plan(plan_id));
CREATE POLICY task_insert ON workflow.task FOR INSERT TO app_api WITH CHECK(workflow.can_plan(plan_id,true));
CREATE POLICY task_update ON workflow.task FOR UPDATE TO app_api USING(workflow.can_plan(plan_id,true)) WITH CHECK(workflow.can_plan(plan_id,true));
CREATE POLICY interaction_read ON workflow.interaction FOR SELECT TO app_api USING(workflow.can_plan(plan_id));
CREATE POLICY interaction_insert ON workflow.interaction FOR INSERT TO app_api WITH CHECK(workflow.can_plan(plan_id,true) AND actor_id=identity.actor());
CREATE POLICY notification_read ON workflow.notification FOR SELECT TO app_api USING(user_id=identity.actor() AND (startup_reference IS NULL OR identity.can('workflow.read',startup_reference) OR identity.can('enterprise.workflow.read',startup_reference)));
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA captacao,workflow FROM PUBLIC,app_api,app_auth;
REVOKE ALL ON ALL TABLES IN SCHEMA captacao,workflow FROM PUBLIC,app_api,app_auth;
GRANT USAGE ON SCHEMA captacao,workflow TO app_api;
GRANT SELECT,INSERT ON captacao.questionnaire,captacao.library,captacao.submission_event,captacao.attachment,workflow.document_evidence,workflow.interaction TO app_api;
GRANT SELECT,INSERT,UPDATE ON captacao.version,captacao.publication,captacao.submission,workflow.document_request,workflow.evaluation_revision,workflow.plan,workflow.task TO app_api;
-- No update endpoint exists for workflow state yet: keep those writes closed.
REVOKE UPDATE ON workflow.document_request,workflow.evaluation_revision,workflow.plan,workflow.task FROM app_api;
REVOKE UPDATE ON captacao.publication,captacao.version,captacao.submission FROM app_api;
GRANT UPDATE(state) ON captacao.publication TO app_api;
GRANT UPDATE(definition,state,revision,published_at) ON captacao.version TO app_api;
GRANT UPDATE(answers,state,submitted_at,revision,updated_at,triage_state,startup_id,startup_reference) ON captacao.submission TO app_api;
GRANT SELECT ON workflow.notification TO app_api;
GRANT USAGE,SELECT ON ALL SEQUENCES IN SCHEMA captacao,workflow TO app_api;
INSERT INTO adtis.schema_migration(version) VALUES('016_capture_workflow');
