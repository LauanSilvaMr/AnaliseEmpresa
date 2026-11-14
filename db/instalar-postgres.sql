-- Execute com psql, conectado ao banco postgres como administrador do servidor.
-- Exemplo: psql -X -U postgres -d postgres -f db/instalar-postgres.sql
\set ON_ERROR_STOP on
\if :{?adtis_install_through}
\else
\set adtis_install_through 39
\endif
\echo 'ADTIS — criação do banco PostgreSQL 16+'
\ir self-hosted/00-criar-banco.sql
\connect adtis
\ir self-hosted/10-aplicar-schema.sql
\ir self-hosted/20-verificar.sql
\echo 'Estrutura instalada. Gate de autorização preservado. Nenhuma senha ou conta foi criada.'
\echo 'Defina a senha de app_api com o comando interativo: \password app_api'
\echo 'Depois habilite a conexão: ALTER ROLE app_api LOGIN;'

\echo 'Para instalação vazia: executar primeiro -v adtis_install_through=13, provisionar lsnADMIN com scripts/provision-admin.mjs, depois aplicar o alvo completo.'
\echo 'Configure app_auth e app_worker separadamente; nunca reutilize credenciais da API.'
