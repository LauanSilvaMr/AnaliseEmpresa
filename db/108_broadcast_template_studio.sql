SET search_path=pg_catalog;
-- Estúdio completo de templates do E-mail Global (item 108).
-- Amplia o limite JSONB para 16 KB, preserva segurança (sem HTML livre nem URLs externas)
-- e inclui dados mínimos do destinatário em broadcast_content para variáveis dinâmicas reais.

ALTER TABLE identity.broadcast_template
 DROP CONSTRAINT IF EXISTS broadcast_template_design_check;
ALTER TABLE identity.broadcast_template
 ADD CONSTRAINT broadcast_template_design_check CHECK(jsonb_typeof(design)='object' AND octet_length(design::text)<=16384);

ALTER TABLE identity.broadcast
 DROP CONSTRAINT IF EXISTS broadcast_design_check;
ALTER TABLE identity.broadcast
 ADD CONSTRAINT broadcast_design_check CHECK(jsonb_typeof(design)='object' AND octet_length(design::text)<=16384);

CREATE OR REPLACE FUNCTION identity.save_broadcast_template(
 tid uuid,name_v text,desc_v text,audience_v text,subject_v text,body_v text,design_v jsonb,request uuid
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE uid text; row identity.broadcast_template; d jsonb;
BEGIN
 IF NOT identity.can('superadmin.manage') THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 uid := identity.actor();
 IF uid IS NULL THEN RAISE EXCEPTION 'SESSION_REQUIRED' USING ERRCODE='28000'; END IF;
 d := coalesce(design_v,'{}'::jsonb);
 IF name_v IS NULL OR length(trim(name_v)) NOT BETWEEN 2 AND 80 OR name_v ~ '[\r\n]'
  OR length(coalesce(desc_v,'')) > 200 OR coalesce(desc_v,'') ~ '[\r\n]'
  OR audience_v IS NULL OR audience_v NOT IN ('ALL','INTERNAL','SUPERADMIN','ANALISTA','ENTERPRISE')
  OR subject_v IS NULL OR length(trim(subject_v)) NOT BETWEEN 4 AND 120 OR subject_v ~ '[\r\n]'
  OR body_v IS NULL OR length(trim(body_v)) NOT BETWEEN 10 AND 5000
  OR jsonb_typeof(d)<>'object' OR octet_length(d::text)>16384 THEN
  RAISE EXCEPTION 'INVALID_BROADCAST_TEMPLATE' USING ERRCODE='22023';
 END IF;
 IF tid IS NULL THEN
  INSERT INTO identity.broadcast_template(name,description,audience,subject,body,design,created_by,updated_by)
  VALUES(trim(name_v),trim(coalesce(desc_v,'')),audience_v,trim(subject_v),trim(body_v),d,uid,uid)
  RETURNING * INTO row;
 ELSE
  UPDATE identity.broadcast_template
  SET name=trim(name_v),description=trim(coalesce(desc_v,'')),audience=audience_v,
      subject=trim(subject_v),body=trim(body_v),design=d,updated_by=uid,updated_at=now()
  WHERE id=tid
  RETURNING * INTO row;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002'; END IF;
 END IF;
 PERFORM identity.security_event('BROADCAST_TEMPLATE_SAVED',row.id::text,request);
 RETURN jsonb_build_object(
  'id',row.id,'name',row.name,'description',row.description,'audience',row.audience,
  'subject',row.subject,'body',row.body,'design',row.design,
  'created_at',row.created_at,'updated_at',row.updated_at
 );
END $$;

CREATE OR REPLACE FUNCTION identity.send_broadcast_with_template(
 subject_value text,body_value text,audience_value text,template_id_value uuid,design_value jsonb,request uuid
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE bid uuid;queued integer:=0;target record;d jsonb;
BEGIN
 IF NOT identity.can('superadmin.manage') THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 IF NOT identity.recent() THEN RAISE EXCEPTION 'REAUTH_REQUIRED' USING ERRCODE='42501'; END IF;
 d := coalesce(design_value,'{}'::jsonb);
 IF audience_value IS NULL OR audience_value NOT IN ('ALL','INTERNAL','SUPERADMIN','ANALISTA','ENTERPRISE')
  OR subject_value IS NULL OR length(trim(subject_value)) NOT BETWEEN 4 AND 120 OR subject_value ~ '[\r\n]'
  OR body_value IS NULL OR length(trim(body_value)) NOT BETWEEN 10 AND 5000
  OR jsonb_typeof(d)<>'object' OR octet_length(d::text)>16384 THEN
  RAISE EXCEPTION 'INVALID_BROADCAST' USING ERRCODE='22023';
 END IF;
 IF template_id_value IS NOT NULL AND NOT EXISTS(SELECT 1 FROM identity.broadcast_template WHERE id=template_id_value) THEN
  RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002';
 END IF;
 IF (SELECT count(*) FROM identity.broadcast WHERE created_by=identity.actor() AND created_at>now()-interval '1 hour')>=10 THEN
  RAISE EXCEPTION 'BROADCAST_RATE_LIMITED' USING ERRCODE='23514';
 END IF;
 INSERT INTO identity.broadcast(subject,body,audience,template_id,design,created_by,request_id)
 VALUES(trim(subject_value),trim(body_value),audience_value,template_id_value,d,identity.actor(),request)
 RETURNING id INTO bid;
 FOR target IN SELECT * FROM identity.broadcast_targets(audience_value) LIMIT 5000 LOOP
  IF identity.enqueue_communication('ADMIN_BROADCAST',target.user_id,target.login,bid,'{}'::jsonb,NULL,encode(sha256(convert_to('broadcast:'||bid::text||':'||target.user_id,'UTF8')),'hex'),now()+interval '7 days') IS NOT NULL THEN
   queued:=queued+1;
  END IF;
 END LOOP;
 UPDATE identity.broadcast SET recipients=queued WHERE id=bid;
 PERFORM identity.security_event('BROADCAST_SENT',bid::text,request);
 RETURN jsonb_build_object('id',bid,'recipients',queued);
END $$;

CREATE OR REPLACE FUNCTION identity.broadcast_content(cid uuid,lease uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT jsonb_build_object(
  'subject', b.subject,
  'body', b.body,
  'design', b.design,
  'recipient', jsonb_build_object(
   'name', coalesce(u.name, ''),
   'role', coalesce(
    (SELECT a.role FROM identity.assignment a WHERE a.user_id=c.user_id AND a.revoked_at IS NULL AND a.expires_at>now() ORDER BY a.created_at DESC LIMIT 1),
    u.role,
    ''
   )
  )
 )
 FROM identity.communication c
 JOIN identity.broadcast b ON b.id=c.reference_id
 LEFT JOIN adtis.app_user u ON u.id=c.user_id
 WHERE c.id=cid AND c.lease_id=lease AND c.state='SENDING' AND c.kind='ADMIN_BROADCAST'
$$;

REVOKE ALL ON FUNCTION identity.save_broadcast_template(uuid,text,text,text,text,text,jsonb,uuid),identity.send_broadcast_with_template(text,text,text,uuid,jsonb,uuid),identity.broadcast_content(uuid,uuid) FROM PUBLIC,app_api,app_auth,app_worker;
GRANT EXECUTE ON FUNCTION identity.save_broadcast_template(uuid,text,text,text,text,text,jsonb,uuid),identity.send_broadcast_with_template(text,text,text,uuid,jsonb,uuid) TO app_api;
GRANT EXECUTE ON FUNCTION identity.broadcast_content(uuid,uuid) TO app_worker;

INSERT INTO adtis.schema_migration(version) VALUES('108_broadcast_template_studio');
