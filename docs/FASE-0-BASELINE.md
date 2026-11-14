# ADTIS 2.0 — baseline da Fase 0

> Revisão local de implementação autorizada em 11/11/2026: declarações de “somente documentação”, “não iniciar automaticamente” e “APTA” abaixo registram a etapa anterior, não o estado atual. Os bloqueios A/B/C da auditoria prevalecem até validação. Catálogo normativo: [CONTRATOS](ADTIS-2.0-CONTRATOS.md); política referencial: [RETENCAO](ADTIS-2.0-REFERENCIAS-RETENCAO.md); evidências atuais: [PROGRESSO](ADTIS-2.0-PROGRESSO.md). Não há autorização para ambiente real.

Data: 11/11/2026, America/Fortaleza. Referência técnica: `a5c207408f81b458c50fe3e4c41fb83fd162c06c` (`a5c2074`).

## 1. Escopo, fontes e isolamento

Este inventário descreve o código de a5c2074, sem certificar o estado de qualquer implantação. Revisão documental Fase 0.6: contratos futuros atualizados, implementação de referência inalterada. Fonte funcional: [Plano Mestre](PLANO-MESTRE-ADTIS-2.0.md). Fonte técnica: arquivos do commit acima. A preparação inicial autorizou worktree/documentação. A Fase 0.6 autoriza somente analisar e editar os documentos de planejamento já existentes nesse worktree; não código ou ambientes.

| Área | Local e estado |
| --- | --- |
| Original | `/home/lsnredhat/Documentos/AnaliseEmpresa-codex-interface-api-integradas`, branch `feat/railway-test-auth`, HEAD `a5c2074` |
| Desenvolvimento | `/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2`, branch `feat/adtis-v2`, criada do mesmo commit |
| Plano Mestre | Arquivo local não rastreado na origem; copiado integralmente na preparação inicial. Na Fase 0.6 somente a cópia do worktree recebeu correções documentais de usuários/trilhas e nota de precedência; original intacto |
| Git | Worktrees compartilham objetos, refs e metadados Git; arquivos de trabalho são separados. Não foi criado commit, feito fetch, push ou trocada a branch original |
| Configuração | Não foram copiados `.env`, credenciais, certificados privados, backups, arquivos ignorados, `node_modules` ou `dist` da origem |
| Runtime | O worktree não é sandbox de processos: não iniciar API, scripts ou testes de banco sem destino descartável explicitamente identificado |

Na origem, preservar `api/index.mjs` modificado; `.gitignore~`, `compose.yaml.bak`, `scripts/build-preview-empty.mjs`, `tatus --short` e o Plano Mestre não rastreados. O `api/index.mjs` deste worktree é a versão do commit, sem incorporar a alteração local da origem.

Não houve consulta a bancos nesta preparação, alteração de Docker, Railway, GitHub, serviços, volumes ou contas. Os resultados de consultas da etapa anterior da conversa não são uma nova certificação operacional. O PostgreSQL 18/Railway mencionado no Plano Mestre é contexto informado, não implantação verificada aqui.

## 2. Arquitetura e entradas

React 19/Vite no frontend, Node.js/HTTP nativo na API e `pg` no acesso PostgreSQL. `package-lock.json` fixa dependências; `package.json` exige ambiente compatível com os scripts, e a documentação recomenda Node 22+.

| Arquivo/grupo | Responsabilidade |
| --- | --- |
| `src/main.jsx`, `index.html` | Montagem, navegação, sessão, visão geral, ranking e painéis |
| `src/api.js` | Contratos HTTP, tratamento de sessão, idempotência e modo de prévia estática |
| `server/start.mjs`, `runtime.mjs`, `frontend.mjs` | Build integrado obrigatório, origem, porta, verificação do banco e entrega de interface/API |
| `server/index.mjs` | Entrada da API de desenvolvimento |
| `api/index.mjs` | Adaptador HTTP separado; sua versão local modificada na origem não integra esta baseline |
| `server/app.mjs`, `disec.mjs` | Rotas, sessão, validação, permissões e operações |
| `server/repository.mjs` | Pool, contexto transacional de ator, auditoria, outbox, revisão e idempotência |
| `shared/` | Regras determinísticas reutilizadas pelo servidor e interface |
| `db/` | Estrutura, constraints, políticas, privilégios e gatilhos |
| `scripts/` | Build, inicialização, migração, provisionamento, testes e empacotamento; vários comandos têm efeitos persistentes |

Fluxo: interface → API → validação/autorização → transação com `adtis.actor_id` → PostgreSQL → resposta confirmada. `event()` grava auditoria e outbox na mesma transação; não prova que exista consumidor ou entrega de notificações.

## 3. Inventário do frontend

| Módulo | Arquivos | Estado no commit |
| --- | --- | --- |
| Navegação/Superadmin | `main.jsx`, `styles.css`, `onboarding.css`, `readability.css` | Visão geral, ranking, startups, triagem, pendências, análises, documentos, relatórios e gestão |
| Cadastro | `StartupOnboarding.jsx`, `LegalDocumentFields.jsx`, `LegalIdentityPanel.jsx`, `SectorPicker.jsx` | Cadastro interno, CPF/CNPJ, contato, estágio e setor |
| Triagem | `TriageWorkspace.jsx`, `TriageEvidence.jsx` | Conferências cadastrais, referências documentais e decisão humana |
| Avaliação legada | `Assessment.jsx` | Notas, referências, alertas, comentários e revisão |
| DISEC | `DisecAssessment.jsx`, `DisecResult.jsx`, `DisecApproach.jsx`, `DisecSettings.jsx` | Metodologia, simulação, avaliação, histórico, aprovação e abordagem |
| Critérios | `CriteriaManager.jsx` | Catálogo legado e acesso à configuração DISEC; não é construtor de formulários |
| Ranking | `RankingSummary.jsx`, `workspace.js`, `main.jsx` | Tabela DISEC aprovada, filtros, favoritos, comparação de até três e CSV; contratos ainda misturados |
| Relatórios/gráficos | `ReportsPanel.jsx`, `EvaluationCharts.jsx`, `csv.js` | Agregações recebidas, CSV e impressão/PDF pelo navegador; painel ainda contém campos legados |
| Pendências/preferências | `WorkspaceTools.jsx`, `workspace.js` | Filas derivadas de estados, preferências e visualizações locais; sem tarefas persistentes |
| Retenção | `AdminData.jsx` | Arquivadas, Lixeira, Baú, restauração e exclusão definitiva controlada |
| Ambiente | `EnvironmentSettings.jsx` | Consulta sanitizada do diagnóstico; não administra infraestrutura |
| Documentos | `OptionalFiles.jsx`, `main.jsx` | Conferência local/metadados e listagem de exemplos; não há upload binário persistente |
| Auxiliares | `data.js`, `utils/uuid.js` | Exemplos/rótulos e UUID; fixtures não são dados operacionais |

Favoritos, visualizações e preferências ficam no navegador, sem sincronização por conta. A tela Administrador apresenta a identidade atual; não gerencia contas, convites ou equipes. A prévia estática é separada da aplicação integrada e não comprova persistência operacional.

## 4. Inventário de endpoints

Contratos extraídos dos controladores, e não apenas de `docs/openapi.json`, que não cobre toda a implementação atual. `{id}` representa identificador validado pelo controlador.

| Método | Rota | Função |
| --- | --- | --- |
| POST | `/api/auth/login`, `/api/auth/logout` | Autenticação real/revogação |
| GET | `/api/session`, `/api/health` | Identidade atual e saúde; health consulta banco |
| POST | `/api/demo/session` | Sessão demonstrativa, bloqueada quando autenticação real está habilitada |
| GET | `/api/environment/database` | Diagnóstico administrativo |
| GET, POST | `/api/startups` | Listagem e cadastro interno |
| GET | `/api/startups/archived`, `/vault`, `/trash` | Listas de retenção; os dois últimos sufixos têm prefixo completo `/api/startups` |
| POST | `/api/startups/{id}/identity` | Registro de identidade legal |
| POST | `/api/startups/{id}/{archive,delete,restore,restore-trash,restore-vault,permanent-delete}` | Ações de retenção; cada alternativa é uma rota |
| GET | `/api/analyses`, `/api/analyses/{id}` | Listagem e detalhe de análises |
| POST | `/api/analyses/{id}/{scores,transition,flags,comments}` | Notas, transições, alertas e comentários |
| POST | `/api/analyses/{id}/{triage-refresh,triage-save,triage-evidence}` | Consulta, atualização e evidências da triagem |
| GET, POST | `/api/criteria` | Consulta e criação de versão do catálogo |
| POST | `/api/registry/cnpj` | Consulta BrasilAPI; resposta temporariamente vinculada ao ator/documento |
| GET | `/api/audit-events`, `/api/metrics` | Auditoria limitada aos últimos 100 eventos e métricas de 6/12 meses |
| GET, POST | `/api/disec/methods` | Consulta e nova versão da metodologia |
| POST | `/api/disec/simulate` | Simulação sem gravar avaliação |
| GET | `/api/disec/approach` | Ordem de abordagem por versão de metodologia |
| GET, POST | `/api/disec/analyses/{id}` | Histórico, criação, salvamento e conclusão DISEC |
| POST | `/api/disec/evaluations/{id}/approve` | Aprovação administrativa DISEC |

Mutações de negócio usam `Idempotency-Key`; login/logout, sessão demonstrativa e consultas POST têm tratamento próprio. Mutações exigem `Origin` exata. API limita JSON a 128 KiB e possui limite geral por IP/processo; login possui dez tentativas/minuto por instância do aplicativo. Erros e revisões fazem parte dos contratos a preservar.

## 5. Identidade crítica lsnADMIN

O nome funcional Superadmin ainda não corresponde a papel SQL/aplicativo próprio. `app_user.role` admite `ADMIN`, `ANALISTA`, `USUARIO`; a autenticação real aceita especificamente ID `lsnADMIN`, ativo, com `ADMIN`.

| Aspecto | Implementação/dependência |
| --- | --- |
| Identidade | `adtis.app_user`; IDs referenciados em análises, avaliações, comentários, decisões e identidades legais |
| Credencial | `adtis.admin_credential`, migração 013; scrypt com salt aleatório, parâmetros fixos e comparação de tempo constante em `server/password.mjs` |
| Login | `server/auth.mjs` → `auth_credential` → verificação scrypt → `auth_create_session` |
| Sessão | Token aleatório de 32 bytes; SHA-256 no `admin_session`; expiração fixa de 15 minutos, sem refresh real implementado |
| Cookie | Hospedado: `__Host-adtis_session`, Secure, HttpOnly, SameSite=Strict, Path=/, sem Domain; local usa `adtis_session` |
| Verificação | `auth_session` confere conta ativa, papel, ID, expiração e revogação em cada resolução |
| Logout | `auth_revoke_session`; nunca executado contra conta real nesta preparação |
| Habilitação | Hospedagem/produção força autenticação real; local também aceita `AUTH_MODE=admin` |
| Conexão | `app_auth`/`DB_AUTH_PASSWORD` separado de `app_api`; TLS valida CA/hostname; não há fallback sem validação |
| Limite | Não há OIDC/MFA ou autenticação geral de empresas implementados |

O frontend integrado exige sessão/login real; a configuração local demonstrativa não é prova de compatibilidade com esse fluxo. O cliente impede renovação silenciosa de login real pela rota demo.

Permissões atuais: cadastro e consulta internos, triagem, análises conforme atribuição/estado, métodos e critérios, simulação, aprovação DISEC, ranking, relatórios, auditoria, retenção e diagnóstico de ambiente. Superadmin não contorna congelamento, atribuição ou revisão independente legada. DISEC admite aprovação `ADMIN_SINGLE`, inclusive pelo avaliador; aprovação não é publicação pública. A tela não expõe remoção da conta.

Proibido usar `scripts/provision-admin.mjs` no destino real: mesmo preservando o ID, ele atualiza senha e revoga sessões. Migração também não é leitura: o runner altera privilégios e senhas técnicas. Nenhum desses scripts foi executado.

## 6. PostgreSQL definido nas migrações

| Migração | Estrutura/regras acrescentadas |
| --- | --- |
| 001_core | Usuários, startups, análises, notas, alertas, comentários, auditoria, outbox, idempotência; estados, RLS e gatilhos |
| 002_comment_policy | Autorização contextual de comentários |
| 003_admin_archive | Conta ativa, arquivamento e bloqueios de conteúdo arquivado |
| 004_database_isolation | RLS da outbox e isolamento de privilégios |
| 005_legal_identity | CPF/CNPJ, identidade obrigatória e validação no banco |
| 006_criteria_catalog | Catálogo imutável versionado, FK e critérios variáveis |
| 007_startup_onboarding | Perfil cadastral JSONB |
| 008_triage_automation | Atualização de perfil e guarda de impedimentos |
| 009_disec_evaluation | Métodos, avaliações, sucessão e imutabilidade após conclusão |
| 010_startup_retention | Lixeira/Baú, relógio do banco e reservas de documento |
| 011_retention_purge | Recadastro, cópia retida única e expurgo limitado |
| 012_disec_approval | Aprovação única/imutável, justificativa, conta ADMIN e avaliação mais recente |
| 013_admin_auth | Credenciais/sessões e quatro funções de autenticação com privilégios separados |

São 17 tabelas definidas ao final da sequência: `schema_migration`, `app_user`, `startup`, `analysis`, `score`, `red_flag`, `analysis_comment`, `audit_event`, `outbox_event`, `idempotency_record`, `startup_legal_identity`, `criteria_catalog`, `disec_method`, `disec_evaluation`, `disec_approval`, `admin_credential`, `admin_session`. Quantidade descreve o schema esperado, não tabelas consultadas nesta etapa.

Relações centrais: startup → análises → notas/alertas/comentários; análise → versão de critérios; startup → identidade legal; avaliação DISEC → startup/análise/método/avaliador e avaliação anterior; aprovação → avaliação/aprovador; credenciais/sessões → usuário. FKs preservam autoria. Índices parciais controlam análise corrente e documento reservado. `revision` e travas transacionais protegem concorrência; IDs e snapshots históricos não devem ser reatribuídos.

As 13 tabelas de domínio listadas em `server/database-status.mjs` possuem RLS ENABLE/FORCE nas migrações. Credenciais/sessões têm RLS habilitado, sem acesso de tabela para os runtimes. `app_user` e `schema_migration` não recebem RLS nessa sequência; app_api tem SELECT e não administração de usuários. Funções SECURITY DEFINER de autenticação têm search_path fixo e objetos qualificados.

Papéis: `app_migrator` proprietário NOLOGIN; `app_api` runtime de negócio sem superusuário/bypass/DDL; `app_auth` executa somente quatro funções de autenticação, sem ler tabelas. `app_worker`/`app_leitor` são preparados pelo runner, mas isso não comprova worker/relatórios externos ativos. Não conceder membership do proprietário a runtimes.

Gatilhos protegem estados/atribuição/revisor independente, catálogo da nota, filhos de análise, identidades legais, arquivo/retensão, reservas de documento, métodos, avaliações e aprovações. Auditoria é append-only no uso normal, com exceção de expurgo da 011 que elimina conteúdo associado e grava evento mínimo. Não confundir com imutabilidade absoluta/WORM.

## 7. Cálculos, publicação e lacunas

Legado: catálogo inicial de 33 critérios em quatro dimensões; nota 0–5; evidência ausente zera nota positiva; motor no servidor; publicação nova bloqueada em API e gatilho por regras ainda não aprovadas. Revisão exige pessoa diferente do autor.

DISEC: 13 critérios iniciais; maturidade 40%, alinhamento 40%, prontidão 20%; normalização 0–100, escalas/pesos/cortes versionados. Maturidade/alinhamento determinam Converter, Desenvolver, Conectar e Nutrir; prontidão integra nota e abordagem. Pendência não é zero; ausência obrigatória impede conclusão. Concluídas são imutáveis; `supersedes` preserva sucessão. Não há IA de decisão implementada.

| Risco | Evidência/impacto |
| --- | --- |
| Ranking híbrido | `data.js:published` seleciona aprovação DISEC; `workspace.js:refineRanking` exige PUBLICADA e usa índice/dimensões legados; tabela usa DISEC, CSV/ordem/data ainda podem usar legado |
| Relatório híbrido | Métricas DISEC entregam status/methodVersion/approvedAt, mas ReportsPanel filtra state e imprime critérios legados |
| Diagnóstico incompleto | `database-status.mjs` exige somente 001–012; não certifica auth 013 |
| Instaladores divergentes | Runner Node aplica 013; self-hosted 10-aplicar-schema termina na 012 |
| Build acumulativo | `emptyOutDir=false` preserva assets antigos; release futura exige área limpa própria, sem limpar a origem |
| Docs antigas | README/guias contêm descrições demo/011 anteriores ao código atual |
| Sem fronteira empresarial | Modelo ainda não tem vínculos/permissões necessários ao portal; não expor rotas internas a perfis empresariais |
| Retenção versus novos dados | Regras de expurgo existentes não devem alcançar submissões/históricos novos sem política explícita |

## 8. Verificação e conclusão

Nesta entrega: análise estática, criação do worktree e documentação. Não foram instaladas dependências, executados builds, testes de banco, provisionamento ou testes HTTP reais. A suíte histórica não foi declarada aprovada. Na análise anterior, três fixtures de ranking falharam e um teste de rate limit foi intermitente; o novo plano de testes inclui essas lacunas sem relaxar expectativas.

Preservação: hashes dos cinco arquivos sensíveis comparados com os valores já registrados na sessão. Inventário de 4.378 arquivos da origem, fora de `.git`, preparado para comparação final: conteúdo dos legíveis; para `.local/docker-tls/server.key`, sem permissão de leitura, somente tamanho/mtime/modo/inode. Não foram alteradas permissões para ler essa chave. A verificação não certifica conteúdo de arquivo inacessível.

Conjunto de entrega: este baseline, [arquitetura](ADTIS-2.0-ARQUITETURA.md), [Fase 1](FASE-1-IDENTIDADE-PERMISSOES.md), [roadmap](ADTIS-2.0-ROADMAP.md), [regressão](ADTIS-2.0-REGRESSAO.md) e cópia do Plano Mestre.

Verificação documental concluída: os seis arquivos previstos são os únicos novos arquivos do worktree; nenhum arquivo rastreado foi alterado, nenhum arquivo foi staged e o HEAD permanece na baseline. Na preparação inicial os links relativos resolveram e a cópia do Plano Mestre era idêntica em bytes; na revisão 0.6 a cópia do worktree diverge intencionalmente pelas correções registradas, sem modificar o original. O inventário da origem permaneceu igual entre as verificações, com a limitação de leitura da chave privada explicitada acima. A criação do worktree altera somente os metadados Git compartilhados necessários à nova branch/registro; não altera a branch nem os arquivos de trabalho originais.

A auditoria posterior classificou esta primeira versão como NÃO APTA por falta de contratos de permissões e coexistência auth. A seção seguinte registra sua resolução documental na Fase 0.6; não reclassifica código atual como funcionalidades v2 implementadas.

## 9. Resolução arquitetural Fase 0.6 — contratos, não implementação

Problema → auditoria detectou decisões críticas abertas. Alternativas → iniciar código com escolhas implícitas ou fechar contratos primeiro. Decisão → adotar D01–D09 da [Fase 1](FASE-1-IDENTIDADE-PERMISSOES.md), com a matriz F06 da [regressão](ADTIS-2.0-REGRESSAO.md). Justificativa → permitir evolução aditiva com preservação objetiva de lsnADMIN. Impacto → atualizar somente os seis documentos. Testes de aceite → dez critérios rastreados e 25 casos futuros definidos, sem testes dinâmicos nesta revisão.

| Item antes pendente | Contrato definido |
| --- | --- |
| Cinco perfis/papéis legados | SUPERADMIN GLOBAL não deriva de ADMIN; novo analista projeta ANALISTA, subordinado/gestor/colaborador projetam USUARIO, salvo múltiplos papéis; concessões/contexto autorizam |
| RLS | Substituição explícita das políticas antigas por ação/escopo e nova RLS de app_user, em migração futura; não basta adicionar política permissiva |
| Auth | admin_credential/admin_session são fontes únicas para todos; mesmas assinaturas/cookies/15min; metadados não invalidam sessão 013 |
| Estado | app_user.active canônico; ACTIVE/SUSPENDED/DISABLED coerentes; suspender revoga sessões, reativar não ressuscita tokens |
| Superadmin | lsnADMIN sem exclusão/rebaixamento/suspensão/reset genérico, concessão protegida, trava comum e mínimo de um Superadmin |
| Confirmação | Senha recente de até cinco minutos nas ações críticas enumeradas; MFA exigida se habilitada, sem alegar suporte implantado |
| Frontend | Capacidades/contexto de /api/session, módulos independentes; 403 não vira logout, 401 não vira demo |
| Idempotência | Reautorizar ação, todos os alvos e campos antes de replay; após revogação nenhum payload armazenado é servido |
| Transição | LEGACY_ADMIN_ONLY inicial preserva servidor antigo para lsnADMIN; ENFORCED_V2 somente após testes/ativação operacional |

O estado real do commit continua o descrito nas seções 2–7: auth exclusiva de lsnADMIN, RLS baseada em papéis e falhas conhecidas de ranking/relatório. A nova RLS, sete funções auth, fonte generalizada e gate são decisões futuras, não recursos executados ou contados no inventário de 17 tabelas.

Preservação nesta revisão: alterações limitadas aos seis documentos no worktree; zero alteração de arquivos funcionais, da origem ou de credenciais/serviços. Conteúdo legível da origem e dos arquivos fora do escopo no worktree comparado por SHA-256; chave privada inacessível somente por metadados, sem mudar permissões. Nenhum comando de banco, Docker, Railway, provisionamento, build, commit ou push foi executado.

Parecer: FASE 0 APTA documentalmente para solicitar autorização da implementação isolada da Fase 1. Não pronta para migrações/deploy reais: identificação do destino, backup/restauração e autorização operacional continuam pendentes. Não iniciar código funcional sem autorização explícita.
