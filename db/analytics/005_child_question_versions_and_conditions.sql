-- ADTIS V4 — Versionamento e Condicionais por Perfil/Setor nas perguntas do Sistema Filho

SET search_path = pg_catalog;

ALTER TABLE analytics.child_questions
  ADD COLUMN IF NOT EXISTS target_types jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS target_sectors jsonb NOT NULL DEFAULT '[]'::jsonb;

CREATE TABLE IF NOT EXISTS analytics.child_question_versions (
  version_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version_number integer NOT NULL,
  actor_email text NOT NULL,
  change_summary text NOT NULL DEFAULT '',
  snapshot jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_analytics_child_q_versions_num
  ON analytics.child_question_versions (version_number DESC, created_at DESC);

ALTER TABLE analytics.child_question_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE analytics.child_question_versions FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS analytics_child_q_versions_policy ON analytics.child_question_versions;
CREATE POLICY analytics_child_q_versions_policy ON analytics.child_question_versions
  FOR ALL
  TO app_migrator, app_api, app_worker
  USING (true)
  WITH CHECK (true);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'app_api') THEN
    GRANT SELECT, INSERT ON analytics.child_question_versions TO app_api;
    REVOKE UPDATE, DELETE, TRUNCATE ON analytics.child_question_versions FROM app_api;
  END IF;
END $$;

INSERT INTO analytics.child_question_versions (version_number, actor_email, change_summary, snapshot)
SELECT
  1,
  'system@adtis.org.br',
  'Snapshot inicial oficial (16 perguntas)',
  coalesce(
    (SELECT jsonb_agg(to_jsonb(q) ORDER BY q.stage, q.sort_order) FROM analytics.child_questions q WHERE q.active = true),
    '[]'::jsonb
  )
WHERE NOT EXISTS (SELECT 1 FROM analytics.child_question_versions);
