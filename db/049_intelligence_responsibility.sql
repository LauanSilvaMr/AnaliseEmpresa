SET search_path=pg_catalog;
ALTER TABLE workflow.company_opportunity ADD COLUMN owner_id text REFERENCES adtis.app_user(id);
ALTER TABLE workflow.company_intelligence_record ADD COLUMN partner_contact text NOT NULL DEFAULT '' CHECK(length(partner_contact)<=2000),ADD COLUMN partner_interest text NOT NULL DEFAULT '' CHECK(length(partner_interest)<=2000),ADD COLUMN partner_competencies text NOT NULL DEFAULT '' CHECK(length(partner_competencies)<=2000);
CREATE FUNCTION workflow.intelligence_owner_allowed(target uuid,uid text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM adtis.app_user u WHERE u.id=uid AND u.active AND EXISTS(SELECT 1 FROM identity.effective_assignments(uid) g WHERE g.context='INTERNAL' AND 'workflow.manage'=ANY(g.actions) AND (g.scope_type='GLOBAL' OR g.startup_id=target)
 AND (g.role<>'ANALISTA' OR EXISTS(SELECT 1 FROM identity.portfolio p WHERE p.startup_id=target AND p.analyst_id=uid)
 OR EXISTS(SELECT 1 FROM identity.review_assignment r JOIN adtis.analysis a ON a.id=r.analysis_id WHERE a.startup_id=target AND a.superseded_by IS NULL AND r.reviewer_id=uid AND r.active)
 OR (NOT EXISTS(SELECT 1 FROM identity.portfolio p WHERE p.startup_id=target) AND EXISTS(SELECT 1 FROM adtis.analysis a WHERE a.startup_id=target AND a.superseded_by IS NULL AND a.assigned_to=uid)))));
$$;
CREATE FUNCTION workflow.intelligence_owners(target uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 PERFORM workflow.require_company_relationship(target,true,true);
 RETURN coalesce((SELECT jsonb_agg(p ORDER BY p->>'name',p->>'id') FROM jsonb_array_elements(identity.company_people(target)) p WHERE workflow.intelligence_owner_allowed(target,p->>'id')),'[]'::jsonb);
END $$;
CREATE FUNCTION workflow.require_intelligence_owner(target uuid,uid text) RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(workflow.intelligence_owners(target)) p WHERE p->>'id'=uid) THEN RAISE EXCEPTION 'INVALID_INTELLIGENCE_OWNER' USING ERRCODE='23514';END IF;
END $$;
CREATE OR REPLACE FUNCTION workflow.create_company_opportunity(target uuid,payload jsonb,request uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE new_id uuid;title_value text:=btrim(coalesce(payload->>'title',''));partner_value text:=btrim(coalesce(payload->>'partner',''));
 description_value text:=btrim(coalesce(payload->>'description',''));date_value date;
 category_value text:=coalesce(payload->>'category','UNCLASSIFIED');priority_value text:=coalesce(payload->>'priority','NORMAL');owner_value text:=coalesce(nullif(payload->>'ownerId',''),identity.actor());
BEGIN
 PERFORM workflow.require_company_relationship(target,true,true);
 IF length(title_value) NOT BETWEEN 3 AND 180 OR length(partner_value)>140 OR length(description_value)>2000
 OR category_value NOT IN ('UNCLASSIFIED','PILOT','PARTNERSHIP','FUNDING','MARKET','TECHNICAL_SUPPORT','OTHER') OR priority_value NOT IN ('LOW','NORMAL','HIGH')
 THEN RAISE EXCEPTION 'INVALID_OPPORTUNITY' USING ERRCODE='23514';END IF;
 IF nullif(payload->>'dueOn','') IS NOT NULL THEN date_value:=(payload->>'dueOn')::date;END IF;
 PERFORM workflow.require_intelligence_owner(target,owner_value);
 INSERT INTO workflow.company_opportunity(startup_id,title,partner,description,due_on,created_by,category,priority,owner_id,objective,next_action,result)
 VALUES(target,title_value,partner_value,description_value,date_value,identity.actor(),category_value,priority_value,owner_value,coalesce(payload->>'objective',''),coalesce(payload->>'nextAction',''),coalesce(payload->>'result','')) RETURNING id INTO new_id;
 PERFORM identity.security_event('COMPANY_OPPORTUNITY_CREATED',target::text,request);
 RETURN jsonb_build_object('id',new_id);
END $$;

CREATE OR REPLACE FUNCTION workflow.edit_opportunity_details(target uuid,oid uuid,payload jsonb,request uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE old_row workflow.company_opportunity;new_row workflow.company_opportunity;reason_value text:=btrim(coalesce(payload->>'reason',''));
BEGIN
 PERFORM workflow.require_company_relationship(target,true,true);
 SELECT * INTO old_row FROM workflow.company_opportunity WHERE id=oid AND startup_id=target FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002';END IF;
 IF (payload->>'revision')::integer IS DISTINCT FROM old_row.revision THEN RAISE EXCEPTION 'STALE_REVISION' USING ERRCODE='40001';END IF;
 IF old_row.stage IN ('WON','LOST') OR length(reason_value) NOT BETWEEN 8 AND 1000 THEN RAISE EXCEPTION 'INVALID_OPPORTUNITY_TRANSITION' USING ERRCODE='23514';END IF;
 IF nullif(payload->>'ownerId','') IS NOT NULL THEN PERFORM workflow.require_intelligence_owner(target,payload->>'ownerId');END IF;
 UPDATE workflow.company_opportunity SET owner_id=CASE WHEN payload ? 'ownerId' THEN nullif(payload->>'ownerId','') ELSE old_row.owner_id END,title=btrim(payload->>'title'),partner=coalesce(payload->>'partner',''),description=coalesce(payload->>'description',''),category=payload->>'category',priority=payload->>'priority',due_on=nullif(payload->>'dueOn','')::date,
 objective=coalesce(payload->>'objective',''),next_action=coalesce(payload->>'nextAction',''),result=coalesce(payload->>'result',''),revision=revision+1,updated_at=now() WHERE id=oid RETURNING * INTO new_row;
 INSERT INTO workflow.opportunity_event(opportunity_id,before_stage,after_stage,reason,actor_id,before_details,after_details) VALUES(oid,old_row.stage,new_row.stage,reason_value,identity.actor(),to_jsonb(old_row),to_jsonb(new_row));
 PERFORM identity.security_event('COMPANY_OPPORTUNITY_EDITED',target::text,request);
 RETURN jsonb_build_object('id',oid,'revision',new_row.revision);
END $$;

CREATE OR REPLACE FUNCTION workflow.save_company_intelligence(target uuid,rid uuid,payload jsonb,request uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE old_row workflow.company_intelligence_record;new_row workflow.company_intelligence_record;opp uuid:=nullif(payload->>'opportunityId','')::uuid;ev uuid:=nullif(payload->>'evidenceId','')::uuid;reason_value text:=btrim(coalesce(payload->>'reason','Registro inicial de inteligência'));kind_value text:=payload->>'kind';owner_value text;
BEGIN
 PERFORM workflow.require_company_relationship(target,true,true);
 IF rid IS NOT NULL THEN
 SELECT * INTO old_row FROM workflow.company_intelligence_record WHERE id=rid AND startup_id=target FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002';END IF;
 IF (payload->>'revision')::integer IS DISTINCT FROM old_row.revision THEN RAISE EXCEPTION 'STALE_REVISION' USING ERRCODE='40001';END IF;
 IF old_row.evidence_id IS NOT NULL THEN PERFORM identity.require_permission('document.read',target);END IF;
 IF old_row.kind IS DISTINCT FROM kind_value OR old_row.state IN ('CLOSED','RESOLVED','FORMALIZED') THEN RAISE EXCEPTION 'INVALID_INTELLIGENCE_STATE' USING ERRCODE='23514';END IF;
 END IF;
 owner_value:=coalesce(nullif(payload->>'ownerId',''),CASE WHEN rid IS NOT NULL THEN old_row.owner_id ELSE identity.actor() END);
 IF rid IS NULL OR owner_value IS DISTINCT FROM old_row.owner_id THEN PERFORM workflow.require_intelligence_owner(target,owner_value);END IF;
 IF length(reason_value) NOT BETWEEN 8 AND 1000 THEN RAISE EXCEPTION 'INVALID_REASON' USING ERRCODE='23514';END IF;
 IF opp IS NOT NULL AND NOT EXISTS(SELECT 1 FROM workflow.company_opportunity WHERE id=opp AND startup_id=target) THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002';END IF;
 IF ev IS NOT NULL THEN
 PERFORM identity.require_permission('document.read',target);
 IF NOT EXISTS(SELECT 1 FROM workflow.document_request d WHERE d.id=ev AND d.startup_id=target AND d.state='APPROVED' AND EXISTS(SELECT 1 FROM captacao.attachment a WHERE a.document_request_id=d.id AND a.state='CLEAN')) THEN RAISE EXCEPTION 'INVALID_INTELLIGENCE_EVIDENCE' USING ERRCODE='23514';END IF;
 END IF;
 IF (payload->>'assessment'='VALIDATED' OR payload->>'state'='FORMALIZED') AND (ev IS NULL OR payload->>'assessment'<>'VALIDATED') THEN RAISE EXCEPTION 'INVALID_INTELLIGENCE_EVIDENCE' USING ERRCODE='23514';END IF;
 IF payload->>'state' IN ('RESOLVED','FORMALIZED','CLOSED') AND length(btrim(coalesce(payload->>'result','')))<3 THEN RAISE EXCEPTION 'INVALID_INTELLIGENCE_RESULT' USING ERRCODE='23514';END IF;
 IF rid IS NULL THEN
 INSERT INTO workflow.company_intelligence_record(startup_id,kind,category,title,description,source,priority,state,assessment,due_on,opportunity_id,evidence_id,trl_level,method_version,result,owner_id,partner_contact,partner_interest,partner_competencies)
 VALUES(target,kind_value,btrim(payload->>'category'),btrim(payload->>'title'),coalesce(payload->>'description',''),btrim(payload->>'source'),payload->>'priority',payload->>'state',payload->>'assessment',nullif(payload->>'dueOn','')::date,opp,ev,CASE WHEN kind_value='TRL' THEN (payload->>'trlLevel')::integer END,coalesce(payload->>'methodVersion',''),coalesce(payload->>'result',''),owner_value,CASE WHEN kind_value='PARTNER' THEN coalesce(payload->>'partnerContact','') ELSE '' END,CASE WHEN kind_value='PARTNER' THEN coalesce(payload->>'partnerInterest','') ELSE '' END,CASE WHEN kind_value='PARTNER' THEN coalesce(payload->>'partnerCompetencies','') ELSE '' END) RETURNING * INTO new_row;
 ELSE
 UPDATE workflow.company_intelligence_record SET owner_id=owner_value,partner_contact=CASE WHEN kind_value='PARTNER' THEN coalesce(payload->>'partnerContact','') ELSE '' END,partner_interest=CASE WHEN kind_value='PARTNER' THEN coalesce(payload->>'partnerInterest','') ELSE '' END,partner_competencies=CASE WHEN kind_value='PARTNER' THEN coalesce(payload->>'partnerCompetencies','') ELSE '' END,category=btrim(payload->>'category'),title=btrim(payload->>'title'),description=coalesce(payload->>'description',''),source=btrim(payload->>'source'),priority=payload->>'priority',state=payload->>'state',assessment=payload->>'assessment',due_on=nullif(payload->>'dueOn','')::date,opportunity_id=opp,evidence_id=ev,trl_level=CASE WHEN kind_value='TRL' THEN (payload->>'trlLevel')::integer END,method_version=coalesce(payload->>'methodVersion',''),result=coalesce(payload->>'result',''),revision=revision+1,updated_at=now() WHERE id=rid RETURNING * INTO new_row;
 END IF;
 INSERT INTO workflow.company_intelligence_event(record_id,before_value,after_value,reason,actor_id) VALUES(new_row.id,CASE WHEN rid IS NOT NULL THEN to_jsonb(old_row) END,to_jsonb(new_row),reason_value,identity.actor());
 PERFORM identity.security_event('COMPANY_INTELLIGENCE_SAVED',target::text,request);
 RETURN jsonb_build_object('id',new_row.id,'revision',new_row.revision);
END $$;


CREATE OR REPLACE FUNCTION workflow.company_opportunity_page(target uuid,search_value text,stage_value text,category_value text,priority_value text,page_offset integer,anchor uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE result jsonb;today date:=(now() AT TIME ZONE 'America/Fortaleza')::date;
BEGIN
 PERFORM workflow.require_company_relationship(target,false,true);
 IF page_offset IS NULL OR page_offset<0 OR page_offset>1000000 OR page_offset%100<>0 OR search_value IS NULL OR length(search_value)>200
 OR stage_value IS NULL OR stage_value NOT IN ('','IDENTIFIED','CONTACT','NEGOTIATION','WON','LOST')
 OR category_value IS NULL OR category_value NOT IN ('','UNCLASSIFIED','PILOT','PARTNERSHIP','FUNDING','MARKET','TECHNICAL_SUPPORT','OTHER')
 OR priority_value IS NULL OR priority_value NOT IN ('','LOW','NORMAL','HIGH')
 THEN RAISE EXCEPTION 'INVALID_OPPORTUNITY_FILTER' USING ERRCODE='22023';END IF;
 IF anchor IS NOT NULL AND (page_offset<>0 OR NOT EXISTS(SELECT 1 FROM workflow.company_opportunity WHERE id=anchor AND startup_id=target)) THEN RAISE EXCEPTION 'INVALID_OPPORTUNITY_CURSOR' USING ERRCODE='22023';END IF;
 WITH scoped AS MATERIALIZED (SELECT o.* FROM workflow.company_opportunity o WHERE o.startup_id=target),
 filtered AS MATERIALIZED (SELECT o.* FROM scoped o WHERE (stage_value='' OR o.stage=stage_value) AND (category_value='' OR o.category=category_value)
 AND (priority_value='' OR o.priority=priority_value) AND (search_value='' OR strpos(lower(concat_ws(' ',o.title,o.partner,o.description,o.objective,o.next_action,o.result)),lower(search_value))>0)),
 remaining AS MATERIALIZED (SELECT o.* FROM filtered o WHERE anchor IS NULL OR (o.created_at,o.id)<(SELECT created_at,id FROM scoped WHERE id=anchor)),
 page AS (SELECT o.* FROM remaining o ORDER BY o.created_at DESC,o.id DESC LIMIT 100 OFFSET page_offset)
 SELECT jsonb_build_object('items',coalesce((SELECT jsonb_agg(to_jsonb(p)||jsonb_build_object('owner_name',(SELECT name FROM adtis.app_user WHERE id=p.owner_id),'history',coalesce((SELECT jsonb_agg(jsonb_build_object('before',e.before_stage,'after',e.after_stage,'reason',e.reason,'actor',e.actor_id,'at',e.created_at,'beforeDetails',e.before_details,'afterDetails',e.after_details) ORDER BY e.created_at,e.id) FROM workflow.opportunity_event e WHERE e.opportunity_id=p.id),'[]'::jsonb)) ORDER BY p.created_at DESC,p.id DESC) FROM page p),'[]'::jsonb),
 'offset',page_offset,'filteredCount',(SELECT count(*) FROM filtered),
 'nextOffset',CASE WHEN anchor IS NULL AND page_offset<=999900 AND (SELECT count(*) FROM filtered)>page_offset+100 THEN page_offset+100 ELSE NULL END,
 'nextCursor',CASE WHEN (SELECT count(*) FROM remaining)>page_offset+100 THEN (SELECT id FROM page ORDER BY created_at,id LIMIT 1) ELSE NULL END,
 'metrics',(SELECT jsonb_build_object('total',count(*),'identified',count(*) FILTER(WHERE stage='IDENTIFIED'),'contact',count(*) FILTER(WHERE stage='CONTACT'),'negotiation',count(*) FILTER(WHERE stage='NEGOTIATION'),'won',count(*) FILTER(WHERE stage='WON'),'lost',count(*) FILTER(WHERE stage='LOST'),'overdue',count(*) FILTER(WHERE stage NOT IN ('WON','LOST') AND due_on<today),'highPriority',count(*) FILTER(WHERE stage NOT IN ('WON','LOST') AND priority='HIGH'),'withoutDeadline',count(*) FILTER(WHERE stage NOT IN ('WON','LOST') AND due_on IS NULL)) FROM scoped))
 INTO result;
 RETURN result;
END $$;



CREATE OR REPLACE FUNCTION workflow.company_intelligence(target uuid,search_value text,kind_value text,anchor uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE doc_access boolean;
BEGIN
 PERFORM workflow.require_company_relationship(target,false,true);
 doc_access:=identity.can_startup('document.read',target);
 IF search_value IS NULL OR length(search_value)>200 OR kind_value IS NULL OR kind_value NOT IN ('','NEED','POTENTIAL','PARTNER','TRL') OR (anchor IS NOT NULL AND NOT EXISTS(SELECT 1 FROM workflow.company_intelligence_record WHERE startup_id=target AND id=anchor)) THEN RAISE EXCEPTION 'INVALID_INTELLIGENCE_FILTER' USING ERRCODE='22023';END IF;
 RETURN (WITH filtered AS MATERIALIZED(SELECT p.* FROM workflow.company_intelligence_record p WHERE p.startup_id=target AND (kind_value='' OR p.kind=kind_value) AND (search_value='' OR strpos(lower(concat_ws(' ',p.title,p.category,p.description,p.source)),lower(search_value))>0)), remaining AS MATERIALIZED(SELECT p.* FROM filtered p WHERE anchor IS NULL OR (p.created_at,p.id)<(SELECT created_at,id FROM workflow.company_intelligence_record WHERE id=anchor)), page AS (SELECT * FROM remaining ORDER BY created_at DESC,id DESC LIMIT 100) SELECT jsonb_build_object('filteredCount',(SELECT count(*) FROM filtered),'nextCursor',CASE WHEN (SELECT count(*) FROM remaining)>100 THEN (SELECT id FROM page ORDER BY created_at,id LIMIT 1) END,'items',coalesce((SELECT jsonb_agg((CASE WHEN doc_access THEN to_jsonb(p) ELSE to_jsonb(p)-'evidence_id' END)||jsonb_build_object('owner_name',(SELECT name FROM adtis.app_user WHERE id=p.owner_id),'history',coalesce((SELECT jsonb_agg(jsonb_build_object('reason',e.reason,'actor',e.actor_id,'at',e.created_at,'before',CASE WHEN doc_access THEN e.before_value ELSE e.before_value-'evidence_id' END,'after',CASE WHEN doc_access THEN e.after_value ELSE e.after_value-'evidence_id' END) ORDER BY e.created_at,e.id) FROM workflow.company_intelligence_event e WHERE e.record_id=p.id),'[]'::jsonb)) ORDER BY p.created_at DESC,p.id DESC) FROM page p),'[]'::jsonb),
 'metrics',(SELECT jsonb_build_object('total',count(*),'openNeeds',count(*) FILTER(WHERE kind='NEED' AND state='OPEN'),'resolvedNeeds',count(*) FILTER(WHERE kind='NEED' AND state='RESOLVED'),'potential',count(*) FILTER(WHERE kind='POTENTIAL' AND state='OPEN'),'formalizedPartners',count(*) FILTER(WHERE kind='PARTNER' AND state='FORMALIZED')) FROM workflow.company_intelligence_record WHERE startup_id=target),
 'trl',(SELECT jsonb_build_object('level',p.trl_level,'version',p.method_version,'source',p.source,'assessedAt',p.updated_at,'owner',p.owner_id) FROM workflow.company_intelligence_record p JOIN workflow.document_request d ON d.id=p.evidence_id AND d.startup_id=target AND d.state='APPROVED' WHERE p.startup_id=target AND p.kind='TRL' AND p.assessment='VALIDATED' AND p.state<>'CLOSED' AND doc_access AND EXISTS(SELECT 1 FROM captacao.attachment a WHERE a.document_request_id=d.id AND a.state='CLEAN') ORDER BY p.updated_at DESC,p.id DESC LIMIT 1),
 'declaredNeed',CASE WHEN identity.field_allowed(target,'PROFILE',target,'primaryNeed','read') THEN nullif(workflow.profile_data(target)->>'primaryNeed','') END,
 'timeline',coalesce((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.created_at DESC,t.id DESC) FROM (SELECT e.id,'STRATEGIC'::text kind,p.title,e.reason,e.actor_id,e.created_at FROM workflow.company_intelligence_event e JOIN workflow.company_intelligence_record p ON p.id=e.record_id WHERE p.startup_id=target UNION ALL SELECT e.id,'OPPORTUNITY',o.title,e.reason,e.actor_id,e.created_at FROM workflow.opportunity_event e JOIN workflow.company_opportunity o ON o.id=e.opportunity_id WHERE o.startup_id=target UNION ALL SELECT o.id,'OPPORTUNITY_CREATED',o.title,'Registro inicial',o.created_by,o.created_at FROM workflow.company_opportunity o WHERE o.startup_id=target ORDER BY created_at DESC,id DESC LIMIT 100)t),'[]'::jsonb)));
END $$;


ALTER FUNCTION identity.cached_response(text,uuid) RENAME TO cached_response_048;
CREATE FUNCTION identity.cached_response(route_name text,key_value uuid) RETURNS SETOF adtis.idempotency_record LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE item adtis.idempotency_record;parts text[];sid uuid;rid uuid;ev uuid;
BEGIN
 parts:=regexp_match(route_name,'^POST /api/workflow/startups/([a-f0-9-]{36})/(intelligence(/[a-f0-9-]{36})?|opportunities/[a-f0-9-]{36}/details)$');
 IF parts IS NULL THEN RETURN QUERY SELECT * FROM identity.cached_response_048(route_name,key_value);RETURN;END IF;
 sid:=parts[1]::uuid;PERFORM workflow.require_company_relationship(sid,true,true);
 SELECT * INTO item FROM adtis.idempotency_record WHERE actor_id=identity.actor() AND route=route_name AND key=key_value;
 IF NOT FOUND THEN RETURN;END IF;
 IF item.authorization_context IS DISTINCT FROM identity.snapshot()->'activeContext' THEN RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT' USING ERRCODE='23514';END IF;
 rid:=(item.response->>'id')::uuid;
 IF parts[2] LIKE 'intelligence%' THEN
 SELECT evidence_id INTO ev FROM workflow.company_intelligence_record WHERE id=rid AND startup_id=sid;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002';END IF;
 IF ev IS NOT NULL THEN PERFORM identity.require_permission('document.read',sid);END IF;
 ELSE
 IF NOT EXISTS(SELECT 1 FROM workflow.company_opportunity WHERE id=rid AND startup_id=sid) THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002';END IF;
 END IF;
 RETURN NEXT item;
END $$;
REVOKE ALL ON FUNCTION workflow.intelligence_owner_allowed(uuid,text),workflow.intelligence_owners(uuid),workflow.require_intelligence_owner(uuid,text),identity.cached_response_048(text,uuid),identity.cached_response(text,uuid) FROM PUBLIC,app_api,app_auth,app_worker;
GRANT EXECUTE ON FUNCTION workflow.intelligence_owners(uuid),identity.cached_response(text,uuid) TO app_api;
INSERT INTO adtis.schema_migration(version) VALUES('049_intelligence_responsibility');
