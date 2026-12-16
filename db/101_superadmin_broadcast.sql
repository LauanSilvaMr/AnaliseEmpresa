SET search_path=pg_catalog;
-- E-mail global do Superadmin (Comunicado institucional). Migração aditiva: não altera nem apaga dados.
-- Reaproveita a fila institucional de 078 (identity.communication + worker + Resend/Brevo/SMTP):
--  * o texto do comunicado fica em identity.broadcast (a fila só guarda a referência);
--  * cada destinatário vira um item ADMIN_BROADCAST com dedupe próprio (sem envio duplicado);
--  * a validade é reconferida na hora do envio (conta ativa, mesma caixa, sem bounce/queixa e sem opt-out).
-- A categoria ADMINISTRATION continua respeitando a preferência de e-mail: quem desligou não recebe.
-- Para comunicados, a ausência de preferência conta como "recebe" (aviso institucional da rede).

INSERT INTO identity.communication_catalog(kind,category,title,version,critical,has_secret)
VALUES('ADMIN_BROADCAST','ADMINISTRATION','Comunicado institucional',1,false,false)
ON CONFLICT(kind) DO NOTHING;

CREATE TABLE identity.broadcast(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 subject text NOT NULL CHECK(length(trim(subject)) BETWEEN 4 AND 120 AND subject !~ '[\r\n]'),
 body text NOT NULL CHECK(length(trim(body)) BETWEEN 10 AND 5000),
 audience text NOT NULL CHECK(audience IN ('ALL','INTERNAL','SUPERADMIN','ANALISTA','ENTERPRISE')),
 recipients integer NOT NULL DEFAULT 0 CHECK(recipients>=0),
 created_by text NOT NULL REFERENCES adtis.app_user(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 request_id uuid NOT NULL
);
CREATE INDEX broadcast_recent ON identity.broadcast(created_at DESC);
ALTER TABLE identity.broadcast ENABLE ROW LEVEL SECURITY;
ALTER TABLE identity.broadcast FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_only ON identity.broadcast TO app_migrator USING(true) WITH CHECK(true);

-- Destinatários de um público: contas ativas com caixa de acesso e concessão vigente compatível.
CREATE FUNCTION identity.broadcast_targets(audience_value text) RETURNS TABLE(user_id text,login text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT DISTINCT p.user_id,p.login FROM identity.principal p JOIN adtis.app_user u ON u.id=p.user_id
 WHERE identity.is_active(p.user_id)
  AND EXISTS(SELECT 1 FROM identity.assignment a WHERE a.user_id=p.user_id AND a.revoked_at IS NULL AND a.expires_at>now()
   AND CASE audience_value
    WHEN 'ALL' THEN true
    WHEN 'INTERNAL' THEN a.context='INTERNAL'
    WHEN 'SUPERADMIN' THEN a.role='SUPERADMIN'
    WHEN 'ANALISTA' THEN a.role='ANALISTA'
    WHEN 'ENTERPRISE' THEN a.context='ENTERPRISE'
    ELSE false END)
  AND coalesce((SELECT email FROM identity.communication_preference c WHERE c.user_id=p.user_id AND c.category='ADMINISTRATION'),true)
$$;

CREATE FUNCTION identity.broadcast_audience(audience_value text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF NOT identity.can('superadmin.manage') THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501';END IF;
 IF audience_value IS NULL OR audience_value NOT IN ('ALL','INTERNAL','SUPERADMIN','ANALISTA','ENTERPRISE') THEN RAISE EXCEPTION 'INVALID_AUDIENCE' USING ERRCODE='22023';END IF;
 RETURN jsonb_build_object('audience',audience_value,'recipients',(SELECT count(*)::int FROM identity.broadcast_targets(audience_value)));
END $$;

CREATE FUNCTION identity.send_broadcast(subject_value text,body_value text,audience_value text,request uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE bid uuid;queued integer:=0;target record;
BEGIN
 IF NOT identity.can('superadmin.manage') THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501';END IF;
 IF NOT identity.recent() THEN RAISE EXCEPTION 'REAUTH_REQUIRED' USING ERRCODE='42501';END IF;
 IF audience_value IS NULL OR audience_value NOT IN ('ALL','INTERNAL','SUPERADMIN','ANALISTA','ENTERPRISE')
  OR subject_value IS NULL OR length(trim(subject_value)) NOT BETWEEN 4 AND 120 OR subject_value ~ '[\r\n]'
  OR body_value IS NULL OR length(trim(body_value)) NOT BETWEEN 10 AND 5000 THEN RAISE EXCEPTION 'INVALID_BROADCAST' USING ERRCODE='22023';END IF;
 -- Limite operacional: no máximo 10 comunicados por hora por Superadmin.
 IF (SELECT count(*) FROM identity.broadcast WHERE created_by=identity.actor() AND created_at>now()-interval '1 hour')>=10 THEN RAISE EXCEPTION 'BROADCAST_RATE_LIMITED' USING ERRCODE='23514';END IF;
 INSERT INTO identity.broadcast(subject,body,audience,created_by,request_id) VALUES(trim(subject_value),trim(body_value),audience_value,identity.actor(),request) RETURNING id INTO bid;
 FOR target IN SELECT * FROM identity.broadcast_targets(audience_value) LIMIT 5000 LOOP
  IF identity.enqueue_communication('ADMIN_BROADCAST',target.user_id,target.login,bid,'{}'::jsonb,NULL,encode(sha256(convert_to('broadcast:'||bid::text||':'||target.user_id,'UTF8')),'hex'),now()+interval '7 days') IS NOT NULL THEN queued:=queued+1;END IF;
 END LOOP;
 UPDATE identity.broadcast SET recipients=queued WHERE id=bid;
 PERFORM identity.security_event('BROADCAST_SENT',bid::text,request);
 RETURN jsonb_build_object('id',bid,'recipients',queued);
END $$;

CREATE FUNCTION identity.broadcasts() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF NOT identity.can('superadmin.manage') THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501';END IF;
 RETURN jsonb_build_object('items',coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC) FROM (
  SELECT b.id,b.subject,b.body,b.audience,b.recipients,b.created_at,coalesce(u.name,b.created_by) created_by,
   coalesce((SELECT jsonb_object_agg(s.state,s.n) FROM (SELECT c.state,count(*)::int n FROM identity.communication c WHERE c.kind='ADMIN_BROADCAST' AND c.reference_id=b.id GROUP BY c.state) s),'{}'::jsonb) states
  FROM identity.broadcast b LEFT JOIN adtis.app_user u ON u.id=b.created_by
  ORDER BY b.created_at DESC LIMIT 50) x),'[]'::jsonb));
END $$;

-- O worker lê o texto apenas do item que ele mesmo reservou (mesmo lease, em envio).
CREATE FUNCTION identity.broadcast_content(cid uuid,lease uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT jsonb_build_object('subject',b.subject,'body',b.body) FROM identity.communication c JOIN identity.broadcast b ON b.id=c.reference_id
 WHERE c.id=cid AND c.lease_id=lease AND c.state='SENDING' AND c.kind='ADMIN_BROADCAST'
$$;

ALTER FUNCTION identity.communication_valid(uuid) RENAME TO communication_valid_078;
CREATE FUNCTION identity.communication_valid(cid uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE m identity.communication;
BEGIN
 SELECT * INTO m FROM identity.communication WHERE id=cid;
 IF NOT FOUND OR m.kind<>'ADMIN_BROADCAST' THEN RETURN identity.communication_valid_078(cid);END IF;
 IF m.expires_at<=now() OR m.user_id IS NULL OR NOT identity.is_active(m.user_id) THEN RETURN false;END IF;
 IF EXISTS(SELECT 1 FROM identity.communication previous WHERE previous.recipient=m.recipient AND previous.event_at IS NOT NULL AND previous.state IN ('BOUNCED','COMPLAINED','SUPPRESSED')) THEN RETURN false;END IF;
 IF NOT EXISTS(SELECT 1 FROM identity.principal WHERE user_id=m.user_id AND login=m.recipient) THEN RETURN false;END IF;
 IF NOT EXISTS(SELECT 1 FROM identity.broadcast WHERE id=m.reference_id) THEN RETURN false;END IF;
 RETURN coalesce((SELECT email FROM identity.communication_preference WHERE user_id=m.user_id AND category='ADMINISTRATION'),true);
END $$;

-- Repetição com a mesma Idempotency-Key: devolve o mesmo resultado só ao mesmo Superadmin, no mesmo contexto.
ALTER FUNCTION identity.cached_response(text,uuid) RENAME TO cached_response_100;
CREATE FUNCTION identity.cached_response(route_name text,key_value uuid) RETURNS SETOF adtis.idempotency_record
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE item adtis.idempotency_record;
BEGIN
 IF route_name<>'POST /api/communication/broadcasts' THEN RETURN QUERY SELECT * FROM identity.cached_response_100(route_name,key_value);RETURN;END IF;
 IF identity.actor() IS NULL THEN RAISE EXCEPTION 'SESSION_REQUIRED' USING ERRCODE='28000';END IF;
 SELECT * INTO item FROM adtis.idempotency_record WHERE actor_id=identity.actor() AND route=route_name AND key=key_value;
 IF NOT FOUND THEN RETURN;END IF;
 IF NOT identity.can('superadmin.manage') THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501';END IF;
 IF item.authorization_context IS DISTINCT FROM identity.snapshot()->'activeContext' THEN RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT' USING ERRCODE='23514';END IF;
 RETURN NEXT item;
END $$;
REVOKE ALL ON FUNCTION identity.cached_response_100(text,uuid) FROM PUBLIC,app_api,app_auth,app_worker;
REVOKE ALL ON FUNCTION identity.cached_response(text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION identity.cached_response(text,uuid) TO app_api;

REVOKE ALL ON TABLE identity.broadcast FROM PUBLIC,app_api,app_auth,app_worker;
REVOKE ALL ON FUNCTION identity.communication_valid_078(uuid),identity.communication_valid(uuid),identity.broadcast_targets(text) FROM PUBLIC,app_api,app_auth,app_worker;
REVOKE ALL ON FUNCTION identity.broadcast_audience(text),identity.send_broadcast(text,text,text,uuid),identity.broadcasts(),identity.broadcast_content(uuid,uuid) FROM PUBLIC,app_api,app_auth,app_worker;
GRANT EXECUTE ON FUNCTION identity.broadcast_audience(text),identity.send_broadcast(text,text,text,uuid),identity.broadcasts() TO app_api;
GRANT EXECUTE ON FUNCTION identity.broadcast_content(uuid,uuid) TO app_worker;
INSERT INTO adtis.schema_migration(version) VALUES('101_superadmin_broadcast');
