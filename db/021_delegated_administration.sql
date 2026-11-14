SET search_path=pg_catalog;
-- A delegated capability never grants control over unrelated identities.
CREATE FUNCTION identity.managed_users() RETURNS TABLE(user_id text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 WITH RECURSIVE tree AS (
  SELECT a.id,a.user_id,ARRAY[a.id] path FROM identity.effective_assignments(identity.actor()) a
  UNION ALL
  SELECT a.id,a.user_id,t.path||a.id FROM identity.assignment a JOIN tree t ON a.parent_id=t.id
  WHERE cardinality(t.path)<8 AND NOT a.id=ANY(t.path)
 ) SELECT DISTINCT t.user_id FROM tree t
$$;
CREATE FUNCTION identity.manages_account(uid text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT identity.actor() IS NOT NULL AND (identity.can('superadmin.manage') OR
  (uid<>'lsnADMIN' AND uid<>identity.actor() AND EXISTS(SELECT 1 FROM identity.managed_users() m WHERE m.user_id=uid)
   AND NOT EXISTS(SELECT 1 FROM identity.assignment a WHERE a.user_id=uid AND a.revoked_at IS NULL AND a.expires_at>now()
    AND a.issued_by NOT IN (SELECT user_id FROM identity.managed_users()))))
$$;
ALTER FUNCTION identity.set_state(text,text,bigint,text,uuid) RENAME TO set_state_020;
CREATE FUNCTION identity.set_state(uid text,next_state text,expected_revision bigint,reason text,request uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));
 IF NOT identity.manages_account(uid) THEN RAISE EXCEPTION 'ACCOUNT_OUTSIDE_AUTHORITY' USING ERRCODE='42501'; END IF;
 PERFORM identity.set_state_020(uid,next_state,expected_revision,reason,request);
END $$;
ALTER FUNCTION identity.revoke_sessions(text,uuid) RENAME TO revoke_sessions_020;
CREATE FUNCTION identity.revoke_sessions(uid text,request uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));
 IF NOT identity.manages_account(uid) THEN RAISE EXCEPTION 'ACCOUNT_OUTSIDE_AUTHORITY' USING ERRCODE='42501'; END IF;
 PERFORM identity.revoke_sessions_020(uid,request);
END $$;
CREATE OR REPLACE FUNCTION identity.account_page(max_rows integer,after_id text,search_term text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE result jsonb;
BEGIN
 PERFORM identity.require_permission('account.read');
 IF max_rows IS NULL OR max_rows NOT BETWEEN 1 AND 100 OR length(coalesce(search_term,''))>100 THEN RAISE EXCEPTION 'INVALID_LIMIT' USING ERRCODE='22023'; END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) INTO result FROM (
  SELECT u.id,u.name,identity.projected_role(u.id) role,u.active,p.login,
   coalesce(s.state,CASE WHEN u.active THEN 'ACTIVE' ELSE 'DISABLED' END) state,coalesce(s.revision,1) revision,
   coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'role',a.role,'actions',a.actions,'context',a.context,'startupId',a.startup_id,'parentId',a.parent_id,'expiresAt',a.expires_at,'revokedAt',a.revoked_at)) FROM identity.assignment a WHERE a.user_id=u.id),'[]'::jsonb) assignments
  FROM adtis.app_user u LEFT JOIN identity.principal p ON p.user_id=u.id LEFT JOIN identity.account_state s ON s.user_id=u.id
  WHERE (identity.manages_account(u.id) OR u.id=identity.actor()) AND (after_id IS NULL OR u.id>after_id)
   AND (coalesce(search_term,'')='' OR position(lower(search_term) IN lower(u.name||' '||u.id||' '||coalesce(p.login,'')))>0)
  ORDER BY u.id LIMIT max_rows
 ) x;
 RETURN jsonb_build_object('items',result,'nextCursor',CASE WHEN jsonb_array_length(result)=max_rows THEN result->(max_rows-1)->>'id' ELSE NULL END);
END $$;
CREATE FUNCTION identity.edit_account(uid text,new_name text,request uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 PERFORM identity.require_permission('account.status');
 IF uid='lsnADMIN' OR NOT identity.manages_account(uid) THEN RAISE EXCEPTION 'PROTECTED_ACCOUNT_OR_OUTSIDE_AUTHORITY' USING ERRCODE='42501'; END IF;
 IF new_name IS NULL OR length(trim(new_name)) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'INVALID_NAME' USING ERRCODE='22023'; END IF;
 UPDATE adtis.app_user SET name=trim(new_name) WHERE id=uid;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002'; END IF;
 PERFORM identity.security_event('ACCOUNT_EDITED',uid,request);
END $$;
ALTER TABLE identity.team ADD COLUMN created_by text REFERENCES adtis.app_user(id);
CREATE OR REPLACE FUNCTION identity.manage_team(tid uuid,title text,uid text,enabled boolean,request uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));PERFORM identity.require_permission('team.manage');
 IF NOT identity.recent() THEN RAISE EXCEPTION 'REAUTH_REQUIRED' USING ERRCODE='42501'; END IF;
 IF tid IS NULL THEN
  INSERT INTO identity.team(name,created_by) VALUES(title,identity.actor()) RETURNING id INTO tid;
 ELSE
  IF NOT EXISTS(SELECT 1 FROM identity.team WHERE id=tid AND (created_by=identity.actor() OR identity.manages_account(created_by) OR identity.can('superadmin.manage'))) THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002'; END IF;
  IF uid IS NOT NULL THEN
   IF (uid<>identity.actor() AND NOT identity.manages_account(uid)) OR (enabled AND NOT identity.is_active(uid)) THEN RAISE EXCEPTION 'ACCOUNT_OUTSIDE_AUTHORITY' USING ERRCODE='42501'; END IF;
   IF enabled THEN INSERT INTO identity.team_member(team_id,user_id) VALUES(tid,uid) ON CONFLICT DO NOTHING;
   ELSE DELETE FROM identity.team_member WHERE team_id=tid AND user_id=uid; END IF;
  ELSE UPDATE identity.team SET name=coalesce(title,name),active=enabled WHERE id=tid; END IF;
 END IF;
 PERFORM identity.security_event('TEAM_CHANGED',tid::text,request);RETURN tid;
END $$;
CREATE OR REPLACE FUNCTION identity.team_list() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 PERFORM identity.require_permission('team.manage');
 RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('id',t.id,'name',t.name,'active',t.active,'members',coalesce((SELECT jsonb_agg(jsonb_build_object('id',u.id,'name',u.name)) FROM identity.team_member m JOIN adtis.app_user u ON u.id=m.user_id WHERE m.team_id=t.id),'[]'::jsonb))) FROM identity.team t
 WHERE t.created_by=identity.actor() OR identity.manages_account(t.created_by) OR identity.can('superadmin.manage')),'[]'::jsonb);
END $$;
-- Subordinate administrators cannot grant a peer control of a higher account.
ALTER FUNCTION identity.grant_role(text,text,text[],text,uuid,uuid,timestamptz,uuid) RENAME TO grant_role_020;
CREATE FUNCTION identity.grant_role(uid text,new_role text,new_actions text[],ctx text,target uuid,parent uuid,expires timestamptz,request uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));
 IF uid IS NULL OR new_actions IS NULL OR ctx IS NULL OR new_role IS NULL OR expires IS NULL THEN RAISE EXCEPTION 'INVALID_GRANT' USING ERRCODE='22023'; END IF;
 IF NOT identity.can('superadmin.manage') AND EXISTS(SELECT 1 FROM identity.assignment WHERE user_id=uid) AND NOT identity.manages_account(uid) THEN RAISE EXCEPTION 'ACCOUNT_OUTSIDE_AUTHORITY' USING ERRCODE='42501'; END IF;
 RETURN identity.grant_role_020(uid,new_role,new_actions,ctx,target,parent,expires,request);
END $$;
CREATE TABLE identity.permission_group(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),name text NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 100),context text NOT NULL CHECK(context IN ('INTERNAL','ENTERPRISE')),actions text[] NOT NULL,created_by text NOT NULL REFERENCES adtis.app_user(id),created_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE identity.permission_group ENABLE ROW LEVEL SECURITY;ALTER TABLE identity.permission_group FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_only ON identity.permission_group TO app_migrator USING(true) WITH CHECK(true);
CREATE FUNCTION identity.permission_groups() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 PERFORM identity.require_permission('account.read');
 RETURN coalesce((SELECT jsonb_agg(to_jsonb(g)) FROM identity.permission_group g WHERE g.created_by=identity.actor() OR identity.manages_account(g.created_by) OR identity.can('superadmin.manage')),'[]'::jsonb);
END $$;
CREATE FUNCTION identity.save_permission_group(title text,ctx text,rights text[],request uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE result uuid;
BEGIN
 PERFORM identity.require_permission('role.grant');
 IF rights IS NULL OR cardinality(rights)=0 OR EXISTS(SELECT 1 FROM unnest(rights) a LEFT JOIN identity.permission p ON p.action=a WHERE p.action IS NULL OR NOT p.delegable OR p.context<>ctx OR NOT EXISTS(SELECT 1 FROM identity.effective_assignments(identity.actor()) g WHERE a=ANY(g.actions))) THEN RAISE EXCEPTION 'INVALID_CAPABILITY' USING ERRCODE='42501'; END IF;
 INSERT INTO identity.permission_group(name,context,actions,created_by) VALUES(title,ctx,rights,identity.actor()) RETURNING id INTO result;
 PERFORM identity.security_event('PERMISSION_GROUP_CREATED',result::text,request);RETURN result;
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA identity FROM PUBLIC,app_api,app_auth;
INSERT INTO adtis.schema_migration(version) VALUES('021_delegated_administration');
