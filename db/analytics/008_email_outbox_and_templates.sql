-- ADTIS V4 — Central de E-mail Transacional, Templates, Logs e Autoatendimento de Conta/Sessões

SET search_path = pg_catalog;

CREATE TABLE IF NOT EXISTS analytics.email_settings (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  brand_name text NOT NULL DEFAULT 'ADTIS',
  support_email text NOT NULL DEFAULT '',
  reply_to_email text NOT NULL DEFAULT '',
  default_footer text NOT NULL DEFAULT 'Mensagem institucional automática · ADTIS',
  provider_mode text NOT NULL DEFAULT 'auto'
    CHECK (provider_mode IN ('auto', 'smtp', 'resend', 'brevo', 'sandbox_log')),
  updated_by text NOT NULL DEFAULT 'system',
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO analytics.email_settings (singleton)
VALUES (true)
ON CONFLICT (singleton) DO NOTHING;

CREATE TABLE IF NOT EXISTS analytics.email_templates (
  template_key text PRIMARY KEY CHECK (template_key ~ '^[A-Z0-9_]{3,60}$'),
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 120),
  subject text NOT NULL CHECK (char_length(trim(subject)) BETWEEN 2 AND 180),
  heading text NOT NULL CHECK (char_length(trim(heading)) BETWEEN 2 AND 180),
  body_intro text NOT NULL CHECK (char_length(trim(body_intro)) BETWEEN 4 AND 2000),
  cta_label text NOT NULL DEFAULT 'Continuar acesso'
    CHECK (char_length(trim(cta_label)) BETWEEN 2 AND 80),
  active boolean NOT NULL DEFAULT true,
  updated_by text NOT NULL DEFAULT 'system',
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO analytics.email_templates (template_key, name, subject, heading, body_intro, cta_label)
VALUES
  (
    'INVITE',
    'Convite Oficial de Acesso',
    'Convite oficial para acessar a plataforma ADTIS',
    'Você recebeu um convite institucional',
    'Um administrador autorizou seu acesso à plataforma ADTIS. Utilize o código de verificação recebido e o link seguro abaixo para concluir sua ativação e definir sua senha pessoal.',
    'Ativar acesso'
  ),
  (
    'EMAIL_VERIFICATION',
    'Código de Verificação de E-mail (OTP)',
    'Código de verificação de e-mail · ADTIS',
    'Confirme seu endereço de e-mail',
    'Para prosseguir com segurança no seu cadastro institucional, informe o código de 8 dígitos abaixo na tela de verificação. Este código expira em poucos minutos e é de uso único.',
    'Confirmar cadastro'
  ),
  (
    'PASSWORD_RECOVERY',
    'Recuperação de Senha',
    'Recuperação segura de senha · ADTIS',
    'Solicitação de redefinição de senha',
    'Recebemos uma solicitação para redefinir a senha da sua conta ADTIS. Caso tenha sido você, clique no botão abaixo para escolher uma nova senha forte (mínimo de 12 caracteres).',
    'Redefinir senha'
  ),
  (
    'REGISTRATION_APPROVED',
    'Cadastro Aprovado',
    'Seu cadastro no ADTIS foi aprovado',
    'Acesso institucional liberado',
    'Sua solicitação de cadastro passou pela análise administrativa e foi aprovada. Você já pode acessar a plataforma com seu e-mail e a senha definida durante o cadastro.',
    'Entrar na plataforma'
  ),
  (
    'REGISTRATION_REJECTED',
    'Cadastro Não Aprovado',
    'Atualização sobre sua solicitação de cadastro · ADTIS',
    'Solicitação de cadastro analisada',
    'Sua solicitação de cadastro foi analisada pela equipe responsável e não pôde ser aprovada neste momento. Em caso de dúvidas, responda ao suporte institucional.',
    'Acompanhar solicitação'
  ),
  (
    'WELCOME',
    'Boas-vindas ao Portal Empresa / Ecossistema',
    'Bem-vindo ao ecossistema ADTIS',
    'Conta ativada com sucesso',
    'Sua conta no ADTIS já está ativa. Acompanhe diagnósticos, planos de desenvolvimento, documentos e notificações em tempo real diretamente pelo painel.',
    'Acessar painel'
  ),
  (
    'DIAGNOSTIC_RECEIPT',
    'Comprovante de Diagnóstico do Sistema Filho',
    'Diagnóstico recebido pelo ADTIS',
    'Recebemos seu diagnóstico organizacional',
    'Os dados preenchidos no diagnóstico público foram registrados com sucesso no banco institucional do ADTIS e já estão disponíveis para triagem pela equipe técnica.',
    'Acessar Sistema Filho'
  )
ON CONFLICT (template_key) DO NOTHING;

CREATE TABLE IF NOT EXISTS analytics.email_test_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_email text NOT NULL CHECK (char_length(trim(recipient_email)) BETWEEN 3 AND 254),
  template_key text NOT NULL,
  subject text NOT NULL,
  provider text NOT NULL,
  status text NOT NULL CHECK (status IN ('SENT', 'SANDBOX_CAPTURED', 'FAILED')),
  error_message text,
  actor_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_analytics_email_test_log_created
  ON analytics.email_test_log (created_at DESC);

ALTER TABLE analytics.email_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE analytics.email_settings FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS analytics_email_settings_policy ON analytics.email_settings;
CREATE POLICY analytics_email_settings_policy ON analytics.email_settings
  FOR ALL TO app_migrator, app_api, app_worker USING (true) WITH CHECK (true);

ALTER TABLE analytics.email_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE analytics.email_templates FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS analytics_email_templates_policy ON analytics.email_templates;
CREATE POLICY analytics_email_templates_policy ON analytics.email_templates
  FOR ALL TO app_migrator, app_api, app_worker USING (true) WITH CHECK (true);

ALTER TABLE analytics.email_test_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE analytics.email_test_log FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS analytics_email_test_log_policy ON analytics.email_test_log;
CREATE POLICY analytics_email_test_log_policy ON analytics.email_test_log
  FOR ALL TO app_migrator, app_api, app_worker USING (true) WITH CHECK (true);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'app_api') THEN
    GRANT SELECT, INSERT, UPDATE ON analytics.email_settings TO app_api;
    GRANT SELECT, INSERT, UPDATE ON analytics.email_templates TO app_api;
    GRANT SELECT, INSERT ON analytics.email_test_log TO app_api;
    REVOKE UPDATE, DELETE, TRUNCATE ON analytics.email_test_log FROM app_api;
  END IF;
END $$;

-- Funções SECURITY DEFINER para autoatendimento de sessões e senha do usuário autenticado (app_auth)
CREATE OR REPLACE FUNCTION adtis.auth_own_sessions(uid text, current_hash text)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', left(s.token_hash, 12),
        'createdAt', s.created_at,
        'expiresAt', s.expires_at,
        'isCurrent', s.token_hash = current_hash
      )
      ORDER BY s.created_at DESC
    ),
    '[]'::jsonb
  )
  FROM adtis.admin_session s
  WHERE s.user_id = uid
    AND s.revoked_at IS NULL
    AND s.expires_at > now();
$$;

CREATE OR REPLACE FUNCTION adtis.auth_revoke_other_sessions(uid text, current_hash text)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  revoked_count integer;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));
  UPDATE adtis.admin_session
     SET revoked_at = now()
   WHERE user_id = uid
     AND revoked_at IS NULL
     AND expires_at > now()
     AND token_hash IS DISTINCT FROM current_hash;
  GET DIAGNOSTICS revoked_count = ROW_COUNT;
  RETURN revoked_count;
END $$;

CREATE OR REPLACE FUNCTION adtis.auth_change_own_password(
  uid text,
  expected_hash text,
  new_hash text,
  keep_session_hash text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('adtis:authorization'));
  IF NOT identity.is_active(uid)
     OR new_hash IS NULL
     OR length(new_hash) < 20
     OR NOT EXISTS (
       SELECT 1
       FROM adtis.admin_credential c
       WHERE c.user_id = uid
         AND c.password_hash = expected_hash
     ) THEN
    RETURN false;
  END IF;

  UPDATE adtis.admin_credential
     SET password_hash = new_hash,
         updated_at = now()
   WHERE user_id = uid;

  IF keep_session_hash IS NOT NULL THEN
    UPDATE adtis.admin_session
       SET revoked_at = now()
     WHERE user_id = uid
       AND revoked_at IS NULL
       AND token_hash <> keep_session_hash;
  END IF;

  RETURN true;
END $$;

REVOKE ALL ON FUNCTION
  adtis.auth_own_sessions(text, text),
  adtis.auth_revoke_other_sessions(text, text),
  adtis.auth_change_own_password(text, text, text, text)
FROM PUBLIC, app_api, app_auth, app_worker;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'app_auth') THEN
    GRANT EXECUTE ON FUNCTION
      adtis.auth_own_sessions(text, text),
      adtis.auth_revoke_other_sessions(text, text),
      adtis.auth_change_own_password(text, text, text, text)
    TO app_auth;
  END IF;
END $$;
