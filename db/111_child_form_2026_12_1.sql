SET search_path=pg_catalog;
-- Formulário 2026.12.1 (BLOCO 4 da fase "Melhoria geral": bloco DISEC em etapas[1].disec; as 16 perguntas de
-- Gestão são as mesmas). Migração aditiva: não altera dados. O filtro version='scored' passa a casar também a
-- 2026.12.1, para a versão nova não sumir dos filtros de oportunidade (mesma razão da 102).
-- Mantém a assinatura, o dono e os privilégios de captacao.child_match_diagnostic (064/065).
CREATE OR REPLACE FUNCTION captacao.child_match_diagnostic(
  diagnostic captacao.child_diagnostic, filters jsonb, period_start timestamptz, period_end timestamptz
) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT (filters->>'instance' IS NULL OR diagnostic.instance_id=filters->>'instance')
    AND (filters->>'version' IS NULL OR diagnostic.form_version=filters->>'version'
      OR (filters->>'version'='scored' AND diagnostic.form_version IN ('2026.11.1','2026.11.2','2026.12.1')))
    AND (filters->>'stage' IS NULL OR diagnostic.stage=(filters->>'stage')::smallint)
    AND (filters->>'sector' IS NULL OR lower(diagnostic.stages#>>'{1,dados,setor}')=lower(filters->>'sector'))
    AND (filters->>'size' IS NULL OR lower(diagnostic.stages#>>'{1,dados,porte}')=lower(filters->>'size'))
    AND (filters->>'level' IS NULL OR diagnostic.resultado->>'nivel'=filters->>'level')
    AND (
      NOT (filters ?| ARRAY['opportunityState','owner'])
      OR EXISTS (
        SELECT 1 FROM captacao.child_opportunity o
        WHERE o.instance_id=diagnostic.instance_id AND o.person_id=diagnostic.person_id
          AND (filters->>'opportunityState' IS NULL OR o.state=filters->>'opportunityState')
          AND (filters->>'owner' IS NULL OR o.owner_id=filters->>'owner')
      )
    )
    AND (
      NOT (filters ?| ARRAY['origin','campaign','device'])
      OR EXISTS (
        SELECT 1 FROM captacao.child_visitor v JOIN captacao.child_signal e USING(instance_id,visitor_id)
        WHERE v.instance_id=diagnostic.instance_id AND v.person_id=diagnostic.person_id AND e.event_type='entrada'
          AND e.occurred_at>=period_start AND e.occurred_at<period_end
          AND (filters->>'origin' IS NULL OR e.metadata->>'origin'=filters->>'origin')
          AND (filters->>'campaign' IS NULL OR e.metadata->>'campaign'=filters->>'campaign')
          AND (filters->>'device' IS NULL OR e.metadata->>'device'=filters->>'device')
      )
    );
$$;

INSERT INTO adtis.schema_migration(version) VALUES('111_child_form_2026_12_1');
