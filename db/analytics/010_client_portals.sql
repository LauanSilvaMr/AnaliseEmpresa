-- ADTIS V4 — Painéis Configuráveis pelo Superadmin para Clientes (/cliente/<slug> + Portal Empresa)

SET search_path = pg_catalog;

CREATE TABLE IF NOT EXISTS analytics.client_portals (
  portal_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]{3,64}$'),
  startup_id uuid,
  client_name text NOT NULL CHECK (char_length(trim(client_name)) BETWEEN 2 AND 120),
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 2 AND 160),
  welcome_message text NOT NULL DEFAULT '',
  accent_color text NOT NULL DEFAULT '#14574B' CHECK (accent_color ~ '^#[0-9a-fA-F]{6}$'),
  contact_email text NOT NULL DEFAULT '',
  contact_whatsapp text NOT NULL DEFAULT '',
  modules jsonb NOT NULL DEFAULT '{
    "journey": true,
    "disec_score": true,
    "sector_benchmark": true,
    "action_plan": true,
    "documents": true,
    "meetings": true,
    "opportunities": true,
    "communications": true,
    "export_report": true
  }'::jsonb,
  custom_kpis jsonb NOT NULL DEFAULT '[]'::jsonb,
  pinned_notices jsonb NOT NULL DEFAULT '[]'::jsonb,
  published boolean NOT NULL DEFAULT true,
  created_by text NOT NULL DEFAULT 'superadmin',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_analytics_client_portals_startup
  ON analytics.client_portals (startup_id)
  WHERE startup_id IS NOT NULL;

ALTER TABLE analytics.client_portals ENABLE ROW LEVEL SECURITY;
ALTER TABLE analytics.client_portals FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS analytics_client_portals_policy ON analytics.client_portals;
CREATE POLICY analytics_client_portals_policy ON analytics.client_portals
  FOR ALL TO app_migrator, app_api, app_worker USING (true) WITH CHECK (true);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'app_api') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON analytics.client_portals TO app_api;
  END IF;
END $$;

INSERT INTO analytics.client_portals (
  slug,
  startup_id,
  client_name,
  title,
  welcome_message,
  accent_color,
  contact_email,
  custom_kpis,
  pinned_notices,
  published,
  created_by
)
VALUES (
  'padrao-adtis',
  NULL,
  'Modelo Institucional ADTIS',
  'Portal Executivo do Cliente · ADTIS',
  'Acompanhe em tempo real a evolução da sua empresa na metodologia DISEC, compare seu desempenho com a mediana anônima do setor e acesse pendências documentais, metas e agenda de mentorias.',
  '#14574B',
  'atendimento@adtis.gov.br',
  '[
    {"label":"Índice de Maturidade Meta","value":"4.0 / 5.0","target":"Trilha Converter","status":"meta"},
    {"label":"Documentação Regularizada","value":"100%","target":"Compliance em dia","status":"ok"},
    {"label":"Ciclo de Evolução","value":"30 / 60 / 90 dias","target":"Acompanhamento contínuo","status":"info"}
  ]'::jsonb,
  '[
    {"title":"Transparência & LGPD","message":"Este painel exibe apenas indicadores da sua empresa e médias anônimas do ecossistema, exatamente conforme configurado pelo Superadmin.","level":"info"},
    {"title":"Acesso Completo no Portal Empresa","message":"Para enviar documentos ou responder mensagens ao consultor, entre com sua conta no Portal Empresa.","level":"tip"}
  ]'::jsonb,
  true,
  'system'
)
ON CONFLICT (slug) DO NOTHING;
