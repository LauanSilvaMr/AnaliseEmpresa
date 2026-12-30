# ADTIS V4 — execução e evidências (02/12/2026)

HEAD inicial: `9a850213af40e13a7f9903ffc458c75cd449b418`, branch `main`, remoto `LauanSilvaMr/ADTIS-V4`. Workspace inicialmente limpo. Os quatro commits recentes foram auditados e serão preservados. O conector GitHub confirmou o mesmo HEAD remoto; o terminal não possui credencial Git HTTPS.

## Plano de execução

1. Auditar o HEAD antes de editar; instalar dependências e preservar o comportamento existente.
2. Validar cadastro → PostgreSQL → worker → transporte → recibos em banco descartável. Corrigir origem por ambiente e impedir uso de códigos administrativos como autenticação.
3. Validar Svix, corpo bruto, timestamp, duplicatas, histórico e estados. Não criar webhook externo sem autorização.
4. Corrigir aceitação durável no Go: confirmar PostgreSQL antes de reconhecer eventos críticos, retries limitados, deduplicação transacional, limites e encerramento; exercitar falhas.
5. Restringir reload à identidade de processos próprios; separar liveness/readiness e verificar migrações.
6. Excluir protótipos por padrão no cliente e servidor; validar origem das métricas.
7. Executar convites/perfis, autorização e isolamento; corrigir capacidades específicas do Sistema Filho.
8. Auditar os fluxos React administrativos e jornadas empresariais, preservando sidebar e telas aprovadas; substituir operações somente com paridade comprovada.
9. Validar monitoramento real, medir desempenho equivalente e executar suites de banco, API, segurança e navegador.
10. Corrigir regressões, revisar diff, criar commits incrementais testados e publicar somente em `main` se o remoto não divergir.

Cada correção terá teste de regressão observado antes e depois. Testes destrutivos exclusivamente no PostgreSQL descartável, sem volumes e sem rede. Evidências detalhadas locais: `.local/homologation-2026-12-02/` e `docs/testes-isolados/` (ignorados pelo Git). Nenhum deploy, modificação de DISEC publicado ou envio real foi autorizado.

## Evidências iniciais

- Resend consultado em modo leitura: `adtis.app.br` verificado, envio habilitado; `adtis-validacao-cadastro` publicado; **zero webhooks**.
- Preflight do ambiente local: `APP_ORIGIN` ausente, `RESEND_WEBHOOK_SECRET` ausente, TLS do banco do worker inválido (`DB_CA_PATH`). Chave Resend e chave de entrega presentes; valores nunca registrados.
- Homologação real de entrega depende de destinatário explicitamente autorizado e origem HTTPS válida. Pergunta enviada ao usuário; demais correções e testes isolados continuam.

## Registro de execução

Em andamento. Estados finais, comandos, limites e commits serão consolidados após os testes, sem presumir aprovação de módulos não executados.

### E-mail e configuração interna

- `npm ci`: PASS. Baseline `npm test`: 388 PASS, 8 SKIP, zero falhas.
- `npm run test:email`: 47 PASS após correções (43 na baseline). Quatro regressões inicialmente falharam e passaram após correção: origem hospedada insegura; reenvio de segurança a partir de logs; falso aceite; teste administrativo com aparência de OTP real.
- `npm test` após correções: 392 PASS, 8 SKIP, zero falhas. TypeScript: PASS.
- `npm run test:email:isolated`: PASS em PostgreSQL 18 descartável, sem rede/volumes/portas. O teste adicional reproduziu a ausência da migração 081 no catálogo; a migração histórica foi preservada e registrada no catálogo. Cadastro agora seleciona o template publicado. Ativação, código errado e recibos assinados exercitados via HTTP e SQL.
- Testes administrativos agora têm assunto/conteúdo de teste e não geram OTP; registros analíticos de convite/OTP/recuperação não são reenviados. O fluxo oficial PostgreSQL continua sendo a fonte de verdade dos desafios.
- Origem hospedada exige HTTPS e domínio institucional autorizado; loopback só em desenvolvimento com destinatário local explicitamente permitido. Correlação derivada da chave de idempotência enviada em tag Resend, sem OTP/token.

### Único envio externo autorizado

Autorização do usuário: somente `delivered@resend.dev`, remetente `ADTIS <token@adtis.app.br>`, uma requisição de envio. Execução: `node scripts/test-v2-disposable.mjs --authorize-one-delivered-resend-dev`.

- API real `/api/identity/register`: **HTTP 202**; fila PostgreSQL persistida.
- Worker real `persistentDeliveryWorker`, uma iteração controlada, papel **app_worker**, heartbeat persistido antes/depois; código cifrado lido da fila.
- Resend `POST /emails`: **HTTP 200**, exatamente **uma** requisição de envio.
- Mensagem: `01a2372d-d797-7e9b-917e-c3ed2be30e9e`; correlação: `b2b419e47037edd0e61f3a67acdf9f06`.
- Recibo persistido: **ACCEPTED**, separado de entrega. Nenhuma conta foi ativada/criada pelo teste; banco descartado com comprovante de identidade.
- Consulta HTTP de leitura com a chave de envio retornou 401; consulta pelo conector registrada separadamente. Nenhum novo envio foi feito.
- `https://adtis.app.br/`, `/pages/acesso.html` e `/api/readiness` inacessíveis nas verificações. Homologação de links externos **PENDENTE**; a origem foi usada somente em teste que não exige abrir link.
- Webhooks externos continuam **zero**, sem alteração na conta. Handler Svix e histórico passaram nos testes isolados; entrega do banco permanece ACCEPTED até recibo autenticado.
- Evidência JSON completa sem segredos: `docs/testes-isolados/` na execução que contém `resend-authorized.json`. Trava local exclusiva impede repetir acidentalmente a autorização.

Consulta pelo conector Resend após o envio: **Status: delivered** para a mensagem autorizada. Trata-se de **entrega simulada do provedor**, não de caixa postal humana; o PostgreSQL não foi artificialmente atualizado para DELIVERED. A chave disponível permite envio mas a consulta direta retornou 401; o conector forneceu a confirmação de estado.

### Go — contrato de durabilidade corrigido

- Aceite de eventos com PostgreSQL configurado agora ocorre **após COMMIT**. Categorias `business`/`child_system` e eventos marcados `critical` são recusados sem persistência. Telemetria em memória declara `durability=volatile`.
- Lotes inteiros validados antes de efeitos; transação explícita impede confirmação parcial. `ON CONFLICT` deduplica no PostgreSQL. Falha não avança `processed`, não publica SSE nem marca o ID como aceito.
- Retentativas limitadas (3), backoff 80/320 ms, classificação por SQLSTATE/rede, contexto e prazo total. Admissão limitada a 4 lotes de até 200 eventos. Desligamento cancela gravações não confirmadas, rejeita novos envios e drena telemetria aceita.
- `npm run go:test`: PASS com detector de corridas; testes de banco são SKIP nessa chamada e executados separadamente.
- `node scripts/test-v2-disposable.mjs --go-durability-only`: PASS real em PostgreSQL 18 sem rede/volumes. Exercitados rollback por falha no segundo evento, duplicata, timeout por lock, terminação de conexões, reconexão via pipeline e recuperação em segundo processo Go.
- A primeira execução do teste de conexão demonstrou que `PersistBatch` sozinho não retenta; a retentativa pertence ao pipeline, validado na execução corrigida. Não se equipara esse teste a reinício completo do servidor PostgreSQL.
- `npm run go:build`: PASS. Nenhuma nova fila volátil foi apresentada como durável. Eventos não confirmados recebem erro/503 e devem ser reenviados com o mesmo `event_id`.

### Reload, readiness e operação

- Removidos todos os `pkill -f` do reload. Registro JSON vincula PID a UID, comando/argumentos exatos, executável, workspace, início em `/proc`, boot e identificador da instância. Identidade revalidada antes de TERM/KILL. Arquivos legados só com PID não autorizam encerramento.
- Testes com processos Node reais: processo externo preservado; PID/início/boot/instância/workspace divergentes recusados. Trava exclusiva serializa operações de reload. Não foram encerrados serviços existentes do usuário durante os testes.
- `/api/liveness` verifica processo; `/api/readiness` exige banco gravável e todas as migrações do catálogo. Teste isolado demonstrou 200 → 503 ao retirar o marcador 081 → 200 após restaurar.
- Go com banco obrigatório não inicia silenciosamente em memória. Readiness verifica disponibilidade e permissões da tabela de eventos. Healthchecks Go usam HTTP `/v1/ready`, não só TCP. Worker exige heartbeat recente de banco e processo ativo.
- Compose exige APP_ORIGIN explícita, espera migrações core + analytics antes dos serviços e provisiona login do worker somente na primeira configuração. Credenciais existentes não são rotacionadas. `docker compose config --quiet`: PASS com credenciais sintéticas; nenhum container operacional foi iniciado e nenhum volume real foi alterado.
- `npm test`: 395 PASS, 8 SKIP, zero falhas. `npm run build`, `npm run go:test`, `npm run go:build`: PASS. Aviso de bundle ECharts acima do limite segue registrado para análise de desempenho.

### Analytics operacional

- Protótipos desativados por padrão em React, parsing da API, agregação direta e exportação. Inclusão exige `includePrototype=true` e informa modo demonstrativo. Eventos de ambiente `prototype` também recebem origem de simulação.
- Regressão executada antes/depois: KPI padrão estava inflado (37 pageviews em vez de 1 no fixture); agora conta somente a observação real. Relatórios demonstrativos exigem escolha explícita.
- Removidas latências fixas (82/210/410 etc.), disponibilidade 99.x%, CPU por módulo/módulo matemático e conexões PostgreSQL fictícias. Valores não medidos são `null`/“sem dados”. Memória do processo e contadores HTTP continuam medidos.
- Sem medições de uptime/CPU externa/Redis/BullMQ, a interface não publica um número arbitrário. Estado de integração externa não é deduzido de presença de variável de ambiente.
- `npm test`: 395 PASS, 8 SKIP; teste de Analytics executado com dados reais e simulados misturados. `npm run web-analytics:typecheck`: PASS. Revisão React aplicada aos componentes alterados; sidebar e estrutura das telas preservadas.

### Revisão independente e regressões Go

- Três testes reproduziram antes da correção: limite de 4.096 atores nunca liberado após expiração; duplicata existente no banco republicada após perda da memória de deduplicação; timeout de admissão tratado como evento inválido. Todos passaram após correção.
- Persistência agora devolve somente as linhas realmente inseridas pela transação confirmada. Conflitos persistidos contam como deduplicados, sem novo processamento, ring ou SSE.
- `go test -race ./...` e build: PASS. Métricas incluem CPU do próprio processo (média desde o início do coletor), trabalhadores, conexões do pool e duração acumulada das operações de persistência, sem alegar medição de CPU do host ou duração SQL no servidor.
- Novo teste **reinicia o servidor PostgreSQL real** dentro do contêiner isolado e verifica eventos confirmados antes/depois. PASS em `go-postgres-restart-final.log`; recuperação em segundo processo também PASS. Isso complementa o teste anterior, que apenas terminava conexões.
- O primeiro ensaio de reinício encerrou o PID 1 do contêiner de teste. O runner específico Go passou a supervisionar o PostgreSQL, mantendo o teste ativo durante o reinício. A conexão antiga usada para verificar o resultado também precisou ser descartada. Contêiner descartável próprio identificado e removido; nenhum serviço operacional foi reiniciado.

### Retomada final — 02/12/2026

- HEAD retomado: `85e4aed`; cinco commits anteriores e todas as alterações locais preservados. Workspace exclusivo ADTIS-V4-main, branch main. Nenhum processo de teste residual identificado.
- Fetch via terminal indisponível por falta de credencial HTTPS; publicação deverá usar conector GitHub com comparação do HEAD remoto.
- Plano vinculante: anexo ecbd2497, passos 1–5, execução sequencial. Suites aprovadas na rodada anterior não serão refeitas antes da bateria final explicitamente solicitada.
- Passo 1: restaurado o link para Acompanhamento após cadastro, condicionado a `workflow.read`; teste existente v2-core-browser é a regressão registrada no handoff.
- Resend permanece bloqueado: nenhum novo envio nem webhook externo autorizado.

- Passo 1 PASS completo: `npm run test:ui:isolated`, execução `run-2026-12-02T22-10-25.293Z-03651c54`; build, bootstrap082, API, navegador aprovado, backup/restauração e core-browser aprovados.
- Revisão independente somente leitura encontrou três itens importantes: erro oculto no sync de alertas; campos históricos/pilares omitidos no relatório React; projeção082 sem redação de vínculo empresarial. Testes de sync (esquema/conexão/INSERT) e snapshot do portal reproduziram quatro falhas antes da correção. Regressões de histórico e visibilidade adicionadas para execução RED→GREEN.
- Limitação de publicação observada: HTTPS sem credencial; SSH disponível sem acesso ao repositório. Conector lê main, mas create_commit não aceita metadados para preservar os cinco SHAs locais. Não reescrever histórico nem criar cadeia paralela. Aguardando autenticação Git local; testes continuam.

- Revisão RED: portal com tabela necessária indisponível retornou 200 (esperado500); remoção do catch silencioso mantém falhas explícitas. Projeção082 executada como app_api com ator somente captacao.read expôs vínculo empresarial (esperado null); corrigida com identity.can_startup('workflow.read', company_id), igual à política existente. opportunity_revision permanece disponível como na child_opportunity_view. Nenhuma migração001..081 alterada.
- Persistência GREEN: seis testes passaram após propagar erros de sync e snapshot; quatro desses haviam falhado na baseline da revisão.
- Administração V4: primeira execução parou na confirmação da ativação antes de atingir o novo teste de histórico; adicionada captura restrita de códigos/status/alertas para diagnóstico, sem tokens/códigos MFA.

- Diagnóstico da Administração: POST metodologia retornou201 e MAX(version)=2, mas React lançou `Cannot read properties of null (reading 'items')` na recarga de useResource. Corrigido acesso opcional à lista de versões durante refresh; sem mudança em MFA/reautenticação. Teste passou a exigir zero erros JavaScript.
- Publicação: usuário esclareceu que a opção de autenticar Git/gh foi marcada por engano e não realizará autenticação. Preservar todos os commits; publicação permanece bloqueada por credencial.

- Ruling: além dos catches, catálogos configurados no PostgreSQL retornavam valores antigos/defaults em memória quando vazios. Incluídas três regressões comportamentais (portais/templates/jobs): 3 FAIL antes, 9/9 testes de persistência PASS após ajuste. Banco configurado vazio agora permanece vazio; modo sem pool continua restrito aos usos explícitos de teste.
- Teste nativo confirmou ativação201/MAX(version)=2 sem erros JS após guardar a renderização até existir versão-base. Ajustado seletor de Exibição para o nome acessível do combobox, preservando o formulário.

- Histórico RED confirmado no navegador: coluna Maturidade ausente; versão, publicação e demais campos da API não eram exibidos. Corrigidas as três notas por pilar e as quatro colunas históricas (avaliação/criação/publicação/variação), com zero preservado e ausências explícitas. Fixture de renderização sintética identificada separadamente do teste HTTP real.
- Sequência adicional de validação antes do benchmark: Administração nativa, convites, integração Filho com regressão SQL de privacidade e benchmark. A execução extra do Filho verifica a correção da revisão antes da bateria final.

- Administração nativa GREEN: execução `run-2026-12-02T22-24-55.925Z-f7de1f93`, disposed=true, ativação201 e PG, instituição e ViaCEP após reload, relatórios reais + fixture histórica, atendimento UNDER_REVIEW e quatro capturas1440/1280/820/390. Capturas1440/390 inspecionadas; layout/sidebar existentes preservados. Erro do teste ao consultar coluna protocol corrigido: protocolo é derivado do UUID, conforme migração077 preservada.
- Revisão React aplicada aos componentes modificados; validação TypeScript completa virá na bateria final. Detector Impeccable executado uma vez: seis alertas estáticos de contraste na paleta de acesso já presente no HEAD-base (cores confirmadas em9a85021); sem novas exceções e sem mudança tipográfica. Isso não constitui homologação WCAG completa.

- Portal: regressão de indisponibilidade continuava retornando200 mesmo sem catch. Investigação confirmou que auth.identity retorna ator sem activeContext; a rota não consultava a sessão e nunca carregava os dados empresariais. Corrigida leitura por sessionSnapshot(actor). Acrescentadas verificações de empresa selecionada e dois planos ativos realmente inseridos. Totais de planos/tarefas/documentos agora vêm de agregação PostgreSQL sob RLS, em vez de inferência a partir de listas limitadas. Sem ampliar direitos.

- Perfis via API: ADMIN_DELEGADO/ANALISTA/GESTOR_STARTUP passaram após correção do contexto. Portal confirmou empresa selecionada e dois planos, e falha sintética42P01 retornou500. Primeiro E2E parou por seletor que incluía input oculto do signup; seletores de ativação agora restritos a #adtis-access-stage, sem alteração no fluxo de segurança.

- Convites E2E ajustados ao contrato real: convite administrativo não é autocadastro (access-info.requiresConsent=false, zero checkboxes; o autocadastro mantém testes próprios de consentimento). Após MFA, a sessão nova escolhe seu contexto pelo botão do Portal antes de validar módulos. Diagnóstico anterior mostrava Portal sem erros e teste esperando indevidamente bridge interno. Nenhuma autorização ampliada.
- Origem pública consultada novamente sem autenticação: /, /pages/acesso.html e /api/readiness retornaram curl6/HTTP000 (DNS não resolveu neste ambiente). Sem envio e sem alteração de DNS/webhooks.

- E2E de ADMIN_DELEGADO e ANALISTA passou com MFA e seleção de contexto. Para GESTOR_STARTUP, o seletor ainda usa a legenda genérica existente “Outra empresa”; o teste exige exatamente um contexto autorizado, seleciona-o pela UI e verifica o nome real da empresa após carregamento, além de negar a empresa estrangeira. O rótulo não foi confundido com falha de autorização.

### Benchmark durável verificado nesta retomada

Arquivo integral: `docs/homologacao-v4-benchmark-duravel-2026-12-02.json`; execução `run-2026-12-02T22-37-12.607Z-82ce7caa`. Ambos verificam HMAC e respondem depois de uma transação PostgreSQL confirmada com um evento. Mesmo túnel Docker-exec e pool máximo10. Node é harness de referência; Go é o binário de produção, com verificações adicionais próprias. Não se trata de comparação entre as duas APIs completas.

| Motor | Concorrência | RPS | p50 ms | p95 ms | p99 ms | CPU s | CPU % do processo | RSS final MiB | Conexões DB | Commit round-trip total ms | Erros | Persistidos c/aquecimento |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Node referência |1|166,99|5,68|7,39|8,36|0,39|32,56|69,609375|1|721,97|0|210|
| Go produção |1|280,83|3,30|4,38|6,29|0,16|22,47|22,50390625|2|373,83|0|210|
| Node referência |4|222,94|17,79|20,39|22,72|0,35|39,01|70,55078125|1|886,80|0|210|
| Go produção |4|323,14|11,71|15,43|19,51|0,16|25,85|24,859375|2|597,78|0|210|

Cada onda contém200 requisições medidas+10 de aquecimento. Contagens de210 por prefixo distinto verificadas no PostgreSQL:840 eventos do ensaio. Go informou420 recebidos/processados/persistidos e0 descartados/falhas/retentativas; fila0. CPU/RSS medidos em processos separados; gerador, PostgreSQL e túnel não entram na CPU/RSS dos motores. RSS é MiB (VmRSS KiB dividido1024). CPU deriva de ticks do processo e representa fração de um núcleo durante a onda.

Limites: execução curta, sem repetição estatística, sem carga sustentada, SSE ou distribuição de rede; túnel influencia latência; round-trip inclui conexão/SQL/COMMIT e não mede duração SQL isolada no servidor. RPS do gerador por onda difere do RPS móvel agregado do coletor Go (42,5). Não extrapolar vencedor ou capacidade de produção; Rust não foi introduzido.

### Bateria final (24/24 comandos — concluída)

Execução sequencial completa registrada em `docs/homologacao-v4-resultados-finais-2026-12-02.json` (sanitizado e versionável). Verificação pós-execução contra `.local/homologation-2026-12-02/final-code-fingerprint.json`: **709/709 arquivos idênticos** (zero alterações de código durante a bateria). Todos os **14 contêineres PostgreSQL 18 descartáveis** encerraram com `"disposed": true` nos respectivos `EXECUCAO.json` e zero contêineres `adtis-v2-disposable` ativos no Docker.

| # | Comando | Saída | Tempo (s) | Observações / Contêiner descartável |
|---:|---|---:|---:|---|
| 01 | `npm run web-analytics:typecheck` | 0 | 11,93 | TypeScript React PASS |
| 02 | `npm run build` | 0 | 9,88 | 14 páginas, 78 scripts + Vite (aviso de chunk `vendor-echarts` > 700 kB) |
| 03 | `npm test` | 0 | 3,14 | 413 testes: **405 PASS, 0 FAIL, 8 SKIP** (integrações opt-in `ANALYTICS_LIVE_PG=1` ignoradas) |
| 04 | `npm run go:test` | 0 | 3,05 | `-race` PASS (`ingest`, `tests`); 4 testes DB `SKIP` aqui e executados no comando 23 |
| 05 | `npm run go:build` | 0 | 0,96 | Binário Go compilado |
| 06 | `npm run test:email` | 0 | 0,61 | 47 PASS, 0 FAIL |
| 07 | `npm run test:disec:python` | 0 | 0,85 | 8 testes PASS |
| 08 | `npm run test:disec:portfolio` | 0 | 1,08 | 19 PASS, 0 FAIL |
| 09 | `npm run test:child:python` | 0 | 0,93 | 11 testes PASS |
| 10 | `npm run test:child:isolated` | 0 | 49,67 | PASS (inclui `CHILD_CANDIDATE_PRIVACY`, backup/restore); `disposed=true` |
| 11 | `npm run test:child:browser` | 0 | 42,92 | PASS (5 etapas, rascunho privado, mobile, outbox Python → PG); `disposed=true` |
| 12 | `node scripts/test-v2-disposable.mjs --child-access-browser` | 0 | 29,86 | PASS (analista escopo Filho, 4 viewports, zero chamadas globais); `disposed=true` |
| 13 | `npm run test:email:isolated` | 0 | 25,28 | PASS (`RESEND_RECEIPTS` + `VERIFIED_REGISTRATION_HTTP_SQL`); `disposed=true` |
| 14 | `node scripts/test-v2-disposable.mjs --company-only` | 0 | 28,89 | PASS (isolamento empresarial e revogação/replay); `disposed=true` |
| 15 | `npm run test:registration:isolated` | 0 | 157,30 | PASS (3 suítes: sessões multiaba, cadastro V3/OTP, privacidade `registrationDecoy` e lease); `disposed=true` |
| 16 | `npm run test:identity:isolated` | 0 | 29,40 | PASS (`INSTITUTIONAL_IDENTITY`); `disposed=true` |
| 17 | `npm run test:access:isolated` | 0 | 76,40 | PASS (7/7 blocos de acesso, revogação ao vivo e escopo); `disposed=true` |
| 18 | `npm run test:v3:360` | 0 | 18,70 | 6 PASS, 0 FAIL |
| 19 | `npm run test:journey:isolated` | 0 | 136,92 | PASS (18/18 blocos: captação, DISEC, publicação, 5 perfis, reinício); `disposed=true` |
| 20 | `npm run test:ui:isolated` | 0 | 223,74 | PASS (`approved-ui-integration`, `approved-ui-browser`, `backup-recovery`, `core-browser`); `disposed=true` |
| 21 | `npm run test:v4:invitations:isolated` | 0 | 56,48 | PASS (API/SQL + navegador E2E com MFA e isolamento dos 3 perfis; `security_events=66`); `disposed=true` |
| 22 | `node scripts/test-v2-disposable.mjs --native-admin-browser` | 0 | 50,89 | PASS (metodologia v2, instituição/ViaCEP com reload, relatórios + histórico, Caixas `UNDER_REVIEW`, 4 viewports); `disposed=true` |
| 23 | `node scripts/test-v2-disposable.mjs --go-durability-only` | 0 | 16,61 | PASS (4/4 testes DB Go: rollback, duplicata, timeout, reinício real do PostgreSQL e reinício do processo); `disposed=true` |
| 24 | `node scripts/test-v2-disposable.mjs --readiness-only` | 0 | 15,16 | PASS (`READINESS_SCHEMA`: 200 → 503 sem migração → 200 restaurada); `disposed=true` |

### Limitações conhecidas e bloqueios externos

- **8 testes Node ignorados (`SKIP`) em `npm test`**: testes de integração que exigem `ANALYTICS_LIVE_PG=1` contra um PostgreSQL 16 pré-configurado não foram executados e não são contabilizados como aprovados.
- **Benchmark durável**: compara um harness Node de referência contra o binário Go de produção em ensaio curto, controlado e sobre túnel Docker-exec; não comprova capacidade de produção nem introduz Rust.
- **Produção não inspecionada**: estado do worker e da fila em ambiente de produção não foi verificado.
- **Resend e caixa humana**: o único envio autorizado (`01a2372d-d797-7e9b-917e-c3ed2be30e9e`) usou `delivered@resend.dev` (entrega simulada pelo provedor; sem prova de recebimento em caixa humana). A autorização de envio único já foi consumida (trava local preservada) e há **zero webhooks externos** registrados.
- **Domínio público**: `https://adtis.app.br` falhou na resolução DNS neste ambiente (`curl` código 6 / HTTP 000); validação de links externos permanece pendente.
- **Desempenho e acessibilidade**: o build Vite emite aviso de tamanho no chunk `vendor-echarts` (> 700 kB) e a checagem estática registra 6 alertas preexistentes de baixo contraste em `frontend/pages/acesso.html`; não se declara homologação completa de desempenho ou WCAG.
- **Publicação remota (`git push`)**: bloqueada por ausência de credenciais Git/gh locais (conforme instrução do usuário, mantidos apenas commits locais temáticos na `main`, preservando integralmente os 5 commits anteriores `379e0b8`..`85e4aed`).
