SET search_path=adtis,pg_catalog;
CREATE TABLE v2_questionnaire(id uuid PRIMARY KEY,title text NOT NULL CHECK(length(title) BETWEEN 1 AND 200),schema jsonb NOT NULL,revision integer NOT NULL DEFAULT 1,created_by text NOT NULL REFERENCES app_user,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE v2_questionnaire_version(id uuid PRIMARY KEY,questionnaire_id uuid NOT NULL REFERENCES v2_questionnaire,revision integer NOT NULL,title text NOT NULL,schema jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(questionnaire_id,revision));
CREATE TABLE v2_publication(id uuid PRIMARY KEY,version_id uuid NOT NULL REFERENCES v2_questionnaire_version,token_hash text UNIQUE NOT NULL CHECK(token_hash ~ '^[a-f0-9]{64}$'),startup_id uuid REFERENCES startup,expires_at timestamptz NOT NULL,closed_at timestamptz,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE v2_submission(id uuid PRIMARY KEY,version_id uuid NOT NULL REFERENCES v2_questionnaire_version,startup_id uuid REFERENCES startup,publication_id uuid REFERENCES v2_publication,draft_token_hash text UNIQUE,expires_at timestamptz,answers jsonb NOT NULL DEFAULT '{}',state text NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','FINAL')),created_by text REFERENCES app_user,created_at timestamptz NOT NULL DEFAULT now(),submitted_at timestamptz,revision integer NOT NULL DEFAULT 1);
CREATE TABLE v2_company_profile(startup_id uuid PRIMARY KEY REFERENCES startup,profile jsonb NOT NULL DEFAULT '{}',updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE v2_document(id uuid PRIMARY KEY,startup_id uuid NOT NULL REFERENCES startup,name text NOT NULL,mime_type text NOT NULL,size integer NOT NULL CHECK(size BETWEEN 1 AND 5242880),sha256 text NOT NULL,created_by text NOT NULL REFERENCES app_user,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE v2_portal_request(id uuid PRIMARY KEY,startup_id uuid NOT NULL REFERENCES startup,subject text NOT NULL,message text NOT NULL,status text NOT NULL DEFAULT 'OPEN' CHECK(status IN ('OPEN','IN_PROGRESS','RESOLVED')),response text,created_by text NOT NULL REFERENCES app_user,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE v2_capture_audit(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,actor_id text,action text NOT NULL,target text NOT NULL,request_id text,created_at timestamptz NOT NULL DEFAULT now());
CREATE FUNCTION v2_capture_immutable() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$ BEGIN RAISE EXCEPTION 'immutable V2 record' USING ERRCODE='23514'; END $$;
CREATE TRIGGER v2_version_immutable BEFORE UPDATE OR DELETE ON v2_questionnaire_version FOR EACH ROW EXECUTE FUNCTION v2_capture_immutable();
CREATE TRIGGER v2_final_immutable BEFORE UPDATE OR DELETE ON v2_submission FOR EACH ROW WHEN(OLD.state='FINAL') EXECUTE FUNCTION v2_capture_immutable();
CREATE TRIGGER v2_audit_immutable BEFORE UPDATE OR DELETE ON v2_capture_audit FOR EACH ROW EXECUTE FUNCTION v2_capture_immutable();
ALTER TABLE v2_questionnaire ENABLE ROW LEVEL SECURITY;
ALTER TABLE v2_questionnaire_version ENABLE ROW LEVEL SECURITY;
ALTER TABLE v2_publication ENABLE ROW LEVEL SECURITY;
ALTER TABLE v2_submission ENABLE ROW LEVEL SECURITY;
ALTER TABLE v2_company_profile ENABLE ROW LEVEL SECURITY;
ALTER TABLE v2_document ENABLE ROW LEVEL SECURITY;
ALTER TABLE v2_portal_request ENABLE ROW LEVEL SECURITY;
ALTER TABLE v2_capture_audit ENABLE ROW LEVEL SECURITY;
CREATE POLICY v2_questionnaire_manage ON v2_questionnaire FOR ALL USING(v2_has_permission('questionnaires.manage')) WITH CHECK(v2_has_permission('questionnaires.manage'));
CREATE POLICY v2_version_manage ON v2_questionnaire_version FOR ALL USING(v2_has_permission('questionnaires.manage')) WITH CHECK(v2_has_permission('questionnaires.manage'));
CREATE POLICY v2_version_portal ON v2_questionnaire_version FOR SELECT USING((v2_has_permission('portal.read') OR v2_has_permission('questionnaires.submit')) AND EXISTS(SELECT 1 FROM v2_publication p WHERE p.version_id=v2_questionnaire_version.id AND p.closed_at IS NULL AND p.expires_at>now() AND p.startup_id IS NOT NULL AND v2_can_access_startup(p.startup_id)));
CREATE POLICY v2_publication_manage ON v2_publication FOR ALL USING(v2_has_permission('questionnaires.manage')) WITH CHECK(v2_has_permission('questionnaires.manage') AND (startup_id IS NULL OR v2_can_access_startup(startup_id)));
CREATE POLICY v2_publication_portal ON v2_publication FOR SELECT USING(startup_id IS NOT NULL AND v2_can_access_startup(startup_id) AND (v2_has_permission('portal.read') OR v2_has_permission('questionnaires.submit')));
CREATE POLICY v2_submission_read ON v2_submission FOR SELECT USING(startup_id IS NOT NULL AND v2_can_access_startup(startup_id) AND (v2_has_permission('portal.read') OR v2_has_permission('submissions.review') OR v2_has_permission('questionnaires.submit')));
CREATE POLICY v2_submission_review ON v2_submission FOR SELECT USING(state='FINAL' AND v2_has_permission('submissions.review') AND ((startup_id IS NULL AND v2_has_permission('questionnaires.manage')) OR v2_can_access_startup(startup_id)));
CREATE POLICY v2_submission_insert ON v2_submission FOR INSERT WITH CHECK(v2_can_access_startup(startup_id,true) AND v2_has_permission('questionnaires.submit') AND created_by=actor_id() AND publication_id IS NULL AND draft_token_hash IS NULL AND EXISTS(SELECT 1 FROM v2_publication p WHERE p.version_id=v2_submission.version_id AND p.startup_id=v2_submission.startup_id AND p.closed_at IS NULL AND p.expires_at>now()));
CREATE POLICY v2_submission_update ON v2_submission FOR UPDATE USING(state='DRAFT' AND v2_can_access_startup(startup_id,true) AND v2_has_permission('questionnaires.submit')) WITH CHECK(v2_can_access_startup(startup_id,true) AND v2_has_permission('questionnaires.submit'));
CREATE POLICY v2_profile_read ON v2_company_profile FOR SELECT USING(v2_can_access_startup(startup_id) AND v2_has_permission('portal.read'));
CREATE POLICY v2_profile_write ON v2_company_profile FOR ALL USING(v2_can_access_startup(startup_id,true) AND v2_has_permission('portal.write')) WITH CHECK(v2_can_access_startup(startup_id,true) AND v2_has_permission('portal.write'));
CREATE POLICY v2_document_read ON v2_document FOR SELECT USING(v2_can_access_startup(startup_id) AND v2_has_permission('portal.read'));
CREATE POLICY v2_document_insert ON v2_document FOR INSERT WITH CHECK(v2_can_access_startup(startup_id,true) AND v2_has_permission('portal.write') AND created_by=actor_id());
CREATE POLICY v2_request_read ON v2_portal_request FOR SELECT USING(v2_can_access_startup(startup_id) AND v2_has_permission('portal.read'));
CREATE POLICY v2_request_insert ON v2_portal_request FOR INSERT WITH CHECK(v2_can_access_startup(startup_id,true) AND v2_has_permission('portal.write') AND created_by=actor_id());
CREATE POLICY v2_request_update ON v2_portal_request FOR UPDATE USING(v2_can_access_startup(startup_id,true) AND v2_has_permission('submissions.review')) WITH CHECK(v2_can_access_startup(startup_id,true) AND v2_has_permission('submissions.review'));
CREATE POLICY v2_audit_insert ON v2_capture_audit FOR INSERT WITH CHECK(actor_id=adtis.actor_id());
CREATE POLICY v2_audit_read ON v2_capture_audit FOR SELECT USING(v2_is_super());
CREATE FUNCTION v2_portal_companies() RETURNS TABLE(id uuid,name text,sector text,city text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ SELECT s.id,s.name,s.sector,s.city FROM adtis.startup s WHERE adtis.v2_has_permission('portal.read') AND adtis.v2_can_access_startup(s.id) $$;
CREATE POLICY v2_portal_startup_projection ON startup FOR SELECT TO app_migrator USING(current_user='app_migrator' AND v2_has_permission('portal.read') AND v2_can_access_startup(id));
CREATE POLICY v2_portal_analysis_projection ON analysis FOR SELECT TO app_migrator USING(current_user='app_migrator' AND state='PUBLICADA' AND v2_has_permission('portal.read') AND v2_can_access_startup(startup_id));
-- Only the fixed projection below joins approved evaluations; raw app_api reads
-- cannot acquire the definer role or use this policy to see internal payloads.
CREATE POLICY v2_portal_disec_projection ON disec_evaluation FOR SELECT TO app_migrator USING(current_user='app_migrator' AND completed_at IS NOT NULL AND v2_has_permission('portal.read') AND v2_can_access_startup(startup_id));
CREATE FUNCTION v2_portal_results(sid uuid) RETURNS TABLE(id uuid,result jsonb,criteria_version text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT a.id,jsonb_build_object('index',a.result->'index','mean',a.result->'mean','maturity',a.result->'maturity','dimensions',a.result->'dimensions'),a.criteria_version FROM adtis.analysis a WHERE a.startup_id=sid AND a.state='PUBLICADA' AND adtis.v2_has_permission('portal.read') AND adtis.v2_can_access_startup(sid)
 UNION ALL SELECT e.id,jsonb_build_object('final',e.result->'final','status',e.result->'status','contributions',e.result->'contributions'),'DISEC-'||e.method_version::text FROM adtis.disec_evaluation e JOIN adtis.disec_approval approved ON approved.evaluation_id=e.id WHERE e.startup_id=sid AND e.completed_at IS NOT NULL AND adtis.v2_has_permission('portal.read') AND adtis.v2_can_access_startup(sid)
$$;
CREATE FUNCTION v2_public_form(digest text) RETURNS TABLE("versionId" uuid,title text,schema jsonb) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ SELECT v.id,v.title,v.schema FROM adtis.v2_publication p JOIN adtis.v2_questionnaire_version v ON v.id=p.version_id WHERE p.token_hash=digest AND p.closed_at IS NULL AND p.expires_at>now() $$;
CREATE FUNCTION v2_public_save(digest text,draft_digest text,sid uuid,data jsonb,finalize boolean) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE p adtis.v2_publication; s adtis.v2_submission;
BEGIN
 SELECT * INTO p FROM adtis.v2_publication WHERE token_hash=digest AND closed_at IS NULL AND expires_at>now() FOR SHARE;
 IF p.id IS NULL OR draft_digest IS NULL OR draft_digest !~ '^[a-f0-9]{64}$' OR data IS NULL OR jsonb_typeof(data)<>'object' OR octet_length(data::text)>200000 THEN RAISE EXCEPTION 'invalid capability' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext(draft_digest));
 SELECT * INTO s FROM adtis.v2_submission WHERE draft_token_hash=draft_digest FOR UPDATE;
 IF s.id IS NOT NULL AND (s.publication_id<>p.id OR s.expires_at<=now()) THEN RAISE EXCEPTION 'invalid draft' USING ERRCODE='22023'; END IF;
 IF s.state='FINAL' THEN
 IF s.answers<>data THEN RAISE EXCEPTION 'final immutable' USING ERRCODE='23514'; END IF;
 RETURN jsonb_build_object('id',s.id,'state',s.state,'revision',s.revision);
 END IF;
 IF s.id IS NULL THEN INSERT INTO adtis.v2_submission(id,version_id,startup_id,publication_id,draft_token_hash,expires_at,answers,state,submitted_at) VALUES(sid,p.version_id,p.startup_id,p.id,draft_digest,least(p.expires_at,now()+interval '7 days'),data,CASE WHEN finalize THEN 'FINAL' ELSE 'DRAFT' END,CASE WHEN finalize THEN now() END) RETURNING * INTO s;
 ELSE UPDATE adtis.v2_submission SET answers=data,state=CASE WHEN finalize THEN 'FINAL' ELSE 'DRAFT' END,submitted_at=CASE WHEN finalize THEN now() END,revision=revision+1 WHERE id=s.id RETURNING * INTO s; END IF;
 INSERT INTO adtis.v2_capture_audit(action,target) VALUES(CASE WHEN finalize THEN 'PUBLIC_SUBMIT' ELSE 'PUBLIC_DRAFT' END,s.id::text);
 RETURN jsonb_build_object('id',s.id,'state',s.state,'revision',s.revision);
END $$;
REVOKE ALL ON v2_questionnaire,v2_questionnaire_version,v2_publication,v2_submission,v2_company_profile,v2_document,v2_portal_request,v2_capture_audit FROM PUBLIC,app_auth,app_api;
GRANT SELECT,INSERT,UPDATE ON v2_questionnaire,v2_publication,v2_submission,v2_company_profile,v2_portal_request TO app_api;
GRANT SELECT,INSERT ON v2_questionnaire_version,v2_document,v2_capture_audit TO app_api;
GRANT USAGE ON SEQUENCE v2_capture_audit_id_seq TO app_api;
REVOKE ALL ON FUNCTION v2_capture_immutable(),v2_portal_companies(),v2_portal_results(uuid),v2_public_form(text),v2_public_save(text,text,uuid,jsonb,boolean) FROM PUBLIC,app_auth,app_api;
GRANT EXECUTE ON FUNCTION v2_portal_companies(),v2_portal_results(uuid),v2_public_form(text),v2_public_save(text,text,uuid,jsonb,boolean) TO app_api;
-- Scoped summaries for explicitly authorized ranking readers. The API role never
-- gains raw legacy analysis/evaluation access through these owner-only policies.
CREATE POLICY v2_ranking_startup_projection ON startup FOR SELECT TO app_migrator USING(current_user='app_migrator' AND v2_has_permission('ranking.read') AND v2_can_access_startup(id));
CREATE POLICY v2_ranking_analysis_projection ON analysis FOR SELECT TO app_migrator USING(current_user='app_migrator' AND v2_has_permission('ranking.read') AND v2_can_access_startup(startup_id));
CREATE POLICY v2_ranking_disec_projection ON disec_evaluation FOR SELECT TO app_migrator USING(current_user='app_migrator' AND v2_has_permission('ranking.read') AND v2_can_access_startup(startup_id));
CREATE POLICY v2_ranking_flag_projection ON red_flag FOR SELECT TO app_migrator USING(current_user='app_migrator' AND v2_has_permission('ranking.read') AND EXISTS(SELECT 1 FROM adtis.analysis a WHERE a.id=analysis_id AND v2_can_access_startup(a.startup_id)));
CREATE FUNCTION v2_internal_ranking() RETURNS SETOF jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT jsonb_build_object('id',s.id,'name',s.name,'sector',s.sector,'city',s.city,
   'state',coalesce(a.state,s.payload->>'state'),'assigned_to',a.assigned_to,
   'legacy_result',jsonb_build_object('index',coalesce(a.result->'index',s.payload->'index')),
   'flags',(SELECT count(*) FROM adtis.red_flag f WHERE f.analysis_id=a.id AND NOT f.resolved),
   'evaluation_id',e.id,'method_version',e.method_version,'evaluation_result',e.result,
   'approved',ap.evaluation_id IS NOT NULL)
 FROM adtis.startup s
 LEFT JOIN LATERAL (SELECT * FROM adtis.analysis WHERE startup_id=s.id AND state<>'SUBSTITUIDA' ORDER BY updated_at DESC,id DESC LIMIT 1) a ON true
 LEFT JOIN LATERAL (SELECT * FROM adtis.disec_evaluation WHERE startup_id=s.id ORDER BY created_at DESC,id DESC LIMIT 1) e ON true
 LEFT JOIN adtis.disec_approval ap ON ap.evaluation_id=e.id
 WHERE adtis.v2_has_permission('ranking.read') AND adtis.v2_can_access_startup(s.id)
   AND s.archived_at IS NULL AND s.deleted_at IS NULL
 ORDER BY s.name,s.id
$$;
REVOKE ALL ON FUNCTION v2_internal_ranking() FROM PUBLIC,app_auth,app_api;
GRANT EXECUTE ON FUNCTION v2_internal_ranking() TO app_api;
INSERT INTO schema_migration(version) VALUES('015_v2_questionnaires_portal');
