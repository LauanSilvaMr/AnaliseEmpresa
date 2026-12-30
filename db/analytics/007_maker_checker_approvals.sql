-- ADTIS V4 — Dupla aprovação (Maker-Checker) para ações administrativas críticas

SET search_path = pg_catalog;

CREATE TABLE IF NOT EXISTS analytics.approval_requests (
  request_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  action_type text NOT NULL CHECK (char_length(trim(action_type)) BETWEEN 3 AND 80),
  resource_ref text NOT NULL CHECK (char_length(trim(resource_ref)) BETWEEN 1 AND 200),
  reason text NOT NULL DEFAULT '',
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
  requested_by text NOT NULL,
  decided_by text,
  decision_note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz,
  CHECK (decided_by IS NULL OR lower(decided_by) <> lower(requested_by))
);

CREATE INDEX IF NOT EXISTS idx_analytics_approval_requests_status
  ON analytics.approval_requests (status, created_at DESC);

ALTER TABLE analytics.approval_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE analytics.approval_requests FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS analytics_approval_requests_policy ON analytics.approval_requests;
CREATE POLICY analytics_approval_requests_policy ON analytics.approval_requests
  FOR ALL TO app_migrator, app_api, app_worker USING (true) WITH CHECK (true);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'app_api') THEN
    GRANT SELECT, INSERT, UPDATE ON analytics.approval_requests TO app_api;
    REVOKE DELETE, TRUNCATE ON analytics.approval_requests FROM app_api;
  END IF;
END $$;
