SET search_path=pg_catalog;
CREATE OR REPLACE FUNCTION workflow.partner_admin() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT identity.context()='INTERNAL' AND EXISTS(SELECT 1 FROM identity.effective_assignments(identity.actor()) g WHERE g.context='INTERNAL' AND g.scope_type='GLOBAL' AND g.role IN ('ADMIN_DELEGADO','SUPERADMIN') AND 'workflow.manage'=ANY(g.actions))
$$;
ALTER TABLE workflow.notification ADD COLUMN strategic_event text,ADD COLUMN strategic_due date,ADD COLUMN resolved_at timestamptz;
CREATE INDEX notification_strategic_open ON workflow.notification(dedupe) WHERE strategic_event IS NOT NULL AND resolved_at IS NULL;
CREATE INDEX intelligence_opportunity_due ON workflow.company_opportunity(due_on,startup_id) WHERE stage NOT IN ('WON','LOST');
CREATE INDEX intelligence_need_due ON workflow.company_intelligence_record(due_on,startup_id) WHERE kind='NEED' AND state='OPEN';
CREATE FUNCTION workflow.intelligence_alerts() RETURNS TABLE(sid uuid,target uuid,owner_id text,event_type text,due_on date,priority text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 WITH civil AS (SELECT (now() AT TIME ZONE 'America/Fortaleza')::date today),
 op AS (SELECT o.*,t.today FROM workflow.company_opportunity o JOIN adtis.startup s ON s.id=o.startup_id AND s.archived_at IS NULL CROSS JOIN civil t WHERE o.stage NOT IN ('WON','LOST')),
 st AS (SELECT p.*,t.today FROM workflow.company_intelligence_record p JOIN adtis.startup s ON s.id=p.startup_id AND s.archived_at IS NULL CROSS JOIN civil t WHERE p.state NOT IN ('CLOSED','RESOLVED','FORMALIZED'))
 SELECT startup_id,id,op.owner_id,CASE WHEN op.due_on<today THEN 'OPPORTUNITY_OVERDUE' ELSE 'OPPORTUNITY_UPCOMING' END,op.due_on,CASE WHEN op.due_on<today THEN 'HIGH' ELSE 'NORMAL' END FROM op WHERE op.due_on<=today+2
 UNION ALL SELECT startup_id,id,op.owner_id,'OPPORTUNITY_UNASSIGNED',NULL,'HIGH' FROM op WHERE op.owner_id IS NULL OR NOT workflow.intelligence_owner_allowed(startup_id,op.owner_id)
 UNION ALL SELECT startup_id,id,op.owner_id,'OPPORTUNITY_STALE',NULL,'HIGH' FROM op WHERE op.priority='HIGH' AND updated_at<now()-interval '14 days'
 UNION ALL SELECT startup_id,id,op.owner_id,'NEGOTIATION_STALE',NULL,'NORMAL' FROM op WHERE stage='NEGOTIATION' AND updated_at<now()-interval '14 days'
 UNION ALL SELECT startup_id,id,op.owner_id,'NEXT_ACTION_PENDING',op.due_on,'NORMAL' FROM op WHERE length(btrim(next_action))>0 AND updated_at<now()-interval '14 days'
 UNION ALL SELECT startup_id,id,st.owner_id,CASE WHEN st.due_on<today THEN 'NEED_OVERDUE' ELSE 'NEED_UPCOMING' END,st.due_on,CASE WHEN st.due_on<today THEN 'HIGH' ELSE 'NORMAL' END FROM st WHERE kind='NEED' AND state='OPEN' AND st.due_on<=today+2
 UNION ALL SELECT startup_id,id,st.owner_id,'PARTNER_FORMALIZATION_PENDING',st.due_on,'NORMAL' FROM st WHERE kind='PARTNER' AND state='NEGOTIATION' AND updated_at<now()-interval '14 days'
 UNION ALL SELECT startup_id,id,st.owner_id,'TRL_EVIDENCE_REVIEW',NULL,'HIGH' FROM st WHERE kind='TRL' AND assessment='VALIDATED' AND NOT EXISTS(SELECT 1 FROM workflow.document_request d WHERE d.id=st.evidence_id AND d.startup_id=st.startup_id AND d.state='APPROVED' AND (d.valid_until IS NULL OR d.valid_until>=st.today) AND EXISTS(SELECT 1 FROM captacao.attachment a WHERE a.document_request_id=d.id AND a.state='CLEAN') AND NOT EXISTS(SELECT 1 FROM workflow.document_request s WHERE s.previous_document_id=d.id AND s.state='APPROVED'))
$$;
CREATE FUNCTION workflow.intelligence_alert_recipients() RETURNS TABLE(sid uuid,target uuid,uid text,event_type text,due_on date,priority text,dedupe text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT a.sid,a.target,r.uid,a.event_type,a.due_on,a.priority,'intelligence:'||a.event_type||':'||a.target::text||':'||r.uid
 FROM workflow.intelligence_alerts() a CROSS JOIN LATERAL (
 SELECT a.owner_id uid WHERE a.owner_id IS NOT NULL
 UNION SELECT p.analyst_id FROM identity.portfolio p WHERE p.startup_id=a.sid
 UNION SELECT an.assigned_to FROM adtis.analysis an WHERE an.startup_id=a.sid AND an.superseded_by IS NULL AND NOT EXISTS(SELECT 1 FROM identity.portfolio p WHERE p.startup_id=a.sid)
 UNION SELECT g.user_id FROM identity.assignment g WHERE g.revoked_at IS NULL AND g.role IN ('SUPERADMIN','ADMIN_DELEGADO') AND (g.scope_type='GLOBAL' OR g.startup_id=a.sid)
 ) r WHERE r.uid IS NOT NULL AND workflow.intelligence_owner_allowed(a.sid,r.uid)
 AND (a.event_type<>'TRL_EVIDENCE_REVIEW' OR EXISTS(SELECT 1 FROM identity.effective_assignments(r.uid) g WHERE g.context='INTERNAL' AND 'document.read'=ANY(g.actions) AND (g.scope_type='GLOBAL' OR g.startup_id=a.sid)))
$$;
ALTER FUNCTION workflow.process_deadlines() RENAME TO process_deadlines_044;
CREATE FUNCTION workflow.process_deadlines() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE n integer;added integer;
BEGIN
 IF NOT pg_try_advisory_xact_lock(hashtext('adtis:deadlines')) THEN RETURN 0;END IF;
 n:=workflow.process_deadlines_044();
 UPDATE workflow.notification v SET resolved_at=now() WHERE v.strategic_event IS NOT NULL AND v.resolved_at IS NULL AND NOT EXISTS(SELECT 1 FROM workflow.intelligence_alert_recipients() a WHERE a.dedupe=v.dedupe);
 INSERT INTO workflow.notification(user_id,startup_reference,kind,target,dedupe,priority,strategic_event,strategic_due)
 SELECT a.uid,a.sid,'intelligence',a.target,a.dedupe,a.priority,a.event_type,a.due_on FROM workflow.intelligence_alert_recipients() a
 WHERE NOT EXISTS(SELECT 1 FROM workflow.notification v WHERE v.dedupe=a.dedupe AND v.resolved_at IS NULL AND v.strategic_due IS NOT DISTINCT FROM a.due_on)
 ORDER BY a.priority='HIGH' DESC,a.target,a.uid,a.event_type LIMIT 500
 ON CONFLICT(dedupe) DO UPDATE SET resolved_at=NULL,read_at=NULL,created_at=now(),priority=EXCLUDED.priority,strategic_due=EXCLUDED.strategic_due;
 GET DIAGNOSTICS added=ROW_COUNT;RETURN n+added;
END $$;
ALTER FUNCTION workflow.can_notification(uuid) RENAME TO can_notification_049;
CREATE FUNCTION workflow.can_notification(nid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT coalesce((SELECT CASE WHEN n.strategic_event IS NULL THEN workflow.can_notification_049(nid)
 ELSE n.user_id=identity.actor() AND identity.context()='INTERNAL' AND identity.can_startup('workflow.read',n.startup_reference) AND (n.strategic_event<>'TRL_EVIDENCE_REVIEW' OR identity.can_startup('document.read',n.startup_reference)) END
 FROM workflow.notification n WHERE n.id=nid),false)
$$;
DROP POLICY notification_read ON workflow.notification;
CREATE POLICY notification_read ON workflow.notification FOR SELECT TO app_api USING(workflow.can_notification(id));
REVOKE ALL ON FUNCTION workflow.intelligence_alerts(),workflow.intelligence_alert_recipients(),workflow.process_deadlines_044(),workflow.process_deadlines(),workflow.can_notification_049(uuid),workflow.can_notification(uuid) FROM PUBLIC,app_api,app_auth,app_worker;
GRANT EXECUTE ON FUNCTION workflow.process_deadlines() TO app_worker;
GRANT EXECUTE ON FUNCTION workflow.can_notification(uuid) TO app_api;
CREATE FUNCTION workflow.intelligence_export(target_company uuid,export_kind text,q text,stage_filter text,category_filter text,priority_filter text,from_date date,to_date date) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE rows_value jsonb;doc_access boolean;
BEGIN
 IF identity.context() IS DISTINCT FROM 'INTERNAL' THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501';END IF;
 IF q IS NULL OR length(q)>200 OR stage_filter IS NULL OR category_filter IS NULL OR priority_filter IS NULL OR (from_date IS NOT NULL AND to_date IS NOT NULL AND from_date>to_date) THEN RAISE EXCEPTION 'INVALID_EXPORT_FILTER' USING ERRCODE='22023';END IF;
 IF target_company IS NULL THEN
  PERFORM identity.require_any_permission('workflow.read');
  IF export_kind<>'DIRECTORY' OR stage_filter<>'' OR category_filter<>'' OR priority_filter<>'' OR from_date IS NOT NULL OR to_date IS NOT NULL THEN RAISE EXCEPTION 'INVALID_EXPORT_FILTER' USING ERRCODE='22023';END IF;
  SELECT coalesce(jsonb_agg(v ORDER BY sort,id),'[]'::jsonb) INTO rows_value FROM (SELECT p.id,p.name sort,jsonb_build_array(p.name,p.legal_id,p.category,array_to_string(p.tags,'; '),p.profile->>'city',p.profile->>'competencies',CASE WHEN p.active THEN 'ACTIVE' ELSE 'ARCHIVED' END,p.updated_at) v FROM workflow.institutional_partner p WHERE (p.active OR workflow.partner_admin()) AND (q='' OR strpos(lower(concat_ws(' ',p.name,p.legal_id,p.category,array_to_string(p.tags,' '),(p.profile-'evidenceReference')::text)),lower(q))>0) ORDER BY p.name,p.id LIMIT 5001)s;
 ELSE
  PERFORM workflow.require_company_relationship(target_company,false,true);
  doc_access:=identity.can_startup('document.read',target_company);
  IF export_kind='OPPORTUNITIES' THEN
   SELECT coalesce(jsonb_agg(v ORDER BY sort DESC,id DESC),'[]'::jsonb) INTO rows_value FROM (SELECT o.id,o.created_at sort,jsonb_build_array(o.title,o.category,o.priority,o.stage,o.partner,o.owner_id,o.due_on,o.objective,o.next_action,o.result,o.created_at,o.updated_at) v FROM workflow.company_opportunity o WHERE o.startup_id=target_company AND (stage_filter='' OR o.stage=stage_filter) AND (category_filter='' OR o.category=category_filter) AND (priority_filter='' OR o.priority=priority_filter) AND (q='' OR strpos(lower(concat_ws(' ',o.title,o.partner,o.description,o.objective,o.next_action,o.result)),lower(q))>0) AND (from_date IS NULL OR (o.created_at AT TIME ZONE 'America/Fortaleza')::date>=from_date) AND (to_date IS NULL OR (o.created_at AT TIME ZONE 'America/Fortaleza')::date<=to_date) ORDER BY o.created_at DESC,o.id DESC LIMIT 5001)s;
  ELSIF export_kind IN ('NEED','POTENTIAL','PARTNER','TRL','ALL') THEN
   SELECT coalesce(jsonb_agg(v ORDER BY sort DESC,id DESC),'[]'::jsonb) INTO rows_value FROM (SELECT p.id,p.created_at sort,jsonb_build_array(p.kind,p.title,p.category,p.priority,p.state,CASE WHEN p.kind='TRL' AND p.assessment='VALIDATED' THEN CASE WHEN NOT doc_access THEN 'UNAVAILABLE' WHEN p.state='CLOSED' OR NOT EXISTS(SELECT 1 FROM workflow.document_request d WHERE d.id=p.evidence_id AND d.startup_id=target_company AND d.state='APPROVED' AND (d.valid_until IS NULL OR d.valid_until>=(now() AT TIME ZONE 'America/Fortaleza')::date) AND EXISTS(SELECT 1 FROM captacao.attachment a WHERE a.document_request_id=d.id AND a.state='CLEAN') AND NOT EXISTS(SELECT 1 FROM workflow.document_request s WHERE s.previous_document_id=d.id AND s.state='APPROVED')) THEN 'INVALIDATED' ELSE 'VALIDATED' END ELSE p.assessment END,p.source,p.description,p.owner_id,p.due_on,p.trl_level,p.method_version,p.result,(SELECT name FROM workflow.institutional_partner WHERE id=p.partner_id),p.created_at,p.updated_at) v FROM workflow.company_intelligence_record p WHERE p.startup_id=target_company AND (export_kind='ALL' OR p.kind=export_kind) AND (stage_filter='' OR p.state=stage_filter) AND (category_filter='' OR p.category=category_filter) AND (priority_filter='' OR p.priority=priority_filter) AND (q='' OR strpos(lower(concat_ws(' ',p.title,p.category,p.description,p.source)),lower(q))>0) AND (from_date IS NULL OR (p.created_at AT TIME ZONE 'America/Fortaleza')::date>=from_date) AND (to_date IS NULL OR (p.created_at AT TIME ZONE 'America/Fortaleza')::date<=to_date) ORDER BY p.created_at DESC,p.id DESC LIMIT 5001)s;
  ELSIF export_kind='HISTORY' AND stage_filter='' AND category_filter='' AND priority_filter='' THEN
   SELECT coalesce(jsonb_agg(v ORDER BY sort DESC,id DESC),'[]'::jsonb) INTO rows_value FROM (SELECT e.id,e.created_at sort,jsonb_build_array(e.kind,e.title,e.reason,e.actor_id,e.created_at) v FROM (SELECT i.id,'STRATEGIC'::text kind,p.title,i.reason,i.actor_id,i.created_at FROM workflow.company_intelligence_event i JOIN workflow.company_intelligence_record p ON p.id=i.record_id WHERE p.startup_id=target_company UNION ALL SELECT i.id,'OPPORTUNITY',p.title,i.reason,i.actor_id,i.created_at FROM workflow.opportunity_event i JOIN workflow.company_opportunity p ON p.id=i.opportunity_id WHERE p.startup_id=target_company)e WHERE (q='' OR strpos(lower(concat_ws(' ',e.title,e.reason)),lower(q))>0) AND (from_date IS NULL OR (e.created_at AT TIME ZONE 'America/Fortaleza')::date>=from_date) AND (to_date IS NULL OR (e.created_at AT TIME ZONE 'America/Fortaleza')::date<=to_date) ORDER BY e.created_at DESC,e.id DESC LIMIT 5001)s;
  ELSE RAISE EXCEPTION 'INVALID_EXPORT_FILTER' USING ERRCODE='22023';END IF;
 END IF;
 RETURN rows_value;
END $$;
REVOKE ALL ON FUNCTION workflow.intelligence_export(uuid,text,text,text,text,text,date,date) FROM PUBLIC,app_api,app_auth,app_worker;
GRANT EXECUTE ON FUNCTION workflow.intelligence_export(uuid,text,text,text,text,text,date,date) TO app_api;
INSERT INTO adtis.schema_migration(version) VALUES('051_strategic_alerts');
