SET search_path=pg_catalog;
ALTER TABLE workflow.document_request ADD COLUMN valid_until date CHECK (valid_until IS NULL OR (valid_until >= DATE '0001-01-01' AND valid_until <= DATE '9999-12-31'));
-- The existing transition enforces authorization, revision, archived company and audit.
CREATE FUNCTION workflow.approve_document_validity(tid uuid,expected_revision integer,reason text,validity date,request uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE result jsonb;
BEGIN
 IF validity IS NOT NULL AND validity < (now() AT TIME ZONE 'America/Fortaleza')::date THEN RAISE EXCEPTION 'DOCUMENT_ALREADY_EXPIRED' USING ERRCODE='22023'; END IF;
 result:=workflow.transition('document',tid,'APPROVED',expected_revision,reason,request);
 UPDATE workflow.document_request SET valid_until=validity WHERE id=tid;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION workflow.approve_document_validity(uuid,integer,text,date,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION workflow.approve_document_validity(uuid,integer,text,date,uuid) TO app_api;
INSERT INTO adtis.schema_migration(version) VALUES('042_document_validity');
