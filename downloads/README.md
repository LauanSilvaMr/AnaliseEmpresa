# Pacote PostgreSQL

Baixe `AnaliseEmpresa-PostgreSQL.zip`, extraia e siga o `README.md` incluído. O ZIP contém somente SQL, configurações de exemplo sem senhas e instruções. Os scripts originais estão em `db/`.

A partir da raiz extraída:

```sh
psql -X -U postgres -d postgres -f db/instalar-postgres.sql
```

Requer PostgreSQL 16+ e execução pelo `psql` como administrador. O banco é instalado vazio e a senha de app_api é definida interativamente no servidor. A instalação não conecta o site automaticamente nem configura autenticação de produção.

O arquivo `SHA256SUMS` dentro do ZIP permite conferir a integridade. Para regenerar o pacote a partir dos fontes, use `npm run db:package` no projeto e substitua este ZIP pelo resultado gerado em `work/`.
