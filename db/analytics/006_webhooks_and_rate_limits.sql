-- ADTIS V4 — Webhooks de saída assinados (HMAC-SHA256) e Rate Limit distribuído no PostgreSQL

SET search_path = pg_catalog;

CREATE TABLE IF NOT EXISTS analytics.outbound_webhooks (
  webhook_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 80),
  target_url text NOT NULL CHECK (char_length(trim(target_url)) BETWEEN 10 AND 500),
  events jsonb NOT NULL DEFAULT '["diagnostic_completed"]'::jsonb CHECK (jsonb_typeof(events) = 'array'),
  signing_secret text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS analytics.webhook_deliveries (
  delivery_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  webhook_id uuid NOT NULL REFERENCES analytics.outbound_webhooks(webhook_id) ON DELETE CASCADE,
  event_type text NOT NULL,
  status_code integer,
  success boolean NOT NULL DEFAULT false,
  error_message text NOT NULL DEFAULT '',
  payload_digest text NOT NULL,
  delivered_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_analytics_webhook_deliveries_time
  ON analytics.webhook_deliveries (delivered_at DESC);

CREATE TABLE IF NOT EXISTS analytics.distributed_rate_limits (
  bucket text NOT NULL,
  window_start timestamptz NOT NULL,
  hits integer NOT NULL DEFAULT 1,
  PRIMARY KEY (bucket, window_start)
);

CREATE OR REPLACE FUNCTION analytics.check_rate_limit(
  p_bucket text,
  p_max integer,
  p_window_seconds integer
) RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_epoch bigint;
  v_win timestamptz;
  v_hits integer;
BEGIN
  IF p_window_seconds <= 0 OR p_max <= 0 THEN
    RETURN false;
  END IF;
  v_epoch := (floor(extract(epoch FROM now()) / p_window_seconds) * p_window_seconds)::bigint;
  v_win := to_timestamp(v_epoch);
  INSERT INTO analytics.distributed_rate_limits(bucket, window_start, hits)
  VALUES (left(p_bucket, 160), v_win, 1)
  ON CONFLICT (bucket, window_start)
  DO UPDATE SET hits = analytics.distributed_rate_limits.hits + 1
  RETURNING hits INTO v_hits;

  DELETE FROM analytics.distributed_rate_limits
  WHERE window_start < now() - interval '1 hour';

  RETURN v_hits <= p_max;
END;
$$;

ALTER TABLE analytics.outbound_webhooks ENABLE ROW LEVEL SECURITY;
ALTER TABLE analytics.outbound_webhooks FORCE ROW LEVEL SECURITY;
CREATE POLICY analytics_outbound_webhooks_policy ON analytics.outbound_webhooks
  FOR ALL TO app_migrator, app_api, app_worker USING (true) WITH CHECK (true);

ALTER TABLE analytics.webhook_deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE analytics.webhook_deliveries FORCE ROW LEVEL SECURITY;
CREATE POLICY analytics_webhook_deliveries_policy ON analytics.webhook_deliveries
  FOR ALL TO app_migrator, app_api, app_worker USING (true) WITH CHECK (true);

ALTER TABLE analytics.distributed_rate_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE analytics.distributed_rate_limits FORCE ROW LEVEL SECURITY;
CREATE POLICY analytics_rate_limits_owner ON analytics.distributed_rate_limits
  FOR ALL TO app_migrator USING (true) WITH CHECK (true);

DO $$
BEGIN
  REVOKE ALL ON TABLE analytics.distributed_rate_limits FROM PUBLIC, app_api, app_auth, app_worker;
  REVOKE ALL ON FUNCTION analytics.check_rate_limit(text, integer, integer) FROM PUBLIC, app_auth;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'app_api') THEN
    GRANT SELECT, INSERT, UPDATE ON analytics.outbound_webhooks TO app_api;
    REVOKE DELETE, TRUNCATE ON analytics.outbound_webhooks FROM app_api;
    GRANT SELECT, INSERT ON analytics.webhook_deliveries TO app_api;
    REVOKE UPDATE, DELETE, TRUNCATE ON analytics.webhook_deliveries FROM app_api;
    GRANT EXECUTE ON FUNCTION analytics.check_rate_limit(text, integer, integer) TO app_api;
  END IF;
END $$;
