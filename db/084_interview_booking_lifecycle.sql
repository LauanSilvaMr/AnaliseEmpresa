SET search_path=pg_catalog;

ALTER TABLE captacao.interview ADD COLUMN booking_state text NOT NULL DEFAULT 'SCHEDULED'
  CHECK (booking_state IN ('SCHEDULED','CONFIRMED','RESCHEDULED','CANCELLED','NO_SHOW'));

CREATE FUNCTION captacao.guard_interview_completion() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
BEGIN
  IF NEW.completed_at IS NOT NULL AND OLD.booking_state NOT IN ('SCHEDULED','CONFIRMED') THEN
    RAISE EXCEPTION 'INTERVIEW_NOT_ACTIVE' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER guard_interview_completion BEFORE UPDATE OF completed_at ON captacao.interview
  FOR EACH ROW EXECUTE FUNCTION captacao.guard_interview_completion();

CREATE FUNCTION captacao.change_interview_booking(
  sid uuid, iid uuid, operation text, new_start timestamptz, reason text, expected_revision integer, request uuid
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE booking captacao.interview; journey captacao.process; next_booking text; next_stage text; result uuid := iid;
BEGIN
  IF NOT captacao.can_process(sid,'captacao.triage') THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501';
  END IF;

  SELECT * INTO booking FROM captacao.interview WHERE id=iid AND submission_id=sid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'INTERVIEW_NOT_FOUND' USING ERRCODE='P0002'; END IF;
  SELECT * INTO journey FROM captacao.process WHERE submission_id=sid FOR UPDATE;

  IF journey.revision IS DISTINCT FROM expected_revision THEN
    RAISE EXCEPTION 'STALE_REVISION' USING ERRCODE='23514';
  END IF;
  IF journey.stage <> 'INTERVIEW_SCHEDULED' OR booking.completed_at IS NOT NULL
    OR booking.booking_state NOT IN ('SCHEDULED','CONFIRMED') THEN
    RAISE EXCEPTION 'INTERVIEW_NOT_ACTIVE' USING ERRCODE='23514';
  END IF;

  next_booking := CASE operation
    WHEN 'confirm' THEN 'CONFIRMED'
    WHEN 'reschedule' THEN 'RESCHEDULED'
    WHEN 'cancel' THEN 'CANCELLED'
    WHEN 'noShow' THEN 'NO_SHOW'
  END;
  IF next_booking IS NULL OR reason IS NULL OR length(trim(reason)) NOT BETWEEN 8 AND 2000
    OR ((operation = 'reschedule') IS DISTINCT FROM (new_start IS NOT NULL)) THEN
    RAISE EXCEPTION 'INVALID_INTERVIEW_CHANGE' USING ERRCODE='22023';
  END IF;
  IF (operation = 'confirm' AND booking.booking_state = 'CONFIRMED')
    OR (operation = 'reschedule' AND new_start = booking.starts_at)
    OR (operation = 'noShow' AND booking.starts_at > now()) THEN
    RAISE EXCEPTION 'INVALID_INTERVIEW_TRANSITION' USING ERRCODE='23514';
  END IF;

  next_stage := CASE WHEN operation IN ('cancel','noShow') THEN 'READY_FOR_INTERVIEW' ELSE journey.stage END;
  UPDATE captacao.interview SET booking_state=next_booking WHERE id=iid;
  IF operation = 'reschedule' THEN
    INSERT INTO captacao.interview(submission_id,starts_at,participants,agenda,created_by)
    VALUES(sid,new_start,booking.participants,booking.agenda,identity.actor()) RETURNING id INTO result;
  END IF;
  UPDATE captacao.process SET stage=next_stage,revision=revision+1 WHERE submission_id=sid;
  INSERT INTO captacao.process_event(submission_id,kind,previous_stage,next_stage,reason,actor_id)
  VALUES(sid,'INTERVIEW_'||next_booking,journey.stage,next_stage,trim(reason),identity.actor());
  PERFORM identity.security_event('INTERVIEW_'||next_booking,iid::text,request);
  RETURN result;
END $$;

CREATE OR REPLACE FUNCTION captacao.prospect_status(sid uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM captacao.submission WHERE id=sid AND author_id=identity.actor()) THEN
    RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002';
  END IF;
  RETURN (
    SELECT jsonb_build_object(
      'id',s.id,'protocol',s.id,'state',s.state,'stage',p.stage,'startupId',s.startup_id,
      'decision',p.decision,'justification',p.justification,
      'requests',coalesce((SELECT jsonb_agg(jsonb_build_object('reason',e.reason,'createdAt',e.created_at))
        FROM captacao.process_event e WHERE e.submission_id=sid AND e.next_stage='COMPLEMENT_REQUIRED'),'[]'::jsonb),
      'supplements',coalesce((SELECT jsonb_agg(jsonb_build_object(
        'id',x.id,'body',x.body,'createdAt',x.created_at,
        'evidence',coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'name',a.name))
          FROM captacao.attachment a WHERE a.supplement_id=x.id AND a.state='CLEAN'),'[]'::jsonb)
      )) FROM captacao.supplement x WHERE x.submission_id=sid),'[]'::jsonb),
      'interviews',coalesce((SELECT jsonb_agg(jsonb_build_object(
        'startsAt',i.starts_at,'agenda',i.agenda,
        'status',CASE WHEN i.completed_at IS NOT NULL THEN 'COMPLETED' ELSE i.booking_state END
      ) ORDER BY i.starts_at,i.id) FROM captacao.interview i WHERE i.submission_id=sid),'[]'::jsonb)
    )
    FROM captacao.submission s JOIN captacao.process p ON p.submission_id=s.id WHERE s.id=sid
  );
END $$;

REVOKE ALL ON FUNCTION captacao.change_interview_booking(uuid,uuid,text,timestamptz,text,integer,uuid) FROM PUBLIC,app_api,app_auth,app_worker;
GRANT EXECUTE ON FUNCTION captacao.change_interview_booking(uuid,uuid,text,timestamptz,text,integer,uuid) TO app_api;
INSERT INTO adtis.schema_migration(version) VALUES('084_interview_booking_lifecycle');
