SET search_path=pg_catalog;
-- Gestão de Pessoas: só o Superadmin adiciona pessoas da equipe interna. Para manter a administração delegada
-- (db/021: o admin delegado supervisiona as contas emitidas na sua árvore), o Superadmin pode indicar o admin
-- delegado responsável. O convite é emitido normalmente por identity.issue_access e, em seguida, passa a ter
-- como emissor e concessão-mãe o supervisor escolhido. Aditiva: não altera dados nem funções existentes.
CREATE FUNCTION identity.assign_invitation_supervisor(digest_value text,supervisor_grant uuid,request uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t identity.access_token; s identity.assignment; actions text[]; target uuid;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));
 IF NOT identity.can('superadmin.manage') THEN RAISE EXCEPTION 'SUPERADMIN_REQUIRED' USING ERRCODE='42501'; END IF;
 SELECT * INTO t FROM identity.access_token
  WHERE digest=digest_value AND purpose='INVITE' AND issued_by=identity.actor() AND consumed_at IS NULL AND revoked_at IS NULL;
 IF NOT FOUND OR t.template->>'context'<>'INTERNAL' THEN RAISE EXCEPTION 'INVALID_ACCESS_REQUEST' USING ERRCODE='22023'; END IF;
 SELECT array_agg(value) INTO actions FROM jsonb_array_elements_text(t.template->'actions');
 target:=nullif(t.template->>'startupId','')::uuid;
 SELECT a.* INTO s FROM identity.assignment a
  WHERE a.id=supervisor_grant AND a.revoked_at IS NULL AND a.role='ADMIN_DELEGADO' AND a.context='INTERNAL'
   AND identity.is_active(a.user_id) AND a.user_id<>'lsnADMIN';
 -- Mesmas exigências da emissão (db/015): o supervisor precisa ter o que delega, poder convidar e durar o convite.
 IF NOT FOUND OR actions IS NULL OR NOT actions<@s.actions OR NOT 'invitation.create'=ANY(s.actions)
  OR s.expires_at<now()+interval '48 hours' OR (s.scope_type<>'GLOBAL' AND s.startup_id IS DISTINCT FROM target)
 THEN RAISE EXCEPTION 'INVALID_SUPERVISOR' USING ERRCODE='22023'; END IF;
 UPDATE identity.access_token SET issued_by=s.user_id,parent_id=s.id WHERE digest=digest_value;
 PERFORM identity.security_event('INVITATION_SUPERVISOR_ASSIGNED',s.user_id,request);
END $$;
GRANT EXECUTE ON FUNCTION identity.assign_invitation_supervisor(text,uuid,uuid) TO app_api;
INSERT INTO adtis.schema_migration(version) VALUES('093_superadmin_supervised_invitation');
