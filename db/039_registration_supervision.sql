SET search_path=pg_catalog;
-- Additive review queue. Review never grants a role, membership or company access.
INSERT INTO identity.permission(action,context,global_only,critical,delegable) VALUES
 ('account.review','INTERNAL',true,true,false),
 ('account.recovery.request','INTERNAL',true,true,true);
UPDATE identity.assignment SET actions=ARRAY(SELECT DISTINCT a FROM unnest(actions||ARRAY['account.review','account.recovery.request']) a ORDER BY a)
 WHERE role='SUPERADMIN' AND parent_id IS NULL AND revoked_at IS NULL;

CREATE TABLE identity.registration(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 login text NOT NULL UNIQUE,
 full_name text NOT NULL CHECK(length(full_name) BETWEEN 1 AND 100),
 user_id text REFERENCES adtis.app_user(id),
 access_id uuid REFERENCES identity.access_token(id) ON DELETE SET NULL,
 source text NOT NULL CHECK(source IN ('SELF','CAPTURE','INVITATION')),
 state text NOT NULL DEFAULT 'EMAIL_PENDING' CHECK(state IN ('EMAIL_PENDING','PENDING_REVIEW','APPROVED','REJECTED')),
 revision bigint NOT NULL DEFAULT 1,
 requested_at timestamptz NOT NULL DEFAULT now(),
 verified_at timestamptz,
 reviewed_at timestamptz,
 reviewed_by text REFERENCES adtis.app_user(id),
 reason text NOT NULL DEFAULT '' CHECK(length(reason)<=500)
);
ALTER TABLE identity.registration ENABLE ROW LEVEL SECURITY;
ALTER TABLE identity.registration FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_only ON identity.registration TO app_migrator USING(true) WITH CHECK(true);

-- A former Superadmin must not keep reading registration notifications after revocation.
CREATE POLICY registration_notification_scope ON workflow.notification AS RESTRICTIVE FOR SELECT TO app_api
 USING(kind<>'REGISTRATION' OR identity.can('superadmin.manage'));
CREATE OR REPLACE FUNCTION workflow.mark_notification(nid uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF NOT workflow.can_notification(nid) OR EXISTS(SELECT 1 FROM workflow.notification WHERE id=nid AND kind='REGISTRATION' AND NOT identity.can('superadmin.manage')) THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002'; END IF;
 UPDATE workflow.notification SET read_at=coalesce(read_at,now()) WHERE id=nid;
END $$;

CREATE FUNCTION identity.track_registration() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE registration_id uuid; uid text; next_state text; registration_source text; is_new boolean;
BEGIN
 IF NEW.purpose<>'INVITE' THEN RETURN NEW; END IF;
 IF TG_OP='INSERT' THEN
  -- An invitation to an existing identity must not reopen its review or expose it as a new user.
  IF EXISTS(SELECT 1 FROM identity.principal WHERE login=NEW.login) THEN RETURN NEW; END IF;
  registration_source:=CASE WHEN NEW.template ? 'selfRegistration' THEN 'SELF' WHEN NEW.template ? 'prospectPublication' THEN 'CAPTURE' ELSE 'INVITATION' END;
  INSERT INTO identity.registration(login,full_name,access_id,source)
  VALUES(NEW.login,coalesce(nullif(NEW.template->>'fullName',''),NEW.login),NEW.id,registration_source)
  ON CONFLICT(login) DO UPDATE SET access_id=excluded.access_id,full_name=excluded.full_name,revision=identity.registration.revision+1
   WHERE identity.registration.user_id IS NULL
  RETURNING id INTO registration_id;
 ELSE
  IF OLD.consumed_at IS NOT NULL OR NEW.consumed_at IS NULL THEN RETURN NEW; END IF;
  SELECT user_id INTO uid FROM identity.principal WHERE login=NEW.login;
  IF uid IS NULL OR uid='lsnADMIN' THEN RETURN NEW; END IF;
  next_state:=CASE WHEN NEW.template ? 'role' AND coalesce(NEW.template->>'activationPolicy','SELF_SERVICE')='SELF_SERVICE' AND NOT coalesce((NEW.template->>'additionalVerification')::boolean,false) THEN 'APPROVED' ELSE 'PENDING_REVIEW' END;
  UPDATE identity.registration SET user_id=uid,full_name=(SELECT name FROM adtis.app_user WHERE id=uid),verified_at=now(),state=next_state,
   reviewed_at=CASE WHEN next_state='APPROVED' THEN now() END,reviewed_by=CASE WHEN next_state='APPROVED' THEN NEW.issued_by END,revision=revision+1
  WHERE login=NEW.login AND access_id=NEW.id AND user_id IS NULL RETURNING id INTO registration_id;
 END IF;
 IF registration_id IS NOT NULL THEN
  INSERT INTO workflow.notification(user_id,kind,target,dedupe)
  SELECT DISTINCT a.user_id,'REGISTRATION',registration_id,'registration:'||registration_id::text||':'||TG_OP||':'||a.user_id
  FROM identity.assignment a WHERE a.role='SUPERADMIN' AND a.revoked_at IS NULL AND a.expires_at>now() AND identity.is_active(a.user_id)
  ON CONFLICT(dedupe) DO NOTHING;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER track_registration AFTER INSERT OR UPDATE OF consumed_at ON identity.access_token FOR EACH ROW EXECUTE FUNCTION identity.track_registration();

CREATE FUNCTION identity.request_registration(email text,display_name text,digest_value text,ciphertext_value text,key_name text,request uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));
 IF (SELECT mode FROM identity.authorization_mode WHERE singleton)<>'ENFORCED_V2' THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002'; END IF;
 email:=lower(trim(email)); display_name:=trim(display_name);
 IF email IS NULL OR email !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' OR length(email)>100 OR display_name IS NULL OR length(display_name) NOT BETWEEN 1 AND 100
  OR digest_value IS NULL OR digest_value !~ '^[a-f0-9]{64}$' OR ciphertext_value IS NULL OR length(ciphertext_value)>1000 THEN RAISE EXCEPTION 'INVALID_REGISTRATION' USING ERRCODE='22023'; END IF;
 -- Same public response for existing, suspended, throttled and new identities.
 IF EXISTS(SELECT 1 FROM identity.principal WHERE login=email) OR lower(email)='lsnadmin'
  OR (SELECT count(*) FROM identity.access_token WHERE login=email AND created_at>now()-interval '15 minutes')>=3 THEN RETURN; END IF;
 UPDATE identity.access_token SET revoked_at=now() WHERE login=email AND purpose='INVITE' AND template ? 'selfRegistration' AND consumed_at IS NULL AND revoked_at IS NULL;
 INSERT INTO identity.access_token(digest,purpose,login,template,expires_at)
 VALUES(digest_value,'INVITE',email,jsonb_build_object('selfRegistration',true,'fullName',display_name),now()+interval '48 hours');
 INSERT INTO identity.delivery_secret(digest,ciphertext,key_id) VALUES(digest_value,ciphertext_value,key_name);
 PERFORM identity.security_event('REGISTRATION_REQUESTED',email,request);
END $$;

ALTER FUNCTION identity.accept_access(text,text,text,text,uuid) RENAME TO accept_access_038;
CREATE FUNCTION identity.accept_access(digest_value text,new_hash text,expected_hash text,display_name text,request uuid) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t identity.access_token; uid text;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));
 SELECT * INTO t FROM identity.access_token WHERE digest=digest_value FOR UPDATE;
 IF NOT FOUND OR NOT (t.template ? 'selfRegistration') THEN RETURN identity.accept_access_038(digest_value,new_hash,expected_hash,display_name,request); END IF;
 IF t.purpose<>'INVITE' OR t.revoked_at IS NOT NULL OR t.expires_at<=now() OR t.consumed_at IS NOT NULL
  THEN RAISE EXCEPTION 'INVALID_TOKEN' USING ERRCODE='22023'; END IF;
 IF EXISTS(SELECT 1 FROM identity.principal WHERE login=t.login) THEN RAISE EXCEPTION 'LOGIN_ACCEPTANCE_REQUIRED' USING ERRCODE='42501'; END IF;
 IF new_hash IS NULL OR new_hash !~ '^scrypt[$]16384[$]8[$]1[$][a-f0-9]{64}[$][a-f0-9]{128}$' OR display_name IS NULL OR length(trim(display_name)) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'INVALID_PASSWORD_OR_NAME' USING ERRCODE='22023'; END IF;
 uid:='u_'||gen_random_uuid()::text;
 INSERT INTO adtis.app_user(id,name,role,active) VALUES(uid,trim(display_name),'USUARIO',false);
 INSERT INTO identity.principal(user_id,login) VALUES(uid,t.login);
 INSERT INTO identity.account_state(user_id,state,reason) VALUES(uid,'SUSPENDED','Aguardando verificação administrativa');
 INSERT INTO adtis.admin_credential(user_id,password_hash) VALUES(uid,new_hash);
 UPDATE identity.access_token SET consumed_at=now(),user_id=uid WHERE digest=digest_value;
 DELETE FROM identity.delivery_secret WHERE digest=digest_value;
 INSERT INTO identity.security_event(actor_id,action,target,request_id) VALUES(uid,'REGISTRATION_VERIFIED',uid,request);
 RETURN uid;
END $$;
ALTER FUNCTION identity.access_info(text) RENAME TO access_info_038;
CREATE FUNCTION identity.access_info(digest_value text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE info jsonb;
BEGIN
 info:=identity.access_info_038(digest_value);
 RETURN info||jsonb_build_object('approvalRequired',coalesce((info->>'approvalRequired')::boolean,false) OR EXISTS(SELECT 1 FROM identity.access_token WHERE digest=digest_value AND template ? 'selfRegistration'));
END $$;

CREATE FUNCTION identity.registrations(max_rows integer DEFAULT 100,state_filter text DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 PERFORM identity.require_permission('account.read');
 IF NOT identity.can('superadmin.manage') THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 IF max_rows IS NULL OR max_rows NOT BETWEEN 1 AND 100 OR (state_filter IS NOT NULL AND state_filter NOT IN ('EMAIL_PENDING','PENDING_REVIEW','APPROVED','REJECTED')) THEN RAISE EXCEPTION 'INVALID_FILTER' USING ERRCODE='22023'; END IF;
 RETURN coalesce((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.requested_at DESC,r.id DESC) FROM (
 SELECT id,login,full_name,user_id,source,state,revision,requested_at,verified_at,reviewed_at,reviewed_by,reason
 FROM identity.registration WHERE state_filter IS NULL OR state=state_filter ORDER BY requested_at DESC,id DESC LIMIT max_rows
 )r),'[]'::jsonb);
END $$;
-- Keep the legacy invitation approval route coherent with the review queue.
CREATE FUNCTION identity.sync_registration_activation() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF NEW.state='ACTIVE' AND OLD.state IS DISTINCT FROM NEW.state THEN
  UPDATE identity.registration SET state='APPROVED',reviewed_at=now(),reviewed_by=identity.actor(),reason=NEW.reason,revision=revision+1
  WHERE user_id=NEW.user_id AND source='INVITATION' AND state='PENDING_REVIEW';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER sync_registration_activation AFTER UPDATE ON identity.account_state FOR EACH ROW EXECUTE FUNCTION identity.sync_registration_activation();
ALTER FUNCTION identity.set_state(text,text,bigint,text,uuid) RENAME TO set_state_038;
CREATE FUNCTION identity.set_state(uid text,next_state text,expected_revision bigint,reason text,request uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));
 PERFORM identity.require_permission('account.status');
 IF next_state='ACTIVE' AND EXISTS(SELECT 1 FROM identity.registration WHERE user_id=uid AND source='SELF' AND state='PENDING_REVIEW') THEN RAISE EXCEPTION 'REGISTRATION_REVIEW_REQUIRED' USING ERRCODE='23514'; END IF;
 PERFORM identity.set_state_038(uid,next_state,expected_revision,reason,request);
END $$;
CREATE FUNCTION identity.review_registration(rid uuid,decision text,expected_revision bigint,reason_value text,request uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE r identity.registration;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));
 PERFORM identity.require_permission('account.review');
 IF NOT identity.can('superadmin.manage') THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 SELECT * INTO r FROM identity.registration WHERE id=rid FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002'; END IF;
 IF expected_revision IS NULL OR expected_revision<>r.revision THEN RAISE EXCEPTION 'STALE_REVISION' USING ERRCODE='23514'; END IF;
 IF r.state<>'PENDING_REVIEW' OR decision IS NULL OR decision NOT IN ('APPROVED','REJECTED') OR reason_value IS NULL OR length(trim(reason_value)) NOT BETWEEN 8 AND 500 THEN RAISE EXCEPTION 'INVALID_REVIEW' USING ERRCODE='22023'; END IF;
 IF r.user_id='lsnADMIN' THEN RAISE EXCEPTION 'PROTECTED_ACCOUNT' USING ERRCODE='42501'; END IF;
 -- New self-service identities start suspended. Approval changes activation only;
 -- capture identities with other company rights are not globally suspended by a review.
 IF r.source='SELF' THEN
  PERFORM identity.set_state_038(r.user_id,CASE WHEN decision='APPROVED' THEN 'ACTIVE' ELSE 'DISABLED' END,
    (SELECT revision FROM identity.account_state WHERE user_id=r.user_id),reason_value,request);
 ELSIF r.source='INVITATION' AND decision='APPROVED' AND EXISTS(SELECT 1 FROM identity.account_state WHERE user_id=r.user_id AND state='SUSPENDED' AND reason='Aguardando verificação administrativa') THEN
  PERFORM identity.set_state_038(r.user_id,'ACTIVE',(SELECT revision FROM identity.account_state WHERE user_id=r.user_id),reason_value,request);
 END IF;
 UPDATE identity.registration SET state=decision,reason=trim(reason_value),reviewed_at=now(),reviewed_by=identity.actor(),revision=revision+1 WHERE id=rid;
 PERFORM identity.security_event('REGISTRATION_'||decision,r.user_id,request);
END $$;

ALTER FUNCTION identity.account_page(integer,text,text) RENAME TO account_page_038;
CREATE FUNCTION identity.account_page(max_rows integer,after_id text,search_term text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE page jsonb;
BEGIN
 page:=identity.account_page_038(max_rows,after_id,search_term);
 RETURN jsonb_set(page,'{items}',coalesce((SELECT jsonb_agg(item||jsonb_build_object(
  'activeSessionCount',(SELECT count(*) FROM adtis.admin_session s WHERE s.user_id=item->>'id' AND s.revoked_at IS NULL AND s.expires_at>now() AND identity.is_active(s.user_id)),
  'registrationState',(SELECT state FROM identity.registration WHERE user_id=item->>'id'),
  'registrationSource',(SELECT source FROM identity.registration WHERE user_id=item->>'id'),
  'emailVerifiedAt',(SELECT verified_at FROM identity.registration WHERE user_id=item->>'id')))
 FROM jsonb_array_elements(page->'items') item),'[]'::jsonb));
END $$;
CREATE FUNCTION identity.account_sessions(uid text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 PERFORM identity.require_permission('account.read');
 IF NOT identity.manages_account(uid) AND uid<>identity.actor() THEN RAISE EXCEPTION 'ACCOUNT_OUTSIDE_AUTHORITY' USING ERRCODE='42501'; END IF;
 RETURN coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (
 SELECT s.created_at,s.expires_at,s.revoked_at,coalesce(ss.active_context,'NONE') context,ss.context_startup_id,
  s.revoked_at IS NULL AND s.expires_at>now() AND identity.is_active(uid) active
 FROM adtis.admin_session s LEFT JOIN identity.session_security ss ON ss.token_hash=s.token_hash WHERE s.user_id=uid ORDER BY s.created_at DESC LIMIT 30
 )x),'[]'::jsonb);
END $$;
CREATE FUNCTION identity.assist_recovery(uid text,digest_value text,ciphertext_value text,key_name text,reason_value text,request uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE email text;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));
 PERFORM identity.require_permission('account.recovery.request');
 IF uid='lsnADMIN' OR NOT identity.manages_account(uid) THEN RAISE EXCEPTION 'PROTECTED_ACCOUNT_OR_OUTSIDE_AUTHORITY' USING ERRCODE='42501'; END IF;
 IF reason_value IS NULL OR length(trim(reason_value)) NOT BETWEEN 8 AND 500 THEN RAISE EXCEPTION 'INVALID_REASON' USING ERRCODE='22023'; END IF;
 SELECT login INTO email FROM identity.principal WHERE user_id=uid;
 IF email IS NULL OR NOT identity.is_active(uid) THEN RAISE EXCEPTION 'ACCOUNT_UNAVAILABLE' USING ERRCODE='23514'; END IF;
 PERFORM identity.issue_access('RECOVERY',email,digest_value,ciphertext_value,key_name,'{}'::jsonb,NULL,request);
 PERFORM identity.security_event('ASSISTED_RECOVERY_REQUESTED',uid,request);
END $$;
CREATE FUNCTION identity.record_session_login() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 INSERT INTO identity.security_event(actor_id,action,target,request_id) VALUES(NEW.user_id,'LOGIN_SUCCEEDED',NEW.user_id,gen_random_uuid());
 RETURN NEW;
END $$;
CREATE TRIGGER record_session_login AFTER INSERT ON adtis.admin_session FOR EACH ROW EXECUTE FUNCTION identity.record_session_login();

-- Closed replay authorization for the new mutations, independent from cached data.
ALTER FUNCTION identity.cached_response(text,uuid) RENAME TO cached_response_038;
CREATE FUNCTION identity.cached_response(route_name text,key_value uuid) RETURNS SETOF adtis.idempotency_record LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE uid text; rid uuid;
BEGIN
 IF route_name ~ '^POST /api/identity/registrations/[a-f0-9-]{36}/review$' THEN
  PERFORM identity.require_permission('account.review');
  IF NOT identity.can('superadmin.manage') THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 ELSIF route_name ~ '^POST /api/identity/accounts/[^/]+/recovery$' THEN
  PERFORM identity.require_permission('account.recovery.request');
  uid:=split_part(route_name,'/',5);
  IF uid='lsnADMIN' OR NOT identity.manages_account(uid) THEN RAISE EXCEPTION 'PROTECTED_ACCOUNT_OR_OUTSIDE_AUTHORITY' USING ERRCODE='42501'; END IF;
 ELSE RETURN QUERY SELECT * FROM identity.cached_response_038(route_name,key_value); RETURN;
 END IF;
 RETURN QUERY SELECT r.* FROM adtis.idempotency_record r WHERE r.actor_id=identity.actor() AND r.route=route_name AND r.key=key_value;
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA identity FROM PUBLIC,app_api,app_auth,app_worker;
REVOKE ALL ON ALL TABLES IN SCHEMA identity FROM PUBLIC,app_api,app_auth,app_worker;
INSERT INTO adtis.schema_migration(version) VALUES('039_registration_supervision');
