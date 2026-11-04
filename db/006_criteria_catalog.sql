SET search_path=adtis,pg_catalog;
CREATE FUNCTION valid_criteria_items(items jsonb) RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path=adtis,pg_catalog AS $$
DECLARE x jsonb; ids int[]='{}'; names text[]='{}'; dims int[]='{}'; i int; d int; n text;
BEGIN
 IF jsonb_typeof(items)<>'array' OR jsonb_array_length(items) NOT BETWEEN 4 AND 200 THEN RETURN false; END IF;
 FOR x IN SELECT value FROM jsonb_array_elements(items) LOOP
  IF jsonb_typeof(x)<>'object' OR x-ARRAY['criterion','dimension','name','description']<>'{}'::jsonb OR NOT x ?& ARRAY['criterion','dimension','name','description'] THEN RETURN false; END IF;
  IF jsonb_typeof(x->'criterion')<>'number' OR (x->>'criterion') !~ '^[0-9]+$' OR jsonb_typeof(x->'dimension')<>'number' OR (x->>'dimension') !~ '^[0-3]$' OR jsonb_typeof(x->'name')<>'string' OR length(trim(x->>'name')) NOT BETWEEN 3 AND 120 OR jsonb_typeof(x->'description')<>'string' OR length(trim(x->>'description'))>1000 THEN RETURN false; END IF;
  i=(x->>'criterion')::int; d=(x->>'dimension')::int; n=lower(trim(x->>'name'));
  IF i NOT BETWEEN 1 AND 1000 OR i=ANY(ids) OR n=ANY(names) THEN RETURN false; END IF;
  ids=array_append(ids,i); names=array_append(names,n); dims=array_append(dims,d);
 END LOOP;
 RETURN dims @> ARRAY[0,1,2,3];
EXCEPTION WHEN OTHERS THEN RETURN false;
END $$;
CREATE TABLE criteria_catalog(
 version text PRIMARY KEY,
 revision integer NOT NULL UNIQUE CHECK(revision>0),
 items jsonb NOT NULL CHECK(valid_criteria_items(items)),
 reason text NOT NULL CHECK(length(reason) BETWEEN 10 AND 1000),
 created_by text REFERENCES app_user,
 created_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO criteria_catalog(version,revision,items,reason) VALUES ('demo-1.0',1,'[{"criterion": 1, "dimension": 0, "name": "Validação tecnológica", "description": ""}, {"criterion": 2, "dimension": 0, "name": "Propriedade intelectual", "description": ""}, {"criterion": 3, "dimension": 0, "name": "Arquitetura da solução", "description": ""}, {"criterion": 4, "dimension": 0, "name": "Segurança do produto", "description": ""}, {"criterion": 5, "dimension": 0, "name": "Qualidade técnica", "description": ""}, {"criterion": 6, "dimension": 0, "name": "Integrações", "description": ""}, {"criterion": 7, "dimension": 0, "name": "Escalabilidade", "description": ""}, {"criterion": 8, "dimension": 0, "name": "Roadmap tecnológico", "description": ""}, {"criterion": 9, "dimension": 1, "name": "Capacidade produtiva", "description": ""}, {"criterion": 10, "dimension": 1, "name": "Controle de qualidade", "description": ""}, {"criterion": 11, "dimension": 1, "name": "Rastreabilidade", "description": ""}, {"criterion": 12, "dimension": 1, "name": "Gestão de fornecedores", "description": ""}, {"criterion": 13, "dimension": 1, "name": "Infraestrutura operacional", "description": ""}, {"criterion": 14, "dimension": 1, "name": "Continuidade", "description": ""}, {"criterion": 15, "dimension": 1, "name": "Processos documentados", "description": ""}, {"criterion": 16, "dimension": 1, "name": "Conformidade regulatória", "description": ""}, {"criterion": 17, "dimension": 2, "name": "Validação de mercado", "description": ""}, {"criterion": 18, "dimension": 2, "name": "Proposta de valor", "description": ""}, {"criterion": 19, "dimension": 2, "name": "Segmentação", "description": ""}, {"criterion": 20, "dimension": 2, "name": "Concorrência", "description": ""}, {"criterion": 21, "dimension": 2, "name": "Canais comerciais", "description": ""}, {"criterion": 22, "dimension": 2, "name": "Aquisição de clientes", "description": ""}, {"criterion": 23, "dimension": 2, "name": "Retenção", "description": ""}, {"criterion": 24, "dimension": 2, "name": "Parcerias", "description": ""}, {"criterion": 25, "dimension": 2, "name": "Estratégia de expansão", "description": ""}, {"criterion": 26, "dimension": 3, "name": "Modelo de receita", "description": ""}, {"criterion": 27, "dimension": 3, "name": "Gestão de caixa", "description": ""}, {"criterion": 28, "dimension": 3, "name": "Projeções financeiras", "description": ""}, {"criterion": 29, "dimension": 3, "name": "Estrutura de custos", "description": ""}, {"criterion": 30, "dimension": 3, "name": "Governança", "description": ""}, {"criterion": 31, "dimension": 3, "name": "Planejamento estratégico", "description": ""}, {"criterion": 32, "dimension": 3, "name": "Gestão de riscos", "description": ""}, {"criterion": 33, "dimension": 3, "name": "Sustentabilidade do negócio", "description": ""}]'::jsonb,'Catálogo legado preservado na migração.');

ALTER TABLE criteria_catalog ENABLE ROW LEVEL SECURITY;
ALTER TABLE criteria_catalog FORCE ROW LEVEL SECURITY;
CREATE POLICY criteria_read ON criteria_catalog FOR SELECT USING(actor_role() IN ('ADMIN','ANALISTA'));
CREATE POLICY criteria_create ON criteria_catalog FOR INSERT WITH CHECK(actor_role()='ADMIN' AND created_by=actor_id());
CREATE TRIGGER criteria_immutable BEFORE UPDATE OR DELETE ON criteria_catalog FOR EACH ROW EXECUTE FUNCTION prevent_audit_mutation();
GRANT SELECT,INSERT ON criteria_catalog TO app_api;
ALTER TABLE analysis ADD CONSTRAINT analysis_criteria_version_fk FOREIGN KEY(criteria_version) REFERENCES criteria_catalog(version);
ALTER TABLE score DROP CONSTRAINT score_criterion_check;
ALTER TABLE score ADD CONSTRAINT score_criterion_check CHECK(criterion BETWEEN 1 AND 1000);
CREATE FUNCTION check_score_criterion() RETURNS trigger LANGUAGE plpgsql SET search_path=adtis,pg_catalog AS $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM analysis a JOIN criteria_catalog c ON c.version=a.criteria_version, jsonb_array_elements(c.items) x WHERE a.id=NEW.analysis_id AND (x->>'criterion')::int=NEW.criterion) THEN RAISE EXCEPTION 'Criterion outside analysis catalog' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER score_catalog_guard BEFORE INSERT OR UPDATE ON score FOR EACH ROW EXECUTE FUNCTION check_score_criterion();
CREATE OR REPLACE FUNCTION protect_analysis() RETURNS trigger LANGUAGE plpgsql AS $$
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
   IF NEW.state='CONCLUIDA' AND (OLD.result IS NULL OR (SELECT count(*) FROM score WHERE analysis_id=OLD.id)<>(SELECT jsonb_array_length(items) FROM criteria_catalog WHERE version=OLD.criteria_version)) THEN RAISE EXCEPTION 'Complete assessment required' USING ERRCODE='23514'; END IF;
   IF NEW.state='PUBLICADA' THEN RAISE EXCEPTION 'Publication blocked: unapproved demo rules' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;

REVOKE ALL ON FUNCTION valid_criteria_items(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION valid_criteria_items(jsonb) TO app_api;
REVOKE ALL ON FUNCTION check_score_criterion() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION check_score_criterion() TO app_api;
INSERT INTO schema_migration(version) VALUES('006_criteria_catalog');
