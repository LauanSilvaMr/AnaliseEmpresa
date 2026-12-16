SET search_path=pg_catalog;
CREATE TABLE workflow.institutional_partner(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),name text NOT NULL CHECK(length(btrim(name)) BETWEEN 3 AND 180),
 legal_id text CHECK(legal_id ~ '^[0-9]{14}$'),category text NOT NULL CHECK(length(btrim(category)) BETWEEN 1 AND 140),
 profile jsonb NOT NULL DEFAULT '{}' CHECK(jsonb_typeof(profile)='object' AND octet_length(profile::text)<=24000),
 tags text[] NOT NULL DEFAULT '{}' CHECK(cardinality(tags)<=30),private_contact text NOT NULL DEFAULT '' CHECK(length(private_contact)<=2000),
 owner_id text NOT NULL REFERENCES adtis.app_user(id),active boolean NOT NULL DEFAULT true,revision integer NOT NULL DEFAULT 1,
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now());
CREATE UNIQUE INDEX institutional_partner_legal_id ON workflow.institutional_partner(legal_id) WHERE legal_id IS NOT NULL;
CREATE INDEX institutional_partner_tags ON workflow.institutional_partner USING gin(tags) WHERE active;
CREATE TABLE workflow.institutional_partner_event(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),partner_id uuid NOT NULL REFERENCES workflow.institutional_partner(id),before_value jsonb,after_value jsonb NOT NULL,reason text NOT NULL,actor_id text NOT NULL REFERENCES adtis.app_user(id),created_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE workflow.company_intelligence_record ADD COLUMN partner_id uuid REFERENCES workflow.institutional_partner(id),ADD CONSTRAINT partner_record_kind CHECK(partner_id IS NULL OR kind='PARTNER');
CREATE INDEX company_intelligence_partner ON workflow.company_intelligence_record(partner_id,startup_id) WHERE partner_id IS NOT NULL;
CREATE INDEX company_intelligence_need_category ON workflow.company_intelligence_record(startup_id,lower(btrim(category))) WHERE kind='NEED' AND state='OPEN';
DO $$ DECLARE n text;BEGIN FOREACH n IN ARRAY ARRAY['institutional_partner','institutional_partner_event'] LOOP
 EXECUTE format('ALTER TABLE workflow.%I ENABLE ROW LEVEL SECURITY',n);EXECUTE format('ALTER TABLE workflow.%I FORCE ROW LEVEL SECURITY',n);
 EXECUTE format('CREATE POLICY owner_only ON workflow.%I TO app_migrator USING(true) WITH CHECK(true)',n);
 EXECUTE format('REVOKE ALL ON workflow.%I FROM PUBLIC,app_api,app_auth,app_worker',n);
 END LOOP;END $$;
CREATE FUNCTION workflow.partner_admin() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT identity.context()='INTERNAL' AND EXISTS(SELECT 1 FROM identity.effective_assignments(identity.actor()) g WHERE g.context='INTERNAL' AND g.scope_type='GLOBAL' AND g.role IN ('ADMIN','SUPERADMIN') AND 'workflow.manage'=ANY(g.actions))
$$;
CREATE FUNCTION workflow.partner_directory(q text,anchor uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE admin_access boolean;
BEGIN
 IF identity.context() IS DISTINCT FROM 'INTERNAL' THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501';END IF;
 PERFORM identity.require_any_permission('workflow.read');admin_access:=workflow.partner_admin();
 IF q IS NULL OR length(q)>200 OR (anchor IS NOT NULL AND NOT EXISTS(SELECT 1 FROM workflow.institutional_partner p WHERE p.id=anchor AND (p.active OR admin_access))) THEN RAISE EXCEPTION 'INVALID_PARTNER_CURSOR' USING ERRCODE='22023';END IF;
 RETURN (WITH filtered AS MATERIALIZED(SELECT p.* FROM workflow.institutional_partner p WHERE (p.active OR admin_access) AND (q='' OR strpos(lower(concat_ws(' ',p.name,p.legal_id,p.category,array_to_string(p.tags,' '),(CASE WHEN admin_access THEN p.profile ELSE p.profile-'evidenceReference' END)::text)),lower(q))>0)), remaining AS (SELECT * FROM filtered WHERE anchor IS NULL OR id>anchor), page AS (SELECT * FROM remaining ORDER BY id LIMIT 100)
 SELECT jsonb_build_object('canManage',admin_access,'count',(SELECT count(*) FROM filtered),'nextCursor',CASE WHEN (SELECT count(*) FROM remaining)>100 THEN (SELECT id FROM page ORDER BY id DESC LIMIT 1) END,
 'items',coalesce((SELECT jsonb_agg((to_jsonb(p)-'private_contact'-'profile')||jsonb_build_object('profile',CASE WHEN admin_access THEN p.profile ELSE p.profile-'evidenceReference' END)||CASE WHEN admin_access THEN jsonb_build_object('private_contact',p.private_contact,'possibleDuplicate',EXISTS(SELECT 1 FROM workflow.institutional_partner other WHERE other.id<>p.id AND lower(btrim(other.name))=lower(btrim(p.name)))) ELSE '{}'::jsonb END ORDER BY p.id) FROM page p),'[]'::jsonb)));
END $$;
CREATE FUNCTION workflow.save_institutional_partner(pid uuid,payload jsonb,request uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE old_row workflow.institutional_partner;new_row workflow.institutional_partner;name_value text:=btrim(payload->>'name');category_value text:=btrim(payload->>'category');legal_value text:=nullif(payload->>'legalId','');reason_value text:=btrim(coalesce(payload->>'reason','Registro institucional inicial'));tag_values text[];profile_value jsonb:=coalesce(payload->'profile','{}'::jsonb);
BEGIN
 IF NOT coalesce(workflow.partner_admin(),false) THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501';END IF;
 IF name_value IS NULL OR category_value IS NULL OR length(name_value) NOT BETWEEN 3 AND 180 OR length(category_value) NOT BETWEEN 1 AND 140 OR length(reason_value) NOT BETWEEN 8 AND 1000 OR jsonb_typeof(profile_value)<>'object' OR EXISTS(SELECT 1 FROM jsonb_each(profile_value) e WHERE e.key NOT IN ('area','sectors','verticals','city','territory','competencies','specialties','technology','infrastructure','services','interests','evidenceReference') OR jsonb_typeof(e.value)<>'string' OR length(e.value#>>'{}')>2000) OR jsonb_typeof(coalesce(payload->'tags','[]'::jsonb))<>'array' THEN RAISE EXCEPTION 'INVALID_PARTNER' USING ERRCODE='23514';END IF;
 IF jsonb_array_length(coalesce(payload->'tags','[]'::jsonb))>30 OR EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(payload->'tags','[]'::jsonb)) t WHERE jsonb_typeof(t)<>'string' OR length(btrim(t#>>'{}')) NOT BETWEEN 1 AND 140) THEN RAISE EXCEPTION 'INVALID_PARTNER_TAGS' USING ERRCODE='23514';END IF;
 SELECT coalesce(array_agg(DISTINCT lower(btrim(t)) ORDER BY lower(btrim(t))),'{}') INTO tag_values FROM jsonb_array_elements_text(coalesce(payload->'tags','[]'::jsonb)) t;
 IF pid IS NULL THEN
 INSERT INTO workflow.institutional_partner(name,legal_id,category,profile,tags,private_contact,owner_id) VALUES(name_value,legal_value,category_value,profile_value,tag_values,coalesce(payload->>'privateContact',''),identity.actor()) RETURNING * INTO new_row;
 ELSE
 SELECT * INTO old_row FROM workflow.institutional_partner WHERE id=pid FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002';END IF;
 IF old_row.revision IS DISTINCT FROM (payload->>'revision')::int THEN RAISE EXCEPTION 'STALE_REVISION' USING ERRCODE='40001';END IF;
 UPDATE workflow.institutional_partner SET name=name_value,legal_id=legal_value,category=category_value,profile=profile_value,tags=tag_values,private_contact=coalesce(payload->>'privateContact',''),active=coalesce((payload->>'active')::boolean,old_row.active),revision=revision+1,updated_at=now() WHERE id=pid RETURNING * INTO new_row;
 END IF;
 INSERT INTO workflow.institutional_partner_event(partner_id,before_value,after_value,reason,actor_id) VALUES(new_row.id,CASE WHEN pid IS NOT NULL THEN to_jsonb(old_row) END,to_jsonb(new_row),reason_value,identity.actor());
 PERFORM identity.security_event('INSTITUTIONAL_PARTNER_SAVED',new_row.id::text,request);
 RETURN jsonb_build_object('id',new_row.id,'revision',new_row.revision);
END $$;
CREATE FUNCTION workflow.link_institutional_partner(target uuid,rid uuid,pid uuid,rev integer,reason_value text,request uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE old_row workflow.company_intelligence_record;new_row workflow.company_intelligence_record;
BEGIN
 PERFORM workflow.require_company_relationship(target,true,true);
 SELECT * INTO old_row FROM workflow.company_intelligence_record WHERE startup_id=target AND id=rid AND kind='PARTNER' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002';END IF;
 IF old_row.revision IS DISTINCT FROM rev THEN RAISE EXCEPTION 'STALE_REVISION' USING ERRCODE='40001';END IF;
 IF length(btrim(coalesce(reason_value,''))) NOT BETWEEN 8 AND 1000 THEN RAISE EXCEPTION 'INVALID_REASON' USING ERRCODE='23514';END IF;
 IF pid IS NOT NULL THEN PERFORM 1 FROM workflow.institutional_partner WHERE id=pid AND active FOR SHARE;IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002';END IF;END IF;
 IF old_row.evidence_id IS NOT NULL THEN PERFORM identity.require_permission('document.read',target);END IF;
 UPDATE workflow.company_intelligence_record SET partner_id=pid,revision=revision+1,updated_at=now() WHERE id=rid RETURNING * INTO new_row;
 INSERT INTO workflow.company_intelligence_event(record_id,before_value,after_value,reason,actor_id) VALUES(rid,to_jsonb(old_row),to_jsonb(new_row),btrim(reason_value),identity.actor());
 PERFORM identity.security_event('INSTITUTIONAL_PARTNER_LINKED',target::text,request);
 RETURN jsonb_build_object('id',rid,'revision',new_row.revision);
END $$;
CREATE FUNCTION workflow.intelligence_insights(target uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE doc_access boolean;
BEGIN
 PERFORM workflow.require_company_relationship(target,false,true);doc_access:=identity.can_startup('document.read',target);
 RETURN (WITH needs AS MATERIALIZED(SELECT id,title,lower(btrim(category)) tag FROM workflow.company_intelligence_record WHERE startup_id=target AND kind='NEED' AND state='OPEN'),
 matched AS (SELECT p.id,p.name,p.category,ARRAY(SELECT DISTINCT n.tag FROM needs n WHERE n.tag=ANY(p.tags) ORDER BY n.tag) criteria FROM workflow.institutional_partner p WHERE p.active AND p.tags && ARRAY(SELECT DISTINCT tag FROM needs)),
 history AS (SELECT p.id,p.title,p.trl_level,p.method_version,p.source,p.owner_id,p.updated_at,p.assessment,p.state,p.evidence_id,
 CASE WHEN p.state='CLOSED' THEN 'INVALIDATED' WHEN p.assessment<>'VALIDATED' THEN p.assessment WHEN NOT doc_access THEN 'UNAVAILABLE' WHEN EXISTS(SELECT 1 FROM workflow.document_request d WHERE d.id=p.evidence_id AND d.startup_id=target AND d.state='APPROVED' AND (d.valid_until IS NULL OR d.valid_until>=(now() AT TIME ZONE 'America/Fortaleza')::date) AND EXISTS(SELECT 1 FROM captacao.attachment a WHERE a.document_request_id=d.id AND a.state='CLEAN') AND NOT EXISTS(SELECT 1 FROM workflow.document_request s WHERE s.previous_document_id=d.id AND s.state='APPROVED')) THEN 'VALIDATED' ELSE 'INVALIDATED' END effective_assessment
 FROM workflow.company_intelligence_record p WHERE p.startup_id=target AND p.kind='TRL')
 SELECT jsonb_build_object('asOf',now(),'openNeeds',(SELECT count(*) FROM needs),'matches',coalesce((SELECT jsonb_agg(to_jsonb(m) ORDER BY cardinality(m.criteria) DESC,m.name,m.id) FROM (SELECT * FROM matched ORDER BY cardinality(criteria) DESC,name,id LIMIT 100)m),'[]'::jsonb),'matchCount',(SELECT count(*) FROM matched),
 'linkedPartners',coalesce((SELECT jsonb_agg(jsonb_build_object('recordId',r.id,'partnerId',p.id,'name',p.name,'active',p.active) ORDER BY p.name,r.id) FROM workflow.company_intelligence_record r JOIN workflow.institutional_partner p ON p.id=r.partner_id WHERE r.startup_id=target),'[]'::jsonb),
 'trlHistory',coalesce((SELECT jsonb_agg(CASE WHEN doc_access THEN to_jsonb(h) ELSE to_jsonb(h)-'evidence_id' END ORDER BY h.updated_at DESC,h.id DESC) FROM (SELECT * FROM history ORDER BY updated_at DESC,id DESC LIMIT 100)h),'[]'::jsonb),
 'currentTrl',(SELECT CASE WHEN h.effective_assessment='VALIDATED' THEN jsonb_build_object('level',h.trl_level,'version',h.method_version,'source',h.source,'assessedAt',h.updated_at) END FROM history h ORDER BY h.updated_at DESC,h.id DESC LIMIT 1)));
END $$;
-- Prevent the legacy view from presenting a superseded or expired TRL as current.
ALTER FUNCTION workflow.company_intelligence(uuid,text,text,uuid) RENAME TO company_intelligence_049;
CREATE FUNCTION workflow.company_intelligence(target uuid,search_value text,kind_value text,anchor uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE v jsonb;insights jsonb;
BEGIN v:=workflow.company_intelligence_049(target,search_value,kind_value,anchor);insights:=workflow.intelligence_insights(target);RETURN jsonb_set(v,'{trl}',coalesce(insights->'currentTrl','null'::jsonb));END $$;
ALTER FUNCTION identity.cached_response(text,uuid) RENAME TO cached_response_049;
CREATE FUNCTION identity.cached_response(route_name text,key_value uuid) RETURNS SETOF adtis.idempotency_record LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE item adtis.idempotency_record;parts text[];sid uuid;rid uuid;ev uuid;
BEGIN
 IF route_name ~ '^POST /api/workflow/partners(/[a-f0-9-]{36})?$' THEN
 IF NOT coalesce(workflow.partner_admin(),false) THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501';END IF;
 ELSE
 parts:=regexp_match(route_name,'^POST /api/workflow/startups/([a-f0-9-]{36})/intelligence/([a-f0-9-]{36})/partner$');
 IF parts IS NULL THEN RETURN QUERY SELECT * FROM identity.cached_response_049(route_name,key_value);RETURN;END IF;
 sid:=parts[1]::uuid;rid:=parts[2]::uuid;PERFORM workflow.require_company_relationship(sid,true,true);
 SELECT evidence_id INTO ev FROM workflow.company_intelligence_record WHERE id=rid AND startup_id=sid AND kind='PARTNER';
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002';END IF;
 IF ev IS NOT NULL THEN PERFORM identity.require_permission('document.read',sid);END IF;
 END IF;
 SELECT * INTO item FROM adtis.idempotency_record WHERE actor_id=identity.actor() AND route=route_name AND key=key_value;
 IF NOT FOUND THEN RETURN;END IF;
 IF item.authorization_context IS DISTINCT FROM identity.snapshot()->'activeContext' THEN RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT' USING ERRCODE='23514';END IF;
 IF parts IS NULL AND NOT EXISTS(SELECT 1 FROM workflow.institutional_partner WHERE id=(item.response->>'id')::uuid) THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002';END IF;
 RETURN NEXT item;
END $$;
REVOKE ALL ON FUNCTION workflow.partner_admin(),workflow.partner_directory(text,uuid),workflow.save_institutional_partner(uuid,jsonb,uuid),workflow.link_institutional_partner(uuid,uuid,uuid,integer,text,uuid),workflow.intelligence_insights(uuid),workflow.company_intelligence_049(uuid,text,text,uuid),workflow.company_intelligence(uuid,text,text,uuid),identity.cached_response_049(text,uuid),identity.cached_response(text,uuid) FROM PUBLIC,app_api,app_auth,app_worker;
GRANT EXECUTE ON FUNCTION workflow.partner_directory(text,uuid),workflow.save_institutional_partner(uuid,jsonb,uuid),workflow.link_institutional_partner(uuid,uuid,uuid,integer,text,uuid),workflow.intelligence_insights(uuid),workflow.company_intelligence(uuid,text,text,uuid),identity.cached_response(text,uuid) TO app_api;
INSERT INTO adtis.schema_migration(version) VALUES('050_shared_partner_directory');
