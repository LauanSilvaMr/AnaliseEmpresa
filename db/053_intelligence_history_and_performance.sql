SET search_path=pg_catalog;
CREATE OR REPLACE FUNCTION workflow.intelligence_portfolio(filters jsonb) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE today date:=(now() AT TIME ZONE 'America/Fortaleza')::date;
 city_filter text:=coalesce(filters->>'city','');sector_filter text:=coalesce(filters->>'sector','');vertical_filter text:=coalesce(filters->>'vertical','');route_filter text:=coalesce(filters->>'route','');trl_filter text:=coalesce(filters->>'trl','');category_filter text:=coalesce(filters->>'category','');priority_filter text:=coalesce(filters->>'priority','');owner_filter text:=coalesce(filters->>'owner','');stage_filter text:=coalesce(filters->>'stage','');from_date date:=nullif(filters->>'from','')::date;to_date date:=nullif(filters->>'to','')::date;
 global_startup boolean;global_workflow boolean;global_eval boolean;global_doc boolean;
BEGIN
 IF identity.context() IS DISTINCT FROM 'INTERNAL' THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501';END IF;
 PERFORM identity.require_any_permission('workflow.read');
 IF filters IS NULL OR jsonb_typeof(filters)<>'object' OR EXISTS(SELECT 1 FROM jsonb_each(filters) j WHERE j.key NOT IN ('city','sector','vertical','route','trl','category','priority','owner','stage','from','to') OR jsonb_typeof(j.value)<>'string' OR length(j.value#>>'{}')>200) OR route_filter NOT IN ('','Converter','Desenvolver','Conectar','Nutrir','UNKNOWN') OR trl_filter NOT IN ('','1','2','3','4','5','6','7','8','9','UNKNOWN') OR priority_filter NOT IN ('','LOW','NORMAL','HIGH') OR stage_filter NOT IN ('','IDENTIFIED','CONTACT','NEGOTIATION','WON','LOST','OPEN','FORMALIZED','RESOLVED','CLOSED') OR (from_date IS NOT NULL AND to_date IS NOT NULL AND from_date>to_date) THEN RAISE EXCEPTION 'INVALID_PORTFOLIO_FILTER' USING ERRCODE='22023';END IF;
 -- Fast path has the same predicates as identity.can_startup for non-analyst global assignments.
 SELECT coalesce(bool_or('startup.read'=ANY(actions)),false),coalesce(bool_or('workflow.read'=ANY(actions)),false),coalesce(bool_or('evaluation.read'=ANY(actions) OR 'ranking.read'=ANY(actions)),false),coalesce(bool_or('document.read'=ANY(actions)),false)
 INTO global_startup,global_workflow,global_eval,global_doc FROM identity.effective_assignments(identity.actor()) WHERE context='INTERNAL' AND scope_type='GLOBAL' AND role<>'ANALISTA';
 RETURN (WITH base AS MATERIALIZED(
 SELECT s.id,s.city,s.sector,coalesce(nullif(coalesce(p.data->>'verticals',li.profile->>'verticals'),''),'Não informada') vertical,
 (CASE WHEN global_eval THEN true ELSE identity.can_startup('evaluation.read',s.id) OR identity.can_startup('ranking.read',s.id) END) eval_access,
 (CASE WHEN global_doc THEN true ELSE identity.can_startup('document.read',s.id) END) doc_access
 FROM adtis.startup s LEFT JOIN workflow.company_profile p ON p.startup_id=s.id LEFT JOIN adtis.startup_legal_identity li ON li.startup_id=s.id
 WHERE s.archived_at IS NULL AND (CASE WHEN global_startup THEN true ELSE identity.can_startup('startup.read',s.id) END) AND (CASE WHEN global_workflow THEN true ELSE identity.can_startup('workflow.read',s.id) END)
 AND (city_filter='' OR lower(btrim(s.city))=lower(btrim(city_filter))) AND (sector_filter='' OR lower(btrim(s.sector))=lower(btrim(sector_filter)))),
 publications AS MATERIALIZED(SELECT DISTINCT ON(e.startup_id) e.startup_id,e.result->>'status' status,EXISTS(SELECT 1 FROM adtis.analysis a WHERE a.id=e.analysis_id AND a.superseded_by IS NULL AND a.state NOT IN ('SUBSTITUIDA','REPROVADA_TRIAGEM')) current_analysis FROM adtis.disec_evaluation e JOIN base b ON b.id=e.startup_id AND b.eval_access JOIN adtis.disec_approval ap ON ap.evaluation_id=e.id JOIN workflow.result_release rel ON rel.evaluation_id=e.id WHERE e.completed_at IS NOT NULL AND e.result->>'complete'='true' ORDER BY e.startup_id,rel.published_at DESC,e.created_at DESC,e.id DESC),
 trls AS MATERIALIZED(SELECT DISTINCT ON(p.startup_id) p.startup_id,p.assessment,p.state,p.evidence_id,p.trl_level FROM workflow.company_intelligence_record p JOIN base b ON b.id=p.startup_id AND b.doc_access WHERE p.kind='TRL' ORDER BY p.startup_id,p.updated_at DESC,p.id DESC),
 enriched AS MATERIALIZED(SELECT b.*,pub.status route,pub.current_analysis,
 CASE WHEN b.doc_access AND tr.assessment='VALIDATED' AND tr.state<>'CLOSED' AND EXISTS(SELECT 1 FROM workflow.document_request d WHERE d.id=tr.evidence_id AND d.startup_id=b.id AND d.state='APPROVED' AND (d.valid_until IS NULL OR d.valid_until>=today) AND EXISTS(SELECT 1 FROM captacao.attachment a WHERE a.document_request_id=d.id AND a.state='CLEAN') AND NOT EXISTS(SELECT 1 FROM workflow.document_request s WHERE s.previous_document_id=d.id AND s.state='APPROVED')) THEN tr.trl_level END trl
 FROM base b LEFT JOIN publications pub ON pub.startup_id=b.id LEFT JOIN trls tr ON tr.startup_id=b.id),
 scope AS MATERIALIZED(SELECT * FROM enriched WHERE (vertical_filter='' OR lower(btrim(vertical))=lower(btrim(vertical_filter))) AND (route_filter='' OR coalesce(route,'UNKNOWN')=route_filter) AND (trl_filter='' OR coalesce(trl::text,'UNKNOWN')=trl_filter)),
 opp_base AS MATERIALIZED(SELECT o.* FROM workflow.company_opportunity o JOIN scope s ON s.id=o.startup_id WHERE (category_filter='' OR lower(o.category)=lower(category_filter)) AND (priority_filter='' OR o.priority=priority_filter) AND (owner_filter='' OR o.owner_id=owner_filter) AND (stage_filter='' OR o.stage=stage_filter)),
 st_base AS MATERIALIZED(SELECT p.* FROM workflow.company_intelligence_record p JOIN scope s ON s.id=p.startup_id WHERE (category_filter='' OR lower(p.category)=lower(category_filter)) AND (priority_filter='' OR p.priority=priority_filter) AND (owner_filter='' OR p.owner_id=owner_filter) AND (stage_filter='' OR p.state=stage_filter)),
 opp AS MATERIALIZED(SELECT * FROM opp_base WHERE (from_date IS NULL OR (created_at AT TIME ZONE 'America/Fortaleza')::date>=from_date) AND (to_date IS NULL OR (created_at AT TIME ZONE 'America/Fortaleza')::date<=to_date)),
 strategic AS MATERIALIZED(SELECT * FROM st_base WHERE (from_date IS NULL OR (created_at AT TIME ZONE 'America/Fortaleza')::date>=from_date) AND (to_date IS NULL OR (created_at AT TIME ZONE 'America/Fortaleza')::date<=to_date)),
 transitions AS (SELECT o.id,min(e.created_at) FILTER(WHERE e.after_stage='CONTACT' AND e.before_stage<>e.after_stage) contact_at,min(e.created_at) FILTER(WHERE e.after_stage='NEGOTIATION' AND e.before_stage<>e.after_stage) negotiation_at,min(e.created_at) FILTER(WHERE e.after_stage='WON' AND e.before_stage<>e.after_stage) won_at FROM opp o LEFT JOIN workflow.opportunity_event e ON e.opportunity_id=o.id GROUP BY o.id),
 agg AS (SELECT count(*) total,count(*) FILTER(WHERE stage='IDENTIFIED') identified,count(*) FILTER(WHERE stage='CONTACT') contact,count(*) FILTER(WHERE stage='NEGOTIATION') negotiation,count(*) FILTER(WHERE stage='WON') won,count(*) FILTER(WHERE stage='LOST') lost,count(*) FILTER(WHERE stage NOT IN ('WON','LOST') AND due_on<today) overdue,count(*) FILTER(WHERE stage NOT IN ('WON','LOST') AND due_on IS NULL) without_deadline,count(*) FILTER(WHERE stage NOT IN ('WON','LOST') AND priority='HIGH') high_priority,count(*) FILTER(WHERE stage NOT IN ('WON','LOST') AND owner_id IS NULL) unassigned FROM opp),
 months AS (SELECT generate_series(date_trunc('month',coalesce(to_date,today)::timestamp)-interval '11 months',date_trunc('month',coalesce(to_date,today)::timestamp),interval '1 month') month_start),
 monthly_created AS(SELECT date_trunc('month',created_at AT TIME ZONE 'America/Fortaleza') month_start,count(*) n FROM opp GROUP BY 1),
 monthly_won AS(SELECT date_trunc('month',won_at AT TIME ZONE 'America/Fortaleza') month_start,count(*) n FROM transitions WHERE won_at IS NOT NULL GROUP BY 1)
 SELECT jsonb_build_object('asOf',now(),'filters',filters,'companies',(SELECT count(*) FROM scope),
 'evaluated',(SELECT count(*) FROM scope WHERE route IS NOT NULL),'unpublished',(SELECT count(*) FROM scope WHERE route IS NULL AND eval_access),'publicationUnknown',(SELECT count(*) FROM scope WHERE NOT eval_access),
 'currentConverter',(SELECT count(*) FROM scope WHERE route='Converter' AND current_analysis),
 'cities',(SELECT coalesce(jsonb_object_agg(k,n),'{}'::jsonb) FROM (SELECT coalesce(nullif(city,''),'Não informada') k,count(*) n FROM scope GROUP BY 1)x),
 'sectors',(SELECT coalesce(jsonb_object_agg(k,n),'{}'::jsonb) FROM (SELECT coalesce(nullif(sector,''),'Não informado') k,count(*) n FROM scope GROUP BY 1)x),
 'verticals',(SELECT coalesce(jsonb_object_agg(k,n),'{}'::jsonb) FROM (SELECT vertical k,count(*) n FROM scope GROUP BY 1)x),
 'routes',(SELECT coalesce(jsonb_object_agg(k,n),'{}'::jsonb) FROM (SELECT coalesce(route,'UNKNOWN') k,count(*) n FROM scope GROUP BY 1)x),
 'trl',(SELECT coalesce(jsonb_object_agg(k,n),'{}'::jsonb) FROM (SELECT coalesce(trl::text,'UNKNOWN') k,count(*) n FROM scope GROUP BY 1)x),
 'opportunities',(SELECT to_jsonb(agg)||jsonb_build_object('categories',(SELECT coalesce(jsonb_object_agg(k,n),'{}'::jsonb) FROM (SELECT category k,count(*) n FROM opp GROUP BY category)x),'priorities',(SELECT coalesce(jsonb_object_agg(k,n),'{}'::jsonb) FROM (SELECT priority k,count(*) n FROM opp GROUP BY priority)x)) FROM agg),
 'conversion',(SELECT CASE WHEN won+lost>0 THEN round(100.0*won/(won+lost),2) END FROM agg),
 'avgContactDays',(SELECT round(avg(extract(epoch FROM (t.contact_at-o.created_at))/86400)::numeric,2) FROM opp o JOIN transitions t ON t.id=o.id WHERE t.contact_at>=o.created_at),
 'avgNegotiationDays',(SELECT round(avg(extract(epoch FROM (t.negotiation_at-o.created_at))/86400)::numeric,2) FROM opp o JOIN transitions t ON t.id=o.id WHERE t.negotiation_at>=o.created_at),
 'avgWonDays',(SELECT round(avg(extract(epoch FROM (t.won_at-o.created_at))/86400)::numeric,2) FROM opp o JOIN transitions t ON t.id=o.id WHERE t.won_at>=o.created_at),
 'strategic',(SELECT jsonb_build_object('openNeeds',count(*) FILTER(WHERE kind='NEED' AND state='OPEN'),'criticalNeeds',count(*) FILTER(WHERE kind='NEED' AND state='OPEN' AND priority='HIGH'),'resolvedNeeds',count(*) FILTER(WHERE kind='NEED' AND state='RESOLVED'),'potential',count(*) FILTER(WHERE kind='POTENTIAL' AND state='OPEN'),'potentialPartners',count(*) FILTER(WHERE kind='PARTNER' AND state='OPEN'),'negotiatingPartners',count(*) FILTER(WHERE kind='PARTNER' AND state='NEGOTIATION'),'formalizedPartners',count(*) FILTER(WHERE kind='PARTNER' AND state='FORMALIZED'),'linkedInstitutions',count(DISTINCT partner_id)) FROM strategic),
 'registeredPartners',(SELECT count(*) FROM workflow.institutional_partner WHERE active),
 'needCategories',(SELECT coalesce(jsonb_object_agg(k,n),'{}'::jsonb) FROM (SELECT category k,count(*) n FROM strategic WHERE kind='NEED' AND state='OPEN' GROUP BY category)x),
 'previousPeriod',CASE WHEN from_date IS NOT NULL AND to_date IS NOT NULL THEN jsonb_build_object('from',from_date-(to_date-from_date+1),'to',from_date-1,'opportunities',(SELECT count(*) FROM opp_base WHERE (created_at AT TIME ZONE 'America/Fortaleza')::date BETWEEN from_date-(to_date-from_date+1) AND from_date-1),'strategic',(SELECT count(*) FROM st_base WHERE (created_at AT TIME ZONE 'America/Fortaleza')::date BETWEEN from_date-(to_date-from_date+1) AND from_date-1)) END,
 'monthly',(SELECT jsonb_agg(jsonb_build_object('month',to_char(m.month_start,'YYYY-MM'),'created',coalesce(c.n,0),'won',coalesce(w.n,0)) ORDER BY m.month_start) FROM months m LEFT JOIN monthly_created c USING(month_start) LEFT JOIN monthly_won w USING(month_start))));
END $$;
REVOKE ALL ON FUNCTION workflow.intelligence_portfolio(jsonb) FROM PUBLIC,app_api,app_auth,app_worker;
GRANT EXECUTE ON FUNCTION workflow.intelligence_portfolio(jsonb) TO app_api;

-- Historical observations are not a substitute for current, authorized evidence.
CREATE INDEX institutional_partner_event_recent ON workflow.institutional_partner_event(partner_id,created_at DESC,id DESC);
ALTER FUNCTION workflow.intelligence_insights(uuid) RENAME TO intelligence_insights_052;
CREATE FUNCTION workflow.intelligence_insights(target uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE v jsonb;events jsonb;
BEGIN
 v:=workflow.intelligence_insights_052(target);
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.at DESC,x.id DESC),'[]'::jsonb) INTO events FROM (
 SELECT e.id,e.record_id,e.created_at at,e.actor_id,e.reason,e.after_value->>'category' category,e.after_value->>'method_version' method_version,
 (e.before_value->>'trl_level')::int previous_level,(e.after_value->>'trl_level')::int level,e.before_value->>'assessment' previous_assessment,e.after_value->>'assessment' assessment,e.after_value->>'state' state,
 CASE WHEN e.before_value->>'method_version'=e.after_value->>'method_version' AND e.before_value->>'category'=e.after_value->>'category' THEN (e.after_value->>'trl_level')::int-(e.before_value->>'trl_level')::int END delta
 FROM workflow.company_intelligence_event e JOIN workflow.company_intelligence_record r ON r.id=e.record_id WHERE r.startup_id=target AND r.kind='TRL' AND (e.before_value IS NULL OR (e.before_value->'trl_level',e.before_value->'assessment',e.before_value->'state',e.before_value->'method_version',e.before_value->'category',e.before_value->'evidence_id') IS DISTINCT FROM (e.after_value->'trl_level',e.after_value->'assessment',e.after_value->'state',e.after_value->'method_version',e.after_value->'category',e.after_value->'evidence_id')) ORDER BY e.created_at DESC,e.id DESC LIMIT 100
 )x;
 RETURN v||jsonb_build_object('trlEvents',events);
END $$;
-- No evidence identifiers or private snapshots in the directory history response.
ALTER FUNCTION workflow.partner_directory(text,uuid) RENAME TO partner_directory_052;
CREATE FUNCTION workflow.partner_directory(q text,anchor uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE v jsonb;
BEGIN
 v:=workflow.partner_directory_052(q,anchor);
 IF coalesce((v->>'canManage')::boolean,false) THEN
 SELECT jsonb_set(v,'{items}',coalesce(jsonb_agg(p.item||jsonb_build_object('history',(SELECT coalesce(jsonb_agg(to_jsonb(e) ORDER BY e.at DESC,e.id DESC),'[]'::jsonb) FROM (SELECT id,created_at at,reason,actor_id FROM workflow.institutional_partner_event WHERE partner_id=(p.item->>'id')::uuid ORDER BY created_at DESC,id DESC LIMIT 30)e)) ORDER BY p.ord),'[]'::jsonb)) INTO v FROM jsonb_array_elements(v->'items') WITH ORDINALITY p(item,ord);
 END IF;RETURN v;
END $$;
REVOKE ALL ON FUNCTION workflow.intelligence_insights_052(uuid),workflow.partner_directory_052(text,uuid),workflow.intelligence_insights(uuid),workflow.partner_directory(text,uuid) FROM PUBLIC,app_api,app_auth,app_worker;
GRANT EXECUTE ON FUNCTION workflow.intelligence_insights(uuid),workflow.partner_directory(text,uuid) TO app_api;
INSERT INTO adtis.schema_migration(version) VALUES('053_intelligence_history_and_performance');
