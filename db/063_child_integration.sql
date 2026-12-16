SET search_path=pg_catalog;

CREATE TABLE captacao.child_instance (
  id text PRIMARY KEY CHECK (id ~ '^[a-z0-9][a-z0-9_-]{0,39}$'),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  last_pruned_at timestamptz
);
CREATE TABLE captacao.child_attempt (
  instance_id text NOT NULL REFERENCES captacao.child_instance(id) ON DELETE CASCADE,
  request_id uuid NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (instance_id,request_id)
);
CREATE TABLE captacao.child_delivery (
  instance_id text NOT NULL REFERENCES captacao.child_instance(id) ON DELETE CASCADE,
  idem text NOT NULL,
  payload_hash text NOT NULL CHECK (payload_hash ~ '^[0-9a-f]{64}$'),
  received_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (instance_id,idem)
);
CREATE TABLE captacao.child_form (
  instance_id text NOT NULL REFERENCES captacao.child_instance(id) ON DELETE CASCADE,
  form_version text NOT NULL,
  questions jsonb NOT NULL CHECK (jsonb_typeof(questions)='array'),
  received_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (instance_id,form_version)
);
CREATE TABLE captacao.child_diagnostic (
  instance_id text NOT NULL,
  person_id uuid NOT NULL,
  form_version text NOT NULL,
  stage smallint NOT NULL CHECK (stage BETWEEN 1 AND 5),
  revision integer NOT NULL CHECK (revision>0),
  updated_at timestamptz NOT NULL,
  identity_data jsonb NOT NULL,
  consent jsonb NOT NULL,
  email_verified_at timestamptz,
  stages jsonb NOT NULL,
  resultado jsonb,
  PRIMARY KEY (instance_id,person_id),
  FOREIGN KEY (instance_id,form_version) REFERENCES captacao.child_form(instance_id,form_version),
  CHECK ((stage=5) = (resultado IS NOT NULL))
);
CREATE TABLE captacao.child_diagnostic_revision (
  instance_id text NOT NULL,
  person_id uuid NOT NULL,
  revision integer NOT NULL,
  updated_at timestamptz NOT NULL,
  snapshot jsonb NOT NULL,
  PRIMARY KEY (instance_id,person_id,revision),
  FOREIGN KEY (instance_id,person_id) REFERENCES captacao.child_diagnostic(instance_id,person_id) ON DELETE CASCADE
);
CREATE TABLE captacao.child_deleted_person (
  instance_id text NOT NULL REFERENCES captacao.child_instance(id) ON DELETE CASCADE,
  person_id uuid NOT NULL,
  expires_at timestamptz NOT NULL,
  PRIMARY KEY (instance_id,person_id)
);
CREATE TABLE captacao.child_deleted_visitor (
  instance_id text NOT NULL REFERENCES captacao.child_instance(id) ON DELETE CASCADE,
  visitor_id uuid NOT NULL,
  expires_at timestamptz NOT NULL,
  PRIMARY KEY (instance_id,visitor_id)
);
CREATE TABLE captacao.child_visitor (
  instance_id text NOT NULL REFERENCES captacao.child_instance(id) ON DELETE CASCADE,
  visitor_id uuid NOT NULL,
  person_id uuid,
  consent_version text NOT NULL,
  consented_at timestamptz NOT NULL,
  revoked_at timestamptz,
  last_seen_at timestamptz NOT NULL,
  PRIMARY KEY (instance_id,visitor_id)
);
CREATE TABLE captacao.child_session (
  instance_id text NOT NULL,
  session_id uuid NOT NULL,
  visitor_id uuid NOT NULL,
  revision integer NOT NULL,
  stage smallint CHECK (stage BETWEEN 1 AND 5),
  started_at timestamptz NOT NULL,
  last_seen_at timestamptz NOT NULL,
  active_seconds integer NOT NULL,
  consent_version text NOT NULL,
  consented_at timestamptz NOT NULL,
  stage_seconds jsonb NOT NULL,
  question_seconds jsonb NOT NULL,
  PRIMARY KEY (instance_id,session_id),
  FOREIGN KEY (instance_id,visitor_id) REFERENCES captacao.child_visitor(instance_id,visitor_id) ON DELETE CASCADE
);
CREATE TABLE captacao.child_signal (
  instance_id text NOT NULL REFERENCES captacao.child_instance(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('eventos','presenca')),
  item_id uuid NOT NULL,
  visitor_id uuid,
  session_id uuid,
  occurred_at timestamptz NOT NULL,
  stage smallint NOT NULL CHECK (stage BETWEEN 1 AND 5),
  event_type text,
  active boolean,
  consent_version text,
  consented_at timestamptz,
  metadata jsonb NOT NULL,
  PRIMARY KEY (instance_id,kind,item_id),
  FOREIGN KEY (instance_id,visitor_id) REFERENCES captacao.child_visitor(instance_id,visitor_id) ON DELETE CASCADE,
  CHECK ((visitor_id IS NULL) = (session_id IS NULL)),
  CHECK ((visitor_id IS NULL) = (consented_at IS NULL) AND (consented_at IS NULL) = (consent_version IS NULL)),
  CHECK ((kind='presenca') = (active IS NOT NULL))
);
CREATE INDEX child_instance_maintenance ON captacao.child_instance(last_pruned_at NULLS FIRST);
CREATE INDEX child_attempt_retention ON captacao.child_attempt(instance_id,received_at);
CREATE INDEX child_delivery_retention ON captacao.child_delivery(instance_id,received_at);
CREATE INDEX child_deleted_person_retention ON captacao.child_deleted_person(instance_id,expires_at);
CREATE INDEX child_deleted_visitor_retention ON captacao.child_deleted_visitor(instance_id,expires_at);
CREATE INDEX child_diagnostic_period ON captacao.child_diagnostic(instance_id,updated_at,person_id);
CREATE INDEX child_visitor_person ON captacao.child_visitor(instance_id,person_id) WHERE person_id IS NOT NULL;
CREATE INDEX child_visitor_retention ON captacao.child_visitor(instance_id,last_seen_at);
CREATE INDEX child_session_live ON captacao.child_session(instance_id,last_seen_at);
CREATE INDEX child_session_visitor ON captacao.child_session(instance_id,visitor_id);
CREATE INDEX child_signal_period ON captacao.child_signal(instance_id,occurred_at,kind);
CREATE INDEX child_signal_visitor ON captacao.child_signal(instance_id,visitor_id);
CREATE INDEX child_signal_session ON captacao.child_signal(instance_id,session_id,visitor_id)
  WHERE session_id IS NOT NULL;

DO $$
DECLARE relation text;
BEGIN
  FOREACH relation IN ARRAY ARRAY[
    'child_instance','child_attempt','child_delivery','child_form','child_diagnostic',
    'child_diagnostic_revision','child_deleted_person','child_deleted_visitor','child_visitor',
    'child_session','child_signal'
  ] LOOP
    EXECUTE format('ALTER TABLE captacao.%I ENABLE ROW LEVEL SECURITY',relation);
    EXECUTE format('ALTER TABLE captacao.%I FORCE ROW LEVEL SECURITY',relation);
    EXECUTE format('CREATE POLICY owner_only ON captacao.%I TO app_migrator USING (true) WITH CHECK (true)',relation);
    EXECUTE format('REVOKE ALL ON TABLE captacao.%I FROM PUBLIC,app_api,app_auth,app_worker',relation);
  END LOOP;
END $$;

CREATE FUNCTION captacao.prune_child_telemetry(child_instance_id text, cutoff timestamptz) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  DELETE FROM captacao.child_attempt WHERE instance_id=child_instance_id AND received_at<cutoff-interval '1 day';
  DELETE FROM captacao.child_delivery WHERE instance_id=child_instance_id AND received_at<cutoff-interval '31 days';
  DELETE FROM captacao.child_signal WHERE instance_id=child_instance_id AND occurred_at<cutoff-interval '30 days';
  DELETE FROM captacao.child_session WHERE instance_id=child_instance_id AND last_seen_at<cutoff-interval '30 days';
  DELETE FROM captacao.child_visitor WHERE instance_id=child_instance_id AND last_seen_at<cutoff-interval '30 days';
  DELETE FROM captacao.child_deleted_person WHERE instance_id=child_instance_id AND expires_at<=cutoff;
  DELETE FROM captacao.child_deleted_visitor WHERE instance_id=child_instance_id AND expires_at<=cutoff;
  UPDATE captacao.child_instance SET last_pruned_at=cutoff WHERE id=child_instance_id;
$$;

CREATE FUNCTION captacao.prune_idle_child_telemetry() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE selected_instance text;
BEGIN
  SELECT id INTO selected_instance FROM captacao.child_instance
  WHERE last_pruned_at IS NULL OR last_pruned_at<now()-interval '1 day'
  ORDER BY last_pruned_at NULLS FIRST FOR UPDATE SKIP LOCKED LIMIT 1;
  IF FOUND THEN PERFORM captacao.prune_child_telemetry(selected_instance,now()); END IF;
END $$;

CREATE FUNCTION captacao.record_child_signal(child_instance_id text, packet_kind text, item jsonb) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE
  visitor uuid := (item->>'visitante_id')::uuid;
  person uuid := (item->>'pessoa_id')::uuid;
  session_value uuid := (item->>'sessao_id')::uuid;
  signal_at timestamptz := coalesce((item->>'em')::timestamptz,(item->>'ultimo_sinal')::timestamptz);
  accepted_at timestamptz := (item->'consentimento'->>'em')::timestamptz;
  term_version text := item->'consentimento'->>'versao';
  known captacao.child_visitor;
  prior_signal captacao.child_signal;
  prior_session captacao.child_session;
  record_id uuid := (item->>'item_id')::uuid;
  reported_stage smallint := (item->>'etapa')::smallint;
  reported_type text := item->>'tipo';
  reported_active boolean := (item->>'ativo')::integer::boolean;
  metadata_value jsonb := jsonb_strip_nulls(jsonb_build_object(
    'action',item->>'valor','device',item->>'dispositivo','origin',item->>'origem','campaign',item->>'campanha'
  ));
BEGIN
  IF record_id IS NOT NULL THEN
    SELECT * INTO prior_signal FROM captacao.child_signal s
    WHERE s.instance_id=child_instance_id AND s.kind=packet_kind AND s.item_id=record_id;
    IF FOUND THEN
      IF (prior_signal.visitor_id,prior_signal.session_id,prior_signal.occurred_at,prior_signal.stage,
          prior_signal.event_type,prior_signal.active,prior_signal.consent_version,prior_signal.consented_at,prior_signal.metadata)
         IS DISTINCT FROM (visitor,session_value,signal_at,reported_stage,reported_type,reported_active,term_version,accepted_at,metadata_value)
      THEN RAISE EXCEPTION 'CHILD_SIGNAL_CONFLICT' USING ERRCODE='23514'; END IF;
      RETURN false;
    END IF;
  END IF;

  IF visitor IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM captacao.child_deleted_visitor d
               WHERE d.instance_id=child_instance_id AND d.visitor_id=visitor)
      OR EXISTS (SELECT 1 FROM captacao.child_deleted_person d
                 WHERE d.instance_id=child_instance_id AND d.person_id=person)
    THEN RETURN false; END IF;
    SELECT * INTO prior_session FROM captacao.child_session s
    WHERE s.instance_id=child_instance_id AND s.session_id=session_value;
    IF (prior_session.visitor_id IS NOT NULL AND prior_session.visitor_id<>visitor) OR EXISTS (
      SELECT 1 FROM captacao.child_signal s WHERE s.instance_id=child_instance_id AND s.session_id=session_value
        AND s.visitor_id<>visitor
    ) THEN RAISE EXCEPTION 'CHILD_SESSION_CONFLICT' USING ERRCODE='23514'; END IF;

    IF packet_kind='sessoes' AND prior_session.revision IS NOT NULL THEN
      IF prior_session.revision>(item->>'revisao')::integer THEN RETURN false; END IF;
      IF prior_session.started_at<>(item->>'inicio')::timestamptz OR prior_session.last_seen_at>signal_at
      THEN RAISE EXCEPTION 'CHILD_SESSION_CONFLICT' USING ERRCODE='23514'; END IF;
      IF prior_session.revision=(item->>'revisao')::integer THEN
        IF (prior_session.stage,prior_session.last_seen_at,prior_session.active_seconds,prior_session.consent_version,
            prior_session.consented_at,prior_session.stage_seconds,prior_session.question_seconds)
           IS DISTINCT FROM ((item->>'etapa_atual')::smallint,signal_at,(item->>'ativo_seg')::integer,term_version,
            accepted_at,item->'tempos_etapa',item->'tempos_pergunta')
        THEN RAISE EXCEPTION 'CHILD_SESSION_CONFLICT' USING ERRCODE='23514'; END IF;
        RETURN false;
      END IF;
    END IF;

    SELECT * INTO known FROM captacao.child_visitor v
      WHERE v.instance_id=child_instance_id AND v.visitor_id=visitor;
    IF known.person_id IS NOT NULL AND person IS NOT NULL AND known.person_id<>person THEN
      RAISE EXCEPTION 'CHILD_VISITOR_CONFLICT' USING ERRCODE='23514';
    END IF;
    IF known.consented_at=accepted_at AND known.consent_version<>term_version THEN
      RAISE EXCEPTION 'CHILD_CONSENT_CONFLICT' USING ERRCODE='23514';
    END IF;
    IF known.consented_at>accepted_at THEN RETURN false; END IF;
    IF reported_type='consentimento_revogado' THEN
      -- Revocation must survive even when it arrives before the first batch.
      INSERT INTO captacao.child_visitor AS v(
        instance_id,visitor_id,person_id,consent_version,consented_at,revoked_at,last_seen_at
      ) VALUES(child_instance_id,visitor,person,term_version,accepted_at,signal_at,signal_at)
      ON CONFLICT (instance_id,visitor_id) DO UPDATE SET
        person_id=coalesce(v.person_id,excluded.person_id),
        consent_version=excluded.consent_version,consented_at=excluded.consented_at,
        revoked_at=greatest(v.revoked_at,excluded.revoked_at),
        last_seen_at=greatest(v.last_seen_at,excluded.last_seen_at);
    ELSE
      IF known.revoked_at>=accepted_at THEN RETURN false; END IF;
      INSERT INTO captacao.child_visitor AS v(
        instance_id,visitor_id,person_id,consent_version,consented_at,last_seen_at
      ) VALUES(child_instance_id,visitor,person,term_version,accepted_at,signal_at)
      ON CONFLICT (instance_id,visitor_id) DO UPDATE SET
        person_id=coalesce(v.person_id,excluded.person_id),
        consent_version=excluded.consent_version,consented_at=excluded.consented_at,
        last_seen_at=greatest(v.last_seen_at,excluded.last_seen_at);
    END IF;
  END IF;

  IF packet_kind='sessoes' THEN
    INSERT INTO captacao.child_session AS s(
      instance_id,session_id,visitor_id,revision,stage,started_at,last_seen_at,active_seconds,consent_version,consented_at,stage_seconds,question_seconds
    ) VALUES (
      child_instance_id,session_value,visitor,(item->>'revisao')::integer,(item->>'etapa_atual')::smallint,
      (item->>'inicio')::timestamptz,signal_at,(item->>'ativo_seg')::integer,term_version,accepted_at,
      item->'tempos_etapa',item->'tempos_pergunta'
    )
    ON CONFLICT (instance_id,session_id) DO UPDATE SET
      revision=excluded.revision,stage=excluded.stage,last_seen_at=excluded.last_seen_at,
      active_seconds=excluded.active_seconds,consent_version=excluded.consent_version,consented_at=excluded.consented_at,
      stage_seconds=excluded.stage_seconds,question_seconds=excluded.question_seconds
    WHERE s.revision<excluded.revision AND s.last_seen_at<=excluded.last_seen_at
      AND s.started_at=excluded.started_at AND s.visitor_id=excluded.visitor_id;
    RETURN FOUND;
  END IF;

  INSERT INTO captacao.child_signal(instance_id,kind,item_id,visitor_id,session_id,occurred_at,stage,event_type,active,consent_version,consented_at,metadata)
  VALUES(child_instance_id,packet_kind,record_id,visitor,session_value,
    signal_at,reported_stage,reported_type,reported_active,term_version,accepted_at,metadata_value);
  RETURN FOUND;
END $$;

CREATE FUNCTION captacao.receive_child_packet(
  child_instance_id text, attempt uuid, delivery_key text, content_hash text, packet_kind text, resource_id text, payload jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE
  previous_hash text;
  previous_questions jsonb;
  previous_snapshot jsonb;
  previous_diagnostic captacao.child_diagnostic;
  person uuid;
  recorded_at timestamptz := now();
  new_revision integer;
  item jsonb;
  added integer := 0;
BEGIN
  -- Locking this row serializes operations in an instance, including tombstone and consent checks.
  INSERT INTO captacao.child_instance(id,last_seen_at) VALUES(child_instance_id,recorded_at)
  ON CONFLICT (id) DO UPDATE SET last_seen_at=greatest(child_instance.last_seen_at,excluded.last_seen_at);

  INSERT INTO captacao.child_attempt(instance_id,request_id) VALUES(child_instance_id,attempt) ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN RETURN jsonb_build_object('error','replay'); END IF;
  SELECT payload_hash INTO previous_hash FROM captacao.child_delivery
  WHERE instance_id=child_instance_id AND idem=delivery_key;
  IF FOUND THEN
    IF previous_hash<>content_hash THEN RETURN jsonb_build_object('error','conflict'); END IF;
    RETURN jsonb_build_object('applied',false,'duplicate',true);
  END IF;

  IF packet_kind='formulario' THEN
    SELECT questions INTO previous_questions FROM captacao.child_form
    WHERE instance_id=child_instance_id AND form_version=resource_id;
    IF FOUND AND previous_questions<>payload->'perguntas' THEN
      RETURN jsonb_build_object('error','conflict');
    END IF;
    INSERT INTO captacao.child_form(instance_id,form_version,questions)
    VALUES(child_instance_id,resource_id,payload->'perguntas') ON CONFLICT DO NOTHING;
    added := FOUND::integer;
  ELSIF packet_kind='diagnostico' THEN
    person := resource_id::uuid;
    IF EXISTS (SELECT 1 FROM captacao.child_deleted_person d
               WHERE d.instance_id=child_instance_id AND d.person_id=person) THEN
      RETURN jsonb_build_object('error','deleted');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM captacao.child_form f WHERE f.instance_id=child_instance_id
                   AND f.form_version=payload->>'form_versao') THEN
      RETURN jsonb_build_object('error','catalog');
    END IF;
    new_revision := (payload->>'versao')::integer;
    SELECT * INTO previous_diagnostic FROM captacao.child_diagnostic d
    WHERE d.instance_id=child_instance_id AND d.person_id=person;
    SELECT d.snapshot INTO previous_snapshot FROM captacao.child_diagnostic_revision d
    WHERE d.instance_id=child_instance_id AND d.person_id=person AND d.revision=new_revision;
    IF FOUND AND previous_snapshot<>payload THEN RETURN jsonb_build_object('error','conflict'); END IF;

    IF previous_diagnostic.revision IS NULL OR new_revision>previous_diagnostic.revision THEN
      IF previous_diagnostic.updated_at>(payload->>'atualizado_em')::timestamptz
         OR previous_diagnostic.stage>(payload->>'etapa_concluida')::smallint THEN
        RETURN jsonb_build_object('error','conflict');
      END IF;
      INSERT INTO captacao.child_diagnostic(
        instance_id,person_id,form_version,stage,revision,updated_at,identity_data,consent,email_verified_at,stages,resultado
      ) VALUES(child_instance_id,person,payload->>'form_versao',(payload->>'etapa_concluida')::smallint,
        new_revision,(payload->>'atualizado_em')::timestamptz,payload->'identificacao',payload->'consentimento',
        (payload->>'email_verificado_em')::timestamptz,payload->'etapas',nullif(payload->'resultado','null'::jsonb))
      ON CONFLICT (instance_id,person_id) DO UPDATE SET
        form_version=excluded.form_version,stage=excluded.stage,revision=excluded.revision,
        updated_at=excluded.updated_at,identity_data=excluded.identity_data,consent=excluded.consent,
        email_verified_at=excluded.email_verified_at,stages=excluded.stages,resultado=excluded.resultado;
      INSERT INTO captacao.child_diagnostic_revision(instance_id,person_id,revision,updated_at,snapshot)
      VALUES(child_instance_id,person,new_revision,(payload->>'atualizado_em')::timestamptz,payload);
      added := 1;
    END IF;
  ELSIF packet_kind='exclusao' THEN
    person := resource_id::uuid;
    INSERT INTO captacao.child_deleted_person(instance_id,person_id,expires_at)
    VALUES(child_instance_id,person,recorded_at+interval '31 days') ON CONFLICT DO NOTHING;
    INSERT INTO captacao.child_deleted_visitor(instance_id,visitor_id,expires_at)
    SELECT child_instance_id,candidates.visitor_id,recorded_at+interval '31 days'
    FROM (
      SELECT v.visitor_id FROM captacao.child_visitor v
      WHERE v.instance_id=child_instance_id AND v.person_id=person
      UNION
      SELECT supplied.value::uuid FROM jsonb_array_elements_text(payload->'visitantes') supplied
      WHERE NOT EXISTS (
        SELECT 1 FROM captacao.child_visitor v
        WHERE v.instance_id=child_instance_id AND v.visitor_id=supplied.value::uuid AND v.person_id<>person
      )
    ) candidates
    ON CONFLICT DO NOTHING;
    DELETE FROM captacao.child_visitor v USING captacao.child_deleted_visitor deleted
    WHERE v.instance_id=child_instance_id AND deleted.instance_id=v.instance_id AND deleted.visitor_id=v.visitor_id
      AND (v.person_id IS NULL OR v.person_id=person);
    DELETE FROM captacao.child_diagnostic d WHERE d.instance_id=child_instance_id AND d.person_id=person;
    added := FOUND::integer;
  ELSIF packet_kind IN ('eventos','presenca','sessoes') THEN
    FOR item IN SELECT value FROM jsonb_array_elements(payload->'itens') LOOP
      IF captacao.record_child_signal(child_instance_id,packet_kind,item) THEN added := added+1; END IF;
    END LOOP;
  ELSE
    RAISE EXCEPTION 'INVALID_CHILD_PACKET' USING ERRCODE='22023';
  END IF;

  INSERT INTO captacao.child_delivery(instance_id,idem,payload_hash) VALUES(child_instance_id,delivery_key,content_hash);
  -- Delete old data at most once a day per active instance.
  IF EXISTS (SELECT 1 FROM captacao.child_instance
             WHERE id=child_instance_id AND (last_pruned_at IS NULL OR last_pruned_at<recorded_at-interval '1 day'))
  THEN PERFORM captacao.prune_child_telemetry(child_instance_id,recorded_at); END IF;
  RETURN jsonb_build_object('applied',added>0,'duplicate',false,'count',added);
END $$;

REVOKE ALL ON FUNCTION captacao.prune_child_telemetry(text,timestamptz),
  captacao.prune_idle_child_telemetry(), captacao.record_child_signal(text,text,jsonb),
  captacao.receive_child_packet(text,uuid,text,text,text,text,jsonb)
  FROM PUBLIC,app_api,app_auth,app_worker;
GRANT USAGE ON SCHEMA captacao TO app_worker;
GRANT EXECUTE ON FUNCTION captacao.prune_idle_child_telemetry() TO app_worker;
GRANT EXECUTE ON FUNCTION captacao.receive_child_packet(text,uuid,text,text,text,text,jsonb) TO app_api;
INSERT INTO adtis.schema_migration(version) VALUES('063_child_integration');
