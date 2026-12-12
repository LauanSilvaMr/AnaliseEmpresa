SET search_path=pg_catalog;
-- Login apenas com e-mail e senha: o código do autenticador (TOTP) deixa de ser exigido no login,
-- na reautenticação e nas ações sensíveis. Decisão do responsável pelo sistema em 2026-12-08.
-- Não apaga dispositivos nem códigos de recuperação já cadastrados (ficam guardados, sem uso
-- obrigatório); para voltar a exigir MFA basta uma nova migração restaurando identity.mfa_needed
-- e identity.require_privileged_mfa (definições originais em 069_totp_mfa.sql).

-- Nenhuma conta precisa de segundo fator: sessões, auth_credential, auth_session e mfa_context
-- consultam esta função.
CREATE OR REPLACE FUNCTION identity.mfa_needed(uid text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT false
$$;

-- Perfis administrativos (SUPERADMIN, ADMIN_DELEGADO ou ações críticas) não passam mais a exigir MFA.
CREATE OR REPLACE FUNCTION identity.require_privileged_mfa() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 RETURN NEW;
END $$;

UPDATE identity.auth_requirement SET mfa_required=false WHERE mfa_required;

INSERT INTO adtis.schema_migration(version) VALUES('099_login_sem_mfa');
