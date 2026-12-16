SET search_path=pg_catalog;

CREATE TABLE captacao.child_opportunity (
  instance_id text NOT NULL,
  person_id uuid NOT NULL,
  state text NOT NULL DEFAULT 'IDENTIFIED' CHECK (state IN ('IDENTIFIED','TRIAGE','CONTACT','ANALYSIS','CONVERTED','DISCARDED')),
  priority text NOT NULL CHECK (priority IN ('HIGH','NORMAL','LOW')),
  priority_reason text NOT NULL,
  owner_id text REFERENCES adtis.app_user(id),
  company_id uuid REFERENCES adtis.startup(id) ON DELETE SET NULL,
  company_opportunity_id uuid UNIQUE REFERENCES workflow.company_opportunity(id) ON DELETE SET NULL,
  source_revision integer NOT NULL,
  next_action text NOT NULL DEFAULT '',
  due_on date,
  interested boolean,
  revision integer NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(instance_id,person_id),
  FOREIGN KEY(instance_id,person_id) REFERENCES captacao.child_diagnostic(instance_id,person_id) ON DELETE CASCADE
);
CREATE INDEX child_opportunity_work_queue ON captacao.child_opportunity(state,priority,owner_id,due_on);
CREATE TABLE captacao.child_opportunity_event (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  instance_id text NOT NULL,
  person_id uuid NOT NULL,
  actor_id text REFERENCES adtis.app_user(id),
  before_state text,
  after_state text NOT NULL,
  reason text NOT NULL,
  contact_channel text,
  request_key uuid,
  payload_hash text CHECK (payload_hash IS NULL OR payload_hash ~ '^[0-9a-f]{64}$'),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(instance_id,person_id,actor_id,request_key),
  FOREIGN KEY(instance_id,person_id) REFERENCES captacao.child_opportunity(instance_id,person_id) ON DELETE CASCADE
);
CREATE INDEX child_opportunity_history ON captacao.child_opportunity_event(instance_id,person_id,occurred_at DESC,id DESC);
ALTER TABLE captacao.child_opportunity ENABLE ROW LEVEL SECURITY;
ALTER TABLE captacao.child_opportunity FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_only ON captacao.child_opportunity TO app_migrator USING(true) WITH CHECK(true);
ALTER TABLE captacao.child_opportunity_event ENABLE ROW LEVEL SECURITY;
ALTER TABLE captacao.child_opportunity_event FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_only ON captacao.child_opportunity_event TO app_migrator USING(true) WITH CHECK(true);
REVOKE ALL ON TABLE captacao.child_opportunity,captacao.child_opportunity_event FROM PUBLIC,app_api,app_auth,app_worker;

CREATE FUNCTION captacao.seed_child_opportunity(source captacao.child_diagnostic) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE
  score integer := (source.resultado->>'percentual')::integer;
  priority_value text := CASE WHEN score<35 THEN 'HIGH' WHEN score<60 THEN 'NORMAL' ELSE 'LOW' END;
  classification text := CASE WHEN score<35 THEN 'Resultado externo abaixo de 35%.'
                             WHEN score<60 THEN 'Resultado externo entre 35% e 59%.'
                             ELSE 'Resultado externo a partir de 60%.' END;
BEGIN
  IF source.stage<>5 THEN RETURN; END IF;
  INSERT INTO captacao.child_opportunity(instance_id,person_id,priority,priority_reason,source_revision)
  VALUES(source.instance_id,source.person_id,priority_value,classification,source.revision)
  ON CONFLICT DO NOTHING;
  IF FOUND THEN
    INSERT INTO captacao.child_opportunity_event(instance_id,person_id,after_state,reason)
    VALUES(source.instance_id,source.person_id,'IDENTIFIED','Diagnóstico externo concluído. '||classification);
  END IF;
END $$;

CREATE FUNCTION captacao.child_opportunity_on_completion() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
  PERFORM captacao.seed_child_opportunity(NEW);
  RETURN NEW;
END $$;
CREATE TRIGGER child_opportunity_on_completion
AFTER INSERT OR UPDATE OF stage ON captacao.child_diagnostic
FOR EACH ROW WHEN (NEW.stage=5) EXECUTE FUNCTION captacao.child_opportunity_on_completion();
DO $$
DECLARE source captacao.child_diagnostic;
BEGIN
  FOR source IN SELECT * FROM captacao.child_diagnostic WHERE stage=5 LOOP
    PERFORM captacao.seed_child_opportunity(source);
  END LOOP;
END $$;

CREATE FUNCTION captacao.can_own_child_opportunity(account text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM identity.effective_assignments(account) a
    WHERE a.context='INTERNAL' AND a.scope_type='GLOBAL' AND 'captacao.read'=ANY(a.actions)
  )
$$;

CREATE FUNCTION captacao.child_opportunity_owners() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
  IF NOT identity.can('captacao.assign') THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
  RETURN coalesce((SELECT jsonb_agg(to_jsonb(owner) ORDER BY owner.name,owner.id) FROM (
    SELECT u.id,u.name FROM adtis.app_user u WHERE u.active AND captacao.can_own_child_opportunity(u.id)
    ORDER BY u.name,u.id LIMIT 250
  ) owner),'[]'::jsonb);
END $$;

CREATE FUNCTION captacao.child_opportunity_company_search(phrase text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
  IF NOT identity.can('captacao.assign') THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
  RETURN coalesce((SELECT jsonb_agg(to_jsonb(company) ORDER BY company.name,company.id) FROM (
    SELECT s.id,s.name,s.city,s.sector FROM adtis.startup s
    WHERE s.archived_at IS NULL AND char_length(phrase) BETWEEN 2 AND 120
      AND strpos(lower(s.name),lower(phrase))>0
      AND identity.can_startup('workflow.manage',s.id)
    ORDER BY s.name,s.id LIMIT 25
  ) company),'[]'::jsonb);
END $$;

CREATE FUNCTION captacao.child_opportunity_view(target_instance text,target_person uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE view_data jsonb;
BEGIN
  PERFORM identity.require_permission('captacao.read');
  SELECT jsonb_build_object(
    'state',o.state,'priority',o.priority,'priorityReason',o.priority_reason,
    'ownerId',o.owner_id,'ownerName',u.name,'dueOn',o.due_on,'nextAction',o.next_action,'interested',o.interested,
    'revision',o.revision,'sourceRevision',o.source_revision,
    'companyId',CASE WHEN identity.can_startup('workflow.read',o.company_id) THEN o.company_id END,
    'companyName',CASE WHEN identity.can_startup('workflow.read',o.company_id) THEN s.name END,
    'companyOpportunityId',CASE WHEN identity.can_startup('workflow.read',o.company_id) THEN o.company_opportunity_id END,
    'history',coalesce((SELECT jsonb_agg(to_jsonb(e) ORDER BY e."occurredAt" DESC,e.id DESC) FROM (
      SELECT e.id,e.before_state AS "beforeState",e.after_state AS "afterState",e.reason,e.contact_channel AS "channel",
        e.occurred_at AS "occurredAt",a.name AS "actor"
      FROM captacao.child_opportunity_event e LEFT JOIN adtis.app_user a ON a.id=e.actor_id
      WHERE e.instance_id=o.instance_id AND e.person_id=o.person_id ORDER BY e.occurred_at DESC,e.id DESC LIMIT 50
    ) e),'[]'::jsonb)
  ) INTO view_data FROM captacao.child_opportunity o
  LEFT JOIN adtis.app_user u ON u.id=o.owner_id LEFT JOIN adtis.startup s ON s.id=o.company_id
  WHERE o.instance_id=target_instance AND o.person_id=target_person;
  RETURN view_data;
END $$;

CREATE FUNCTION captacao.update_child_opportunity(target_instance text,target_person uuid,patch jsonb,request uuid,request_key_value uuid,content_hash text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE
  old_row captacao.child_opportunity;
  state_value text;
  owner_value text;
  company_value uuid;
  opportunity_id uuid;
  source_version integer;
  linked_version integer;
  allowed text[];
  prior_hash text;
BEGIN
  PERFORM identity.require_permission('captacao.assign');
  SELECT * INTO old_row FROM captacao.child_opportunity
  WHERE instance_id=target_instance AND person_id=target_person FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002'; END IF;
  SELECT e.payload_hash INTO prior_hash FROM captacao.child_opportunity_event e
  WHERE e.instance_id=target_instance AND e.person_id=target_person
    AND e.actor_id=identity.actor() AND e.request_key=request_key_value;
  IF FOUND THEN
    IF prior_hash<>content_hash THEN RAISE EXCEPTION 'CHILD_OPPORTUNITY_REPLAY_CONFLICT' USING ERRCODE='23514'; END IF;
    IF patch->>'state' IN ('CONVERTED','DISCARDED') THEN PERFORM identity.require_permission('captacao.decide'); END IF;
    RETURN captacao.child_opportunity_view(target_instance,target_person);
  END IF;
  IF (patch->>'revision')::integer IS DISTINCT FROM old_row.revision THEN
    RAISE EXCEPTION 'STALE_REVISION' USING ERRCODE='40001';
  END IF;
  IF old_row.state='CONVERTED' THEN RAISE EXCEPTION 'CHILD_OPPORTUNITY_CONVERTED' USING ERRCODE='23514'; END IF;

  state_value:=coalesce(patch->>'state',old_row.state);
  owner_value:=CASE WHEN patch ? 'ownerId' THEN nullif(patch->>'ownerId','') ELSE old_row.owner_id END;
  company_value:=CASE WHEN patch ? 'companyId' THEN (patch->>'companyId')::uuid ELSE old_row.company_id END;
  IF owner_value IS DISTINCT FROM old_row.owner_id AND owner_value IS NOT NULL AND NOT captacao.can_own_child_opportunity(owner_value)
    THEN RAISE EXCEPTION 'INVALID_CHILD_OPPORTUNITY_OWNER' USING ERRCODE='23514'; END IF;
  IF company_value IS DISTINCT FROM old_row.company_id THEN
    IF old_row.company_id IS NOT NULL THEN PERFORM identity.require_permission('workflow.manage',old_row.company_id); END IF;
    IF company_value IS NOT NULL THEN PERFORM identity.require_permission('workflow.manage',company_value); END IF;
  END IF;

  IF state_value<>old_row.state THEN
    allowed:=CASE old_row.state
      WHEN 'IDENTIFIED' THEN ARRAY['TRIAGE','DISCARDED']
      WHEN 'TRIAGE' THEN ARRAY['CONTACT','DISCARDED']
      WHEN 'CONTACT' THEN ARRAY['ANALYSIS','DISCARDED']
      WHEN 'ANALYSIS' THEN ARRAY['CONVERTED','DISCARDED']
      WHEN 'DISCARDED' THEN ARRAY['TRIAGE']
      ELSE ARRAY[]::text[] END;
    IF NOT state_value=ANY(allowed) THEN RAISE EXCEPTION 'INVALID_CHILD_OPPORTUNITY_STATE' USING ERRCODE='23514'; END IF;
    IF state_value IN ('CONVERTED','DISCARDED') THEN PERFORM identity.require_permission('captacao.decide'); END IF;
    IF state_value='CONVERTED' THEN
      IF company_value IS NULL THEN RAISE EXCEPTION 'CHILD_OPPORTUNITY_NEEDS_COMPANY' USING ERRCODE='23514'; END IF;
      PERFORM identity.require_permission('workflow.manage',company_value);
      SELECT revision INTO source_version FROM captacao.child_diagnostic
      WHERE instance_id=target_instance AND person_id=target_person;
      SELECT (workflow.create_company_opportunity(company_value,jsonb_build_object(
        'title','Oportunidade de diagnóstico externo','category','UNCLASSIFIED','priority',old_row.priority,
        'objective','Avaliar encaminhamentos a partir do diagnóstico externo autorizado.'
      ),request)->>'id')::uuid INTO opportunity_id;
      linked_version:=source_version;
    END IF;
  END IF;

  UPDATE captacao.child_opportunity
  SET state=state_value,owner_id=owner_value,company_id=company_value,
    company_opportunity_id=coalesce(opportunity_id,company_opportunity_id),
    source_revision=coalesce(linked_version,source_revision),
    next_action=CASE WHEN patch ? 'nextAction' THEN patch->>'nextAction' ELSE next_action END,
    due_on=CASE WHEN patch ? 'dueOn' THEN (patch->>'dueOn')::date ELSE due_on END,
    interested=CASE WHEN patch ? 'interested' THEN (patch->>'interested')::boolean ELSE interested END,
    revision=revision+1,updated_at=now()
  WHERE instance_id=target_instance AND person_id=target_person;
  INSERT INTO captacao.child_opportunity_event(
    instance_id,person_id,actor_id,before_state,after_state,reason,contact_channel,request_key,payload_hash
  ) VALUES(target_instance,target_person,identity.actor(),old_row.state,state_value,patch->>'reason',patch->>'contactChannel',
    request_key_value,content_hash);
  PERFORM identity.security_event('CHILD_OPPORTUNITY_UPDATED','CHILD_OPPORTUNITY',request);
  RETURN captacao.child_opportunity_view(target_instance,target_person);
END $$;

CREATE OR REPLACE FUNCTION captacao.child_match_diagnostic(
  diagnostic captacao.child_diagnostic, filters jsonb, period_start timestamptz, period_end timestamptz
) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT (filters->>'instance' IS NULL OR diagnostic.instance_id=filters->>'instance')
    AND (filters->>'version' IS NULL OR diagnostic.form_version=filters->>'version')
    AND (filters->>'stage' IS NULL OR diagnostic.stage=(filters->>'stage')::smallint)
    AND (filters->>'sector' IS NULL OR lower(diagnostic.stages#>>'{1,dados,setor}')=lower(filters->>'sector'))
    AND (filters->>'size' IS NULL OR lower(diagnostic.stages#>>'{1,dados,porte}')=lower(filters->>'size'))
    AND (filters->>'level' IS NULL OR diagnostic.resultado->>'nivel'=filters->>'level')
    AND (
      NOT (filters ?| ARRAY['opportunityState','owner'])
      OR EXISTS (
        SELECT 1 FROM captacao.child_opportunity o
        WHERE o.instance_id=diagnostic.instance_id AND o.person_id=diagnostic.person_id
          AND (filters->>'opportunityState' IS NULL OR o.state=filters->>'opportunityState')
          AND (filters->>'owner' IS NULL OR o.owner_id=filters->>'owner')
      )
    )
    AND (
      NOT (filters ?| ARRAY['origin','campaign','device'])
      OR EXISTS (
        SELECT 1 FROM captacao.child_visitor v JOIN captacao.child_signal e USING(instance_id,visitor_id)
        WHERE v.instance_id=diagnostic.instance_id AND v.person_id=diagnostic.person_id AND e.event_type='entrada'
          AND e.occurred_at>=period_start AND e.occurred_at<period_end
          AND (filters->>'origin' IS NULL OR e.metadata->>'origin'=filters->>'origin')
          AND (filters->>'campaign' IS NULL OR e.metadata->>'campaign'=filters->>'campaign')
          AND (filters->>'device' IS NULL OR e.metadata->>'device'=filters->>'device')
      )
    );
$$;

CREATE FUNCTION captacao.child_opportunity_rollup(period_start timestamptz,period_end timestamptz,filters jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
  PERFORM identity.require_permission('captacao.read');
  RETURN coalesce((SELECT jsonb_object_agg(state,total) FROM (
    SELECT o.state,count(*) total
    FROM captacao.child_opportunity o JOIN captacao.child_diagnostic d USING(instance_id,person_id)
    WHERE d.updated_at>=period_start AND d.updated_at<period_end
      AND captacao.child_match_diagnostic(d,filters,period_start,period_end)
    GROUP BY o.state
  ) counts),'{}'::jsonb);
END $$;

REVOKE ALL ON FUNCTION captacao.seed_child_opportunity(captacao.child_diagnostic),captacao.child_opportunity_on_completion(),
  captacao.can_own_child_opportunity(text),captacao.child_opportunity_owners(),captacao.child_opportunity_company_search(text),
  captacao.child_opportunity_rollup(timestamptz,timestamptz,jsonb),
  captacao.child_opportunity_view(text,uuid),captacao.update_child_opportunity(text,uuid,jsonb,uuid,uuid,text)
FROM PUBLIC,app_api,app_auth,app_worker;
GRANT EXECUTE ON FUNCTION captacao.child_opportunity_owners(),captacao.child_opportunity_company_search(text),
  captacao.child_opportunity_rollup(timestamptz,timestamptz,jsonb),
  captacao.child_opportunity_view(text,uuid),captacao.update_child_opportunity(text,uuid,jsonb,uuid,uuid,text) TO app_api;
INSERT INTO adtis.schema_migration(version) VALUES('065_child_opportunities');
