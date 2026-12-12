SET search_path=pg_catalog;
-- Additive list projection: keep the exact visibility rule of child_opportunity_view.
-- Existing function identity, grants, bounded cursor pagination and filters are preserved.
CREATE OR REPLACE FUNCTION captacao.child_diagnostic_page(
  period_start timestamptz, period_end timestamptz, filters jsonb,
  cursor_at timestamptz, cursor_instance text, cursor_person uuid, page_size integer
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
  PERFORM identity.require_permission('captacao.read');
  RETURN coalesce((
    SELECT jsonb_agg(to_jsonb(page) ORDER BY page.atualizado_em DESC,page.instancia DESC,page.id DESC)
    FROM (
      SELECT d.instance_id instancia,d.person_id id,d.stage etapa,d.form_version versao,d.updated_at atualizado_em,
        d.identity_data->>'organizacao' organizacao,d.stages#>>'{1,dados,setor}' setor,d.resultado->>'nivel' nivel,
        CASE WHEN identity.can_startup('workflow.read',o.company_id) THEN o.company_id END AS "empresaId",
        CASE WHEN identity.can_startup('workflow.read',o.company_id) THEN s.name END AS "empresaNome"
      FROM captacao.child_diagnostic d
      LEFT JOIN captacao.child_opportunity o USING(instance_id,person_id)
      LEFT JOIN adtis.startup s ON s.id=o.company_id
      WHERE d.updated_at>=period_start AND d.updated_at<period_end
        AND (cursor_at IS NULL OR (d.updated_at,d.instance_id,d.person_id)<(cursor_at,cursor_instance,cursor_person))
        AND captacao.child_match_diagnostic(d,filters,period_start,period_end)
      ORDER BY d.updated_at DESC,d.instance_id DESC,d.person_id DESC
      LIMIT least(greatest(page_size,1),101)
    ) page
  ),'[]'::jsonb);
END $$;

INSERT INTO adtis.schema_migration(version) VALUES('104_child_company_projection');
