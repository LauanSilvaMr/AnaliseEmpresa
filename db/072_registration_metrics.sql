SET search_path=pg_catalog;
CREATE FUNCTION identity.registration_metrics(period_days integer DEFAULT 30) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE report jsonb;
BEGIN
 PERFORM identity.require_permission('environment.read');
 PERFORM identity.require_permission('account.read');
 IF NOT identity.can('superadmin.manage') THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 IF period_days IS NULL OR period_days NOT IN (7,30,90) THEN RAISE EXCEPTION 'INVALID_PERIOD' USING ERRCODE='22023'; END IF;
 WITH cohort AS (
  SELECT r.*,r.user_id IS NOT NULL OR (v.verified_at IS NOT NULL AND v.revoked_at IS NULL AND v.expires_at>now()) AS email_verified
  FROM identity.registration r JOIN identity.access_token t ON t.id=r.access_id
  LEFT JOIN identity.email_verification v ON v.access_digest=t.digest
  WHERE r.requested_at>=now()-make_interval(days=>period_days) AND r.requested_at<=now()
   AND r.source IN ('SELF','CAPTURE') AND r.declared_profile ?& ARRAY['phone','organization','purpose']
   AND t.template ? 'selfRegistration' AND NOT(t.template ? 'registrationDecoy')
 ), totals AS (
  SELECT count(*) requests,count(*) FILTER(WHERE email_verified) email_verified,
   count(*) FILTER(WHERE user_id IS NOT NULL AND consent_at IS NOT NULL) security_completed,
   count(*) FILTER(WHERE user_id IS NULL AND NOT email_verified) pending_email,
   count(*) FILTER(WHERE user_id IS NULL AND email_verified) pending_security,
   count(*) FILTER(WHERE state='PENDING_REVIEW') pending_review,
   count(*) FILTER(WHERE state='APPROVED') approved,count(*) FILTER(WHERE state='REJECTED') rejected,
   avg(extract(epoch FROM (reviewed_at-verified_at))/3600) FILTER(WHERE state='APPROVED' AND reviewed_at>=verified_at) approval_hours
  FROM cohort
 ) SELECT jsonb_build_object('periodDays',period_days,'asOf',now(),'since',now()-make_interval(days=>period_days),
  'requests',requests,'emailVerified',email_verified,'securityCompleted',security_completed,'pendingEmail',pending_email,
  'pendingSecurity',pending_security,'pendingReview',pending_review,'approved',approved,'rejected',rejected,
  'completionPercent',round(100.0*security_completed/nullif(requests,0),2),'averageApprovalHours',round(approval_hours,2),
  'accounts',(SELECT jsonb_build_object('active',count(*) FILTER(WHERE state='ACTIVE'),
   'suspended',count(*) FILTER(WHERE state='SUSPENDED'),'disabled',count(*) FILTER(WHERE state='DISABLED'))
   FROM (SELECT coalesce(s.state,CASE WHEN u.active THEN 'ACTIVE' ELSE 'DISABLED' END) state
    FROM adtis.app_user u LEFT JOIN identity.account_state s ON s.user_id=u.id) accounts))
 INTO report FROM totals;
 RETURN report;
END $$;
REVOKE ALL ON FUNCTION identity.registration_metrics(integer) FROM PUBLIC,app_api,app_auth,app_worker;
INSERT INTO adtis.schema_migration(version) VALUES('072_registration_metrics');
