SET search_path=adtis,pg_catalog;
ALTER TABLE app_user ADD COLUMN active boolean NOT NULL DEFAULT true;
UPDATE app_user SET active=false WHERE role<>'ADMIN';
ALTER TABLE startup ADD COLUMN archived_at timestamptz;
ALTER TABLE startup ADD COLUMN archived_by text REFERENCES app_user(id);
ALTER TABLE startup ADD COLUMN archive_reason text;
ALTER TABLE startup ADD COLUMN archive_revision integer NOT NULL DEFAULT 0 CHECK(archive_revision>=0);
CREATE OR REPLACE FUNCTION actor_role() RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=adtis,pg_catalog AS $$ SELECT role FROM app_user WHERE id=actor_id() AND active $$;
CREATE OR REPLACE FUNCTION can_edit(a analysis) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT coalesce(actor_role() IN ('ADMIN','ANALISTA') AND a.assigned_to=actor_id() AND a.state IN ('EM_TRIAGEM','EM_AUDITORIA') AND EXISTS(SELECT 1 FROM startup s WHERE s.id=a.startup_id AND s.archived_at IS NULL),false) $$;
DROP POLICY startup_read ON startup;
CREATE POLICY startup_read ON startup FOR SELECT USING(actor_role()='ADMIN' OR (archived_at IS NULL AND (actor_role()='ANALISTA' OR (actor_role()='USUARIO' AND payload->>'state'='PUBLICADA'))));
CREATE POLICY startup_archive ON startup FOR UPDATE USING(actor_role()='ADMIN') WITH CHECK(actor_role()='ADMIN');
GRANT UPDATE(archived_at,archived_by,archive_reason,archive_revision) ON startup TO app_api;
CREATE FUNCTION prevent_archived_analysis_update() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF EXISTS(SELECT 1 FROM startup WHERE id=NEW.startup_id AND archived_at IS NOT NULL) THEN RAISE EXCEPTION 'Archived startup is read-only' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER archived_analysis_guard BEFORE INSERT OR UPDATE ON analysis FOR EACH ROW EXECUTE FUNCTION prevent_archived_analysis_update();
CREATE FUNCTION prevent_archived_comment() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF EXISTS(SELECT 1 FROM analysis a JOIN startup s ON s.id=a.startup_id WHERE a.id=NEW.analysis_id AND s.archived_at IS NOT NULL) THEN RAISE EXCEPTION 'Archived startup is read-only' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER archived_comment_guard BEFORE INSERT ON analysis_comment FOR EACH ROW EXECUTE FUNCTION prevent_archived_comment();
INSERT INTO schema_migration(version) VALUES ('003_admin_archive');
