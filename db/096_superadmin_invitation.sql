SET search_path=pg_catalog;
-- Corrige a emissão do perfil permitido pela aplicação, sem reescrever concessões existentes.
CREATE OR REPLACE FUNCTION identity.issue_access(purpose_name text,login_name text,digest_value text,ciphertext_value text,key_name text,template_value jsonb,parent uuid,request uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE p identity.assignment; uid text; ctx text; target uuid; actions text[]; proposed_role text;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));
 login_name:=lower(trim(login_name));
 IF login_name !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' OR length(login_name)>100 OR digest_value !~ '^[a-f0-9]{64}$' OR length(ciphertext_value)>1000 THEN RAISE EXCEPTION 'INVALID_ACCESS_REQUEST' USING ERRCODE='22023'; END IF;
 SELECT user_id INTO uid FROM identity.principal WHERE login=login_name;
 IF purpose_name='RECOVERY' THEN
  IF uid IS NULL OR uid='lsnADMIN' OR NOT identity.is_active(uid) OR (SELECT count(*) FROM identity.access_token WHERE login=login_name AND purpose='RECOVERY' AND created_at>now()-interval '15 minutes')>=5 THEN RETURN; END IF;
 ELSE
  IF purpose_name<>'INVITE' OR uid='lsnADMIN' THEN RAISE EXCEPTION 'PROTECTED_ACCOUNT' USING ERRCODE='42501'; END IF;
  proposed_role:=template_value->>'role';ctx:=template_value->>'context';target:=nullif(template_value->>'startupId','')::uuid;
  SELECT array_agg(value) INTO actions FROM jsonb_array_elements_text(template_value->'actions');
  IF ctx='ENTERPRISE' AND identity.context()='ENTERPRISE' THEN
   PERFORM identity.require_permission('enterprise.collaborator.manage',target);
   IF proposed_role<>'COLABORADOR' THEN RAISE EXCEPTION 'GRANT_EXCEEDS_AUTHORITY' USING ERRCODE='42501'; END IF;
  ELSE
   PERFORM identity.require_permission('invitation.create',target);PERFORM identity.require_permission('role.grant',target);
   IF ctx='ENTERPRISE' THEN PERFORM identity.require_permission('membership.manage',target); END IF;
  END IF;
  SELECT * INTO p FROM identity.effective_assignments(identity.actor()) WHERE id=parent;
  IF NOT FOUND OR actions IS NULL OR cardinality(actions)=0 OR NOT actions<@p.actions OR p.expires_at<=now() OR (p.context<>ctx AND p.role<>'SUPERADMIN') OR (p.scope_type<>'GLOBAL' AND p.startup_id IS DISTINCT FROM target) OR p.role='COLABORADOR' OR (p.role='GESTOR_STARTUP' AND proposed_role<>'COLABORADOR') THEN RAISE EXCEPTION 'GRANT_EXCEEDS_AUTHORITY' USING ERRCODE='42501'; END IF;
  IF proposed_role='SUPERADMIN' THEN
   -- A concessão acompanha seu emissor: a revogação do pai também remove o acesso do convidado.
   PERFORM identity.require_permission('superadmin.manage');
   IF ctx IS DISTINCT FROM 'INTERNAL' OR target IS NOT NULL OR p.role<>'SUPERADMIN'
    OR p.context<>'INTERNAL' OR p.scope_type<>'GLOBAL'
    OR template_value->>'activationPolicy' IS DISTINCT FROM 'ADMIN_APPROVAL'
    OR NOT p.actions<@actions
   THEN RAISE EXCEPTION 'INVALID_SUPERADMIN_INVITATION' USING ERRCODE='42501'; END IF;
  ELSIF proposed_role IS NULL OR ctx IS NULL OR proposed_role NOT IN ('ADMIN_DELEGADO','ANALISTA','GESTOR_STARTUP','COLABORADOR')
   OR (ctx='ENTERPRISE') IS DISTINCT FROM (proposed_role IN ('GESTOR_STARTUP','COLABORADOR')) OR (ctx='ENTERPRISE' AND target IS NULL)
   OR EXISTS(SELECT 1 FROM unnest(actions) a LEFT JOIN identity.permission c ON c.action=a WHERE c.action IS NULL OR NOT c.delegable OR c.context<>ctx OR (c.global_only AND target IS NOT NULL))
  THEN RAISE EXCEPTION 'INVALID_CAPABILITY' USING ERRCODE='42501'; END IF;
  IF uid IS NOT NULL AND NOT identity.is_active(uid) THEN RAISE EXCEPTION 'ACCOUNT_NOT_ACTIVE' USING ERRCODE='42501'; END IF;
 END IF;
 UPDATE identity.access_token SET revoked_at=now() WHERE login=login_name AND purpose=purpose_name AND consumed_at IS NULL AND revoked_at IS NULL;
 DELETE FROM identity.delivery_secret WHERE digest IN (SELECT digest FROM identity.access_token WHERE revoked_at IS NOT NULL OR expires_at<=now());
 INSERT INTO identity.access_token(digest,purpose,login,user_id,issued_by,parent_id,template,expires_at) VALUES(digest_value,purpose_name,login_name,uid,CASE WHEN purpose_name='INVITE' THEN identity.actor() END,parent,template_value,CASE WHEN purpose_name='INVITE'
      THEN least(
        now()+interval '48 hours',
        p.expires_at,
        coalesce(nullif(template_value->>'expiresAt','')::timestamptz,p.expires_at)
      )
      ELSE now()+interval '15 minutes'
    END);
 INSERT INTO identity.delivery_secret(digest,ciphertext,key_id) VALUES(digest_value,ciphertext_value,key_name);
 PERFORM identity.security_event(CASE WHEN purpose_name='INVITE' THEN 'INVITATION_CREATED' ELSE 'RECOVERY_REQUESTED' END,coalesce(uid,'new-account'),request);
END $$;

-- Mantém toda a cadeia de confirmação de e-mail, palavra-chave, consentimento e senha.
-- Apenas projeta o papel administrativo após a aceitação da concessão Superadmin.
ALTER FUNCTION identity.accept_access(text,text,text,text,uuid) RENAME TO accept_access_095;
CREATE FUNCTION identity.accept_access(digest_value text,new_hash text,expected_hash text,display_name text,request uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t identity.access_token; uid text; parent_grant identity.assignment;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));
 SELECT * INTO t FROM identity.access_token WHERE digest=digest_value FOR UPDATE;
 IF t.purpose='INVITE' AND t.template->>'role'='SUPERADMIN' THEN
  SELECT * INTO parent_grant FROM identity.effective_assignments(t.issued_by) WHERE id=t.parent_id;
  IF parent_grant.id IS NULL OR parent_grant.role<>'SUPERADMIN' OR parent_grant.context<>'INTERNAL'
   OR parent_grant.scope_type<>'GLOBAL' OR NOT 'superadmin.manage'=ANY(parent_grant.actions)
   OR t.template->>'context' IS DISTINCT FROM 'INTERNAL' OR nullif(t.template->>'startupId','') IS NOT NULL
   OR t.template->>'activationPolicy' IS DISTINCT FROM 'ADMIN_APPROVAL'
  THEN RAISE EXCEPTION 'INVITATION_AUTHORITY_REVOKED' USING ERRCODE='42501'; END IF;
 END IF;
 uid:=identity.accept_access_095(digest_value,new_hash,expected_hash,display_name,request);
 IF t.purpose='INVITE' AND t.template->>'role'='SUPERADMIN' THEN
  UPDATE adtis.app_user SET role='ADMIN' WHERE id=uid AND id<>'lsnADMIN';
 END IF;
 RETURN uid;
END $$;
REVOKE ALL ON FUNCTION identity.accept_access_095(text,text,text,text,uuid) FROM PUBLIC,app_api,app_auth;
REVOKE ALL ON FUNCTION identity.accept_access(text,text,text,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION identity.accept_access(text,text,text,text,uuid) TO app_api;
INSERT INTO adtis.schema_migration(version) VALUES('096_superadmin_invitation');
