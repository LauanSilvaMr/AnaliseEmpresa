SET search_path=pg_catalog;
CREATE TABLE workflow.profile_field(key text PRIMARY KEY,max_length integer NOT NULL,required boolean NOT NULL,min_length integer NOT NULL DEFAULT 0);
INSERT INTO workflow.profile_field VALUES('name',80,true,0);
INSERT INTO workflow.profile_field VALUES('city',80,true,0);
INSERT INTO workflow.profile_field VALUES('sector',80,true,0);
INSERT INTO workflow.profile_field VALUES('legalName',160,false,0);
INSERT INTO workflow.profile_field VALUES('contactName',100,true,0);
INSERT INTO workflow.profile_field VALUES('contactRole',100,false,0);
INSERT INTO workflow.profile_field VALUES('email',160,true,0);
INSERT INTO workflow.profile_field VALUES('phone',30,false,0);
INSERT INTO workflow.profile_field VALUES('website',250,false,0);
INSERT INTO workflow.profile_field VALUES('address',300,false,0);
INSERT INTO workflow.profile_field VALUES('postalCode',9,false,0);
INSERT INTO workflow.profile_field VALUES('state',2,false,0);
INSERT INTO workflow.profile_field VALUES('foundationDate',10,false,0);
INSERT INTO workflow.profile_field VALUES('stage',40,true,0);
INSERT INTO workflow.profile_field VALUES('summary',2000,true,30);
INSERT INTO workflow.profile_field VALUES('technology',4000,false,0);
INSERT INTO workflow.profile_field VALUES('traction',4000,false,0);
INSERT INTO workflow.profile_field VALUES('team',4000,false,0);
INSERT INTO workflow.profile_field VALUES('regulatory',4000,false,0);
INSERT INTO workflow.profile_field VALUES('capital',4000,false,0);
INSERT INTO workflow.profile_field VALUES('businessModel',4000,false,0);
INSERT INTO workflow.profile_field VALUES('market',4000,false,0);
INSERT INTO workflow.profile_field VALUES('verticals',2000,false,0);
INSERT INTO workflow.profile_field VALUES('anchorSynergy',2000,false,0);
INSERT INTO workflow.profile_field VALUES('susImpact',2000,false,0);
INSERT INTO workflow.profile_field VALUES('persona',2000,false,0);
INSERT INTO workflow.profile_field VALUES('territory',2000,false,0);
INSERT INTO workflow.profile_field VALUES('intention',2000,false,0);
INSERT INTO workflow.profile_field VALUES('agenda',2000,false,0);
INSERT INTO workflow.profile_field VALUES('decisionMaker',100,false,0);
INSERT INTO workflow.profile_field VALUES('secondaryContact',300,false,0);

INSERT INTO identity.permission(action,context,global_only,critical,delegable) VALUES
 ('startup.profile.write','INTERNAL',false,false,true),('enterprise.fields.read','ENTERPRISE',false,false,true),('enterprise.fields.write','ENTERPRISE',false,false,true);
UPDATE identity.assignment SET actions=actions||ARRAY['startup.profile.write','enterprise.fields.read','enterprise.fields.write'] WHERE role='SUPERADMIN' AND parent_id IS NULL;
-- Existing managers with broad form/profile authority may delegate its bounded field equivalent.
UPDATE identity.assignment a SET actions=ARRAY(SELECT DISTINCT unnest(a.actions||ARRAY['enterprise.fields.read','enterprise.fields.write'])) WHERE a.role='GESTOR_STARTUP' AND ARRAY['enterprise.profile.read','enterprise.profile.write','enterprise.submission.read','enterprise.submission.write','enterprise.collaborator.manage']<@a.actions AND EXISTS(SELECT 1 FROM identity.assignment p WHERE p.id=a.parent_id AND ARRAY['enterprise.fields.read','enterprise.fields.write']<@p.actions);
CREATE TABLE workflow.company_profile(startup_id uuid PRIMARY KEY REFERENCES adtis.startup(id),data jsonb NOT NULL DEFAULT '{}' CHECK(jsonb_typeof(data)='object'),revision integer NOT NULL DEFAULT 1,updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE workflow.profile_history(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,startup_id uuid REFERENCES adtis.startup(id),startup_reference uuid NOT NULL,actor_id text NOT NULL REFERENCES adtis.app_user(id),fields text[] NOT NULL,previous_data jsonb NOT NULL,next_data jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE identity.field_delegation(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id text NOT NULL REFERENCES adtis.app_user(id),startup_id uuid REFERENCES adtis.startup(id),startup_reference uuid NOT NULL,resource_type text NOT NULL CHECK(resource_type IN ('PROFILE','SUBMISSION')),resource_id uuid NOT NULL,field text NOT NULL,operation text NOT NULL CHECK(operation IN ('read','write')),parent_id uuid NOT NULL REFERENCES identity.assignment(id),issued_by text NOT NULL REFERENCES adtis.app_user(id),expires_at timestamptz NOT NULL,revoked_at timestamptz,created_at timestamptz NOT NULL DEFAULT now());
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['company_profile','profile_history','profile_field'] LOOP
  EXECUTE format('ALTER TABLE workflow.%I ENABLE ROW LEVEL SECURITY',t); EXECUTE format('ALTER TABLE workflow.%I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('CREATE POLICY owner_only ON workflow.%I TO app_migrator USING(true) WITH CHECK(true)',t);
 END LOOP;
END $$;
ALTER TABLE identity.field_delegation ENABLE ROW LEVEL SECURITY;ALTER TABLE identity.field_delegation FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_only ON identity.field_delegation TO app_migrator USING(true) WITH CHECK(true);
CREATE FUNCTION workflow.profile_data(sid uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT coalesce(li.profile,'{}'::jsonb)-'registry'-'preTriage'-'supportingFiles'||jsonb_build_object('name',s.name,'city',s.city,'sector',s.sector)||coalesce(p.data,'{}'::jsonb)
 FROM adtis.startup s LEFT JOIN adtis.startup_legal_identity li ON li.startup_id=s.id LEFT JOIN workflow.company_profile p ON p.startup_id=s.id WHERE s.id=sid
$$;
CREATE FUNCTION captacao.question_visible(definition jsonb,answers jsonb,qid text,depth integer DEFAULT 0) RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE q jsonb;condition jsonb;
BEGIN
 IF depth>200 THEN RETURN false; END IF;
 SELECT x INTO q FROM jsonb_array_elements(definition->'sections') sec,jsonb_array_elements(sec->'questions') x WHERE x->>'id'=qid;
 IF q IS NULL THEN RETURN false; END IF;
 condition:=q->'when';IF condition IS NULL THEN RETURN true; END IF;
 RETURN captacao.question_visible(definition,answers,condition->>'question',depth+1) AND CASE WHEN condition->>'op'='equals' THEN answers->(condition->>'question')=condition->'value' ELSE coalesce(answers->(condition->>'question') @> jsonb_build_array(condition->'value'),false) END;
END $$;
CREATE FUNCTION identity.field_allowed(sid uuid,kind text,rid uuid,field_name text,operation_name text) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE broad boolean;
BEGIN
 IF operation_name NOT IN ('read','write') OR kind NOT IN ('PROFILE','SUBMISSION') OR identity.actor() IS NULL THEN RETURN false; END IF;
 IF NOT EXISTS(SELECT 1 FROM adtis.startup WHERE id=sid AND archived_at IS NULL) THEN RETURN false; END IF;
 IF kind='PROFILE' AND (rid IS DISTINCT FROM sid OR NOT EXISTS(SELECT 1 FROM workflow.profile_field WHERE key=field_name)) THEN RETURN false; END IF;
 IF kind='SUBMISSION' AND NOT EXISTS(SELECT 1 FROM captacao.submission s JOIN captacao.version v ON v.id=s.version_id,
 jsonb_array_elements(v.definition->'sections') sec,jsonb_array_elements(sec->'questions') q WHERE s.id=rid AND s.startup_id=sid AND q->>'id'=field_name AND captacao.question_visible(v.definition,s.answers,field_name)) THEN RETURN false; END IF;
 IF identity.context()='INTERNAL' THEN
  RETURN identity.can_startup(CASE WHEN operation_name='read' THEN CASE WHEN kind='PROFILE' THEN 'startup.read' ELSE 'captacao.read' END ELSE CASE WHEN kind='PROFILE' THEN 'startup.profile.write' ELSE 'captacao.triage' END END,sid);
 END IF;
 broad:=identity.can(CASE WHEN kind='PROFILE' THEN 'enterprise.profile.'||CASE WHEN operation_name='read' THEN 'read' ELSE 'write' END ELSE 'enterprise.submission.'||CASE WHEN operation_name='read' THEN 'read' ELSE 'write' END END,sid)
 AND EXISTS(SELECT 1 FROM identity.effective_assignments(identity.actor()) a WHERE a.role IN ('GESTOR_STARTUP','SUPERADMIN') AND (a.scope_type='GLOBAL' OR a.startup_id=sid));
 IF broad THEN RETURN true; END IF;
 IF NOT identity.can('enterprise.fields.'||CASE WHEN operation_name='read' THEN 'read' ELSE 'write' END,sid) THEN RETURN false; END IF;
 RETURN EXISTS(SELECT 1 FROM identity.field_delegation d WHERE d.user_id=identity.actor() AND d.startup_id=sid AND d.resource_type=kind AND d.resource_id=rid AND d.field=field_name AND d.operation=operation_name AND d.revoked_at IS NULL AND d.expires_at>now() AND identity.is_active(d.issued_by)
 AND EXISTS(SELECT 1 FROM identity.effective_assignments(d.issued_by) a WHERE a.id=d.parent_id AND a.context='ENTERPRISE' AND a.startup_id=sid AND 'enterprise.collaborator.manage'=ANY(a.actions)
 AND CASE WHEN kind='PROFILE' THEN 'enterprise.profile.'||CASE WHEN operation_name='read' THEN 'read' ELSE 'write' END ELSE 'enterprise.submission.'||CASE WHEN operation_name='read' THEN 'read' ELSE 'write' END END=ANY(a.actions))
 AND EXISTS(SELECT 1 FROM identity.membership m WHERE m.user_id=d.issued_by AND m.startup_id=sid AND m.active));
END $$;
CREATE FUNCTION workflow.require_field_context(sid uuid) RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF identity.context()='ENTERPRISE' AND (NOT EXISTS(SELECT 1 FROM identity.session_security WHERE token_hash=nullif(current_setting('adtis.session_hash',true),'') AND context_startup_id=sid) OR NOT EXISTS(SELECT 1 FROM identity.membership WHERE user_id=identity.actor() AND startup_id=sid AND active)) THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002'; END IF;
END $$;
CREATE FUNCTION workflow.company_view(sid uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE data jsonb;fields jsonb;history jsonb;
BEGIN
 PERFORM workflow.require_field_context(sid);
 SELECT coalesce(jsonb_object_agg(f.key,coalesce(workflow.profile_data(sid)->f.key,'""'::jsonb)),'{}'::jsonb),coalesce(jsonb_object_agg(f.key,jsonb_build_object('read',true,'write',identity.field_allowed(sid,'PROFILE',sid,f.key,'write'))),'{}'::jsonb) INTO data,fields
 FROM workflow.profile_field f WHERE identity.field_allowed(sid,'PROFILE',sid,f.key,'read');
 IF fields='{}'::jsonb THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 SELECT coalesce(jsonb_agg(x),'[]'::jsonb) INTO history FROM(SELECT h.id,h.actor_id,h.created_at,ARRAY(SELECT k FROM unnest(h.fields) k WHERE identity.field_allowed(sid,'PROFILE',sid,k,'read')) fields
 FROM workflow.profile_history h WHERE h.startup_id=sid AND EXISTS(SELECT 1 FROM unnest(h.fields) k WHERE identity.field_allowed(sid,'PROFILE',sid,k,'read')) ORDER BY h.id DESC LIMIT 100) x;
 RETURN jsonb_build_object('id',sid,'data',data,'fields',fields,'revision',coalesce((SELECT revision FROM workflow.company_profile WHERE startup_id=sid),1),'history',history,
 'identity',CASE WHEN identity.field_allowed(sid,'PROFILE',sid,'legalName','read') AND (identity.can('enterprise.profile.read',sid) OR identity.can_startup('startup.read',sid)) THEN (SELECT jsonb_build_object('type',document_type,'document',document_value,'registry',profile->'registry','supportingFiles',profile->'supportingFiles') FROM adtis.startup_legal_identity WHERE startup_id=sid) ELSE NULL END);
END $$;
CREATE FUNCTION workflow.patch_company(sid uuid,patch jsonb,expected_revision integer,request uuid) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE k text;v text;f workflow.profile_field;old_data jsonb;rev integer;
BEGIN
 PERFORM 1 FROM adtis.startup WHERE id=sid AND archived_at IS NULL FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002'; END IF;
 IF patch IS NULL OR jsonb_typeof(patch)<>'object' OR patch='{}'::jsonb THEN RAISE EXCEPTION 'INVALID_PROFILE' USING ERRCODE='23514'; END IF;
 FOR k,v IN SELECT key,value#>>'{}' FROM jsonb_each(patch) LOOP
  IF NOT identity.field_allowed(sid,'PROFILE',sid,k,'write') OR NOT identity.field_allowed(sid,'PROFILE',sid,k,'read') THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
  SELECT * INTO f FROM workflow.profile_field WHERE key=k;
  IF jsonb_typeof(patch->k)<>'string' OR length(v)>f.max_length OR (f.required AND length(trim(v))=0) OR (length(v)>0 AND length(v)<f.min_length) THEN RAISE EXCEPTION 'INVALID_PROFILE' USING ERRCODE='23514'; END IF;
  IF (k='email' AND v<>'' AND v!~'^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$') OR (k='phone' AND v<>'' AND (v!~'^\+?[0-9 ()-]{10,30}$' OR regexp_replace(v,'[^0-9]','','g')!~'^(55)?[1-9]{2}[0-9]{8,9}$')) OR (k='postalCode' AND v<>'' AND v!~'^[0-9]{5}-?[0-9]{3}$') OR (k='state' AND v<>'' AND NOT v=ANY(string_to_array('AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO',' '))) OR (k='stage' AND v<>'' AND NOT v=ANY(ARRAY['Ideação','Validação','Operação','Tração','Escala'])) OR (k='website' AND v<>'' AND (v!~'^https?://[^/@[:space:]]+(?:/|$)' OR v~'[[:cntrl:]]')) THEN RAISE EXCEPTION 'INVALID_PROFILE' USING ERRCODE='23514'; END IF;
  IF k='foundationDate' AND v<>'' AND (v!~'^[0-9]{4}-[0-9]{2}-[0-9]{2}$' OR v::date>current_date OR to_char(v::date,'YYYY-MM-DD')<>v) THEN RAISE EXCEPTION 'INVALID_PROFILE' USING ERRCODE='23514'; END IF;
 END LOOP;
 INSERT INTO workflow.company_profile(startup_id) VALUES(sid) ON CONFLICT DO NOTHING;
 SELECT revision INTO rev FROM workflow.company_profile WHERE startup_id=sid FOR UPDATE;
 IF rev IS DISTINCT FROM expected_revision THEN RAISE EXCEPTION 'REVISION_CONFLICT' USING ERRCODE='23514'; END IF;
 old_data:=workflow.profile_data(sid);
 UPDATE workflow.company_profile SET data=data||patch,revision=revision+1,updated_at=now() WHERE startup_id=sid RETURNING revision INTO rev;
 -- Keep the legacy summary consistent while retaining immutable legal identity / registry evidence.
 UPDATE adtis.startup SET profile_revision=rev,name=coalesce(patch->>'name',name),city=coalesce(patch->>'city',city),sector=coalesce(patch->>'sector',sector) WHERE id=sid;
 INSERT INTO workflow.profile_history(startup_id,startup_reference,actor_id,fields,previous_data,next_data) VALUES(sid,sid,identity.actor(),ARRAY(SELECT jsonb_object_keys(patch)),old_data,workflow.profile_data(sid));
 PERFORM identity.security_event('COMPANY_PROFILE_UPDATED',sid::text,request);
 RETURN rev;
END $$;
CREATE OR REPLACE FUNCTION workflow.update_company(target uuid,new_name text,new_city text,new_sector text,request uuid,expected_revision integer DEFAULT 1) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 PERFORM workflow.patch_company(target,jsonb_build_object('name',new_name,'city',new_city,'sector',new_sector),expected_revision,request);
END $$;
CREATE FUNCTION identity.delegate_fields(sid uuid,uid text,kind text,rid uuid,field_names text[],operation_names text[],parent uuid,expires timestamptz,request uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE k text;op text;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));
 PERFORM identity.require_permission('enterprise.collaborator.manage',sid);
 IF uid IS NULL OR uid=identity.actor() OR NOT identity.is_active(uid) OR expires IS NULL OR expires<=now() OR expires>now()+interval '1 year' OR cardinality(field_names) NOT BETWEEN 1 AND 100 OR cardinality(operation_names) NOT BETWEEN 1 AND 2 OR NOT operation_names<@ARRAY['read','write'] OR NOT 'read'=ANY(operation_names)
 OR NOT EXISTS(SELECT 1 FROM identity.effective_assignments(identity.actor()) a WHERE a.id=parent AND a.role='GESTOR_STARTUP' AND a.startup_id=sid AND a.expires_at>=expires AND 'enterprise.collaborator.manage'=ANY(a.actions))
 OR NOT EXISTS(SELECT 1 FROM identity.membership m WHERE m.user_id=uid AND m.startup_id=sid AND m.active)
 OR NOT EXISTS(SELECT 1 FROM identity.effective_assignments(uid) a WHERE a.role='COLABORADOR' AND a.startup_id=sid AND 'enterprise.fields.read'=ANY(a.actions) AND (NOT 'write'=ANY(operation_names) OR 'enterprise.fields.write'=ANY(a.actions)))
 THEN RAISE EXCEPTION 'INVALID_FIELD_DELEGATION' USING ERRCODE='42501'; END IF;
 FOR k IN SELECT DISTINCT unnest(field_names) LOOP
  FOR op IN SELECT DISTINCT unnest(operation_names) LOOP
   IF NOT identity.field_allowed(sid,kind,rid,k,op) THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
   INSERT INTO identity.field_delegation(user_id,startup_id,startup_reference,resource_type,resource_id,field,operation,parent_id,issued_by,expires_at) VALUES(uid,sid,sid,kind,rid,k,op,parent,identity.actor(),expires);
  END LOOP;
 END LOOP;
 UPDATE identity.authorization_revision SET revision=revision+1 WHERE singleton;
 PERFORM identity.security_event('FIELDS_DELEGATED',rid::text,request);
END $$;
CREATE FUNCTION identity.field_delegations(sid uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 PERFORM identity.require_permission('enterprise.collaborator.manage',sid);
 RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('id',d.id,'userId',d.user_id,'resourceType',d.resource_type,'resourceId',d.resource_id,'field',d.field,'operation',d.operation,'expiresAt',d.expires_at,'revoked',d.revoked_at IS NOT NULL)) FROM identity.field_delegation d WHERE d.startup_id=sid AND d.issued_by=identity.actor()),'[]'::jsonb);
END $$;
CREATE FUNCTION identity.field_delegation_startup(target uuid) RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 PERFORM identity.check_field_revocation(target);
 RETURN (SELECT startup_id FROM identity.field_delegation WHERE id=target);
END $$;
CREATE FUNCTION identity.check_field_revocation(target uuid) RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE d identity.field_delegation;
BEGIN
 SELECT * INTO d FROM identity.field_delegation WHERE id=target;
 PERFORM identity.require_permission('enterprise.collaborator.manage',d.startup_id);
 IF d.issued_by IS DISTINCT FROM identity.actor() THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
END $$;
CREATE FUNCTION identity.revoke_field_delegation(target uuid,request uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE d identity.field_delegation;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));
 SELECT * INTO d FROM identity.field_delegation WHERE id=target FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002'; END IF;
 PERFORM identity.require_permission('enterprise.collaborator.manage',d.startup_id);
 IF d.issued_by IS DISTINCT FROM identity.actor() THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 UPDATE identity.field_delegation SET revoked_at=coalesce(revoked_at,now()) WHERE id=target;
 UPDATE identity.authorization_revision SET revision=revision+1 WHERE singleton;
 PERFORM identity.security_event('FIELD_DELEGATION_REVOKED',target::text,request);
END $$;
CREATE FUNCTION captacao.field_view(sid uuid,rid uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE s captacao.submission;v captacao.version;def jsonb;answers jsonb;writable jsonb;
BEGIN
 PERFORM workflow.require_field_context(sid);
 SELECT * INTO s FROM captacao.submission WHERE id=rid AND startup_id=sid;
 SELECT * INTO v FROM captacao.version WHERE id=s.version_id;
 SELECT jsonb_build_object('title',v.definition->'title','sections',coalesce(jsonb_agg(jsonb_build_object('id',sec->'id','title',sec->'title','questions',qs)),'[]'::jsonb)) INTO def FROM jsonb_array_elements(v.definition->'sections') sec CROSS JOIN LATERAL (SELECT jsonb_agg(q-'when') qs FROM jsonb_array_elements(sec->'questions') q WHERE identity.field_allowed(sid,'SUBMISSION',rid,q->>'id','read')) x WHERE qs IS NOT NULL;
 SELECT coalesce(jsonb_object_agg(key,value),'{}'::jsonb) INTO answers FROM jsonb_each(s.answers) WHERE identity.field_allowed(sid,'SUBMISSION',rid,key,'read');
 SELECT coalesce(jsonb_agg(q->>'id'),'[]'::jsonb) INTO writable FROM jsonb_array_elements(v.definition->'sections') sec,jsonb_array_elements(sec->'questions') q WHERE identity.field_allowed(sid,'SUBMISSION',rid,q->>'id','read') AND identity.field_allowed(sid,'SUBMISSION',rid,q->>'id','write');
 IF jsonb_array_length(def->'sections')=0 THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002'; END IF;
 RETURN jsonb_build_object('id',rid,'revision',s.revision,'state',s.state,'definition',def,'answers',answers,'writable',writable);
END $$;
CREATE FUNCTION captacao.patch_fields(sid uuid,rid uuid,patch jsonb,expected_revision integer,request uuid) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE s captacao.submission;k text;q jsonb;v jsonb;def jsonb;value_text text;
BEGIN
 SELECT * INTO s FROM captacao.submission WHERE id=rid AND startup_id=sid FOR UPDATE;
 IF NOT FOUND OR s.state<>'DRAFT' THEN RAISE EXCEPTION 'DRAFT_REQUIRED' USING ERRCODE='23514'; END IF;
 IF jsonb_typeof(patch)<>'object' OR patch='{}'::jsonb THEN RAISE EXCEPTION 'INVALID_ANSWERS' USING ERRCODE='23514'; END IF;
 FOR k IN SELECT jsonb_object_keys(patch) LOOP
  IF NOT identity.field_allowed(sid,'SUBMISSION',rid,k,'write') OR NOT identity.field_allowed(sid,'SUBMISSION',rid,k,'read') THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
  SELECT definition INTO def FROM captacao.version WHERE id=s.version_id;
  SELECT x INTO q FROM jsonb_array_elements(def->'sections') sec,jsonb_array_elements(sec->'questions') x WHERE x->>'id'=k;
  v:=patch->k;value_text:=v#>>'{}';
  IF v<>'null'::jsonb AND value_text<>'' THEN
   IF (q->>'type' IN ('short','long','contact') AND (jsonb_typeof(v)<>'string' OR length(value_text)>(CASE WHEN q->>'type'='long' THEN 10000 ELSE 500 END))) OR
   (q->>'type' IN ('number','percentage','scale') AND (jsonb_typeof(v)<>'number' OR value_text::numeric<coalesce((q->>'min')::numeric,CASE WHEN q->>'type'='percentage' THEN 0 ELSE '-Infinity'::numeric END) OR value_text::numeric>coalesce((q->>'max')::numeric,CASE WHEN q->>'type'='percentage' THEN 100 ELSE 'Infinity'::numeric END))) OR
   (q->>'type'='single' AND NOT(q->'options' @> jsonb_build_array(v))) THEN RAISE EXCEPTION 'INVALID_ANSWER' USING ERRCODE='23514'; END IF;
   IF q->>'type' IN ('multiple','upload') THEN
    IF jsonb_typeof(v)<>'array' OR jsonb_array_length(v)>(CASE WHEN q->>'type'='upload' THEN 10 ELSE 100 END) OR (SELECT count(*) FROM jsonb_array_elements(v))<>(SELECT count(DISTINCT x) FROM jsonb_array_elements(v) x) THEN RAISE EXCEPTION 'INVALID_ANSWER' USING ERRCODE='23514'; END IF;
    IF q->>'type'='multiple' AND NOT(q->'options' @> v) THEN RAISE EXCEPTION 'INVALID_OPTION' USING ERRCODE='23514'; END IF;
    IF q->>'type'='upload' AND EXISTS(SELECT 1 FROM jsonb_array_elements_text(v) x WHERE NOT EXISTS(SELECT 1 FROM captacao.attachment a WHERE a.id::text=x AND a.submission_id=rid AND a.question_id=k AND a.state='CLEAN')) THEN RAISE EXCEPTION 'INVALID_ATTACHMENT' USING ERRCODE='23514'; END IF;
   END IF;
   IF q->>'type'='date' AND (value_text!~'^[0-9]{4}-[0-9]{2}-[0-9]{2}$' OR to_char(value_text::date,'YYYY-MM-DD')<>value_text) THEN RAISE EXCEPTION 'INVALID_DATE' USING ERRCODE='23514'; END IF;
  END IF;
 END LOOP;
 IF s.revision IS DISTINCT FROM expected_revision THEN RAISE EXCEPTION 'REVISION_CONFLICT' USING ERRCODE='23514'; END IF;
 UPDATE captacao.submission SET answers=answers||patch,revision=revision+1 WHERE id=rid;
 INSERT INTO captacao.submission_event(submission_id,actor_id,action,reason) VALUES(rid,identity.actor(),'DELEGATED_FIELDS_SAVED','Preenchimento de campos delegados');
 PERFORM identity.security_event('CAPTURE_SAVED',rid::text,request);
 RETURN s.revision+1;
END $$;
-- Delegated files are scoped to the question. Other parent types retain their existing resource guards.
ALTER FUNCTION captacao.can_attachment(uuid,boolean) RENAME TO can_attachment_024;
CREATE FUNCTION captacao.can_attachment(aid uuid,write_access boolean DEFAULT false) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT captacao.can_attachment_024(aid,write_access) OR EXISTS(SELECT 1 FROM captacao.attachment a JOIN captacao.submission s ON s.id=a.submission_id WHERE a.id=aid AND a.state='CLEAN' AND identity.field_allowed(s.startup_id,'SUBMISSION',s.id,a.question_id,CASE WHEN write_access THEN 'write' ELSE 'read' END))
$$;
CREATE FUNCTION captacao.field_resources(sid uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 PERFORM workflow.require_field_context(sid);
 IF NOT identity.can('enterprise.submission.read',sid) AND NOT identity.can('enterprise.fields.read',sid) THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 RETURN coalesce((SELECT jsonb_agg(x) FROM (SELECT s.id,s.state,s.revision,v.definition->>'title' title FROM captacao.submission s JOIN captacao.version v ON v.id=s.version_id WHERE s.startup_id=sid AND EXISTS(SELECT 1 FROM jsonb_array_elements(v.definition->'sections') sec,jsonb_array_elements(sec->'questions') q WHERE identity.field_allowed(sid,'SUBMISSION',s.id,q->>'id','read')) ORDER BY s.created_at DESC LIMIT 100) x),'[]'::jsonb);
END $$;
ALTER FUNCTION identity.cached_response(text,uuid) RENAME TO cached_response_024;
CREATE FUNCTION identity.cached_response(route_name text,key_value uuid) RETURNS SETOF adtis.idempotency_record LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE item adtis.idempotency_record;m text[];k text;sid uuid;rid uuid;kind text;
BEGIN
 IF route_name='POST /api/files' THEN
 SELECT * INTO item FROM adtis.idempotency_record WHERE actor_id=identity.actor() AND route=route_name AND key=key_value;
 IF FOUND AND EXISTS(SELECT 1 FROM captacao.attachment a JOIN captacao.submission x ON x.id=a.submission_id WHERE a.id=(item.response->>'id')::uuid AND identity.field_allowed(x.startup_id,'SUBMISSION',x.id,a.question_id,'write') AND identity.field_allowed(x.startup_id,'SUBMISSION',x.id,a.question_id,'read')) THEN RETURN NEXT item;RETURN; END IF;
 END IF;
 IF route_name !~ '^POST /api/enterprise/' THEN RETURN QUERY SELECT * FROM identity.cached_response_024(route_name,key_value);RETURN; END IF;
 IF identity.actor() IS NULL THEN RAISE EXCEPTION 'SESSION_REQUIRED' USING ERRCODE='28000'; END IF;
 SELECT * INTO item FROM adtis.idempotency_record WHERE actor_id=identity.actor() AND route=route_name AND key=key_value;
 IF NOT FOUND THEN RETURN; END IF;
 m:=regexp_match(route_name,'^POST /api/enterprise/startups/([a-f0-9-]{36})/(profile|submissions/([a-f0-9-]{36}))$');
 IF m IS NOT NULL THEN
  sid:=m[1]::uuid;rid:=coalesce(m[3]::uuid,sid);kind:=CASE WHEN m[2]='profile' THEN 'PROFILE' ELSE 'SUBMISSION' END;
  IF jsonb_typeof(item.response->'fields')<>'array' THEN RAISE EXCEPTION 'REPLAY_REVALIDATION_REQUIRED' USING ERRCODE='23514'; END IF;
  FOR k IN SELECT jsonb_array_elements_text(item.response->'fields') LOOP
   IF NOT identity.field_allowed(sid,kind,rid,k,'read') OR NOT identity.field_allowed(sid,kind,rid,k,'write') THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
  END LOOP;
 ELSE
  sid:=nullif(item.response->>'startupId','')::uuid;
  IF sid IS NULL THEN RAISE EXCEPTION 'REPLAY_REVALIDATION_REQUIRED' USING ERRCODE='23514'; END IF;
  PERFORM identity.require_permission('enterprise.collaborator.manage',sid);
 END IF;
 IF item.authorization_context IS DISTINCT FROM identity.snapshot()->'activeContext' THEN RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT' USING ERRCODE='23514'; END IF;
 RETURN NEXT item;
END $$;
DROP POLICY attachment_read ON captacao.attachment;
CREATE POLICY attachment_read ON captacao.attachment FOR SELECT TO app_api USING(captacao.can_attachment(id));
CREATE FUNCTION captacao.upload_question(sid uuid,qid text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE s captacao.submission;q jsonb;
BEGIN
 SELECT * INTO s FROM captacao.submission WHERE id=sid AND state='DRAFT';
 IF NOT FOUND OR NOT (captacao.can_respond(sid,true) OR identity.field_allowed(s.startup_id,'SUBMISSION',sid,qid,'write')) THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 SELECT x INTO q FROM captacao.version v,jsonb_array_elements(v.definition->'sections') sec,jsonb_array_elements(sec->'questions') x WHERE v.id=s.version_id AND x->>'id'=qid AND x->>'type'='upload';
 IF q IS NULL THEN RAISE EXCEPTION 'INVALID_UPLOAD_QUESTION' USING ERRCODE='23514'; END IF;
 RETURN q;
END $$;
ALTER FUNCTION captacao.register_attachment(uuid,uuid,text,text,text,bigint,text,text,uuid) RENAME TO register_attachment_024;
CREATE FUNCTION captacao.register_attachment(sid uuid,did uuid,qid text,object_name text,file_name text,file_size bigint,file_hash text,file_mime text,request uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE result uuid;
BEGIN
 IF sid IS NULL OR captacao.can_respond(sid,true) THEN RETURN captacao.register_attachment_024(sid,did,qid,object_name,file_name,file_size,file_hash,file_mime,request); END IF;
 PERFORM captacao.upload_question(sid,qid);
 IF did IS NOT NULL OR file_mime NOT IN ('application/pdf','image/png','image/jpeg') OR length(file_name)>200 OR file_size NOT BETWEEN 1 AND 10485760 OR object_name!~'^[a-f0-9]{64}$' OR file_hash!~'^[a-f0-9]{64}$' OR (SELECT count(*) FROM captacao.attachment WHERE submission_id=sid)>=20 THEN RAISE EXCEPTION 'INVALID_ATTACHMENT' USING ERRCODE='23514'; END IF;
 INSERT INTO captacao.attachment(submission_id,question_id,object_key,name,size,sha256,mime,state,uploaded_by) VALUES(sid,qid,object_name,file_name,file_size,file_hash,file_mime,'CLEAN',identity.actor()) RETURNING id INTO result;
 PERFORM identity.security_event('EVIDENCE_REGISTERED',result::text,request);RETURN result;
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA identity,workflow,captacao FROM PUBLIC,app_api,app_auth;
INSERT INTO adtis.schema_migration(version) VALUES('025_enterprise_fields');
