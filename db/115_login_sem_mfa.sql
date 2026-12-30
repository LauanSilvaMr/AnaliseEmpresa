SET search_path=pg_catalog;
-- Login só com e-mail e senha para todas as contas: o código do autenticador (TOTP) deixa de ser
-- exigido no login, na reautenticação e nas ações sensíveis (que continuam pedindo a senha).
-- Decisão do responsável pelo sistema em 2026-12-16; substitui as exigências das migrações 100, 105 e 107.
-- Não apaga autenticadores nem códigos de recuperação cadastrados: ficam guardados, sem uso.
-- Para voltar a exigir: nova migração com identity.mfa_needed (100) e identity.require_privileged_mfa (107).

-- Sessões, auth_credential, auth_session, reautenticação e mfa_context consultam esta função.
CREATE OR REPLACE FUNCTION identity.mfa_needed(uid text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT false
$$;

-- Novas concessões administrativas não criam mais a exigência.
CREATE OR REPLACE FUNCTION identity.require_privileged_mfa() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 RETURN NEW;
END $$;

UPDATE identity.auth_requirement SET mfa_required=false WHERE mfa_required;

INSERT INTO adtis.schema_migration(version) VALUES('115_login_sem_mfa');
