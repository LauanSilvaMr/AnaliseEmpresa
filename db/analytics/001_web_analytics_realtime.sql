-- ADTIS V4 — Web Analytics Global (Tempo Real: PostgreSQL LISTEN/NOTIFY + Armazenamento Durável)
-- Schema dedicado `analytics`, isolado dos schemas de negócio.

SET search_path = pg_catalog;

CREATE SCHEMA IF NOT EXISTS analytics;

CREATE TABLE IF NOT EXISTS analytics.schema_migrations (
  version text PRIMARY KEY,
  checksum text NOT NULL,
  applied_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS analytics.events (
  event_id text PRIMARY KEY,
  seq bigserial NOT NULL,
  event_name text NOT NULL,
  schema_version text NOT NULL DEFAULT '1.0',
  occurred_at timestamptz NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  system text NOT NULL,
  service text NOT NULL,
  environment text NOT NULL,
  session_id text NOT NULL,
  user_id text,
  user_role_segment text NOT NULL DEFAULT 'anonymous',
  company_id text,
  page_id text NOT NULL DEFAULT '/',
  trace_id text NOT NULL,
  origin text NOT NULL DEFAULT 'real_telemetry',
  properties jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_analytics_events_received_at
  ON analytics.events (received_at DESC);

CREATE INDEX IF NOT EXISTS idx_analytics_events_system_received
  ON analytics.events (system, received_at DESC);

CREATE INDEX IF NOT EXISTS idx_analytics_events_seq
  ON analytics.events (seq DESC);

CREATE TABLE IF NOT EXISTS analytics.audit_logs (
  audit_id text PRIMARY KEY,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  actor_email text NOT NULL,
  actor_role text NOT NULL DEFAULT 'super_admin',
  action text NOT NULL,
  resource text NOT NULL,
  result text NOT NULL DEFAULT 'sucesso',
  trace_id text NOT NULL,
  sanitized_detail text NOT NULL DEFAULT '',
  details jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_analytics_audit_occurred_at
  ON analytics.audit_logs (occurred_at DESC);

CREATE OR REPLACE FUNCTION analytics.notify_event_inserted()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  PERFORM pg_catalog.pg_notify(
    'adtis_analytics_events',
    pg_catalog.json_build_object(
      'seq', NEW.seq,
      'event_id', NEW.event_id,
      'event_name', NEW.event_name,
      'system', NEW.system
    )::text
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_analytics_notify_event_inserted ON analytics.events;
CREATE TRIGGER trg_analytics_notify_event_inserted
  AFTER INSERT ON analytics.events
  FOR EACH ROW
  EXECUTE FUNCTION analytics.notify_event_inserted();

ALTER TABLE analytics.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE analytics.events FORCE ROW LEVEL SECURITY;

ALTER TABLE analytics.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE analytics.audit_logs FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS analytics_events_app_policy ON analytics.events;
CREATE POLICY analytics_events_app_policy ON analytics.events
  FOR ALL
  TO app_migrator, app_api, app_worker
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS analytics_audit_app_policy ON analytics.audit_logs;
CREATE POLICY analytics_audit_app_policy ON analytics.audit_logs
  FOR ALL
  TO app_migrator, app_api, app_worker
  USING (true)
  WITH CHECK (true);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'app_api') THEN
    GRANT USAGE ON SCHEMA analytics TO app_api;
    GRANT SELECT, INSERT ON analytics.events, analytics.audit_logs TO app_api;
    GRANT USAGE, SELECT ON SEQUENCE analytics.events_seq_seq TO app_api;
    REVOKE UPDATE, DELETE, TRUNCATE ON analytics.events, analytics.audit_logs FROM app_api;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'app_worker') THEN
    GRANT USAGE ON SCHEMA analytics TO app_worker;
    GRANT SELECT, INSERT ON analytics.events, analytics.audit_logs TO app_worker;
    GRANT USAGE, SELECT ON SEQUENCE analytics.events_seq_seq TO app_worker;
  END IF;
END $$;
