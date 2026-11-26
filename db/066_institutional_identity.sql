SET search_path=pg_catalog;
-- ADTIS ID: new authentication identities only. Legacy principals and commercial contacts stay intact.
CREATE FUNCTION identity.institutional_login(value text) RETURNS text
LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE normalized text:=lower(btrim(value)); local_name text;
BEGIN
 IF value IS NULL OR btrim(value) COLLATE "C" ~ '[^a-zA-Z0-9.@]' OR normalized COLLATE "C" !~ '^[a-z0-9]+([.][a-z0-9]+)*@adtis[.]org[.]br$' THEN RETURN NULL; END IF;
 local_name:=split_part(normalized,'@',1);
 IF length(local_name) NOT BETWEEN 3 AND 64 OR split_part(local_name,'.',1)=ANY(ARRAY[
  'admin','administrador','administrator','lsnadmin','root','suporte','seguranca','acesso','notificacoes',
  'postmaster','abuse','sistema','system','adtis','noreply','no'
 ]) THEN RETURN NULL; END IF;
 RETURN normalized;
END $$;

CREATE FUNCTION identity.guard_new_institutional_identity() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF TG_TABLE_NAME='access_token' THEN
  IF NEW.purpose<>'INVITE' OR EXISTS(SELECT 1 FROM identity.principal WHERE login=NEW.login) THEN RETURN NEW; END IF;
 ELSE
  IF TG_OP='UPDATE' AND NEW.login IS NOT DISTINCT FROM OLD.login THEN RETURN NEW; END IF;
 END IF;
 IF identity.institutional_login(NEW.login) IS NULL THEN
  RAISE EXCEPTION 'INVALID_INSTITUTIONAL_IDENTITY' USING ERRCODE='22023';
 END IF;
 NEW.login:=identity.institutional_login(NEW.login);
 RETURN NEW;
END $$;
CREATE TRIGGER guard_new_institutional_identity BEFORE INSERT OR UPDATE OF login ON identity.principal
 FOR EACH ROW EXECUTE FUNCTION identity.guard_new_institutional_identity();
CREATE TRIGGER guard_new_institutional_invitation BEFORE INSERT ON identity.access_token
 FOR EACH ROW EXECUTE FUNCTION identity.guard_new_institutional_identity();

-- Validate before delegation, including requests which would otherwise return silently.
ALTER FUNCTION identity.request_verified_registration(text,text,text,text,text,text,text,text,integer,uuid)
 RENAME TO request_verified_registration_065;
CREATE FUNCTION identity.request_verified_registration(
 email text,display_name text,digest_value text,ciphertext_value text,key_name text,
 verifier_value text,verification_ciphertext_value text,delivery_dedupe_value text,
 ttl_minutes integer,request uuid
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 email:=identity.institutional_login(email);
 IF email IS NULL THEN RAISE EXCEPTION 'INVALID_INSTITUTIONAL_IDENTITY' USING ERRCODE='22023'; END IF;
 PERFORM identity.request_verified_registration_065(email,display_name,digest_value,ciphertext_value,key_name,
  verifier_value,verification_ciphertext_value,delivery_dedupe_value,ttl_minutes,request);
END $$;
REVOKE ALL ON FUNCTION identity.institutional_login(text),identity.guard_new_institutional_identity(),
 identity.request_verified_registration_065(text,text,text,text,text,text,text,text,integer,uuid),
 identity.request_verified_registration(text,text,text,text,text,text,text,text,integer,uuid)
 FROM PUBLIC,app_api,app_auth,app_worker;
INSERT INTO adtis.schema_migration(version) VALUES('066_institutional_identity');
