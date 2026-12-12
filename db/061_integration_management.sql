SET search_path=pg_catalog;

CREATE TABLE workflow.integration_settings (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0),
  cnpj boolean NOT NULL DEFAULT true,
  cep boolean NOT NULL DEFAULT true,
  search boolean NOT NULL DEFAULT true
);
ALTER TABLE workflow.integration_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE workflow.integration_settings FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_only ON workflow.integration_settings TO app_migrator USING (true) WITH CHECK (true);
INSERT INTO workflow.integration_settings DEFAULT VALUES;

CREATE TABLE identity.delivery_worker_status (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  provider text NOT NULL CHECK (provider IN ('resend','brevo','smtp')),
  checked_at timestamptz NOT NULL,
  accepted_at timestamptz,
  failed_at timestamptz
);
ALTER TABLE identity.delivery_worker_status ENABLE ROW LEVEL SECURITY;
ALTER TABLE identity.delivery_worker_status FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_only ON identity.delivery_worker_status TO app_migrator USING (true) WITH CHECK (true);

CREATE FUNCTION workflow.registry_integration_enabled(integration text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT CASE integration WHEN 'cnpj' THEN cnpj WHEN 'cep' THEN cep WHEN 'search' THEN search ELSE false END
  FROM workflow.integration_settings WHERE singleton;
$$;

CREATE FUNCTION workflow.integration_management_view() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE
  settings workflow.integration_settings;
  worker identity.delivery_worker_status;
  queue jsonb;
BEGIN
  PERFORM identity.require_permission('environment.read');
  SELECT * INTO STRICT settings FROM workflow.integration_settings WHERE singleton;
  SELECT * INTO worker FROM identity.delivery_worker_status WHERE singleton;
  SELECT jsonb_build_object(
    'pending',count(*) FILTER (WHERE s.attempts<8 AND coalesce(s.lease_until<=now(),true)),
    'sending',count(*) FILTER (WHERE s.lease_until>now()),
    'failed',count(*) FILTER (WHERE s.attempts>=8 AND coalesce(s.lease_until<=now(),true))
  ) INTO queue
  FROM identity.delivery_secret s
  JOIN identity.access_token t ON t.digest=s.digest
  LEFT JOIN identity.email_verification v ON v.access_digest=s.digest
  WHERE t.revoked_at IS NULL AND t.consumed_at IS NULL AND t.expires_at>now()
    AND (v.access_digest IS NULL OR (v.revoked_at IS NULL AND v.expires_at>now()));
  RETURN jsonb_build_object(
    'revision',settings.revision,
    'enabled',jsonb_build_object('cnpj',settings.cnpj,'cep',settings.cep,'search',settings.search),
    'delivery',queue || jsonb_build_object(
      'online',coalesce(worker.checked_at>=now()-interval '1 minute',false),
      'provider',worker.provider,'lastCheckAt',worker.checked_at,
      'lastAcceptedAt',worker.accepted_at,'lastFailureAt',worker.failed_at
    )
  );
END $$;

CREATE FUNCTION workflow.save_registry_integration(expected_revision integer, integration text, enabled boolean, request uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
  PERFORM identity.require_permission('superadmin.manage');
  IF integration IS NULL OR integration NOT IN ('cnpj','cep','search') OR enabled IS NULL THEN
    RAISE EXCEPTION 'INVALID_INTEGRATION' USING ERRCODE='22023';
  END IF;
  UPDATE workflow.integration_settings
  SET revision=revision+1,
    cnpj=CASE WHEN integration='cnpj' THEN enabled ELSE cnpj END,
    cep=CASE WHEN integration='cep' THEN enabled ELSE cep END,
    search=CASE WHEN integration='search' THEN enabled ELSE search END
  WHERE singleton AND revision=expected_revision;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'STALE_REVISION' USING ERRCODE='23514';
  END IF;
  PERFORM identity.security_event(
    CASE WHEN enabled THEN 'REGISTRY_INTEGRATION_ENABLED' ELSE 'REGISTRY_INTEGRATION_PAUSED' END,
    integration,request
  );
END $$;

CREATE FUNCTION identity.record_delivery_worker(provider_name text, outcome text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE reported_at timestamptz := clock_timestamp();
BEGIN
  IF outcome IS NULL OR outcome NOT IN ('idle','accepted','failed') THEN
    RAISE EXCEPTION 'INVALID_DELIVERY_STATUS' USING ERRCODE='22023';
  END IF;
  INSERT INTO identity.delivery_worker_status AS old(provider,checked_at,accepted_at,failed_at)
  VALUES (provider_name,reported_at,
    CASE WHEN outcome='accepted' THEN reported_at END,
    CASE WHEN outcome='failed' THEN reported_at END)
  ON CONFLICT(singleton) DO UPDATE SET
    provider=CASE WHEN excluded.checked_at>=old.checked_at THEN excluded.provider ELSE old.provider END,
    checked_at=greatest(excluded.checked_at,old.checked_at),
    accepted_at=greatest(excluded.accepted_at,old.accepted_at),
    failed_at=greatest(excluded.failed_at,old.failed_at);
END $$;

REVOKE ALL ON FUNCTION workflow.registry_integration_enabled(text),workflow.integration_management_view(),workflow.save_registry_integration(integer,text,boolean,uuid),identity.record_delivery_worker(text,text) FROM PUBLIC,app_api,app_auth,app_worker;
GRANT EXECUTE ON FUNCTION workflow.registry_integration_enabled(text),workflow.integration_management_view(),workflow.save_registry_integration(integer,text,boolean,uuid) TO app_api;
GRANT EXECUTE ON FUNCTION identity.record_delivery_worker(text,text) TO app_worker;
INSERT INTO adtis.schema_migration(version) VALUES('061_integration_management');
