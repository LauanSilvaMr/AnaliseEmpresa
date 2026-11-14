SET search_path=pg_catalog;
CREATE TABLE workflow.deadline_event(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,kind text NOT NULL,target uuid NOT NULL,startup_reference uuid NOT NULL,due_at timestamptz NOT NULL,phase text NOT NULL CHECK(phase IN ('UPCOMING','OVERDUE')),created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(kind,target,due_at,phase));
ALTER TABLE workflow.deadline_event ENABLE ROW LEVEL SECURITY;ALTER TABLE workflow.deadline_event FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_only ON workflow.deadline_event TO app_migrator USING(true) WITH CHECK(true);
CREATE POLICY deadline_read ON workflow.deadline_event FOR SELECT TO app_api USING(identity.can_startup('workflow.read',startup_reference));
GRANT SELECT ON workflow.deadline_event TO app_api;
CREATE FUNCTION workflow.process_deadlines() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE job record;eid bigint;uid text;n integer:=0;
BEGIN
 IF NOT pg_try_advisory_xact_lock(hashtext('adtis:deadlines')) THEN RETURN 0; END IF;
 FOR job IN WITH targets AS (
  SELECT 'task'::text kind,t.id target,p.startup_id sid,t.due_at due FROM workflow.task t JOIN workflow.plan p ON p.id=t.plan_id WHERE p.state='ACTIVE' AND t.state NOT IN ('DONE','CANCELLED')
  UNION ALL SELECT 'goal',g.id,p.startup_id,g.due_at FROM workflow.goal g JOIN workflow.plan p ON p.id=g.plan_id WHERE p.state='ACTIVE' AND g.state='ACTIVE'
  UNION ALL SELECT 'document',d.id,d.startup_id,d.due_at FROM workflow.document_request d WHERE d.state NOT IN ('APPROVED','UNLINKED')
  UNION ALL SELECT 'meeting',m.id,p.startup_id,m.starts_at FROM workflow.meeting m JOIN workflow.plan p ON p.id=m.plan_id WHERE m.state='SCHEDULED' AND p.state='ACTIVE'
  UNION ALL SELECT 'plan',p.id,p.startup_id,p.next_evaluation_at FROM workflow.plan p WHERE p.state='ACTIVE'
 ), candidates AS (SELECT *,CASE WHEN due<now() THEN 'OVERDUE' ELSE 'UPCOMING' END phase FROM targets WHERE due<now()+interval '2 days' AND sid IS NOT NULL)
 SELECT c.* FROM candidates c JOIN adtis.startup s ON s.id=c.sid AND s.archived_at IS NULL
 WHERE NOT EXISTS(SELECT 1 FROM workflow.deadline_event e WHERE e.kind=c.kind AND e.target=c.target AND e.due_at=c.due AND e.phase=c.phase)
 ORDER BY c.due,c.target LIMIT 500 LOOP
  INSERT INTO workflow.deadline_event(kind,target,startup_reference,due_at,phase) VALUES(job.kind,job.target,job.sid,job.due,job.phase) ON CONFLICT DO NOTHING RETURNING id INTO eid;
  IF eid IS NOT NULL THEN
   n:=n+1;
   FOR uid IN
    SELECT p.analyst_id FROM identity.portfolio p WHERE p.startup_id=job.sid
    UNION SELECT a.assigned_to FROM adtis.analysis a WHERE a.startup_id=job.sid AND a.superseded_by IS NULL AND NOT EXISTS(SELECT 1 FROM identity.portfolio WHERE startup_id=job.sid)
    UNION SELECT p.owner_id FROM workflow.plan p WHERE p.startup_id=job.sid AND p.state='ACTIVE'
    UNION SELECT x.assigned_to FROM workflow.task x WHERE job.kind='task' AND x.id=job.target
    UNION SELECT a.user_id FROM identity.assignment a WHERE a.revoked_at IS NULL AND (a.role='SUPERADMIN' OR (a.role='ADMIN_DELEGADO' AND (a.scope_type='GLOBAL' OR a.startup_id=job.sid)))
    UNION SELECT m.user_id FROM identity.membership m WHERE m.startup_id=job.sid AND m.active
   LOOP
    IF identity.is_active(uid) THEN INSERT INTO workflow.notification(user_id,startup_reference,kind,target,dedupe,priority) VALUES(uid,job.sid,job.kind,job.target,'deadline:'||eid||':'||uid,CASE WHEN job.phase='OVERDUE' THEN 'HIGH' ELSE 'NORMAL' END) ON CONFLICT DO NOTHING; END IF;
   END LOOP;
  END IF;
 END LOOP;
 RETURN n;
END $$;
-- HTTP reads no longer create deadline state; the independent worker owns materialization.
CREATE OR REPLACE FUNCTION workflow.refresh_deadlines() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN RETURN; END $$;
REVOKE ALL ON FUNCTION workflow.process_deadlines() FROM PUBLIC,app_api,app_auth;
GRANT USAGE ON SCHEMA workflow TO app_worker;
GRANT EXECUTE ON FUNCTION workflow.process_deadlines() TO app_worker;
INSERT INTO adtis.schema_migration(version) VALUES('026_deadline_automation');
