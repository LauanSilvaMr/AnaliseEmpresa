SET search_path=pg_catalog;

-- This import is an immutable capture of the externally published child form;
-- it does not claim a new human review of the external questionnaire.
CREATE TABLE captacao.child_submission (
 submission_id uuid PRIMARY KEY REFERENCES captacao.submission(id),
 instance_id text NOT NULL, person_id uuid NOT NULL, source_revision integer NOT NULL,
 snapshot jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(instance_id,person_id,source_revision)
);
ALTER TABLE captacao.child_submission ENABLE ROW LEVEL SECURITY;
ALTER TABLE captacao.child_submission FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_only ON captacao.child_submission TO app_migrator USING(true) WITH CHECK(true);
CREATE POLICY child_submission_read ON captacao.child_submission FOR SELECT TO app_api
 USING(captacao.can_submission(submission_id));
GRANT SELECT ON captacao.child_submission TO app_api;
CREATE TRIGGER child_submission_immutable BEFORE UPDATE OR DELETE ON captacao.child_submission
 FOR EACH ROW EXECUTE FUNCTION adtis.prevent_audit_mutation();

CREATE FUNCTION captacao.bridge_child_submission() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE diagnostic captacao.child_diagnostic; form captacao.child_form;
 qid uuid; vid uuid; pid uuid; sid uuid; frozen jsonb; answers jsonb; definition jsonb;
BEGIN
 IF NEW.state<>'CONVERTED' OR OLD.state='CONVERTED' THEN RETURN NEW; END IF;
 SELECT * INTO diagnostic FROM captacao.child_diagnostic
 WHERE instance_id=NEW.instance_id AND person_id=NEW.person_id FOR SHARE;
 IF NOT FOUND OR diagnostic.stage<>5 OR diagnostic.revision IS DISTINCT FROM NEW.source_revision THEN
  RAISE EXCEPTION 'CHILD_SOURCE_REVISION_REQUIRED' USING ERRCODE='23514';
 END IF;
 SELECT * INTO STRICT form FROM captacao.child_form
 WHERE instance_id=diagnostic.instance_id AND form_version=diagnostic.form_version;
 SELECT jsonb_build_object('instanceId',diagnostic.instance_id,'personId',diagnostic.person_id,
  'formVersion',diagnostic.form_version,'revision',diagnostic.revision,'updatedAt',diagnostic.updated_at,
  'questions',coalesce(jsonb_agg(q.value || jsonb_build_object('values',a.value->'valores') ORDER BY (q.value->>'indice')::integer),'[]'::jsonb)),
  coalesce(jsonb_object_agg('q_'||(q.value->>'indice'),to_jsonb((a.value->'valores')::text)),'{}'::jsonb)
 INTO frozen, answers
 FROM jsonb_array_elements(form.questions) q(value)
 JOIN LATERAL jsonb_array_elements(diagnostic.stages->(q.value->>'etapa')->'dados') a(value)
 ON a.value->'indice'=q.value->'indice';
 SELECT jsonb_build_object('title','Diagnóstico importado do Sistema Filho',
  'origin',jsonb_build_object('instanceId',NEW.instance_id,'formVersion',form.form_version),
  'sections',jsonb_build_array(jsonb_build_object('id','child','title','Respostas originais',
   'questions',jsonb_agg(jsonb_build_object('id','q_'||(q.value->>'indice'),
    'label',q.value->>'texto','type','long','required',true) ORDER BY (q.value->>'indice')::integer))))
 INTO definition FROM jsonb_array_elements(form.questions) q(value);
 INSERT INTO captacao.questionnaire(title,created_by)
 VALUES('Diagnóstico importado do Sistema Filho',identity.actor()) RETURNING id INTO qid;
 INSERT INTO captacao.version(questionnaire_id,number,definition,state,published_at,created_by)
 VALUES(qid,1,definition,'PUBLISHED',now(),identity.actor()) RETURNING id INTO vid;
 INSERT INTO captacao.publication(version_id,audience,state,created_by)
 VALUES(vid,'INVITED','CLOSED',identity.actor()) RETURNING id INTO pid;
 INSERT INTO captacao.submission(publication_id,version_id,author_id,startup_id,startup_reference,state,answers,submitted_at)
 VALUES(pid,vid,identity.actor(),NEW.company_id,NEW.company_id,'SUBMITTED',answers,now()) RETURNING id INTO sid;
 INSERT INTO captacao.child_submission(submission_id,instance_id,person_id,source_revision,snapshot)
 VALUES(sid,NEW.instance_id,NEW.person_id,diagnostic.revision,frozen);
 INSERT INTO captacao.submission_event(submission_id,actor_id,action,reason)
 VALUES(sid,identity.actor(),'CHILD_IMPORTED','Importação autorizada de respostas originais do diagnóstico externo.');
 RETURN NEW;
END $$;
CREATE TRIGGER bridge_child_submission AFTER UPDATE OF state ON captacao.child_opportunity
 FOR EACH ROW EXECUTE FUNCTION captacao.bridge_child_submission();
REVOKE ALL ON FUNCTION captacao.bridge_child_submission() FROM PUBLIC,app_api,app_auth,app_worker;

-- NULL means legacy provenance is unknown. Never reconstruct historic evidence
-- from today's mutable child answers or interview records.
ALTER TABLE adtis.disec_evaluation ADD COLUMN evidence_context jsonb
  CHECK(evidence_context IS NULL OR (jsonb_typeof(evidence_context)='object' AND evidence_context->>'version'='1'));

CREATE FUNCTION captacao.freeze_disec_evidence() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 -- Sources are company-linked candidates, not a claim that an analyst validated
 -- every source. Explicit criterion decisions live in payload.evidenceValidations.
 NEW.evidence_context := jsonb_build_object(
  'version',1,'capturedAt',now(),'analysisId',NEW.analysis_id,
  'childEvidence',coalesce((SELECT jsonb_agg(cs.snapshot ORDER BY cs.created_at,cs.submission_id)
   FROM captacao.child_submission cs JOIN captacao.submission s ON s.id=cs.submission_id
   WHERE s.startup_id=NEW.startup_id),captacao.disec_child_evidence(NEW.analysis_id)),
  'submissions',coalesce((SELECT jsonb_agg(jsonb_build_object(
   'id',s.id,'revision',s.revision,'version_id',s.version_id,
   'definition',v.definition,'childSource',cs.snapshot,'submittedAt',s.submitted_at,'answers',s.answers
  ) ORDER BY s.submitted_at,s.id) FROM captacao.submission s
   JOIN captacao.version v ON v.id=s.version_id
   LEFT JOIN captacao.child_submission cs ON cs.submission_id=s.id
   WHERE s.startup_id=NEW.startup_id AND s.state='SUBMITTED'),'[]'::jsonb),
  'interviews',coalesce((SELECT jsonb_agg(to_jsonb(i) ORDER BY i.completed_at,i.id)
   FROM captacao.interview i JOIN captacao.submission s ON s.id=i.submission_id
   WHERE s.startup_id=NEW.startup_id AND i.completed_at IS NOT NULL),'[]'::jsonb),
  'attachments',coalesce((SELECT jsonb_agg(jsonb_build_object(
    'id',a.id,'submissionId',a.submission_id,'questionId',a.question_id,
    'name',a.name,'sha256',a.sha256,'state',a.state,'createdAt',a.created_at
  ) ORDER BY a.created_at,a.id) FROM captacao.attachment a
   JOIN captacao.submission s ON s.id=a.submission_id
   WHERE s.startup_id=NEW.startup_id AND s.state='SUBMITTED'),'[]'::jsonb)
 );
 RETURN NEW;
END $$;
CREATE TRIGGER freeze_disec_evidence BEFORE INSERT ON adtis.disec_evaluation
 FOR EACH ROW EXECUTE FUNCTION captacao.freeze_disec_evidence();
-- Existing protect_disec_evaluation compares all columns except editable payload,
-- result/revision/completed_at, so this snapshot is immutable even in a draft.
REVOKE ALL ON FUNCTION captacao.freeze_disec_evidence() FROM PUBLIC,app_api,app_auth,app_worker;
INSERT INTO adtis.schema_migration(version) VALUES('086_disec_evidence_provenance');
