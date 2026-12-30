SET search_path=pg_catalog;
-- Preserve earlier migration checksums and the existing closed replay inventory.
ALTER FUNCTION identity.cached_response(text,uuid) RENAME TO cached_response_044;
CREATE FUNCTION identity.cached_response(route_name text,key_value uuid)
RETURNS SETOF adtis.idempotency_record LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE item adtis.idempotency_record;parts text[];sid uuid;source_id uuid;
BEGIN
 parts:=regexp_match(route_name,'^POST /api/workflow/documents/([a-f0-9-]{36})/renew$');
 IF parts IS NULL THEN RETURN QUERY SELECT * FROM identity.cached_response_044(route_name,key_value);RETURN;END IF;
 PERFORM pg_advisory_xact_lock_shared(hashtext('adtis:authorization'));
 IF identity.actor() IS NULL THEN RAISE EXCEPTION 'SESSION_REQUIRED' USING ERRCODE='28000';END IF;
 SELECT * INTO item FROM adtis.idempotency_record WHERE actor_id=identity.actor() AND route=route_name AND key=key_value;
 IF NOT FOUND THEN RETURN;END IF;
 source_id:=parts[1]::uuid;
 SELECT d.startup_id INTO sid FROM workflow.document_request d JOIN adtis.startup s ON s.id=d.startup_id AND s.archived_at IS NULL WHERE d.id=source_id;
 IF sid IS NULL THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002';END IF;
 PERFORM identity.require_permission('document.read',sid);
 PERFORM identity.require_permission('document.request',sid);
 IF item.authorization_context IS DISTINCT FROM identity.snapshot()->'activeContext' THEN RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT' USING ERRCODE='23514';END IF;
 IF NOT EXISTS(SELECT 1 FROM workflow.document_request d WHERE d.id=(item.response->>'id')::uuid AND d.startup_id=sid AND d.previous_document_id=source_id) THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002';END IF;
 RETURN NEXT item;
END $$;
REVOKE ALL ON FUNCTION identity.cached_response_044(text,uuid),identity.cached_response(text,uuid) FROM PUBLIC,app_api,app_auth,app_worker;
GRANT EXECUTE ON FUNCTION identity.cached_response(text,uuid) TO app_api;
CREATE INDEX IF NOT EXISTS document_request_company_cursor_idx ON workflow.document_request(startup_id,created_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS document_request_company_state_cursor_idx ON workflow.document_request(startup_id,state,created_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS attachment_clean_document_history_idx ON captacao.attachment(document_request_id,created_at DESC,id) WHERE state='CLEAN' AND document_request_id IS NOT NULL;
INSERT INTO adtis.schema_migration(version) VALUES('045_document_replay_indexes');
