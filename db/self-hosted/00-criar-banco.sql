-- Este arquivo usa \gexec do psql; CREATE DATABASE não pode ficar em transação.
DO $$
DECLARE role_name text; existing pg_roles;
BEGIN
 IF current_setting('server_version_num')::integer < 160000 THEN
   RAISE EXCEPTION 'É necessário PostgreSQL 16 ou superior';
 END IF;
 IF NOT (SELECT rolsuper FROM pg_roles WHERE rolname=current_user) THEN
   RAISE EXCEPTION 'Execute o instalador com uma conta administrativa do PostgreSQL (ex.: postgres)';
 END IF;
 FOR role_name IN SELECT unnest(ARRAY['app_migrator','app_api','app_auth','app_worker','app_leitor']) LOOP
   SELECT * INTO existing FROM pg_roles WHERE rolname=role_name;
   IF FOUND THEN
     IF existing.rolsuper OR existing.rolbypassrls OR existing.rolcreatedb OR existing.rolcreaterole OR existing.rolreplication THEN
       RAISE EXCEPTION 'O papel existente % tem privilégios incompatíveis. Use uma instância dedicada ou revise-o antes de instalar.',role_name;
     END IF;
     IF role_name NOT IN ('app_api','app_auth','app_worker') AND existing.rolcanlogin THEN
       RAISE EXCEPTION 'O papel % deve estar como NOLOGIN nesta instalação',role_name;
     END IF;
     IF EXISTS(SELECT 1 FROM pg_auth_members WHERE member=existing.oid) THEN
       RAISE EXCEPTION 'O papel % não pode herdar ou assumir outros papéis',role_name;
     END IF;
   END IF;
 END LOOP;
 IF EXISTS(SELECT 1 FROM pg_database WHERE datname='adtis' AND pg_get_userbyid(datdba)<>'app_migrator') THEN
   RAISE EXCEPTION 'Já existe um banco adtis de outro proprietário. O instalador não altera nem apaga esse banco.';
 END IF;
END $$;

-- A criação dos papéis é transacional. Nenhum deles recebe senha ou superusuário.
BEGIN;
DO $$ DECLARE role_name text; BEGIN
 FOR role_name IN SELECT unnest(ARRAY['app_migrator','app_api','app_auth','app_worker','app_leitor']) LOOP
   IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=role_name) THEN
     EXECUTE format('CREATE ROLE %I NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT',role_name);
     EXECUTE format('COMMENT ON ROLE %I IS %L',role_name,'ADTIS — papel técnico do aplicativo');
   END IF;
 END LOOP;
END $$;
COMMIT;

SELECT 'CREATE DATABASE adtis OWNER app_migrator ENCODING ''UTF8'' TEMPLATE template0'
WHERE NOT EXISTS(SELECT 1 FROM pg_database WHERE datname='adtis')
\gexec

REVOKE ALL ON DATABASE adtis FROM PUBLIC;
GRANT CONNECT ON DATABASE adtis TO app_api,app_auth,app_worker;
ALTER ROLE app_auth SET search_path=pg_catalog;
ALTER ROLE app_auth SET statement_timeout='5s';
ALTER ROLE app_auth CONNECTION LIMIT 10;
ALTER ROLE app_api SET search_path=adtis,pg_catalog;
ALTER ROLE app_api SET statement_timeout='5s';
ALTER ROLE app_api SET idle_in_transaction_session_timeout='10s';
ALTER ROLE app_api CONNECTION LIMIT 20;
ALTER ROLE app_leitor SET default_transaction_read_only=on;
