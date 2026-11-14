SET search_path=pg_catalog;

-- Fase 5: verificacao adicional por convite.
-- O verificador criptografico sera produzido pelo backend.
-- Nunca armazenar a palavra-chave em texto puro.

CREATE TABLE identity.activation_phrase (
  access_digest text PRIMARY KEY
    REFERENCES identity.access_token(digest) ON DELETE CASCADE,
  verifier text NOT NULL
    CHECK (verifier ~ '^[a-f0-9]{64}$'),
  expires_at timestamptz NOT NULL,
  verified_at timestamptz,
  used_at timestamptz,
  revoked_at timestamptz,
  attempts integer NOT NULL DEFAULT 0,
  max_attempts integer NOT NULL DEFAULT 5
    CHECK (max_attempts BETWEEN 3 AND 10),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (attempts BETWEEN 0 AND max_attempts),
  CHECK (expires_at > created_at)
);

ALTER TABLE identity.activation_phrase ENABLE ROW LEVEL SECURITY;
ALTER TABLE identity.activation_phrase FORCE ROW LEVEL SECURITY;

CREATE POLICY owner_only
ON identity.activation_phrase
TO app_migrator
USING (true)
WITH CHECK (true);

-- Registra a exigencia antes de liberar o convite.

CREATE FUNCTION identity.attach_activation_phrase(
  digest_value text,
  verifier_value text,
  expiration timestamptz,
  request uuid
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE
  token_record identity.access_token;
BEGIN
  SELECT * INTO token_record
  FROM identity.access_token
  WHERE digest=digest_value
  FOR UPDATE;

  IF NOT FOUND
    OR token_record.purpose <> 'INVITE'
    OR NOT (token_record.template ? 'role')
    OR token_record.issued_by IS DISTINCT FROM identity.actor()
    OR token_record.consumed_at IS NOT NULL
    OR token_record.revoked_at IS NOT NULL
    OR token_record.expires_at <= now()
    OR NOT coalesce(
      (token_record.template->>'requiresActivationPhrase')::boolean,
      false
    )
    OR verifier_value IS NULL
    OR verifier_value !~ '^[a-f0-9]{64}$'
    OR expiration IS NULL
    OR expiration <= now()
    OR expiration = 'infinity'::timestamptz
    OR expiration > token_record.expires_at
  THEN
    RAISE EXCEPTION 'INVALID_ACTIVATION_PHRASE'
      USING ERRCODE='22023';
  END IF;

  INSERT INTO identity.activation_phrase(
    access_digest,verifier,expires_at
  )
  VALUES(digest_value,verifier_value,expiration);

  INSERT INTO identity.security_event(
    actor_id,action,target,request_id
  )
  VALUES(
    token_record.issued_by,
    'ACTIVATION_PHRASE_CONFIGURED',
    coalesce(token_record.user_id,token_record.login),
    request
  );
END $$;

-- Valida a palavra-chave sem receber seu texto original.

CREATE FUNCTION identity.verify_activation_phrase(
  digest_value text,
  candidate_verifier text,
  request uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE
  token_record identity.access_token;
  phrase_record identity.activation_phrase;
BEGIN
  SELECT * INTO token_record
  FROM identity.access_token
  WHERE digest=digest_value
  FOR UPDATE;

  IF NOT FOUND
    OR token_record.purpose <> 'INVITE'
    OR token_record.revoked_at IS NOT NULL
    OR token_record.consumed_at IS NOT NULL
    OR token_record.expires_at <= now()
  THEN
    RETURN jsonb_build_object(
      'verified',false,'reason','INVALID'
    );
  END IF;

  SELECT * INTO phrase_record
  FROM identity.activation_phrase
  WHERE access_digest=digest_value
  FOR UPDATE;

  IF NOT FOUND
    OR phrase_record.revoked_at IS NOT NULL
    OR phrase_record.used_at IS NOT NULL
  THEN
    RETURN jsonb_build_object(
      'verified',false,'reason','INVALID'
    );
  END IF;

  IF phrase_record.expires_at <= now() THEN
    RETURN jsonb_build_object(
      'verified',false,'reason','EXPIRED'
    );
  END IF;

  IF phrase_record.verified_at IS NOT NULL THEN
    RETURN jsonb_build_object('verified',true);
  END IF;

  -- A verificacao de e-mail deve vir primeiro.
  IF NOT EXISTS (
    SELECT 1
    FROM identity.email_verification v
    WHERE v.access_digest=digest_value
      AND v.verified_at IS NOT NULL
      AND v.used_at IS NULL
      AND v.revoked_at IS NULL
      AND v.expires_at > now()
  ) THEN
    RETURN jsonb_build_object(
      'verified',false,'reason','EMAIL_REQUIRED'
    );
  END IF;

  IF phrase_record.attempts >= phrase_record.max_attempts THEN
    RETURN jsonb_build_object(
      'verified',false,'reason','ATTEMPTS_EXHAUSTED'
    );
  END IF;

  IF candidate_verifier IS NULL
    OR candidate_verifier IS DISTINCT FROM phrase_record.verifier
  THEN
    UPDATE identity.activation_phrase
    SET attempts=attempts+1
    WHERE access_digest=digest_value;

    INSERT INTO identity.security_event(
      actor_id,action,target,request_id
    )
    VALUES(
      NULL, -- solicitante ainda nao autenticado
      'ACTIVATION_PHRASE_FAILED',
      coalesce(token_record.user_id,token_record.login),
      request
    );

    RETURN jsonb_build_object(
      'verified',false,'reason','INVALID'
    );
  END IF;

  UPDATE identity.activation_phrase
  SET verified_at=now()
  WHERE access_digest=digest_value;

  INSERT INTO identity.security_event(
    actor_id,action,target,request_id
  )
  VALUES(
    NULL, -- solicitante ainda nao autenticado
    'ACTIVATION_PHRASE_VERIFIED',
    coalesce(token_record.user_id,token_record.login),
    request
  );

  RETURN jsonb_build_object('verified',true);
END $$;

-- Bloqueio definitivo no banco: nao consumir convite
-- quando a palavra-chave exigida nao tiver sido validada.

CREATE FUNCTION identity.require_activation_phrase()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
BEGIN
  IF NEW.purpose='INVITE'
    AND NEW.template ? 'role'
    AND OLD.consumed_at IS NULL
    AND NEW.consumed_at IS NOT NULL
    AND coalesce(
      (NEW.template->>'requiresActivationPhrase')::boolean,
      false
    )
    AND NOT EXISTS (
      SELECT 1
      FROM identity.activation_phrase p
      WHERE p.access_digest=NEW.digest
        AND p.verified_at IS NOT NULL
        AND p.used_at IS NULL
        AND p.revoked_at IS NULL
        AND p.expires_at > now()
    )
  THEN
    RAISE EXCEPTION 'ACTIVATION_PHRASE_REQUIRED'
      USING ERRCODE='42501';
  END IF;

  RETURN NEW;
END $$;

CREATE TRIGGER require_activation_phrase
BEFORE UPDATE OF consumed_at
ON identity.access_token
FOR EACH ROW
EXECUTE FUNCTION identity.require_activation_phrase();

-- Encerrar verificadores utilizados ou revogados.

CREATE FUNCTION identity.finalize_activation_phrase()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
BEGIN
  IF OLD.consumed_at IS NULL
    AND NEW.consumed_at IS NOT NULL
  THEN
    UPDATE identity.activation_phrase
    SET used_at=now()
    WHERE access_digest=NEW.digest
      AND used_at IS NULL;
  END IF;

  IF OLD.revoked_at IS NULL
    AND NEW.revoked_at IS NOT NULL
  THEN
    UPDATE identity.activation_phrase
    SET revoked_at=coalesce(revoked_at,now())
    WHERE access_digest=NEW.digest
      AND used_at IS NULL;
  END IF;

  RETURN NEW;
END $$;

CREATE TRIGGER finalize_activation_phrase
AFTER UPDATE OF consumed_at,revoked_at
ON identity.access_token
FOR EACH ROW
EXECUTE FUNCTION identity.finalize_activation_phrase();


-- Permite configurar a validade do convite separadamente
-- da validade do acesso concedido.

CREATE FUNCTION identity.set_invitation_expiration(
  digest_value text,
  desired_expiration timestamptz,
  request uuid
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE
  t identity.access_token;
  parent_expiration timestamptz;
  access_expiration timestamptz;
BEGIN
  SELECT * INTO t
  FROM identity.access_token
  WHERE digest=digest_value
  FOR UPDATE;

  IF NOT FOUND
    OR t.purpose <> 'INVITE'
    OR t.issued_by IS DISTINCT FROM identity.actor()
    OR t.revoked_at IS NOT NULL
    OR t.consumed_at IS NOT NULL
    OR t.expires_at <= now()
  THEN
    RAISE EXCEPTION 'INVALID_INVITATION'
      USING ERRCODE='42501';
  END IF;

  SELECT expires_at INTO parent_expiration
  FROM identity.effective_assignments(identity.actor())
  WHERE id=t.parent_id;

  access_expiration :=
    nullif(t.template->>'expiresAt','')::timestamptz;

  IF parent_expiration IS NULL
    OR desired_expiration IS NULL
    OR desired_expiration <= now()
    OR desired_expiration = 'infinity'::timestamptz
    OR desired_expiration > parent_expiration
    OR desired_expiration > access_expiration
  THEN
    RAISE EXCEPTION 'INVALID_INVITATION_EXPIRATION'
      USING ERRCODE='22023';
  END IF;

  UPDATE identity.access_token
  SET expires_at=desired_expiration
  WHERE digest=digest_value;

  PERFORM identity.security_event(
    'INVITATION_EXPIRATION_UPDATED',
    coalesce(t.user_id,t.login),
    request
  );
END $$;

CREATE OR REPLACE FUNCTION identity.access_info(digest_value text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t identity.access_token; verification identity.email_verification; phrase identity.activation_phrase;
BEGIN
 SELECT * INTO t FROM identity.access_token WHERE digest=digest_value;
 IF NOT FOUND OR t.revoked_at IS NOT NULL OR t.expires_at<=now() THEN RAISE EXCEPTION 'INVALID_TOKEN' USING ERRCODE='22023'; END IF;
 IF t.consumed_at IS NOT NULL THEN RAISE EXCEPTION 'TOKEN_USED' USING ERRCODE='23514'; END IF;
 SELECT * INTO verification FROM identity.email_verification WHERE access_digest=digest_value;
 SELECT * INTO phrase FROM identity.activation_phrase WHERE access_digest=digest_value;
 RETURN jsonb_build_object(
  'purpose',t.purpose,'login',t.login,'fullName',t.template->>'fullName',
  'existingCredential',EXISTS(SELECT 1 FROM adtis.admin_credential WHERE user_id=coalesce(t.user_id,(SELECT user_id FROM identity.principal WHERE login=t.login))),
  'publicationSlug',(SELECT slug FROM captacao.publication WHERE id=nullif(t.template->>'prospectPublication','')::uuid),
  'requiresEmailVerification',(t.purpose='INVITE' AND t.template ? 'role'),
  'emailVerified',(verification.verified_at IS NOT NULL AND verification.used_at IS NULL AND verification.revoked_at IS NULL AND verification.expires_at>now()),
   'requiresActivationPhrase',coalesce((t.template->>'requiresActivationPhrase')::boolean,false),
   'activationPhraseVerified',(phrase.verified_at IS NOT NULL AND phrase.used_at IS NULL AND phrase.revoked_at IS NULL AND phrase.expires_at>now())
 );
END $$;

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
  IF proposed_role NOT IN ('SUPERADMIN','ADMIN_DELEGADO','ANALISTA','GESTOR_STARTUP','COLABORADOR') OR (ctx='ENTERPRISE') IS DISTINCT FROM (proposed_role IN ('GESTOR_STARTUP','COLABORADOR')) OR (ctx='ENTERPRISE' AND target IS NULL) OR EXISTS(SELECT 1 FROM unnest(actions) a LEFT JOIN identity.permission c ON c.action=a WHERE c.action IS NULL OR NOT c.delegable OR c.context<>ctx OR (c.global_only AND target IS NOT NULL)) THEN RAISE EXCEPTION 'INVALID_CAPABILITY' USING ERRCODE='42501'; END IF;
  IF proposed_role='SUPERADMIN' THEN RAISE EXCEPTION 'USE_EXPLICIT_SUPERADMIN_GRANT_AFTER_ACCEPTANCE' USING ERRCODE='42501'; END IF;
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

-- Somente funcoes explicitamente autorizadas receberao
-- permissao de execucao em etapa posterior.

REVOKE ALL ON identity.activation_phrase
FROM PUBLIC,app_api,app_auth;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA identity
FROM PUBLIC,app_api,app_auth;

INSERT INTO adtis.schema_migration(version)
VALUES('031_activation_phrase');
