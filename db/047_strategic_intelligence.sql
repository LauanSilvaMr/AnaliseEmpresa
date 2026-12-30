SET search_path=pg_catalog;
ALTER TABLE workflow.company_opportunity ADD COLUMN objective text NOT NULL DEFAULT '' CHECK(length(objective)<=2000),ADD COLUMN next_action text NOT NULL DEFAULT '' CHECK(length(next_action)<=2000),ADD COLUMN result text NOT NULL DEFAULT '' CHECK(length(result)<=2000);
ALTER TABLE workflow.opportunity_event ADD COLUMN before_details jsonb,ADD COLUMN after_details jsonb;
CREATE TABLE workflow.company_intelligence_record(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),startup_id uuid NOT NULL REFERENCES adtis.startup(id) ON DELETE CASCADE,
 kind text NOT NULL CHECK(kind IN ('NEED','POTENTIAL','PARTNER','TRL')),category text NOT NULL CHECK(length(btrim(category)) BETWEEN 1 AND 140),
 title text NOT NULL CHECK(length(btrim(title)) BETWEEN 3 AND 180),description text NOT NULL DEFAULT '' CHECK(length(description)<=2000),
 source text NOT NULL CHECK(length(btrim(source)) BETWEEN 3 AND 2000),priority text NOT NULL CHECK(priority IN ('LOW','NORMAL','HIGH')),
 state text NOT NULL CHECK(state IN ('OPEN','CONTACT','NEGOTIATION','FORMALIZED','RESOLVED','CLOSED')),
 assessment text NOT NULL CHECK(assessment IN ('DECLARED','ANALYZED','VALIDATED')),due_on date,
 opportunity_id uuid REFERENCES workflow.company_opportunity(id) ON DELETE SET NULL,evidence_id uuid REFERENCES workflow.document_request(id) ON DELETE SET NULL,
 trl_level integer CHECK(trl_level BETWEEN 1 AND 9),method_version text NOT NULL DEFAULT '' CHECK(length(method_version)<=140),
 result text NOT NULL DEFAULT '' CHECK(length(result)<=2000),owner_id text NOT NULL REFERENCES adtis.app_user(id),
 revision integer NOT NULL DEFAULT 1,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK((kind='TRL' AND trl_level IS NOT NULL AND length(btrim(method_version))>0) OR (kind<>'TRL' AND trl_level IS NULL)),
 CHECK((kind='PARTNER' AND state IN ('OPEN','CONTACT','NEGOTIATION','FORMALIZED','CLOSED')) OR (kind<>'PARTNER' AND state IN ('OPEN','RESOLVED','CLOSED')))
);
CREATE INDEX company_intelligence_record_scope ON workflow.company_intelligence_record(startup_id,updated_at DESC,id DESC);
CREATE TABLE workflow.company_intelligence_event(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),record_id uuid NOT NULL REFERENCES workflow.company_intelligence_record(id) ON DELETE CASCADE,
 before_value jsonb,after_value jsonb NOT NULL,reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 8 AND 1000),actor_id text NOT NULL REFERENCES adtis.app_user(id),created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX company_intelligence_event_history ON workflow.company_intelligence_event(record_id,created_at,id);
DO $$ DECLARE n text;BEGIN FOREACH n IN ARRAY ARRAY['company_intelligence_record','company_intelligence_event'] LOOP
 EXECUTE format('ALTER TABLE workflow.%I ENABLE ROW LEVEL SECURITY',n);
 EXECUTE format('ALTER TABLE workflow.%I FORCE ROW LEVEL SECURITY',n);
 EXECUTE format('CREATE POLICY owner_only ON workflow.%I TO app_migrator USING(true) WITH CHECK(true)',n);
 EXECUTE format('REVOKE ALL ON workflow.%I FROM PUBLIC,app_api,app_auth,app_worker',n);
END LOOP;END $$;
CREATE FUNCTION workflow.edit_opportunity_details(target uuid,oid uuid,payload jsonb,request uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE old_row workflow.company_opportunity;new_row workflow.company_opportunity;reason_value text:=btrim(coalesce(payload->>'reason',''));
BEGIN
 PERFORM workflow.require_company_relationship(target,true,true);
 SELECT * INTO old_row FROM workflow.company_opportunity WHERE id=oid AND startup_id=target FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002';END IF;
 IF (payload->>'revision')::integer IS DISTINCT FROM old_row.revision THEN RAISE EXCEPTION 'STALE_REVISION' USING ERRCODE='40001';END IF;
 IF old_row.stage IN ('WON','LOST') OR length(reason_value) NOT BETWEEN 8 AND 1000 THEN RAISE EXCEPTION 'INVALID_OPPORTUNITY_TRANSITION' USING ERRCODE='23514';END IF;
 UPDATE workflow.company_opportunity SET title=btrim(payload->>'title'),partner=coalesce(payload->>'partner',''),description=coalesce(payload->>'description',''),category=payload->>'category',priority=payload->>'priority',due_on=nullif(payload->>'dueOn','')::date,
 objective=coalesce(payload->>'objective',''),next_action=coalesce(payload->>'nextAction',''),result=coalesce(payload->>'result',''),revision=revision+1,updated_at=now() WHERE id=oid RETURNING * INTO new_row;
 INSERT INTO workflow.opportunity_event(opportunity_id,before_stage,after_stage,reason,actor_id,before_details,after_details) VALUES(oid,old_row.stage,new_row.stage,reason_value,identity.actor(),to_jsonb(old_row),to_jsonb(new_row));
 PERFORM identity.security_event('COMPANY_OPPORTUNITY_EDITED',target::text,request);
 RETURN jsonb_build_object('id',oid,'revision',new_row.revision);
END $$;
CREATE FUNCTION workflow.save_company_intelligence(target uuid,rid uuid,payload jsonb,request uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE old_row workflow.company_intelligence_record;new_row workflow.company_intelligence_record;opp uuid:=nullif(payload->>'opportunityId','')::uuid;ev uuid:=nullif(payload->>'evidenceId','')::uuid;reason_value text:=btrim(coalesce(payload->>'reason','Registro inicial de inteligência'));kind_value text:=payload->>'kind';
BEGIN
 PERFORM workflow.require_company_relationship(target,true,true);
 IF rid IS NOT NULL THEN
 SELECT * INTO old_row FROM workflow.company_intelligence_record WHERE id=rid AND startup_id=target FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002';END IF;
 IF (payload->>'revision')::integer IS DISTINCT FROM old_row.revision THEN RAISE EXCEPTION 'STALE_REVISION' USING ERRCODE='40001';END IF;
 IF old_row.kind IS DISTINCT FROM kind_value OR old_row.state IN ('CLOSED','RESOLVED','FORMALIZED') THEN RAISE EXCEPTION 'INVALID_INTELLIGENCE_STATE' USING ERRCODE='23514';END IF;
 END IF;
 IF length(reason_value) NOT BETWEEN 8 AND 1000 THEN RAISE EXCEPTION 'INVALID_REASON' USING ERRCODE='23514';END IF;
 IF opp IS NOT NULL AND NOT EXISTS(SELECT 1 FROM workflow.company_opportunity WHERE id=opp AND startup_id=target) THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002';END IF;
 IF ev IS NOT NULL THEN
 PERFORM identity.require_permission('document.read',target);
 IF NOT EXISTS(SELECT 1 FROM workflow.document_request d WHERE d.id=ev AND d.startup_id=target AND d.state='APPROVED' AND EXISTS(SELECT 1 FROM captacao.attachment a WHERE a.document_request_id=d.id AND a.state='CLEAN')) THEN RAISE EXCEPTION 'INVALID_INTELLIGENCE_EVIDENCE' USING ERRCODE='23514';END IF;
 END IF;
 IF (payload->>'assessment'='VALIDATED' OR payload->>'state'='FORMALIZED') AND (ev IS NULL OR payload->>'assessment'<>'VALIDATED') THEN RAISE EXCEPTION 'INVALID_INTELLIGENCE_EVIDENCE' USING ERRCODE='23514';END IF;
 IF payload->>'state' IN ('RESOLVED','FORMALIZED','CLOSED') AND length(btrim(coalesce(payload->>'result','')))<3 THEN RAISE EXCEPTION 'INVALID_INTELLIGENCE_RESULT' USING ERRCODE='23514';END IF;
 IF rid IS NULL THEN
 INSERT INTO workflow.company_intelligence_record(startup_id,kind,category,title,description,source,priority,state,assessment,due_on,opportunity_id,evidence_id,trl_level,method_version,result,owner_id)
 VALUES(target,kind_value,btrim(payload->>'category'),btrim(payload->>'title'),coalesce(payload->>'description',''),btrim(payload->>'source'),payload->>'priority',payload->>'state',payload->>'assessment',nullif(payload->>'dueOn','')::date,opp,ev,CASE WHEN kind_value='TRL' THEN (payload->>'trlLevel')::integer END,coalesce(payload->>'methodVersion',''),coalesce(payload->>'result',''),identity.actor()) RETURNING * INTO new_row;
 ELSE
 UPDATE workflow.company_intelligence_record SET category=btrim(payload->>'category'),title=btrim(payload->>'title'),description=coalesce(payload->>'description',''),source=btrim(payload->>'source'),priority=payload->>'priority',state=payload->>'state',assessment=payload->>'assessment',due_on=nullif(payload->>'dueOn','')::date,opportunity_id=opp,evidence_id=ev,trl_level=CASE WHEN kind_value='TRL' THEN (payload->>'trlLevel')::integer END,method_version=coalesce(payload->>'methodVersion',''),result=coalesce(payload->>'result',''),revision=revision+1,updated_at=now() WHERE id=rid RETURNING * INTO new_row;
 END IF;
 INSERT INTO workflow.company_intelligence_event(record_id,before_value,after_value,reason,actor_id) VALUES(new_row.id,CASE WHEN rid IS NOT NULL THEN to_jsonb(old_row) END,to_jsonb(new_row),reason_value,identity.actor());
 PERFORM identity.security_event('COMPANY_INTELLIGENCE_SAVED',target::text,request);
 RETURN jsonb_build_object('id',new_row.id,'revision',new_row.revision);
END $$;
CREATE FUNCTION workflow.company_intelligence(target uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE doc_access boolean;
BEGIN
 PERFORM workflow.require_company_relationship(target,false,true);
 doc_access:=identity.can_startup('document.read',target);
 RETURN jsonb_build_object('items',coalesce((SELECT jsonb_agg((CASE WHEN doc_access THEN to_jsonb(p) ELSE to_jsonb(p)-'evidence_id' END)||jsonb_build_object('history',coalesce((SELECT jsonb_agg(jsonb_build_object('reason',e.reason,'actor',e.actor_id,'at',e.created_at) ORDER BY e.created_at,e.id) FROM workflow.company_intelligence_event e WHERE e.record_id=p.id),'[]'::jsonb)) ORDER BY p.updated_at DESC,p.id DESC) FROM (SELECT * FROM workflow.company_intelligence_record WHERE startup_id=target ORDER BY updated_at DESC,id DESC LIMIT 100)p),'[]'::jsonb),
 'metrics',(SELECT jsonb_build_object('total',count(*),'openNeeds',count(*) FILTER(WHERE kind='NEED' AND state='OPEN'),'resolvedNeeds',count(*) FILTER(WHERE kind='NEED' AND state='RESOLVED'),'potential',count(*) FILTER(WHERE kind='POTENTIAL' AND state='OPEN'),'formalizedPartners',count(*) FILTER(WHERE kind='PARTNER' AND state='FORMALIZED')) FROM workflow.company_intelligence_record WHERE startup_id=target),
 'trl',(SELECT jsonb_build_object('level',p.trl_level,'version',p.method_version,'source',p.source,'assessedAt',p.updated_at,'owner',p.owner_id) FROM workflow.company_intelligence_record p JOIN workflow.document_request d ON d.id=p.evidence_id AND d.startup_id=target AND d.state='APPROVED' WHERE p.startup_id=target AND p.kind='TRL' AND p.assessment='VALIDATED' AND p.state<>'CLOSED' AND doc_access AND EXISTS(SELECT 1 FROM captacao.attachment a WHERE a.document_request_id=d.id AND a.state='CLEAN') ORDER BY p.updated_at DESC,p.id DESC LIMIT 1));
END $$;
CREATE OR REPLACE FUNCTION workflow.company_opportunity_page(target uuid,search_value text,stage_value text,category_value text,priority_value text,page_offset integer) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE result jsonb;today date:=(now() AT TIME ZONE 'America/Fortaleza')::date;
BEGIN
 PERFORM workflow.require_company_relationship(target,false,true);
 IF page_offset IS NULL OR page_offset<0 OR page_offset>1000000 OR page_offset%100<>0 OR search_value IS NULL OR length(search_value)>200
 OR stage_value IS NULL OR stage_value NOT IN ('','IDENTIFIED','CONTACT','NEGOTIATION','WON','LOST')
 OR category_value IS NULL OR category_value NOT IN ('','UNCLASSIFIED','PILOT','PARTNERSHIP','FUNDING','MARKET','TECHNICAL_SUPPORT','OTHER')
 OR priority_value IS NULL OR priority_value NOT IN ('','LOW','NORMAL','HIGH')
 THEN RAISE EXCEPTION 'INVALID_OPPORTUNITY_FILTER' USING ERRCODE='22023';END IF;
 WITH scoped AS MATERIALIZED (SELECT o.* FROM workflow.company_opportunity o WHERE o.startup_id=target),
 filtered AS MATERIALIZED (SELECT o.* FROM scoped o WHERE (stage_value='' OR o.stage=stage_value) AND (category_value='' OR o.category=category_value)
 AND (priority_value='' OR o.priority=priority_value) AND (search_value='' OR strpos(lower(concat_ws(' ',o.title,o.partner,o.description)),lower(search_value))>0)),
 page AS (SELECT o.* FROM filtered o ORDER BY o.created_at DESC,o.id DESC LIMIT 100 OFFSET page_offset)
 SELECT jsonb_build_object('items',coalesce((SELECT jsonb_agg(to_jsonb(p)||jsonb_build_object('history',coalesce((SELECT jsonb_agg(jsonb_build_object('before',e.before_stage,'after',e.after_stage,'reason',e.reason,'actor',e.actor_id,'at',e.created_at,'beforeDetails',e.before_details,'afterDetails',e.after_details) ORDER BY e.created_at,e.id) FROM workflow.opportunity_event e WHERE e.opportunity_id=p.id),'[]'::jsonb)) ORDER BY p.created_at DESC,p.id DESC) FROM page p),'[]'::jsonb),
 'offset',page_offset,'filteredCount',(SELECT count(*) FROM filtered),
 'nextOffset',CASE WHEN page_offset<=999900 AND (SELECT count(*) FROM filtered)>page_offset+100 THEN page_offset+100 ELSE NULL END,
 'metrics',(SELECT jsonb_build_object('total',count(*),'identified',count(*) FILTER(WHERE stage='IDENTIFIED'),'contact',count(*) FILTER(WHERE stage='CONTACT'),'negotiation',count(*) FILTER(WHERE stage='NEGOTIATION'),'won',count(*) FILTER(WHERE stage='WON'),'lost',count(*) FILTER(WHERE stage='LOST'),'overdue',count(*) FILTER(WHERE stage NOT IN ('WON','LOST') AND due_on<today),'highPriority',count(*) FILTER(WHERE stage NOT IN ('WON','LOST') AND priority='HIGH'),'withoutDeadline',count(*) FILTER(WHERE stage NOT IN ('WON','LOST') AND due_on IS NULL)) FROM scoped))
 INTO result;
 RETURN result;
END $$;

ALTER FUNCTION identity.cached_response(text,uuid) RENAME TO cached_response_046;
CREATE FUNCTION identity.cached_response(route_name text,key_value uuid) RETURNS SETOF adtis.idempotency_record LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE parts text[];sid uuid;
BEGIN
 parts:=regexp_match(route_name,'^POST /api/workflow/startups/([a-f0-9-]{36})/(intelligence(/[a-f0-9-]{36})?|opportunities/[a-f0-9-]{36}/details)$');
 IF parts IS NULL THEN RETURN QUERY SELECT * FROM identity.cached_response_046(route_name,key_value);RETURN;END IF;
 sid:=parts[1]::uuid;PERFORM workflow.require_company_relationship(sid,true,true);
 RETURN QUERY SELECT * FROM adtis.idempotency_record WHERE actor_id=identity.actor() AND route=route_name AND key=key_value;
END $$;
REVOKE ALL ON FUNCTION identity.cached_response_046(text,uuid),identity.cached_response(text,uuid),workflow.edit_opportunity_details(uuid,uuid,jsonb,uuid),workflow.save_company_intelligence(uuid,uuid,jsonb,uuid),workflow.company_intelligence(uuid) FROM PUBLIC,app_api,app_auth,app_worker;
GRANT EXECUTE ON FUNCTION identity.cached_response(text,uuid),workflow.edit_opportunity_details(uuid,uuid,jsonb,uuid),workflow.save_company_intelligence(uuid,uuid,jsonb,uuid),workflow.company_intelligence(uuid) TO app_api;
INSERT INTO adtis.schema_migration(version) VALUES('047_strategic_intelligence');
