SET search_path=pg_catalog;
-- Preserve historical IDs, but enforce valid CNPJ for new or edited institutional partners.
ALTER TABLE workflow.institutional_partner DROP CONSTRAINT institutional_partner_legal_id_check;
ALTER TABLE workflow.institutional_partner ADD CONSTRAINT institutional_partner_legal_valid CHECK(legal_id IS NULL OR adtis.valid_legal_document('CNPJ',legal_id)) NOT VALID;
CREATE OR REPLACE FUNCTION workflow.save_institutional_partner(pid uuid,payload jsonb,request uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE old_row workflow.institutional_partner;new_row workflow.institutional_partner;name_value text:=btrim(payload->>'name');category_value text:=btrim(payload->>'category');legal_value text:=nullif(payload->>'legalId','');reason_value text:=btrim(coalesce(payload->>'reason','Registro institucional inicial'));tag_values text[];profile_value jsonb:=coalesce(payload->'profile','{}'::jsonb);
BEGIN
 IF NOT coalesce(workflow.partner_admin(),false) THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501';END IF;
 IF name_value IS NULL OR category_value IS NULL OR length(name_value) NOT BETWEEN 3 AND 180 OR length(category_value) NOT BETWEEN 1 AND 140 OR length(reason_value) NOT BETWEEN 8 AND 1000 OR jsonb_typeof(profile_value)<>'object' OR EXISTS(SELECT 1 FROM jsonb_each(profile_value) e WHERE e.key NOT IN ('area','sectors','verticals','city','territory','competencies','specialties','technology','infrastructure','services','interests','availability','evidenceReference') OR jsonb_typeof(e.value)<>'string' OR length(e.value#>>'{}')>2000) OR jsonb_typeof(coalesce(payload->'tags','[]'::jsonb))<>'array' THEN RAISE EXCEPTION 'INVALID_PARTNER' USING ERRCODE='23514';END IF;
 IF jsonb_array_length(coalesce(payload->'tags','[]'::jsonb))>30 OR EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(payload->'tags','[]'::jsonb)) t WHERE jsonb_typeof(t)<>'string' OR length(btrim(t#>>'{}')) NOT BETWEEN 1 AND 140) THEN RAISE EXCEPTION 'INVALID_PARTNER_TAGS' USING ERRCODE='23514';END IF;
 SELECT coalesce(array_agg(DISTINCT lower(btrim(t)) ORDER BY lower(btrim(t))),'{}') INTO tag_values FROM jsonb_array_elements_text(coalesce(payload->'tags','[]'::jsonb)) t;
 IF legal_value IS NOT NULL AND NOT adtis.valid_legal_document('CNPJ',legal_value) THEN RAISE EXCEPTION 'INVALID_PARTNER_CNPJ' USING ERRCODE='23514';END IF;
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

CREATE FUNCTION workflow.intelligence_dimension(company_value text,partner_value text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
 SELECT CASE WHEN nullif(btrim(company_value),'') IS NULL OR nullif(btrim(partner_value),'') IS NULL THEN 'UNKNOWN'
 WHEN EXISTS(SELECT 1 FROM regexp_split_to_table(company_value,'[;,]') a CROSS JOIN regexp_split_to_table(partner_value,'[;,]') b WHERE length(btrim(a))>0 AND lower(btrim(a))=lower(btrim(b))) THEN 'MATCH' ELSE 'NO_EXACT_MATCH' END
$$;
ALTER FUNCTION workflow.intelligence_insights(uuid) RENAME TO intelligence_insights_053;
CREATE FUNCTION workflow.intelligence_insights(target uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE v jsonb;doc_access boolean;eval_access boolean;company_city text;company_sector text;company_vertical text;route_value text;publication jsonb;matches_value jsonb;match_count bigint;needs_count bigint;critical_count bigint;potential_count bigint;opportunity_count bigint;pending_docs bigint;active_plans bigint;pending_tasks bigint;active_goals bigint;meetings_count bigint;mentoring_count bigint;recommendations jsonb;
BEGIN
 v:=workflow.intelligence_insights_053(target);
 doc_access:=identity.can_startup('document.read',target);
 eval_access:=identity.can_startup('evaluation.read',target) OR identity.can_startup('ranking.read',target);
 IF identity.can_startup('startup.read',target) THEN
  SELECT city,sector INTO company_city,company_sector FROM adtis.startup WHERE id=target;
  IF identity.field_allowed(target,'PROFILE',target,'verticals','read') THEN company_vertical:=workflow.profile_data(target)->>'verticals';END IF;
 END IF;
 IF eval_access THEN
  SELECT jsonb_build_object('id',e.id,'route',e.result->>'status','methodVersion',e.method_version,'publishedAt',rel.published_at) INTO publication
  FROM adtis.disec_evaluation e JOIN adtis.disec_approval ap ON ap.evaluation_id=e.id JOIN workflow.result_release rel ON rel.evaluation_id=e.id JOIN adtis.analysis a ON a.id=e.analysis_id
  WHERE e.startup_id=target AND e.completed_at IS NOT NULL AND e.result->>'complete'='true' AND a.superseded_by IS NULL AND a.state NOT IN ('SUBSTITUIDA','REPROVADA_TRIAGEM')
  ORDER BY rel.published_at DESC,e.created_at DESC,e.id DESC LIMIT 1;
  route_value:=publication->>'route';
 END IF;
 WITH requirements AS MATERIALIZED(SELECT id,title,kind,category,lower(btrim(category)) tag FROM workflow.company_intelligence_record WHERE startup_id=target AND kind IN ('NEED','POTENTIAL') AND state='OPEN'),
 candidates AS MATERIALIZED(SELECT p.id,p.name,p.category,p.profile,p.tags FROM workflow.institutional_partner p WHERE p.active AND p.tags && ARRAY(SELECT DISTINCT tag FROM requirements)),
 matched AS MATERIALIZED(SELECT p.id,p.name,p.category,
 ARRAY(SELECT DISTINCT n.tag FROM requirements n WHERE n.tag=ANY(p.tags) ORDER BY n.tag) criteria,
 coalesce((SELECT jsonb_agg(jsonb_build_object('id',n.id,'title',n.title,'category',n.category) ORDER BY n.title,n.id) FROM requirements n WHERE n.kind='NEED' AND n.tag=ANY(p.tags)),'[]'::jsonb) needs,
 coalesce((SELECT jsonb_agg(jsonb_build_object('id',n.id,'title',n.title,'category',n.category) ORDER BY n.title,n.id) FROM requirements n WHERE n.kind='POTENTIAL' AND n.tag=ANY(p.tags)),'[]'::jsonb) potentials,
 jsonb_build_object('municipality',workflow.intelligence_dimension(company_city,p.profile->>'city'),'sector',workflow.intelligence_dimension(company_sector,p.profile->>'sectors'),'vertical',workflow.intelligence_dimension(company_vertical,p.profile->>'verticals'),
 'competencies',CASE WHEN nullif(btrim(p.profile->>'competencies'),'') IS NOT NULL THEN 'DECLARED' ELSE 'UNKNOWN' END,
 'infrastructure',CASE WHEN nullif(btrim(p.profile->>'infrastructure'),'') IS NOT NULL THEN 'DECLARED' ELSE 'UNKNOWN' END,
 'technology',CASE WHEN nullif(btrim(p.profile->>'technology'),'') IS NOT NULL THEN 'DECLARED' ELSE 'UNKNOWN' END,
 'availability',CASE WHEN nullif(btrim(p.profile->>'availability'),'') IS NOT NULL THEN 'DECLARED' ELSE 'UNKNOWN' END) dimensions,
 EXISTS(SELECT 1 FROM workflow.company_intelligence_record x WHERE x.startup_id=target AND x.partner_id=p.id) linked
 FROM candidates p)
 SELECT (SELECT count(*) FROM matched),coalesce((SELECT jsonb_agg(to_jsonb(m) ORDER BY cardinality(m.criteria) DESC,m.name,m.id) FROM (SELECT * FROM matched ORDER BY cardinality(criteria) DESC,name,id LIMIT 100)m),'[]'::jsonb) INTO match_count,matches_value;
 SELECT count(*) FILTER(WHERE kind='NEED' AND state='OPEN'),count(*) FILTER(WHERE kind='NEED' AND state='OPEN' AND priority='HIGH'),count(*) FILTER(WHERE kind='POTENTIAL' AND state='OPEN') INTO needs_count,critical_count,potential_count FROM workflow.company_intelligence_record WHERE startup_id=target;
 SELECT count(*) INTO opportunity_count FROM workflow.company_opportunity WHERE startup_id=target AND stage NOT IN ('WON','LOST');
 IF doc_access THEN SELECT count(*) INTO pending_docs FROM workflow.document_request WHERE startup_id=target AND state NOT IN ('APPROVED','UNLINKED');END IF;
 SELECT count(*) INTO active_plans FROM workflow.plan WHERE startup_id=target AND state='ACTIVE';
 SELECT count(*) INTO pending_tasks FROM workflow.task t JOIN workflow.plan p ON p.id=t.plan_id WHERE p.startup_id=target AND t.state IN ('OPEN','DOING');
 SELECT count(*) INTO active_goals FROM workflow.goal g JOIN workflow.plan p ON p.id=g.plan_id WHERE p.startup_id=target AND g.state='ACTIVE';
 SELECT count(*) FILTER(WHERE m.kind='MEETING'),count(*) FILTER(WHERE m.kind='MENTORING') INTO meetings_count,mentoring_count FROM workflow.meeting m JOIN workflow.plan p ON p.id=m.plan_id WHERE p.startup_id=target AND m.state='SCHEDULED';
 SELECT coalesce(jsonb_agg(jsonb_build_object('code',code,'reason',reason,'nextAction',next_action) ORDER BY n),'[]'::jsonb) INTO recommendations FROM (VALUES
 (1,'VERIFY_COMPATIBILITY',match_count>0,'Categorias de necessidades ou potencialidades coincidem com declarações de instituições ativas.','Confirmar capacidade, disponibilidade, evidências e interesse antes de encaminhar.'),
 (2,'REVIEW_CRITICAL_NEEDS',critical_count>0,'Existem necessidades abertas de prioridade alta.','Revisar responsáveis, prazos e evidências com a equipe.'),
 (3,'REVIEW_DOCUMENTS',pending_docs>0,'Existem solicitações documentais não aprovadas.','Conferir documentos e resolver as pendências autorizadas.'),
 (4,'REVIEW_TRL',v->'currentTrl' IS NULL OR v->'currentTrl'='null'::jsonb,'Não há TRL atual validado com evidência acessível nesta consulta.','Verificar metodologia, evidência e acesso; não inferir TRL a partir do DISEC.'),
 (5,'ASSESS_PILOT',route_value='Converter' AND opportunity_count>0,'Trilha Converter publicada e oportunidades abertas.','Avaliar condições de piloto, negociação, documentos e capacidade; não aprovar automaticamente.'),
 (6,'PLAN_DEVELOPMENT',route_value='Desenvolver' AND needs_count>0,'Trilha Desenvolver publicada e necessidades abertas.','Relacionar necessidades a metas, apoio técnico e mentoria.'),
 (7,'ASSESS_CONNECTION',route_value='Conectar' AND match_count>0,'Trilha Conectar publicada e instituições potencialmente compatíveis.','Verificar os critérios e registrar um encaminhamento autorizado.'),
 (8,'NURTURE_NEEDS',route_value='Nutrir' AND needs_count>0,'Trilha Nutrir publicada e necessidades abertas.','Definir acompanhamento proporcional e revisar a evolução.'),
 (9,'PLAN_NEXT_ACTION',pending_tasks>0,'Existem atividades abertas ou em andamento.','Consultar a Central de Trabalho e revisar os encaminhamentos.'),
 (10,'REVIEW_PUBLICATION',eval_access AND route_value IS NULL,'Não há trilha DISEC atual publicada acessível.','Consultar a Central de Análises sem inferir uma classificação.')
 ) x(n,code,applicable,reason,next_action) WHERE applicable;
 RETURN v||jsonb_build_object('matches',matches_value,'matchCount',match_count,'matchingMethod','category-exact-v2','publication',publication,'recommendations',recommendations,'context',jsonb_build_object('criticalNeeds',critical_count,'openPotentials',potential_count,'openOpportunities',opportunity_count,'pendingDocuments',pending_docs,'activePlans',active_plans,'pendingTasks',pending_tasks,'activeGoals',active_goals,'scheduledMeetings',meetings_count,'scheduledMentorings',mentoring_count));
END $$;
CREATE OR REPLACE FUNCTION workflow.partner_directory(q text,anchor uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE v jsonb;
BEGIN
 v:=workflow.partner_directory_052(q,anchor);
 SELECT jsonb_set(v,'{items}',coalesce(jsonb_agg(p.item||jsonb_build_object('legalIdValid',adtis.valid_legal_document('CNPJ',p.item->>'legal_id'))||CASE WHEN coalesce((v->>'canManage')::boolean,false) THEN jsonb_build_object('history',(SELECT coalesce(jsonb_agg(to_jsonb(e) ORDER BY e.at DESC,e.id DESC),'[]'::jsonb) FROM (SELECT id,created_at at,reason,actor_id FROM workflow.institutional_partner_event WHERE partner_id=(p.item->>'id')::uuid ORDER BY created_at DESC,id DESC LIMIT 30)e)) ELSE '{}'::jsonb END ORDER BY p.ord),'[]'::jsonb)) INTO v FROM jsonb_array_elements(v->'items') WITH ORDINALITY p(item,ord);
 RETURN v;
END $$;
REVOKE ALL ON FUNCTION workflow.intelligence_dimension(text,text),workflow.intelligence_insights_053(uuid),workflow.intelligence_insights(uuid),workflow.partner_directory(text,uuid) FROM PUBLIC,app_api,app_auth,app_worker;
GRANT EXECUTE ON FUNCTION workflow.intelligence_insights(uuid),workflow.partner_directory(text,uuid) TO app_api;
INSERT INTO adtis.schema_migration(version) VALUES('054_intelligence_explainable_recommendations');
