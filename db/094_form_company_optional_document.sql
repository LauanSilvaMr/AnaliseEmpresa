SET search_path=adtis,pg_catalog;
-- Empresas encaminhadas pelo formulário (Sistema Filho) entram sem CPF e com CNPJ opcional. O registro de
-- identidade continua existindo (guarda origem, contatos e triagem), mas o documento pode ficar vazio até a
-- equipe informar o CNPJ na triagem. Aditiva: não altera nem apaga registros existentes.
ALTER TABLE startup_legal_identity ALTER COLUMN document_type DROP NOT NULL;
ALTER TABLE startup_legal_identity ALTER COLUMN document_value DROP NOT NULL;
-- Tipo e número andam juntos; sem documento só é aceito para empresas vindas do formulário.
ALTER TABLE startup_legal_identity ADD CONSTRAINT legal_document_pair
 CHECK ((document_type IS NULL)=(document_value IS NULL));
ALTER TABLE startup_legal_identity ADD CONSTRAINT legal_document_missing_only_for_form
 CHECK (document_type IS NOT NULL OR profile->>'intakeOrigin'='Sistema Filho');
-- O documento informado depois não muda mais: uma vez preenchido, é imutável.
CREATE FUNCTION legal_document_immutable() RETURNS trigger LANGUAGE plpgsql SET search_path=adtis,pg_catalog AS $$
BEGIN
 IF OLD.document_type IS NOT NULL AND (NEW.document_type IS DISTINCT FROM OLD.document_type OR NEW.document_value IS DISTINCT FROM OLD.document_value) THEN
  RAISE EXCEPTION 'LEGAL_DOCUMENT_IMMUTABLE' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER legal_document_immutable BEFORE UPDATE OF document_type,document_value ON startup_legal_identity
 FOR EACH ROW EXECUTE FUNCTION legal_document_immutable();
-- A auditoria continua exigindo documento válido (antes bastava existir o registro).
CREATE OR REPLACE FUNCTION require_identity_before_audit() RETURNS trigger LANGUAGE plpgsql SET search_path=adtis,pg_catalog AS $$ BEGIN
 IF current_user='app_api' AND OLD.state='EM_TRIAGEM' AND NEW.state='EM_AUDITORIA' AND NOT EXISTS(
  SELECT 1 FROM adtis.startup_legal_identity WHERE startup_id=NEW.startup_id AND document_value IS NOT NULL) THEN
  RAISE EXCEPTION 'Legal identity required before audit' USING ERRCODE='23514';
 END IF; RETURN NEW;
END $$;
GRANT UPDATE(document_type,document_value) ON startup_legal_identity TO app_api;
REVOKE ALL ON FUNCTION legal_document_immutable() FROM PUBLIC;
INSERT INTO adtis.schema_migration(version) VALUES('094_form_company_optional_document');
