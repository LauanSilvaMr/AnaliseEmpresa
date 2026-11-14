SET search_path=pg_catalog;

-- Completa a administração de convites sem expor digest, verificadores ou
-- segredos. Toda mutação exige concessão, escopo e autenticação recente.
CREATE FUNCTION identity.invitation_admin_context(tid uuid,operation text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t identity.access_token; target uuid; permission_name text;
BEGIN
 SELECT * INTO t FROM identity.access_token WHERE id=tid AND purpose='INVITE';
 IF NOT FOUND OR t.consumed_at IS NOT NULL OR t.revoked_at IS NOT NULL OR t.expires_at<=now()
  OR (t.issued_by<>identity.actor() AND NOT identity.can('superadmin.manage'))
 THEN RAISE EXCEPTION 'INVALID_INVITATION' USING ERRCODE='42501'; END IF;
 target:=nullif(t.template->>'startupId','')::uuid;
 permission_name:=CASE WHEN operation IN ('expiration','phrase.replace','phrase.revoke') THEN 'invitation.resend' ELSE NULL END;
 IF permission_name IS NULL THEN RAISE EXCEPTION 'INVALID_OPERATION' USING ERRCODE='22023'; END IF;
 IF identity.context()='ENTERPRISE' THEN PERFORM identity.require_permission('enterprise.collaborator.manage',target);
 ELSE PERFORM identity.require_permission(permission_name,target); END IF;
 IF NOT identity.recent() THEN RAISE EXCEPTION 'REAUTH_REQUIRED' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('digest',t.digest,'login',t.login,'requiresActivationPhrase',coalesce((t.template->>'requiresActivationPhrase')::boolean,false),'expiresAt',t.expires_at);
END $$;

CREATE OR REPLACE FUNCTION identity.set_invitation_expiration(
 digest_value text,desired_expiration timestamptz,request uuid
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t identity.access_token; parent_expiration timestamptz; access_expiration timestamptz; target uuid;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));
 SELECT * INTO t FROM identity.access_token WHERE digest=digest_value AND purpose='INVITE' FOR UPDATE;
 IF NOT FOUND OR t.consumed_at IS NOT NULL OR t.revoked_at IS NOT NULL OR t.expires_at<=now()
  OR (t.issued_by<>identity.actor() AND NOT identity.can('superadmin.manage'))
 THEN RAISE EXCEPTION 'INVALID_INVITATION' USING ERRCODE='42501'; END IF;
 target:=nullif(t.template->>'startupId','')::uuid;
 IF identity.context()='ENTERPRISE' THEN PERFORM identity.require_permission('enterprise.collaborator.manage',target);
 ELSE PERFORM identity.require_permission('invitation.resend',target); END IF;
 IF NOT identity.recent() THEN RAISE EXCEPTION 'REAUTH_REQUIRED' USING ERRCODE='42501'; END IF;
 SELECT expires_at INTO parent_expiration FROM identity.effective_assignments(identity.actor()) WHERE id=t.parent_id;
 access_expiration:=nullif(t.template->>'expiresAt','')::timestamptz;
 IF parent_expiration IS NULL OR desired_expiration IS NULL OR desired_expiration<=now()
  OR desired_expiration='infinity'::timestamptz OR desired_expiration>parent_expiration
  OR desired_expiration>coalesce(access_expiration,parent_expiration)
  OR desired_expiration>t.created_at+interval '48 hours'
 THEN RAISE EXCEPTION 'INVALID_INVITATION_EXPIRATION' USING ERRCODE='22023'; END IF;
 UPDATE identity.access_token SET expires_at=desired_expiration WHERE digest=digest_value;
 PERFORM identity.security_event('INVITATION_EXPIRATION_UPDATED',t.id::text,request);
END $$;

CREATE FUNCTION identity.replace_activation_phrase(
 tid uuid,verifier_value text,expiration timestamptz,request uuid
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t identity.access_token; context_data jsonb;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));
 context_data:=identity.invitation_admin_context(tid,'phrase.replace');
 SELECT * INTO t FROM identity.access_token WHERE id=tid FOR UPDATE;
 IF verifier_value !~ '^[a-f0-9]{64}$' OR expiration IS NULL OR expiration<=now()
  OR expiration='infinity'::timestamptz OR expiration>t.expires_at
 THEN RAISE EXCEPTION 'INVALID_ACTIVATION_PHRASE' USING ERRCODE='22023'; END IF;
 INSERT INTO identity.activation_phrase(access_digest,verifier,expires_at)
 VALUES(t.digest,verifier_value,expiration)
 ON CONFLICT(access_digest) DO UPDATE SET verifier=excluded.verifier,expires_at=excluded.expires_at,
  verified_at=NULL,used_at=NULL,revoked_at=NULL,attempts=0,created_at=now();
 UPDATE identity.access_token SET template=template||jsonb_build_object('requiresActivationPhrase',true) WHERE id=tid;
 PERFORM identity.security_event(
  CASE WHEN context_data->>'requiresActivationPhrase'='true' THEN 'ACTIVATION_PHRASE_REPLACED' ELSE 'ACTIVATION_PHRASE_CONFIGURED' END,
  tid::text,request
 );
END $$;

CREATE FUNCTION identity.revoke_activation_phrase(tid uuid,request uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t identity.access_token;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));
 PERFORM identity.invitation_admin_context(tid,'phrase.revoke');
 SELECT * INTO t FROM identity.access_token WHERE id=tid FOR UPDATE;
 UPDATE identity.activation_phrase SET revoked_at=coalesce(revoked_at,now()),verified_at=NULL
 WHERE access_digest=t.digest AND used_at IS NULL AND revoked_at IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'ACTIVATION_PHRASE_NOT_ACTIVE' USING ERRCODE='23514'; END IF;
 -- Revogar suspende a ativação até substituição da frase ou cancelamento do convite.
 UPDATE identity.access_token SET template=template||jsonb_build_object('requiresActivationPhrase',true) WHERE id=tid;
 PERFORM identity.security_event('ACTIVATION_PHRASE_REVOKED',tid::text,request);
END $$;

CREATE OR REPLACE FUNCTION identity.verify_activation_phrase(
 digest_value text,candidate_verifier text,request uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE token_record identity.access_token; phrase_record identity.activation_phrase; next_attempt integer;
BEGIN
 SELECT * INTO token_record FROM identity.access_token WHERE digest=digest_value FOR UPDATE;
 IF NOT FOUND OR token_record.purpose<>'INVITE' OR token_record.revoked_at IS NOT NULL
  OR token_record.consumed_at IS NOT NULL OR token_record.expires_at<=now()
 THEN RETURN jsonb_build_object('verified',false,'reason','INVALID'); END IF;
 SELECT * INTO phrase_record FROM identity.activation_phrase WHERE access_digest=digest_value FOR UPDATE;
 IF NOT FOUND OR phrase_record.revoked_at IS NOT NULL OR phrase_record.used_at IS NOT NULL
 THEN RETURN jsonb_build_object('verified',false,'reason','INVALID'); END IF;
 IF phrase_record.expires_at<=now() THEN RETURN jsonb_build_object('verified',false,'reason','EXPIRED'); END IF;
 IF phrase_record.verified_at IS NOT NULL THEN RETURN jsonb_build_object('verified',true); END IF;
 IF NOT EXISTS(SELECT 1 FROM identity.email_verification v WHERE v.access_digest=digest_value
  AND v.verified_at IS NOT NULL AND v.used_at IS NULL AND v.revoked_at IS NULL AND v.expires_at>now())
 THEN RETURN jsonb_build_object('verified',false,'reason','EMAIL_REQUIRED'); END IF;
 IF phrase_record.attempts>=phrase_record.max_attempts
 THEN RETURN jsonb_build_object('verified',false,'reason','ATTEMPTS_EXHAUSTED'); END IF;
 IF candidate_verifier IS NULL OR candidate_verifier IS DISTINCT FROM phrase_record.verifier THEN
  next_attempt:=phrase_record.attempts+1;
  UPDATE identity.activation_phrase SET attempts=next_attempt WHERE access_digest=digest_value;
  INSERT INTO identity.security_event(actor_id,action,target,request_id)
  VALUES(NULL,CASE WHEN next_attempt>=phrase_record.max_attempts THEN 'ACTIVATION_PHRASE_LOCKED' ELSE 'ACTIVATION_PHRASE_FAILED' END,token_record.id::text,request);
  RETURN jsonb_build_object('verified',false,'reason',CASE WHEN next_attempt>=phrase_record.max_attempts THEN 'ATTEMPTS_EXHAUSTED' ELSE 'INVALID' END);
 END IF;
 UPDATE identity.activation_phrase SET verified_at=now() WHERE access_digest=digest_value;
 INSERT INTO identity.security_event(actor_id,action,target,request_id) VALUES(NULL,'ACTIVATION_PHRASE_VERIFIED',token_record.id::text,request);
 RETURN jsonb_build_object('verified',true);
END $$;

CREATE OR REPLACE FUNCTION identity.invitation_list() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF NOT identity.can('invitation.create') AND NOT EXISTS(SELECT 1 FROM identity.effective_assignments(identity.actor()) a
  WHERE identity.can('enterprise.collaborator.manage',a.startup_id) OR identity.can('invitation.create',a.startup_id))
 THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 RETURN coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (
  SELECT t.id,t.login,t.template,t.expires_at,t.consumed_at,t.revoked_at,t.created_at,
   v.delivery_state "deliveryState",v.expires_at "verificationExpiresAt",v.verified_at "verifiedAt",
   v.attempts "verificationAttempts",v.max_attempts "verificationMaxAttempts",v.resend_count "resendCount",
   p.expires_at "phraseExpiresAt",p.verified_at "phraseVerifiedAt",p.attempts "phraseAttempts",p.max_attempts "phraseMaxAttempts",
   CASE WHEN NOT coalesce((t.template->>'requiresActivationPhrase')::boolean,false) THEN 'NONE'
    WHEN p.used_at IS NOT NULL THEN 'USED' WHEN p.revoked_at IS NOT NULL THEN 'REVOKED'
    WHEN p.verified_at IS NOT NULL THEN 'VERIFIED' WHEN p.attempts>=p.max_attempts THEN 'LOCKED'
    WHEN p.expires_at<=now() THEN 'EXPIRED' WHEN p.access_digest IS NULL THEN 'MISSING' ELSE 'ACTIVE' END "phraseState"
  FROM identity.access_token t LEFT JOIN identity.email_verification v ON v.access_digest=t.digest
  LEFT JOIN identity.activation_phrase p ON p.access_digest=t.digest
  WHERE t.purpose='INVITE' AND (t.issued_by=identity.actor() OR identity.can('superadmin.manage'))
  ORDER BY t.created_at DESC LIMIT 100
 )x),'[]'::jsonb);
END $$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA identity FROM PUBLIC,app_api,app_auth;
REVOKE ALL ON ALL TABLES IN SCHEMA identity FROM PUBLIC,app_api,app_auth;
INSERT INTO adtis.schema_migration(version) VALUES('032_invitation_administration');
