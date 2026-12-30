-- Recibo de uma importação administrativa. A API não pode emitir recibos.
SET search_path=adtis,pg_catalog;
CREATE TABLE startup_import_receipt (
 startup_id uuid PRIMARY KEY REFERENCES startup(id) ON DELETE CASCADE,
 batch_id uuid NOT NULL,
 row_number integer NOT NULL CHECK(row_number>0),
 imported_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(batch_id,row_number)
);
REVOKE ALL ON startup_import_receipt FROM PUBLIC,app_api,app_auth,app_worker;

-- Só uma linha com recibo da própria empresa admite autoria automática.
ALTER TABLE startup_legal_identity
 ADD COLUMN import_reference uuid REFERENCES startup_import_receipt(startup_id),
 ALTER COLUMN created_by DROP NOT NULL,
 ADD CONSTRAINT identity_import_author CHECK (
 (created_by IS NOT NULL AND import_reference IS NULL) OR
 (created_by IS NULL AND import_reference IS NOT NULL AND import_reference=startup_id)),
 DROP CONSTRAINT legal_document_missing_only_for_form,
 ADD CONSTRAINT legal_document_missing_only_for_form CHECK (
 document_type IS NOT NULL OR profile->>'intakeOrigin'='Sistema Filho' OR import_reference IS NOT NULL);
ALTER TABLE startup_phase_protocol
 ADD COLUMN import_reference uuid REFERENCES startup_import_receipt(startup_id),
 ALTER COLUMN created_by DROP NOT NULL,
 ADD CONSTRAINT protocol_import_author CHECK (
 (created_by IS NOT NULL AND import_reference IS NULL) OR
 (created_by IS NULL AND import_reference IS NOT NULL AND import_reference=startup_id AND phase='CADASTRO' AND origin='AUTOMATIC'));
INSERT INTO schema_migration(version) VALUES('117_startup_import');
