\set ON_ERROR_STOP on
DO $$ BEGIN RAISE EXCEPTION 'Provisionamento SQL demonstrativo descontinuado. Use scripts/provision-admin.mjs após instalar até 013. Nenhuma conta ou senha foi alterada.'; END $$;
