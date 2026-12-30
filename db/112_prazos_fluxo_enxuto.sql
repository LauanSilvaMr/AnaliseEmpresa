SET search_path=pg_catalog;
-- 5.6 · Prazos do fluxo enxuto (fase "Melhoria geral"). Migração aditiva: não apaga nem altera dados de análises.
-- Novos padrões (dias úteis): Dados 3, N1 5, N2 10, publicação 3. Valem para quem entrar depois: cada fluxo novo
-- grava em data.prazos o prazo com que entrou. As análises em andamento mantêm o prazo com que entraram: a
-- configuração anterior fica em stage_sla_config.anterior e é a usada por fluxos sem data.prazos.
-- Só troca os padrões se a configuração ainda for a original da 105 (edições do Superadmin são preservadas).
ALTER TABLE adtis.stage_sla_config ADD COLUMN IF NOT EXISTS anterior jsonb CHECK(anterior IS NULL OR jsonb_typeof(anterior)='object');
ALTER TABLE adtis.stage_sla_config ADD COLUMN IF NOT EXISTS vigente_desde timestamptz;
UPDATE adtis.stage_sla_config
   SET anterior=jsonb_build_object('versao', versao, 'dias', dias),
       dias='{"DADOS":3,"N1":5,"N2":10,"PUBLICACAO":3}'::jsonb,
       versao=versao+1,
       vigente_desde=now(),
       updated_at=now()
 WHERE id=1 AND dias='{"DADOS":5,"N1":10,"N2":15,"PUBLICACAO":5}'::jsonb AND anterior IS NULL;
-- Se o Superadmin já tinha editado, a configuração editada vira a "anterior" dos fluxos em andamento.
UPDATE adtis.stage_sla_config
   SET anterior=jsonb_build_object('versao', versao, 'dias', dias), vigente_desde=now()
 WHERE id=1 AND anterior IS NULL;

-- Leitura agregada do agendador: cada linha leva o prazo com que entrou e se tem N2b (contarPrazos).
CREATE OR REPLACE FUNCTION adtis.scheduler_sla_snapshot() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT jsonb_build_object(
  'openCount', (
   SELECT count(*)::integer
   FROM adtis.analysis a
   JOIN adtis.startup s ON s.id=a.startup_id
   WHERE s.archived_at IS NULL AND s.deleted_at IS NULL
    AND a.superseded_by IS NULL
    AND a.state IN ('EM_TRIAGEM','EM_AUDITORIA','EM_REVISAO')
    AND EXISTS(SELECT 1 FROM adtis.startup_stage_entry t WHERE t.startup_id=a.startup_id AND t.stage='TRIAGEM')
  ),
  'overSlaCount', (
   SELECT count(*)::integer
   FROM adtis.analysis a
   JOIN adtis.startup s ON s.id=a.startup_id
   WHERE s.archived_at IS NULL AND s.deleted_at IS NULL
    AND a.superseded_by IS NULL
    AND a.state IN ('EM_TRIAGEM','EM_AUDITORIA','EM_REVISAO')
    AND a.updated_at < now() - interval '7 days'
    AND EXISTS(SELECT 1 FROM adtis.startup_stage_entry t WHERE t.startup_id=a.startup_id AND t.stage='TRIAGEM')
  ),
  'config', (SELECT jsonb_build_object('versao', versao, 'dias', dias) FROM adtis.stage_sla_config WHERE id=1),
  'rows', coalesce((
   SELECT jsonb_agg(jsonb_build_object('stage', f.stage, 'stage_log', f.stage_log, 'created_at', f.created_at,
     -- 5.6 · Prazo com que a análise entrou (ou o anterior à 2026.12.2) e o acréscimo da N2b.
     'prazos', coalesce(f.data->'prazos', (SELECT anterior FROM adtis.stage_sla_config WHERE id=1)),
     'n2b', coalesce((f.data->'n2b'->>'necessaria')::boolean, false)))
   FROM adtis.analysis_flow f
   JOIN adtis.analysis a ON a.id=f.analysis_id
   JOIN adtis.startup s ON s.id=a.startup_id
   WHERE s.archived_at IS NULL AND s.deleted_at IS NULL
    AND a.superseded_by IS NULL
    AND a.state IN ('EM_TRIAGEM','EM_AUDITORIA','EM_REVISAO')
    AND EXISTS(SELECT 1 FROM adtis.startup_stage_entry t WHERE t.startup_id=a.startup_id AND t.stage='TRIAGEM')
  ), '[]'::jsonb)
 )
$$;

INSERT INTO adtis.schema_migration(version) VALUES('112_prazos_fluxo_enxuto');
