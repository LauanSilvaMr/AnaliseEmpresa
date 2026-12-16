-- ADTIS V4 — Alertas do Sistema Filho incorporados do adtis-pai/adtis-filho
-- Armazenamento durável, deduplicado, auditável e com notificação LISTEN/NOTIFY.

SET search_path = pg_catalog;

CREATE TABLE IF NOT EXISTS analytics.child_alerts (
  alert_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  alert_type text NOT NULL CHECK (
    alert_type IN ('DIAGNOSTICO_CONCLUIDO', 'SOLICITACAO_CONTATO', 'ABANDONO_DETECTADO')
  ),
  dedup_key text NOT NULL UNIQUE,
  instance_id text NOT NULL,
  person_id text,
  organization_name text,
  contact_channel text,
  external_level text,
  priority text NOT NULL DEFAULT 'media' CHECK (priority IN ('baixa', 'media', 'alta', 'critica')),
  status text NOT NULL DEFAULT 'NOVO' CHECK (status IN ('NOVO', 'LIDO', 'EM_ATENDIMENTO', 'RESOLVIDO')),
  owner_id text,
  notes text NOT NULL DEFAULT '',
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  resolved_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_analytics_child_alerts_status_created
  ON analytics.child_alerts (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_analytics_child_alerts_type_created
  ON analytics.child_alerts (alert_type, created_at DESC);

CREATE OR REPLACE FUNCTION analytics.notify_child_alert_changed()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  PERFORM pg_catalog.pg_notify(
    'adtis_analytics_events',
    pg_catalog.json_build_object(
      'kind', 'child_alert',
      'alert_id', NEW.alert_id,
      'alert_type', NEW.alert_type,
      'status', NEW.status,
      'instance_id', NEW.instance_id
    )::text
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_analytics_notify_child_alert ON analytics.child_alerts;
CREATE TRIGGER trg_analytics_notify_child_alert
  AFTER INSERT OR UPDATE ON analytics.child_alerts
  FOR EACH ROW
  EXECUTE FUNCTION analytics.notify_child_alert_changed();

ALTER TABLE analytics.child_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE analytics.child_alerts FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS analytics_child_alerts_app_policy ON analytics.child_alerts;
CREATE POLICY analytics_child_alerts_app_policy ON analytics.child_alerts
  FOR ALL
  TO app_migrator, app_api, app_worker
  USING (true)
  WITH CHECK (true);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'app_api') THEN
    GRANT SELECT, INSERT, UPDATE ON analytics.child_alerts TO app_api;
    REVOKE DELETE, TRUNCATE ON analytics.child_alerts FROM app_api;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'app_worker') THEN
    GRANT SELECT, INSERT, UPDATE ON analytics.child_alerts TO app_worker;
  END IF;
END $$;
