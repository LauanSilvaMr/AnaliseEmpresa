# Criar o banco ADTIS no seu PostgreSQL

Pacote para **PostgreSQL 16 ou superior**, em um servidor dedicado que você administra. Não depende de Supabase nem de Node.js para instalar o banco. Requer o programa `psql` e uma conta administrativa, normalmente `postgres`.

## 1. Criar banco, tabelas e permissões

Na raiz do pacote extraído, execute:

```sh
psql -X -U postgres -d postgres -f db/instalar-postgres.sql
```

Se estiver em outra máquina, acrescente `-h HOST -p 5432`. No Linux com autenticação local por usuário do sistema, pode ser necessário:

```sh
sudo -u postgres psql -X -d postgres -f /caminho/absoluto/db/instalar-postgres.sql
```

O usuário do sistema `postgres` precisa conseguir ler a pasta do pacote. Se estiver usando Windows, abra o terminal onde `psql` está instalado. Este instalador contém comandos próprios do **psql** (`\connect`, `\ir`, `\gexec`, `\if`): não cole o arquivo inteiro no editor SQL do pgAdmin.

O instalador cria:

- Banco `adtis`, UTF-8, proprietário `app_migrator` sem login.
- Schema privado `adtis` e as onze tabelas do sistema: versões de migração, usuários, startups, análises, notas, alertas, comentários, auditoria, outbox, idempotência e identificação CPF/CNPJ.
- RLS obrigatório nas nove tabelas operacionais protegidas, validação de estados e preservação da auditoria.
- Papel `app_api` para a API, sem poderes de migração, superusuário ou bypass de RLS.
- Papéis `app_worker` e `app_leitor` reservados, sem login nem privilégios operacionais nesta fase.

Nenhuma startup, avaliação, senha ou usuário demonstrativo é inserido automaticamente. O instalador não usa DROP DATABASE, TRUNCATE ou exclusão de dados. Pode ser executado novamente: as migrações já aplicadas são ignoradas e registros existentes permanecem. Bancos/schemas de outro proprietário ou papéis com privilégios incompatíveis fazem a instalação parar. Como CREATE DATABASE não é transacional, uma falha pode deixar o banco criado; corrija a causa e execute novamente, sem apagar a base.

## 2. Definir a senha da API no próprio servidor

Entre no `psql` com a conta administrativa:

```sh
psql -X -U postgres -d adtis
```

Dentro do psql, execute:

```text
SET password_encryption = 'scram-sha-256';
\password app_api
ALTER ROLE app_api LOGIN;
\q
```

`\password` solicita e confirma a senha sem colocá-la no arquivo SQL nem no histórico de comandos. Guarde-a no gerenciador de segredos do servidor da API. Em uma instalação nova, `app_api` permanece sem login até você concluir essa etapa; repetir o instalador não troca nem remove uma senha já configurada. Não envie a senha pela conversa.

## 3. Configurar rede e TLS

Os arquivos em `config/` são **modelos para adaptar**, não configurações prontas para substituir as existentes:

- `postgresql.conf.example`: usar IP privado, TLS 1.2+ e certificado cujo nome corresponda ao hostname usado pela API.
- `pg_hba.conf.example`: aceitar somente o IP da API, via TLS e SCRAM; inserir antes de regras genéricas. Manter o acesso administrativo local.
- `api.env.example`: nomes das variáveis esperadas pelo servidor da API, sem segredos reais.

Instale certificado e chave privados com as permissões exigidas pelo PostgreSQL. Alterações em `listen_addresses` e TLS podem exigir reinicialização planejada; regras HBA podem ser recarregadas. No firewall, libere 5432 somente para o IP privado da API. Não abra a porta para toda a internet. O instalador SQL não configura firewall nem emite certificado.

Verifique a conexão da API com validação completa de certificado:

```sh
psql 'host=postgres.seu-dominio-interno port=5432 dbname=adtis user=app_api sslmode=verify-full sslrootcert=/caminho/ca-postgres.crt' -W
```

A senha é solicitada pelo terminal. Dentro dessa conexão:

```sql
SELECT current_user;
SELECT ssl, version FROM pg_stat_ssl WHERE pid=pg_backend_pid();
```

A expectativa é `app_api` e `ssl = true`. Ausência de uma identidade de aplicação pode fazer consultas a dados retornarem zero linhas: é o comportamento esperado da RLS, não erro de instalação. A API define a identidade autorizada dentro de cada transação; não forneça a senha SQL aos usuários finais.

## 4. Verificar estrutura e permissões novamente

```sh
psql -X -U postgres -d adtis -f db/self-hosted/20-verificar.sql
```

Essa verificação confirma schema e permissões. Ela **não certifica TLS, firewall, backups, failover ou autenticação do site**.

## 5. Administrador inicial (opcional)

O banco sai sem dados. O arquivo abaixo pode criar apenas o registro administrativo compatível com a API demonstrativa atual, se você precisar testar:

```sh
psql -X -U postgres -d adtis -f db/self-hosted/30-admin-opcional.sql
```

Ele pede o nome e recusa criar outro administrador ativo. O identificador técnico `marina` é legado da API atual; o nome exibido será o que você informar. Isso não cria login PostgreSQL, não define senha do administrador do site e não habilita autenticação de produção. A vinculação a uma identidade real será feita na integração da API.

## 6. Próxima etapa: ligar a aplicação

Conecte somente o backend ao PostgreSQL usando `app_api`, senha guardada como segredo e CA válida. O navegador nunca se conecta diretamente ao banco. Não execute o script `npm run db:migrate` de desenvolvimento contra esse servidor: ele prepara o contêiner local e credenciais específicas do ambiente de desenvolvimento; use este instalador para a instalação independente.

O site publicado ainda é uma demonstração e não passa a usar seu servidor só por instalar este banco. Será necessário configurar a API de produção e a autenticação real do administrador; a API demonstrativa atual bloqueia `NODE_ENV=production`. Também será preciso preparar backups e testar uma restauração antes de guardar dados reais. Nenhum desses serviços é criado automaticamente por este pacote.

As migrações `db/001_core.sql` a `db/007_startup_onboarding.sql` são as mesmas versões utilizadas pelo projeto AnaliseEmpresa. Novas migrações devem ser acrescentadas, sem editar versões já aplicadas.
