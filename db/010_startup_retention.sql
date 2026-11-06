SET search_path=adtis,pg_catalog;
ALTER TABLE startup ADD COLUMN deleted_at timestamptz;
ALTER TABLE startup ADD COLUMN deleted_by text REFERENCES app_user;
ALTER TABLE startup ADD COLUMN last_vault_at timestamptz;
ALTER TABLE startup ADD CONSTRAINT deleted_requires_archive CHECK(deleted_at IS NULL OR archived_at IS NOT NULL);
ALTER TABLE startup_legal_identity DROP CONSTRAINT legal_document_unique;
ALTER TABLE startup_legal_identity ADD COLUMN reserved boolean NOT NULL DEFAULT true;
CREATE UNIQUE INDEX legal_document_reserved_unique ON startup_legal_identity(document_type,document_value) WHERE reserved;

CREATE FUNCTION startup_in_vault(s startup) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT CASE WHEN s.deleted_at IS NOT NULL THEN s.deleted_at+interval '15 days'<=now()
 ELSE s.archived_at IS NOT NULL AND s.archived_at+interval '30 days'<=now() END
$$;
CREATE FUNCTION startup_storage_state(s startup) RETURNS text LANGUAGE sql STABLE AS $$
 SELECT CASE WHEN startup_in_vault(s) THEN 'VAULT' WHEN s.deleted_at IS NOT NULL THEN 'TRASH'
 WHEN s.archived_at IS NOT NULL THEN 'ARCHIVED' ELSE 'ACTIVE' END
$$;
CREATE FUNCTION startup_vault_date(s startup) RETURNS timestamptz LANGUAGE sql STABLE AS $$
 SELECT greatest(s.last_vault_at,CASE WHEN startup_in_vault(s) THEN coalesce(s.deleted_at+interval '15 days',s.archived_at+interval '30 days') END)
$$;
CREATE FUNCTION protect_startup_retention() RETURNS trigger LANGUAGE plpgsql SET search_path=adtis,pg_catalog AS $$
BEGIN
 IF startup_in_vault(OLD) THEN NEW.last_vault_at:=greatest(OLD.last_vault_at,coalesce(OLD.deleted_at+interval '15 days',OLD.archived_at+interval '30 days')); END IF;
 IF current_user='app_api' THEN
  IF OLD.deleted_at IS NOT NULL AND startup_in_vault(OLD) AND (NEW.deleted_at IS DISTINCT FROM OLD.deleted_at OR NEW.archived_at IS DISTINCT FROM OLD.archived_at) THEN
   RAISE EXCEPTION 'Deleted vault record is read-only' USING ERRCODE='23514';
  END IF;
  IF OLD.archived_at IS NOT NULL AND NEW.archived_at IS NOT NULL AND NEW.archived_at<>OLD.archived_at THEN RAISE EXCEPTION 'Archive deadline cannot be extended' USING ERRCODE='23514'; END IF;
  IF OLD.deleted_at IS NOT NULL AND NEW.deleted_at IS NOT NULL AND NEW.deleted_at<>OLD.deleted_at THEN RAISE EXCEPTION 'Trash deadline cannot be extended' USING ERRCODE='23514'; END IF;
  IF OLD.archived_at IS NULL AND NEW.archived_at IS NOT NULL AND NEW.archived_at<>now() THEN RAISE EXCEPTION 'Archive uses database clock' USING ERRCODE='23514'; END IF;
  IF OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL AND NEW.deleted_at<>now() THEN RAISE EXCEPTION 'Trash uses database clock' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER protect_startup_retention BEFORE UPDATE OF archived_at,deleted_at ON startup FOR EACH ROW EXECUTE FUNCTION protect_startup_retention();
-- Bounded definer functions maintain reservation flags. No DDL or delete privilege is given to the API.
CREATE POLICY retention_owner_startup_read ON startup FOR SELECT TO app_migrator USING(true);
CREATE POLICY retention_owner_identity_read ON startup_legal_identity FOR SELECT TO app_migrator USING(true);
CREATE POLICY retention_owner_identity_update ON startup_legal_identity FOR UPDATE TO app_migrator USING(true) WITH CHECK(true);
CREATE FUNCTION reserve_legal_identity() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=adtis,pg_catalog AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('identity:'||NEW.document_type||':'||NEW.document_value));
 UPDATE startup_legal_identity li SET reserved=false FROM startup s
 WHERE s.id=li.startup_id AND li.document_type=NEW.document_type AND li.document_value=NEW.document_value AND li.reserved AND startup_in_vault(s);
 SELECT NOT startup_in_vault(s) INTO NEW.reserved FROM startup s WHERE s.id=NEW.startup_id;
 RETURN NEW;
END $$;
CREATE TRIGGER reserve_legal_identity BEFORE INSERT ON startup_legal_identity FOR EACH ROW EXECUTE FUNCTION reserve_legal_identity();
CREATE FUNCTION sync_legal_reservation() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=adtis,pg_catalog AS $$
DECLARE li startup_legal_identity;
BEGIN
 SELECT * INTO li FROM startup_legal_identity WHERE startup_id=NEW.id;
 IF FOUND THEN
  PERFORM pg_advisory_xact_lock(hashtext('identity:'||li.document_type||':'||li.document_value));
  UPDATE startup_legal_identity SET reserved=NOT startup_in_vault(NEW) WHERE startup_id=NEW.id;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER sync_legal_reservation AFTER UPDATE OF archived_at,deleted_at ON startup FOR EACH ROW EXECUTE FUNCTION sync_legal_reservation();
UPDATE startup_legal_identity li SET reserved=false FROM startup s WHERE s.id=li.startup_id AND startup_in_vault(s);
-- Archived and deleted content is inaccessible to non-admin profiles, even by related IDs.
DROP POLICY analysis_read ON analysis;
CREATE POLICY analysis_read ON analysis FOR SELECT USING(actor_role()='ADMIN' OR (actor_role()='ANALISTA' AND EXISTS(SELECT 1 FROM startup s WHERE s.id=startup_id AND s.archived_at IS NULL)));
DROP POLICY score_read ON score;
CREATE POLICY score_read ON score FOR SELECT USING(actor_role()='ADMIN' OR (actor_role()='ANALISTA' AND EXISTS(SELECT 1 FROM analysis a JOIN startup s ON s.id=a.startup_id WHERE a.id=analysis_id AND s.archived_at IS NULL)));
DROP POLICY flag_read ON red_flag;
CREATE POLICY flag_read ON red_flag FOR SELECT USING(actor_role()='ADMIN' OR (actor_role()='ANALISTA' AND EXISTS(SELECT 1 FROM analysis a JOIN startup s ON s.id=a.startup_id WHERE a.id=analysis_id AND s.archived_at IS NULL)));
DROP POLICY comment_read ON analysis_comment;
CREATE POLICY comment_read ON analysis_comment FOR SELECT USING(actor_role()='ADMIN' OR (actor_role()='ANALISTA' AND EXISTS(SELECT 1 FROM analysis a JOIN startup s ON s.id=a.startup_id WHERE a.id=analysis_id AND s.archived_at IS NULL)));
DROP POLICY legal_identity_read ON startup_legal_identity;
CREATE POLICY legal_identity_read ON startup_legal_identity FOR SELECT USING(actor_role()='ADMIN' OR (actor_role()='ANALISTA' AND EXISTS(SELECT 1 FROM startup s WHERE s.id=startup_id AND s.archived_at IS NULL)));
DROP POLICY disec_evaluation_read ON disec_evaluation;
CREATE POLICY disec_evaluation_read ON disec_evaluation FOR SELECT USING(actor_role()='ADMIN' OR (actor_role()='ANALISTA' AND EXISTS(SELECT 1 FROM startup s WHERE s.id=startup_id AND s.archived_at IS NULL)));
GRANT UPDATE(deleted_at,deleted_by) ON startup TO app_api;
GRANT EXECUTE ON FUNCTION startup_in_vault(startup),startup_storage_state(startup),startup_vault_date(startup),protect_startup_retention(),reserve_legal_identity(),sync_legal_reservation() TO app_api;
INSERT INTO schema_migration(version) VALUES('010_startup_retention');
