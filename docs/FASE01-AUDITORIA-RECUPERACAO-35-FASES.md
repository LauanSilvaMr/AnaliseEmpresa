# Fase 01 — auditoria e recuperação da missão de 35 fases

## Referência e decisão

Branch: `feat/adtis-v2-functional-completion-superpowers`. Base remota confirmada: `090dd4667a3c23eca14156db9688a74073c4f2ad`; árvore `3d3537dd8d189dfa94d4ac175420f6de606476e6`, não truncada. Escopo estrito: inventário, riscos, recuperação e critérios de aceite. Não executar fase 02. **Veredito atualizado: APROVADA no escopo auditado.** O registro de fechamento abaixo substitui o bloqueio inicial; a aprovação não certifica a recuperação de cópias indisponíveis nem a homologação da aplicação. A recuperação é condicionada à disponibilidade de arquivos; não se presume que o diretório temporário recuperado contenha todo o trabalho do Codex.

## Inventário verificado nesta rodada

- 586 entradas na árvore: 537 blobs e 49 diretórios. Frontend: 134 arquivos; servidor: 54; banco: 76; scripts: 22; shared: 27; integração: 9; documentação: 103; testes: 97. São contagens de arquivos rastreados, não linhas nem funcionalidades.
- 65 migrações numeradas 001–065: sequência íntegra, nenhum SQL ausente/extra; ordem do catálogo Node igual às 65 inclusões do instalador psql e alvo padrão 65. Verificação estática, não execução das migrações.
- 44 scripts package.json; nenhum caminho nominal de scripts/testes/server citado diretamente e ausente. 36 arquivos de teste na suíte principal; 62 arquivos `tests/*.test.mjs` no total. 26 fora da principal, 5 com comando específico (quatro na suíte portfolio e um em test:domain), 21 sem referência nominal. A existência de um runner indireto não foi excluída; não descartar testes.
- Lockfile v3: dependências diretas e devDependencies iguais ao package.json; 86 entradas de pacote além da raiz. Isso não é auditoria de vulnerabilidades.
- OpenAPI possui 21 paths e 24 operações; cobertura integral da API ainda não demonstrada. Contratos de autorização em server/authorization.mjs e catálogo shared/permissions.json; controles RLS presentes no histórico. Sem teste de permissões em PostgreSQL nesta rodada.
- Oito arquivos HTML principais em frontend/index.html e frontend/pages; módulos de Administração, Analítica do Filho e Laboratório convivem nas interfaces existentes. Não presumir número de dashboards a partir de arquivos HTML.
- Python: quatro arquivos do serviço Filho, simulador e três arquivos de teste/apoio. Worker de entrega e prazos têm comandos próprios. Dockerfile contém Python e teste do executor, build não realizado.
- Workflow adtis-v2-integration.yml contém somente workflow_dispatch como gatilho. Nenhuma execução solicitada. Não alterar main nem workflow.
- Dois blobs vazios na raiz (node e adtis-maturidade@0.1.0). Investigar proveniência na fase 30; não removê-los por inferência.
- A matriz funcional de 13/11 registra cinco perfis históricos, enquanto o escopo de produto atual exige quatro. Revisar mapeamento efetivo e delegações na fase 05, sem apagar acesso legado ou modificar permissões agora.
- A matriz antiga tem 24 fases e a missão atual tem 35; usar [matriz atual](ADTIS-2.0-MATRIZ-35-FASES.md) para novas decisões, mantendo o histórico anterior.

## Recuperação e limite de acesso

Terminal: Git 2.47.3, Node 22.16.0, npm 10.9.2, Python 3.13.5. Sem Docker ou psql disponíveis; git ls-remote falhou por resolução de github.com. Não há checkout Git original acessível nas áreas inspecionadas (/tmp, /mnt/data, /home/oai/share). Portanto status, diff, reflog, stash e worktrees do computador original são **não verificados**, não vazios.

Encontrado diretório temporário /tmp/adtis-followup da rodada anterior. Cinco arquivos recuperados, não publicados como implementação:

| Caminho | Blob recuperado |
|---|---|
| server/disec-historical-recalculation.mjs | 5edc54df9e13fd213889813236ae2ffca10e8cf3 |
| server/disec-portfolio-api.mjs | 49c3927febbbbc63e1f7497dbe818155c1981005 |
| frontend/src/admin/portfolio-impact.js | 8d472fdfb6e1900335daf3f0c3b3686902493052 |
| tests/disec-historical-recalculation.test.mjs | 937d218a871fef7d4881bc1d6d60163d4957ea74 |
| tests/disec-recalculation-ui.test.mjs | 551a935e440b87f83f90657cf185bde02d5fe804 |

Arquivo de recuperação exportado ao responsável: ADTIS_recuperacao_fase01_recalculo_DISEC.zip; SHA-256 9155fe82cb3b1de3225f8d21a6a7674ed62cb30e85003bfa3ba35b020f3b87c4. Excluídos propositalmente o package.json mínimo e o stub local do executor Python, cujo hash diverge do remoto. Não aplicar automaticamente. A fase 08 deve reconciliar o diff, contratos, OpenAPI, comandos de teste e regressões, com banco e navegador. Reexecução local dos 12 testes (7 do recálculo, 5 semânticos) passou usando adaptadores sintéticos e stub do executor de cortes. Não é nova evidência de homologação da branch.

## Auditor local

`npm run audit:phase01` (ou `node scripts/audit-local-state.mjs`) lê Git local, contabiliza alterações staged/unstaged, não rastreados, conflitos, stash, reflog, worktrees e divergência com upstream **localmente armazenado**. Não faz fetch nem imprime conteúdo de arquivos, mensagens de stash, URLs de remotos ou nomes de arquivos privados. O estado do upstream não comprova atualidade; compare HEAD com o remoto confirmado. A execução do comando não decide automaticamente a aprovação.

Teste `node --test tests/audit-local-state.test.mjs`: 3 falhas com implementação vazia; 3 aprovações após implementação, em repositórios descartáveis reais, com staged/unstaged, stash, arquivo não rastreado, divergência e HEAD destacado. No ambiente sem checkout, a CLI retornou AUDIT_LOCAL_STATE_UNAVAILABLE e exit 1. Nenhuma alteração foi feita em checkout do usuário.

## Fechamento

| Gate | Resultado |
|---|---|
| Branch e HEAD remoto confirmados | Aprovado |
| Inventário rastreado, migrações e lockfile estáticos | Aprovado |
| Inventário de testes e contratos | Aprovado como inventário |
| Matriz das 35 fases com critérios | Aprovado como organização |
| Recuperação dos arquivos disponíveis | Aprovado no escopo disponível |
| Auditor local testado | Aprovado em repositórios descartáveis |
| Inspeção do checkout ativo apresentado (status, reflog, stash e worktrees) | Aprovado por evidência do operador |
| Reconciliação de trabalhos disponíveis no escopo pesquisado | Aprovado; limitações registradas |

O fechamento foi registrado com os resultados do operador no checkout ativo e busca limitada de outros repositórios. Não exige execução da homologação da fase 33. Se surgir cópia anterior ou trabalho não publicado, preservar e reabrir a recuperação antes de incorporá-lo. Nenhuma mudança de implementação foi realizada para a fase 02.

## Inventário dos testes .test.mjs na base auditada

| Arquivo | Referência em scripts | Estado |
|---|---|---|
| `tests/access-experience.test.mjs` | `test` | Suíte principal |
| `tests/access-ui.test.mjs` | `test` | Suíte principal |
| `tests/account-slots.test.mjs` | `test`, `test:auth` | Suíte principal |
| `tests/admin-archive.test.mjs` | Sem referência nominal nos scripts | Investigar (não excluir automaticamente) |
| `tests/admin-ui.test.mjs` | `test` | Suíte principal |
| `tests/adtis-live-adapter.test.mjs` | `test` | Suíte principal |
| `tests/analysis-queue.test.mjs` | Sem referência nominal nos scripts | Investigar (não excluir automaticamente) |
| `tests/auth.test.mjs` | `test`, `test:auth` | Suíte principal |
| `tests/cep-registry.test.mjs` | `test` | Suíte principal |
| `tests/company-relationships.test.mjs` | `test` | Suíte principal |
| `tests/company-search.test.mjs` | `test` | Suíte principal |
| `tests/criteria-integration.test.mjs` | Sem referência nominal nos scripts | Investigar (não excluir automaticamente) |
| `tests/criteria.test.mjs` | Sem referência nominal nos scripts | Investigar (não excluir automaticamente) |
| `tests/dashboard-navigation.test.mjs` | Sem referência nominal nos scripts | Investigar (não excluir automaticamente) |
| `tests/database-status.test.mjs` | `test` | Suíte principal |
| `tests/disec-evidence-coverage.test.mjs` | `test` | Suíte principal |
| `tests/disec-integration.test.mjs` | Sem referência nominal nos scripts | Investigar (não excluir automaticamente) |
| `tests/disec-portfolio-api.test.mjs` | `test:disec:portfolio` | Execução separada; verificar se integra homologação |
| `tests/disec-portfolio-impact.test.mjs` | `test:disec:portfolio` | Execução separada; verificar se integra homologação |
| `tests/disec-portfolio-ui.test.mjs` | `test:disec:portfolio` | Execução separada; verificar se integra homologação |
| `tests/disec-semantic-scope.test.mjs` | `test:disec:portfolio` | Execução separada; verificar se integra homologação |
| `tests/disec.test.mjs` | `test` | Suíte principal |
| `tests/docker-runtime.test.mjs` | `test` | Suíte principal |
| `tests/domain.test.mjs` | `test:domain` | Execução separada; verificar se integra homologação |
| `tests/email-preflight-ui.test.mjs` | `test`, `test:email:preflight` | Suíte principal |
| `tests/email-preflight.test.mjs` | `test`, `test:email:preflight` | Suíte principal |
| `tests/email-tls-preflight.test.mjs` | `test`, `test:email:preflight` | Suíte principal |
| `tests/evaluation-metrics.test.mjs` | Sem referência nominal nos scripts | Investigar (não excluir automaticamente) |
| `tests/hosting.test.mjs` | `test`, `test:hosting` | Suíte principal |
| `tests/innovation-cycle.test.mjs` | `test` | Suíte principal |
| `tests/innovation-experiment.test.mjs` | `test` | Suíte principal |
| `tests/input-preflight.test.mjs` | Sem referência nominal nos scripts | Investigar (não excluir automaticamente) |
| `tests/integration.test.mjs` | Sem referência nominal nos scripts | Investigar (não excluir automaticamente) |
| `tests/legal-identity.test.mjs` | `test` | Suíte principal |
| `tests/local-db-guard.test.mjs` | `test` | Suíte principal |
| `tests/methodology-editor.test.mjs` | `test` | Suíte principal |
| `tests/methodology-impact-review.test.mjs` | `test` | Suíte principal |
| `tests/overview-projection.test.mjs` | Sem referência nominal nos scripts | Investigar (não excluir automaticamente) |
| `tests/people-projection.test.mjs` | `test` | Suíte principal |
| `tests/phase28-9-core.test.mjs` | `test` | Suíte principal |
| `tests/phase28-9-dashboard.test.mjs` | `test` | Suíte principal |
| `tests/phase28-9-portfolio.test.mjs` | `test` | Suíte principal |
| `tests/portal-ui.test.mjs` | `test` | Suíte principal |
| `tests/portfolio-360.test.mjs` | Sem referência nominal nos scripts | Investigar (não excluir automaticamente) |
| `tests/portfolio-access.test.mjs` | Sem referência nominal nos scripts | Investigar (não excluir automaticamente) |
| `tests/portfolio-tabs.test.mjs` | Sem referência nominal nos scripts | Investigar (não excluir automaticamente) |
| `tests/preview.test.mjs` | Sem referência nominal nos scripts | Investigar (não excluir automaticamente) |
| `tests/ranking-panorama.test.mjs` | Sem referência nominal nos scripts | Investigar (não excluir automaticamente) |
| `tests/request-limits.test.mjs` | `test` | Suíte principal |
| `tests/resend-email.test.mjs` | `test`, `test:email` | Suíte principal |
| `tests/retention-purge.test.mjs` | Sem referência nominal nos scripts | Investigar (não excluir automaticamente) |
| `tests/retention-upgrade.test.mjs` | Sem referência nominal nos scripts | Investigar (não excluir automaticamente) |
| `tests/sectors.test.mjs` | Sem referência nominal nos scripts | Investigar (não excluir automaticamente) |
| `tests/session-client.test.mjs` | Sem referência nominal nos scripts | Investigar (não excluir automaticamente) |
| `tests/smtp-acceptance.test.mjs` | `test`, `test:email` | Suíte principal |
| `tests/startup-onboarding.test.mjs` | `test` | Suíte principal |
| `tests/triage-evidence.test.mjs` | `test` | Suíte principal |
| `tests/triage.test.mjs` | `test` | Suíte principal |
| `tests/v2-domain.test.mjs` | `test`, `test:v2` | Suíte principal |
| `tests/workbench.test.mjs` | Sem referência nominal nos scripts | Investigar (não excluir automaticamente) |
| `tests/workspace.test.mjs` | Sem referência nominal nos scripts | Investigar (não excluir automaticamente) |
| `tests/xlsx-report.test.mjs` | `test` | Suíte principal |

A suíte integral não foi executada. Não usar GitHub Actions, não executar deploy, não modificar banco ou migração.

## Fechamento com evidência do operador — 25/11/2026

Fonte: resultados de terminal fornecidos pelo responsável nesta conversa; não são execução remota independente no computador do operador. Referência testada: `7ce2313cd58153f4141d33b9ef31af151b65b94d`.

| Verificação | Resultado observado |
|---|---|
| npm run audit:phase01 | Branch oficial, HEAD e upstreamHead iguais à referência testada; ahead=0, behind=0, clean=true; staged=0, unstaged=0, untracked=0, conflicts=0, stashes=0, worktrees=1; reflogEntries=3; remoteFreshness=NOT_CHECKED |
| node --test tests/audit-local-state.test.mjs | 3 testes, 3 aprovações, 0 falhas, 0 ignorados, 622.719841 ms |
| git fetch origin + git status -sb | Sem erro informado; branch local e referência origin sem indicador de divergência |
| git reflog -5 | Dois registros de HEAD exibidos: clone e checkout na mesma branch, ambos 7ce2313. O total do auditor inclui outras referências; não equivale apenas ao reflog de HEAD |
| Busca find no HOME até profundidade 5 | Uma cópia ativa identificada de AnaliseEmpresa; demais caminhos referentes a temas/plugins e um .git na lixeira |
| Lixeira: remote get-url origin, remote, rev-parse --verify HEAD, log --all -5 --oneline, ls-files para quatro arquivos característicos | Sem origin, nenhum remoto listado, HEAD sem revisão válida (fatal: Needed a single revision), nenhum commit exibido e nenhum dos quatro arquivos rastreados exibido |

**Decisão:** APROVADA no escopo da auditoria e recuperação disponível. O checkout ativo é um clone recente, limpo e sincronizado; não foi identificado trabalho Git pendente na pesquisa realizada. A lixeira não apresentou evidência de histórico Git do ADTIS nos comandos executados. Isso não comprova ausência de arquivos não rastreados na lixeira, cópias fora do HOME, além da profundidade pesquisada ou em ambientes antigos/inacessíveis. O checkout histórico do Codex não foi recuperado integralmente. Os cinco arquivos recuperados do recálculo permanecem separados no backup informado acima, com integração reservada à fase 08. Não apagar nenhum arquivo por causa desta decisão.

A aprovação encerra a Fase 01, não aprova fases 02–35 nem certifica funcionamento integral, produção, segurança, banco ou navegador. Fase 02 não iniciada neste fechamento. Nenhum deploy, merge, workflow, migração ou código de execução alterado.
