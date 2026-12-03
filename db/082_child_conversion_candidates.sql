SET search_path=pg_catalog;
-- Bounded institutional projection; runtime roles never read private capture tables directly.
CREATE FUNCTION captacao.child_conversion_candidates() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
  PERFORM identity.require_permission('captacao.read');
  RETURN coalesce((SELECT jsonb_agg(to_jsonb(candidate)) FROM (
    SELECT d.instance_id,d.person_id,d.stage,d.updated_at,d.identity_data,d.stages,d.resultado,
      o.interested,contact.contact_channel,o.state AS opportunity_state,
      CASE WHEN identity.can_startup('workflow.read',o.company_id) THEN o.company_id END AS company_id,
      o.revision AS opportunity_revision
    FROM captacao.child_diagnostic d
    LEFT JOIN captacao.child_opportunity o USING(instance_id,person_id)
    LEFT JOIN LATERAL (SELECT e.contact_channel FROM captacao.child_opportunity_event e
      WHERE e.instance_id=d.instance_id AND e.person_id=d.person_id AND e.contact_channel IS NOT NULL
      ORDER BY e.occurred_at DESC,e.id DESC LIMIT 1) contact ON true
    ORDER BY d.updated_at DESC,d.person_id LIMIT 100
  ) candidate),'[]'::jsonb);
END $$;
REVOKE ALL ON FUNCTION captacao.child_conversion_candidates() FROM PUBLIC,app_api,app_auth,app_worker;
GRANT EXECUTE ON FUNCTION captacao.child_conversion_candidates() TO app_api;
-- Extend the closed replay inventory and revalidate current rights and source linkage.
ALTER FUNCTION identity.cached_response(text,uuid) RENAME TO cached_response_081;
CREATE FUNCTION identity.cached_response(route_name text,key_value uuid) RETURNS SETOF adtis.idempotency_record
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE item adtis.idempotency_record; linked jsonb; sid uuid;
BEGIN
 IF route_name<>'POST /api/filho/convert-to-startup' THEN
  RETURN QUERY SELECT * FROM identity.cached_response_081(route_name,key_value); RETURN;
 END IF;
 PERFORM identity.require_permission('startup.analysis.create');
 PERFORM identity.require_permission('captacao.read');
 PERFORM identity.require_permission('captacao.assign');
 PERFORM identity.require_permission('captacao.decide');
 IF NOT identity.integrated_create() THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 SELECT * INTO item FROM adtis.idempotency_record WHERE actor_id=identity.actor() AND route=route_name AND key=key_value;
 IF NOT FOUND THEN RETURN; END IF;
 IF item.authorization_context IS DISTINCT FROM identity.snapshot()->'activeContext' THEN RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT' USING ERRCODE='23514'; END IF;
 sid:=(item.response->>'startupId')::uuid;
 PERFORM identity.require_permission('workflow.manage',sid);
 linked:=captacao.child_opportunity_view(item.response#>>'{source,instanceId}',(item.response#>>'{source,personId}')::uuid);
 IF linked IS NULL OR linked->>'companyId' IS DISTINCT FROM sid::text THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 RETURN NEXT item;
END $$;
REVOKE ALL ON FUNCTION identity.cached_response_081(text,uuid),identity.cached_response(text,uuid) FROM PUBLIC,app_api,app_auth,app_worker;
GRANT EXECUTE ON FUNCTION identity.cached_response(text,uuid) TO app_api;
INSERT INTO adtis.schema_migration(version) VALUES('082_child_conversion_candidates');
