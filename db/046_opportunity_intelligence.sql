SET search_path=pg_catalog;
ALTER TABLE workflow.company_opportunity
 ADD COLUMN category text NOT NULL DEFAULT 'UNCLASSIFIED' CHECK(category IN ('UNCLASSIFIED','PILOT','PARTNERSHIP','FUNDING','MARKET','TECHNICAL_SUPPORT','OTHER')),
 ADD COLUMN priority text NOT NULL DEFAULT 'NORMAL' CHECK(priority IN ('LOW','NORMAL','HIGH'));
CREATE INDEX company_opportunity_cursor_idx ON workflow.company_opportunity(startup_id,created_at DESC,id DESC);
CREATE INDEX opportunity_event_history_idx ON workflow.opportunity_event(opportunity_id,created_at,id);
CREATE OR REPLACE FUNCTION workflow.create_company_opportunity(target uuid,payload jsonb,request uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE new_id uuid;title_value text:=btrim(coalesce(payload->>'title',''));partner_value text:=btrim(coalesce(payload->>'partner',''));
 description_value text:=btrim(coalesce(payload->>'description',''));date_value date;
 category_value text:=coalesce(payload->>'category','UNCLASSIFIED');priority_value text:=coalesce(payload->>'priority','NORMAL');
BEGIN
 PERFORM workflow.require_company_relationship(target,true,true);
 IF length(title_value) NOT BETWEEN 3 AND 180 OR length(partner_value)>140 OR length(description_value)>2000
 OR category_value NOT IN ('UNCLASSIFIED','PILOT','PARTNERSHIP','FUNDING','MARKET','TECHNICAL_SUPPORT','OTHER') OR priority_value NOT IN ('LOW','NORMAL','HIGH')
 THEN RAISE EXCEPTION 'INVALID_OPPORTUNITY' USING ERRCODE='23514';END IF;
 IF nullif(payload->>'dueOn','') IS NOT NULL THEN date_value:=(payload->>'dueOn')::date;END IF;
 INSERT INTO workflow.company_opportunity(startup_id,title,partner,description,due_on,created_by,category,priority)
 VALUES(target,title_value,partner_value,description_value,date_value,identity.actor(),category_value,priority_value) RETURNING id INTO new_id;
 PERFORM identity.security_event('COMPANY_OPPORTUNITY_CREATED',target::text,request);
 RETURN jsonb_build_object('id',new_id);
END $$;
CREATE FUNCTION workflow.company_opportunity_page(target uuid,search_value text,stage_value text,category_value text,priority_value text,page_offset integer) RETURNS jsonb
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
 SELECT jsonb_build_object('items',coalesce((SELECT jsonb_agg(to_jsonb(p)||jsonb_build_object('history',coalesce((SELECT jsonb_agg(jsonb_build_object('before',e.before_stage,'after',e.after_stage,'reason',e.reason,'actor',e.actor_id,'at',e.created_at) ORDER BY e.created_at,e.id) FROM workflow.opportunity_event e WHERE e.opportunity_id=p.id),'[]'::jsonb)) ORDER BY p.created_at DESC,p.id DESC) FROM page p),'[]'::jsonb),
 'offset',page_offset,'filteredCount',(SELECT count(*) FROM filtered),
 'nextOffset',CASE WHEN page_offset<=999900 AND (SELECT count(*) FROM filtered)>page_offset+100 THEN page_offset+100 ELSE NULL END,
 'metrics',(SELECT jsonb_build_object('total',count(*),'identified',count(*) FILTER(WHERE stage='IDENTIFIED'),'contact',count(*) FILTER(WHERE stage='CONTACT'),'negotiation',count(*) FILTER(WHERE stage='NEGOTIATION'),'won',count(*) FILTER(WHERE stage='WON'),'lost',count(*) FILTER(WHERE stage='LOST'),'overdue',count(*) FILTER(WHERE stage NOT IN ('WON','LOST') AND due_on<today),'highPriority',count(*) FILTER(WHERE stage NOT IN ('WON','LOST') AND priority='HIGH'),'withoutDeadline',count(*) FILTER(WHERE stage NOT IN ('WON','LOST') AND due_on IS NULL)) FROM scoped))
 INTO result;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION workflow.company_opportunity_page(uuid,text,text,text,text,integer) FROM PUBLIC,app_auth,app_worker;
GRANT EXECUTE ON FUNCTION workflow.company_opportunity_page(uuid,text,text,text,text,integer) TO app_api;
INSERT INTO adtis.schema_migration(version) VALUES('046_opportunity_intelligence');
