SET search_path=pg_catalog;
CREATE TABLE identity.communication_catalog(kind text PRIMARY KEY,category text NOT NULL CHECK(category IN ('SECURITY','REGISTRATION','BUSINESS','DISEC','OPPORTUNITIES','ADMINISTRATION')),title text NOT NULL,version integer NOT NULL CHECK(version=1),critical boolean NOT NULL,has_secret boolean NOT NULL);
CREATE TABLE identity.communication_preference(user_id text NOT NULL REFERENCES adtis.app_user(id),category text NOT NULL CHECK(category IN ('REGISTRATION','BUSINESS','DISEC','OPPORTUNITIES','ADMINISTRATION')),email boolean NOT NULL,inbox boolean NOT NULL,PRIMARY KEY(user_id,category));
CREATE TABLE identity.communication_preference_revision(user_id text PRIMARY KEY REFERENCES adtis.app_user(id),revision bigint NOT NULL DEFAULT 1);
CREATE TABLE identity.communication(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),kind text NOT NULL REFERENCES identity.communication_catalog(kind),user_id text REFERENCES adtis.app_user(id),recipient text NOT NULL CHECK(length(recipient)<=254),reference_id uuid,source_notification uuid REFERENCES workflow.notification(id) ON DELETE SET NULL,
 metadata jsonb NOT NULL DEFAULT '{}' CHECK(jsonb_typeof(metadata)='object' AND octet_length(metadata::text)<=2048),secret_ciphertext text CHECK(length(secret_ciphertext)<=2200),dedupe text NOT NULL UNIQUE CHECK(dedupe ~ '^[a-f0-9]{64}$'),
 state text NOT NULL DEFAULT 'QUEUED' CHECK(state IN ('QUEUED','SENDING','ACCEPTED','DEFERRED','DELIVERED','BOUNCED','COMPLAINED','SUPPRESSED','FAILED','EXPIRED')),
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 8),created_at timestamptz NOT NULL DEFAULT now(),expires_at timestamptz NOT NULL,next_attempt_at timestamptz NOT NULL DEFAULT now(),first_attempt_at timestamptz,provider text CHECK(provider IN ('resend','brevo','smtp')),lease_id uuid,lease_until timestamptz,provider_message_id uuid UNIQUE,last_error_code text,accepted_at timestamptz,event_at timestamptz,
 CHECK(expires_at>created_at AND expires_at<=created_at+interval '30 days')
);
CREATE INDEX communication_pending ON identity.communication(next_attempt_at,created_at) WHERE state IN ('QUEUED','SENDING');
CREATE INDEX communication_reference ON identity.communication(reference_id);
DO $$ DECLARE name text;BEGIN FOREACH name IN ARRAY ARRAY['communication_catalog','communication_preference','communication_preference_revision','communication'] LOOP
 EXECUTE format('ALTER TABLE identity.%I ENABLE ROW LEVEL SECURITY',name);EXECUTE format('ALTER TABLE identity.%I FORCE ROW LEVEL SECURITY',name);EXECUTE format('CREATE POLICY owner_only ON identity.%I TO app_migrator USING(true) WITH CHECK(true)',name);
END LOOP;END $$;
INSERT INTO identity.communication_catalog(kind,category,title,version,critical,has_secret) VALUES
('TRACKING_RENEWAL_CODE','SECURITY','Confirme a renovação do acompanhamento',1,true,true),
('IDENTITY_CHANGE_CODE','SECURITY','Confirme sua identidade institucional',1,true,true),
('PASSWORD_CHANGED','SECURITY','Senha alterada',1,true,false),
('IDENTITY_CHANGED','SECURITY','Identidade alterada',1,true,false),
('SESSION_SUSPICIOUS','SECURITY','Tentativas de acesso bloqueadas',1,true,false),
('SESSIONS_REVOKED','SECURITY','Sessões revogadas',1,true,false),
('ACCESS_REVOKED','SECURITY','Acesso interrompido',1,true,false),
('PERMISSIONS_CHANGED','SECURITY','Permissões alteradas',1,true,false),
('MFA_CHANGED','SECURITY','Segurança MFA atualizada',1,true,false),
('REGISTRATION_RECEIVED','REGISTRATION','Cadastro recebido para análise',1,false,false),
('REGISTRATION_UNDER_REVIEW','REGISTRATION','Cadastro em análise',1,false,false),
('REGISTRATION_COMPLEMENT_REQUIRED','REGISTRATION','Complemento cadastral solicitado',1,false,false),
('REGISTRATION_APPROVED','REGISTRATION','Cadastro aprovado',1,false,false),
('REGISTRATION_REJECTED','REGISTRATION','Decisão de cadastro registrada',1,false,false),
('ACCESS_ACTIVATED','SECURITY','Conta ativada',1,true,false),
('COMPANY_RECEIVED','BUSINESS','Cadastro empresarial recebido',1,false,false),
('COMPANY_PENDING','BUSINESS','Pendência empresarial registrada',1,false,false),
('DOCUMENT_REQUESTED','BUSINESS','Documento solicitado',1,false,false),
('DOCUMENT_APPROVED','BUSINESS','Documento aprovado',1,false,false),
('DOCUMENT_REJECTED','BUSINESS','Documento com revisão pendente',1,false,false),
('DOCUMENT_EXPIRING','BUSINESS','Documento próximo do vencimento',1,false,false),
('FOLLOWUP_UPDATED','BUSINESS','Acompanhamento atualizado',1,false,false),
('MEETING_SCHEDULED','BUSINESS','Reunião registrada',1,false,false),
('DEADLINE_UPDATED','BUSINESS','Prazo ou meta atualizado',1,false,false),
('DISEC_STARTED','DISEC','Avaliação DISEC iniciada',1,false,false),
('DISEC_COMPLETED','DISEC','Avaliação DISEC concluída',1,false,false),
('DISEC_REVIEW_REQUESTED','DISEC','Revisão DISEC solicitada',1,false,false),
('DISEC_APPROVED','DISEC','Avaliação DISEC aprovada',1,false,false),
('DISEC_PUBLISHED','DISEC','Resultado DISEC publicado',1,false,false),
('DISEC_REEVALUATION_REQUESTED','DISEC','Reavaliação DISEC solicitada',1,false,false),
('DISEC_METHOD_CHANGED','DISEC','Metodologia DISEC atualizada',1,false,false),
('OPPORTUNITY_RELEVANT','OPPORTUNITIES','Atualização de oportunidade',1,false,false),
('MAILBOX_REQUEST','ADMINISTRATION','Pedido de caixa institucional atualizado',1,false,false);
CREATE FUNCTION identity.communication_email_enabled(uid text,category_value text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT CASE WHEN category_value='SECURITY' THEN true ELSE coalesce((SELECT email FROM identity.communication_preference WHERE user_id=uid AND category=category_value),category_value='REGISTRATION') END
$$;
CREATE FUNCTION identity.communication_preferences() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE uid text:=identity.actor();BEGIN
 IF uid IS NULL THEN RAISE EXCEPTION 'SESSION_REQUIRED' USING ERRCODE='28000';END IF;
 RETURN jsonb_build_object('revision',coalesce((SELECT revision FROM identity.communication_preference_revision WHERE user_id=uid),1),'items',(SELECT jsonb_agg(jsonb_build_object('category',category,'email',identity.communication_email_enabled(uid,category),'inbox',CASE WHEN category='SECURITY' THEN true ELSE coalesce((SELECT inbox FROM identity.communication_preference p WHERE p.user_id=uid AND p.category=c.category),true) END,'required',category='SECURITY') ORDER BY category) FROM (SELECT DISTINCT category FROM identity.communication_catalog)c));
END $$;
CREATE FUNCTION identity.save_communication_preference(category_value text,email_value boolean,inbox_value boolean,expected_revision bigint,request uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE uid text:=identity.actor(); current_revision bigint;BEGIN
 IF uid IS NULL THEN RAISE EXCEPTION 'SESSION_REQUIRED' USING ERRCODE='28000';END IF;
 IF category_value IS NULL OR category_value NOT IN ('REGISTRATION','BUSINESS','DISEC','OPPORTUNITIES','ADMINISTRATION') OR email_value IS NULL OR inbox_value IS NULL THEN RAISE EXCEPTION 'INVALID_PREFERENCE' USING ERRCODE='22023';END IF;
 INSERT INTO identity.communication_preference_revision(user_id) VALUES(uid) ON CONFLICT DO NOTHING;
 SELECT revision INTO current_revision FROM identity.communication_preference_revision WHERE user_id=uid FOR UPDATE;
 IF expected_revision IS NULL OR current_revision<>expected_revision THEN RAISE EXCEPTION 'STALE_REVISION' USING ERRCODE='23514';END IF;
 INSERT INTO identity.communication_preference(user_id,category,email,inbox) VALUES(uid,category_value,email_value,inbox_value) ON CONFLICT(user_id,category) DO UPDATE SET email=excluded.email,inbox=excluded.inbox;
 UPDATE identity.communication_preference_revision SET revision=revision+1 WHERE user_id=uid;
 PERFORM identity.security_event('COMMUNICATION_PREFERENCES_UPDATED',uid,request);
 RETURN identity.communication_preferences();
END $$;
CREATE FUNCTION identity.communication_title(kind_value text) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ SELECT title FROM identity.communication_catalog WHERE kind=kind_value $$;
CREATE FUNCTION identity.communication_catalog_view() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN IF identity.actor() IS NULL THEN RAISE EXCEPTION 'SESSION_REQUIRED' USING ERRCODE='28000';END IF;RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('kind',kind,'category',category,'title',title,'version',version,'required',critical) ORDER BY category,kind) FROM identity.communication_catalog),'[]'::jsonb);END $$;
CREATE FUNCTION identity.enqueue_communication(kind_value text,uid text,recipient_value text,reference_value uuid,metadata_value jsonb,secret_value text,dedupe_value text,expires_value timestamptz) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE c identity.communication_catalog;result uuid;BEGIN
 SELECT * INTO c FROM identity.communication_catalog WHERE kind=kind_value;
 IF NOT FOUND OR dedupe_value IS NULL OR dedupe_value !~ '^[a-f0-9]{64}$' OR metadata_value IS NULL OR jsonb_typeof(metadata_value)<>'object' OR metadata_value-ARRAY['protocol','expiresAt']<>'{}'::jsonb OR octet_length(metadata_value::text)>2048 OR c.has_secret<>(secret_value IS NOT NULL) OR (secret_value IS NOT NULL AND length(secret_value) NOT BETWEEN 64 AND 2200) OR expires_value IS NULL OR expires_value<=now() OR expires_value>now()+interval '30 days' THEN RAISE EXCEPTION 'INVALID_COMMUNICATION' USING ERRCODE='22023';END IF;
 IF recipient_value IS NULL OR length(recipient_value)>254 OR recipient_value COLLATE "C" !~ '^[a-zA-Z0-9.!#$%&''*+/=?^_`{|}~-]+@[a-zA-Z0-9.-]+[.][a-zA-Z]{2,}$' THEN RETURN NULL;END IF;
 INSERT INTO identity.communication(kind,user_id,recipient,reference_id,metadata,secret_ciphertext,dedupe,expires_at)
 VALUES(kind_value,uid,lower(recipient_value),reference_value,metadata_value,secret_value,dedupe_value,expires_value) ON CONFLICT(dedupe) DO NOTHING RETURNING id INTO result;
 RETURN result;
END $$;
CREATE FUNCTION identity.communication_kind(notification_kind text,event_kind text DEFAULT NULL) RETURNS text LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
 SELECT CASE WHEN event_kind IN ('DOCUMENT_EXPIRING','DOCUMENT_EXPIRED') THEN 'DOCUMENT_EXPIRING'
 WHEN notification_kind IN ('DISEC_STARTED','DISEC_COMPLETED','DISEC_APPROVED','DISEC_REEVALUATION_REQUESTED','DISEC_METHOD_CHANGED','DOCUMENT_APPROVED','DOCUMENT_REJECTED') THEN notification_kind
 WHEN notification_kind='MAILBOX_REQUEST' THEN 'MAILBOX_REQUEST' WHEN notification_kind='document' THEN 'DOCUMENT_REQUESTED' WHEN notification_kind='result' THEN 'DISEC_PUBLISHED' WHEN notification_kind='revision' THEN 'DISEC_REVIEW_REQUESTED'
 WHEN notification_kind='meeting' THEN 'MEETING_SCHEDULED' WHEN notification_kind IN ('task','goal') THEN 'DEADLINE_UPDATED' WHEN notification_kind='profile' THEN 'COMPANY_PENDING' WHEN notification_kind='plan' THEN 'FOLLOWUP_UPDATED' WHEN notification_kind IN ('intelligence','opportunity') THEN 'OPPORTUNITY_RELEVANT' WHEN notification_kind='application' THEN 'COMPANY_RECEIVED' ELSE NULL END
$$;
-- Explicit subject authorization: the worker has no interactive actor/session.
CREATE FUNCTION identity.communication_subject_allowed(uid text,sid uuid,kind_value text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT identity.is_active(uid) AND EXISTS(
 SELECT 1 FROM identity.effective_assignments(uid) a WHERE
 CASE WHEN sid IS NULL THEN a.context='INTERNAL' AND a.scope_type='GLOBAL' AND (CASE WHEN kind_value='DISEC_METHOD_CHANGED' THEN 'methodology.read' ELSE 'account.read' END)=ANY(a.actions)
 ELSE EXISTS(SELECT 1 FROM adtis.startup s WHERE s.id=sid AND s.archived_at IS NULL AND s.deleted_at IS NULL) AND (
 (a.context='INTERNAL' AND (a.scope_type='GLOBAL' OR a.startup_id=sid) AND (a.role<>'ANALISTA' OR EXISTS(SELECT 1 FROM identity.portfolio p WHERE p.startup_id=sid AND p.analyst_id=uid) OR EXISTS(SELECT 1 FROM identity.review_assignment r JOIN adtis.analysis x ON x.id=r.analysis_id WHERE x.startup_id=sid AND x.superseded_by IS NULL AND r.reviewer_id=uid AND r.active) OR (NOT EXISTS(SELECT 1 FROM identity.portfolio p WHERE p.startup_id=sid) AND EXISTS(SELECT 1 FROM adtis.analysis x WHERE x.startup_id=sid AND x.superseded_by IS NULL AND x.assigned_to=uid))) AND a.actions && CASE
 WHEN kind_value LIKE 'DISEC_%' OR kind_value IN ('result','revision') THEN ARRAY['evaluation.read']
 WHEN kind_value LIKE 'DOCUMENT_%' OR kind_value='document' THEN ARRAY['document.read','workflow.read'] ELSE ARRAY['workflow.read'] END)
 OR (a.context='ENTERPRISE' AND a.startup_id=sid AND EXISTS(SELECT 1 FROM identity.membership m WHERE m.user_id=uid AND m.startup_id=sid AND m.active) AND CASE
 WHEN kind_value LIKE 'DOCUMENT_%' OR kind_value='document' THEN 'enterprise.document.read'=ANY(a.actions)
 WHEN kind_value IN ('result','DISEC_PUBLISHED') THEN 'enterprise.results.read'=ANY(a.actions)
 WHEN kind_value IN ('plan','goal','meeting','profile','task') THEN 'enterprise.workflow.read'=ANY(a.actions) ELSE false END)) END)
$$;
CREATE FUNCTION identity.communication_notification_allowed(nid uuid) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE n workflow.notification;BEGIN
 SELECT * INTO n FROM workflow.notification WHERE id=nid;
 IF NOT FOUND OR NOT identity.is_active(n.user_id) OR n.resolved_at IS NOT NULL THEN RETURN false;END IF;
 IF n.kind='MAILBOX_REQUEST' THEN RETURN EXISTS(SELECT 1 FROM identity.effective_assignments(n.user_id) a WHERE a.context='INTERNAL' AND a.scope_type='GLOBAL' AND 'superadmin.manage'=ANY(a.actions) AND 'account.read'=ANY(a.actions));END IF;
 IF n.kind='application' THEN RETURN EXISTS(SELECT 1 FROM captacao.submission s WHERE s.id=n.target AND (s.author_id=n.user_id OR EXISTS(SELECT 1 FROM identity.effective_assignments(n.user_id) a WHERE a.context='INTERNAL' AND 'captacao.read'=ANY(a.actions) AND (a.scope_type='GLOBAL' OR a.startup_id=s.startup_id))));END IF;
 IF n.kind='task' AND NOT EXISTS(SELECT 1 FROM identity.effective_assignments(n.user_id) a WHERE a.context='INTERNAL' AND 'workflow.read'=ANY(a.actions) AND (a.scope_type='GLOBAL' OR a.startup_id=n.startup_reference)) THEN
  IF NOT EXISTS(SELECT 1 FROM workflow.task t WHERE t.id=n.target AND (t.assigned_to=n.user_id OR t.visibility='ENTERPRISE' AND EXISTS(SELECT 1 FROM identity.effective_assignments(n.user_id) a WHERE a.role='GESTOR_STARTUP' AND a.startup_id=n.startup_reference))) THEN RETURN false;END IF;
 END IF;
 RETURN identity.communication_subject_allowed(n.user_id,n.startup_reference,n.kind);
END $$;
CREATE FUNCTION identity.communication_valid(cid uuid) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE m identity.communication;category_value text;BEGIN
 SELECT * INTO m FROM identity.communication WHERE id=cid;IF NOT FOUND OR m.expires_at<=now() THEN RETURN false;END IF;
 IF EXISTS(SELECT 1 FROM identity.communication previous WHERE previous.recipient=m.recipient AND previous.event_at IS NOT NULL AND previous.state IN ('BOUNCED','COMPLAINED','SUPPRESSED')) THEN RETURN false;END IF;
 IF m.kind IN ('TRACKING_RENEWAL_CODE','IDENTITY_CHANGE_CODE') THEN RETURN identity.continuity_delivery_valid(m.kind,m.reference_id);END IF;
 IF NOT EXISTS(SELECT 1 FROM identity.principal WHERE user_id=m.user_id AND login=m.recipient) THEN RETURN false;END IF;
 SELECT category INTO category_value FROM identity.communication_catalog WHERE kind=m.kind;
 IF NOT identity.communication_email_enabled(m.user_id,category_value) THEN RETURN false;END IF;
 IF category_value='SECURITY' THEN RETURN true;END IF;
 IF category_value='REGISTRATION' THEN RETURN EXISTS(SELECT 1 FROM identity.registration r JOIN identity.access_token t ON t.id=r.access_id AND t.user_id=r.user_id AND t.login=r.login JOIN identity.email_verification v ON v.access_digest=t.digest AND v.recipient=r.login WHERE r.user_id=m.user_id AND r.login=m.recipient AND r.consent_at IS NOT NULL AND t.consumed_at IS NOT NULL AND t.revoked_at IS NULL AND t.consumed_at<=t.expires_at AND r.consent_at<=t.consumed_at AND v.verified_at IS NOT NULL AND v.verified_at<=v.used_at AND v.used_at<=v.expires_at AND v.used_at<=t.consumed_at AND v.revoked_at IS NULL);END IF;
 RETURN m.source_notification IS NOT NULL AND identity.communication_notification_allowed(m.source_notification);
END $$;
CREATE FUNCTION identity.claim_communication(provider_value text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE m identity.communication;i integer;BEGIN
 IF provider_value IS NULL OR provider_value NOT IN ('resend','brevo','smtp') THEN RAISE EXCEPTION 'INVALID_DELIVERY_PROVIDER' USING ERRCODE='22023';END IF;
 PERFORM pg_advisory_xact_lock_shared(hashtext('adtis:authorization'));
 FOR i IN 1..25 LOOP
  SELECT * INTO m FROM identity.communication WHERE state IN ('QUEUED','SENDING') AND next_attempt_at<=now() AND (lease_until IS NULL OR lease_until<=now()) ORDER BY created_at,id LIMIT 1 FOR UPDATE SKIP LOCKED;
  IF NOT FOUND THEN RETURN NULL;END IF;
  IF m.state='SENDING' AND (m.provider IS DISTINCT FROM 'resend' OR provider_value<>'resend') OR m.provider IS NOT NULL AND m.provider<>provider_value AND m.attempts>0 THEN
   UPDATE identity.communication SET state='FAILED',last_error_code='ACCEPTANCE_UNCERTAIN',secret_ciphertext=NULL,lease_id=NULL,lease_until=NULL WHERE id=m.id;CONTINUE;
  END IF;
  IF m.expires_at<=now() OR m.first_attempt_at<=now()-interval '23 hours' OR m.attempts>=8 THEN
   UPDATE identity.communication SET state=CASE WHEN expires_at<=now() THEN 'EXPIRED' ELSE 'FAILED' END,last_error_code='DELIVERY_WINDOW_EXPIRED',secret_ciphertext=NULL,lease_id=NULL,lease_until=NULL WHERE id=m.id;CONTINUE;
  END IF;
  IF NOT identity.communication_valid(m.id) THEN UPDATE identity.communication SET state='SUPPRESSED',last_error_code='AUTHORITY_OR_PREFERENCE_CHANGED',secret_ciphertext=NULL,lease_id=NULL,lease_until=NULL WHERE id=m.id;CONTINUE;END IF;
  UPDATE identity.communication SET state='SENDING',attempts=attempts+1,provider=provider_value,first_attempt_at=coalesce(first_attempt_at,now()),lease_id=gen_random_uuid(),lease_until=now()+interval '120 seconds' WHERE id=m.id RETURNING * INTO m;
  RETURN jsonb_build_object('id',m.id,'kind',m.kind,'to',m.recipient,'reference',m.reference_id,'metadata',m.metadata,'secretCiphertext',m.secret_ciphertext,'dedupe',m.dedupe,'leaseId',m.lease_id,'expiresAt',m.expires_at);
 END LOOP;RETURN NULL;
END $$;
CREATE FUNCTION identity.apply_communication_receipt(eid text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE e identity.resend_webhook_event;m identity.communication;precedence text[]:=ARRAY['ACCEPTED','DEFERRED','FAILED','DELIVERED','BOUNCED','SUPPRESSED','COMPLAINED']; advances boolean;BEGIN
 SELECT * INTO e FROM identity.resend_webhook_event WHERE event_id=eid AND outcome='PENDING' FOR UPDATE;IF NOT FOUND THEN RETURN;END IF;
 SELECT * INTO m FROM identity.communication WHERE provider_message_id=e.message_id FOR UPDATE;IF NOT FOUND THEN RETURN;END IF;
 advances:=coalesce(array_position(precedence,e.state),0)>coalesce(array_position(precedence,m.state),0);
 IF advances THEN UPDATE identity.communication SET state=e.state,event_at=e.occurred_at,secret_ciphertext=NULL WHERE id=m.id;END IF;
 UPDATE identity.resend_webhook_event SET outcome=CASE WHEN advances THEN 'APPLIED' ELSE 'IGNORED' END,processed_at=now() WHERE event_id=eid;
END $$;
CREATE FUNCTION identity.settle_communication(cid uuid,lease uuid,message uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE row identity.communication;eid text;BEGIN
 IF message IS NOT NULL THEN PERFORM pg_advisory_xact_lock(hashtextextended('adtis:resend:'||message::text,0));END IF;
 SELECT * INTO row FROM identity.communication WHERE id=cid AND lease_id=lease AND state='SENDING' FOR UPDATE;IF NOT FOUND THEN RETURN false;END IF;
 IF EXISTS(SELECT 1 FROM identity.resend_delivery_receipt WHERE message_id=message) THEN RAISE EXCEPTION 'DELIVERY_RECEIPT_CONFLICT' USING ERRCODE='23514';END IF;
 IF row.provider='resend' AND message IS NULL THEN RAISE EXCEPTION 'INVALID_DELIVERY_RECEIPT' USING ERRCODE='22023';END IF;
 UPDATE identity.communication SET state='ACCEPTED',accepted_at=now(),provider_message_id=message,secret_ciphertext=NULL,lease_id=NULL,lease_until=NULL WHERE id=cid;
 IF message IS NOT NULL THEN FOR eid IN SELECT event_id FROM identity.resend_webhook_event WHERE message_id=message AND outcome='PENDING' ORDER BY received_at,event_id LOOP PERFORM identity.apply_communication_receipt(eid);END LOOP;END IF;RETURN true;
END $$;
CREATE FUNCTION identity.fail_communication(cid uuid,lease uuid,category_value text,retryable boolean,uncertain boolean,retry_after integer) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE m identity.communication;again boolean;delay_seconds integer;BEGIN
 IF category_value IS NULL OR length(category_value)>64 OR category_value !~ '^[A-Z0-9_]+$' OR retry_after IS NULL OR retry_after NOT BETWEEN 0 AND 86400 OR retryable IS NULL OR uncertain IS NULL THEN RAISE EXCEPTION 'INVALID_DELIVERY_DIAGNOSTIC' USING ERRCODE='22023';END IF;
 SELECT * INTO m FROM identity.communication WHERE id=cid AND lease_id=lease AND state='SENDING' FOR UPDATE;IF NOT FOUND THEN RETURN false;END IF;
 delay_seconds:=greatest(retry_after,60*power(2,least(greatest(m.attempts-1,0),6))::integer)+floor(random()*15)::integer;
 again:=retryable AND NOT(uncertain AND m.provider<>'resend') AND (category_value !~ '^HTTP_4' OR category_value='HTTP_429') AND m.attempts<8 AND now()+make_interval(secs=>delay_seconds)<least(m.expires_at,m.first_attempt_at+interval '23 hours');
 UPDATE identity.communication SET state=CASE WHEN again THEN 'QUEUED' ELSE 'FAILED' END,last_error_code=CASE WHEN uncertain AND provider<>'resend' THEN 'ACCEPTANCE_UNCERTAIN' ELSE category_value END,next_attempt_at=now()+make_interval(secs=>delay_seconds),secret_ciphertext=CASE WHEN again THEN secret_ciphertext ELSE NULL END,lease_id=NULL,lease_until=NULL WHERE id=cid;RETURN true;
END $$;
ALTER FUNCTION identity.record_resend_event(text,text,uuid,text,timestamptz) RENAME TO record_resend_event_077;
CREATE FUNCTION identity.record_resend_event(eid text,hash_value text,message uuid,state_value text,occurred_at_value timestamptz) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN PERFORM identity.record_resend_event_077(eid,hash_value,message,state_value,occurred_at_value);PERFORM identity.apply_communication_receipt(eid);RETURN true;END $$;

CREATE FUNCTION identity.emit_account_communication(kind_value text,uid text,event_key text,reference_value uuid DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE recipient_value text;BEGIN
 SELECT login INTO recipient_value FROM identity.principal WHERE user_id=uid;
 PERFORM identity.enqueue_communication(kind_value,uid,recipient_value,reference_value,'{}'::jsonb,NULL,encode(sha256(convert_to(event_key||':'||uid,'UTF8')),'hex'),now()+interval '7 days');
 INSERT INTO workflow.notification(user_id,kind,target,dedupe,priority) SELECT uid,kind_value,coalesce(reference_value,gen_random_uuid()),event_key||':'||uid,'HIGH' WHERE uid IS NOT NULL AND EXISTS(SELECT 1 FROM adtis.app_user WHERE id=uid) ON CONFLICT(dedupe) DO NOTHING;
END $$;
CREATE FUNCTION identity.notify_communication_security() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE uid text;kind_value text;event_key text;BEGIN
 IF NEW.action IN ('ROLE_GRANTED','ROLE_REVOKED') THEN SELECT user_id INTO uid FROM identity.assignment WHERE id::text=NEW.target;kind_value:='PERMISSIONS_CHANGED';
 ELSIF NEW.action='ACCOUNT_STATE_CHANGED' THEN uid:=NEW.target;SELECT CASE WHEN state='ACTIVE' THEN 'ACCESS_ACTIVATED' ELSE 'ACCESS_REVOKED' END INTO kind_value FROM identity.account_state WHERE user_id=uid;
 ELSIF NEW.action IN ('SESSIONS_REVOKED','TEMPORARY_ACCESS_ENDED') THEN uid:=NEW.target;kind_value:=CASE WHEN NEW.action='SESSIONS_REVOKED' THEN 'SESSIONS_REVOKED' ELSE 'ACCESS_REVOKED' END;
 ELSIF NEW.action IN ('MFA_ENROLLED','MFA_ADMIN_RESET','MFA_RECOVERY_CODES_REPLACED','MFA_RECOVERY_CODE_USED') THEN uid:=NEW.target;kind_value:='MFA_CHANGED';
 ELSIF NEW.action='LOGIN_THROTTLED' THEN SELECT user_id INTO uid FROM identity.principal WHERE login=regexp_replace(NEW.target,'^reauth:','');kind_value:='SESSION_SUSPICIOUS';
 ELSE RETURN NEW;END IF;
 IF uid IS NULL OR kind_value IS NULL THEN RETURN NEW;END IF;
 event_key:=CASE WHEN NEW.action='LOGIN_THROTTLED' THEN 'login-warning:'||floor(extract(epoch FROM NEW.created_at)/900)::text ELSE 'security-event:'||NEW.id::text END;
 PERFORM identity.emit_account_communication(kind_value,uid,event_key);RETURN NEW;
END $$;
CREATE TRIGGER communication_security AFTER INSERT ON identity.security_event FOR EACH ROW EXECUTE FUNCTION identity.notify_communication_security();
CREATE FUNCTION identity.notify_login_block() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF NEW.blocked_until>clock_timestamp() AND (TG_OP='INSERT' OR OLD.blocked_until IS NULL OR OLD.blocked_until<=clock_timestamp()) THEN
 INSERT INTO identity.security_event(action,target,request_id) VALUES('LOGIN_THROTTLED',regexp_replace(NEW.login,'^reauth:',''),gen_random_uuid());
 END IF;RETURN NEW;
END $$;
CREATE TRIGGER communication_login_block AFTER INSERT OR UPDATE OF blocked_until ON identity.login_throttle FOR EACH ROW EXECUTE FUNCTION identity.notify_login_block();
CREATE FUNCTION identity.notify_communication_credential() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN IF NEW.password_hash IS DISTINCT FROM OLD.password_hash THEN PERFORM identity.emit_account_communication('PASSWORD_CHANGED',NEW.user_id,'password-change:'||gen_random_uuid()::text);END IF;RETURN NEW;END $$;
CREATE TRIGGER communication_credential AFTER UPDATE OF password_hash ON adtis.admin_credential FOR EACH ROW EXECUTE FUNCTION identity.notify_communication_credential();
CREATE FUNCTION identity.notify_communication_principal() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN IF NEW.login IS DISTINCT FROM OLD.login THEN PERFORM identity.emit_account_communication('IDENTITY_CHANGED',NEW.user_id,'principal-change:'||gen_random_uuid()::text);END IF;RETURN NEW;END $$;
CREATE TRIGGER communication_principal AFTER UPDATE OF login ON identity.principal FOR EACH ROW EXECUTE FUNCTION identity.notify_communication_principal();
CREATE FUNCTION identity.notify_communication_registration() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE k text;BEGIN
 IF NEW.state IS NOT DISTINCT FROM OLD.state OR NEW.user_id IS NULL OR NEW.consent_at IS NULL THEN RETURN NEW;END IF;
 k:=CASE NEW.state WHEN 'PENDING_REVIEW' THEN CASE WHEN OLD.state='EMAIL_PENDING' THEN 'REGISTRATION_RECEIVED' ELSE 'REGISTRATION_UNDER_REVIEW' END WHEN 'COMPLEMENT_REQUIRED' THEN 'REGISTRATION_COMPLEMENT_REQUIRED' WHEN 'APPROVED' THEN 'REGISTRATION_APPROVED' WHEN 'REJECTED' THEN 'REGISTRATION_REJECTED' ELSE NULL END;
 IF k IS NOT NULL THEN PERFORM identity.enqueue_communication(k,NEW.user_id,NEW.login,NEW.id,jsonb_build_object('protocol','ADTIS-'||replace(NEW.id::text,'-','')),NULL,encode(sha256(convert_to('registration:'||NEW.id||':'||NEW.revision||':'||k,'UTF8')),'hex'),now()+interval '7 days');END IF;RETURN NEW;
END $$;
CREATE TRIGGER communication_registration AFTER UPDATE OF state ON identity.registration FOR EACH ROW EXECUTE FUNCTION identity.notify_communication_registration();
CREATE FUNCTION identity.notify_communication_domain() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE kind_value text;recipient_value text;mid uuid;BEGIN
 kind_value:=identity.communication_kind(NEW.kind,NEW.strategic_event);IF kind_value IS NULL THEN RETURN NEW;END IF;
 IF NEW.kind='application' THEN SELECT CASE WHEN triage_state IN ('INCOMPLETE','DOCUMENTS') THEN 'COMPANY_PENDING' ELSE 'COMPANY_RECEIVED' END INTO kind_value FROM captacao.submission WHERE id=NEW.target;IF kind_value IS NULL THEN RETURN NEW;END IF;END IF;
 SELECT login INTO recipient_value FROM identity.principal WHERE user_id=NEW.user_id;
 mid:=identity.enqueue_communication(kind_value,NEW.user_id,recipient_value,NEW.target,'{}'::jsonb,NULL,encode(sha256(convert_to('notification:'||NEW.id::text||':'||NEW.created_at::text,'UTF8')),'hex'),now()+interval '7 days');
 IF mid IS NOT NULL THEN UPDATE identity.communication SET source_notification=NEW.id WHERE id=mid;END IF;RETURN NEW;
END $$;
CREATE TRIGGER communication_domain AFTER INSERT OR UPDATE OF created_at ON workflow.notification FOR EACH ROW EXECUTE FUNCTION identity.notify_communication_domain();
CREATE FUNCTION identity.emit_domain_communication(kind_value text,sid uuid,target_value uuid,event_key text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE uid text;BEGIN
 FOR uid IN SELECT u.id FROM adtis.app_user u WHERE identity.communication_subject_allowed(u.id,sid,kind_value) LOOP
  INSERT INTO workflow.notification(user_id,startup_reference,kind,target,dedupe) VALUES(uid,sid,kind_value,target_value,'communication:'||event_key||':'||uid) ON CONFLICT(dedupe) DO NOTHING;
 END LOOP;
END $$;
CREATE FUNCTION identity.notify_disec_communication() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE k text;sid uuid;tid uuid;event_key text;BEGIN
 IF TG_TABLE_NAME='disec_evaluation' THEN
  sid:=NEW.startup_id;tid:=NEW.id;event_key:='disec:'||NEW.id||':'||NEW.revision;
  IF TG_OP='INSERT' THEN PERFORM identity.emit_domain_communication('DISEC_STARTED',sid,tid,event_key||':started');
  ELSIF OLD.completed_at IS NOT NULL OR NEW.completed_at IS NULL THEN RETURN NEW;END IF;
  IF NEW.completed_at IS NOT NULL THEN k:='DISEC_COMPLETED';ELSE RETURN NEW;END IF;
 ELSIF TG_TABLE_NAME='disec_approval' THEN SELECT startup_id INTO sid FROM adtis.disec_evaluation WHERE id=NEW.evaluation_id;tid:=NEW.evaluation_id;k:='DISEC_APPROVED';event_key:='approval:'||tid;
 ELSIF TG_TABLE_NAME='disec_method' THEN sid:=NULL;tid:=gen_random_uuid();k:='DISEC_METHOD_CHANGED';event_key:='method:'||NEW.version;
 ELSIF TG_TABLE_NAME='evaluation_revision' THEN
  IF NOT EXISTS(SELECT 1 FROM identity.membership m WHERE m.user_id=NEW.requested_by AND m.startup_id=NEW.startup_id AND m.active) THEN RETURN NEW;END IF;
  sid:=NEW.startup_id;tid:=NEW.id;k:='DISEC_REEVALUATION_REQUESTED';event_key:='reevaluation:'||NEW.id;
 END IF;
 IF k IS NOT NULL THEN PERFORM identity.emit_domain_communication(k,sid,tid,event_key);END IF;RETURN NEW;
END $$;
CREATE TRIGGER communication_disec AFTER INSERT OR UPDATE OF completed_at ON adtis.disec_evaluation FOR EACH ROW EXECUTE FUNCTION identity.notify_disec_communication();
CREATE TRIGGER communication_approval AFTER INSERT ON adtis.disec_approval FOR EACH ROW EXECUTE FUNCTION identity.notify_disec_communication();
CREATE TRIGGER communication_method AFTER INSERT ON adtis.disec_method FOR EACH ROW EXECUTE FUNCTION identity.notify_disec_communication();
CREATE TRIGGER communication_reevaluation AFTER INSERT ON workflow.evaluation_revision FOR EACH ROW EXECUTE FUNCTION identity.notify_disec_communication();
CREATE FUNCTION identity.notify_document_communication() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF TG_OP='INSERT' THEN PERFORM workflow.emit_notification('document',NEW.id,NEW.startup_id,'document-created:'||NEW.id,true);
 ELSIF NEW.state IS DISTINCT FROM OLD.state AND NEW.state IN ('APPROVED','REJECTED','CORRECTION') THEN
 PERFORM identity.emit_domain_communication(CASE WHEN NEW.state='APPROVED' THEN 'DOCUMENT_APPROVED' ELSE 'DOCUMENT_REJECTED' END,NEW.startup_id,NEW.id,'document-decision:'||NEW.id||':'||NEW.revision);
 END IF;RETURN NEW;
END $$;
CREATE TRIGGER communication_document AFTER INSERT OR UPDATE OF state ON workflow.document_request FOR EACH ROW EXECUTE FUNCTION identity.notify_document_communication();
ALTER FUNCTION workflow.can_notification(uuid) RENAME TO can_notification_077;
CREATE FUNCTION workflow.can_notification(nid uuid) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE n workflow.notification;category_value text;BEGIN
 SELECT * INTO n FROM workflow.notification WHERE id=nid;IF NOT FOUND OR n.user_id IS DISTINCT FROM identity.actor() THEN RETURN false;END IF;
 IF n.kind='SECURITY' OR EXISTS(SELECT 1 FROM identity.communication_catalog WHERE kind=n.kind AND category='SECURITY') THEN RETURN true;END IF;
 IF n.kind='MAILBOX_REQUEST' THEN RETURN identity.can('account.read') AND identity.can('superadmin.manage');END IF;
 SELECT category INTO category_value FROM identity.communication_catalog WHERE kind=identity.communication_kind(n.kind,n.strategic_event);
 IF category_value IS NOT NULL AND coalesce((SELECT NOT inbox FROM identity.communication_preference WHERE user_id=n.user_id AND category=category_value),false) THEN RETURN false;END IF;
 IF n.kind IN ('DISEC_STARTED','DISEC_COMPLETED','DISEC_APPROVED','DISEC_REEVALUATION_REQUESTED','DISEC_METHOD_CHANGED','DOCUMENT_APPROVED','DOCUMENT_REJECTED') THEN RETURN identity.communication_notification_allowed(nid) AND (identity.context()='INTERNAL' OR identity.context()='ENTERPRISE' AND identity.snapshot()#>>'{activeContext,startupId}'=n.startup_reference::text);END IF;
 RETURN workflow.can_notification_077(nid);
END $$;
DROP POLICY notification_read ON workflow.notification;
CREATE POLICY notification_read ON workflow.notification FOR SELECT TO app_api USING(workflow.can_notification(id));
-- Closed API auditing prevents an indirect generic enqueue through security_event.
CREATE FUNCTION identity.record_api_event(action_value text,target_value text,request uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN IF action_value NOT IN ('REQUEST_DENIED','INTELLIGENCE_EXPORTED','CHILD_ANALYTICS_EXPORTED') OR identity.actor() IS NULL OR target_value IS NULL OR length(target_value)>200 THEN RAISE EXCEPTION 'INVALID_API_AUDIT' USING ERRCODE='42501';END IF;PERFORM identity.security_event(action_value,target_value,request);END $$;
CREATE FUNCTION identity.communication_operations() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN PERFORM identity.require_permission('account.read');PERFORM identity.require_permission('environment.read');IF NOT identity.can('superadmin.manage') THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501';END IF;
 RETURN jsonb_build_object('asOf',now(),'retentionDays',90,'items',coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (SELECT kind,state,count(*)::int count,max(created_at) last_created_at FROM identity.communication WHERE created_at>now()-interval '30 days' GROUP BY kind,state ORDER BY kind,state)x),'[]'::jsonb));END $$;
CREATE FUNCTION identity.prune_communications() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN DELETE FROM identity.communication WHERE id IN(SELECT id FROM identity.communication WHERE created_at<now()-interval '90 days' AND state<>'SENDING' ORDER BY created_at LIMIT 100);PERFORM identity.prune_identity_continuity(100);PERFORM identity.purge_mailbox_request_data();END $$;
ALTER FUNCTION identity.record_delivery_worker(text,text) RENAME TO record_delivery_worker_077;
CREATE FUNCTION identity.record_delivery_worker(provider_value text,outcome text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN PERFORM identity.record_delivery_worker_077(provider_value,outcome);PERFORM identity.prune_communications();END $$;
ALTER FUNCTION identity.cached_response(text,uuid) RENAME TO cached_response_077;
CREATE FUNCTION identity.cached_response(route_name text,key_value uuid) RETURNS SETOF adtis.idempotency_record LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE item adtis.idempotency_record;BEGIN IF route_name='POST /api/communication/preferences' THEN IF identity.actor() IS NULL THEN RAISE EXCEPTION 'SESSION_REQUIRED' USING ERRCODE='28000';END IF;SELECT * INTO item FROM adtis.idempotency_record WHERE actor_id=identity.actor() AND route=route_name AND key=key_value;IF NOT FOUND THEN RETURN;END IF;IF item.authorization_context IS DISTINCT FROM identity.snapshot()->'activeContext' THEN RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT' USING ERRCODE='23514';END IF;RETURN NEXT item;RETURN;END IF;RETURN QUERY SELECT * FROM identity.cached_response_077(route_name,key_value);END $$;
REVOKE ALL ON ALL TABLES IN SCHEMA identity FROM PUBLIC,app_api,app_auth,app_worker;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA identity FROM PUBLIC,app_api,app_auth,app_worker;
REVOKE ALL ON FUNCTION workflow.can_notification_077(uuid),workflow.can_notification(uuid) FROM PUBLIC,app_api,app_auth,app_worker;
INSERT INTO adtis.schema_migration(version) VALUES('078_institutional_communications');
