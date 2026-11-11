# Validação ADTIS em PostgreSQL 18 descartável

Data: 11/11/2026. Branch: `feat/railway-test-auth`.

Resultado: migrações 001–013 e autenticação administrativa aprovadas no PostgreSQL 18.6. A aplicação pode avançar para a configuração de testes privados na Railway, condicionada à configuração real de TLS, variáveis e acesso privado descrita abaixo. Não houve conexão à Railway nem validação de uma implantação remota.

## Destino e isolamento comprovados

- Contêiner: `adtis-pg18-teste`.
- ID completo: `03d3d20982397b7a5836d360c6c56117406b35392c003bd2154715f81b964385`.
- Imagem: `postgres:18-bookworm`; versão consultada: `18.6 (Debian 18.6-1.pgdg12+2)`.
- Banco: exclusivamente `adtis_test`; identificador do cluster: `7706744077680300074`.
- Estado inicial: zero tabelas, views e sequências de usuário; nenhum papel `app_api`, `app_auth` ou `app_migrator`.
- Rede Docker `none`, sem portas publicadas e sem mounts/volumes.

O script exige o ID completo e verifica nome, imagem, estado, rede, portas e ausência de mounts. O acesso usa somente `docker exec` preso a esse ID e o loopback interno do contêiner. Não há socket TCP aberto no host. Cada conexão verifica banco, versão principal, endereço interno e TLS; a conexão administrativa compara também o identificador do cluster. Antes de cada query, o script revalida o contêiner e o canal TLS. PostgreSQL não permite trocar de banco numa conexão estabelecida.

O TLS estava inicialmente desligado somente no PostgreSQL descartável. Foram gerados certificados temporários com SAN `localhost`, validade de dois dias, e habilitado TLS nesse contêiner. As regras HBA temporárias exigem SCRAM e TLS para `app_api` e `app_auth`. O usuário `postgres` conserva o acesso administrativo local já existente. Os arquivos ficam na camada gravável do contêiner, que não tem volumes. A verificação TLS da aplicação permaneceu intacta.

O contêiner não foi removido; certificados temporários e dados de teste foram preservados. As senhas descartáveis foram geradas em memória e não constam do relatório, dos arquivos `.env` ou do código. Ao terminar, o script revogou todas as sessões de teste ainda ativas.

## Execuções e resultados

| Verificação | Resultado |
| --- | --- |
| Migrações 001–013 no banco inicialmente vazio | Aprovado; 13 versões registradas |
| Reexecução do runner e lista exata das versões | Aprovado; sem reaplicar migrações registradas |
| Papéis de runtime sem superusuário, criação de banco/papel, replicação, bypass RLS ou herança | Aprovado |
| `app_migrator` NOLOGIN e proprietário das tabelas/sequências | Aprovado |
| Runtime sem membership, SET ROLE de migração ou criação de tabelas no schema | Aprovado |
| `app_auth` sem privilégios de tabela e com EXECUTE em somente quatro funções ADTIS | Aprovado após correção |
| `app_api` sem acesso às credenciais, sessões ou funções de autenticação | Aprovado |
| RLS forçado nas tabelas de domínio; RLS habilitado nas tabelas de autenticação | Aprovado |
| RLS comportamental: catálogo invisível sem ator, visível com ADMIN, inserção anônima rejeitada | Aprovado |
| Diagnóstico real `requireIsolatedDatabase` como `app_api` | `healthy`, PostgreSQL principal 18 |
| Senha PostgreSQL incorreta | Rejeitada com `28P01` |
| Hostname TLS incorreto | Rejeitado com `ERR_TLS_CERT_ALTNAME_INVALID` |
| CA não confiável | Rejeitada |
| Provisionamento e rotação de senha `lsnADMIN` sem seed | Aprovado |
| Login scrypt válido e rejeição de senha incorreta | Aprovado |
| Banco armazena SHA-256 do token, sem token bruto | Aprovado |
| Persistência da sessão com outra conexão e outra instância do serviço de autenticação | Aprovado |
| Logout, expiração, conta desativada, perda de ADMIN e rotação de senha | Acesso revogado conforme cada caso |
| Handler HTTP com PostgreSQL real: login → sessão → logout → 401 | Aprovado; requisições em memória, sem porta HTTP |
| Cookie hospedado seguro, origem indevida e rota demonstrativa na Railway | Aprovado |
| `npm run test:auth` | Aprovado |
| Testes `session-client.test.mjs` e `database-status.test.mjs` | Aprovados |
| `npm run build` | Aprovado |

Os testes reais usam o módulo `createAuth` e o handler HTTP da aplicação. Não foi iniciado um servidor público. Não foi executado `npm run test:integration`, pois os testes legados podem criar/apagar bancos e executar seed. Não houve teste de navegador ou reinício do processo PostgreSQL; a persistência foi comprovada abrindo outra conexão e reconstruindo o serviço de autenticação.

## Problemas encontrados e correções

1. **Permissões de funções via PUBLIC.** A enumeração real mostrou que `app_auth` podia executar nove funções legadas além das quatro funções de autenticação. A revogação de privilégios padrão limitada ao schema, existente na migração 004, não removia o padrão global de EXECUTE para PUBLIC. O runner agora revoga esse padrão global para `app_migrator` antes das migrações e remove EXECUTE público das funções existentes do schema. A migração 013 também contém a proteção. Instalações já na 013 recebem o reparo ao executar o runner atualizado. Testamos ainda uma função nova dentro de transação revertida: nem `app_api` nem `app_auth` recebem EXECUTE implicitamente. Nenhuma migração 001–012 foi editada. A semântica é documentada pelo [PostgreSQL 18](https://www.postgresql.org/docs/18/sql-alterdefaultprivileges.html).

2. **Scripts acoplados à conexão padrão.** Migração e provisionamento foram refatorados para exportar funções que recebem cliente já conectado. A execução CLI continua usando a configuração normal; importar esses módulos não abre conexão nem carrega `.env.local`. O teste usa o mesmo código de produção com um transporte isolado e credenciais descartáveis.

3. **Instrumentação do teste.** A primeira tentativa foi interrompida porque `pg_stat_ssl` retornou metadados limitados após `SET ROLE`; não houve commit nessa tentativa. A guarda agora verifica identidade inicialmente e mantém a confirmação do canal TLS e do Docker antes das queries, inclusive em transações abortadas. Os testes negativos também exigiram preservar a ordem dos eventos TLS/close no adaptador Docker para capturar o erro original. Esses ajustes são exclusivos da ferramenta de teste.

Não foram encontradas incompatibilidades de sintaxe SQL das migrações com PostgreSQL 18.6. O problema real encontrado foi de permissões.

## Arquivos desta etapa

- `scripts/migrate.mjs`: função exportada, padrão global seguro e reparo de privilégios públicos.
- `scripts/provision-admin.mjs`: função exportada com cliente explícito; CLI preservada.
- `db/013_admin_auth.sql`: remoção de permissões públicas legadas e padrão seguro.
- `scripts/validate-pg18-disposable.mjs`: validador reproduzível com destino fixo e testes reais.
- `docs/VALIDACAO-PG18-DESCARTAVEL.md`: este relatório.
- `docs/RAILWAY-PRIVATE-AUTH.md`: referência para esta validação posterior.

`server/config.mjs` foi inspecionado e não precisou ser alterado. A alteração anterior em `api/index.mjs` e todos os arquivos experimentais foram preservados. O build atualizou os artefatos ignorados em `dist` sem limpeza prévia.

## Próxima fase: configurar a Railway

1. Definir `NODE_ENV=production`, `AUTH_MODE=admin`, `APP_ORIGIN` com HTTPS e a origem privada exata; usar `PORT` fornecida pela plataforma. O container da aplicação usa `HOST=0.0.0.0` internamente, mantendo a restrição de acesso pela configuração de rede.
2. Definir explicitamente `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_APP_PASSWORD` e `DB_AUTH_PASSWORD`. O projeto usa DB_* e não consome `DATABASE_URL` automaticamente. Não confiar nos valores locais padrão de host/porta/nome.
3. Confirmar que o endpoint PostgreSQL selecionado oferece TLS com hostname e cadeia verificáveis. Configurar `DB_CA_CERT` ou `DB_CA_PATH` conforme necessário. Os certificados deste teste não servem para a Railway. Se o endpoint não cumprir TLS verificável, esta condição bloqueia a implantação; não desativar a validação.
4. Preparar uma execução administrativa autorizada do runner, com `DB_ADMIN_USER` e `DB_ADMIN_PASSWORD`, para criar papéis e migrar somente o banco Railway de testes identificado. Os privilégios administrativos reais da plataforma não foram verificados nesta etapa.
5. Provisionar `lsnADMIN` com `ADMIN_PASSWORD` novo e secreto usando `scripts/provision-admin.mjs --apply`. Não executar seed nem copiar as credenciais descartáveis. Remover segredos administrativos do runtime.
6. Providenciar acesso privado com HTTPS para o navegador do operador; não criar domínio público como parte desta validação. A rede privada entre serviços, sozinha, não garante acesso privado pelo navegador.
7. Após autorização para a fase Railway, validar o fluxo completo lá. O limite de login atual é por processo: manter instância única de testes privados ou implementar limitador compartilhado antes de usar réplicas.

## Repetição controlada

Em um novo contêiner vazio com o mesmo nome, imagem, rede e ausência de mounts, inspecionar e fornecer o novo ID completo:

```sh
node scripts/validate-pg18-disposable.mjs --container-id <ID-completo-confirmado>
```

Somente para repetir no banco de teste já preparado por esta ferramenta, acrescentar `--resume`. Isso modifica TLS/HBA e rotaciona exclusivamente credenciais descartáveis; não é uma verificação somente leitura. O comando deixa o contêiner e os recursos de teste preservados. Nunca usar essa ferramenta para um contêiner com dados reais ou volumes.
