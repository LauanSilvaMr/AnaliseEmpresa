# Atualização V2 na Railway — diagnóstico e roteiro operacional

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans para executar este roteiro em sequência. As etapas operacionais abaixo continuam pendentes; escrever o roteiro não autoriza sua execução no ambiente real.

**Goal:** reconciliar a V2 local com o último deploy conhecido e definir uma atualização recuperável, preservando contas e dados existentes.

**Architecture:** aplicação integrada React/Vite + API Node, PostgreSQL com papéis separados e migrações transacionais. Ativação da V2 por `ADTIS_V2_ENABLED=true`, depois da atualização do banco e da validação da instalação com a flag desligada.

**Tech Stack:** Node 22 na imagem Docker existente, PostgreSQL, React, Vite, Playwright.

**Spec:** [Plano mestre](../../PLANO-MESTRE-ADTIS-2.0.md) e [homologação V2](../../HOMOLOGACAO-V2-2026-11-14.md).

## Restrições

- Este diagnóstico não executa commit, push, deploy, migrações ou alterações de contas e credenciais reais.
- Preservar `lsnADMIN`, sua senha atual, empresas, respostas, avaliações e autoria.
- Não executar seed, demonstração ou testes de integração contra o banco real.
- Migrações ficam separadas de build/start; segredos administrativos não permanecem no runtime.
- Backup com restauração comprovada e autorização operacional específica antecedem mudanças reais.

## Evidências coletadas em 16/11/2026

| Camada | Evidência | Limite |
| --- | --- | --- |
| Checkout | Branch `feat/railway-test-auth`, HEAD `c20e568a6c37464b3b97d3e1ce1b95a1a376bb42` | V2 está em alterações locais, incluindo arquivos não rastreados |
| GitHub | Comparação via conector: branch remota idêntica ao HEAD, 0 commits à frente/atrás | Não inclui a V2 local |
| Deploy registrado | Deployment GitHub `7789023477`, ambiente `ADTIS-TESTES / production`, SHA `c20e568a6c37464b3b97d3e1ce1b95a1a376bb42` | Registro de deploy não comprova o estado atual do serviço |
| Resultado registrado | `success` em 14/11/2026 às 11:39:14, America/Fortaleza | Obtido pela API GitHub; sem inspeção autenticada da Railway |
| Railway | Projeto `4c107902-1857-48f7-bb97-25c42002f594`; serviço `b564eccf-9fd9-45d9-8c79-7d5a1fb51d43`; ambiente `ab65d7c0-263c-437e-b189-73d581f06698` | Identificados pelo status do commit |
| Banco remoto | Não consultado | Versão, migrações aplicadas, roles e identidade administrativa não confirmados |
| HTTP remoto | URL da aplicação ainda não identificada | Pendente confirmação da URL e do destino pelo operador |

Fontes remotas: [commit](https://github.com/LauanSilvaMr/AnaliseEmpresa/commit/c20e568a6c37464b3b97d3e1ce1b95a1a376bb42), [serviço Railway](https://railway.com/project/4c107902-1857-48f7-bb97-25c42002f594/service/b564eccf-9fd9-45d9-8c79-7d5a1fb51d43?environmentId=ab65d7c0-263c-437e-b189-73d581f06698).

O acesso GitHub via shell exigiu liberação de rede; o conector confirmou a comparação de refs. Não foi localizado CLI Railway nem vínculo local `.railway`. Nenhum conteúdo de `.env.local` ou de arquivos privados de senhas foi exibido.

## Diferenças relevantes e impedimentos

1. **Código da V2 não publicado.** O último deploy registrado é anterior às alterações locais. Gerar um candidato revisado, incluindo `db/014_v2_identity.sql`, `db/015_v2_questionnaires_portal.sql`, novos módulos `server/`, `shared/questionnaire.mjs`, `src/v2/`, executores e testes. Conferir todos os demais arquivos modificados; não usar inclusão indiscriminada de arquivos privados.
2. **Migrador tem efeitos no cluster.** `scripts/migrate.mjs` executa `ALTER ROLE` para `app_api` e `app_auth`, inclusive senhas, limites e privilégios. Esses papéis são globais ao cluster. Usar os segredos atuais, verificar outros consumidores e não gerar novas senhas automaticamente. Mesmo sem novas migrações o runner ajusta papéis e grants. O alvo padrão é 015; a CLI não recebe `--through`.
3. **Migração do Superadmin depende da conta existente.** A 014 cria a identidade V2 a partir de `app_user.id='lsnADMIN' AND role='ADMIN'`; o login reutiliza `admin_credential.password_hash`. Confirmar conta ativa e credencial existente antes da migração. Não executar `provision-admin.mjs --apply` como atualização: ele pode trocar a senha e revogar sessões.
4. **E-mail externo exige desenvolvimento.** `server/mail.mjs` somente entrega em SMTP loopback (`127.0.0.1`/`::1`), sem transporte externo autenticado/TLS. Definir `ADTIS_SMTP_HOST` de um provedor não resolve. Implementar e homologar um transporte de produção antes de depender de convites ou recuperação por e-mail. A caixa privada contém links com tokens e exige proteção e retenção.
5. **Anexos exigem persistência.** `ADTIS_PRIVATE_STORAGE` usa diretório temporário quando ausente. O runtime Docker executa como usuário `node`; montar volume privado gravável e conferir persistência após substituição do contêiner. `ADTIS_MAIL_DIRECTORY` também deve ficar fora de `dist`, em armazenamento privado persistente. Não configurar réplicas enquanto arquivos e limitação de login dependerem da instância.
6. **Retorno de código precisa preservar MFA.** Desligar V2 não equivale a um rollback de segurança já comprovado. Após habilitar MFA, verificar em cópia isolada que nenhuma rota legada permite login sem segundo fator. Até essa prova, falha após ativação exige manutenção com acesso bloqueado e correção, sem reabrir a autenticação antiga.
7. **Teste anterior é histórico.** O relatório de 14/11 registra 15/15 grupos. A entrega deve incluir nova execução sobre o candidato exato. Nenhum ensaio deve usar as configurações reais por conveniência.

## Configuração proposta para conferência

### Sessão de testes de 8 horas — alteração local solicitada

Preparado em `server/session-policy.mjs`: novas sessões recebem 28.800 segundos somente quando `RAILWAY_PROJECT_ID` e `RAILWAY_ENVIRONMENT_ID` correspondem aos identificadores ADTIS-TESTES acima. As variáveis são metadados fornecidos pela Railway; não foi criada nem alterada variável remota. Os demais ambientes hospedados conservam 900 segundos. O login continua exigindo autenticação real e o cookie mantém Secure/HttpOnly/SameSite.

O login administrativo de duração ampliada usa `adtis.v2_auth_legacy_session`, definida na migração 014; a sessão V2 já recebe o TTL pela função `v2_auth_finish`. Portanto, **não publicar apenas o ajuste de duração contra um banco que esteja em 013**: faltaria a função de criação da sessão. O código e as migrações necessárias devem passar pela sequência autorizada deste roteiro. Nenhuma migração adicional foi criada para este ajuste; as migrações existentes não foram reescritas.

Sessões existentes conservam o vencimento original. Após a futura implantação autorizada, sair e entrar novamente cria uma sessão com o novo prazo. Sem deploy e sem confirmação das migrações, o site continua com o prazo atual de 15 minutos.

Verificação local: `npm test` aprovado e testes de autenticação aprovados (6/6), incluindo envio de 28.800 segundos à função do banco, duração do cookie e manutenção de 15 minutos para outro projeto/ambiente. A validação do banco real permanece pendente.

| Variável | Condição esperada |
| --- | --- |
| `NODE_ENV`, `AUTH_MODE` | `production`, `admin` |
| `APP_ORIGIN` | Origem HTTPS exata realmente acessada, sem barra final |
| `HOST`, `PORT` | `0.0.0.0`, porta fornecida pela plataforma |
| `DB_HOST`, `DB_PORT`, `DB_NAME` | Destino confirmado; DB_PORT explícita, pois o fallback local é 55432 |
| `DB_APP_PASSWORD`, `DB_AUTH_PASSWORD` | Segredos atuais distintos, formato aceito pelo migrador (64 caracteres hexadecimais minúsculos) |
| `DB_CA_CERT` ou `DB_CA_PATH`, `DB_TLS_SERVERNAME` | Cadeia e hostname verificáveis; sem desabilitar TLS |
| `ADTIS_V2_ENABLED` | `false` na primeira validação; `true` somente após os critérios abaixo |
| `ADTIS_PRIVATE_STORAGE` | Caminho em volume privado persistente, fora de dist/public/src |
| `ADTIS_MAIL_DIRECTORY` | Caminho em volume privado persistente, fora de dist |
| `DB_ADMIN_USER`, `DB_ADMIN_PASSWORD` | Somente no processo separado de migração; ausentes do runtime |

Não reutilizar `.env.local` deste computador como configuração da Railway. `server/config.mjs` carrega esse arquivo quando ele existe; executar operações futuras em checkout/container limpo e com variáveis explícitas.

## Sequência de execução futura

### 1. Confirmar o destino em leitura

- [ ] Confirmar com o operador o serviço identificado acima e obter a URL da aplicação, sem pedir senha no chat.
- [ ] No painel Railway, registrar deployment ativo, SHA, origem do build, réplicas, volumes e comandos de build/start. Identificar se há auto-deploy antes de publicar qualquer commit.
- [ ] Consultar `GET /api/health` na URL confirmada. Registrar status, modo, banco e `features` se presentes; versões antigas podem não retornar a flag. A resposta não contém SHA e não substitui a identificação do deploy.
- [ ] Com acesso autorizado de leitura ao banco, registrar identidade e versões sem exportar segredos:

```sql
BEGIN READ ONLY;
SELECT current_database(), current_user, version();
SELECT version FROM adtis.schema_migration ORDER BY version;
SELECT id, role, active FROM adtis.app_user WHERE id = 'lsnADMIN';
SELECT EXISTS (
  SELECT 1 FROM adtis.admin_credential WHERE user_id = 'lsnADMIN'
) AS admin_has_credential;
SELECT rolname, rolsuper, rolcreatedb, rolcreaterole, rolbypassrls
FROM pg_roles WHERE rolname IN ('app_api','app_auth','app_migrator');
COMMIT;
```

Aceite: destino inequívoco, compatibilidade com o baseline demonstrada e conta preservável. Se faltar tabela ou o histórico divergir, interromper a sequência para diagnóstico; não presumir banco em 013.

### 2. Preparar e verificar o candidato local

- [ ] Revisar o diff e inventariar os arquivos novos; produzir candidato identificável por SHA após autorização de publicação do código.
- [ ] Em checkout limpo, instalar dependências e gerar build integrado. O build usa `emptyOutDir=false`; checkout limpo evita acumular assets antigos.
- [ ] Executar `rtk npm run test:isolated` em cluster sintético próprio (ou `PG_BINDIR` apontando para binários compatíveis). Exigir saída 0 em todos os grupos e guardar `results.json` e logs sanitizados.
- [ ] Ensaiar upgrade 013→015 com dados sintéticos pré-existentes e autenticação administrativa. Conferir preservação de IDs, avaliações, credencial e roles; o registro de 15/15 grupos em cluster novo não substitui esse ensaio de upgrade.
- [ ] Resolver entrega de e-mail externo e testar volume/anexos, ou restringir explicitamente o piloto administrativo para não depender desses fluxos. Não declarar o portal pronto para operação completa enquanto persistirem essas lacunas.

### 3. Backup e recuperação comprovada

- [ ] Definir janela e suspender escritas durante a coleta final e a atualização. Registrar o ponto de recuperação e responsáveis.
- [ ] Guardar backup completo do banco, configuração secreta necessária e cópia dos volumes privados existentes, com acesso restrito e fora do repositório. Registrar contagens de empresas, avaliações e submissões quando existentes.
- [ ] Usar cliente PostgreSQL compatível com o servidor. Exemplo para o operador, com serviços libpq previamente configurados em arquivos privados, senha fora da linha de comando e TLS `verify-full`:

```sh
rtk proxy pg_dump --dbname='service=adtis-origem' --format=custom --file=/caminho/privado/adtis-pre-v2.dump
rtk proxy pg_restore --list /caminho/privado/adtis-pre-v2.dump
```

- [ ] Restaurar em **outro cluster isolado**, com papéis necessários preparados e sem contato com serviços de e-mail reais. O dump do banco não inclui os papéis globais; documentar sua recriação segura sem exportar senhas em relatórios.

```sh
rtk proxy pg_restore --dbname='service=adtis-restauracao-isolada' --exit-on-error --single-transaction /caminho/privado/adtis-pre-v2.dump
```

- [ ] Conferir restauração real, contagens, integridade de vínculos, autenticação e leitura de anexos. Conferir também recuperação da configuração e dos arquivos privados. Listar o dump apenas não comprova recuperação.

Aceite: restauração e tempos registrados, destino isolado verificado. Nenhum restore é executado sobre a origem por este roteiro.

### 4. Aprovação operacional e migração

- [ ] Apresentar candidato/SHA, alvo, backup validado, impacto nos papéis e janela para autorização operacional específica. Não pedir autorização de banco com destino indefinido.
- [ ] Em processo separado no ambiente confirmado, com configuração explícita, executar `rtk proxy node scripts/migrate.mjs`. Usar os segredos vigentes, sem seed e sem provisionamento de administrador.
- [ ] Exigir saída 0 e versões 014/015 presentes. O migrador usa transação e advisory lock; falha exige conferir rollback e diagnóstico antes de repetir.
- [ ] Conferir `lsnADMIN`, credencial preservada, permissões de app_api/app_auth e contagens. Remover credenciais administrativas do processo operacional após uso; não adicioná-las ao serviço web.

### 5. Publicar e ativar gradualmente

- [ ] Publicar o candidato autorizado com V2 desligada, volumes montados e build integrado; conferir deploy ativo pelo SHA. Não automatizar migração no start.
- [ ] Validar `/api/health`, login legado autorizado, telas existentes e diagnóstico de banco. `npm run db:check` consulta o banco e grava relatório local; executar só no destino confirmado. A aprovação desse comando não substitui as verificações de acesso V2.
- [ ] Ativar V2 para piloto controlado. Em `lsnADMIN`, verificar acesso com a credencial preservada, MFA/recovery e revogação de sessão. Não registrar códigos, tokens ou senha na evidência.
- [ ] Em contas de teste autorizadas, validar convite, primeiro acesso, recuperação, isolamento entre empresas, questionário/rascunho/envio final, anexo privado e ranking por versão. Verificar persistência do anexo após novo contêiner e rejeição de acesso não autorizado.
- [ ] Validar Chromium e os navegadores usados pela equipe; estabelecer e medir meta de carga, sem presumir suporte a réplicas.
- [ ] Liberar usuários somente após aceite das jornadas necessárias. Monitorar erros, latência, login, fila de e-mail e capacidade do volume.

### 6. Contingência sem apagar dados

- [ ] Guardar imagem/SHA anterior e configurações antes da alteração.
- [ ] Se migração falhar, manter serviço em manutenção, conferir transação e papéis; não rodar SQL reverso improvisado.
- [ ] Se o código falhar após migração, preservar schema e registros novos; a compatibilidade do código anterior deve ter sido ensaiada. A flag isoladamente não prova compatibilidade nem preservação de MFA.
- [ ] Se MFA já estiver habilitado, bloquear acesso durante correção até comprovar autenticação segura. Não voltar a um fluxo que ignore o segundo fator.
- [ ] Restauração do backup é uma decisão de incidente separada: avaliar escritas posteriores, preservar cópia do estado atual e recuperar inicialmente em destino separado. Não sobrescrever automaticamente o banco real.

## Verificação desta preparação

- `rtk npm run test:v2`: **20/20 testes aprovados**, nos cinco arquivos da suíte (identidade, e-mail, validação de questionário, rotas de captação/portal e ranking), saída 0 em 16/11/2026. A primeira tentativa parou no SMTP sintético por `listen EPERM` do sandbox; a repetição com porta loopback autorizada passou, sem alteração de código.
- `rtk git diff --check`: saída 0. Links locais e delimitadores de código deste roteiro conferidos.
- Suíte completa isolada, build e navegadores não foram reexecutados nesta preparação; continuam como critério de saída do candidato. O resultado completo de 14/11 permanece evidência histórica.
- Revisão do roteiro: destino e lacunas explícitos, efeitos globais do migrador considerados, restauração separada da origem, credencial administrativa preservada e contingência de MFA incluída.

As caixas acima permanecem pendentes até execução operacional comprovada. A comparação do estado HTTP e do banco remoto continua aberta; nenhum sucesso de atualização real é declarado.

## Próxima informação necessária

URL efetiva da aplicação e confirmação de que `ADTIS-TESTES / adtis-system` é o destino desejado. O status no GitHub fornece a URL do painel Railway, não a URL HTTP da aplicação. Após isso, concluir a comparação HTTP e solicitar somente o acesso de leitura que não estiver disponível nas ferramentas conectadas.
