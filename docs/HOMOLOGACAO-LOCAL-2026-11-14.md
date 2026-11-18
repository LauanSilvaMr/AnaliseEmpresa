> Registro da etapa anterior. Os módulos V2 foram implementados posteriormente; consulte `HOMOLOGACAO-V2-2026-11-14.md` para o resultado atualizado.

# ADTIS 2.0 — homologação local de 14/11/2026

**Resultado:** homologação parcial. As correções abaixo preservam a aplicação existente. Os módulos propostos no plano mestre que ainda não existem não podem ser considerados homologados.

## Ambiente e limites

- Branch preservada: `feat/railway-test-auth`; baseline `c20e568`.
- Node 20.19.2, PostgreSQL nativo 17.11 e Chromium/Playwright local.
- Cluster criado exclusivamente em diretório novo `/tmp/adtis-homolog-*`, com porta aleatória em loopback, TLS verificado e senhas aleatórias. Empresas e contas de teste são sintéticas.
- Antes de qualquer preparação de banco, os testes verificam host, identificador físico do cluster, diretório de dados e banco administrativo `postgres`. Um banco temporário em um cluster real não é considerado isolamento suficiente, pois o migrador altera papéis técnicos do cluster.
- Nenhuma execução de commit, push, merge, rebase, troca de branch ou deploy. Nenhum banco, credencial, conta, volume ou backup real foi modificado.
- Os testes não comprovam PostgreSQL 18, Railway, entrega externa de e-mail ou operação em produção.

## 1. Implementações e correções

1. Corrigida a identidade administrativa da demonstração para coincidir com o seed sintético `marina`. A autenticação privada continua usando `lsnADMIN`; o modo hospedado continua recusando sessão demonstrativa.
2. Restaurado o primeiro acesso ao ambiente demonstrativo integrado. O cliente somente cria sessão de demonstração quando o backend declara explicitamente `DEMONSTRACAO`; login privado, contas revogadas e erros de autorização não fazem essa conversão.
3. Ranking oficial DISEC ordenado pela nota aprovada, com validação do intervalo 0–100 e aceitação de nota zero. A aprovação continua obrigatória; estado legado `PUBLICADA` não aprova DISEC.
4. Filtros de nota e data usam a aprovação DISEC quando existente. Filtros de trilha e de dimensões DISEC são identificados separadamente dos filtros legados, preservando as preferências e o significado das dimensões antigas.
5. CSV simples e detalhado distinguem nota/trilha/data/versão DISEC de índice/faixa/data/dimensões legadas. A proteção contra fórmulas de planilha foi preservada.
6. Mantidas as métricas oficiais em `evaluation`; acrescentadas métricas legadas em `legacyEvaluation` para os perfis internos, sem recalcular resultados históricos nem expô-las ao perfil `USUARIO`. As bandas oficiais passam a usar as trilhas DISEC aprovadas.
7. Migração permite validação incremental 010→013, mantendo 013 como padrão. O teste de upgrade usa o migrador real, sem recortar seu código-fonte. Migrações SQL existentes não foram reescritas.
8. Testes de navegador usam o Chromium do Playwright ou `CHROMIUM_PATH`, sem exigir `/usr/bin/chromium`.
9. Acrescentado teste de autenticação com HTTP e PostgreSQL reais: TLS/SCRAM, hash de token, persistência após recriar servidor, rotação, logout, expiração, conta desativada e alteração de senha, além de negativas de privilégios técnicos.
10. Criado executor reproduzível `npm run test:isolated`, com logs por suite, identificação do cluster, encerramento do banco e preservação do build anterior. O build testado fica nos artefatos temporários para inspeção.

## 2. Arquivos modificados/criados

Aplicação:

- `server/app.mjs`
- `src/api.js`
- `src/data.js`
- `src/workspace.js`
- `src/csv.js`
- `src/main.jsx`
- `src/WorkspaceTools.jsx`
- `src/RankingSummary.jsx`

Execução e migração:

- `package.json`
- `scripts/migrate.mjs`
- `scripts/test-browser.mjs`
- `scripts/test-isolated.mjs` — novo

Testes:

- `tests/helpers/isolated-database.mjs` — novo
- `tests/auth-integration.test.mjs` — novo
- `tests/admin-archive.test.mjs`
- `tests/analysis-browser.mjs`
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

Documentação:

- `docs/superpowers/plans/2026-11-14-homologacao-local.md` — novo
- `docs/HOMOLOGACAO-LOCAL-2026-11-14.md` — novo

## 3. Testes e evidências

Comando final: `rtk proxy node scripts/test-isolated.mjs` (equivalente a `rtk npm run test:isolated`).

| Suite/verificação | Resultado |
| --- | --- |
| `npm test` | 54/54 testes aprovados |
| `npm run test:auth` | 4/4 aprovados |
| `npm run test:hosting` | 1/1 aprovado |
| `npm run test:integration` | 6/6 suites aprovadas: API/RLS, arquivamento, catálogo, DISEC, expurgo e upgrade |
| `tests/auth-integration.test.mjs` | 1/1 aprovado, com HTTP e PostgreSQL reais |
| `npm run test:preview` | 4/4 aprovados |
| `npm run build` | Aprovado; permanece aviso de chunk acima de 500 kB |
| `tests/analysis-browser.mjs` | Aprovado: pendências, renovação de sessão, salvamento, conclusão, resultado, reavaliação, continuidade do preenchimento, amostras de contraste e mobile |
| `tests/retention-browser.mjs` | Aprovado: arquivar, excluir, restaurar, Baú, retenção e confirmações; desktop/mobile sem overflow ou erros JS |
| `npm run test:browser` | **Reprovado:** `tests/browser-flow.mjs:36` espera o campo antigo `Cidade e estado`; o cadastro atual possui outra jornada. A falha foi mantida, sem remoção de asserções para aparentar aprovação. |
| `git diff --check` | Aprovado |

Total: **70 testes TAP e duas jornadas Chromium aprovados**, build aprovado e um roteiro de navegador legado reprovado. O executor retornou **código 1** devido a essa reprovação; não há declaração de suite completa verde.

Artefatos finais: `/tmp/adtis-homolog-YkzscI/results.json`, logs individuais no mesmo diretório e build integrado verificado em `/tmp/adtis-homolog-YkzscI/dist-tested`. O cluster foi encerrado ao final. A comparação de nomes e hashes SHA-256 dos 11 arquivos de `dist` confirmou a restauração integral do build anterior. Os diretórios temporários podem não sobreviver à recriação do ambiente; esta síntese permanece no repositório.

O log de integração inclui um erro de banco induzido pelo cenário negativo de retenção (`tests/retention-purge.test.mjs`, expectativa explícita de HTTP 500), sem reprovar a suite.

Também foi comprovada a recusa de executar o novo teste de autenticação diretamente, sem a identificação do cluster isolado: ele termina antes de conectar ao banco de trabalho.

As falhas reproduzidas durante a correção incluíram: identidade demonstrativa divergente do seed; ausência de métricas legadas; contagem antiga de tabelas/migrações; filtros/ordenação/exportação usando nota legada no ranking DISEC; bandas oficiais usando maturidade legada; resolução de import relativo na prévia; caminho fixo de Chromium; primeiro acesso demonstrativo interrompido.

Uma revisão independente não identificou falhas críticas no diff e confirmou a proteção de identidade do cluster. Os apontamentos sobre diferenciação de filtros e restauração integral de `dist` foram tratados.

## 4. Pendências restantes

| Área | Estado real |
| --- | --- |
| MFA | Não há implementação de matrícula, desafio, verificação ou recuperação MFA neste checkout. Não homologado. |
| E-mails | Existe campo de contato, mas não há transporte transacional, convites por e-mail ou fluxo de recuperação com entrega. Não homologado. |
| Questionários | Existem cadastro/pré-triagem, catálogo de critérios versionado e avaliação DISEC. O construtor visual de questionários, publicações e submissões imutáveis do plano mestre ainda não está implementado. |
| Portal empresarial | Não há autenticação empresarial nem vínculos de representantes/empresas que permitam homologar isolamento entre organizações. |
| Gestão de contas/permissões 2.0 | Os perfis e RLS existentes foram testados. RBAC granular, convites e administração delegada descritos no plano mestre continuam pendentes. |
| Ranking interno completo | O ranking oficial aprovado foi corrigido. A lista interna completa com preliminares, revisões e não classificadas descrita no plano mestre continua pendente. |
| Navegador legado | O roteiro antigo usa seletores e jornada anteriores ao formulário atual; sua falha deve permanecer visível até sua atualização, sem restaurar seletor de perfis ou enfraquecer autorização da aplicação. |
| PostgreSQL 18 | A rodada atual usa 17.11. A validação específica de 18 deve usar outro cluster descartável; não executar estes testes no cluster real. |

## Repetição segura

```bash
rtk npm run test:isolated
```

Requer `pg_config`, binários nativos PostgreSQL (`PG_BINDIR` opcional), OpenSSL e Chromium instalado pelo Playwright ou indicado em `CHROMIUM_PATH`. O comando não usa Docker nem solicita recursos externos.

Para executar apenas as suites sem navegador:

```bash
rtk npm run test:isolated -- --without-browser
```

Os comandos de integração e navegador individuais agora exigem os metadados fornecidos pelo executor isolado. Não copiar credenciais reais para satisfazer essa checagem. Os logs e `results.json` ficam no diretório temporário anunciado; as senhas sintéticas não integram este relatório.

## 5. Estado do Git

Captura após a rodada de testes. Alterações permanecem locais, sem commit ou push.

```text
## feat/railway-test-auth...origin/feat/railway-test-auth
 M package.json
 M scripts/migrate.mjs
 M scripts/test-browser.mjs
 M server/app.mjs
 M src/RankingSummary.jsx
 M src/WorkspaceTools.jsx
 M src/api.js
 M src/csv.js
 M src/data.js
 M src/main.jsx
 M src/workspace.js
 M tests/admin-archive.test.mjs
 M tests/analysis-browser.mjs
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
?? docs/HOMOLOGACAO-LOCAL-2026-11-14.md
?? docs/superpowers/
?? scripts/test-isolated.mjs
?? tests/auth-integration.test.mjs
?? tests/helpers/
```
