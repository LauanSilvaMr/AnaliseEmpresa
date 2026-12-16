SET search_path=pg_catalog;
-- Acesso padrão somente visualização para usuários internos não-Superadmin (novos e existentes),
-- mantendo Diagnóstico Empresarial e visibilidade total de documentos, e ocultando/bloqueando
-- Web Analytics (Análise de Acessos) e Gestão de Pessoas.

CREATE FUNCTION identity.default_viewer_actions() RETURNS text[]
LANGUAGE sql IMMUTABLE AS $$
 SELECT ARRAY[
  'startup.read',
  'document.read',
  'workflow.read',
  'evaluation.read',
  'ranking.read',
  'reports.read',
  'methodology.read',
  'criteria.read',
  'captacao.read',
  'questionnaire.read'
 ]::text[];
$$;

CREATE FUNCTION identity.ensure_viewer_access(target_user text, request uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE parent_grant identity.assignment; actor_uid text;
BEGIN
 IF target_user IS NULL OR target_user='lsnADMIN' THEN RETURN; END IF;
 IF NOT EXISTS(SELECT 1 FROM adtis.app_user WHERE id=target_user AND active) THEN RETURN; END IF;
 IF EXISTS(SELECT 1 FROM identity.effective_assignments(target_user) WHERE role='SUPERADMIN') THEN RETURN; END IF;
 IF EXISTS(SELECT 1 FROM identity.membership WHERE user_id=target_user AND active)
  OR EXISTS(SELECT 1 FROM identity.effective_assignments(target_user) WHERE context='ENTERPRISE') THEN RETURN; END IF;
 IF EXISTS(SELECT 1 FROM identity.effective_assignments(target_user) WHERE context='INTERNAL') THEN RETURN; END IF;

 actor_uid:=nullif(identity.actor(),'');
 IF actor_uid IS NOT NULL THEN
  SELECT a.* INTO parent_grant
  FROM identity.assignment a
  WHERE a.user_id=actor_uid AND a.role='SUPERADMIN' AND a.context='INTERNAL' AND a.scope_type='GLOBAL'
   AND a.revoked_at IS NULL AND a.expires_at>now() AND a.actions @> identity.default_viewer_actions()
  ORDER BY a.created_at ASC LIMIT 1;
 END IF;
 IF parent_grant.id IS NULL THEN
  SELECT a.* INTO parent_grant
  FROM identity.assignment a
  WHERE a.user_id='lsnADMIN' AND a.role='SUPERADMIN' AND a.context='INTERNAL' AND a.scope_type='GLOBAL'
   AND a.revoked_at IS NULL AND a.expires_at>now() AND a.actions @> identity.default_viewer_actions()
  ORDER BY a.created_at ASC LIMIT 1;
 END IF;
 IF parent_grant.id IS NULL THEN RETURN; END IF;

 INSERT INTO identity.assignment(user_id,role,actions,context,scope_type,startup_id,scope_reference,parent_id,issued_by,expires_at)
 VALUES(target_user,'ADMIN_DELEGADO',identity.default_viewer_actions(),'INTERNAL','GLOBAL',NULL,NULL,parent_grant.id,parent_grant.user_id,parent_grant.expires_at);

 UPDATE adtis.app_user SET role=identity.projected_role(target_user)
 WHERE id=target_user AND left(id,2)='u_' AND role IS DISTINCT FROM identity.projected_role(target_user);
 UPDATE identity.authorization_revision SET revision=revision+1 WHERE singleton;
 PERFORM identity.security_event('DEFAULT_VIEWER_GRANTED',target_user,coalesce(request,'00000000-0000-0000-0000-000000000000'::uuid));
END $$;

ALTER FUNCTION identity.review_registration(uuid,text,bigint,text,uuid) RENAME TO review_registration_096;
CREATE FUNCTION identity.review_registration(rid uuid, decision text, expected_revision bigint, reason_value text, request uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE uid text;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));
 PERFORM identity.review_registration_096(rid,decision,expected_revision,reason_value,request);
 IF decision='APPROVED' THEN
  SELECT user_id INTO uid FROM identity.registration WHERE id=rid;
  PERFORM identity.ensure_viewer_access(uid,request);
 END IF;
END $$;

ALTER FUNCTION identity.set_state(text,text,bigint,text,uuid) RENAME TO set_state_096;
CREATE FUNCTION identity.set_state(uid text, next_state text, expected_revision bigint, reason text, request uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));
 PERFORM identity.set_state_096(uid,next_state,expected_revision,reason,request);
 IF next_state='ACTIVE' THEN
  PERFORM identity.ensure_viewer_access(uid,request);
 END IF;
END $$;

CREATE OR REPLACE FUNCTION adtis.auth_create_session(uid text, digest text, expected_hash text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE ctx text;
BEGIN
 PERFORM pg_advisory_xact_lock_shared(hashtext('adtis:authorization'));
 IF NOT identity.is_active(uid) OR NOT EXISTS(SELECT 1 FROM adtis.admin_credential c WHERE c.user_id=uid AND c.password_hash=expected_hash)
  OR (uid<>'lsnADMIN' AND (SELECT mode FROM identity.authorization_mode WHERE singleton)<>'ENFORCED_V2') THEN RETURN false; END IF;
 ctx:=CASE
  WHEN uid='lsnADMIN' THEN 'INTERNAL'
  WHEN EXISTS(SELECT 1 FROM identity.effective_assignments(uid) WHERE context='INTERNAL')
   AND NOT EXISTS(SELECT 1 FROM identity.effective_assignments(uid) WHERE context='ENTERPRISE')
   AND NOT EXISTS(SELECT 1 FROM identity.membership WHERE user_id=uid AND active) THEN 'INTERNAL'
  ELSE 'NONE'
 END;
 INSERT INTO adtis.admin_session(token_hash,user_id,expires_at) VALUES(digest,uid,'infinity'::timestamptz);
 INSERT INTO identity.session_security(token_hash,active_context) VALUES(digest,ctx);
 RETURN true;
END $$;

DO $$
DECLARE r record;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));
 UPDATE identity.assignment a
 SET role='ADMIN_DELEGADO',
     scope_type='GLOBAL',
     startup_id=NULL,
     scope_reference=NULL,
     actions=identity.default_viewer_actions()
 WHERE a.revoked_at IS NULL AND a.expires_at>now() AND a.context='INTERNAL' AND a.user_id<>'lsnADMIN'
   AND a.role IN ('ANALISTA','ADMIN_DELEGADO')
   AND NOT EXISTS(SELECT 1 FROM identity.effective_assignments(a.user_id) s WHERE s.role='SUPERADMIN');

 FOR r IN
  SELECT DISTINCT reg.user_id
  FROM identity.registration reg
  JOIN identity.account_state st ON st.user_id=reg.user_id AND st.state='ACTIVE'
  WHERE reg.user_id IS NOT NULL AND reg.user_id<>'lsnADMIN' AND reg.state='APPROVED'
 LOOP
  PERFORM identity.ensure_viewer_access(r.user_id,'00000000-0000-0000-0000-000000000000'::uuid);
 END LOOP;

 UPDATE adtis.app_user u SET role=identity.projected_role(u.id)
 WHERE left(u.id,2)='u_' AND u.id<>'lsnADMIN' AND u.role IS DISTINCT FROM identity.projected_role(u.id);
 UPDATE identity.authorization_revision SET revision=revision+1 WHERE singleton;
END $$;

REVOKE ALL ON FUNCTION identity.default_viewer_actions() FROM PUBLIC,app_api,app_auth,app_worker;
REVOKE ALL ON FUNCTION identity.ensure_viewer_access(text,uuid) FROM PUBLIC,app_api,app_auth,app_worker;
REVOKE ALL ON FUNCTION identity.review_registration_096(uuid,text,bigint,text,uuid) FROM PUBLIC,app_api,app_auth,app_worker;
REVOKE ALL ON FUNCTION identity.set_state_096(text,text,bigint,text,uuid) FROM PUBLIC,app_api,app_auth,app_worker;
REVOKE ALL ON FUNCTION identity.review_registration(uuid,text,bigint,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION identity.review_registration(uuid,text,bigint,text,uuid) TO app_api;
REVOKE ALL ON FUNCTION identity.set_state(text,text,bigint,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION identity.set_state(text,text,bigint,text,uuid) TO app_api;
REVOKE ALL ON FUNCTION adtis.auth_create_session(text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION adtis.auth_create_session(text,text,text) TO app_auth;

INSERT INTO adtis.schema_migration(version) VALUES('097_readonly_viewer_access');
