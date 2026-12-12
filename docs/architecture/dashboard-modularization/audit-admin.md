# Auditoria dos módulos administrativos

Data: 2026-12-04. Escopo: inspeção estática, sem alteração operacional, consultas ao banco, envio de mensagens ou execução de ações. As observações descrevem o código do workspace, incluindo alterações locais anteriores. Não comprovam disponibilidade de serviços no ambiente. Histórico dos dois arquivos: `f162c4f Integrate ADTIS V4 into AnaliseEmpresa`; `AdminGovernanceHub.tsx` já estava modificado antes desta auditoria. Nenhum arquivo das seis páginas protegidas foi alterado nesta tarefa.

## Resultado estrutural

`web-analytics/src/components/AdminGovernanceHub.tsx` (2095 linhas no baseline) concentra oito módulos com seus próprios estados, loaders, mutations e JSX, e despacha sete áreas para `NativeAdminAreas.tsx` (1278 linhas). Das sete áreas, seis são administrativas; `filho` repete `ChildDiagnosticHub` e pertence ao único Diagnóstico Empresarial. Assim, são **14 módulos administrativos reais + Sistema Filho**, não quinze módulos administrativos novos.

`methods` existe na união `AdminSubTab` e no dispatcher nativo, mas não em `EMBEDDED_AREAS`; links recebidos para methods são convertidos para audit pelo hub. `MethodsArea` mantém um editor completo de metodologia dentro de NativeAdminAreas, mas não é alcançável pelo hub atual. Sua extração/remoção exige confirmar consumidores; a Metodologia DISEC protegida e seu modelo compartilhado não podem sofrer alteração.

Os nomes `activeEmbedded`, `embeddedUrl`, `iframeRevision` são legados: o conteúdo atual é React nativo (`<NativeAdminArea/>` na linha 831), não iframe. Contudo o botão “Abrir em nova aba” ainda aponta para `/pages/administracao-avancada.html?area=...`, uma segunda entrada operacional que precisa ser auditada/redirecionada para evitar duplicação.

## Matriz origem → rota independente proposta

As rotas abaixo são slugs canônicos da proposta; o shell atual usa hash e a implementação deve registrá-los sob a convenção do shell, sem mudar as rotas das seis páginas protegidas. Não criar um novo contêiner de categorias.

| Módulo final | Área atual | Componente/ponto atual | Página independente proposta | Rota |
|---|---|---|---|---|
| Auditoria e Segurança | audit | Native: AuditArea, linha 420 | AuditSecurityPage | /auditoria-seguranca |
| Diagnóstico e Saúde | health | Native: HealthArea, linha 449 | OperationalHealthPage | /diagnostico-saude |
| Gestão Institucional | institution | Native: InstitutionArea, linha 165 | InstitutionPage | /gestao-institucional |
| Aprovações — Maker-Checker | approvals | Hub: JSX 1964 e handlers 438/459 | ApprovalsPage | /aprovacoes |
| Relatórios Oficiais | reports | Native: ReportsArea, linha 245 | OfficialReportsPage | /relatorios-oficiais |
| Caixas Institucionais | caixas | Native: MailboxArea, linha 1022 | InstitutionalMailboxPage | /caixas-institucionais |
| Painéis de Clientes | client_portals | Hub: JSX 833 e handlers 618–728 | ClientPortalsPage | /paineis-clientes |
| E-mails e Entregas | email_center | Hub: JSX 1172 e handlers 473–560 | EmailDeliveryPage | /emails-entregas |
| Importação em Lote | bulk_import | Hub: parseCsvRows 65, handler 403, JSX 1917 | BulkImportPage | /importacao-lote |
| APIs e Integrações | integrations | Native: IntegrationsArea, linha 492 | IntegrationsPage | /apis-integracoes |
| Automação | scheduler | Hub: loaders 305, handlers 561–616, JSX 1505 | AutomationPage | /automacao |
| SLA e Benchmarking | sla_benchmark | Hub: loader 232, JSX 1754 | SlaBenchmarkPage | /sla-benchmarking |
| Webhooks — HMAC | webhooks | Hub: loader 244, handler 382, JSX 1827 | WebhooksPage | /webhooks |
| Inspeção Técnica — API | inspect | Hub: loader 209, JSX 2044 | ApiInspectionPage | /inspecao-tecnica |

## Inventário funcional, dados e permissões

### Auditoria e Segurança

- Consulta GET `/api/audit-events`, exibe action, created_at, actor_name/actor_id e target; empty/loading/error existentes. Sem edição, exclusão ou exportação nessa UI atual.
- `server/app.mjs:1556` combina últimos 100 `adtis.audit_event` e `identity.security_history(100,NULL,NULL)`, ordena, limita a 200 e prefixa ids por source. A UI não deve descartar source ou campos de segurança ao ganhar filtros/detalhes.
- Permissão `audit.read` (`server/authorization.mjs:130`), RLS de audit_event e função de histórico de segurança. Filtro por usuário/evento/período não é API implementada para essa rota; pode haver filtro local sobre o lote com limite explícito, sem fingir consulta histórica completa.
- Tempo real próprio: ausente. Atualmente atualiza ao montar/revision/manual. Novo dashboard pode enriquecer apresentação e rótulos preservando action técnico e registros originais.

### Diagnóstico e Saúde

- Quatro recursos independentes: GET `/api/environment/operations`, `/api/environment/database`, `/api/analytics/go-runtime`, `/api/communication/operations`.
- `DiagnosticResource` usa `useResource`; `Facts` renderiza valores reais e filtra chaves sensíveis. Sem comandos de restart nessa área.
- Dados: snapshot operacional em memória + `pg_stat_database` e `workflow.integration_management_view().delivery`; diagnóstico TLS/RLS/banco por `server/database-status.mjs`; runtime Go via cliente existente; comunicações por `server/communications-api.mjs`.
- Permissões: `environment.read` nas três rotas fora de analytics, `superadmin.manage` no runtime Go; logo a página completa conserva o gate atual `superadmin.manage`, sem conceder acesso por apenas environment.read.
- Sem SSE próprio; cada recurso aborta a requisição ao desmontar. Não inferir serviço saudável de uma resposta indisponível ou fallback.

### Gestão Institucional

- GET/POST `/api/v2/institution`; nome, supportEmail, revision; edição pede senha e reautenticação com MFA quando requerido.
- `workflow.institution_settings_view(NULL)` e `workflow.save_institution_settings(revision,name,email,requestId)` em `server/v2.mjs:88`; definição em `db/060_institution_settings.sql`. Sem criar organizações/unidades inexistentes.
- Leitura `environment.read`, gravação `superadmin.manage`, optimistic concurrency por revision, reautenticação. `adminRequest` adiciona Idempotency-Key ao POST; preservar.
- Sem tempo real; reload após sucesso. Manter limpeza de senha antes do await e erros de revisão.

### Aprovações — Maker-Checker

- GET/POST `/api/analytics/approvals`; POST `/api/analytics/approvals/:requestId/decide` com APPROVED/REJECTED. Formulário cria actionType (INTEGRATION_SECRET_ROTATION, ADMIN_ROLE_ESCALATION ou MASS_LGPD_EXPORT), resourceRef e reason. Fila mostra solicitante, status e decisor; botões somente quando PENDING.
- `MakerCheckerService` em `server/analytics/enterpriseOpsService.ts`; tabela `analytics.approval_requests`; sem pool há armazenamento em memória, não evidência de persistência PostgreSQL. Rota inteira exige `superadmin.manage`.
- Backend impede decidir o próprio pedido, exige PENDING e faz UPDATE condicionado. Concorrência precisa teste de duas decisões simultâneas: não há tratamento explícito de `RETURNING` vazio na implementação lida.
- Decisão registra audit e dispara webhook `approval_decided`. Não existe execução automática da ação crítica nesta UI: aprovação não deve ser apresentada como rotação/elevação/exportação concluída.
- Sem inscrição em tempo real. Preservar segregação no servidor; ocultar botão sozinho não substitui validação.

### Relatórios Oficiais

- GET `/api/v2/reports`; exportações GET `/api/v2/reports/export` CSV e `/api/v2/reports/xlsx`; impressão/PDF via window.print().
- Filtros q, method, status, route, mode=current/history, since, until; `ids` adicional quando empresa selecionada no Ranking. Histórico mostra evaluationId, createdAt, publicationAt, scoreDelta; resultados de métodos diferentes não comparáveis.
- `server/ranking-api.mjs`, `identity.ranking_source('reports.read')`, `shared/ranking.mjs`, `shared/ranking-filters.mjs`, CSV seguro e `server/xlsx-report.mjs`; limite exportação 20 mil registros. Conservar fonte e cálculos sem copiá-los para a UI.
- Permissão `reports.read` é verificada pela função SQL; handler não depende de novo contrato genérico no frontend. `withAccountParam` preserva identidade no download na implementação atual (a remoção de múltiplas contas deve coordenar isso com a identidade principal).
- Contrato protegido: Ranking já produz `#administracao-disec?area=reports&empresa=<uuid>`; `parseAdminHash` exige UUID e força reports. Novo parser deve redirecionar esse link ao relatório individual, preservar `ids` nos três endpoints e permitir “Mostrar todas as empresas”. Não alterar o Ranking protegido para corrigir link.

### Caixas Institucionais

- Trata **pedidos de atendimento institucional**, não caixas postais. A UI expressamente informa que não cria mailbox nem concede acesso ao ADTIS.
- GET `/api/identity/mailbox-requests?limit=50&state=...&cursor=<json>`, GET `/:id`, POST `/:id/action`; paginação por cursor e retorno ao início, detalhe com responsáveis e histórico real.
- Sete estados: RECEIVED, UNDER_REVIEW, COMPLEMENT_REQUIRED, FORWARDED, CLOSED_WITH_EXTERNAL_RECORD, CLOSED_NOT_PROCEEDED, WITHDRAWN.
- Todas as ações a preservar: START_REVIEW, REQUEST_COMPLEMENT (message/internalNote), CANCEL_COMPLEMENT (internalNote), FORWARD (responsibleId/publicMessage/internalNote), RECORD_EXTERNAL_REPORT (occurredAt/reference/publicMessage/internalNote), CLOSE (publicMessage/internalNote). Disponibilidade depende de state/canRequestComplement do servidor.
- Toda mutação reautentica (MFA quando exigido), transmite revision e Idempotency-Key, converte occurredAt em ISO UTC e recarrega detalhe/lista.
- `server/mailbox-request-admin-api.mjs`, modelo e copy compartilhados; funções `identity.mailbox_requests`, `mailbox_request_detail`, `act_on_mailbox_request` em `db/077_mailbox_request.sql`. ADTIS_V2_ENABLED deve estar true.
- Contrato HTTP: account.read/account.review; SQL também exige `superadmin.manage`; responsibles exigem atribuições INTERNAL GLOBAL ativas de account.review e superadmin.manage. Gate novo não pode ignorar esse AND. Sem tempo real próprio.

### Painéis de Clientes

- GET/POST `/api/analytics/client-portals`, PUT/DELETE `/:id`; GET `/api/analytics/evaluation/workbench` para startup vinculada. Criar, editar/resetar, publicar/pausar, remover, abrir link `/cliente/:slug` em outra aba e copiar link.
- Formulário preserva slug, cliente, título, startupId, boas-vindas, cor, email/WhatsApp, published, accessMode PUBLIC/PIN/AUTHENTICATED; PIN enviado somente quando preenchido.
- Catálogo real de módulos; toggles journey, disec_score, sector_benchmark, action_plan, documents, meetings, opportunities, communications, export_report. KPIs customizados (label/value/target/status) e avisos fixados (title/message/level), com adição/remoção/edição.
- `ClientPortalService`/`analytics.client_portals` e catálogo no servidor. Dados públicos vêm de `/api/public/client-portal/:slug`, POST unlock e política de publicação/acesso; a extração administrativa não deve alterar portal público nem snapshots oficiais DISEC.
- Permissão admin `superadmin.manage`; exclusão real existe no serviço (não soft delete). Não executar exclusão para validar. Sem SSE nesta página.
- Defaults “Meta Maturidade 4.0 / 5.0” e avisos de boas-vindas são conteúdo editorial do formulário, não indicadores medidos; preservar caráter configurável e não afirmar atividade real.

### E-mails e Entregas

- GET `/api/analytics/email/overview` reúne provedor/integration/preflight, workflow delivery/worker, recibos Resend, webhookHistory, diagnostics, settings, templates, logs. Fontes: `server/app.mjs:1133`, monitor de integração e `workflow.integration_management_view()`.
- PUT `/api/analytics/email/settings` (brand_name, support_email, reply_to_email, default_footer, provider_mode); PUT `/api/analytics/email/templates/:key` (subject, heading, body_intro, cta_label); POST `/api/analytics/email/test-send` (to, templateKey, previewOnly); POST `/api/analytics/email/retry-failed`.
- Preservar seleção de template, hidratação do draft, edição, preview subject/html/text, envio de teste, reprocessamento de FAILED, histórico de testes e mensagens operacionais. Não enviar teste durante auditoria.
- `EmailCenterService` (`analytics.email_settings`, `email_templates`, `email_test_log`); entrega transacional institucional via serviços/worker próprios. Retry de testes não deve ser apresentado como retry de toda fila transacional sem evidência.
- Permissão `superadmin.manage`. Sem SSE da área; reload manual/após mutação. Dependência atual do loader selectedTplKey pode recarregar overview ao mudar template; extração deve preservar escolha sem criar loops.

### Importação em Lote

- CSV colado em textarea; parser separa linhas por newline, usa ; ou ,, reconhece header Nome, limita silenciosamente a 50, define defaults setor/cidade/tipoDoc/estágio e monta name/sector/city/documentType/document/contactName/email/stage.
- Não existe upload de arquivo nesta UI apesar do ícone Upload. Não alegar que há upload implementado. Parser não trata aspas ou separadores escapados; considerar preservação e melhoria explícita com testes.
- POST `/api/startups/bulk-validate` e `/api/startups/bulk-import`, `{rows}`, Idempotency-Key aleatória; relatório total/validCount/invalidCount/createdCount, feedback por linha. Mutação importa válidas para Triagem e dispara invalidation overview/analyses no servidor.
- Backend em `server/app.mjs` usa mutation/transaction e startup service/modelos existentes. Permissão `startup.analysis.create`, porém acesso à UI atual exige superadmin.manage no hub. Novo gate deve manter ambos para não ampliar privilégio pela extração.
- Exemplo Startup Demo é texto inicial editável, não lista real importada. Sem tempo real próprio.

### APIs e Integrações

- GET/POST `/api/environment/integrations`; lista CNPJ/CEP/search e diagnóstico email/delivery. Pausar/ativar consulta exige senha, reautenticação/MFA, revision e Idempotency-Key.
- POST `/api/registry/cnpj` `{document}`, `/api/registry/cep` `{cep}`, `/api/registry/search` `{query}`; renderização Facts do resultado. Sem token/senha no payload de configuração.
- `integrationMonitor`, `workflow.integration_management_view`, `workflow.save_registry_integration`; provedores existentes em `server/company-search.mjs`, `cep-registry.mjs` e integração CNPJ. Não duplicar clientes ou políticas.
- Permissões: environment.read; gravação superadmin.manage; consulta registry.lookup. Gate atual do hub superadmin.manage deve permanecer; ações individualmente guardadas quando capacidades ausentes.
- Sem SSE próprio. Separar gestão/configuração nesta página da leitura técnica em inspeção, reutilizando mesma API.

### Automação

- GET `/api/analytics/jobs`, `/api/analytics/go-runtime`; POST `/api/analytics/jobs/run-all`, POST `/api/analytics/jobs/:key/run`, PATCH `/api/analytics/jobs/:key` (enabled, interval_minutes). Frequências 15/30/60/360/1440 minutos.
- Preservar contadores, próximo disparo, tabela/configuração de jobs, executar um/todos, busy por job/global, histórico de runs com trigger/status/duração/resumo, painel Go com RPS, p50/p95/p99, eventos/dedupe/drop, fila, goroutines/heap, erro/SSE.
- `HourlySchedulerService`, `analytics.scheduled_jobs`, `analytics.job_runs`. Rotinas default: hourly_sla_scan, hourly_rollup_refresh, hourly_abandonment_check, hourly_webhook_health, daily_health_digest. Backend inicia scheduler e publica conclusão; não criar um worker por dashboard.
- Permissão `superadmin.manage`; backend mantém runningKeys para concorrência. GET `/api/analytics/jobs/runs` existe mas não é usado separadamente pela UI atual.
- Único polling administrativo identificado: jobs + runtime a cada 15s, countdown a cada 1s, ambos cancelados ao sair da subTab. Não chamar isso de SSE; preservar no mínimo limpeza e frequência enquanto avaliar inscrição seletiva no stream de domínio.
- Texto atual afirma funcionamento “sem degradação” no fallback Go sem medir: a página extraída deve representar available=false como indisponível/standby, sem prometer saúde de Node/PostgreSQL por inferência.

### SLA e Benchmarking

- GET `/api/analytics/sla-summary`; dados reais em `server/app.mjs:881`. Gargalos até 30 análises EM_TRIAGEM/EM_AUDITORIA/EM_REVISAO ordenadas por updated_at; days_in_state e over_sla_count com threshold 7 dias.
- Benchmark por setor de adtis.startup/adtis.analysis e captacao.child_diagnostic (resultado percentual). Essa dependência captacao é compartilhada com Sistema Filho: não remover schema/tabela ao retirar módulo legado Captação e Questionários.
- Sem filtros, exportações ou séries históricas implementados nessa UI. Sem tempo real próprio. Permissão `superadmin.manage`.
- Limite real: over_sla_count deriva das 30 linhas consultadas; não é total universal. Child query tem catch vazio: ausência de série pode significar indisponibilidade, não zero diagnósticos.

### Webhooks — HMAC

- GET/POST `/api/analytics/webhooks`; GET `/deliveries?limit=25`; POST `/:id/test`; PUT `/:id` `{active}`. UI cria nome/URL/eventos, mostra lista, pausa/ativa, teste de entrega e histórico com código/erro/timestamp. DELETE existe no backend como desativação, sem botão atual (não inventar exclusão na migração).
- `OutboundWebhooksService`, `analytics.outbound_webhooks`, `analytics.webhook_deliveries`; assinatura HMAC SHA256 do payload. Validação URL exige HTTPS/bloqueia faixas privadas por hostname em produção. Sem pool há memória; não tratar como banco confirmado.
- Permissão `superadmin.manage`. Sem SSE próprio. Eventos default diagnostic_completed e approval_decided; teste usa webhook_test.
- **Conflito existente com missão:** handleCreateWebhook coloca o segredo HMAC completo na notice de sucesso. Não reproduzir exposição na página nova; preservar cadastro e máscara/identificador, sem imprimir segredo em UI/log/documentação. Backend de criação também retorna signing_secret, exigindo revisão de contrato segura se remover exposição do transporte. Não foi executada chamada nem registrado segredo nesta auditoria.

### Inspeção Técnica — API

- Cinco GETs em paralelo: `/api/disec/methods`, `/api/environment/database`, `/api/environment/operations`, `/api/environment/integrations`, `/api/identity/registration-metrics`. Cinco blocos JSON, manual refresh; não executa requests arbitrárias/endpoints livres.
- Permissões: methodology.read + environment.read; acesso efetivo atual superadmin.manage pelo hub. Conservar leitura de metodologia sem ativar/simular/mudar cálculos.
- Sem SSE próprio. Loader atual só trata exceções, ignora HTTP não-ok e deixa placeholder; página independente deve diferenciar erro, ausente e loading por recurso, sem ocultar falhas como “carregando”.
- JSON cru não usa filtro Facts; sanitização deve ser garantida pelo backend e uma defesa de apresentação pode reutilizar máscara. Nunca renderizar credenciais integrais.

## Contratos de arquitetura e plano de extração

1. Criar páginas reais por módulo em `web-analytics/src/modules/<module>/...` (ou pasta pages equivalente), com default export para lazy import e seus estados/loaders/mutations próprios. Nenhuma página deve renderizar `<AdminGovernanceHub area=...>` ou carregar `NativeAdminAreas` inteiro; isso só ocultaria abas.
2. Extrair apenas utilidades transversais: `adminRequest`, `reauthenticate`, `useResource`, Notice/Field/Panel/Facts em `modules/admin-shared/`. Helpers não podem importar páginas, ChildDiagnosticHub ou módulos de metodologia. Reutilizar `analyticsFetch`; não criar 14 clientes HTTP.
3. Oito blocos do Hub precisam virar oito módulos separados, inclusive handlers e estados. Não extrair apenas JSX com um hook universal que continue carregando todos os estados. Expor código de CSV só em bulk-import; portal só em client-portals; template drafts só em email-delivery.
4. Seis Native areas precisam sair como páginas próprias. Reautenticação/MFA mantém import dinâmico de mfa-dialog; abort/cleanup de useResource permanece. O dispatcher NativeAdminArea deixa de ser caminho operacional após migração.
5. `ChildDiagnosticHub` sai do admin dispatcher e permanece uma única entrada lazy do Diagnóstico Empresarial; não alterar sua fonte captacao por associação nominal com módulo descontinuado.
6. `MethodsArea` e imports prepareMethod/diffMethod/pillars/routes não são parte dos 14 módulos. Não movê-los automaticamente para Metodologia DISEC protegida. Primeiro rastrear acesso standalone e decidir remover somente o dispatcher legado; modelo compartilhado e comportamento protegido permanecem intactos.
7. Registrar loaders de páginas centralmente por módulo no shell. Validar sessão + contexto INTERNAL + gate original superadmin.manage nas 14 entradas, além das capacidades específicas das ações. Não converter nomes de quatro perfis em permissões presumidas; SQL e capabilities efetivas são autoridades.
8. Após todas as ações migrarem, remover import/lazy/render de AdminGovernanceHub em App e dependências exclusivas; remover ambos contêineres como entradas operacionais. Compatibilidade de URLs é parser + redirect para módulo de destino, não uma segunda cópia das páginas. Métodos antigos devem apontar ao destino protegido sem alterá-lo.
9. Não manter botão antigo de “abrir standalone”. Links externos/pedidos devem abrir a rota canônica autorizada. O antigo parâmetro `_r` não é contrato de dados; substituir por refresh local de cada página.
10. Estados de erro/loading/vazio são por recurso ou página, sem shared loading boolean entre dashboards. Mutations devem verificar HTTP não-ok, bloquear submissão repetida, limpar segredos e preservar revisão/idempotência. Sem novos dados simulados.

## Relação com UnifiedDashboard16 e infraestrutura real

`UnifiedDashboard16.tsx` não importa AdminGovernanceHub nem NativeAdminAreas. O acoplamento é **App.tsx**, que mantém quatro horizontalSection, lazy importa os três hubs e UnifiedDashboard16 e escolhe o conteúdo (linhas 835–910). O componente UnifiedDashboard16 deve continuar inteiro no único Web Analytics Global, com suas 16 seções; nenhuma seção administrativa deve ser extraída dele por semelhança de nome.

Seu contrato recebe snapshot, timezone, comparePrevious, isPaused/isStale, callbacks pause/prototype/incidente/refresh, metricDefinitions, widgets/savedViews e callbacks de layout. Também conserva dados e operações próprias de segurança/integrações/relatórios de analytics: não confundir esses controles com páginas administrativas de domínios institucionais, nem apagar seus endpoints compartilhados.

App hoje abre EventSource `/api/analytics/stream` e WebSocket para toda sessão com superadmin.manage, mesmo quando horizontalSection é administrativo. Isso é sobrecarga herdada, não evidência de atualização realtime das 14 páginas. Extração adequada monta o runtime do Web Analytics somente na rota de Web Analytics ou compartilha transporte por inscrição; entrar em uma página administrativa não deve carregar ECharts/UnifiedDashboard16 nem iniciar seus streams.

Backend continua central: PgAnalyticsBridge (persistência/LISTEN/NOTIFY), domainRealtimeStream, realtimeWsHub, eventBus/Redis, telemetry e scheduler em analyticsHandler. Não duplicar esses serviços por página. Jobs publicam invalidation, e bulk import notifica overview/analyses; manter esses efeitos no servidor. Nenhum destes 14 componentes contém inscrição própria em domain stream. Não prometer sua existência na entrega sem implementá-la/testá-la.

Timezone atual administrativo usa frequentemente `slice(0,19).replace('T',' ')`, que mostra UTC sem conversão; organizar datas visuais com `Intl.DateTimeFormat('pt-BR',{timeZone:'America/Fortaleza',...})`, mantendo API/persistência ISO UTC e evitando estilos globais que afetem páginas protegidas.

## Validação necessária antes da remoção dos contêineres

Auditoria estática concluída; **nenhum teste funcional, build ou homologação foi executado nesta subtarefa**. Casos futuros devem exercitar cada operação acima com API mock ou banco isolado, jamais usar POST de teste em produção para comprovar migração.

- Rotas: cada um dos 14 módulos abre direto, refresh/back/forward funcionam, desconhecida não cai em admin por default e URL negada não faz fetch sensível. Ranking antigo abre exatamente relatório da empresa e exportações levam ids.
- Preservação: teste de inventário compara todas as 14 páginas e ações; teste proíbe imports de AdminGovernanceHub/NativeAdminAreas/UnifiedDashboard16 nas páginas novas, exceto runtime de analytics em sua página; chunks medidos para provar extração real.
- Auth: quatro perfis e capability específica; contexto empresa negado; permissões ausentes; MFA/reautenticação; revision conflict; Idempotency-Replayed; mailbox SQL requires AND; Maker-Checker autoaprovação/duas decisões concorrentes.
- Rede/estado: abort ao sair, zero polling fora de Automação, scheduler sem intervalos duplicados, feedback correto para 401/403/409/422/500, vazio sem fingir zero real, secrets nunca renderizados.
- Dados: payloads/filtragem/exports preservados, CSV limitado e inválidos identificados; modo history e versões comparáveis; fonte do benchmark preservada; snapshots oficiais sem recálculo.
- Regressão disponível no repo: tests/admin-deep-link.test.mjs, admin-navigation.test.mjs, admin-ui.test.mjs, admin-shell-regression.mjs, v4-native-admin-browser.mjs, v2-admin-shell.mjs, v2-mailbox-requests.mjs, mailbox-ui.test.mjs, email-and-identity-center.test.mjs, hourly-scheduler-and-commands.test.mjs, institutional-identity.test.mjs, xlsx-report.test.mjs e suítes de páginas aprovadas. Atualizar expectativas de agrupadores sem relaxar invariantes funcionais.

Pronto para a próxima tarefa de implementação delimitada. Este documento não autoriza ampliar privilégios, mudar metodologia protegida, executar exclusões, aplicar migrações ou publicar/deployar.
