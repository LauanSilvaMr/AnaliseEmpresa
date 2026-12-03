-- ADTIS V4 — Motor de Automação Hora a Hora (Scheduled Jobs + Trilha Imutável de Execuções)

SET search_path = pg_catalog;

CREATE TABLE IF NOT EXISTS analytics.scheduled_jobs (
  job_key text PRIMARY KEY CHECK (job_key ~ '^[a-z0-9_]{3,64}$'),
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 3 AND 120),
  description text NOT NULL DEFAULT '',
  interval_minutes integer NOT NULL DEFAULT 60
    CHECK (interval_minutes BETWEEN 5 AND 10080),
  enabled boolean NOT NULL DEFAULT true,
  last_status text NOT NULL DEFAULT 'IDLE'
    CHECK (last_status IN ('IDLE', 'RUNNING', 'SUCCESS', 'FAILED')),
  last_run_at timestamptz,
  next_run_at timestamptz NOT NULL DEFAULT now() + interval '1 hour',
  last_summary text NOT NULL DEFAULT '',
  last_duration_ms integer,
  updated_by text NOT NULL DEFAULT 'system',
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO analytics.scheduled_jobs (
  job_key,
  name,
  description,
  interval_minutes,
  enabled,
  last_status,
  next_run_at
)
VALUES
  (
    'hourly_sla_scan',
    'Varredura Horária de Gargalos (SLA)',
    'Verifica startups paradas além de 7 dias em triagem/DISEC/revisão, atualiza indicadores SLA e notifica webhooks.',
    60,
    true,
    'IDLE',
    now() + interval '1 hour'
  ),
  (
    'hourly_rollup_refresh',
    'Atualização Horária de Rollups Analíticos',
    'Executa analytics.refresh_metrics_1m() no PostgreSQL 16 mantendo painéis e séries temporais prontos para leitura instantânea.',
    60,
    true,
    'IDLE',
    now() + interval '1 hour'
  ),
  (
    'hourly_abandonment_check',
    'Detecção Horária de Abandonos (Sistema Filho)',
    'Identifica diagnósticos incompletos sem avanço recente e consolida alertas operacionais deduplicados.',
    60,
    true,
    'IDLE',
    now() + interval '1 hour'
  ),
  (
    'hourly_webhook_health',
    'Consolidação Horária de Webhooks & Entregas',
    'Apura taxa de sucesso/erro dos disparos HMAC e fila de entregas transacionais das últimas 24 horas.',
    60,
    true,
    'IDLE',
    now() + interval '1 hour'
  ),
  (
    'daily_health_digest',
    'Resumo Executivo Diário do Ecossistema',
    'Consolida métricas totais de eventos, alertas, aprovações Maker-Checker pendentes e templates ativos.',
    1440,
    true,
    'IDLE',
    now() + interval '24 hours'
  )
ON CONFLICT (job_key) DO NOTHING;

CREATE TABLE IF NOT EXISTS analytics.job_runs (
  run_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_key text NOT NULL REFERENCES analytics.scheduled_jobs(job_key),
  trigger_mode text NOT NULL CHECK (trigger_mode IN ('SCHEDULED', 'MANUAL')),
  status text NOT NULL CHECK (status IN ('SUCCESS', 'FAILED')),
  duration_ms integer NOT NULL DEFAULT 0,
  summary text NOT NULL DEFAULT '',
  metrics jsonb NOT NULL DEFAULT '{}'::jsonb,
  triggered_by text NOT NULL DEFAULT 'scheduler',
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_analytics_job_runs_recent
  ON analytics.job_runs (job_key, started_at DESC);

ALTER TABLE analytics.scheduled_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE analytics.scheduled_jobs FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS analytics_scheduled_jobs_policy ON analytics.scheduled_jobs;
CREATE POLICY analytics_scheduled_jobs_policy ON analytics.scheduled_jobs
  FOR ALL TO app_migrator, app_api, app_worker USING (true) WITH CHECK (true);

ALTER TABLE analytics.job_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE analytics.job_runs FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS analytics_job_runs_policy ON analytics.job_runs;
CREATE POLICY analytics_job_runs_policy ON analytics.job_runs
  FOR ALL TO app_migrator, app_api, app_worker USING (true) WITH CHECK (true);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'app_api') THEN
    GRANT SELECT, INSERT, UPDATE ON analytics.scheduled_jobs TO app_api;
    GRANT SELECT, INSERT ON analytics.job_runs TO app_api;
    REVOKE DELETE, TRUNCATE ON analytics.scheduled_jobs FROM app_api;
    REVOKE UPDATE, DELETE, TRUNCATE ON analytics.job_runs FROM app_api;
  END IF;
END $$;
