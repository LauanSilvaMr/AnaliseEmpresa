SET search_path=pg_catalog;
CREATE TABLE workflow.opportunity_reference(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),opportunity_id uuid NOT NULL REFERENCES workflow.company_opportunity(id) ON DELETE CASCADE,
 partner_id uuid REFERENCES workflow.institutional_partner(id) ON DELETE CASCADE,
 document_id uuid REFERENCES workflow.document_request(id) ON DELETE CASCADE,
 interaction_id uuid REFERENCES workflow.interaction(id) ON DELETE CASCADE,
 linked_by text NOT NULL REFERENCES adtis.app_user(id),linked_at timestamptz NOT NULL DEFAULT now(),
 link_reason text NOT NULL CHECK(length(btrim(link_reason)) BETWEEN 8 AND 1000),
 unlinked_by text REFERENCES adtis.app_user(id),unlinked_at timestamptz,unlink_reason text,
 CHECK(num_nonnulls(partner_id,document_id,interaction_id)=1),CHECK((unlinked_at IS NULL AND unlinked_by IS NULL AND unlink_reason IS NULL) OR (unlinked_at IS NOT NULL AND unlinked_by IS NOT NULL AND length(btrim(unlink_reason)) BETWEEN 8 AND 1000)));
CREATE UNIQUE INDEX opportunity_reference_active_partner ON workflow.opportunity_reference(opportunity_id,partner_id) WHERE partner_id IS NOT NULL AND unlinked_at IS NULL;
CREATE UNIQUE INDEX opportunity_reference_active_document ON workflow.opportunity_reference(opportunity_id,document_id) WHERE document_id IS NOT NULL AND unlinked_at IS NULL;
CREATE UNIQUE INDEX opportunity_reference_active_interaction ON workflow.opportunity_reference(opportunity_id,interaction_id) WHERE interaction_id IS NOT NULL AND unlinked_at IS NULL;
CREATE INDEX opportunity_reference_history ON workflow.opportunity_reference(opportunity_id,linked_at DESC,id DESC);
ALTER TABLE workflow.opportunity_reference ENABLE ROW LEVEL SECURITY;
ALTER TABLE workflow.opportunity_reference FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_only ON workflow.opportunity_reference TO app_migrator USING(true) WITH CHECK(true);
REVOKE ALL ON workflow.opportunity_reference FROM PUBLIC,app_api,app_auth,app_worker;
CREATE FUNCTION workflow.opportunity_document_valid(company_id uuid,doc_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM workflow.document_request d WHERE d.startup_id=company_id AND d.id=doc_id AND d.state='APPROVED' AND (d.valid_until IS NULL OR d.valid_until>=(now() AT TIME ZONE 'America/Fortaleza')::date) AND EXISTS(SELECT 1 FROM captacao.attachment a WHERE a.document_request_id=d.id AND a.state='CLEAN') AND NOT EXISTS(SELECT 1 FROM workflow.document_request s WHERE s.previous_document_id=d.id AND s.state='APPROVED'))
$$;
CREATE FUNCTION workflow.opportunity_reference_scope() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE company_id uuid;
BEGIN
 SELECT startup_id INTO company_id FROM workflow.company_opportunity WHERE id=NEW.opportunity_id;
 IF NEW.document_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM workflow.document_request d WHERE d.id=NEW.document_id AND d.startup_id=company_id) THEN RAISE EXCEPTION 'REFERENCE_SCOPE' USING ERRCODE='23514';END IF;
 IF NEW.interaction_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM workflow.interaction i JOIN workflow.plan p ON p.id=i.plan_id WHERE i.id=NEW.interaction_id AND i.kind='REFERRAL' AND p.startup_id=company_id) THEN RAISE EXCEPTION 'REFERENCE_SCOPE' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER opportunity_reference_scope BEFORE INSERT OR UPDATE ON workflow.opportunity_reference FOR EACH ROW EXECUTE FUNCTION workflow.opportunity_reference_scope();
CREATE FUNCTION workflow.opportunity_context(company_id uuid,oid uuid,kind_value text,q text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE rev integer;doc_access boolean;choices jsonb;links jsonb;strategic jsonb;
BEGIN
 PERFORM workflow.require_company_relationship(company_id,false,true);
 SELECT revision INTO rev FROM workflow.company_opportunity WHERE id=oid AND startup_id=company_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002';END IF;
 IF kind_value IS NULL OR kind_value NOT IN ('','INSTITUTION','DOCUMENT','REFERRAL') OR q IS NULL OR length(q)>200 THEN RAISE EXCEPTION 'INVALID_REFERENCE_FILTER' USING ERRCODE='22023';END IF;
 doc_access:=identity.can_startup('document.read',company_id);
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.active DESC,x.linked_at DESC,x.id),'[]'::jsonb) INTO links FROM (
 SELECT r.id,coalesce(r.partner_id,r.document_id,r.interaction_id) "referenceId",CASE WHEN r.partner_id IS NOT NULL THEN 'INSTITUTION' WHEN r.document_id IS NOT NULL THEN 'DOCUMENT' ELSE 'REFERRAL' END kind,
 coalesce(p.name,d.title,left(i.body,180)) title,r.unlinked_at IS NULL active,CASE WHEN r.partner_id IS NOT NULL THEN p.active WHEN r.document_id IS NOT NULL THEN workflow.opportunity_document_valid(company_id,r.document_id) ELSE true END valid,
 r.linked_by,r.linked_at,r.link_reason,r.unlinked_by,r.unlinked_at,r.unlink_reason
 FROM workflow.opportunity_reference r LEFT JOIN workflow.institutional_partner p ON p.id=r.partner_id LEFT JOIN workflow.document_request d ON d.id=r.document_id AND d.startup_id=company_id LEFT JOIN workflow.interaction i ON i.id=r.interaction_id
 WHERE r.opportunity_id=oid AND (r.document_id IS NULL OR doc_access) AND (r.document_id IS NULL OR d.id IS NOT NULL)
 AND (r.interaction_id IS NULL OR EXISTS(SELECT 1 FROM workflow.plan pl WHERE pl.id=i.plan_id AND pl.startup_id=company_id AND i.kind='REFERRAL'))
 ORDER BY (r.unlinked_at IS NULL) DESC,r.linked_at DESC,r.id DESC LIMIT 100)x;
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.title,x.id),'[]'::jsonb) INTO strategic FROM (SELECT s.id,s.title,s.kind,s.state FROM workflow.company_intelligence_record s WHERE s.startup_id=company_id AND s.opportunity_id=oid ORDER BY s.updated_at DESC,s.id DESC LIMIT 100)x;
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.title,x.id),'[]'::jsonb) INTO choices FROM (
 SELECT p.id,p.name title FROM workflow.institutional_partner p WHERE kind_value='INSTITUTION' AND p.active AND (q='' OR strpos(lower(concat_ws(' ',p.name,p.category)),lower(q))>0)
 UNION ALL SELECT d.id,d.title FROM workflow.document_request d WHERE kind_value='DOCUMENT' AND doc_access AND d.startup_id=company_id AND workflow.opportunity_document_valid(company_id,d.id) AND (q='' OR strpos(lower(d.title),lower(q))>0)
 UNION ALL SELECT i.id,left(i.body,180) title FROM workflow.interaction i JOIN workflow.plan p ON p.id=i.plan_id WHERE kind_value='REFERRAL' AND p.startup_id=company_id AND i.kind='REFERRAL' AND (q='' OR strpos(lower(i.body),lower(q))>0)
 ORDER BY title,id LIMIT 51)x;
 RETURN jsonb_build_object('revision',rev,'links',links,'strategicRecords',strategic,'canReadDocuments',doc_access,'choices',choices,'moreChoices',jsonb_array_length(choices)>50);
END $$;
CREATE FUNCTION workflow.save_opportunity_reference(company_id uuid,oid uuid,payload jsonb,request_id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE current_row workflow.company_opportunity;kind_value text:=payload->>'kind';ref uuid:=(payload->>'referenceId')::uuid;action_value text:=payload->>'action';reason_value text:=btrim(coalesce(payload->>'reason',''));rev integer;
BEGIN
 PERFORM workflow.require_company_relationship(company_id,true,true);
 SELECT * INTO current_row FROM workflow.company_opportunity WHERE id=oid AND startup_id=company_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002';END IF;
 IF current_row.revision IS DISTINCT FROM (payload->>'revision')::int THEN RAISE EXCEPTION 'STALE_REVISION' USING ERRCODE='40001';END IF;
 IF kind_value IS NULL OR kind_value NOT IN ('INSTITUTION','DOCUMENT','REFERRAL') OR action_value IS NULL OR action_value NOT IN ('LINK','UNLINK') OR ref IS NULL OR length(reason_value) NOT BETWEEN 8 AND 1000 THEN RAISE EXCEPTION 'INVALID_REFERENCE' USING ERRCODE='23514';END IF;
 IF kind_value='DOCUMENT' AND NOT identity.can_startup('document.read',company_id) THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501';END IF;
 IF action_value='LINK' THEN
  IF kind_value='INSTITUTION' THEN PERFORM 1 FROM workflow.institutional_partner WHERE id=ref AND active FOR SHARE;
  ELSIF kind_value='DOCUMENT' THEN PERFORM 1 FROM workflow.document_request WHERE id=ref AND startup_id=company_id AND workflow.opportunity_document_valid(company_id,ref) FOR SHARE;
  ELSE PERFORM 1 FROM workflow.interaction i JOIN workflow.plan p ON p.id=i.plan_id WHERE i.id=ref AND i.kind='REFERRAL' AND p.startup_id=company_id FOR SHARE OF i,p;END IF;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002';END IF;
  INSERT INTO workflow.opportunity_reference(opportunity_id,partner_id,document_id,interaction_id,linked_by,link_reason)
  VALUES(oid,CASE WHEN kind_value='INSTITUTION' THEN ref END,CASE WHEN kind_value='DOCUMENT' THEN ref END,CASE WHEN kind_value='REFERRAL' THEN ref END,identity.actor(),reason_value);
 ELSE
  UPDATE workflow.opportunity_reference SET unlinked_by=identity.actor(),unlinked_at=now(),unlink_reason=reason_value
  WHERE opportunity_id=oid AND unlinked_at IS NULL AND CASE kind_value WHEN 'INSTITUTION' THEN partner_id WHEN 'DOCUMENT' THEN document_id ELSE interaction_id END=ref;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002';END IF;
 END IF;
 UPDATE workflow.company_opportunity SET revision=revision+1,updated_at=now() WHERE id=oid RETURNING revision INTO rev;
 INSERT INTO workflow.opportunity_event(opportunity_id,before_stage,after_stage,reason,actor_id) VALUES(oid,current_row.stage,current_row.stage,'Vínculo estratégico alterado; consultar histórico autorizado',identity.actor());
 PERFORM identity.security_event('OPPORTUNITY_REFERENCE_CHANGED',company_id::text,request_id);
 RETURN jsonb_build_object('id',oid,'revision',rev,'referenceKind',kind_value);
END $$;
ALTER FUNCTION identity.cached_response(text,uuid) RENAME TO cached_response_056;
CREATE FUNCTION identity.cached_response(route_name text,key_value uuid) RETURNS SETOF adtis.idempotency_record LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE parts text[];item adtis.idempotency_record;sid uuid;oid uuid;
BEGIN
 parts:=regexp_match(route_name,'^POST /api/workflow/startups/([a-f0-9-]{36})/opportunities/([a-f0-9-]{36})/references$');
 IF parts IS NULL THEN RETURN QUERY SELECT * FROM identity.cached_response_056(route_name,key_value);RETURN;END IF;
 sid:=parts[1]::uuid;oid:=parts[2]::uuid;PERFORM workflow.require_company_relationship(sid,true,true);
 IF NOT EXISTS(SELECT 1 FROM workflow.company_opportunity WHERE id=oid AND startup_id=sid) THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002';END IF;
 SELECT * INTO item FROM adtis.idempotency_record WHERE actor_id=identity.actor() AND route=route_name AND key=key_value;
 IF NOT FOUND THEN RETURN;END IF;
 IF item.authorization_context IS DISTINCT FROM identity.snapshot()->'activeContext' THEN RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT' USING ERRCODE='23514';END IF;
 IF item.response->>'referenceKind'='DOCUMENT' AND NOT identity.can_startup('document.read',sid) THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501';END IF;
 RETURN NEXT item;
END $$;
REVOKE ALL ON FUNCTION workflow.opportunity_document_valid(uuid,uuid),workflow.opportunity_reference_scope(),workflow.opportunity_context(uuid,uuid,text,text),workflow.save_opportunity_reference(uuid,uuid,jsonb,uuid),identity.cached_response_056(text,uuid),identity.cached_response(text,uuid) FROM PUBLIC,app_api,app_auth,app_worker;
GRANT EXECUTE ON FUNCTION workflow.opportunity_context(uuid,uuid,text,text),workflow.save_opportunity_reference(uuid,uuid,jsonb,uuid),identity.cached_response(text,uuid) TO app_api;
INSERT INTO adtis.schema_migration(version) VALUES('057_opportunity_references');
