SET search_path=pg_catalog;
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
 AND (priority_value='' OR o.priority=priority_value) AND (search_value='' OR strpos(lower(concat_ws(' ',o.title,o.partner,o.description)),lower(search_value))>0)),
 remaining AS MATERIALIZED (SELECT o.* FROM filtered o WHERE anchor IS NULL OR (o.created_at,o.id)<(SELECT created_at,id FROM scoped WHERE id=anchor)),
 page AS (SELECT o.* FROM remaining o ORDER BY o.created_at DESC,o.id DESC LIMIT 100 OFFSET page_offset)
 SELECT jsonb_build_object('items',coalesce((SELECT jsonb_agg(to_jsonb(p)||jsonb_build_object('history',coalesce((SELECT jsonb_agg(jsonb_build_object('before',e.before_stage,'after',e.after_stage,'reason',e.reason,'actor',e.actor_id,'at',e.created_at,'beforeDetails',e.before_details,'afterDetails',e.after_details) ORDER BY e.created_at,e.id) FROM workflow.opportunity_event e WHERE e.opportunity_id=p.id),'[]'::jsonb)) ORDER BY p.created_at DESC,p.id DESC) FROM page p),'[]'::jsonb),
 'offset',page_offset,'filteredCount',(SELECT count(*) FROM filtered),
 'nextOffset',CASE WHEN anchor IS NULL AND page_offset<=999900 AND (SELECT count(*) FROM filtered)>page_offset+100 THEN page_offset+100 ELSE NULL END,
 'nextCursor',CASE WHEN (SELECT count(*) FROM remaining)>page_offset+100 THEN (SELECT id FROM page ORDER BY created_at,id LIMIT 1) ELSE NULL END,
 'metrics',(SELECT jsonb_build_object('total',count(*),'identified',count(*) FILTER(WHERE stage='IDENTIFIED'),'contact',count(*) FILTER(WHERE stage='CONTACT'),'negotiation',count(*) FILTER(WHERE stage='NEGOTIATION'),'won',count(*) FILTER(WHERE stage='WON'),'lost',count(*) FILTER(WHERE stage='LOST'),'overdue',count(*) FILTER(WHERE stage NOT IN ('WON','LOST') AND due_on<today),'highPriority',count(*) FILTER(WHERE stage NOT IN ('WON','LOST') AND priority='HIGH'),'withoutDeadline',count(*) FILTER(WHERE stage NOT IN ('WON','LOST') AND due_on IS NULL)) FROM scoped))
 INTO result;
 RETURN result;
END $$;


CREATE FUNCTION workflow.company_intelligence(target uuid,search_value text,kind_value text,anchor uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE doc_access boolean;
BEGIN
 PERFORM workflow.require_company_relationship(target,false,true);
 doc_access:=identity.can_startup('document.read',target);
 IF search_value IS NULL OR length(search_value)>200 OR kind_value IS NULL OR kind_value NOT IN ('','NEED','POTENTIAL','PARTNER','TRL') OR (anchor IS NOT NULL AND NOT EXISTS(SELECT 1 FROM workflow.company_intelligence_record WHERE startup_id=target AND id=anchor)) THEN RAISE EXCEPTION 'INVALID_INTELLIGENCE_FILTER' USING ERRCODE='22023';END IF;
 RETURN (WITH filtered AS MATERIALIZED(SELECT p.* FROM workflow.company_intelligence_record p WHERE p.startup_id=target AND (kind_value='' OR p.kind=kind_value) AND (search_value='' OR strpos(lower(concat_ws(' ',p.title,p.category,p.description,p.source)),lower(search_value))>0)), remaining AS MATERIALIZED(SELECT p.* FROM filtered p WHERE anchor IS NULL OR (p.created_at,p.id)<(SELECT created_at,id FROM workflow.company_intelligence_record WHERE id=anchor)), page AS (SELECT * FROM remaining ORDER BY created_at DESC,id DESC LIMIT 100) SELECT jsonb_build_object('filteredCount',(SELECT count(*) FROM filtered),'nextCursor',CASE WHEN (SELECT count(*) FROM remaining)>100 THEN (SELECT id FROM page ORDER BY created_at,id LIMIT 1) END,'items',coalesce((SELECT jsonb_agg((CASE WHEN doc_access THEN to_jsonb(p) ELSE to_jsonb(p)-'evidence_id' END)||jsonb_build_object('history',coalesce((SELECT jsonb_agg(jsonb_build_object('reason',e.reason,'actor',e.actor_id,'at',e.created_at) ORDER BY e.created_at,e.id) FROM workflow.company_intelligence_event e WHERE e.record_id=p.id),'[]'::jsonb)) ORDER BY p.created_at DESC,p.id DESC) FROM page p),'[]'::jsonb),
 'metrics',(SELECT jsonb_build_object('total',count(*),'openNeeds',count(*) FILTER(WHERE kind='NEED' AND state='OPEN'),'resolvedNeeds',count(*) FILTER(WHERE kind='NEED' AND state='RESOLVED'),'potential',count(*) FILTER(WHERE kind='POTENTIAL' AND state='OPEN'),'formalizedPartners',count(*) FILTER(WHERE kind='PARTNER' AND state='FORMALIZED')) FROM workflow.company_intelligence_record WHERE startup_id=target),
 'trl',(SELECT jsonb_build_object('level',p.trl_level,'version',p.method_version,'source',p.source,'assessedAt',p.updated_at,'owner',p.owner_id) FROM workflow.company_intelligence_record p JOIN workflow.document_request d ON d.id=p.evidence_id AND d.startup_id=target AND d.state='APPROVED' WHERE p.startup_id=target AND p.kind='TRL' AND p.assessment='VALIDATED' AND p.state<>'CLOSED' AND doc_access AND EXISTS(SELECT 1 FROM captacao.attachment a WHERE a.document_request_id=d.id AND a.state='CLEAN') ORDER BY p.updated_at DESC,p.id DESC LIMIT 1),
 'declaredNeed',CASE WHEN identity.field_allowed(target,'PROFILE',target,'primaryNeed','read') THEN nullif(workflow.profile_data(target)->>'primaryNeed','') END,
 'timeline',coalesce((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.created_at DESC,t.id DESC) FROM (SELECT e.id,'STRATEGIC'::text kind,p.title,e.reason,e.actor_id,e.created_at FROM workflow.company_intelligence_event e JOIN workflow.company_intelligence_record p ON p.id=e.record_id WHERE p.startup_id=target UNION ALL SELECT e.id,'OPPORTUNITY',o.title,e.reason,e.actor_id,e.created_at FROM workflow.opportunity_event e JOIN workflow.company_opportunity o ON o.id=e.opportunity_id WHERE o.startup_id=target UNION ALL SELECT o.id,'OPPORTUNITY_CREATED',o.title,'Registro inicial',o.created_by,o.created_at FROM workflow.company_opportunity o WHERE o.startup_id=target ORDER BY created_at DESC,id DESC LIMIT 100)t),'[]'::jsonb)));
END $$;

CREATE OR REPLACE FUNCTION workflow.save_company_intelligence(target uuid,rid uuid,payload jsonb,request uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE old_row workflow.company_intelligence_record;new_row workflow.company_intelligence_record;opp uuid:=nullif(payload->>'opportunityId','')::uuid;ev uuid:=nullif(payload->>'evidenceId','')::uuid;reason_value text:=btrim(coalesce(payload->>'reason','Registro inicial de inteligência'));kind_value text:=payload->>'kind';
BEGIN
 PERFORM workflow.require_company_relationship(target,true,true);
 IF rid IS NOT NULL THEN
 SELECT * INTO old_row FROM workflow.company_intelligence_record WHERE id=rid AND startup_id=target FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002';END IF;
 IF (payload->>'revision')::integer IS DISTINCT FROM old_row.revision THEN RAISE EXCEPTION 'STALE_REVISION' USING ERRCODE='40001';END IF;
 IF old_row.evidence_id IS NOT NULL THEN PERFORM identity.require_permission('document.read',target);END IF;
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

CREATE INDEX company_intelligence_created_cursor ON workflow.company_intelligence_record(startup_id,created_at DESC,id DESC);
CREATE FUNCTION workflow.intelligence_portfolio() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE today date:=(now() AT TIME ZONE 'America/Fortaleza')::date;
BEGIN
 IF identity.context() IS DISTINCT FROM 'INTERNAL' THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501';END IF;
 PERFORM identity.require_any_permission('workflow.read');
 RETURN (WITH scope AS MATERIALIZED(SELECT id FROM adtis.startup s WHERE archived_at IS NULL AND identity.can_startup('startup.read',s.id) AND identity.can_startup('workflow.read',s.id)),
 opp AS MATERIALIZED(SELECT o.* FROM workflow.company_opportunity o JOIN scope s ON s.id=o.startup_id),
 strategic AS MATERIALIZED(SELECT p.* FROM workflow.company_intelligence_record p JOIN scope s ON s.id=p.startup_id),
 transitions AS (SELECT o.id,min(e.created_at) FILTER(WHERE e.after_stage='CONTACT' AND e.before_stage<>e.after_stage) contact_at,min(e.created_at) FILTER(WHERE e.after_stage='WON' AND e.before_stage<>e.after_stage) won_at FROM opp o LEFT JOIN workflow.opportunity_event e ON e.opportunity_id=o.id GROUP BY o.id),
 months AS(SELECT generate_series(date_trunc('month',today::timestamp)-interval '11 months',date_trunc('month',today::timestamp),interval '1 month') AS month_start),
 agg AS(SELECT count(*) total,count(*) FILTER(WHERE stage='IDENTIFIED') identified,count(*) FILTER(WHERE stage='CONTACT') contact,count(*) FILTER(WHERE stage='NEGOTIATION') negotiation,count(*) FILTER(WHERE stage='WON') won,count(*) FILTER(WHERE stage='LOST') lost,count(*) FILTER(WHERE stage NOT IN ('WON','LOST') AND due_on<today) overdue,count(*) FILTER(WHERE stage NOT IN ('WON','LOST') AND due_on IS NULL) without_deadline,count(*) FILTER(WHERE stage NOT IN ('WON','LOST') AND priority='HIGH') high_priority FROM opp)
 SELECT jsonb_build_object('asOf',now(),'companies',(SELECT count(*) FROM scope),'opportunities',(SELECT to_jsonb(agg) FROM agg),
 'conversion',(SELECT CASE WHEN won+lost>0 THEN round(100.0*won/(won+lost),2) END FROM agg),
 'avgContactDays',(SELECT round(avg(extract(epoch FROM (t.contact_at-o.created_at))/86400)::numeric,2) FROM opp o JOIN transitions t ON t.id=o.id WHERE t.contact_at>=o.created_at),
 'avgWonDays',(SELECT round(avg(extract(epoch FROM (t.won_at-o.created_at))/86400)::numeric,2) FROM opp o JOIN transitions t ON t.id=o.id WHERE t.won_at>=o.created_at),
 'strategic',(SELECT jsonb_build_object('openNeeds',count(*) FILTER(WHERE kind='NEED' AND state='OPEN'),'resolvedNeeds',count(*) FILTER(WHERE kind='NEED' AND state='RESOLVED'),'potential',count(*) FILTER(WHERE kind='POTENTIAL' AND state='OPEN'),'formalizedPartners',count(*) FILTER(WHERE kind='PARTNER' AND state='FORMALIZED')) FROM strategic),
 'monthly',(SELECT jsonb_agg(jsonb_build_object('month',to_char(m.month_start,'YYYY-MM'),'created',(SELECT count(*) FROM opp o WHERE date_trunc('month',o.created_at AT TIME ZONE 'America/Fortaleza')=m.month_start),'won',(SELECT count(*) FROM transitions t WHERE date_trunc('month',t.won_at AT TIME ZONE 'America/Fortaleza')=m.month_start)) ORDER BY m.month_start) FROM months m)));
END $$;
REVOKE ALL ON FUNCTION workflow.company_opportunity_page(uuid,text,text,text,text,integer,uuid),workflow.company_intelligence(uuid,text,text,uuid),workflow.intelligence_portfolio() FROM PUBLIC,app_api,app_auth,app_worker;
GRANT EXECUTE ON FUNCTION workflow.company_opportunity_page(uuid,text,text,text,text,integer,uuid),workflow.company_intelligence(uuid,text,text,uuid),workflow.intelligence_portfolio() TO app_api;
INSERT INTO adtis.schema_migration(version) VALUES('048_intelligence_portfolio_cursor');
