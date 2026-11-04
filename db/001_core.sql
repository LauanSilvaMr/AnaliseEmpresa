CREATE SCHEMA IF NOT EXISTS adtis;
REVOKE ALL ON SCHEMA adtis FROM PUBLIC;
SET search_path = adtis, pg_catalog;
CREATE TABLE IF NOT EXISTS schema_migration(version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS app_user(id text PRIMARY KEY, name text NOT NULL, role text NOT NULL CHECK(role IN ('ADMIN','ANALISTA','USUARIO')));
CREATE FUNCTION actor_id() RETURNS text LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('adtis.actor_id',true),'') $$;
CREATE FUNCTION actor_role() RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=adtis,pg_catalog AS $$ SELECT role FROM app_user WHERE id=actor_id() $$;
CREATE TABLE startup(id uuid PRIMARY KEY, external_id text UNIQUE, name text NOT NULL CHECK(length(name) BETWEEN 1 AND 80), sector text NOT NULL, city text NOT NULL CHECK(length(city) BETWEEN 1 AND 80), payload jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE analysis(id uuid PRIMARY KEY, startup_id uuid NOT NULL REFERENCES startup, state text NOT NULL DEFAULT 'EM_TRIAGEM' CHECK(state IN ('EM_TRIAGEM','REPROVADA_TRIAGEM','EM_AUDITORIA','EM_REVISAO','CONCLUIDA','PUBLICADA','SUBSTITUIDA')), assigned_to text NOT NULL REFERENCES app_user, reviewed_by text REFERENCES app_user, revision integer NOT NULL DEFAULT 1, result jsonb, triage jsonb, review_note text, criteria_version text NOT NULL DEFAULT 'demo-1.0', engine_version text NOT NULL DEFAULT 'rules-1.0.0', created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), CHECK(reviewed_by IS NULL OR reviewed_by<>assigned_to));
CREATE UNIQUE INDEX analysis_current_startup ON analysis(startup_id) WHERE state NOT IN ('SUBSTITUIDA','REPROVADA_TRIAGEM');
CREATE TABLE score(analysis_id uuid REFERENCES analysis, criterion smallint NOT NULL CHECK(criterion BETWEEN 1 AND 33), value smallint NOT NULL CHECK(value BETWEEN 0 AND 5), evidence text NOT NULL DEFAULT '', origin text NOT NULL DEFAULT 'HUMANO' CHECK(origin IN ('HUMANO','MOTOR')), PRIMARY KEY(analysis_id,criterion), CHECK(value=0 OR length(trim(evidence))>0));
CREATE TABLE red_flag(id uuid PRIMARY KEY, analysis_id uuid NOT NULL REFERENCES analysis, severity text NOT NULL CHECK(severity IN ('CRITICO','ALTO','MEDIO')), title text NOT NULL CHECK(length(title) BETWEEN 1 AND 200), resolved boolean NOT NULL DEFAULT false, resolution text, CHECK(NOT resolved OR length(trim(resolution))>0));
CREATE TABLE analysis_comment(id uuid PRIMARY KEY, analysis_id uuid NOT NULL REFERENCES analysis, actor_id text NOT NULL REFERENCES app_user, body text NOT NULL CHECK(length(body) BETWEEN 1 AND 2000), created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE audit_event(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, actor_id text NOT NULL, role text NOT NULL, action text NOT NULL, target text NOT NULL, before_data jsonb, after_data jsonb, request_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE outbox_event(id uuid PRIMARY KEY, event_type text NOT NULL, target text NOT NULL, payload jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE idempotency_record(actor_id text NOT NULL, route text NOT NULL, key uuid NOT NULL, request_hash text NOT NULL, response jsonb NOT NULL, status integer NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(actor_id,route,key));
CREATE FUNCTION can_edit(a analysis) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT actor_role() IN ('ADMIN','ANALISTA') AND a.assigned_to=actor_id() AND a.state IN ('EM_TRIAGEM','EM_AUDITORIA') $$;
CREATE FUNCTION protect_analysis() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='INSERT' THEN
   IF NEW.state<>'EM_TRIAGEM' THEN RAISE EXCEPTION 'Initial state must be EM_TRIAGEM' USING ERRCODE='23514'; END IF;
   RETURN NEW;
 END IF;
 IF current_user='app_api' THEN
   IF OLD.state='EM_REVISAO' THEN
     IF actor_id()=OLD.assigned_to OR (to_jsonb(NEW)-ARRAY['state','reviewed_by','review_note','revision','updated_at']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['state','reviewed_by','review_note','revision','updated_at']) THEN RAISE EXCEPTION 'Review only by an independent reviewer' USING ERRCODE='23514'; END IF;
   ELSIF NOT can_edit(OLD) THEN RAISE EXCEPTION 'Analysis is not assigned or editable' USING ERRCODE='23514'; END IF;
   IF NEW.assigned_to<>OLD.assigned_to OR NEW.startup_id<>OLD.startup_id OR NEW.criteria_version<>OLD.criteria_version OR NEW.engine_version<>OLD.engine_version THEN RAISE EXCEPTION 'Protected analysis fields' USING ERRCODE='23514'; END IF;
 END IF;
 IF OLD.state IN ('CONCLUIDA','PUBLICADA','SUBSTITUIDA','REPROVADA_TRIAGEM') AND (NEW.result IS DISTINCT FROM OLD.result OR NEW.assigned_to<>OLD.assigned_to OR NEW.review_note IS DISTINCT FROM OLD.review_note) THEN RAISE EXCEPTION 'Frozen analysis' USING ERRCODE='23514'; END IF;
 IF NEW.state<>OLD.state THEN
   IF NOT ((OLD.state='EM_TRIAGEM' AND NEW.state IN ('EM_AUDITORIA','REPROVADA_TRIAGEM')) OR (OLD.state='EM_AUDITORIA' AND NEW.state='EM_REVISAO') OR (OLD.state='EM_REVISAO' AND NEW.state IN ('EM_AUDITORIA','CONCLUIDA')) OR (OLD.state='CONCLUIDA' AND NEW.state='PUBLICADA') OR (OLD.state='PUBLICADA' AND NEW.state='SUBSTITUIDA')) THEN RAISE EXCEPTION 'Invalid transition' USING ERRCODE='23514'; END IF;
   IF OLD.state='EM_REVISAO' AND (actor_id()=OLD.assigned_to OR NEW.reviewed_by IS DISTINCT FROM actor_id()) THEN RAISE EXCEPTION 'Independent reviewer required' USING ERRCODE='23514'; END IF;
   IF NEW.state='EM_AUDITORIA' AND OLD.state='EM_TRIAGEM' AND coalesce(NEW.triage->>'approved','false')<>'true' THEN RAISE EXCEPTION 'Triage approval required' USING ERRCODE='23514'; END IF;
   IF NEW.state='CONCLUIDA' AND (OLD.result IS NULL OR (SELECT count(*) FROM score WHERE analysis_id=OLD.id)<>33) THEN RAISE EXCEPTION 'Complete assessment required' USING ERRCODE='23514'; END IF;
   IF NEW.state='PUBLICADA' THEN RAISE EXCEPTION 'Publication blocked: unapproved demo rules' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER analysis_guard BEFORE INSERT OR UPDATE ON analysis FOR EACH ROW EXECUTE FUNCTION protect_analysis();
CREATE FUNCTION protect_assessment_child() RETURNS trigger LANGUAGE plpgsql AS $$ DECLARE a analysis; BEGIN
 SELECT * INTO a FROM analysis WHERE id=COALESCE(NEW.analysis_id,OLD.analysis_id);
 IF a.state<>'EM_AUDITORIA' OR NOT can_edit(a) THEN RAISE EXCEPTION 'Assessment is not editable' USING ERRCODE='23514'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
CREATE TRIGGER score_guard BEFORE INSERT OR UPDATE OR DELETE ON score FOR EACH ROW EXECUTE FUNCTION protect_assessment_child();
CREATE TRIGGER flag_guard BEFORE INSERT OR UPDATE OR DELETE ON red_flag FOR EACH ROW EXECUTE FUNCTION protect_assessment_child();
CREATE FUNCTION prevent_audit_mutation() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Audit is append-only' USING ERRCODE='23514'; END $$;
CREATE TRIGGER audit_guard BEFORE UPDATE OR DELETE ON audit_event FOR EACH ROW EXECUTE FUNCTION prevent_audit_mutation();
ALTER TABLE startup ENABLE ROW LEVEL SECURITY; ALTER TABLE startup FORCE ROW LEVEL SECURITY;
ALTER TABLE analysis ENABLE ROW LEVEL SECURITY; ALTER TABLE analysis FORCE ROW LEVEL SECURITY;
ALTER TABLE score ENABLE ROW LEVEL SECURITY; ALTER TABLE score FORCE ROW LEVEL SECURITY;
ALTER TABLE red_flag ENABLE ROW LEVEL SECURITY; ALTER TABLE red_flag FORCE ROW LEVEL SECURITY;
ALTER TABLE analysis_comment ENABLE ROW LEVEL SECURITY; ALTER TABLE analysis_comment FORCE ROW LEVEL SECURITY;
ALTER TABLE audit_event ENABLE ROW LEVEL SECURITY; ALTER TABLE audit_event FORCE ROW LEVEL SECURITY;
ALTER TABLE idempotency_record ENABLE ROW LEVEL SECURITY; ALTER TABLE idempotency_record FORCE ROW LEVEL SECURITY;
CREATE POLICY startup_read ON startup FOR SELECT USING(actor_role() IN ('ADMIN','ANALISTA') OR (actor_role()='USUARIO' AND payload->>'state'='PUBLICADA'));
CREATE POLICY startup_create ON startup FOR INSERT WITH CHECK(actor_role() IN ('ADMIN','ANALISTA'));
CREATE POLICY analysis_read ON analysis FOR SELECT USING(actor_role() IN ('ADMIN','ANALISTA'));
CREATE POLICY analysis_create ON analysis FOR INSERT WITH CHECK(actor_role() IN ('ADMIN','ANALISTA') AND assigned_to=actor_id());
CREATE POLICY analysis_update ON analysis FOR UPDATE USING(actor_role() IN ('ADMIN','ANALISTA')) WITH CHECK(actor_role() IN ('ADMIN','ANALISTA'));
CREATE POLICY score_read ON score FOR SELECT USING(actor_role() IN ('ADMIN','ANALISTA'));
CREATE POLICY score_write ON score FOR ALL USING(EXISTS(SELECT 1 FROM analysis a WHERE a.id=analysis_id AND can_edit(a))) WITH CHECK(EXISTS(SELECT 1 FROM analysis a WHERE a.id=analysis_id AND can_edit(a)));
CREATE POLICY flag_read ON red_flag FOR SELECT USING(actor_role() IN ('ADMIN','ANALISTA'));
CREATE POLICY flag_write ON red_flag FOR ALL USING(EXISTS(SELECT 1 FROM analysis a WHERE a.id=analysis_id AND can_edit(a))) WITH CHECK(EXISTS(SELECT 1 FROM analysis a WHERE a.id=analysis_id AND can_edit(a)));
CREATE POLICY comment_read ON analysis_comment FOR SELECT USING(actor_role() IN ('ADMIN','ANALISTA'));
CREATE POLICY comment_write ON analysis_comment FOR INSERT WITH CHECK(actor_role() IN ('ADMIN','ANALISTA') AND actor_id=adtis.actor_id());
CREATE POLICY audit_read ON audit_event FOR SELECT USING(actor_role()='ADMIN');
CREATE POLICY audit_insert ON audit_event FOR INSERT WITH CHECK(actor_id=adtis.actor_id() AND role=actor_role());
CREATE POLICY idem_owner ON idempotency_record USING(actor_id=adtis.actor_id()) WITH CHECK(actor_id=adtis.actor_id());
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA adtis FROM PUBLIC;
INSERT INTO schema_migration(version) VALUES ('001_core');
