SET search_path=adtis,pg_catalog;
CREATE TABLE disec_method (
 version integer PRIMARY KEY CHECK(version>0),
 config jsonb NOT NULL CHECK(jsonb_typeof(config)='object'),
 reason text NOT NULL CHECK(length(reason) BETWEEN 10 AND 2000),
 created_by text NOT NULL REFERENCES app_user,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE disec_evaluation (
 id uuid PRIMARY KEY,
 startup_id uuid NOT NULL REFERENCES startup,
 analysis_id uuid NOT NULL REFERENCES analysis,
 method_version integer NOT NULL REFERENCES disec_method,
 evaluator text NOT NULL REFERENCES app_user,
 supersedes uuid REFERENCES disec_evaluation,
 payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
 result jsonb NOT NULL CHECK(jsonb_typeof(result)='object'),
 created_at timestamptz NOT NULL DEFAULT now(),
 completed_at timestamptz,
 revision integer NOT NULL DEFAULT 1,
 CHECK((completed_at IS NULL AND result->>'status'='Em avaliação') OR (completed_at IS NOT NULL AND result->>'complete'='true'))
);
CREATE INDEX disec_startup_history ON disec_evaluation(startup_id,created_at DESC);
ALTER TABLE disec_method ENABLE ROW LEVEL SECURITY;
ALTER TABLE disec_method FORCE ROW LEVEL SECURITY;
ALTER TABLE disec_evaluation ENABLE ROW LEVEL SECURITY;
ALTER TABLE disec_evaluation FORCE ROW LEVEL SECURITY;
CREATE POLICY disec_method_read ON disec_method FOR SELECT USING(actor_role() IN ('ADMIN','ANALISTA'));
CREATE POLICY disec_method_write ON disec_method FOR INSERT WITH CHECK(actor_role()='ADMIN' AND created_by=actor_id());
CREATE POLICY disec_evaluation_read ON disec_evaluation FOR SELECT USING(actor_role() IN ('ADMIN','ANALISTA'));
CREATE POLICY disec_evaluation_insert ON disec_evaluation FOR INSERT WITH CHECK(evaluator=actor_id() AND EXISTS(SELECT 1 FROM analysis a JOIN startup s ON s.id=a.startup_id WHERE a.id=analysis_id AND a.startup_id=disec_evaluation.startup_id AND s.archived_at IS NULL AND a.assigned_to=actor_id() AND a.state='EM_AUDITORIA'));
CREATE POLICY disec_evaluation_update ON disec_evaluation FOR UPDATE USING(evaluator=actor_id() AND completed_at IS NULL) WITH CHECK(evaluator=actor_id());
CREATE TRIGGER disec_method_immutable BEFORE UPDATE OR DELETE ON disec_method FOR EACH ROW EXECUTE FUNCTION prevent_audit_mutation();
CREATE FUNCTION protect_disec_evaluation() RETURNS trigger LANGUAGE plpgsql SET search_path=adtis,pg_catalog AS $$
BEGIN
 IF TG_OP='DELETE' OR OLD.completed_at IS NOT NULL THEN RAISE EXCEPTION 'Completed evaluation is immutable' USING ERRCODE='23514'; END IF;
 IF (to_jsonb(NEW)-ARRAY['payload','result','revision','completed_at']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['payload','result','revision','completed_at']) OR NEW.revision<>OLD.revision+1 THEN RAISE EXCEPTION 'Protected evaluation fields' USING ERRCODE='23514'; END IF;
 IF NOT EXISTS(SELECT 1 FROM analysis a JOIN startup s ON s.id=a.startup_id WHERE a.id=OLD.analysis_id AND a.assigned_to=actor_id() AND a.state='EM_AUDITORIA' AND s.archived_at IS NULL) THEN RAISE EXCEPTION 'Not editable' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER disec_evaluation_guard BEFORE UPDATE OR DELETE ON disec_evaluation FOR EACH ROW EXECUTE FUNCTION protect_disec_evaluation();
GRANT SELECT,INSERT ON disec_method TO app_api;
GRANT SELECT,INSERT,UPDATE ON disec_evaluation TO app_api;
REVOKE ALL ON FUNCTION protect_disec_evaluation() FROM PUBLIC;
INSERT INTO schema_migration(version) VALUES('009_disec_evaluation');
