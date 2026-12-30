SET search_path=pg_catalog;

CREATE INDEX child_signal_visitor_entry ON captacao.child_signal(instance_id,visitor_id,occurred_at)
  WHERE event_type='entrada';
CREATE INDEX child_signal_instance_entry ON captacao.child_signal(instance_id,occurred_at)
  WHERE event_type='entrada';

CREATE INDEX child_signal_recent_presence ON captacao.child_signal(occurred_at DESC)
  WHERE kind='presenca';

CREATE FUNCTION captacao.child_match_diagnostic(
  diagnostic captacao.child_diagnostic, filters jsonb, period_start timestamptz, period_end timestamptz
) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT (filters->>'instance' IS NULL OR diagnostic.instance_id=filters->>'instance')
    AND (filters->>'version' IS NULL OR diagnostic.form_version=filters->>'version')
    AND (filters->>'stage' IS NULL OR diagnostic.stage=(filters->>'stage')::smallint)
    AND (filters->>'sector' IS NULL OR lower(diagnostic.stages#>>'{1,dados,setor}')=lower(filters->>'sector'))
    AND (filters->>'size' IS NULL OR lower(diagnostic.stages#>>'{1,dados,porte}')=lower(filters->>'size'))
    AND (filters->>'level' IS NULL OR diagnostic.resultado->>'nivel'=filters->>'level')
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

CREATE FUNCTION captacao.child_analytics(period_start timestamptz, period_end timestamptz, filters jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp SET jit=off AS $$
BEGIN
  PERFORM identity.require_permission('captacao.read');
  RETURN (
    WITH diagnostics AS MATERIALIZED (
      SELECT d.* FROM captacao.child_diagnostic d
      WHERE d.updated_at>=period_start AND d.updated_at<period_end
        AND captacao.child_match_diagnostic(d,filters,period_start,period_end)
    ), entries AS MATERIALIZED (
      SELECT DISTINCT ON (e.instance_id,e.session_id)
        e.instance_id,e.session_id,e.visitor_id,v.person_id,e.occurred_at,e.metadata,
        (v.revoked_at IS NULL OR v.revoked_at<v.consented_at) consent_active,
        d.person_id IS NOT NULL identified,d.form_version
      FROM captacao.child_signal e
      JOIN captacao.child_visitor v USING(instance_id,visitor_id)
      LEFT JOIN captacao.child_diagnostic d ON d.instance_id=v.instance_id AND d.person_id=v.person_id
      WHERE e.event_type='entrada' AND e.occurred_at>=period_start AND e.occurred_at<period_end
        AND (filters->>'instance' IS NULL OR e.instance_id=filters->>'instance')
        AND (filters->>'origin' IS NULL OR e.metadata->>'origin'=filters->>'origin')
        AND (filters->>'campaign' IS NULL OR e.metadata->>'campaign'=filters->>'campaign')
        AND (filters->>'device' IS NULL OR e.metadata->>'device'=filters->>'device')
        AND (NOT (filters ?| ARRAY['version','stage','sector','size','level']) OR
          captacao.child_match_diagnostic(d,filters - ARRAY['origin','campaign','device'],period_start,period_end))
      ORDER BY e.instance_id,e.session_id,e.occurred_at
    ), events AS MATERIALIZED (
      SELECT s.*,e.consent_active FROM captacao.child_signal s JOIN entries e USING(instance_id,session_id,visitor_id)
      WHERE s.occurred_at>=e.occurred_at AND s.occurred_at<period_end
    ), stage_times AS MATERIALIZED (
      SELECT instance_id,session_id,stage,count(*) FILTER (WHERE active) seconds
      FROM events WHERE kind='presenca' GROUP BY instance_id,session_id,stage
    ), last_presence AS MATERIALIZED (
      SELECT DISTINCT ON (instance_id,session_id) instance_id,session_id,stage,occurred_at,consent_active
      FROM events WHERE kind='presenca' ORDER BY instance_id,session_id,occurred_at DESC,item_id DESC
    ), completed_sessions AS MATERIALIZED (
      SELECT DISTINCT instance_id,session_id FROM events WHERE event_type='etapa_concluida' AND stage=5
    ), dropouts AS MATERIALIZED (
      SELECT l.* FROM last_presence l LEFT JOIN completed_sessions c USING(instance_id,session_id)
      WHERE c.session_id IS NULL AND l.occurred_at<=least(now(),period_end)-make_interval(secs=>coalesce((filters->>'idleSeconds')::integer,120))
    ), funil AS (
      SELECT n AS etapa,
        (SELECT count(DISTINCT (instance_id,session_id)) FROM events
          WHERE stage=n AND event_type IN ('entrada','etapa_vista','etapa_concluida')) AS entradas,
        (SELECT count(DISTINCT (instance_id,session_id)) FROM events
          WHERE stage=n AND event_type='etapa_concluida') AS conclusoes,
        (SELECT count(*) FROM dropouts WHERE stage=n) AS abandonos,
        (SELECT round(avg(seconds),1) FROM stage_times WHERE stage=n) AS media,
        (SELECT round(percentile_cont(0.5) WITHIN GROUP (ORDER BY seconds)::numeric,1)
          FROM stage_times WHERE stage=n) AS mediana
      FROM generate_series(1,5) n
    ), duration AS (
      SELECT sum(seconds) seconds FROM stage_times GROUP BY instance_id,session_id
    ), visiting AS (
      SELECT coalesce(metadata->>'origin','Não informada') origem,count(*) sessoes
      FROM entries GROUP BY coalesce(metadata->>'origin','Não informada')
      ORDER BY sessoes DESC,origem LIMIT 20
    ), hourly AS (
      SELECT date_trunc(CASE WHEN period_end-period_start>interval '2 days' THEN 'day' ELSE 'hour' END,occurred_at) momento,
        count(DISTINCT (instance_id,session_id)) sessoes
      FROM events WHERE kind='presenca' GROUP BY 1 ORDER BY 1
    ), online AS (
      SELECT l.instance_id AS instancia,l.session_id AS sessao,l.stage AS etapa,l.occurred_at AS ultima_interacao,
        coalesce(t.seconds,0) AS segundos_ativos,e.identified AS identificado
      FROM last_presence l JOIN entries e USING(instance_id,session_id)
      LEFT JOIN stage_times t ON t.instance_id=l.instance_id AND t.session_id=l.session_id AND t.stage=l.stage
      WHERE l.consent_active AND l.occurred_at>=now()-make_interval(secs=>coalesce((filters->>'onlineSeconds')::integer,15))
      ORDER BY l.occurred_at DESC LIMIT 50
    ), questions AS MATERIALIZED (
      SELECT DISTINCT ON (f.form_version,q.indice) f.form_version AS versao,q.*
      FROM captacao.child_form f
      CROSS JOIN LATERAL jsonb_to_recordset(f.questions) q(indice integer,etapa integer,texto text,dimensao text,tipo text)
      WHERE (filters->>'instance' IS NULL OR f.instance_id=filters->>'instance')
        AND (filters->>'version' IS NULL OR f.form_version=filters->>'version')
      ORDER BY f.form_version,q.indice,f.instance_id
    ), answer_counts AS (
      SELECT d.form_version,q.indice,count(*) concluidas,
        count(*) FILTER (WHERE jsonb_array_length(coalesce(a.valores,'[]'::jsonb))>0) respondidas
      FROM diagnostics d JOIN questions q ON q.versao=d.form_version AND q.etapa<=d.stage
      LEFT JOIN LATERAL jsonb_to_recordset(d.stages->(q.etapa::text)->'dados') a(indice integer,valores jsonb)
        ON a.indice=q.indice
      GROUP BY d.form_version,q.indice
    ), question_times AS (
      SELECT e.form_version,t.key::integer indice,count(*) sessoes,round(avg(t.value::integer),1) media,
        round(percentile_cont(0.5) WITHIN GROUP (ORDER BY t.value::integer)::numeric,1) mediana
      FROM captacao.child_session s JOIN entries e USING(instance_id,session_id,visitor_id)
      CROSS JOIN LATERAL jsonb_each_text(s.question_seconds) t
      WHERE s.last_seen_at>=period_start AND s.last_seen_at<period_end AND e.form_version IS NOT NULL AND t.value::integer>0
      GROUP BY e.form_version,t.key
    ), question_data AS (
      SELECT q.*,coalesce(a.concluidas,0) concluidas,coalesce(a.respondidas,0) respondidas,
        round(100.0*(a.concluidas-a.respondidas)/nullif(a.concluidas,0),1) em_branco_pct,
        coalesce(t.sessoes,0) sessoes,t.media,t.mediana
      FROM questions q LEFT JOIN answer_counts a ON a.form_version=q.versao AND a.indice=q.indice
      LEFT JOIN question_times t ON t.form_version=q.versao AND t.indice=q.indice
    ), totals AS (
      SELECT count(*) total,count(*) FILTER (WHERE stage=5) done FROM diagnostics
    )
    SELECT jsonb_build_object(
      'metricas',jsonb_build_object(
        'anonimos',CASE WHEN NOT (filters ?| ARRAY['version','stage','sector','size','level','origin','campaign','device'])
          THEN (SELECT count(*) FROM captacao.child_signal s WHERE s.event_type='visita_anonima'
                AND s.occurred_at>=period_start AND s.occurred_at<period_end
                AND (filters->>'instance' IS NULL OR s.instance_id=filters->>'instance')) END,
        'identificados',(SELECT count(DISTINCT (instance_id,visitor_id)) FROM entries WHERE identified),
        'pessoas',(SELECT count(DISTINCT (instance_id,person_id)) FROM entries WHERE identified),
        'sessoes',(SELECT count(*) FROM entries),
        'retornos',(SELECT count(*) FROM entries e WHERE EXISTS (
          SELECT 1 FROM captacao.child_signal prior WHERE prior.instance_id=e.instance_id AND prior.visitor_id=e.visitor_id
            AND prior.event_type='entrada' AND prior.session_id<>e.session_id AND prior.occurred_at<e.occurred_at
        )),
        'online',(SELECT count(*) FROM last_presence WHERE consent_active AND occurred_at>=now()-make_interval(secs=>coalesce((filters->>'onlineSeconds')::integer,15))),
        'iniciados',total,'concluidos',done,'incompletos',total-done,
        'taxa_conclusao',round(100.0*done/nullif(total,0),1),
        'taxa_desistencia',round(100.0*(SELECT count(*) FROM dropouts)/nullif((SELECT count(*) FROM entries),0),1),
        'tempo_medio',(SELECT round(avg(seconds),1) FROM duration),
        'tempo_mediano',(SELECT round(percentile_cont(0.5) WITHIN GROUP (ORDER BY seconds)::numeric,1) FROM duration),
        'contatos',(SELECT count(*) FROM events WHERE event_type='clique' AND metadata->>'action' IN ('contato_email','contato_whatsapp'))
      ),
      'funil',(SELECT jsonb_agg(to_jsonb(f)||jsonb_build_object('conversao',round(100.0*f.conclusoes/nullif(f.entradas,0),1))
                               ORDER BY f.etapa) FROM funil f),
      'origens',coalesce((SELECT jsonb_agg(to_jsonb(v) ORDER BY v.sessoes DESC,v.origem) FROM visiting v),'[]'::jsonb),
      'picos',coalesce((SELECT jsonb_agg(to_jsonb(h) ORDER BY h.momento) FROM hourly h),'[]'::jsonb),
      'ao_vivo',coalesce((SELECT jsonb_agg(to_jsonb(o) ORDER BY o.ultima_interacao DESC) FROM online o),'[]'::jsonb),
      'perguntas',coalesce((SELECT jsonb_agg(to_jsonb(q)||jsonb_build_object('trava',
        coalesce((q.sessoes>=2 AND q.media>1.5*(SELECT avg(media) FROM question_data WHERE versao=q.versao))
        OR (q.concluidas>=3 AND q.em_branco_pct>=30),false)) ORDER BY q.versao,q.indice) FROM question_data q),'[]'::jsonb)
    ) FROM totals
  );
END $$;

CREATE FUNCTION captacao.child_diagnostic_page(
  period_start timestamptz, period_end timestamptz, filters jsonb,
  cursor_at timestamptz, cursor_instance text, cursor_person uuid, page_size integer
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
  PERFORM identity.require_permission('captacao.read');
  RETURN coalesce((
    SELECT jsonb_agg(to_jsonb(page) ORDER BY page.atualizado_em DESC,page.instancia DESC,page.id DESC)
    FROM (
      SELECT d.instance_id instancia,d.person_id id,d.stage etapa,d.form_version versao,d.updated_at atualizado_em,
        d.identity_data->>'organizacao' organizacao,d.stages#>>'{1,dados,setor}' setor,d.resultado->>'nivel' nivel
      FROM captacao.child_diagnostic d
      WHERE d.updated_at>=period_start AND d.updated_at<period_end
        AND (cursor_at IS NULL OR (d.updated_at,d.instance_id,d.person_id)<(cursor_at,cursor_instance,cursor_person))
        AND captacao.child_match_diagnostic(d,filters,period_start,period_end)
      ORDER BY d.updated_at DESC,d.instance_id DESC,d.person_id DESC
      LIMIT least(greatest(page_size,1),101)
    ) page
  ),'[]'::jsonb);
END $$;

CREATE FUNCTION captacao.child_diagnostic_detail(target_instance text,target_person uuid,request uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE result jsonb;
BEGIN
  PERFORM identity.require_permission('captacao.read');
  SELECT jsonb_build_object(
    'id',d.person_id,'instancia',d.instance_id,'etapa',d.stage,'versao',d.revision,'form_versao',d.form_version,
    'catalogo',(SELECT f.questions FROM captacao.child_form f WHERE f.instance_id=d.instance_id AND f.form_version=d.form_version),
    'identificacao',d.identity_data,'consentimento',d.consent,'etapas',d.stages,'resultado',d.resultado,
    'atualizado_em',d.updated_at,
    'sessoes',coalesce((SELECT jsonb_agg(to_jsonb(s) ORDER BY s.ultimo_sinal DESC) FROM (
      SELECT p.stage etapa,p.started_at inicio,p.last_seen_at ultimo_sinal,p.active_seconds segundos_ativos
      FROM captacao.child_session p JOIN captacao.child_visitor v USING(instance_id,visitor_id)
      WHERE v.instance_id=d.instance_id AND v.person_id=d.person_id ORDER BY p.last_seen_at DESC LIMIT 20
    ) s),'[]'::jsonb),
    'contatos',coalesce((SELECT jsonb_agg(to_jsonb(e) ORDER BY e.em DESC) FROM (
      SELECT p.occurred_at em,p.metadata->>'action' tipo
      FROM captacao.child_signal p JOIN captacao.child_visitor v USING(instance_id,visitor_id)
      WHERE v.instance_id=d.instance_id AND v.person_id=d.person_id AND p.event_type='clique'
        AND p.metadata->>'action' IN ('contato_email','contato_whatsapp') ORDER BY p.occurred_at DESC LIMIT 20
    ) e),'[]'::jsonb)
  ) INTO result FROM captacao.child_diagnostic d WHERE d.instance_id=target_instance AND d.person_id=target_person;
  IF FOUND THEN PERFORM identity.security_event('CHILD_DIAGNOSTIC_READ','CHILD_DIAGNOSTIC',request); END IF;
  RETURN result;
END $$;

CREATE FUNCTION captacao.child_live(period_start timestamptz, period_end timestamptz, filters jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp SET jit=off AS $$
BEGIN
  PERFORM identity.require_permission('captacao.read');
  RETURN (
    WITH recent AS MATERIALIZED (
      SELECT DISTINCT ON (p.instance_id,p.session_id)
        p.instance_id,p.session_id,p.visitor_id,p.stage,p.occurred_at
      FROM captacao.child_signal p JOIN captacao.child_visitor v USING(instance_id,visitor_id)
      WHERE p.kind='presenca' AND p.occurred_at>=greatest(period_start,
        now()-make_interval(secs=>coalesce((filters->>'onlineSeconds')::integer,15)))
        AND p.occurred_at<period_end AND (v.revoked_at IS NULL OR v.revoked_at<v.consented_at)
        AND (filters->>'instance' IS NULL OR p.instance_id=filters->>'instance')
      ORDER BY p.instance_id,p.session_id,p.occurred_at DESC,p.item_id DESC
    ), active AS (
      SELECT p.instance_id instancia,p.session_id sessao,p.stage etapa,p.occurred_at ultima_interacao,
        d.person_id IS NOT NULL identificado,(SELECT count(*) FROM captacao.child_signal t
          WHERE t.instance_id=p.instance_id AND t.session_id=p.session_id AND t.stage=p.stage
            AND t.kind='presenca' AND t.active AND t.occurred_at>=period_start AND t.occurred_at<period_end) segundos_ativos
      FROM recent p
      JOIN captacao.child_visitor v USING(instance_id,visitor_id)
      LEFT JOIN captacao.child_diagnostic d ON d.instance_id=v.instance_id AND d.person_id=v.person_id
      WHERE (NOT (filters ?| ARRAY['version','stage','sector','size','level']) OR
          captacao.child_match_diagnostic(d,filters - ARRAY['origin','campaign','device'],period_start,period_end))
        AND EXISTS (
          SELECT 1 FROM captacao.child_signal e WHERE e.instance_id=p.instance_id AND e.session_id=p.session_id
            AND e.visitor_id=p.visitor_id AND e.event_type='entrada' AND e.occurred_at>=period_start
            AND e.occurred_at<period_end
            AND (filters->>'origin' IS NULL OR e.metadata->>'origin'=filters->>'origin')
            AND (filters->>'campaign' IS NULL OR e.metadata->>'campaign'=filters->>'campaign')
            AND (filters->>'device' IS NULL OR e.metadata->>'device'=filters->>'device')
        )
      ORDER BY p.occurred_at DESC LIMIT 50
    )
    SELECT coalesce(jsonb_agg(to_jsonb(a) ORDER BY a.ultima_interacao DESC),'[]'::jsonb) FROM active a
  );
END $$;

REVOKE ALL ON FUNCTION captacao.child_match_diagnostic(captacao.child_diagnostic,jsonb,timestamptz,timestamptz),
  captacao.child_analytics(timestamptz,timestamptz,jsonb),
  captacao.child_live(timestamptz,timestamptz,jsonb),
  captacao.child_diagnostic_page(timestamptz,timestamptz,jsonb,timestamptz,text,uuid,integer),
  captacao.child_diagnostic_detail(text,uuid,uuid) FROM PUBLIC,app_api,app_auth,app_worker;
GRANT EXECUTE ON FUNCTION captacao.child_analytics(timestamptz,timestamptz,jsonb),
  captacao.child_live(timestamptz,timestamptz,jsonb),
  captacao.child_diagnostic_page(timestamptz,timestamptz,jsonb,timestamptz,text,uuid,integer),
  captacao.child_diagnostic_detail(text,uuid,uuid) TO app_api;
INSERT INTO adtis.schema_migration(version) VALUES('064_child_analytics');
