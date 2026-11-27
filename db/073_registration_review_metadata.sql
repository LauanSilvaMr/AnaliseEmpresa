SET search_path=pg_catalog;
ALTER FUNCTION identity.registrations(integer,text) RENAME TO registrations_072;
CREATE FUNCTION identity.registrations(max_rows integer DEFAULT 100,state_filter text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE items jsonb;
BEGIN
 items:=identity.registrations_072(max_rows,state_filter);
 RETURN coalesce((SELECT jsonb_agg(item||jsonb_build_object(
  'termsVersion',r.terms_version,'privacyVersion',r.privacy_version,
  'emailVerification',jsonb_build_object('state',CASE
   WHEN v.access_digest IS NULL THEN 'NOT_RECORDED'
   WHEN v.used_at IS NOT NULL THEN 'CONSUMED'
   WHEN v.revoked_at IS NOT NULL THEN 'REVOKED'
   WHEN v.expires_at<=now() THEN 'EXPIRED'
   WHEN v.verified_at IS NOT NULL THEN 'VERIFIED' ELSE 'PENDING' END,
   'verifiedAt',v.verified_at,'expiresAt',v.expires_at,'deliveryState',v.delivery_state,'lastFailureAt',v.last_failure_at)
  ) ORDER BY ordinal)
 FROM jsonb_array_elements(items) WITH ORDINALITY AS records(item,ordinal)
 JOIN identity.registration r ON r.id=(item->>'id')::uuid
 LEFT JOIN identity.access_token t ON t.id=r.access_id
 LEFT JOIN identity.email_verification v ON v.access_digest=t.digest),'[]'::jsonb);
END $$;
REVOKE ALL ON FUNCTION identity.registrations_072(integer,text),identity.registrations(integer,text)
 FROM PUBLIC,app_api,app_auth,app_worker;
INSERT INTO adtis.schema_migration(version) VALUES('073_registration_review_metadata');
