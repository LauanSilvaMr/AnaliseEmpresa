SET search_path=pg_catalog;
-- Restaura MFA seletivo apenas para contas Superadmin delegadas (ou com dispositivo TOTP confirmado),
-- mantendo o login direto apenas com e-mail e senha para usuários de visualização e analistas.

CREATE OR REPLACE FUNCTION identity.mfa_needed(uid text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM identity.auth_requirement WHERE user_id=uid AND mfa_required)
  OR EXISTS(SELECT 1 FROM identity.mfa_device WHERE user_id=uid AND confirmed_at IS NOT NULL)
$$;

CREATE OR REPLACE FUNCTION identity.require_privileged_mfa() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF NEW.user_id<>'lsnADMIN' AND NEW.revoked_at IS NULL
  AND (NEW.role='SUPERADMIN' OR 'superadmin.manage'=ANY(NEW.actions)) THEN
  INSERT INTO identity.auth_requirement(user_id,mfa_required) VALUES(NEW.user_id,true)
  ON CONFLICT(user_id) DO UPDATE SET mfa_required=true;
 END IF;
 RETURN NEW;
END $$;

UPDATE identity.auth_requirement SET mfa_required=false
WHERE mfa_required
 AND NOT EXISTS(
  SELECT 1 FROM identity.effective_assignments(user_id) a
  WHERE a.role='SUPERADMIN' OR 'superadmin.manage'=ANY(a.actions)
 );

INSERT INTO identity.auth_requirement(user_id,mfa_required)
SELECT DISTINCT a.user_id,true
FROM identity.assignment a
WHERE a.user_id<>'lsnADMIN' AND a.revoked_at IS NULL AND a.expires_at>now()
 AND (a.role='SUPERADMIN' OR 'superadmin.manage'=ANY(a.actions))
ON CONFLICT(user_id) DO UPDATE SET mfa_required=true;

INSERT INTO adtis.schema_migration(version) VALUES('100_superadmin_mfa_only');
