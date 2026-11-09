
-- Migração 012: aprovação administrativa DISEC.
-- Preserva avaliações existentes e a metodologia legada.

SET search_path = adtis, pg_catalog;

CREATE TABLE disec_approval (
    evaluation_id uuid PRIMARY KEY
        REFERENCES disec_evaluation(id) ON DELETE CASCADE,

    approved_by text NOT NULL
        REFERENCES app_user(id),

    approved_at timestamptz NOT NULL DEFAULT now(),

    justification text NOT NULL
        CHECK (length(trim(justification)) BETWEEN 10 AND 2000),

    approval_mode text NOT NULL DEFAULT 'ADMIN_SINGLE'
        CHECK (approval_mode = 'ADMIN_SINGLE')
);

CREATE INDEX disec_approval_date_idx
    ON disec_approval (approved_at DESC);

-- Isolamento dos dados.
ALTER TABLE disec_approval ENABLE ROW LEVEL SECURITY;
ALTER TABLE disec_approval FORCE ROW LEVEL SECURITY;

CREATE POLICY disec_approval_read
ON disec_approval FOR SELECT
USING (
    actor_role() = 'ADMIN'
    OR (
        actor_role() = 'ANALISTA'
        AND EXISTS (
            SELECT 1
            FROM disec_evaluation e
            JOIN startup s ON s.id = e.startup_id
            WHERE e.id = evaluation_id
              AND s.archived_at IS NULL
        )
    )
);

CREATE POLICY disec_approval_insert
ON disec_approval FOR INSERT
WITH CHECK (
    actor_role() = 'ADMIN'
    AND approved_by = actor_id()
);

-- Permite expurgo controlado pelo mecanismo de retenção.
CREATE POLICY disec_approval_purge_owner
ON disec_approval FOR ALL TO app_migrator
USING (true) WITH CHECK (true);

CREATE FUNCTION protect_disec_approval()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = adtis, pg_catalog
AS $$
DECLARE
    evaluation disec_evaluation;
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF current_user = 'app_migrator'
           AND OLD.evaluation_id::text = ANY(
               coalesce(
                   nullif(current_setting('adtis.purge_targets', true), ''),
                   '{}'
               )::text[]
           )
        THEN
            RETURN OLD;
        END IF;

        RAISE EXCEPTION 'Approval is immutable'
            USING ERRCODE = '23514';
    END IF;

    IF TG_OP = 'UPDATE' THEN
        RAISE EXCEPTION 'Approval is immutable'
            USING ERRCODE = '23514';
    END IF;

    IF actor_role() IS DISTINCT FROM 'ADMIN'
       OR NEW.approved_by IS DISTINCT FROM actor_id()
    THEN
        RAISE EXCEPTION 'Administrator required'
            USING ERRCODE = '42501';
    END IF;

    SELECT *
    INTO evaluation
    FROM disec_evaluation
    WHERE id = NEW.evaluation_id;

    IF NOT FOUND
       OR evaluation.completed_at IS NULL
       OR evaluation.result->>'complete' IS DISTINCT FROM 'true'
    THEN
        RAISE EXCEPTION 'Complete DISEC evaluation required'
            USING ERRCODE = '23514';
    END IF;

    PERFORM pg_advisory_xact_lock(
        hashtext('disec:' || evaluation.startup_id::text)
    );

    IF NOT EXISTS (
        SELECT 1 FROM startup s
        WHERE s.id = evaluation.startup_id
          AND s.archived_at IS NULL
    ) THEN
        RAISE EXCEPTION 'Startup is inactive'
            USING ERRCODE = '23514';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM disec_evaluation newer
        WHERE newer.startup_id = evaluation.startup_id
          AND (newer.created_at, newer.id) >
              (evaluation.created_at, evaluation.id)
    ) THEN
        RAISE EXCEPTION 'Newer evaluation exists'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER disec_approval_guard
BEFORE INSERT OR UPDATE OR DELETE
ON disec_approval
FOR EACH ROW
EXECUTE FUNCTION protect_disec_approval();

-- A API pode consultar aprovações, mas só inserir
-- os três campos necessários.
GRANT SELECT ON disec_approval TO app_api;

GRANT INSERT (
    evaluation_id,
    approved_by,
    justification
) ON disec_approval TO app_api;

REVOKE ALL ON FUNCTION protect_disec_approval() FROM PUBLIC;

INSERT INTO schema_migration(version)
VALUES ('012_disec_approval');
