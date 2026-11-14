SET search_path=pg_catalog;

-- Exposes the existing immutable security trail through a bounded, authorized
-- read model. Sensitive verifiers and delivery secrets are never selected.
CREATE FUNCTION identity.security_history(
  max_rows integer DEFAULT 100,
  action_filter text DEFAULT NULL,
  target_filter text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path=pg_catalog,pg_temp AS $$
BEGIN
  PERFORM identity.require_permission('audit.read');
  IF max_rows IS NULL OR max_rows NOT BETWEEN 1 AND 200
     OR length(coalesce(action_filter,'')) > 100
     OR length(coalesce(target_filter,'')) > 200
  THEN
    RAISE EXCEPTION 'INVALID_AUDIT_FILTER' USING ERRCODE='22023';
  END IF;

  RETURN coalesce((
    SELECT jsonb_agg(to_jsonb(event_row) ORDER BY event_row.created_at DESC,event_row.id DESC)
    FROM (
      SELECT event.id,event.actor_id,event.action,event.target,event.request_id,event.created_at,
        actor.name AS actor_name,'SECURITY'::text AS source
      FROM identity.security_event event
      LEFT JOIN adtis.app_user actor ON actor.id=event.actor_id
      WHERE (action_filter IS NULL OR action_filter='' OR event.action=action_filter)
        AND (target_filter IS NULL OR target_filter='' OR event.target=target_filter)
      ORDER BY event.created_at DESC,event.id DESC
      LIMIT max_rows
    ) event_row
  ),'[]'::jsonb);
END $$;

REVOKE ALL ON FUNCTION identity.security_history(integer,text,text) FROM PUBLIC,app_api,app_auth;
REVOKE ALL ON ALL TABLES IN SCHEMA identity FROM PUBLIC,app_api,app_auth;

INSERT INTO adtis.schema_migration(version) VALUES('033_security_history');
