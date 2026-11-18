# Homologação local ADTIS 2.0 — 14/11/2026

Implementação aditiva no diretório existente, preservando componentes e arquitetura. Nenhum commit, push, merge, rebase, deploy ou troca de branch. Nenhum banco, conta ou credencial real utilizado. Alterações locais anteriores preservadas.

## Funcionalidades implementadas

- MFA TOTP: configuração, confirmação, desafio no login, proteção contra replay, códigos de recuperação de uso único e revogação de sessões. Login legado encaminhado ao fluxo MFA quando V2 está habilitado.
- Convites, primeiro acesso e recuperação de senha com tokens aleatórios armazenados como hash, prazo de validade e consumo único, incluindo concorrência. Caixa privada e transporte SMTP loopback testado com destinatários sintéticos.
- Contas Superadmin, administradores subordinados, analistas, gestores e colaboradores; permissões e associação empresarial verificadas na API e SQL. Proteção do último Superadmin, da conta administrativa existente e contra ampliação de privilégios por delegados.
- Construtor visual de questionários com seções, tipos declarativos, obrigatoriedade, condições, rascunhos com revisão otimista, publicação, versões imutáveis e respostas vinculadas à versão. Tokens públicos, encerramento, validade e submissão final idempotente/imutável.
- Portal empresarial: somente empresas autorizadas, perfil complementar, questionários, documentos privados até 5 MiB, solicitações/pendências e resultados aprovados. Anexos obrigatórios exigem publicação vinculada e envio autenticado pelo portal; publicação anônima incompatível é recusada explicitamente.
- Ranking interno: todas as empresas ativas, incluindo avaliações incompletas, preliminares, em revisão, com pendências e aprovadas. Notas DISEC comparadas por versão; índice legado identificado separadamente. Projeções SQL limitadas para perfis empresariais autorizados, sem expor dados internos brutos.
- Interface aditiva `/v2`, acessível na navegação da aplicação, com contas, segurança, e-mails, questionários, portal e ranking. Corrigidos labels, filtro de versão e responsividade.
- Sessão demonstrativa local ampliada de 15 minutos para 8 horas. O limite em ambientes hospedados permanece em 15 minutos. Novo executor cria seu próprio cluster e dados sintéticos sem depender do banco configurado no projeto.

## Reprodução segura

```bash
npm run demo:v2
# Nesta máquina, para usar a compilação PostgreSQL 18 isolada:
PG_BINDIR=/tmp/adtis-pg18-install/bin npm run demo:v2
```

Cada execução informa seu endereço loopback. Abra a página inicial, use o acesso demonstrativo e entre nos módulos ADTIS 2.0. A credencial adicional `lsnADMIN` é exclusivamente sintética, aleatória e guardada em arquivo privado no diretório temporário informado. Ctrl+C encerra servidor e cluster desta execução. A demonstração permanece local e seus dados não são publicados.

```bash
PG_BINDIR=/tmp/adtis-pg18-install/bin npm run test:isolated
# Seleção opcional de grupos:
PG_BINDIR=/tmp/adtis-pg18-install/bin node scripts/test-isolated.mjs --only=v2-identity,v2-questionnaires,v2-ranking --without-browser
```

O executor valida o identificador do cluster e seu diretório antes das mutações, usa TLS e credenciais aleatórias, conserva logs privados e restaura o `dist` preexistente. As migrações 001–015 foram aplicadas em clusters novos PostgreSQL 17.11 e 18.7. PostgreSQL 18 foi compilado exclusivamente em `/tmp`, com fonte e SHA256 oficiais; não houve instalação no sistema.

## Verificação

Execução final: **15/15 grupos aprovados; 0 grupos reprovados**. PostgreSQL 18.7, cluster `/tmp/adtis-homolog-BU6Ibn`, encerrado pelo executor após os testes.

Comando: `PG_BINDIR=/tmp/adtis-pg18-install/bin node scripts/test-isolated.mjs`.

| Grupo | Resultado |
| --- | --- |
| unit | APROVADO |
| auth | APROVADO |
| v2-unit | APROVADO |
| v2-questionnaires | APROVADO |
| v2-identity | APROVADO |
| v2-ranking | APROVADO |
| hosting | APROVADO |
| integration | APROVADO |
| auth-integration | APROVADO |
| preview | APROVADO |
| build-integrated | APROVADO |
| analysis-browser | APROVADO |
| retention-browser | APROVADO |
| legacy-browser | APROVADO |
| v2-browser | APROVADO |

Evidência detalhada: `/tmp/adtis-homolog-BU6Ibn/results.json` e logs de cada grupo no mesmo diretório. Inclui TOTP/replay/códigos de recuperação, reset/convite concorrente e expirado, último Superadmin, SMTP loopback, RLS, versões/submissões imutáveis, anexo privado, projeção do ranking e acesso entre empresas. Chromium verificou as jornadas completas e larguras 1440/768/390 px, sem erros JavaScript ou overflow do documento. Roteiro legado foi atualizado e validou cadastro, notas/evidências, alertas, revisão independente, congelamento, persistência, auditoria e triagem.

Falhas intermediárias corrigidas: replay final do portal sob RLS; consulta de respostas por questionário; projeção de ranking em perfis limitados; publicação pública incompatível com anexo obrigatório; seletores e fixtures desatualizados do roteiro legado. A execução final acima não contém falhas. `git diff --check` também passou.

## Limites e pendências

- Entrega de e-mail foi validada com SMTP local sintético. Entrega por provedor real, DNS e credenciais de produção ficam fora desta homologação isolada.
- Testes de navegador executados em Chromium. Firefox/Safari e carga concorrente de produção não foram homologados.
- Publicação e ativação em ambiente real dependem de autorização separada; este trabalho não executa essas operações. V2 está habilitado apenas no executor sintético por `ADTIS_V2_ENABLED=true`.
- O build gera aviso de tamanho do bundle, sem impedir compilação ou execução.

## Arquivos e estado do Git

Estado local no encerramento: **64 arquivos modificados/adicionados** (incluindo correções anteriores preservadas).

- `db/014_v2_identity.sql`
- `db/015_v2_questionnaires_portal.sql`
- `docs/HOMOLOGACAO-LOCAL-2026-11-14.md`
- `docs/HOMOLOGACAO-V2-2026-11-14.md`
- `docs/superpowers/plans/2026-11-14-homologacao-local.md`
- `docs/superpowers/plans/2026-11-14-modulos-v2.md`
- `docs/superpowers/specs/2026-11-14-modulos-v2-design.md`
- `scripts/demo-isolated.mjs`
- `scripts/isolated-environment.mjs`
- `scripts/test-isolated.mjs`
- `server/identity-permissions.mjs`
- `server/identity.mjs`
- `server/internal-ranking.mjs`
- `server/mail.mjs`
- `server/questionnaires.mjs`
- `server/session-policy.mjs`
- `server/totp.mjs`
- `shared/questionnaire.mjs`
- `src/v2/FormRenderer.jsx`
- `src/v2/Identity.jsx`
- `src/v2/Portal.jsx`
- `src/v2/Questionnaires.jsx`
- `src/v2/Ranking.jsx`
- `src/v2/V2App.jsx`
- `src/v2/client.js`
- `src/v2/ui.jsx`
- `src/v2/v2.css`
- `tests/auth-integration.test.mjs`
- `tests/helpers/isolated-database.mjs`
- `tests/identity-unit.test.mjs`
- `tests/identity-v2-integration.test.mjs`
- `tests/internal-ranking-integration.test.mjs`
- `tests/internal-ranking.test.mjs`
- `tests/mail-unit.test.mjs`
- `tests/questionnaires-dispatch-v2.test.mjs`
- `tests/questionnaires-v2-integration.test.mjs`
- `tests/questionnaires-v2.test.mjs`
- `tests/v2-browser.mjs`
- `package.json`
- `scripts/migrate.mjs`
- `scripts/test-browser.mjs`
- `server/app.mjs`
- `server/auth.mjs`
- `src/RankingSummary.jsx`
- `src/WorkspaceTools.jsx`
- `src/api.js`
- `src/csv.js`
- `src/data.js`
- `src/main.jsx`
- `src/workspace.js`
- `tests/admin-archive.test.mjs`
- `tests/analysis-browser.mjs`
- `tests/auth.test.mjs`
- `tests/browser-flow.mjs`
- `tests/criteria-integration.test.mjs`
- `tests/data.test.js`
- `tests/disec-integration.test.mjs`
- `tests/integration.test.mjs`
- `tests/preview.test.mjs`
- `tests/retention-browser.mjs`
- `tests/retention-purge.test.mjs`
- `tests/retention-upgrade.test.mjs`
- `tests/session-client.test.mjs`
- `tests/workspace.test.mjs`

Resultado de `git status --short --branch`:

```text
## feat/railway-test-auth...origin/feat/railway-test-auth
 M package.json
 M scripts/migrate.mjs
 M scripts/test-browser.mjs
 M server/app.mjs
 M server/auth.mjs
 M src/RankingSummary.jsx
 M src/WorkspaceTools.jsx
 M src/api.js
 M src/csv.js
 M src/data.js
 M src/main.jsx
 M src/workspace.js
 M tests/admin-archive.test.mjs
 M tests/analysis-browser.mjs
 M tests/auth.test.mjs
 M tests/browser-flow.mjs
 M tests/criteria-integration.test.mjs
 M tests/data.test.js
 M tests/disec-integration.test.mjs
 M tests/integration.test.mjs
 M tests/preview.test.mjs
 M tests/retention-browser.mjs
 M tests/retention-purge.test.mjs
 M tests/retention-upgrade.test.mjs
 M tests/session-client.test.mjs
 M tests/workspace.test.mjs
?? db/014_v2_identity.sql
?? db/015_v2_questionnaires_portal.sql
?? docs/HOMOLOGACAO-LOCAL-2026-11-14.md
?? docs/HOMOLOGACAO-V2-2026-11-14.md
?? docs/superpowers/
?? scripts/demo-isolated.mjs
?? scripts/isolated-environment.mjs
?? scripts/test-isolated.mjs
?? server/identity-permissions.mjs
?? server/identity.mjs
?? server/internal-ranking.mjs
?? server/mail.mjs
?? server/questionnaires.mjs
?? server/session-policy.mjs
?? server/totp.mjs
?? shared/questionnaire.mjs
?? src/v2/
?? tests/auth-integration.test.mjs
?? tests/helpers/
?? tests/identity-unit.test.mjs
?? tests/identity-v2-integration.test.mjs
?? tests/internal-ranking-integration.test.mjs
?? tests/internal-ranking.test.mjs
?? tests/mail-unit.test.mjs
?? tests/questionnaires-dispatch-v2.test.mjs
?? tests/questionnaires-v2-integration.test.mjs
?? tests/questionnaires-v2.test.mjs
?? tests/v2-browser.mjs
```
