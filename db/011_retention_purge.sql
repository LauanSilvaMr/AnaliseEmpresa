-- Melhoria 1: cópia inativa única, recadastro durante a lixeira e expurgo administrativo.
-- Nenhuma permissão genérica de DELETE é concedida à conexão app_api.
SET search_path=adtis,pg_catalog;

CREATE FUNCTION startup_identity_reserved(s startup) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT s.deleted_at IS NULL AND NOT startup_in_vault(s)
$$;
CREATE OR REPLACE FUNCTION startup_vault_date(s startup) RETURNS timestamptz LANGUAGE sql STABLE AS $$
 SELECT greatest(s.last_vault_at,CASE WHEN s.deleted_at IS NOT NULL THEN s.deleted_at
 WHEN startup_in_vault(s) THEN s.archived_at+interval '30 days' END)
$$;
CREATE OR REPLACE FUNCTION reserve_legal_identity() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=adtis,pg_catalog AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('identity:'||NEW.document_type||':'||NEW.document_value));
 UPDATE startup_legal_identity li SET reserved=false FROM startup s
 WHERE s.id=li.startup_id AND li.document_type=NEW.document_type AND li.document_value=NEW.document_value AND li.reserved AND NOT startup_identity_reserved(s);
 SELECT startup_identity_reserved(s) INTO NEW.reserved FROM startup s WHERE s.id=NEW.startup_id;
 RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION sync_legal_reservation() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=adtis,pg_catalog AS $$
DECLARE li startup_legal_identity;
BEGIN
 SELECT * INTO li FROM startup_legal_identity WHERE startup_id=NEW.id;
 IF FOUND THEN
  PERFORM pg_advisory_xact_lock(hashtext('identity:'||li.document_type||':'||li.document_value));
  UPDATE startup_legal_identity SET reserved=startup_identity_reserved(NEW) WHERE startup_id=NEW.id;
 END IF;
 RETURN NEW;
END $$;
UPDATE startup_legal_identity li SET reserved=startup_identity_reserved(s) FROM startup s WHERE s.id=li.startup_id;

-- Somente o proprietário sem login usa estas políticas, dentro das funções limitadas abaixo.
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['startup','startup_legal_identity','analysis','score','red_flag','analysis_comment','disec_evaluation','audit_event','outbox_event','idempotency_record'] LOOP
  EXECUTE format('CREATE POLICY purge_owner ON %I FOR ALL TO app_migrator USING(true) WITH CHECK(true)',t);
 END LOOP;
END $$;

-- Mantém os gatilhos publicados e acrescenta uma exceção estreita de expurgo.
-- A API não pode assumir app_migrator; set_config sozinho não autoriza a exceção.
DO $$ DECLARE fn text; definition text; guard text; BEGIN
 FOREACH fn IN ARRAY ARRAY['protect_assessment_child()','protect_disec_evaluation()','prevent_audit_mutation()'] LOOP
  guard := CASE fn
   WHEN 'protect_assessment_child()' THEN $g$BEGIN
    IF TG_OP='DELETE' AND current_user='app_migrator' AND
    (to_jsonb(OLD)->>'analysis_id')=ANY(coalesce(nullif(current_setting('adtis.purge_targets',true),''),'{}')::text[]) THEN RETURN OLD; END IF;$g$
   WHEN 'protect_disec_evaluation()' THEN $g$BEGIN
    IF TG_OP='DELETE' AND current_user='app_migrator' AND
    (to_jsonb(OLD)->>'startup_id')=nullif(current_setting('adtis.purge_target',true),'') THEN RETURN OLD; END IF;$g$
   ELSE $g$BEGIN
    IF TG_OP='DELETE' AND current_user='app_migrator' AND
    (to_jsonb(OLD)->>'target')=ANY(coalesce(nullif(current_setting('adtis.purge_targets',true),''),'{}')::text[]) THEN RETURN OLD; END IF;$g$
  END;
  SELECT pg_get_functiondef(('adtis.'||fn)::regprocedure) INTO definition;
  EXECUTE regexp_replace(definition,'\mBEGIN\M',guard);
 END LOOP;
END $$;

-- Helper interno: executado com os privilégios do chamador; app_api não pode usá-lo diretamente.
CREATE FUNCTION purge_retained_copy(target_id uuid, operation_id uuid, operation_action text DEFAULT 'STARTUP_PERMANENTLY_DELETED') RETURNS void
LANGUAGE plpgsql SET search_path=adtis,pg_catalog AS $$
DECLARE s startup; targets text[]; previous_target text; previous_targets text;
BEGIN
 IF current_user<>'app_migrator' THEN RAISE EXCEPTION 'Owner-only purge helper' USING ERRCODE='42501'; END IF;
 SELECT * INTO s FROM startup WHERE id=target_id FOR UPDATE;
 IF NOT FOUND THEN RETURN; END IF;
 IF startup_storage_state(s) NOT IN ('TRASH','VAULT') THEN RAISE EXCEPTION 'Only retained copies can be purged' USING ERRCODE='23514'; END IF;
 SELECT ARRAY[target_id::text] || coalesce(array_agg(id::text),'{}') INTO targets FROM analysis WHERE startup_id=target_id;
 SELECT targets || coalesce(array_agg(id::text),'{}') INTO targets FROM disec_evaluation WHERE startup_id=target_id;
 SELECT targets || coalesce(array_agg(id::text),'{}') INTO targets FROM red_flag WHERE analysis_id::text=ANY(targets);
 SELECT targets || coalesce(array_agg(id::text),'{}') INTO targets FROM analysis_comment WHERE analysis_id::text=ANY(targets);
 previous_target:=current_setting('adtis.purge_target',true); previous_targets:=current_setting('adtis.purge_targets',true);
 PERFORM set_config('adtis.purge_target',target_id::text,true);
 PERFORM set_config('adtis.purge_targets',targets::text,true);
 -- Respostas em cache podem conter todo o preenchimento; também são eliminadas.
 UPDATE idempotency_record i SET response='{"code":"RECORD_PERMANENTLY_DELETED","detail":"Este registro foi excluído definitivamente."}'::jsonb,status=410 WHERE EXISTS(SELECT 1 FROM unnest(targets) t WHERE strpos(i.route,t)>0 OR strpos(i.response::text,t)>0);
 DELETE FROM outbox_event WHERE target=ANY(targets);
 DELETE FROM audit_event WHERE target=ANY(targets);
 DELETE FROM disec_evaluation WHERE startup_id=target_id;
 DELETE FROM score WHERE analysis_id::text=ANY(targets);
 DELETE FROM red_flag WHERE analysis_id::text=ANY(targets);
 DELETE FROM analysis_comment WHERE analysis_id::text=ANY(targets);
 DELETE FROM analysis WHERE startup_id=target_id;
 DELETE FROM startup_legal_identity WHERE startup_id=target_id;
 DELETE FROM startup WHERE id=target_id;
 -- Registro mínimo: sem nome, documento, motivo digitado, notas ou conteúdo apagado.
 INSERT INTO audit_event(actor_id,role,action,target,request_id)
 VALUES(coalesce(actor_id(),'system-retention'),coalesce(actor_role(),'SYSTEM'),operation_action,target_id::text,operation_id);
 PERFORM set_config('adtis.purge_target',coalesce(previous_target,''),true);
 PERFORM set_config('adtis.purge_targets',coalesce(previous_targets,''),true);
END $$;

CREATE FUNCTION permanently_delete_startup(target_id uuid, expected_name text, expected_revision integer, operation_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=adtis,pg_catalog AS $$
DECLARE s startup; li startup_legal_identity; old_id uuid;
BEGIN
 IF actor_role() IS DISTINCT FROM 'ADMIN' THEN RAISE EXCEPTION 'Administrator required' USING ERRCODE='42501'; END IF;
 SELECT * INTO li FROM startup_legal_identity WHERE startup_id=target_id;
 IF FOUND THEN PERFORM pg_advisory_xact_lock(hashtext('identity:'||li.document_type||':'||li.document_value)); END IF;
 SELECT * INTO s FROM startup WHERE id=target_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Retained copy not found' USING ERRCODE='P0002'; END IF;
 IF s.name IS DISTINCT FROM expected_name OR s.archive_revision IS DISTINCT FROM expected_revision THEN RAISE EXCEPTION 'Confirmation or revision changed' USING ERRCODE='23514'; END IF;
 IF startup_storage_state(s) NOT IN ('TRASH','VAULT') THEN RAISE EXCEPTION 'Active or archived record cannot be purged' USING ERRCODE='23514'; END IF;
 -- Inclui gerações antigas retidas da mesma identidade, nunca um cadastro em uso.
 FOR old_id IN SELECT other.id FROM startup other JOIN startup_legal_identity oi ON oi.startup_id=other.id
 WHERE other.id<>target_id AND oi.document_type=li.document_type AND oi.document_value=li.document_value
 AND startup_storage_state(other) IN ('TRASH','VAULT') AND startup_vault_date(other)<=startup_vault_date(s)
 ORDER BY other.id LOOP
  PERFORM purge_retained_copy(old_id,operation_id);
 END LOOP;
 PERFORM purge_retained_copy(target_id,operation_id);
END $$;

CREATE FUNCTION replace_previous_retained() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=adtis,pg_catalog AS $$
DECLARE li startup_legal_identity; old_id uuid;
BEGIN
 IF NEW.deleted_at IS NULL OR NEW.deleted_at IS NOT DISTINCT FROM OLD.deleted_at THEN RETURN NEW; END IF;
 SELECT * INTO li FROM startup_legal_identity WHERE startup_id=NEW.id;
 IF NOT FOUND THEN RETURN NEW; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('identity:'||li.document_type||':'||li.document_value));
 FOR old_id IN SELECT s.id FROM startup s JOIN startup_legal_identity oi ON oi.startup_id=s.id
 WHERE s.id<>NEW.id AND oi.document_type=li.document_type AND oi.document_value=li.document_value
 AND startup_storage_state(s) IN ('TRASH','VAULT') AND startup_vault_date(s)<=NEW.deleted_at
 ORDER BY s.id LOOP
  PERFORM purge_retained_copy(old_id,gen_random_uuid(),'STARTUP_RETAINED_COPY_REPLACED');
 END LOOP;
 RETURN NEW;
END $$;
CREATE TRIGGER replace_previous_retained AFTER UPDATE OF deleted_at ON startup FOR EACH ROW EXECUTE FUNCTION replace_previous_retained();

-- Ajusta cópias históricas duplicadas existentes sem tocar em cadastros em uso.
DO $$ DECLARE old_id uuid; BEGIN
 FOR old_id IN SELECT s.id FROM startup s JOIN startup_legal_identity li ON li.startup_id=s.id
 WHERE startup_storage_state(s) IN ('TRASH','VAULT') AND EXISTS(
  SELECT 1 FROM startup newer JOIN startup_legal_identity ni ON ni.startup_id=newer.id
  WHERE ni.document_type=li.document_type AND ni.document_value=li.document_value AND startup_vault_date(newer) IS NOT NULL
  AND (startup_vault_date(newer),newer.id)>(startup_vault_date(s),s.id))
 ORDER BY s.id LOOP
  PERFORM purge_retained_copy(old_id,gen_random_uuid(),'STARTUP_RETAINED_COPY_REPLACED');
 END LOOP;
END $$;
GRANT EXECUTE ON FUNCTION startup_identity_reserved(startup),permanently_delete_startup(uuid,text,integer,uuid) TO app_api;
REVOKE ALL ON FUNCTION purge_retained_copy(uuid,uuid,text) FROM PUBLIC;
INSERT INTO schema_migration(version) VALUES('011_retention_purge');
