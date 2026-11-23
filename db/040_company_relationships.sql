SET search_path=pg_catalog;
-- Persisted company conversations and opportunities. No direct app_api table access:
-- all reads and writes run through SECURITY DEFINER functions with current-context checks.
CREATE TABLE workflow.company_message (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 startup_id uuid NOT NULL REFERENCES adtis.startup(id) ON DELETE CASCADE,
 author_id text NOT NULL REFERENCES adtis.app_user(id),
 author_context text NOT NULL CHECK (author_context IN ('INTERNAL','ENTERPRISE')),
 body text NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 3000),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX company_message_startup_time ON workflow.company_message(startup_id,created_at DESC,id DESC);
CREATE TABLE workflow.company_opportunity (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 startup_id uuid NOT NULL REFERENCES adtis.startup(id) ON DELETE CASCADE,
 title text NOT NULL CHECK (length(btrim(title)) BETWEEN 3 AND 180),
 partner text NOT NULL DEFAULT '' CHECK (length(partner)<=140),
 description text NOT NULL DEFAULT '' CHECK (length(description)<=2000),
 stage text NOT NULL DEFAULT 'IDENTIFIED' CHECK (stage IN ('IDENTIFIED','CONTACT','NEGOTIATION','WON','LOST')),
 due_on date,
 created_by text NOT NULL REFERENCES adtis.app_user(id),
 revision integer NOT NULL DEFAULT 1,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX company_opportunity_startup_state ON workflow.company_opportunity(startup_id,stage,created_at DESC);
CREATE TABLE workflow.opportunity_event (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 opportunity_id uuid NOT NULL REFERENCES workflow.company_opportunity(id) ON DELETE CASCADE,
 before_stage text NOT NULL,
 after_stage text NOT NULL,
 reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 8 AND 1000),
 actor_id text NOT NULL REFERENCES adtis.app_user(id),
 created_at timestamptz NOT NULL DEFAULT now()
);
DO $$ DECLARE item text; BEGIN
 FOREACH item IN ARRAY ARRAY['company_message','company_opportunity','opportunity_event'] LOOP
  EXECUTE format('ALTER TABLE workflow.%I ENABLE ROW LEVEL SECURITY',item);
  EXECUTE format('ALTER TABLE workflow.%I FORCE ROW LEVEL SECURITY',item);
  EXECUTE format('CREATE POLICY owner_only ON workflow.%I TO app_migrator USING(true) WITH CHECK(true)',item);
  EXECUTE format('REVOKE ALL ON workflow.%I FROM PUBLIC,app_api,app_auth,app_worker',item);
 END LOOP;
END $$;

CREATE FUNCTION workflow.require_company_relationship(target uuid,writing boolean DEFAULT false,internal_only boolean DEFAULT false)
RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM adtis.startup s WHERE s.id=target AND s.archived_at IS NULL)
 THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002'; END IF;
 IF identity.context()='INTERNAL' THEN
  IF NOT identity.can_startup(CASE WHEN writing THEN 'workflow.manage' ELSE 'workflow.read' END,target)
  THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 ELSIF identity.context()='ENTERPRISE' AND NOT internal_only THEN
  IF (identity.snapshot() #>> '{activeContext,startupId}') IS DISTINCT FROM target::text
   OR NOT identity.can(CASE WHEN writing THEN 'enterprise.workflow.write' ELSE 'enterprise.workflow.read' END,target)
  THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 ELSE RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501';
 END IF;
END $$;

CREATE FUNCTION workflow.list_company_messages(target uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 PERFORM workflow.require_company_relationship(target);
 RETURN coalesce((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.created_at,t.id) FROM (
  SELECT m.id,m.author_id,coalesce(u.name,'Usuário') author_name,m.author_context,m.body,m.created_at
  FROM workflow.company_message m LEFT JOIN adtis.app_user u ON u.id=m.author_id
  WHERE m.startup_id=target ORDER BY m.created_at DESC,m.id DESC LIMIT 100
 )t),'[]'::jsonb);
END $$;

CREATE FUNCTION workflow.post_company_message(target uuid,message_body text,request uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE new_id uuid;stamp timestamptz;
BEGIN
 PERFORM workflow.require_company_relationship(target,true);
 IF message_body IS NULL OR length(btrim(message_body)) NOT BETWEEN 1 AND 3000
 THEN RAISE EXCEPTION 'INVALID_MESSAGE' USING ERRCODE='23514'; END IF;
 INSERT INTO workflow.company_message(startup_id,author_id,author_context,body)
 VALUES(target,identity.actor(),identity.context(),btrim(message_body))
 RETURNING id,created_at INTO new_id,stamp;
 PERFORM identity.security_event('COMPANY_MESSAGE_SENT',target::text,request);
 RETURN jsonb_build_object('id',new_id,'created_at',stamp);
END $$;

CREATE FUNCTION workflow.list_company_opportunities(target uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 PERFORM workflow.require_company_relationship(target,false,true);
 RETURN coalesce((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.created_at DESC,t.id DESC) FROM (
  SELECT o.id,o.title,o.partner,o.description,o.stage,o.due_on,o.created_by,o.revision,o.created_at,o.updated_at,
   coalesce((SELECT jsonb_agg(jsonb_build_object('before',e.before_stage,'after',e.after_stage,'reason',e.reason,'actor',e.actor_id,'at',e.created_at) ORDER BY e.created_at)
    FROM workflow.opportunity_event e WHERE e.opportunity_id=o.id),'[]'::jsonb) history
  FROM workflow.company_opportunity o WHERE o.startup_id=target
  ORDER BY o.created_at DESC,o.id DESC LIMIT 100
 )t),'[]'::jsonb);
END $$;

CREATE FUNCTION workflow.create_company_opportunity(target uuid,payload jsonb,request uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE new_id uuid;title_value text:=btrim(coalesce(payload->>'title',''));partner_value text:=btrim(coalesce(payload->>'partner',''));
 description_value text:=btrim(coalesce(payload->>'description',''));date_value date;
BEGIN
 PERFORM workflow.require_company_relationship(target,true,true);
 IF length(title_value) NOT BETWEEN 3 AND 180 OR length(partner_value)>140 OR length(description_value)>2000
 THEN RAISE EXCEPTION 'INVALID_OPPORTUNITY' USING ERRCODE='23514'; END IF;
 IF nullif(payload->>'dueOn','') IS NOT NULL THEN date_value:=(payload->>'dueOn')::date; END IF;
 INSERT INTO workflow.company_opportunity(startup_id,title,partner,description,due_on,created_by)
 VALUES(target,title_value,partner_value,description_value,date_value,identity.actor()) RETURNING id INTO new_id;
 PERFORM identity.security_event('COMPANY_OPPORTUNITY_CREATED',target::text,request);
 RETURN jsonb_build_object('id',new_id);
END $$;

CREATE FUNCTION workflow.change_company_opportunity(target uuid,oid uuid,next_stage text,expected_revision integer,reason_value text,request uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE old_row workflow.company_opportunity;
BEGIN
 PERFORM workflow.require_company_relationship(target,true,true);
 SELECT * INTO old_row FROM workflow.company_opportunity WHERE id=oid AND startup_id=target FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002'; END IF;
 IF expected_revision IS DISTINCT FROM old_row.revision
 THEN RAISE EXCEPTION 'STALE_REVISION' USING ERRCODE='40001'; END IF;
 IF next_stage NOT IN ('IDENTIFIED','CONTACT','NEGOTIATION','WON','LOST')
  OR next_stage=old_row.stage OR old_row.stage IN ('WON','LOST')
  OR reason_value IS NULL OR length(btrim(reason_value)) NOT BETWEEN 8 AND 1000
 THEN RAISE EXCEPTION 'INVALID_OPPORTUNITY_TRANSITION' USING ERRCODE='23514'; END IF;
 UPDATE workflow.company_opportunity SET stage=next_stage,revision=revision+1,updated_at=now() WHERE id=oid;
 INSERT INTO workflow.opportunity_event(opportunity_id,before_stage,after_stage,reason,actor_id)
 VALUES(oid,old_row.stage,next_stage,btrim(reason_value),identity.actor());
 PERFORM identity.security_event('COMPANY_OPPORTUNITY_CHANGED',target::text,request);
 RETURN jsonb_build_object('id',oid,'stage',next_stage,'revision',old_row.revision+1);
END $$;

CREATE FUNCTION workflow.company_engagement(target uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 PERFORM workflow.require_company_relationship(target,false,true);
 RETURN jsonb_build_object(
  'openTasks',(SELECT count(*) FROM workflow.task t JOIN workflow.plan p ON p.id=t.plan_id WHERE p.startup_id=target AND t.state NOT IN ('DONE','CANCELLED')),
  'completedTasks',(SELECT count(*) FROM workflow.task t JOIN workflow.plan p ON p.id=t.plan_id WHERE p.startup_id=target AND t.state='DONE'),
  'overdueTasks',(SELECT count(*) FROM workflow.task t JOIN workflow.plan p ON p.id=t.plan_id WHERE p.startup_id=target AND t.state NOT IN ('DONE','CANCELLED') AND t.due_at<now()),
  'messages30',(SELECT count(*) FROM workflow.company_message m WHERE m.startup_id=target AND m.created_at>=now()-interval '30 days'),
  'interactions30',(SELECT count(*) FROM workflow.interaction i JOIN workflow.plan p ON p.id=i.plan_id WHERE p.startup_id=target AND i.created_at>=now()-interval '30 days'),
  'meetings30',(SELECT count(*) FROM workflow.meeting m JOIN workflow.plan p ON p.id=m.plan_id WHERE p.startup_id=target AND m.state='COMPLETED' AND m.created_at>=now()-interval '30 days'),
  'activeOpportunities',(SELECT count(*) FROM workflow.company_opportunity o WHERE o.startup_id=target AND o.stage NOT IN ('WON','LOST')),
  'timeline',coalesce((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.created_at DESC,t.kind) FROM (
   SELECT 'MESSAGE'::text kind,'Mensagem registrada'::text title,m.created_at FROM workflow.company_message m WHERE m.startup_id=target
   UNION ALL SELECT 'INTERACTION',i.kind,i.created_at FROM workflow.interaction i JOIN workflow.plan p ON p.id=i.plan_id WHERE p.startup_id=target
   UNION ALL SELECT 'MEETING',m.title,m.created_at FROM workflow.meeting m JOIN workflow.plan p ON p.id=m.plan_id WHERE p.startup_id=target
   UNION ALL SELECT 'OPPORTUNITY',o.title,o.created_at FROM workflow.company_opportunity o WHERE o.startup_id=target
   ORDER BY created_at DESC LIMIT 25
  )t),'[]'::jsonb)
 );
END $$;

-- Recheck current access before returning cached mutations after a role or company-context change.
ALTER FUNCTION identity.cached_response(text,uuid) RENAME TO cached_response_039;
CREATE FUNCTION identity.cached_response(route_name text,key_value uuid)
RETURNS SETOF adtis.idempotency_record LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE ids text[];sid uuid;
BEGIN
 ids:=regexp_match(route_name,'^POST /api/workflow/startups/([a-f0-9-]{36})/(messages|opportunities)(/[a-f0-9-]{36}/state)?$');
 IF ids IS NULL THEN RETURN QUERY SELECT * FROM identity.cached_response_039(route_name,key_value); RETURN; END IF;
 sid:=ids[1]::uuid;
 PERFORM workflow.require_company_relationship(sid,true,ids[2]='opportunities');
 RETURN QUERY SELECT * FROM adtis.idempotency_record WHERE actor_id=identity.actor() AND route=route_name AND key=key_value;
END $$;

REVOKE ALL ON FUNCTION workflow.require_company_relationship(uuid,boolean,boolean) FROM PUBLIC,app_api,app_auth,app_worker;
GRANT EXECUTE ON FUNCTION workflow.list_company_messages(uuid),workflow.post_company_message(uuid,text,uuid),
 workflow.list_company_opportunities(uuid),workflow.create_company_opportunity(uuid,jsonb,uuid),
 workflow.change_company_opportunity(uuid,uuid,text,integer,text,uuid),workflow.company_engagement(uuid) TO app_api;
INSERT INTO adtis.schema_migration(version) VALUES('040_company_relationships');
