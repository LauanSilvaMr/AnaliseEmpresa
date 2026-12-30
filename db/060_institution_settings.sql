SET search_path=pg_catalog;

CREATE TABLE workflow.institution_settings (
  revision integer PRIMARY KEY CHECK (revision > 0),
  display_name text NOT NULL CHECK (length(display_name) BETWEEN 2 AND 120),
  support_email text CHECK (length(support_email) <= 120 AND support_email ~ '^[A-Za-z0-9._+%-]+@[A-Za-z0-9.-]+\.[A-Za-z0-9-]+$'),
  changed_by text NOT NULL REFERENCES adtis.app_user(id),
  changed_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE workflow.institution_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE workflow.institution_settings FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_only ON workflow.institution_settings TO app_migrator USING (true) WITH CHECK (true);

CREATE FUNCTION workflow.institution_settings_view(target uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE current_settings workflow.institution_settings;
BEGIN
  IF target IS NULL THEN
    PERFORM identity.require_permission('environment.read');
  ELSIF NOT (identity.can('enterprise.profile.read',target) OR identity.can('enterprise.results.read',target) OR identity.can('enterprise.document.read',target)) THEN
    RETURN NULL;
  END IF;
  SELECT * INTO current_settings FROM workflow.institution_settings ORDER BY revision DESC LIMIT 1;
  RETURN jsonb_build_object('revision',coalesce(current_settings.revision,0),
    'name',current_settings.display_name,'supportEmail',current_settings.support_email);
END $$;

CREATE FUNCTION workflow.save_institution_settings(expected_revision integer, name_value text, email_value text, request uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE latest_revision integer;
BEGIN
  PERFORM identity.require_permission('superadmin.manage');
  PERFORM pg_advisory_xact_lock(hashtext('adtis:institution-settings'));
  SELECT coalesce(max(revision),0) INTO latest_revision FROM workflow.institution_settings;
  IF expected_revision IS DISTINCT FROM latest_revision THEN
    RAISE EXCEPTION 'STALE_REVISION' USING ERRCODE='23514';
  END IF;
  INSERT INTO workflow.institution_settings(revision,display_name,support_email,changed_by)
  VALUES (latest_revision+1,btrim(name_value),nullif(btrim(email_value),''),identity.actor());
  PERFORM identity.security_event('INSTITUTION_SETTINGS_UPDATED',(latest_revision+1)::text,request);
  RETURN jsonb_build_object('revision',latest_revision+1,'name',btrim(name_value),'supportEmail',nullif(btrim(email_value),''));
END $$;

REVOKE ALL ON FUNCTION workflow.institution_settings_view(uuid),workflow.save_institution_settings(integer,text,text,uuid) FROM PUBLIC,app_auth,app_worker;
GRANT EXECUTE ON FUNCTION workflow.institution_settings_view(uuid),workflow.save_institution_settings(integer,text,text,uuid) TO app_api;
INSERT INTO adtis.schema_migration(version) VALUES('060_institution_settings');
