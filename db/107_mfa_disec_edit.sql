SET search_path=pg_catalog;
-- 1.4 · MFA para quem edita a avaliação DISEC (evaluation.disec.edit), por decisão do responsável em 2026-12-12.
-- Aditiva: amplia a regra das migrações 100 e 105; a visualização continua só com senha.
-- A conta original lsnADMIN segue docs/MFA-ATIVACAO-PENDENTE.md e não recebe a exigência aqui.
-- Efeito: quem entra só com senha e tem a permissão cai no cadastro do autenticador no próximo login
-- (fluxo setupRequired já existente); sessões só com senha dessas contas deixam de valer.

CREATE OR REPLACE FUNCTION identity.require_privileged_mfa() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF NEW.user_id<>'lsnADMIN' AND NEW.revoked_at IS NULL
  AND (
   NEW.role='SUPERADMIN'
   OR 'superadmin.manage'=ANY(NEW.actions)
   OR 'evaluation.disec.edit'=ANY(NEW.actions)
   OR (
    NEW.role='ADMIN_DELEGADO'
    AND EXISTS(
     SELECT 1 FROM identity.permission p
     WHERE p.action=ANY(NEW.actions) AND p.critical
    )
   )
  ) THEN
  INSERT INTO identity.auth_requirement(user_id,mfa_required) VALUES(NEW.user_id,true)
  ON CONFLICT(user_id) DO UPDATE SET mfa_required=true;
 END IF;
 RETURN NEW;
END $$;

INSERT INTO identity.auth_requirement(user_id,mfa_required)
SELECT DISTINCT a.user_id,true
FROM identity.assignment a
WHERE a.user_id<>'lsnADMIN' AND a.revoked_at IS NULL AND a.expires_at>now()
 AND 'evaluation.disec.edit'=ANY(a.actions)
ON CONFLICT(user_id) DO UPDATE SET mfa_required=true;

-- Relatório de quem precisa cadastrar o autenticador: exigência ativa, conta ativa e nenhum dispositivo confirmado.
-- Só identificador e login institucional; nenhum segredo, hash ou código.
CREATE OR REPLACE FUNCTION identity.mfa_enrollment_pending()
RETURNS TABLE(user_id text, login text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT r.user_id, (SELECT min(p.login) FROM identity.principal p WHERE p.user_id=r.user_id)
 FROM identity.auth_requirement r
 JOIN adtis.app_user u ON u.id=r.user_id AND u.active
 WHERE r.mfa_required
  AND NOT EXISTS(SELECT 1 FROM identity.mfa_device d WHERE d.user_id=r.user_id AND d.confirmed_at IS NOT NULL)
 ORDER BY 2, 1
$$;
REVOKE ALL ON FUNCTION identity.mfa_enrollment_pending() FROM PUBLIC;

DO $$
DECLARE n integer;
BEGIN
 SELECT count(*) INTO n FROM identity.mfa_enrollment_pending();
 RAISE NOTICE 'MFA: % conta(s) precisam cadastrar o autenticador (SELECT * FROM identity.mfa_enrollment_pending()).', n;
END $$;

INSERT INTO adtis.schema_migration(version) VALUES('107_mfa_disec_edit');
