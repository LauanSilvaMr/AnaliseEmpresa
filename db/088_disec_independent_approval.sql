SET search_path=pg_catalog;

-- Applies to every new approval, including calls that bypass the HTTP handler.
-- Existing immutable approvals remain historical records.
CREATE FUNCTION adtis.require_independent_disec_approval() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM adtis.disec_evaluation e
   WHERE e.id=NEW.evaluation_id AND e.evaluator=NEW.approved_by) THEN
  RAISE EXCEPTION 'SELF_APPROVAL_FORBIDDEN' USING ERRCODE='42501';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER disec_independent_approval BEFORE INSERT ON adtis.disec_approval
 FOR EACH ROW EXECUTE FUNCTION adtis.require_independent_disec_approval();
REVOKE ALL ON FUNCTION adtis.require_independent_disec_approval() FROM PUBLIC,app_api,app_auth,app_worker;
INSERT INTO adtis.schema_migration(version) VALUES('088_disec_independent_approval');
