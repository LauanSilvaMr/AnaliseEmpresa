SET search_path=adtis,pg_catalog;
DROP POLICY comment_write ON analysis_comment;
CREATE POLICY comment_write ON analysis_comment FOR INSERT WITH CHECK (
  actor_role() IN ('ADMIN','ANALISTA')
  AND actor_id=adtis.actor_id()
  AND EXISTS (SELECT 1 FROM analysis a WHERE a.id=analysis_id AND (a.assigned_to=adtis.actor_id() OR a.state='EM_REVISAO' OR actor_role()='ADMIN'))
);
INSERT INTO schema_migration(version) VALUES ('002_comment_policy');
