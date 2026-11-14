SET search_path=pg_catalog;
-- Additive administration, private evidence, workflow and delivery contracts.
ALTER TABLE identity.access_token ADD COLUMN id uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE;
ALTER TABLE identity.delivery_secret ADD COLUMN lease_id uuid, ADD COLUMN lease_until timestamptz,
 ADD COLUMN next_attempt_at timestamptz NOT NULL DEFAULT now(), ADD COLUMN last_error_code text;
UPDATE identity.permission SET critical=true WHERE action='enterprise.collaborator.manage';

CREATE FUNCTION identity.revoke_sessions(uid text,request uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));
 PERFORM identity.require_permission('account.sessions.revoke');
 IF uid='lsnADMIN' OR (EXISTS(SELECT 1 FROM identity.effective_assignments(uid) WHERE role='SUPERADMIN') AND NOT identity.can('superadmin.manage')) THEN RAISE EXCEPTION 'PROTECTED_ACCOUNT' USING ERRCODE='42501'; END IF;
 UPDATE adtis.admin_session SET revoked_at=now() WHERE user_id=uid AND revoked_at IS NULL;
 PERFORM identity.security_event('SESSIONS_REVOKED',uid,request);
END $$;
CREATE FUNCTION identity.bind_principal(uid text,email text,reason text,request uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));PERFORM identity.require_permission('principal.manage');
 IF uid='lsnADMIN' OR lower(trim(email))='lsnadmin' OR email !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' OR length(email)>100 OR length(trim(reason)) NOT BETWEEN 8 AND 500 THEN RAISE EXCEPTION 'INVALID_PRINCIPAL' USING ERRCODE='22023'; END IF;
 IF NOT EXISTS(SELECT 1 FROM adtis.app_user WHERE id=uid) OR EXISTS(SELECT 1 FROM identity.principal WHERE user_id=uid) THEN RAISE EXCEPTION 'PRINCIPAL_ALREADY_BOUND_OR_ABSENT' USING ERRCODE='23514'; END IF;
 INSERT INTO identity.principal(user_id,login) VALUES(uid,lower(trim(email)));
 PERFORM identity.security_event('PRINCIPAL_BOUND',uid,request);
END $$;
CREATE FUNCTION identity.change_membership(uid text,target uuid,enabled boolean,request uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));PERFORM identity.require_permission('membership.manage',target);
 IF uid='lsnADMIN' OR EXISTS(SELECT 1 FROM identity.effective_assignments(uid) WHERE role='SUPERADMIN') THEN RAISE EXCEPTION 'PROTECTED_ACCOUNT' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM adtis.startup WHERE id=target AND archived_at IS NULL) OR NOT identity.is_active(uid) THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002'; END IF;
 INSERT INTO identity.membership(user_id,startup_id,reference,active) VALUES(uid,target,target,enabled)
 ON CONFLICT(user_id,reference) DO UPDATE SET active=excluded.active,startup_id=excluded.startup_id;
 IF NOT enabled THEN
  UPDATE identity.assignment SET revoked_at=coalesce(revoked_at,now()) WHERE user_id=uid AND startup_id=target AND context='ENTERPRISE';
  UPDATE identity.access_token SET revoked_at=now() WHERE login=(SELECT login FROM identity.principal WHERE user_id=uid) AND template->>'startupId'=target::text AND consumed_at IS NULL;
 END IF;
 UPDATE identity.authorization_revision SET revision=revision+1 WHERE singleton;
 PERFORM identity.security_event('MEMBERSHIP_CHANGED',target::text,request);
END $$;
CREATE FUNCTION identity.manage_team(tid uuid,title text,uid text,enabled boolean,request uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));PERFORM identity.require_permission('team.manage');
 IF NOT identity.recent() THEN RAISE EXCEPTION 'REAUTH_REQUIRED' USING ERRCODE='42501'; END IF;
 IF tid IS NULL THEN
  INSERT INTO identity.team(name) VALUES(title) RETURNING id INTO tid;
 ELSIF uid IS NOT NULL THEN
  IF NOT EXISTS(SELECT 1 FROM identity.team WHERE id=tid AND active) OR NOT identity.is_active(uid) THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002'; END IF;
  IF enabled THEN INSERT INTO identity.team_member(team_id,user_id) VALUES(tid,uid) ON CONFLICT DO NOTHING;
  ELSE DELETE FROM identity.team_member WHERE team_id=tid AND user_id=uid; END IF;
 ELSE UPDATE identity.team SET name=coalesce(title,name),active=enabled WHERE id=tid; END IF;
 PERFORM identity.security_event('TEAM_CHANGED',tid::text,request);RETURN tid;
END $$;
CREATE FUNCTION identity.team_list() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 PERFORM identity.require_permission('team.manage');
 RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('id',t.id,'name',t.name,'active',t.active,'members',coalesce((SELECT jsonb_agg(jsonb_build_object('id',u.id,'name',u.name)) FROM identity.team_member m JOIN adtis.app_user u ON u.id=m.user_id WHERE m.team_id=t.id),'[]'::jsonb))) FROM identity.team t),'[]'::jsonb);
END $$;
CREATE FUNCTION identity.account_page(max_rows integer,after_id text,search_term text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE result jsonb;
BEGIN
 PERFORM identity.require_permission('account.read');
 IF max_rows NOT BETWEEN 1 AND 100 OR length(coalesce(search_term,''))>100 THEN RAISE EXCEPTION 'INVALID_LIMIT' USING ERRCODE='22023'; END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) INTO result FROM (
  SELECT u.id,u.name,CASE WHEN left(u.id,2)='u_' THEN identity.projected_role(u.id) ELSE u.role END role,u.active,p.login,
  coalesce(s.state,CASE WHEN u.active THEN 'ACTIVE' ELSE 'DISABLED' END) state,coalesce(s.revision,1) revision
  FROM adtis.app_user u LEFT JOIN identity.principal p ON p.user_id=u.id LEFT JOIN identity.account_state s ON s.user_id=u.id
  WHERE (after_id IS NULL OR u.id>after_id) AND (coalesce(search_term,'')='' OR position(lower(search_term) IN lower(u.name||' '||u.id||' '||coalesce(p.login,'')))>0)
  ORDER BY u.id LIMIT max_rows
 ) x;
 RETURN jsonb_build_object('items',result,'nextCursor',CASE WHEN jsonb_array_length(result)=max_rows THEN result->(max_rows-1)->>'id' ELSE NULL END);
END $$;
CREATE FUNCTION identity.invitation_list() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF NOT identity.can('invitation.create') AND NOT EXISTS(SELECT 1 FROM identity.effective_assignments(identity.actor()) a WHERE identity.can('enterprise.collaborator.manage',a.startup_id) OR identity.can('invitation.create',a.startup_id)) THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 RETURN coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (
 SELECT t.id,t.login,t.template,t.expires_at,t.consumed_at,t.revoked_at,t.created_at FROM identity.access_token t
 WHERE t.purpose='INVITE' AND (t.issued_by=identity.actor() OR identity.can('superadmin.manage')) ORDER BY t.created_at DESC LIMIT 100
 )x),'[]'::jsonb);
END $$;
CREATE FUNCTION identity.invitation_operation(tid uuid,operation text,request uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t identity.access_token; target uuid;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));
 SELECT * INTO t FROM identity.access_token WHERE id=tid AND purpose='INVITE' FOR UPDATE;
 IF NOT FOUND OR (t.issued_by<>identity.actor() AND NOT identity.can('superadmin.manage')) THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002'; END IF;
 target:=nullif(t.template->>'startupId','')::uuid;
 IF identity.context()='ENTERPRISE' THEN PERFORM identity.require_permission('enterprise.collaborator.manage',target);
 ELSE PERFORM identity.require_permission(CASE WHEN operation='revoke' THEN 'invitation.revoke' ELSE 'invitation.resend' END,target); END IF;
 IF NOT identity.recent() THEN RAISE EXCEPTION 'REAUTH_REQUIRED' USING ERRCODE='42501'; END IF;
 IF t.consumed_at IS NOT NULL THEN RAISE EXCEPTION 'TOKEN_USED' USING ERRCODE='23514'; END IF;
 IF operation='revoke' THEN
 UPDATE identity.access_token SET revoked_at=now() WHERE id=tid;DELETE FROM identity.delivery_secret WHERE digest=t.digest;
 PERFORM identity.security_event('INVITATION_REVOKED',tid::text,request);
 ELSIF operation<>'resend' THEN RAISE EXCEPTION 'INVALID_OPERATION' USING ERRCODE='22023'; END IF;
 RETURN jsonb_build_object('login',t.login,'template',t.template,'parentId',t.parent_id);
END $$;
-- Explicit binding of an active historical identity may create its first credential, never replace one.
DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('identity.accept_access(text,text,text,text,uuid)'::regprocedure) INTO definition;
 definition:=replace(definition,
 'IF NOT EXISTS(SELECT 1 FROM adtis.admin_credential WHERE user_id=uid AND password_hash=expected_hash) THEN RAISE EXCEPTION ''LOGIN_ACCEPTANCE_REQUIRED'' USING ERRCODE=''42501''; END IF;',
 'IF EXISTS(SELECT 1 FROM adtis.admin_credential WHERE user_id=uid) THEN
 IF NOT EXISTS(SELECT 1 FROM adtis.admin_credential WHERE user_id=uid AND password_hash=expected_hash) THEN RAISE EXCEPTION ''LOGIN_ACCEPTANCE_REQUIRED'' USING ERRCODE=''42501''; END IF;
 ELSE
 IF new_hash !~ ''^scrypt[$]16384[$]8[$]1[$][a-f0-9]{64}[$][a-f0-9]{128}$'' THEN RAISE EXCEPTION ''INVALID_PASSWORD'' USING ERRCODE=''22023''; END IF;
 INSERT INTO adtis.admin_credential(user_id,password_hash) VALUES(uid,new_hash);
 END IF;');
 EXECUTE definition;
END $$;

CREATE FUNCTION identity.claim_delivery() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE d identity.delivery_secret; token_record identity.access_token; lease uuid:=gen_random_uuid();
BEGIN
 DELETE FROM identity.delivery_secret s USING identity.access_token t WHERE s.digest=t.digest AND (t.expires_at<=now() OR t.revoked_at IS NOT NULL OR t.consumed_at IS NOT NULL);
 SELECT s.* INTO d FROM identity.delivery_secret s JOIN identity.access_token a ON a.digest=s.digest
 WHERE s.next_attempt_at<=now() AND (s.lease_until IS NULL OR s.lease_until<now()) AND a.revoked_at IS NULL AND a.consumed_at IS NULL AND a.expires_at>now()
 ORDER BY a.created_at FOR UPDATE OF s SKIP LOCKED LIMIT 1;
 IF NOT FOUND THEN RETURN NULL; END IF;
 UPDATE identity.delivery_secret SET lease_id=lease,lease_until=now()+interval '2 minutes',attempts=attempts+1 WHERE digest=d.digest;
 SELECT * INTO token_record FROM identity.access_token WHERE digest=d.digest;
 RETURN jsonb_build_object('digest',d.digest,'ciphertext',d.ciphertext,'keyId',d.key_id,'purpose',token_record.purpose,'login',token_record.login,'leaseId',lease,'expiresAt',token_record.expires_at);
END $$;
CREATE FUNCTION identity.finish_delivery(digest_value text,lease uuid,success boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF success THEN DELETE FROM identity.delivery_secret WHERE digest=digest_value AND lease_id=lease;
 ELSE UPDATE identity.delivery_secret SET lease_id=NULL,lease_until=NULL,last_error_code='DELIVERY_FAILED',next_attempt_at=now()+least(attempts,60)*interval '1 minute' WHERE digest=digest_value AND lease_id=lease; END IF;
END $$;

ALTER TABLE captacao.attachment ALTER COLUMN submission_id DROP NOT NULL;
ALTER TABLE captacao.attachment ADD COLUMN document_request_id uuid REFERENCES workflow.document_request(id);
ALTER TABLE captacao.attachment ADD CONSTRAINT attachment_one_parent CHECK((submission_id IS NULL)<>(document_request_id IS NULL));
CREATE FUNCTION captacao.can_attachment(aid uuid,write_access boolean DEFAULT false) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM captacao.attachment a WHERE a.id=aid AND (
 (a.submission_id IS NOT NULL AND captacao.can_submission(a.submission_id,write_access)) OR
 EXISTS(SELECT 1 FROM workflow.document_request d WHERE d.id=a.document_request_id AND d.startup_id IS NOT NULL AND
 (identity.can(CASE WHEN write_access THEN 'enterprise.document.write' ELSE 'enterprise.document.read' END,d.startup_id)
 OR (NOT write_access AND identity.can('document.read',d.startup_id))))))
$$;
DROP POLICY attachment_read ON captacao.attachment;
CREATE POLICY attachment_read ON captacao.attachment FOR SELECT TO app_api USING(captacao.can_attachment(id));
CREATE FUNCTION captacao.register_attachment(sid uuid,did uuid,qid text,object_name text,file_name text,file_size bigint,file_hash text,file_mime text,request uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE result uuid;
BEGIN
 IF identity.actor() IS NULL OR (sid IS NULL)=(did IS NULL) OR file_mime NOT IN ('application/pdf','image/png','image/jpeg') OR length(file_name)>200 THEN RAISE EXCEPTION 'INVALID_ATTACHMENT' USING ERRCODE='22023'; END IF;
 IF sid IS NOT NULL THEN
  IF NOT captacao.can_submission(sid,true) OR NOT EXISTS(SELECT 1 FROM captacao.submission WHERE id=sid AND author_id=identity.actor() AND state='DRAFT') THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 ELSE
  IF NOT EXISTS(SELECT 1 FROM workflow.document_request d WHERE d.id=did AND d.state IN ('REQUESTED','REJECTED','CORRECTION') AND identity.can('enterprise.document.write',d.startup_id)) THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 END IF;
 IF (SELECT count(*) FROM captacao.attachment WHERE (sid IS NOT NULL AND submission_id=sid) OR (did IS NOT NULL AND document_request_id=did))>=20 THEN RAISE EXCEPTION 'ATTACHMENT_LIMIT' USING ERRCODE='23514'; END IF;
 INSERT INTO captacao.attachment(submission_id,document_request_id,question_id,object_key,name,size,sha256,mime,state,uploaded_by)
 VALUES(sid,did,qid,object_name,file_name,file_size,file_hash,file_mime,'CLEAN',identity.actor()) RETURNING id INTO result;
 IF did IS NOT NULL THEN INSERT INTO workflow.document_evidence(request_id,attachment_id,submitted_by) VALUES(did,result,identity.actor()); END IF;
 PERFORM identity.security_event('EVIDENCE_REGISTERED',result::text,request);RETURN result;
END $$;

ALTER TABLE workflow.evaluation_revision ADD COLUMN revision integer NOT NULL DEFAULT 1;
ALTER TABLE workflow.evaluation_revision ADD COLUMN replacement_analysis_id uuid REFERENCES adtis.analysis(id) ON DELETE SET NULL;
CREATE TABLE workflow.state_event(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,kind text NOT NULL,target uuid NOT NULL,startup_id uuid REFERENCES adtis.startup(id) ON DELETE SET NULL,startup_reference uuid NOT NULL,previous_state text,next_state text,reason text NOT NULL,actor_id text NOT NULL REFERENCES adtis.app_user(id),created_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE workflow.state_event ENABLE ROW LEVEL SECURITY;ALTER TABLE workflow.state_event FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_only ON workflow.state_event TO app_migrator USING(true) WITH CHECK(true);
CREATE POLICY state_event_read ON workflow.state_event FOR SELECT TO app_api USING(identity.can('workflow.read',startup_id) OR identity.can('evaluation.read',startup_id) OR (kind='document' AND identity.can('enterprise.document.read',startup_id)) OR (kind IN ('task','plan') AND identity.can('enterprise.workflow.read',startup_id)));
GRANT SELECT ON workflow.state_event TO app_api;
CREATE FUNCTION workflow.transition(kind_name text,tid uuid,next_state text,expected_revision integer,reason text,request uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE sid uuid; previous text; rev integer; original adtis.disec_evaluation; replacement uuid; analysis_id uuid; evaluator text; a adtis.analysis;
BEGIN
 IF length(trim(reason)) NOT BETWEEN 8 AND 2000 THEN RAISE EXCEPTION 'REASON_REQUIRED' USING ERRCODE='22023'; END IF;
 IF kind_name='document' THEN
  SELECT startup_id,state,revision INTO sid,previous,rev FROM workflow.document_request WHERE id=tid FOR UPDATE;
 ELSIF kind_name='plan' THEN SELECT startup_id,state,revision INTO sid,previous,rev FROM workflow.plan WHERE id=tid FOR UPDATE;
 ELSIF kind_name='task' THEN SELECT p.startup_id,t.state,t.revision INTO sid,previous,rev FROM workflow.task t JOIN workflow.plan p ON p.id=t.plan_id AND p.state='ACTIVE' WHERE t.id=tid FOR UPDATE OF t;
 ELSIF kind_name='revision' THEN SELECT startup_id,state,revision INTO sid,previous,rev FROM workflow.evaluation_revision WHERE id=tid FOR UPDATE;
 ELSE RAISE EXCEPTION 'INVALID_KIND' USING ERRCODE='22023'; END IF;
 IF sid IS NULL OR NOT EXISTS(SELECT 1 FROM adtis.startup WHERE id=sid AND archived_at IS NULL) THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002'; END IF;
 IF rev IS DISTINCT FROM expected_revision THEN RAISE EXCEPTION 'STALE_REVISION' USING ERRCODE='23514'; END IF;
 IF kind_name='document' THEN
  IF next_state='SENT' AND previous IN ('REQUESTED','REJECTED','CORRECTION') THEN
   PERFORM identity.require_permission('enterprise.document.write',sid);
   IF NOT EXISTS(SELECT 1 FROM workflow.document_evidence e JOIN captacao.attachment x ON x.id=e.attachment_id WHERE e.request_id=tid AND x.state='CLEAN') THEN RAISE EXCEPTION 'EVIDENCE_REQUIRED' USING ERRCODE='23514'; END IF;
  ELSE
   PERFORM identity.require_permission('document.review',sid);
   IF NOT ((previous='SENT' AND next_state='REVIEWING') OR (previous='REVIEWING' AND next_state IN ('APPROVED','REJECTED','CORRECTION'))) THEN RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE='23514'; END IF;
  END IF;
  UPDATE workflow.document_request SET state=next_state,revision=revision+1 WHERE id=tid;
 ELSIF kind_name='plan' THEN
  PERFORM identity.require_permission('workflow.manage',sid);
  IF previous<>'ACTIVE' OR next_state<>'COMPLETED' OR EXISTS(SELECT 1 FROM workflow.task WHERE plan_id=tid AND state IN ('OPEN','DOING')) THEN RAISE EXCEPTION 'OPEN_TASKS_OR_INVALID_TRANSITION' USING ERRCODE='23514'; END IF;
  UPDATE workflow.plan SET state=next_state,revision=revision+1 WHERE id=tid;
 ELSIF kind_name='task' THEN
  IF NOT identity.can('workflow.manage',sid) THEN
   PERFORM identity.require_permission('enterprise.workflow.write',sid);
   IF NOT EXISTS(SELECT 1 FROM workflow.task WHERE id=tid AND assigned_to=identity.actor()) THEN RAISE EXCEPTION 'NOT_ASSIGNED' USING ERRCODE='42501'; END IF;
  END IF;
  IF previous NOT IN ('OPEN','DOING') OR next_state NOT IN ('DOING','DONE','CANCELLED') OR next_state=previous THEN RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE='23514'; END IF;
  UPDATE workflow.task SET state=next_state,revision=revision+1 WHERE id=tid;
 ELSE
  PERFORM identity.require_permission('evaluation.approve',sid);
  IF previous='REQUESTED' AND next_state='AUTHORIZED' THEN
   SELECT e.* INTO original FROM adtis.disec_evaluation e JOIN workflow.evaluation_revision r ON r.original_id=e.id WHERE r.id=tid AND e.completed_at IS NOT NULL;
   IF NOT FOUND OR EXISTS(SELECT 1 FROM workflow.evaluation_revision WHERE original_id=original.id AND state='AUTHORIZED' AND id<>tid) THEN RAISE EXCEPTION 'REVISION_ALREADY_OPEN_OR_INVALID' USING ERRCODE='23514'; END IF;
   SELECT * INTO a FROM adtis.analysis WHERE id=original.analysis_id;
   evaluator:=a.assigned_to;
   IF NOT identity.is_active(evaluator) THEN RAISE EXCEPTION 'EVALUATOR_INACTIVE' USING ERRCODE='23514'; END IF;
   analysis_id:=gen_random_uuid();replacement:=gen_random_uuid();
   INSERT INTO adtis.analysis(id,startup_id,assigned_to,criteria_version,engine_version,triage) VALUES(analysis_id,sid,evaluator,a.criteria_version,a.engine_version,a.triage);
   INSERT INTO adtis.disec_evaluation(id,startup_id,analysis_id,method_version,evaluator,supersedes,payload,result)
    VALUES(replacement,sid,analysis_id,original.method_version,evaluator,original.id,original.payload,jsonb_build_object('status','Em avaliação','complete',false));
   UPDATE workflow.evaluation_revision SET replacement_id=replacement,replacement_analysis_id=analysis_id,authorized_by=identity.actor(),state='AUTHORIZED',revision=revision+1 WHERE id=tid;
  ELSIF previous='REQUESTED' AND next_state='REJECTED' THEN
   UPDATE workflow.evaluation_revision SET state=next_state,authorized_by=identity.actor(),revision=revision+1 WHERE id=tid;
  ELSIF previous='AUTHORIZED' AND next_state='COMPLETED' THEN
   IF NOT EXISTS(SELECT 1 FROM workflow.evaluation_revision r JOIN adtis.disec_evaluation e ON e.id=r.replacement_id JOIN adtis.disec_approval ap ON ap.evaluation_id=e.id WHERE r.id=tid AND e.completed_at IS NOT NULL) THEN RAISE EXCEPTION 'REAPPROVAL_REQUIRED' USING ERRCODE='23514'; END IF;
   UPDATE workflow.evaluation_revision SET state=next_state,revision=revision+1 WHERE id=tid;
  ELSE RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE='23514'; END IF;
 END IF;
 INSERT INTO workflow.state_event(kind,target,startup_id,startup_reference,previous_state,next_state,reason,actor_id) VALUES(kind_name,tid,sid,sid,previous,next_state,reason,identity.actor());
 PERFORM identity.security_event('WORKFLOW_TRANSITION',tid::text,request);
 RETURN jsonb_build_object('id',tid,'state',next_state,'revision',rev+1,'replacementId',replacement,'analysisId',analysis_id);
END $$;
CREATE FUNCTION workflow.change_route(tid uuid,new_route text,expected_revision integer,reason text,request uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE p workflow.plan;
BEGIN
 SELECT * INTO p FROM workflow.plan WHERE id=tid FOR UPDATE;
 IF NOT FOUND OR p.state<>'ACTIVE' THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002'; END IF;
 PERFORM identity.require_permission('workflow.manage',p.startup_id);
 IF expected_revision<>p.revision OR length(trim(reason))<8 OR new_route NOT IN ('Converter','Desenvolver','Conectar','Nutrir') THEN RAISE EXCEPTION 'INVALID_ROUTE_OR_REVISION' USING ERRCODE='23514'; END IF;
 UPDATE workflow.plan SET route=new_route,revision=revision+1 WHERE id=tid;
 INSERT INTO workflow.interaction(plan_id,kind,body,actor_id) VALUES(tid,'ROUTE_CHANGE',p.route||' → '||new_route||': '||reason,identity.actor());
 PERFORM identity.security_event('FOLLOWUP_ROUTE_CHANGED',tid::text,request);
END $$;

-- Domain entrypoints are the only writers; generic workflow UPDATE remains closed.
CREATE FUNCTION workflow.can_notification(nid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM workflow.notification n WHERE n.id=nid AND n.user_id=identity.actor() AND
 (n.startup_reference IS NULL OR EXISTS(SELECT 1 FROM adtis.startup s WHERE s.id=n.startup_reference AND
 (identity.can('workflow.read',s.id) OR identity.can('evaluation.read',s.id)
 OR (n.kind='document' AND identity.can('enterprise.document.read',s.id))
 OR (n.kind IN ('task','plan') AND identity.can('enterprise.workflow.read',s.id))))))
$$;
DROP POLICY notification_read ON workflow.notification;
CREATE POLICY notification_read ON workflow.notification FOR SELECT TO app_api USING(workflow.can_notification(id));
CREATE FUNCTION workflow.mark_notification(nid uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF NOT workflow.can_notification(nid) THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002'; END IF;
 UPDATE workflow.notification SET read_at=coalesce(read_at,now()) WHERE id=nid;
END $$;
CREATE FUNCTION workflow.notify_state() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE uid text;
BEGIN
 FOR uid IN
 SELECT requested_by FROM workflow.document_request WHERE NEW.kind='document' AND id=NEW.target
 UNION SELECT requested_by FROM workflow.evaluation_revision WHERE NEW.kind='revision' AND id=NEW.target
 UNION SELECT assigned_to FROM workflow.task WHERE NEW.kind='task' AND id=NEW.target
 UNION SELECT owner_id FROM workflow.plan WHERE NEW.kind='plan' AND id=NEW.target
 UNION SELECT user_id FROM identity.membership WHERE NEW.kind='document' AND startup_id=NEW.startup_id AND active
 LOOP
  IF uid<>NEW.actor_id AND identity.is_active(uid) THEN
   INSERT INTO workflow.notification(user_id,startup_reference,kind,target,dedupe) VALUES(uid,NEW.startup_id,NEW.kind,NEW.target,NEW.id::text||':'||uid) ON CONFLICT(dedupe) DO NOTHING;
  END IF;
 END LOOP;
 RETURN NEW;
END $$;
CREATE TRIGGER notify_state AFTER INSERT ON workflow.state_event FOR EACH ROW EXECUTE FUNCTION workflow.notify_state();

ALTER FUNCTION identity.cached_response(text,uuid) RENAME TO cached_response_018;
CREATE FUNCTION identity.cached_response(route_name text,key_value uuid) RETURNS SETOF adtis.idempotency_record LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE item adtis.idempotency_record; parts text[]; sid uuid; action_name text; read_action text;
BEGIN
 IF identity.actor() IS NULL THEN RAISE EXCEPTION 'SESSION_REQUIRED' USING ERRCODE='28000'; END IF;
 SELECT * INTO item FROM adtis.idempotency_record WHERE actor_id=identity.actor() AND route=route_name AND key=key_value;
 IF NOT FOUND THEN RETURN; END IF;
 IF route_name ~ '^POST /api/workflow/(documents|revisions|plans|tasks)/[a-f0-9-]{36}/(transition|route)$' THEN
  parts:=regexp_match(route_name,'/workflow/(documents|revisions|plans|tasks)/([a-f0-9-]{36})/');
  CASE parts[1]
  WHEN 'documents' THEN
   SELECT startup_id INTO sid FROM workflow.document_request WHERE id=parts[2]::uuid;
   action_name:=CASE WHEN identity.context()='ENTERPRISE' THEN 'enterprise.document.write' ELSE 'document.review' END;
   read_action:=CASE WHEN identity.context()='ENTERPRISE' THEN 'enterprise.document.read' ELSE 'document.read' END;
  WHEN 'revisions' THEN SELECT startup_id INTO sid FROM workflow.evaluation_revision WHERE id=parts[2]::uuid;action_name:='evaluation.approve';read_action:='evaluation.read';
  WHEN 'plans' THEN SELECT startup_id INTO sid FROM workflow.plan WHERE id=parts[2]::uuid;action_name:='workflow.manage';read_action:='workflow.read';
  WHEN 'tasks' THEN SELECT p.startup_id INTO sid FROM workflow.task t JOIN workflow.plan p ON p.id=t.plan_id WHERE t.id=parts[2]::uuid;action_name:=CASE WHEN identity.context()='ENTERPRISE' THEN 'enterprise.workflow.write' ELSE 'workflow.manage' END;read_action:=CASE WHEN identity.context()='ENTERPRISE' THEN 'enterprise.workflow.read' ELSE 'workflow.read' END;
  END CASE;
  IF sid IS NULL THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002'; END IF;
 ELSIF route_name ~ '^POST /api/identity/(teams|memberships|accounts/)' THEN
  IF route_name ~ '/accounts/[^/]+/sessions$' THEN action_name:='account.sessions.revoke';read_action:='account.read';
  ELSIF route_name ~ '/accounts/[^/]+/principal$' THEN action_name:='principal.manage';read_action:='account.read';
  ELSIF route_name ~ '/teams' THEN action_name:='team.manage';read_action:='team.manage';
  ELSE action_name:='membership.manage';read_action:='startup.read';sid:=(item.response->>'startupId')::uuid; END IF;
 ELSIF route_name ~ '^POST /api/notifications/[a-f0-9-]{36}/read$' THEN
  parts:=regexp_match(route_name,'/notifications/([a-f0-9-]{36})/');
  IF NOT workflow.can_notification(parts[1]::uuid) THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002'; END IF;
 ELSIF route_name='POST /api/files' THEN
  IF NOT captacao.can_attachment((item.response->>'id')::uuid,true) OR NOT captacao.can_attachment((item.response->>'id')::uuid,false) THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 ELSE RETURN QUERY SELECT * FROM identity.cached_response_018(route_name,key_value);RETURN; END IF;
 IF action_name IS NOT NULL THEN PERFORM identity.require_permission(action_name,sid);PERFORM identity.require_permission(read_action,sid); END IF;
 IF item.authorization_context IS NOT NULL AND item.authorization_context IS DISTINCT FROM identity.snapshot()->'activeContext' THEN RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT' USING ERRCODE='23514'; END IF;
 RETURN NEXT item;
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA identity,captacao,workflow FROM PUBLIC,app_api,app_auth;
INSERT INTO adtis.schema_migration(version) VALUES('019_operations');
