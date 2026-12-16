-- ADTIS V4 — Proteção por PIN/Autenticação e Projeção Somente Leitura para Portais de Clientes

SET search_path = pg_catalog;

ALTER TABLE analytics.client_portals
  ADD COLUMN IF NOT EXISTS access_mode text NOT NULL DEFAULT 'PUBLIC'
    CHECK (access_mode IN ('PUBLIC', 'PIN', 'AUTHENTICATED'));

ALTER TABLE analytics.client_portals
  ADD COLUMN IF NOT EXISTS access_pin_hash text;

CREATE OR REPLACE FUNCTION analytics.public_client_portal_snapshot(target_startup_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_startup record;
  v_stage text;
  v_disec record;
  v_sector_avg numeric;
  v_ecosystem_avg numeric;
  v_sample_size integer;
  v_active_plans integer := 0;
  v_open_tasks integer := 0;
  v_done_tasks integer := 0;
  v_task_highlights jsonb := '[]'::jsonb;
  v_pending_docs integer := 0;
  v_approved_docs integer := 0;
  v_doc_items jsonb := '[]'::jsonb;
  v_meetings jsonb := '[]'::jsonb;
BEGIN
  IF target_startup_id IS NULL THEN
    RETURN NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1
      FROM analytics.client_portals cp
     WHERE cp.startup_id = target_startup_id
       AND cp.published = true
  ) THEN
    RETURN NULL;
  END IF;

  SELECT s.id, s.name, s.sector, s.city
    INTO v_startup
    FROM adtis.startup s
   WHERE s.id = target_startup_id
     AND s.deleted_at IS NULL
     AND s.archived_at IS NULL;

  IF v_startup.id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT COALESCE(a.state, 'EM_TRIAGEM')
    INTO v_stage
    FROM adtis.analysis a
   WHERE a.startup_id = target_startup_id
     AND a.state <> 'SUBSTITUIDA'
   ORDER BY a.created_at DESC, a.id DESC
   LIMIT 1;

  IF v_stage IS NULL THEN
    v_stage := 'EM_TRIAGEM';
  END IF;

  -- Somente resultado DISEC oficialmente aprovado e publicado em workflow.result_release
  SELECT e.result,
         e.payload->>'primaryVertical' AS primary_vertical,
         max(rel.published_at) AS published_at
    INTO v_disec
    FROM adtis.disec_evaluation e
    JOIN adtis.disec_approval ap ON ap.evaluation_id = e.id
    JOIN workflow.result_release rel ON rel.evaluation_id = e.id
   WHERE e.startup_id = target_startup_id
     AND e.completed_at IS NOT NULL
     AND e.result->>'complete' = 'true'
   GROUP BY e.id, e.result, e.payload
   ORDER BY max(rel.published_at) DESC, e.created_at DESC, e.id DESC
   LIMIT 1;

  -- Benchmark estritamente anônimo de avaliações publicadas
  SELECT round(avg((e.result->>'final')::numeric), 1),
         count(DISTINCT e.startup_id)::int
    INTO v_sector_avg, v_sample_size
    FROM adtis.disec_evaluation e
    JOIN adtis.disec_approval ap ON ap.evaluation_id = e.id
    JOIN workflow.result_release rel ON rel.evaluation_id = e.id
    JOIN adtis.startup s2 ON s2.id = e.startup_id
   WHERE s2.sector = v_startup.sector
     AND s2.deleted_at IS NULL
     AND s2.archived_at IS NULL
     AND e.completed_at IS NOT NULL
     AND e.result->>'complete' = 'true'
     AND (e.result->>'final') IS NOT NULL;

  SELECT round(avg((e.result->>'final')::numeric), 1)
    INTO v_ecosystem_avg
    FROM adtis.disec_evaluation e
    JOIN adtis.disec_approval ap ON ap.evaluation_id = e.id
    JOIN workflow.result_release rel ON rel.evaluation_id = e.id
    JOIN adtis.startup s2 ON s2.id = e.startup_id
   WHERE s2.deleted_at IS NULL
     AND s2.archived_at IS NULL
     AND e.completed_at IS NOT NULL
     AND e.result->>'complete' = 'true'
     AND (e.result->>'final') IS NOT NULL;

  SELECT count(*)::int
    INTO v_active_plans
    FROM workflow.plan p
   WHERE p.startup_id = target_startup_id
     AND p.state = 'ACTIVE';

  SELECT count(*) FILTER (WHERE t.state IN ('OPEN', 'DOING'))::int,
         count(*) FILTER (WHERE t.state = 'DONE')::int
    INTO v_open_tasks, v_done_tasks
    FROM workflow.task t
    JOIN workflow.plan p ON p.id = t.plan_id
   WHERE p.startup_id = target_startup_id;

  SELECT COALESCE(jsonb_agg(sub ORDER BY sub.due_at NULLS LAST), '[]'::jsonb)
    INTO v_task_highlights
    FROM (
      SELECT t.title, t.state, t.due_at
        FROM workflow.task t
        JOIN workflow.plan p ON p.id = t.plan_id
       WHERE p.startup_id = target_startup_id
         AND t.state <> 'CANCELLED'
       ORDER BY (t.state IN ('OPEN', 'DOING')) DESC, t.due_at ASC NULLS LAST, t.created_at DESC
       LIMIT 5
    ) sub;

  SELECT count(*) FILTER (WHERE d.state IN ('REQUESTED', 'SENT', 'REVIEWING', 'CORRECTION', 'REJECTED'))::int,
         count(*) FILTER (WHERE d.state = 'APPROVED')::int
    INTO v_pending_docs, v_approved_docs
    FROM workflow.document_request d
   WHERE d.startup_id = target_startup_id
     AND d.state <> 'UNLINKED';

  SELECT COALESCE(jsonb_agg(sub), '[]'::jsonb)
    INTO v_doc_items
    FROM (
      SELECT d.title,
             d.state,
             CASE
               WHEN d.due_at IS NOT NULL AND d.due_at < now() AND d.state <> 'APPROVED' THEN 'VENCIDO'
               WHEN d.due_at IS NOT NULL AND d.due_at < now() + interval '7 days' AND d.state <> 'APPROVED' THEN 'PROXIMO_VENCIMENTO'
               ELSE 'EM_DIA'
             END AS validity_status
        FROM workflow.document_request d
       WHERE d.startup_id = target_startup_id
         AND d.state <> 'UNLINKED'
       ORDER BY (d.state <> 'APPROVED') DESC, d.due_at ASC NULLS LAST, d.created_at DESC
       LIMIT 6
    ) sub;

  SELECT COALESCE(jsonb_agg(sub), '[]'::jsonb)
    INTO v_meetings
    FROM (
      SELECT m.title, m.starts_at
        FROM workflow.meeting m
        JOIN workflow.plan p ON p.id = m.plan_id
       WHERE p.startup_id = target_startup_id
         AND m.state = 'SCHEDULED'
         AND m.starts_at >= now() - interval '1 day'
       ORDER BY m.starts_at ASC
       LIMIT 5
    ) sub;

  RETURN jsonb_build_object(
    'company', jsonb_build_object(
      'name', v_startup.name,
      'sector', v_startup.sector,
      'city', v_startup.city,
      'stage', v_stage
    ),
    'disec_score', CASE
      WHEN v_disec.result IS NULL THEN NULL
      ELSE jsonb_build_object(
        'overall', round(((v_disec.result->>'final')::numeric / 20.0), 2),
        'score_100', round((v_disec.result->>'final')::numeric, 1),
        'track', COALESCE(v_disec.result->>'route', v_disec.result->>'status'),
        'pillars', jsonb_build_object(
          'maturity', COALESCE((v_disec.result->'notes'->>'maturity')::numeric, 0),
          'alignment', COALESCE((v_disec.result->'notes'->>'alignment')::numeric, 0),
          'readiness', COALESCE((v_disec.result->'notes'->>'readiness')::numeric, 0)
        ),
        'published_at', v_disec.published_at,
        'recommendation', v_disec.result->>'explanation'
      )
    END,
    'sector_benchmark', jsonb_build_object(
      'sector', v_startup.sector,
      'sector_avg_score', COALESCE(v_sector_avg, COALESCE(v_ecosystem_avg, 0)),
      'ecosystem_avg_score', COALESCE(v_ecosystem_avg, 0),
      'sample_size', COALESCE(v_sample_size, 0)
    ),
    'action_plan', jsonb_build_object(
      'active_plans', v_active_plans,
      'open_tasks', v_open_tasks,
      'done_tasks', v_done_tasks,
      'highlights', v_task_highlights
    ),
    'documents', jsonb_build_object(
      'pending_count', v_pending_docs,
      'approved_count', v_approved_docs,
      'items', v_doc_items
    ),
    'meetings', v_meetings
  );
END;
$$;

REVOKE ALL ON FUNCTION analytics.public_client_portal_snapshot(uuid) FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'app_api') THEN
    GRANT EXECUTE ON FUNCTION analytics.public_client_portal_snapshot(uuid) TO app_api;
  END IF;
END $$;
