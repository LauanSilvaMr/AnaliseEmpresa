SET search_path=adtis,pg_catalog;
GRANT UPDATE(profile) ON startup_legal_identity TO app_api;
CREATE POLICY legal_identity_profile_update ON startup_legal_identity FOR UPDATE USING(
 actor_role() IN ('ADMIN','ANALISTA') AND EXISTS(SELECT 1 FROM analysis a JOIN startup s ON s.id=a.startup_id WHERE s.id=startup_legal_identity.startup_id AND s.archived_at IS NULL AND a.assigned_to=actor_id() AND a.state='EM_TRIAGEM')
) WITH CHECK(actor_role() IN ('ADMIN','ANALISTA') AND EXISTS(SELECT 1 FROM analysis a JOIN startup s ON s.id=a.startup_id WHERE s.id=startup_legal_identity.startup_id AND s.archived_at IS NULL AND a.assigned_to=actor_id() AND a.state='EM_TRIAGEM'));
CREATE FUNCTION triage_registry_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=adtis,pg_catalog AS $$ DECLARE r jsonb; BEGIN
 IF current_user='app_api' AND OLD.state='EM_TRIAGEM' AND NEW.state='EM_AUDITORIA' THEN
  SELECT profile->'registry' INTO r FROM startup_legal_identity WHERE startup_id=NEW.startup_id;
  IF r->>'status' IN ('BAIXADA','INAPTA','SUSPENSA','NULA') THEN RAISE EXCEPTION 'Registry impediment must be resolved before audit' USING ERRCODE='23514'; END IF;
 END IF; RETURN NEW;
END $$;
CREATE TRIGGER triage_registry_before_audit BEFORE UPDATE ON analysis FOR EACH ROW EXECUTE FUNCTION triage_registry_guard();
REVOKE ALL ON FUNCTION triage_registry_guard() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION triage_registry_guard() TO app_api;
INSERT INTO schema_migration(version) VALUES('008_triage_automation');
