SET search_path=pg_catalog;
-- PL/pgSQL may switch to a generic plan after repeated executions. These filters and
-- authorization flags require a parameter-specific plan; scope the change to this function.
ALTER FUNCTION workflow.intelligence_portfolio(jsonb) SET plan_cache_mode TO force_custom_plan;
INSERT INTO adtis.schema_migration(version) VALUES('055_intelligence_custom_plan');
