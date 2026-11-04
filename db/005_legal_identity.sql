SET search_path=adtis,pg_catalog;
CREATE FUNCTION valid_legal_document(kind text, doc text) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE STRICT SET search_path=adtis,pg_catalog AS $$
DECLARE weights integer[]; i integer; n integer; base text; expected text; size integer;
BEGIN
 IF kind='CPF' THEN
   IF doc !~ '^[0-9]{11}$' OR doc ~ '^([0-9])\1+$' THEN RETURN false; END IF;
   size:=9; weights:=ARRAY[10,9,8,7,6,5,4,3,2];
 ELSIF kind='CNPJ' THEN
   IF doc !~ '^[A-Z0-9]{12}[0-9]{2}$' OR doc ~ '^([A-Z0-9])\1+$' THEN RETURN false; END IF;
   size:=12; weights:=ARRAY[5,4,3,2,9,8,7,6,5,4,3,2];
 ELSE RETURN false;
 END IF;
 base:=left(doc,size); n:=0;
 FOR i IN 1..size LOOP n:=n+(ascii(substr(base,i,1))-48)*weights[i]; END LOOP;
 n:=n%11; expected:=CASE WHEN n<2 THEN '0' ELSE (11-n)::text END;
 IF substr(doc,size+1,1)<>expected THEN RETURN false; END IF;
 base:=base||expected;n:=0;
 IF kind='CPF' THEN weights:=ARRAY[11,10,9,8,7,6,5,4,3,2]; ELSE weights:=ARRAY[6,5,4,3,2,9,8,7,6,5,4,3,2]; END IF;
 FOR i IN 1..size+1 LOOP n:=n+(ascii(substr(base,i,1))-48)*weights[i]; END LOOP;
 n:=n%11;expected:=CASE WHEN n<2 THEN '0' ELSE (11-n)::text END;
 RETURN right(doc,1)=expected;
END $$;
CREATE TABLE startup_legal_identity(
 startup_id uuid PRIMARY KEY REFERENCES startup(id),
 document_type text NOT NULL CHECK(document_type IN ('CPF','CNPJ')),
 document_value text NOT NULL,
 validator_version text NOT NULL DEFAULT 'br-doc-1',
 created_at timestamptz NOT NULL DEFAULT now(),
 created_by text NOT NULL DEFAULT actor_id() REFERENCES app_user(id),
 CONSTRAINT legal_document_valid CHECK(valid_legal_document(document_type,document_value)),
 CONSTRAINT legal_document_unique UNIQUE(document_type,document_value)
);
ALTER TABLE startup_legal_identity ENABLE ROW LEVEL SECURITY;
ALTER TABLE startup_legal_identity FORCE ROW LEVEL SECURITY;
CREATE POLICY legal_identity_read ON startup_legal_identity FOR SELECT USING(actor_role() IN ('ADMIN','ANALISTA'));
CREATE POLICY legal_identity_insert ON startup_legal_identity FOR INSERT WITH CHECK(
 created_by=actor_id() AND actor_role() IN ('ADMIN','ANALISTA') AND EXISTS(
  SELECT 1 FROM startup s JOIN analysis a ON a.startup_id=s.id
  WHERE s.id=startup_legal_identity.startup_id AND s.archived_at IS NULL AND a.state='EM_TRIAGEM' AND a.assigned_to=actor_id()
 )
);
-- New records from the runtime must include an identity in the same transaction.
-- Existing rows/fixtures are preserved and can be completed while in triage.
CREATE FUNCTION require_startup_identity() RETURNS trigger LANGUAGE plpgsql SET search_path=adtis,pg_catalog AS $$ BEGIN
 IF current_user='app_api' AND NOT EXISTS(SELECT 1 FROM adtis.startup_legal_identity WHERE startup_id=NEW.id) THEN
  RAISE EXCEPTION 'CPF or CNPJ required for a new startup' USING ERRCODE='23514';
 END IF; RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER startup_identity_required AFTER INSERT ON startup DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION require_startup_identity();
CREATE FUNCTION require_identity_before_audit() RETURNS trigger LANGUAGE plpgsql SET search_path=adtis,pg_catalog AS $$ BEGIN
 IF current_user='app_api' AND OLD.state='EM_TRIAGEM' AND NEW.state='EM_AUDITORIA' AND NOT EXISTS(SELECT 1 FROM adtis.startup_legal_identity WHERE startup_id=NEW.startup_id) THEN
  RAISE EXCEPTION 'Legal identity required before audit' USING ERRCODE='23514';
 END IF; RETURN NEW;
END $$;
CREATE TRIGGER identity_before_audit BEFORE UPDATE ON analysis FOR EACH ROW EXECUTE FUNCTION require_identity_before_audit();
REVOKE ALL ON startup_legal_identity FROM PUBLIC;
REVOKE ALL ON FUNCTION valid_legal_document(text,text),require_startup_identity(),require_identity_before_audit() FROM PUBLIC;
GRANT SELECT,INSERT ON startup_legal_identity TO app_api;
GRANT EXECUTE ON FUNCTION valid_legal_document(text,text),require_startup_identity(),require_identity_before_audit() TO app_api;
INSERT INTO schema_migration(version) VALUES('005_legal_identity');
