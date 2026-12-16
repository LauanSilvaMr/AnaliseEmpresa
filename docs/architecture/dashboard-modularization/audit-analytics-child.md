# Auditoria: Analytics Global, Diagnóstico Empresarial e Pessoas e Convites

Data: 2026-12-04. Escopo: auditoria estática, sem alteração de código de produto, execução de migrações, consulta/mutação de banco, commit ou exposição de credenciais. As conclusões descrevem o código presente no workspace, inclusive alterações locais anteriores. Os seis dashboards protegidos não foram editados. Não foram executados testes de navegador, testes automatizados nem build nesta etapa; nada abaixo constitui homologação.

## Estado observado e limites

- `web-analytics/src/App.tsx` (913 linhas) agrega quatro hubs, autenticação, filtros, SDK, SSE, WebSocket e protótipo. Os quatro componentes já têm `React.lazy`, porém os efeitos de analytics são executados para qualquer hub de um superadministrador autenticado.
- `UnifiedDashboard16.tsx` (3086 linhas) contém efetivamente os 16 blocos internos, incluindo operações, relatórios e personalização. Não migrar esses blocos para rotas de sidebar separadas.
- `ChildDiagnosticHub.tsx` (1855 linhas) é o hub React principal. `NativeAdminAreas.tsx` também o monta no ramo `area === 'filho'`, originando a duplicidade visível em Administração.
- Existe ainda implementação DOM própria, mais completa em algumas operações: `frontend/src/admin/child-analytics.js` (carregada por `admin.js`, seção `child`/área `filho`) e `child-opportunities.js`. Essa implementação possui capacidades que a simples reutilização do hub React não preserva.
- `PeopleGovernanceHub.tsx` (1421 linhas) é distinto do dashboard aprovado Gestão de Pessoas. Preservar ambos, com destinos independentes e sem transferência de regras do dashboard aprovado.
- Histórico relevante lido: `f162c4f` integra ADTIS V4; `66d5497` encaminha diagnósticos para oportunidades rastreáveis; `d14ad16` publica a analítica do Sistema Filho com filtros e perfis autorizados.
- A árvore já estava suja em áreas protegidas e em `AdminGovernanceHub.tsx`. Esses arquivos não foram modificados por esta auditoria. Não reverter alterações do usuário nem usar a árvore limpa de HEAD como substituto do baseline atual.

## Contratos de navegação e acesso existentes

`shared/navigationContract.ts` registra oito rotas institucionais e quatro abas de analytics. O registro ainda descreve o agrupador antigo. `App.tsx` lê `?tab=global_analytics|child_diagnostics|people_governance|admin_disec`, deduz o filho a partir do hash do pai quando embedado, recebe `adtis:set-hub-tab` apenas da origem e `window.parent` corretos e escolhe a aba autorizada.

`shared/hub-access.mjs` exige contexto INTERNAL e capacidade exata quando o snapshot apresenta `capabilities`; só no formato legado usa `actor.role === 'ADMIN'`. Mapa atual: Global e Administração → `superadmin.manage`; Filho → `captacao.read`; Pessoas e Convites → `account.read`. Há divergência: `ANALYTICS_HORIZONTAL_TABS` declara `superadmin.manage` para Pessoas, mas `canOpenHub` usa `account.read`. Resolver com a política efetivamente aplicada pelos endpoints, sem conceder privilégios novos. A autorização da rota não substitui a autorização de cada ação.

Todos os novos destinos podem manter o conventionamento hash do shell: `#web-analytics`, `#diagnostico-empresarial`, `#pessoas-convites`. O hash empresarial existente deve resolver diretamente o único módulo unificado; não criar um segundo hash “Sistema Filho”. O app embedado deve reconhecer o identificador do módulo vindo da rota e não exibir a barra de quatro hubs. URLs de compatibilidade com `?tab=` podem normalizar para o destino próprio conservando autorização e parâmetros reconhecidos. Não alterar os hashes dos seis dashboards aprovados.

## Inventário de Web Analytics Global: preservar os 16 blocos

Fonte comum: `OverviewSnapshot` de `shared/analyticsTypes.ts`, produzido por `server/analytics/analyticsQueryRealtime.ts` e complementado por `analyticsHandler.ts`. Estado/filtros de sistema, período, ambiente, usuário, dispositivo, timezone, comparação e inclusão de protótipo vêm do App. `UnifiedDashboard16Props` já explicita snapshot, timezone, comparação, pausa, obsolescência, callbacks de incidentes/refresh/protótipo, métricas, widgets e visões salvas.

| Bloco interno | Funcionalidade e dependências realmente presentes | Endpoints adicionais / destino |
| --- | --- | --- |
| 01 Visão Global Executiva | KPIs, fórmulas auditáveis, deltas, consolidação por sistema | Snapshot; permanece em Global |
| 02 Tráfego | Série temporal, picos, canais, dispositivos, novas/recorrentes, páginas | Snapshot; EChartPanel; CSV local |
| 03 Sessões ao Vivo | Pesquisa/filtros de sessão e detalhe de navegação | Snapshot.active_sessions; SSE |
| 04 Geolocalização | Mapas e ranking UF, drilldown territorial | Snapshot; GeoMapChart; não inferir localização real |
| 05 Produto | DAU/WAU/MAU, adoção, Sankey de navegação/fricção | Snapshot.product_engagement e caminhos observados |
| 06 Funis/coortes | Sessões/empresas únicas, etapas, abandono, D1/D7/D30 | Snapshot de funis/coortes |
| 07 UX e Web Vitals | LCP, INP, CLS e rolagem conforme observações | Snapshot UX; ver falha de origem do SDK abaixo |
| 08 Saúde APIs | Latência p50/p95/p99, HTTP, endpoints lentos, drilldown logs | Snapshot; fontes real_process/real_telemetry/no_data |
| 09 Infraestrutura/dados | Serviços, CPU/RAM, banco, filas, telemetria | Snapshot; Go/bridge/Redis/OTLP no servidor |
| 10 Incidentes | Erros agrupados e atualização de status | POST `/api/analytics/incidents/:id/status` |
| 11 Logs globais | Eventos/auditoria, pesquisa e filtro sistema/serviço | Snapshot.event_logs/audit_logs |
| 12 Segurança | Sessões, negativas RBAC, revogar outras sessões | GET `/api/analytics/security`; POST `/api/analytics/revoke-others` |
| 13 Operações | Teste conectividade, reinício confirmado, testar alerta, silenciar | POST `/api/analytics/operations/{connectivity-test,restart-service,test-alert}`; POST `/api/analytics/alerts/:id/mute` |
| 14 Relatórios | Geração CSV/XLSX/PDF, download, imprimir, agendamento | POST `/api/analytics/reports`; GET `/api/analytics/reports/:id/download`; POST `/api/analytics/reports/schedule`; DELETE `/api/analytics/reports/schedule/:id` |
| 15 Layout/regras | Ordem/visibilidade/colSpan dos 16 widgets, visões salvas, limiares, retenção/amostragem | GET/POST `/api/analytics/views`; GET `/api/analytics/metrics-definitions`; PATCH `/api/analytics/alerts/:id`; POST `/api/analytics/config`; localStorage `adtis_v4_widgets` |
| 16 BI | Espaço explicitamente reservado, sem BI operacional | `sec_16` descreve fase posterior; exemplos `/analytics/business/*` são texto, não endpoints comprovados nem funcionalidade pronta |

Existe ainda `BlueprintsSpecView` abaixo dos 16 blocos: é documentação/especificação já existente; não descrevê-la como analytics operacional nem criar novo dashboard de BI. `components/dashboards/*` contém apresentações alternativas: confirmar referências reais antes de remover qualquer arquivo; existência de arquivo não prova uso na experiência principal.

Global usa GET `/api/analytics/overview`, GET SSE `/api/analytics/stream`, WS `/api/analytics/ws`; sessão `/api/session` e logout POST `/api/auth/logout` são compartilhados. Protótipo é opt-in: POST `/api/analytics/prototype/seed`, POST `/api/analytics/prototype/pulse`, DELETE `/api/analytics/prototype`. Não fundir origem de protótipo e dados operacionais. Os endpoints de analytics gerais exigem `superadmin.manage` em `server/authorization.mjs`; WS reutiliza autorização de GET stream em `server/app.mjs`.

## Diagnóstico Empresarial: união de todas as capacidades, um destino

As abas reais do hub React são `resumo`, `ao_vivo`, `diagnosticos`, `alertas`, `acessar`, `perguntas_crud`, `lab_inovacao`. Os dois últimos dependem de permissões específicas. O embed de `/diagnostico` é o formulário externo e deve continuar existindo; removê-lo por conter perguntas destruiria o Sistema Filho.

| Capacidade existente | Fonte/UI atual e contrato HTTP | Permissões / fonte oficial |
| --- | --- | --- |
| Resumo, funil, origens, evolução, comparação, análise por pergunta | GET `/api/filho/analitica` (React e DOM); `formato=csv` exporta relatório auditado; `formato=ao-vivo` atualiza presença | `captacao.read`; `server/child-analytics-api.mjs`; SQL `captacao.child_analytics`, `child_live`, `child_opportunity_rollup` |
| Filtros avançados | UI DOM permite inicio/fim, instancia, versao, setor, porte, origem, campanha, responsavel, etapa, dispositivo, oportunidade, nivel | Validadores `visibleFilters`/`period` no servidor; conservar todos no módulo unificado |
| Lista paginada | DOM usa `diagnosticos.nextCursor`; servidor aceita cursor e limite 1..100 | SQL `captacao.child_diagnostic_page`; chave temporal + instância + pessoa |
| Detalhe, respostas, resultado, consentimento, sessões, contatos, histórico de etapas | GET `/api/filho/diagnosticos/:instancia/:pessoa`; DOM apresenta catálogo/respostas e sessões/contatos | `captacao.read`; SQL `child_diagnostic_detail`; preservar PII sob autorização |
| Oportunidade/encaminhamento | GET/POST `/api/filho/oportunidades/:instancia/:pessoa`; GET `/api/filho/empresas?busca=...`; GET `/api/filho/responsaveis` | Leitura `captacao.read`; escrita `captacao.assign`; decisões `captacao.decide` nas transições finais; servidor/SQL validam revisão e escopo |
| Editor completo da oportunidade | `child-opportunities.js` tem responsável, prioridade/contexto, interesse, prazo, próxima ação, empresa vinculada, canal e histórico; reautenticação POST `/api/auth/reauthenticate`, depois POST com revisão/justificativa | Não substituir pelo editor React limitado a state/reason; preservar reautenticação e autorização por ação |
| Conversão em startup | POST `/api/filho/convert-to-startup` com Idempotency-Key, diagnóstico, revisão, documento/contato e justificativa | `startup.analysis.create` mais `captacao.assign` e `captacao.decide`; não alterar regras da análise/DISEC aprovada |
| Alertas | GET `/api/analytics/child-alerts?type=&status=`; POST `/sync`, `/:id/read`, `/:id/status` | Leitura `captacao.read`; sync/mudanças `captacao.triage`; `ChildAlertsService`, tabela `analytics.child_alerts` |
| Formulário externo e campanha | iframe `/diagnostico`, gerador UTM, aviso `adtis:child-diagnostic-saved` | Não eliminar integração pública/recebimento incremental nem tabelas do filho |
| Perguntas condicionais e versões | GET/POST `/api/analytics/child-questions`; PUT/DELETE `/:id`; GET `/versions`; POST `/reset` | GET `questionnaire.read`; escrita `questionnaire.manage`; ChildQuestionsService e tabelas analytics correspondentes; reset permanece operação sensível |
| Laboratório/simulação | GET `/api/analytics/evaluation/workbench`; POST `/api/analytics/evaluation/simulate` | UI exige `superadmin.manage` e `methodology.simulate`; backend analytics exige superadmin; demonstração/simulação identificada, sem publicação automática |
| Carga demonstrativa local | POST `/api/analytics/child-seed-local` | Backend analytics `superadmin.manage`; isolar de produção; não executar na auditoria |

`NativeAdminAreas.tsx` área `filho` já monta o mesmo `ChildDiagnosticHub`. Remover o segundo acesso/ramo somente após o destino empresarial incorporar também os contratos mais ricos do DOM nativo. O fato de os componentes React serem iguais não comprova que todas as operações históricas do DOM estão preservadas.

Armazenamento a preservar: `db/063_child_integration.sql` cria `captacao.child_instance`, `child_attempt`, `child_delivery`, `child_form`, `child_diagnostic`, `child_diagnostic_revision`, `child_deleted_person`, `child_deleted_visitor`, `child_visitor`, `child_session`, `child_signal`; `064_child_analytics.sql` contém consultas/funções; `065_child_opportunities.sql` contém `child_opportunity`, `child_opportunity_event` e funções; `079_child_subject_export.sql`, `082_child_conversion_candidates.sql`, `083_disec_child_evidence.sql` ampliam contratos do filho. `db/analytics/003_child_alerts.sql`, `004_child_questions.sql`, `005_child_question_versions_and_conditions.sql` são compartilhados com o filho. Não remover schema `captacao`, permissões `captacao.*`/`questionnaire.*`, nem endpoints de perguntas como consequência da remoção do módulo legado.

## Gestão de Pessoas e Convites: preservação independente

Abas internas efetivas: Contas, Convidar Usuário/convites, Solicitações, Equipes, Grupos, Minha Conta & Segurança. O componente não recebe sessão/capabilities, apenas timezone; hoje renderiza ações com base em estado local e deixa o servidor negar acessos. Ao desacoplar, fornecer capacidades verificadas para controles por operação e manter negação do backend.

| Função | Endpoints usados no componente | Autorização/integração relevante |
| --- | --- | --- |
| Contas, busca/filtro, sessões de terceiros | GET `/api/identity/accounts`; GET/DELETE `/api/identity/accounts/:id/sessions` | GET account.read; revogação account.sessions.revoke; validar método existente sem criar bypass |
| Convites e reenvio/revogação | GET/POST `/api/identity/invitations`; POST `/:id/resend`, `/:id/revoke` | `issueInvitation`/`identity.invitation_list`/`identity.invitation_operation`; invitation.create/resend/revoke e concessões delegáveis no banco |
| Solicitações/ativação/complementos | GET `/api/identity/registrations`; POST `/:id/review`, `/:id/complements` | `account.read`/`account.review`; regras de identidade, revisão e rastreabilidade existentes |
| Equipes e contexto da empresa | GET/POST `/api/identity/teams`; GET `/api/startups` | `team.manage`; `startup.read`; acesso auxiliar pode ser negado sem bloquear leitura permitida de contas |
| Grupos e catálogo de permissões | GET `/api/identity/permission-groups`; catálogo local `PERMISSION_CATALOG` e perfis de convite | `account.read` na consulta; concessões reais nunca derivadas apenas do catálogo local |
| Recuperação/MFA de terceiros | POST `/api/identity/accounts/:id/recovery`, `/:id/mfa-reset` | `account.recovery.request`; ações sensíveis, preservação de auditoria e verificações |
| Minha conta/sessões/senha | GET `/api/identity/me`, `/me/sessions`; POST `/me/sessions/revoke-others`, `/me/password` | Identidade própria, autenticação principal e sessão legítima; não confundir com seletor de contas locais |
| MFA próprio | POST `/api/auth/mfa/setup`, `/api/auth/mfa/verify` | Verificação TOTP existente; preservar fluxo de segurança |

Dados: `identity.principal`, `account_state`, `assignment`, `membership`, `team`, `team_member`, `session_security`, convites/registros e funções do conjunto de migrações de identidade. `db/014_identity.sql` possui papéis técnicos SUPERADMIN, ADMIN_DELEGADO, ANALISTA, GESTOR_STARTUP, COLABORADOR; isso não autoriza criar perfis de produto novos. Apresentar os quatro perfis institucionais requer mapear os papéis técnicos vigentes, não renomear enumerações no banco. Envio de convite usa integração de acesso/delivery e fila de comunicação; preservar os serviços de e-mail compartilhados.

## Tempo real, banco, Go e observabilidade

- App Global: um EventSource `/api/analytics/stream` recebe `snapshot` e `heartbeat`, conserva cursor e fecha na limpeza; heartbeat servidor a cada 5s. Um WebSocket `/api/analytics/ws` recebe connected/analytics_event/incident_updated/operational_note; cliente pinga em 20s, reconecta 1..5s e fecha timers/socket no dispose. Feed limitado a 20 entradas. Controles enviam operational_note/ack_incident. Detector stale 16s, verificado a cada 4s.
- Escopo atual incorreto: os efeitos só verificam autenticação/superadmin, não o hub ativo. Portanto navegar para Filho/Pessoas/Admin continua mantendo SSE/WS/SDK de Global, fetch de definições/visões e possível stream de protótipo. Extrair a propriedade dessas conexões para o módulo Global, cancelando ao sair; não criar um provider Global que reintroduza o problema.
- Filho React: `adtis:child-diagnostic-saved` com validação de origem atualiza dados/alertas; polling de presença a cada 10s somente em ao_vivo, com clearInterval. Fetches atuais não usam AbortSignal e podem concluir após troca de contexto. DOM nativo também faz refresh 10s, mas usa geração/`isCurrent`, visibilidade e trava contra concorrência. Preservar mecanismo real existente; não alegar que Filho usa SSE diretamente.
- People não possui SSE/WS nem polling próprio: fetch inicial e refresh após ações. Manter essa condição até existir necessidade comprovada.
- Shell `frontend/src/integrations/live.js` usa domínio `/api/events/stream` separado de analytics, e já está modificado localmente. Preservar deduplicação por conexão e segurança; não abrir um stream novo por cada card.
- `PgAnalyticsBridge` hidrata eventos/auditoria, escuta `adtis_analytics_events`, deduplica por event_id, reconecta e atualiza rollups em 60s. Migrações analytics 001/002 guardam events/audit_logs/rollups. O modo memory_fallback existe: expor modo real, não afirmar persistência se indisponível.
- Triggers de `child_alerts` e `child_questions` usam o mesmo canal, mas payload é `kind:child_alert|child_question`, sem event_id. O listener `PgAnalyticsBridge.onNotification` retorna quando não há event_id; logo esses triggers por si só não comprovam atualização visual desses hubs. Não declarar preservação de live updates entre instâncias sem teste específico.
- `analyticsHandler.ts` é o proprietário único de Store, bridge, RedisStreamsAdapter, ChildAlerts/QuestionsService, scheduler, DomainRealtimeStream e WS hub; essas instâncias não devem ser recriadas por dashboard. `server/analytics/bundle.mjs` é artefato gerado, não alvo principal de edição.
- Go: `server/analytics/goEngineClient.mjs` assina chamadas internas com HMAC v2, contexto/capacidades/ator/requisição; `services/analytics-go` tem ingestão/workers, RingStore/PostgresStore, SSE, métricas e observabilidade. `GET /v1/health` e `/v1/ready` são distintos; readiness checa PostgreSQL quando exigido. `GET /v1/metrics`, Prometheus, ingestão e demais recursos internos permanecem no serviço; browser usa endpoints Node autorizados, como `/api/analytics/go-runtime`. Não expor segredo HMAC nem conexão de banco no frontend.
- OTel Node: `telemetry.ts` preserva W3C traceparent, ring buffer local 200 spans e export OTLP HTTP `/v1/traces` quando configurado. Go tem `internal/observability/otel.go`. Modularização de navegação não deve desligar gravação de spans ou ingestão backend.
- `formatTimestamp` já usa America/Fortaleza por padrão e aceita UTC. DOM filho usa Intl sem timeZone explícito e pode exibir timezone do navegador; usar o formatador institucional no componente migrado. Persistência continua ISO UTC/timestamptz.
- `apiClient.ts` combina cookies de mesma origem com slot sessionStorage `adtis-account-tab-v1`, header X-ADTIS-Account e query account para SSE/WS/download. Remover seletor de contas não permite apagar esse transporte antes de migrar/revalidar autenticação: uma sessão corrente pode depender do slot. Nunca incorporar segredo de cookie/token a novo registry.

## Falhas e riscos confirmados na leitura

1. **Filtro de período do Filho sem efeito**: React envia `periodo=24h|7d|30d`; `server/child-analytics-api.mjs` só lê `inicio`/`fim`, e usa sete dias por padrão. Corrigir adapter do frontend para o contrato real; não duplicar endpoint. Testar limites de 31 dias e timezone -03 do servidor.
2. **Perda funcional na migração simplista do Filho**: React não substitui filtros avançados, paginação e editor completo de oportunidade presentes no DOM. Incluir todos dentro do mesmo destino, com reautenticação, concorrência otimista e audit trail existentes.
3. **Métricas sintéticas rotuladas reais**: `sdk/adtisAnalytics.ts` envia origem real_telemetry/production com geografia fixa CE/Fortaleza; init usa INP 45 e CLS .01, aproxima/faz fallback LCP 420; trackPage usa `performance.now() % 450` como LCP, INP 38 e CLS .01. Remover esses valores fabricados da telemetria operacional e medir com APIs de performance próprias ou omitir a métrica (sem medição). Isso é requisito de integridade do dado, não autorização para alterar cálculo DISEC aprovado.
4. **SDK sem dispose**: singleton init adiciona error/beforeunload e heartbeat mas não fornece cleanup; separar runtime de captura compartilhada da experiência de analytics e implementar lifecycle explícito, sem perder instrumentação legítima.
5. **Custo de segurança a cada cursor**: UnifiedDashboard16 busca `/api/analytics/security` sempre que snapshot.cursor muda. Deduplicar/cancelar por capacidade/aba pertinente sem perder atualização necessária; medir antes de afirmar ganho.
6. **Ações/erros pouco visíveis**: vários fetches de perguntas/alertas/People tratam falha silenciosamente. Preservar permissões e apresentar falhas/negações/estado vazio verdadeiros na migração.
7. **Laboratório**: selecionar lab roda POST de simulação automaticamente e atualiza conforme dependências, com defaults de demonstração. Isolar como cenário de simulação, preservar auditoria, não apresentar como resultado empresarial real nem alterar cálculo/publicação oficial.

## Arquitetura modular proposta para implementação seguinte

Manter a aplicação React existente e o shell institucional. Não criar outra aplicação paralela, novo modelo de autenticação ou tabela por dashboard.

| Arquivo/diretório proposto | Responsabilidade/contrato |
| --- | --- |
| `shared/dashboard-modules.mjs` (ou extensão alinhada ao build existente) | Registry puro e serializável com id, título, hash, categoria, capability e módulo; nenhum import estático de componentes/gráficos; manter protected ids/hashes intactos |
| `web-analytics/src/modules/global-analytics/GlobalAnalyticsPage.tsx` | Entrada lazy única de Global; recebe sessão autorizada; owns filtros, widget preferences, snapshot, streams e callbacks; mantém os 16 blocos `UnifiedDashboard16` e realtime panel |
| `.../global-analytics/useAnalyticsRuntime.ts` | Fetch inicial/refresh, SSE/WS únicos, cursor, stale, pause, reconexão e dispose; zero montagem quando outro módulo é ativo |
| `.../global-analytics/analytics-service.ts` | Reutiliza analyticsFetch; tipa contratos existentes, aborta requests e não inicia timers no import |
| `web-analytics/src/modules/enterprise-diagnostics/EnterpriseDiagnosticsPage.tsx` | Único destino Diagnóstico Empresarial; inicialmente envolve ChildDiagnosticHub e incorpora a analítica/encaminhamento nativos em seções internas; recebe sessão/capabilities e timezone institucional |
| `.../enterprise-diagnostics/child-service.ts` | API única `/api/filho/*` + child-alerts/questions; tradutor de período real, filtros/cursor; não replica SQL nem regras de decisão |
| `.../enterprise-diagnostics/components/` | Seções coesas de Resumo, Recebidos/Detalhe, Encaminhamento, Alertas/Monitoramento, Perguntas/Versões, Formulário e Laboratório; históricos mantidos dentro do módulo |
| `web-analytics/src/modules/people-invitations/PeopleInvitationsPage.tsx` | Entrada lazy única do hub People, independente de Gestão de Pessoas aprovada; sessão/capacidades por ação, timezone, erro/carregamento/empty |
| `.../people-invitations/identity-service.ts` | Reutiliza serviços HTTP de identidade; nenhuma cópia de políticas/concessões do banco |
| `web-analytics/src/App.tsx` | Autenticação/seleção de rota/erro/Suspense; sem estado de snapshots, charts ou streams de Global; sem quatro abas agrupadoras |

A extração pode ser incremental: mover primeiro a propriedade de estado/efeitos sem reescrever a renderização UnifiedDashboard16; depois dividir blocos em componentes internos quando facilitar manutenção. Um objeto de imports dinâmicos explícitos evita carregar Admin/Global por referência ao registry. `NativeAdminAreas.tsx` tem import estático de ChildDiagnosticHub: removê-lo após unificação evita carregar ECharts do Filho em áreas administrativas independentes. `EChartPanel` usa runtime ECharts modular já existente (`echartsRuntime.ts`), preservar import type e divisão de chunks.

Rotas diretas devem recusar usuário sem capacidade antes de importar o módulo e antes de fetches. Logout/expiração/troca de contexto deve abortar requests, fechar streams e limpar estado sensível anterior. Não renderizar fallback de “exclusivo Super Administrador” para um módulo que admite `captacao.read` ou `account.read`; a mensagem precisa corresponder à política real.

## Verificação necessária, ainda não executada

- Inventário automatizável: exatamente 16 widget ids sec_01..sec_16 dentro de um só Global; exatamente um módulo empresarial e um People/Convites; sem sidebar Sistema Filho/Analítica adicional.
- Integração por endpoint existente: filtros início/fim e avançados, cursor de diagnósticos, export CSV auditado, detalhe/respostas, encaminhamento completo com revision/reautenticação, conversão idempotente, alertas, versões de perguntas, convites/registro/MFA e negações por ação.
- Lifecycle no navegador: trocar entre módulos e contar SSE/WS/timers/requests; sair de Global deve liberar suas conexões; Filho ao_vivo deve manter somente o polling autorizado e encerrar ao sair; logout remove dados anteriores.
- Segurança: usuários com captacao.read/account.read sem superadmin; escopo por empresa; negativas de escrita; URL direta; slot de sessão após remover UI de contas locais; dados privados nunca na URL/registry.
- Origem de dado: ausência de geografia/Web Vitals fabricadas, simulações visivelmente separadas, BI reservado; falta de observação nunca significa serviço saudável.
- Regressão: usar baseline atual do usuário para seis dashboards protegidos (inclusive arquivos localmente alterados), ignorando apenas mudança esperada da sidebar. Não editar seus componentes, estilos, regras ou rotas.
- Testes existentes a revisar conforme alteração: `tests/v4-panel-and-analytics.test.mjs`, `analytics-ws-telemetry.test.mjs`, `analytics-postgres-realtime.test.mjs`, `analytics-persistence-required.test.mjs`, `analytics-rollups-redis.test.mjs`, testes `child-*`, testes de autorização e navegação. Medir build e bundles antes/depois, sem inventar benchmark.
