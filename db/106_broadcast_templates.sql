SET search_path=pg_catalog;
-- Templates criáveis e manipuláveis para o E-mail Global do Superadmin (item 106).
-- Mantém 100% de compatibilidade com db/101 (ADMIN_BROADCAST), sem permitir HTML bruto ou URLs externas.

CREATE TABLE identity.broadcast_template(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 name text NOT NULL CHECK(length(trim(name)) BETWEEN 2 AND 80 AND name !~ '[\r\n]'),
 description text NOT NULL DEFAULT '' CHECK(length(description)<=200 AND description !~ '[\r\n]'),
 audience text NOT NULL DEFAULT 'INTERNAL' CHECK(audience IN ('ALL','INTERNAL','SUPERADMIN','ANALISTA','ENTERPRISE')),
 subject text NOT NULL CHECK(length(trim(subject)) BETWEEN 4 AND 120 AND subject !~ '[\r\n]'),
 body text NOT NULL CHECK(length(trim(body)) BETWEEN 10 AND 5000),
 design jsonb NOT NULL DEFAULT '{}'::jsonb CHECK(jsonb_typeof(design)='object' AND octet_length(design::text)<=4096),
 created_by text NOT NULL REFERENCES adtis.app_user(id),
 updated_by text NOT NULL REFERENCES adtis.app_user(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX broadcast_template_recent ON identity.broadcast_template(updated_at DESC,created_at DESC);
ALTER TABLE identity.broadcast_template ENABLE ROW LEVEL SECURITY;
ALTER TABLE identity.broadcast_template FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_only ON identity.broadcast_template TO app_migrator USING(true) WITH CHECK(true);
REVOKE ALL ON TABLE identity.broadcast_template FROM PUBLIC,app_api,app_auth,app_worker;

ALTER TABLE identity.broadcast
 ADD COLUMN IF NOT EXISTS template_id uuid REFERENCES identity.broadcast_template(id) ON DELETE SET NULL,
 ADD COLUMN IF NOT EXISTS design jsonb NOT NULL DEFAULT '{}'::jsonb CHECK(jsonb_typeof(design)='object' AND octet_length(design::text)<=4096);

CREATE FUNCTION identity.broadcast_templates() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF NOT identity.can('superadmin.manage') THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('items',coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.updated_at DESC,x.created_at DESC) FROM (
  SELECT t.id,t.name,t.description,t.audience,t.subject,t.body,t.design,t.created_at,t.updated_at,
   coalesce(cu.name,t.created_by) created_by,coalesce(uu.name,t.updated_by) updated_by
  FROM identity.broadcast_template t
  LEFT JOIN adtis.app_user cu ON cu.id=t.created_by
  LEFT JOIN adtis.app_user uu ON uu.id=t.updated_by
  ORDER BY t.updated_at DESC,t.created_at DESC LIMIT 100
 ) x),'[]'::jsonb));
END $$;

CREATE FUNCTION identity.save_broadcast_template(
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
  OR jsonb_typeof(d)<>'object' OR octet_length(d::text)>4096 THEN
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

CREATE FUNCTION identity.delete_broadcast_template(tid uuid,request uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF NOT identity.can('superadmin.manage') THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 DELETE FROM identity.broadcast_template WHERE id=tid;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002'; END IF;
 PERFORM identity.security_event('BROADCAST_TEMPLATE_DELETED',tid::text,request);
 RETURN jsonb_build_object('deleted',true,'id',tid);
END $$;

CREATE FUNCTION identity.send_broadcast_with_template(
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
  OR jsonb_typeof(d)<>'object' OR octet_length(d::text)>4096 THEN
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

CREATE OR REPLACE FUNCTION identity.broadcasts() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF NOT identity.can('superadmin.manage') THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('items',coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC) FROM (
  SELECT b.id,b.subject,b.body,b.audience,b.template_id,b.design,b.recipients,b.created_at,coalesce(u.name,b.created_by) created_by,
   coalesce((SELECT jsonb_object_agg(s.state,s.n) FROM (SELECT c.state,count(*)::int n FROM identity.communication c WHERE c.kind='ADMIN_BROADCAST' AND c.reference_id=b.id GROUP BY c.state) s),'{}'::jsonb) states
  FROM identity.broadcast b LEFT JOIN adtis.app_user u ON u.id=b.created_by
  ORDER BY b.created_at DESC LIMIT 50) x),'[]'::jsonb));
END $$;

CREATE OR REPLACE FUNCTION identity.broadcast_content(cid uuid,lease uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT jsonb_build_object('subject',b.subject,'body',b.body,'design',b.design)
 FROM identity.communication c JOIN identity.broadcast b ON b.id=c.reference_id
 WHERE c.id=cid AND c.lease_id=lease AND c.state='SENDING' AND c.kind='ADMIN_BROADCAST'
$$;

REVOKE ALL ON FUNCTION identity.broadcast_templates(),identity.save_broadcast_template(uuid,text,text,text,text,text,jsonb,uuid),identity.delete_broadcast_template(uuid,uuid),identity.send_broadcast_with_template(text,text,text,uuid,jsonb,uuid),identity.broadcast_content(uuid,uuid) FROM PUBLIC,app_api,app_auth,app_worker;
GRANT EXECUTE ON FUNCTION identity.broadcast_templates(),identity.save_broadcast_template(uuid,text,text,text,text,text,jsonb,uuid),identity.delete_broadcast_template(uuid,uuid),identity.send_broadcast_with_template(text,text,text,uuid,jsonb,uuid) TO app_api;
GRANT EXECUTE ON FUNCTION identity.broadcast_content(uuid,uuid) TO app_worker;

INSERT INTO adtis.schema_migration(version) VALUES('106_broadcast_templates');
