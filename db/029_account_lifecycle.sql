SET search_path=pg_catalog;

-- Administrative lifecycle metadata complements immutable assignments. It never
-- stores credentials and is enforced by identity.is_active for every session.
CREATE TABLE identity.account_access(
 user_id text PRIMARY KEY REFERENCES adtis.app_user(id),
 starts_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL DEFAULT 'infinity',
 activation_policy text NOT NULL DEFAULT 'SELF_SERVICE' CHECK(activation_policy IN ('SELF_SERVICE','ADMIN_APPROVAL')),
 additional_verification boolean NOT NULL DEFAULT false,
 administrative_notes text NOT NULL DEFAULT '' CHECK(length(administrative_notes)<=2000),
 responsible_id text REFERENCES adtis.app_user(id),
 revision bigint NOT NULL DEFAULT 1,
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(expires_at>starts_at)
);
ALTER TABLE identity.account_access ENABLE ROW LEVEL SECURITY;
ALTER TABLE identity.account_access FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_only ON identity.account_access TO app_migrator USING(true) WITH CHECK(true);

CREATE FUNCTION identity.validate_invitation_lifecycle() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE parent_record identity.assignment; access_start timestamptz; access_end timestamptz; team uuid; policy text; full_name text; notes text;
BEGIN
 IF NEW.purpose<>'INVITE' OR NOT (NEW.template ? 'role') THEN RETURN NEW; END IF;
 SELECT * INTO parent_record FROM identity.assignment WHERE id=NEW.parent_id;
 access_start:=coalesce(nullif(NEW.template->>'startsAt','')::timestamptz,now());
 access_end:=coalesce(nullif(NEW.template->>'expiresAt','')::timestamptz,parent_record.expires_at);
 team:=nullif(NEW.template->>'teamId','')::uuid;
 policy:=coalesce(nullif(NEW.template->>'activationPolicy',''),'SELF_SERVICE');
 full_name:=trim(coalesce(nullif(NEW.template->>'fullName',''),NEW.login));
 notes:=coalesce(NEW.template->>'administrativeNotes','');
 IF parent_record.id IS NULL OR access_start<now()-interval '5 minutes' OR access_end<=access_start OR access_end>parent_record.expires_at
  OR policy NOT IN ('SELF_SERVICE','ADMIN_APPROVAL') OR length(full_name) NOT BETWEEN 1 AND 100 OR length(notes)>2000
  OR (team IS NOT NULL AND NOT EXISTS(SELECT 1 FROM identity.team t WHERE t.id=team AND t.active AND (t.created_by=identity.actor() OR identity.manages_account(t.created_by) OR identity.can('superadmin.manage'))))
 THEN RAISE EXCEPTION 'INVALID_ACCESS_LIFECYCLE' USING ERRCODE='22023'; END IF;
 NEW.template:=NEW.template||jsonb_build_object('fullName',full_name,'startsAt',access_start,'expiresAt',access_end,'activationPolicy',policy,'additionalVerification',coalesce((NEW.template->>'additionalVerification')::boolean,false),'administrativeNotes',notes);
 RETURN NEW;
END $$;
CREATE TRIGGER validate_invitation_lifecycle BEFORE INSERT ON identity.access_token FOR EACH ROW EXECUTE FUNCTION identity.validate_invitation_lifecycle();

CREATE FUNCTION identity.apply_invitation_lifecycle() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE uid text; team uuid; access_start timestamptz; access_end timestamptz; policy text; extra boolean;
BEGIN
 IF NEW.purpose<>'INVITE' OR NOT (NEW.template ? 'role') OR OLD.consumed_at IS NOT NULL OR NEW.consumed_at IS NULL THEN RETURN NEW; END IF;
 SELECT user_id INTO uid FROM identity.principal WHERE login=NEW.login;
 IF uid IS NULL OR uid='lsnADMIN' THEN RAISE EXCEPTION 'INVALID_PROVISIONED_ACCOUNT' USING ERRCODE='42501'; END IF;
 access_start:=(NEW.template->>'startsAt')::timestamptz;
 access_end:=(NEW.template->>'expiresAt')::timestamptz;
 policy:=NEW.template->>'activationPolicy';
 extra:=coalesce((NEW.template->>'additionalVerification')::boolean,false);
 team:=nullif(NEW.template->>'teamId','')::uuid;
 INSERT INTO identity.account_access(user_id,starts_at,expires_at,activation_policy,additional_verification,administrative_notes,responsible_id)
 VALUES(uid,access_start,access_end,policy,extra,coalesce(NEW.template->>'administrativeNotes',''),NEW.issued_by)
 ON CONFLICT(user_id) DO UPDATE SET starts_at=excluded.starts_at,expires_at=excluded.expires_at,activation_policy=excluded.activation_policy,
  additional_verification=excluded.additional_verification,administrative_notes=excluded.administrative_notes,responsible_id=excluded.responsible_id,
  revision=identity.account_access.revision+1,updated_at=now();
 UPDATE identity.assignment SET expires_at=access_end WHERE id=(SELECT id FROM identity.assignment WHERE user_id=uid AND parent_id=NEW.parent_id AND issued_by=NEW.issued_by AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1);
 IF team IS NOT NULL THEN
  DELETE FROM identity.team_member WHERE user_id=uid;
  INSERT INTO identity.team_member(team_id,user_id) VALUES(team,uid);
 END IF;
 IF policy='ADMIN_APPROVAL' OR extra THEN
  UPDATE adtis.app_user SET active=false WHERE id=uid;
  INSERT INTO identity.account_state(user_id,state,reason) VALUES(uid,'SUSPENDED','Aguardando verificação administrativa')
  ON CONFLICT(user_id) DO UPDATE SET state='SUSPENDED',reason='Aguardando verificação administrativa',revision=identity.account_state.revision+1,changed_at=now();
 END IF;
 INSERT INTO identity.security_event(actor_id,action,target,request_id) VALUES(uid,'ACCOUNT_PROVISIONED',uid,gen_random_uuid());
 RETURN NEW;
END $$;
CREATE TRIGGER apply_invitation_lifecycle AFTER UPDATE OF consumed_at ON identity.access_token FOR EACH ROW EXECUTE FUNCTION identity.apply_invitation_lifecycle();

CREATE OR REPLACE FUNCTION identity.access_info(digest_value text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t identity.access_token;
BEGIN
 SELECT * INTO t FROM identity.access_token WHERE digest=digest_value;
 IF NOT FOUND OR t.revoked_at IS NOT NULL OR t.expires_at<=now() THEN RAISE EXCEPTION 'INVALID_TOKEN' USING ERRCODE='22023'; END IF;
 IF t.consumed_at IS NOT NULL THEN RAISE EXCEPTION 'TOKEN_USED' USING ERRCODE='23514'; END IF;
 RETURN jsonb_build_object('purpose',t.purpose,'login',t.login,'fullName',t.template->>'fullName','existingCredential',EXISTS(SELECT 1 FROM adtis.admin_credential WHERE user_id=coalesce(t.user_id,(SELECT user_id FROM identity.principal WHERE login=t.login))),
  'publicationSlug',(SELECT slug FROM captacao.publication WHERE id=nullif(t.template->>'prospectPublication','')::uuid));
END $$;

CREATE OR REPLACE FUNCTION identity.is_active(uid text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM adtis.app_user u LEFT JOIN identity.account_state s ON s.user_id=u.id LEFT JOIN identity.account_access x ON x.user_id=u.id
 WHERE u.id=uid AND u.active AND (s.state IS NULL OR s.state='ACTIVE') AND (x.user_id IS NULL OR (x.starts_at<=now() AND x.expires_at>now())))
$$;

CREATE FUNCTION identity.manage_account_access(uid text,details jsonb,request uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE access_start timestamptz; access_end timestamptz; policy text; extra boolean; notes text; team uuid; display_name text; reason text;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));
 PERFORM identity.require_permission('account.status');
 IF uid='lsnADMIN' OR NOT identity.manages_account(uid) THEN RAISE EXCEPTION 'PROTECTED_ACCOUNT_OR_OUTSIDE_AUTHORITY' USING ERRCODE='42501'; END IF;
 display_name:=trim(coalesce(details->>'name',''));
 access_start:=coalesce(nullif(details->>'startsAt','')::timestamptz,(SELECT starts_at FROM identity.account_access WHERE user_id=uid),now());
 access_end:=coalesce(nullif(details->>'expiresAt','')::timestamptz,(SELECT expires_at FROM identity.account_access WHERE user_id=uid),'infinity');
 policy:=coalesce(nullif(details->>'activationPolicy',''),(SELECT activation_policy FROM identity.account_access WHERE user_id=uid),'SELF_SERVICE');
 extra:=coalesce((details->>'additionalVerification')::boolean,(SELECT additional_verification FROM identity.account_access WHERE user_id=uid),false);
 notes:=coalesce(details->>'administrativeNotes',(SELECT administrative_notes FROM identity.account_access WHERE user_id=uid),'');
 team:=nullif(details->>'teamId','')::uuid;
 reason:=trim(coalesce(details->>'reason',''));
 IF coalesce((details->>'endNow')::boolean,false) THEN
  access_start:=least(access_start,clock_timestamp()-interval '1 second');
  access_end:=clock_timestamp();
 END IF;
 IF length(display_name) NOT BETWEEN 1 AND 100 OR length(reason) NOT BETWEEN 8 AND 500 OR access_end<=access_start OR policy NOT IN ('SELF_SERVICE','ADMIN_APPROVAL') OR length(notes)>2000
  OR EXISTS(SELECT 1 FROM identity.assignment a JOIN identity.assignment p ON p.id=a.parent_id WHERE a.user_id=uid AND a.revoked_at IS NULL AND access_end>p.expires_at)
  OR (team IS NOT NULL AND NOT EXISTS(SELECT 1 FROM identity.team t WHERE t.id=team AND t.active AND (t.created_by=identity.actor() OR identity.manages_account(t.created_by) OR identity.can('superadmin.manage'))))
 THEN RAISE EXCEPTION 'INVALID_ACCESS_LIFECYCLE' USING ERRCODE='22023'; END IF;
 UPDATE adtis.app_user SET name=display_name WHERE id=uid;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002'; END IF;
 INSERT INTO identity.account_access(user_id,starts_at,expires_at,activation_policy,additional_verification,administrative_notes,responsible_id)
 VALUES(uid,access_start,access_end,policy,extra,notes,identity.actor())
 ON CONFLICT(user_id) DO UPDATE SET starts_at=excluded.starts_at,expires_at=excluded.expires_at,activation_policy=excluded.activation_policy,
  additional_verification=excluded.additional_verification,administrative_notes=excluded.administrative_notes,responsible_id=excluded.responsible_id,
  revision=identity.account_access.revision+1,updated_at=now();
 UPDATE identity.assignment SET expires_at=access_end WHERE user_id=uid AND revoked_at IS NULL AND expires_at IS DISTINCT FROM access_end;
 DELETE FROM identity.team_member WHERE user_id=uid;
 IF team IS NOT NULL THEN INSERT INTO identity.team_member(team_id,user_id) VALUES(team,uid); END IF;
 IF access_end<=now() THEN UPDATE adtis.admin_session SET revoked_at=now() WHERE user_id=uid AND revoked_at IS NULL; END IF;
 UPDATE identity.authorization_revision SET revision=revision+1 WHERE singleton;
 PERFORM identity.security_event(CASE WHEN access_end<=now() THEN 'TEMPORARY_ACCESS_ENDED' ELSE 'ACCOUNT_ACCESS_UPDATED' END,uid,request);
END $$;

CREATE OR REPLACE FUNCTION identity.account_page(max_rows integer,after_id text,search_term text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE result jsonb;
BEGIN
 PERFORM identity.require_permission('account.read');
 IF max_rows IS NULL OR max_rows NOT BETWEEN 1 AND 100 OR length(coalesce(search_term,''))>100 THEN RAISE EXCEPTION 'INVALID_LIMIT' USING ERRCODE='22023'; END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) INTO result FROM (
  SELECT u.id,u.name,identity.projected_role(u.id) role,u.active,p.login,
   coalesce(s.state,CASE WHEN u.active THEN 'ACTIVE' ELSE 'DISABLED' END) state,coalesce(s.revision,1) revision,
   x.starts_at "startsAt",x.expires_at "accessExpiresAt",x.activation_policy "activationPolicy",x.additional_verification "additionalVerification",
   x.administrative_notes "administrativeNotes",x.revision "accessRevision",x.responsible_id "responsibleId",responsible.name "responsibleName",
   (SELECT max(created_at) FROM adtis.admin_session WHERE user_id=u.id) "lastAccessAt",
   coalesce((SELECT jsonb_agg(jsonb_build_object('id',t.id,'name',t.name)) FROM identity.team_member tm JOIN identity.team t ON t.id=tm.team_id WHERE tm.user_id=u.id),'[]'::jsonb) teams,
   coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'role',a.role,'actions',a.actions,'context',a.context,'startupId',a.startup_id,'parentId',a.parent_id,'expiresAt',a.expires_at,'revokedAt',a.revoked_at)) FROM identity.assignment a WHERE a.user_id=u.id),'[]'::jsonb) assignments
  FROM adtis.app_user u LEFT JOIN identity.principal p ON p.user_id=u.id LEFT JOIN identity.account_state s ON s.user_id=u.id
  LEFT JOIN identity.account_access x ON x.user_id=u.id LEFT JOIN adtis.app_user responsible ON responsible.id=x.responsible_id
  WHERE (identity.manages_account(u.id) OR u.id=identity.actor()) AND (after_id IS NULL OR u.id>after_id)
   AND (coalesce(search_term,'')='' OR position(lower(search_term) IN lower(u.name||' '||u.id||' '||coalesce(p.login,'')))>0)
  ORDER BY u.id LIMIT max_rows
 ) x;
 RETURN jsonb_build_object('items',result,'nextCursor',CASE WHEN jsonb_array_length(result)=max_rows THEN result->(max_rows-1)->>'id' ELSE NULL END);
END $$;

CREATE FUNCTION identity.account_audit(uid text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 PERFORM identity.require_permission('audit.read');
 IF uid<>'lsnADMIN' AND NOT identity.manages_account(uid) THEN RAISE EXCEPTION 'ACCOUNT_OUTSIDE_AUTHORITY' USING ERRCODE='42501'; END IF;
 RETURN coalesce((SELECT jsonb_agg(to_jsonb(e) ORDER BY e.created_at DESC) FROM (
  SELECT id,actor_id,action,target,request_id,created_at FROM identity.security_event
  WHERE actor_id=uid OR target=uid OR target IN (SELECT id::text FROM identity.assignment WHERE user_id=uid)
  ORDER BY created_at DESC LIMIT 100
 ) e),'[]'::jsonb);
END $$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA identity FROM PUBLIC,app_api,app_auth;
REVOKE ALL ON ALL TABLES IN SCHEMA identity FROM PUBLIC,app_api,app_auth;
INSERT INTO adtis.schema_migration(version) VALUES('029_account_lifecycle');
