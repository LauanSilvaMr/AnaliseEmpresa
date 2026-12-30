-- ADTIS V4 — Web Analytics Global (Agregações Periódicas em PostgreSQL)
-- Tabela agregada por minuto e função de consolidação incremental.

SET search_path = pg_catalog;

CREATE TABLE IF NOT EXISTS analytics.metrics_1m (
  bucket_start timestamptz NOT NULL,
  system text NOT NULL,
  total_events integer NOT NULL DEFAULT 0 CHECK (total_events >= 0),
  pageviews integer NOT NULL DEFAULT 0 CHECK (pageviews >= 0),
  api_errors integer NOT NULL DEFAULT 0 CHECK (api_errors >= 0),
  disec_events integer NOT NULL DEFAULT 0 CHECK (disec_events >= 0),
  company_movements integer NOT NULL DEFAULT 0 CHECK (company_movements >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (bucket_start, system)
);

CREATE INDEX IF NOT EXISTS idx_analytics_metrics_1m_bucket
  ON analytics.metrics_1m (bucket_start DESC);

CREATE OR REPLACE FUNCTION analytics.refresh_metrics_1m(
  since_ts timestamptz DEFAULT pg_catalog.now() - interval '24 hours'
)
RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, analytics
AS $$
DECLARE
  affected_rows integer := 0;
BEGIN
  INSERT INTO analytics.metrics_1m (
    bucket_start,
    system,
    total_events,
    pageviews,
    api_errors,
    disec_events,
    company_movements,
    updated_at
  )
  SELECT
    pg_catalog.date_trunc('minute', e.received_at) AS bucket_start,
    e.system,
    count(*)::integer AS total_events,
    count(*) FILTER (WHERE e.event_name = 'page_view')::integer AS pageviews,
    count(*) FILTER (
      WHERE e.event_name IN ('api_error', 'http_error', 'js_exception')
    )::integer AS api_errors,
    count(*) FILTER (
      WHERE e.event_name = 'disec_evaluation_updated'
    )::integer AS disec_events,
    count(*) FILTER (
      WHERE e.event_name IN ('company_movement_recorded', 'company_registration_submitted')
    )::integer AS company_movements,
    pg_catalog.now() AS updated_at
  FROM analytics.events e
  WHERE e.received_at >= since_ts
  GROUP BY 1, 2
  ON CONFLICT (bucket_start, system) DO UPDATE SET
    total_events = EXCLUDED.total_events,
    pageviews = EXCLUDED.pageviews,
    api_errors = EXCLUDED.api_errors,
    disec_events = EXCLUDED.disec_events,
    company_movements = EXCLUDED.company_movements,
    updated_at = EXCLUDED.updated_at;

  GET DIAGNOSTICS affected_rows = ROW_COUNT;
  RETURN affected_rows;
END;
$$;

ALTER TABLE analytics.metrics_1m ENABLE ROW LEVEL SECURITY;
ALTER TABLE analytics.metrics_1m FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS analytics_metrics_1m_app_policy ON analytics.metrics_1m;
CREATE POLICY analytics_metrics_1m_app_policy ON analytics.metrics_1m
  FOR ALL
  TO app_migrator, app_api, app_worker
  USING (true)
  WITH CHECK (true);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'app_api') THEN
    GRANT SELECT, INSERT, UPDATE ON analytics.metrics_1m TO app_api;
    GRANT EXECUTE ON FUNCTION analytics.refresh_metrics_1m(timestamptz) TO app_api;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'app_worker') THEN
    GRANT SELECT, INSERT, UPDATE ON analytics.metrics_1m TO app_worker;
    GRANT EXECUTE ON FUNCTION analytics.refresh_metrics_1m(timestamptz) TO app_worker;
  END IF;
END $$;
