-- OPCIONAL: cria apenas o registro administrativo do aplicativo, não um login PostgreSQL.
-- O id 'marina' mantém compatibilidade com a API demonstrativa atual.
-- Não substitui a autenticação real necessária para publicar a API em produção.
\set ON_ERROR_STOP on
\prompt 'Nome de exibição do administrador: ' admin_nome
BEGIN;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM adtis.app_user WHERE role='ADMIN' AND active) THEN
   RAISE EXCEPTION 'Já existe um administrador ativo. Nenhum registro foi alterado.';
 END IF;
END $$;
INSERT INTO adtis.app_user(id,name,role,active) VALUES('marina',:'admin_nome','ADMIN',true);
COMMIT;
