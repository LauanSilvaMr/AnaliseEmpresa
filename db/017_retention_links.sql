SET search_path=pg_catalog;
CREATE TABLE workflow.legal_hold(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),startup_id uuid NOT NULL REFERENCES adtis.startup(id),reason_code text NOT NULL CHECK(reason_code IN ('LEGAL_ORDER','RETENTION_DUTY','INVESTIGATION')),active boolean NOT NULL DEFAULT true,created_by text NOT NULL REFERENCES adtis.app_user(id),created_at timestamptz NOT NULL DEFAULT now(),released_at timestamptz);
ALTER TABLE workflow.legal_hold ENABLE ROW LEVEL SECURITY;
ALTER TABLE workflow.legal_hold FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_only ON workflow.legal_hold TO app_migrator USING(true) WITH CHECK(true);
CREATE POLICY hold_read ON workflow.legal_hold FOR SELECT TO app_api USING(identity.can('retention.read',startup_id));
GRANT SELECT ON workflow.legal_hold TO app_api;
CREATE FUNCTION workflow.before_startup_purge() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM workflow.legal_hold WHERE startup_id=OLD.id AND active) THEN RAISE EXCEPTION 'LEGAL_HOLD' USING ERRCODE='23514',DETAIL='Retained by explicit legal obligation; no partial deletion committed.'; END IF;
 UPDATE identity.assignment SET revoked_at=coalesce(revoked_at,now()) WHERE startup_id=OLD.id;
 UPDATE identity.membership SET active=false WHERE startup_id=OLD.id;
 UPDATE identity.team SET active=false WHERE startup_id=OLD.id;
 UPDATE identity.access_token SET revoked_at=coalesce(revoked_at,now()) WHERE template->>'startupId'=OLD.id::text AND consumed_at IS NULL;
 UPDATE captacao.submission SET startup_reference=OLD.id,triage_state='UNLINKED' WHERE startup_id=OLD.id;
 UPDATE workflow.document_request SET state='UNLINKED' WHERE startup_id=OLD.id;
 UPDATE workflow.evaluation_revision SET state='UNLINKED' WHERE startup_id=OLD.id;
 UPDATE workflow.plan SET state='UNLINKED' WHERE startup_id=OLD.id;
 UPDATE identity.authorization_revision SET revision=revision+1 WHERE singleton;
 RETURN OLD;
END $$;
CREATE TRIGGER v2_before_startup_purge BEFORE DELETE ON adtis.startup FOR EACH ROW EXECUTE FUNCTION workflow.before_startup_purge();
-- Released holds are minimal history, not FKs that silently block authorized deletion.
ALTER TABLE workflow.legal_hold ALTER COLUMN startup_id DROP NOT NULL;
ALTER TABLE workflow.legal_hold DROP CONSTRAINT legal_hold_startup_id_fkey;
ALTER TABLE workflow.legal_hold ADD COLUMN startup_reference uuid;
UPDATE workflow.legal_hold SET startup_reference=startup_id;
ALTER TABLE workflow.legal_hold ADD CONSTRAINT legal_hold_startup_id_fkey FOREIGN KEY(startup_id) REFERENCES adtis.startup(id) ON DELETE SET NULL;
ALTER FUNCTION adtis.permanently_delete_startup(uuid,text,integer,uuid) RENAME TO permanently_delete_startup_v1;
CREATE FUNCTION adtis.permanently_delete_startup(target_id uuid,expected_name text,expected_revision integer,operation_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF (SELECT mode FROM identity.authorization_mode WHERE singleton)='ENFORCED_V2' THEN PERFORM identity.require_permission('retention.purge',target_id);
 ELSIF identity.actor() IS DISTINCT FROM 'lsnADMIN' THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 PERFORM adtis.permanently_delete_startup_v1(target_id,expected_name,expected_revision,operation_id);
END $$;
REVOKE ALL ON FUNCTION adtis.permanently_delete_startup_v1(uuid,text,integer,uuid) FROM PUBLIC,app_api,app_auth;
REVOKE ALL ON FUNCTION workflow.before_startup_purge() FROM PUBLIC,app_api,app_auth;
INSERT INTO adtis.schema_migration(version) VALUES('017_retention_links');
