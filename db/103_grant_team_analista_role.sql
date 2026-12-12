SET search_path=pg_catalog;
-- Concede o perfil operacional ANALISTA (27 ações de shared/permissions.mjs) às 4 contas
-- da equipe, preservando a concessão de leitura (ADMIN_DELEGADO) conforme o modelo oficial.
-- Futuros cadastros novos continuam entrando como Visualização via ensure_viewer_access.

DO $$
DECLARE
 root_grant identity.assignment;
 analyst_actions text[] := ARRAY[
  'startup.read','startup.create','startup.analysis.create','startup.profile.write',
  'captacao.read','captacao.triage',
  'evaluation.reopen','evaluation.read','evaluation.triage','evaluation.edit',
  'evaluation.flag','evaluation.comment','evaluation.disec.edit',
  'evaluation.submit_review','evaluation.review','evaluation.create',
  'criteria.read','methodology.read','registry.lookup','ranking.read','reports.read',
  'document.read','document.request','document.review',
  'workflow.read','workflow.manage','questionnaire.read'
 ]::text[];
 granted_actions text[];
 r record;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));

 SELECT * INTO root_grant
 FROM identity.assignment
 WHERE user_id='lsnADMIN' AND parent_id IS NULL AND role='SUPERADMIN' AND revoked_at IS NULL AND expires_at>now()
 ORDER BY created_at ASC LIMIT 1;

 IF root_grant.id IS NOT NULL THEN
  SELECT coalesce(array_agg(a ORDER BY a), ARRAY[]::text[]) INTO granted_actions
  FROM unnest(analyst_actions) a
  WHERE a = ANY(root_grant.actions);

  IF cardinality(granted_actions) > 0 THEN
   FOR r IN
    SELECT DISTINCT p.user_id
    FROM identity.principal p
    JOIN adtis.app_user u ON u.id=p.user_id AND u.active
    WHERE p.login IN (
      'estagiario@adtis.org.br',
      'bruna.lino@adtis.org.br',
      'vitoria.alencar@adtis.org.br',
      'wgabriel@adtis.org.br'
    ) AND p.user_id<>'lsnADMIN'
   LOOP
    IF NOT EXISTS(
     SELECT 1 FROM identity.assignment a
     WHERE a.user_id=r.user_id AND a.role='ANALISTA' AND a.context='INTERNAL'
       AND a.revoked_at IS NULL AND a.expires_at>now()
    ) THEN
     INSERT INTO identity.assignment(
      user_id,role,actions,context,scope_type,startup_id,scope_reference,parent_id,issued_by,expires_at
     ) VALUES(
      r.user_id,'ANALISTA',granted_actions,'INTERNAL','GLOBAL',NULL,NULL,
      root_grant.id,root_grant.user_id,root_grant.expires_at
     );
    END IF;

    UPDATE adtis.app_user SET role=identity.projected_role(r.user_id)
    WHERE id=r.user_id AND left(id,2)='u_' AND role IS DISTINCT FROM identity.projected_role(r.user_id);
   END LOOP;

   UPDATE identity.authorization_revision SET revision=revision+1 WHERE singleton;
  END IF;
 END IF;
END $$;

INSERT INTO adtis.schema_migration(version) VALUES('103_grant_team_analista_role');
