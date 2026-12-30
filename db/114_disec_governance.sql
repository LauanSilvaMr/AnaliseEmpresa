SET search_path=pg_catalog;
-- Official references intentionally start empty. No invented anchors or personas.
CREATE TABLE adtis.disec_catalog (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), kind text NOT NULL CHECK(kind IN ('anchor','persona')),
 name text NOT NULL CHECK(length(btrim(name)) BETWEEN 2 AND 160), area text NOT NULL CHECK(length(btrim(area)) BETWEEN 2 AND 120),
 description text NOT NULL CHECK(length(btrim(description)) BETWEEN 10 AND 4000), active boolean NOT NULL,
 revision bigint NOT NULL DEFAULT 1, updated_by text NOT NULL REFERENCES adtis.app_user(id), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE adtis.disec_phase_term (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), analysis_id uuid NOT NULL REFERENCES adtis.analysis(id),
 stage smallint NOT NULL CHECK(stage BETWEEN 1 AND 8), snapshot jsonb NOT NULL CHECK(jsonb_typeof(snapshot)='object' AND octet_length(snapshot::text)<=524288),
 snapshot_hash text NOT NULL CHECK(snapshot_hash ~ '^[a-f0-9]{64}$'), signed_by text NOT NULL REFERENCES adtis.app_user(id), signed_at timestamptz NOT NULL DEFAULT now(),
 revoked_at timestamptz, revoked_by text REFERENCES adtis.app_user(id), revoke_reason text,
 CHECK((revoked_at IS NULL AND revoked_by IS NULL AND revoke_reason IS NULL) OR (revoked_at IS NOT NULL AND revoked_by IS NOT NULL AND length(btrim(revoke_reason)) BETWEEN 20 AND 2000))
);
CREATE UNIQUE INDEX disec_term_current ON adtis.disec_phase_term(analysis_id,stage) WHERE revoked_at IS NULL;
CREATE FUNCTION adtis.disec_term_immutable() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF OLD.revoked_at IS NOT NULL OR NEW.id<>OLD.id OR NEW.analysis_id<>OLD.analysis_id OR NEW.stage<>OLD.stage OR NEW.snapshot IS DISTINCT FROM OLD.snapshot OR NEW.snapshot_hash<>OLD.snapshot_hash OR NEW.signed_by<>OLD.signed_by OR NEW.signed_at<>OLD.signed_at OR NEW.revoked_at IS NULL OR NEW.revoked_by IS DISTINCT FROM identity.actor() THEN
 RAISE EXCEPTION 'IMMUTABLE_PHASE_TERM' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER disec_term_immutable BEFORE UPDATE ON adtis.disec_phase_term FOR EACH ROW EXECUTE FUNCTION adtis.disec_term_immutable();
CREATE TABLE adtis.disec_schedule_acceptance (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), analysis_id uuid NOT NULL REFERENCES adtis.analysis(id), startup_id uuid NOT NULL REFERENCES adtis.startup(id),
 scheduled_date date NOT NULL, accepted_by text NOT NULL REFERENCES adtis.app_user(id), accepted_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE adtis.disec_followup (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), startup_id uuid NOT NULL REFERENCES adtis.startup(id), evaluation_id uuid NOT NULL REFERENCES adtis.disec_evaluation(id),
 kind text NOT NULL CHECK(kind IN ('appeal','milestone','feedback')), summary text NOT NULL CHECK(length(btrim(summary)) BETWEEN 20 AND 4000),
 evidence text NOT NULL CHECK(length(evidence) BETWEEN 3 AND 1000 AND evidence ~ '^https?://'), month smallint,
 created_by text NOT NULL REFERENCES adtis.app_user(id), created_at timestamptz NOT NULL DEFAULT now(),
 CHECK((kind='milestone' AND month IN (6,12)) OR (kind<>'milestone' AND month IS NULL))
);
CREATE FUNCTION adtis.disec_company_actor(target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT identity.context()='ENTERPRISE' AND identity.can('enterprise.workflow.write',target)
 AND EXISTS(SELECT 1 FROM identity.membership m WHERE m.startup_id=target AND m.user_id=identity.actor() AND m.active)
$$;
REVOKE ALL ON FUNCTION adtis.disec_company_actor(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION adtis.disec_company_actor(uuid) TO app_api;
CREATE FUNCTION adtis.disec_term_operator(target uuid, phase integer) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT identity.can_analysis('evaluation.read',target) AND (identity.can('superadmin.manage') OR EXISTS(SELECT 1 FROM adtis.analysis_flow f WHERE f.analysis_id=target AND f.stage=phase AND identity.actor()=ANY(f.analysts)))
$$;
REVOKE ALL ON FUNCTION adtis.disec_term_operator(uuid,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION adtis.disec_term_operator(uuid,integer) TO app_api;
CREATE FUNCTION adtis.disec_analysis_company(aid uuid,sid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT adtis.disec_company_actor(sid) AND EXISTS(SELECT 1 FROM adtis.analysis WHERE id=aid AND startup_id=sid AND superseded_by IS NULL)
$$;
CREATE FUNCTION adtis.disec_published_result(sid uuid) RETURNS TABLE(id uuid,evaluator_self boolean,published_at timestamptz,config jsonb) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT e.id,e.evaluator=identity.actor(),r.published_at,m.config FROM workflow.result_release r JOIN adtis.disec_evaluation e ON e.id=r.evaluation_id JOIN adtis.disec_method m ON m.version=e.method_version
 WHERE e.startup_id=sid AND (adtis.disec_company_actor(sid) OR identity.can_startup('evaluation.read',sid)) ORDER BY r.published_at DESC LIMIT 1
$$;
CREATE FUNCTION adtis.disec_followup_evaluation(eid uuid,sid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM adtis.disec_published_result(sid) r WHERE r.id=eid AND NOT r.evaluator_self)
$$;
REVOKE ALL ON FUNCTION adtis.disec_analysis_company(uuid,uuid),adtis.disec_published_result(uuid),adtis.disec_followup_evaluation(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION adtis.disec_analysis_company(uuid,uuid),adtis.disec_published_result(uuid),adtis.disec_followup_evaluation(uuid,uuid) TO app_api;
ALTER TABLE adtis.disec_catalog ENABLE ROW LEVEL SECURITY; ALTER TABLE adtis.disec_catalog FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_only ON adtis.disec_catalog TO app_migrator USING(true) WITH CHECK(true);
CREATE POLICY catalog_read ON adtis.disec_catalog FOR SELECT TO app_api USING(identity.can('methodology.read') OR identity.can('methodology.manage'));
CREATE POLICY catalog_add ON adtis.disec_catalog FOR INSERT TO app_api WITH CHECK(identity.can('methodology.manage') AND updated_by=identity.actor());
CREATE POLICY catalog_edit ON adtis.disec_catalog FOR UPDATE TO app_api USING(identity.can('methodology.manage')) WITH CHECK(identity.can('methodology.manage') AND updated_by=identity.actor());
ALTER TABLE adtis.disec_phase_term ENABLE ROW LEVEL SECURITY; ALTER TABLE adtis.disec_phase_term FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_only ON adtis.disec_phase_term TO app_migrator USING(true) WITH CHECK(true);
CREATE POLICY term_read ON adtis.disec_phase_term FOR SELECT TO app_api USING(identity.can_analysis('evaluation.read',analysis_id));
CREATE POLICY term_sign ON adtis.disec_phase_term FOR INSERT TO app_api WITH CHECK(signed_by=identity.actor() AND adtis.disec_term_operator(analysis_id,stage) AND revoked_at IS NULL);
CREATE POLICY term_reopen ON adtis.disec_phase_term FOR UPDATE TO app_api USING(identity.can_analysis('evaluation.read',analysis_id) AND (identity.can('evaluation.reopen',(SELECT startup_id FROM adtis.analysis WHERE id=analysis_id)) OR identity.can('superadmin.manage'))) WITH CHECK(revoked_by=identity.actor());
ALTER TABLE adtis.disec_schedule_acceptance ENABLE ROW LEVEL SECURITY; ALTER TABLE adtis.disec_schedule_acceptance FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_only ON adtis.disec_schedule_acceptance TO app_migrator USING(true) WITH CHECK(true);
CREATE POLICY acceptance_read ON adtis.disec_schedule_acceptance FOR SELECT TO app_api USING(identity.can_startup('evaluation.read',startup_id) OR adtis.disec_company_actor(startup_id));
CREATE POLICY acceptance_add ON adtis.disec_schedule_acceptance FOR INSERT TO app_api WITH CHECK(accepted_by=identity.actor() AND adtis.disec_company_actor(startup_id) AND adtis.disec_analysis_company(analysis_id,startup_id));
ALTER TABLE adtis.disec_followup ENABLE ROW LEVEL SECURITY; ALTER TABLE adtis.disec_followup FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_only ON adtis.disec_followup TO app_migrator USING(true) WITH CHECK(true);
CREATE POLICY followup_read ON adtis.disec_followup FOR SELECT TO app_api USING(identity.can_startup('evaluation.read',startup_id) OR adtis.disec_company_actor(startup_id));
CREATE POLICY followup_add ON adtis.disec_followup FOR INSERT TO app_api WITH CHECK(created_by=identity.actor() AND (adtis.disec_company_actor(startup_id) OR identity.can_startup('evaluation.triage',startup_id)) AND adtis.disec_followup_evaluation(evaluation_id,startup_id));
GRANT SELECT,INSERT,UPDATE ON adtis.disec_catalog,adtis.disec_phase_term TO app_api;
GRANT SELECT,INSERT ON adtis.disec_schedule_acceptance,adtis.disec_followup TO app_api;
INSERT INTO adtis.schema_migration(version) VALUES('114_disec_governance');
