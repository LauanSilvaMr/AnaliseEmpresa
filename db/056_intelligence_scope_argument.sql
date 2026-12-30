SET search_path=pg_catalog;
-- Qualify the function argument by position, including the goal join (goal.target is numeric).
CREATE OR REPLACE FUNCTION workflow.intelligence_insights(target uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE v jsonb;doc_access boolean;eval_access boolean;company_city text;company_sector text;company_vertical text;route_value text;publication jsonb;matches_value jsonb;match_count bigint;needs_count bigint;critical_count bigint;potential_count bigint;opportunity_count bigint;pending_docs bigint;active_plans bigint;pending_tasks bigint;active_goals bigint;meetings_count bigint;mentoring_count bigint;recommendations jsonb;
BEGIN
 v:=workflow.intelligence_insights_053($1);
 doc_access:=identity.can_startup('document.read',$1);
 eval_access:=identity.can_startup('evaluation.read',$1) OR identity.can_startup('ranking.read',$1);
 IF identity.can_startup('startup.read',$1) THEN
  SELECT city,sector INTO company_city,company_sector FROM adtis.startup WHERE id=$1;
  IF identity.field_allowed($1,'PROFILE',$1,'verticals','read') THEN company_vertical:=workflow.profile_data($1)->>'verticals';END IF;
 END IF;
 IF eval_access THEN
  SELECT jsonb_build_object('id',e.id,'route',e.result->>'status','methodVersion',e.method_version,'publishedAt',rel.published_at) INTO publication
  FROM adtis.disec_evaluation e JOIN adtis.disec_approval ap ON ap.evaluation_id=e.id JOIN workflow.result_release rel ON rel.evaluation_id=e.id JOIN adtis.analysis a ON a.id=e.analysis_id
  WHERE e.startup_id=$1 AND e.completed_at IS NOT NULL AND e.result->>'complete'='true' AND a.superseded_by IS NULL AND a.state NOT IN ('SUBSTITUIDA','REPROVADA_TRIAGEM')
  ORDER BY rel.published_at DESC,e.created_at DESC,e.id DESC LIMIT 1;
  route_value:=publication->>'route';
 END IF;
 WITH requirements AS MATERIALIZED(SELECT id,title,kind,category,lower(btrim(category)) tag FROM workflow.company_intelligence_record WHERE startup_id=$1 AND kind IN ('NEED','POTENTIAL') AND state='OPEN'),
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
 EXISTS(SELECT 1 FROM workflow.company_intelligence_record x WHERE x.startup_id=$1 AND x.partner_id=p.id) linked
 FROM candidates p)
 SELECT (SELECT count(*) FROM matched),coalesce((SELECT jsonb_agg(to_jsonb(m) ORDER BY cardinality(m.criteria) DESC,m.name,m.id) FROM (SELECT * FROM matched ORDER BY cardinality(criteria) DESC,name,id LIMIT 100)m),'[]'::jsonb) INTO match_count,matches_value;
 SELECT count(*) FILTER(WHERE kind='NEED' AND state='OPEN'),count(*) FILTER(WHERE kind='NEED' AND state='OPEN' AND priority='HIGH'),count(*) FILTER(WHERE kind='POTENTIAL' AND state='OPEN') INTO needs_count,critical_count,potential_count FROM workflow.company_intelligence_record WHERE startup_id=$1;
 SELECT count(*) INTO opportunity_count FROM workflow.company_opportunity WHERE startup_id=$1 AND stage NOT IN ('WON','LOST');
 IF doc_access THEN SELECT count(*) INTO pending_docs FROM workflow.document_request WHERE startup_id=$1 AND state NOT IN ('APPROVED','UNLINKED');END IF;
 SELECT count(*) INTO active_plans FROM workflow.plan WHERE startup_id=$1 AND state='ACTIVE';
 SELECT count(*) INTO pending_tasks FROM workflow.task t JOIN workflow.plan p ON p.id=t.plan_id WHERE p.startup_id=$1 AND t.state IN ('OPEN','DOING');
 SELECT count(*) INTO active_goals FROM workflow.goal g JOIN workflow.plan p ON p.id=g.plan_id WHERE p.startup_id=$1 AND g.state='ACTIVE';
 SELECT count(*) FILTER(WHERE m.kind='MEETING'),count(*) FILTER(WHERE m.kind='MENTORING') INTO meetings_count,mentoring_count FROM workflow.meeting m JOIN workflow.plan p ON p.id=m.plan_id WHERE p.startup_id=$1 AND m.state='SCHEDULED';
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
INSERT INTO adtis.schema_migration(version) VALUES('056_intelligence_scope_argument');
