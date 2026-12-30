# ADTIS V4 — PROMPT MESTRE E ESPECIFICAÇÃO FUNCIONAL DO WEB ANALYTICS
**Versão:** 1.0 — 30/11/2026  
**Estado:** Planejamento; nada neste documento significa que a funcionalidade já foi implementada.  
**Prioridade:** 1) Tráfego e visitantes; 2) Analytics de produto; 3) Saúde e desempenho; 4) Inteligência empresarial em fase posterior.

## 1. Missão e regras inegociáveis
Criar o ADTIS V4 em um **novo repositório GitHub**, sem modificar o repositório V3 `LauanSilvaMr/AnaliseEmpresa`. Desenvolver uma Central Global de Web Analytics, altamente visual, responsiva, personalizável, atualizada em tempo real ou quase real, acessível **exclusivamente ao Super Administrador** nesta fase. Integrar ADTIS Principal, Sistema Filho de Formulários e Portal Empresa. Não implementar IA nesta fase. Não usar dados fictícios em produção nem apresentar protótipos como métricas reais. Não implantar em produção sem aprovação explícita.

O produto é **online-first**, com frontend web/PWA instalável. Não prever sincronização offline. A arquitetura escolhida é de **microsserviços desde o início**, com fronteiras claras e quantidade moderada de serviços.

## 2. Identidade visual e experiência
- Estilo institucional clássico, **provisoriamente verde e branco**, sem gradientes; cartões brancos, bordas finas, gráficos claros, alta densidade de dados com legibilidade.
- Paleta: verde principal `#14574B`; escuro `#0E3A34`; médio `#2F9B83`; menta `#8FDCC6`; fundo `#F1F5F3`; texto escuro `#0D2925`; bordas `#E1EAE6`.
- Fonte: Plus Jakarta Sans. Layout responsivo para desktop, notebook e celular; acessibilidade por teclado, contraste, foco, rótulos e alternativas textuais para gráficos.
- Menu lateral por áreas; barra superior com filtros globais, sistema selecionado, período, status da conexão, última atualização e controle pausar/retomar.
- Gráficos com drill-down, zoom temporal, tooltips, comparação de períodos, tabela de dados subjacente e estados de vazio, erro e atraso.
- Layout personalizável: adicionar/remover/mover/redimensionar widgets, salvar visões nomeadas, restaurar padrão e preservar preferências por usuário.
- Usar dados de exemplo **apenas em protótipos claramente rotulados**.

## 3. Perfis e segurança
Quatro perfis: **Super Administrador (exatamente uma conta ativa desse perfil)**, Administrador, Analista Geral e Usuário Empresa/Startup. Analytics Global inicialmente restrito ao Super Administrador. Autorizações devem ser verificadas **no backend** em todas as APIs, canais ao vivo, consultas, exportações e operações. Auditar ações críticas. Planejar recuperação segura da conta única sem criar outro Super Administrador indevidamente. Segregar dados de empresas e proteger sessões. Usar autenticação forte, MFA para Super Admin, tokens curtos e revogação.

## 4. Sistemas monitorados
1. **ADTIS Principal:** gestão de empresas, ranking, DISEC, TRL, acompanhamento, administração e sessões.
2. **Sistema Filho:** formulários, progresso, envios, cálculos e integração com perfis empresariais.
3. **Portal Empresa:** autenticação, sessões, navegação, acesso a resultados liberados e atividades.

Usar identificadores consistentes de sistema, serviço, ambiente, sessão, usuário autenticado (quando autorizado), empresa e `trace_id`/`correlation_id`. Não inferir identidades de visitantes anônimos.

## 5. Linguagens, frameworks e serviços propostos
| Camada | Tecnologia | Papel |
|---|---|---|
| Linguagem principal | **TypeScript** | Frontend, APIs, SDK de eventos, workers |
| Frontend | **React + Next.js** | Dashboards, navegação, renderização |
| Estilos | **CSS + Tailwind CSS** | Tema institucional, responsividade |
| Backend | **Node.js + NestJS** | Microsserviços, autenticação, APIs |
| Persistência | **PostgreSQL** | Dados operacionais, eventos persistidos/agregados, relatórios |
| Acesso ao banco | **Prisma** | Modelos, migrações e consultas; SQL otimizado onde necessário |
| Cache/presença | **Redis** | Presença online, cache e estado efêmero |
| Filas | **BullMQ + Redis** | Ingestão assíncrona e processamento de trabalhos |
| Atualizações ao vivo | **SSE** preferencialmente para streaming unidirecional; **WebSocket** quando bidirecionalidade justificar | Entrega de deltas aos painéis |
| Instrumentação | **OpenTelemetry** | Traces, métricas e correlação |
| Métricas técnicas | **Prometheus** | Séries temporais e alertas via componentes adequados |
| Logs | **Grafana Loki** | Armazenamento e consulta de logs centralizados |
| Gráficos | **Apache ECharts** | Séries temporais, mapas, funis e visualizações |
| App instalável | **PWA** | Instalação web, sem exigência de uso offline |
| Empacotamento | **Docker** | Ambientes reprodutíveis |
| Automação | **CI/CD com aprovação de produção** | Testes, builds e implantação controlada |
| Linguagem complementar | **Python somente se necessário** | Processamento especializado ou integração legado |
| Não prioritário | **Rust** | Não é necessário nesta fase |

**Nota:** tecnologia e topologia são recomendações iniciais, sujeitas a testes de custo, capacidade e segurança. Redis/BullMQ não substitui automaticamente um barramento durável em escala; avaliar Kafka/NATS ou solução gerenciada apenas se os requisitos medidos exigirem. Prometheus/Loki requerem políticas de retenção e infraestrutura própria ou serviço gerenciado. Separar dados transacionais e cargas analíticas conforme o crescimento.

## 6. Arquitetura lógica de tempo real
Fluxo: **interfaces e serviços → SDK/coletores → API de ingestão autenticada e validada → fila/processamento → agregações e armazenamento → serviço de consultas/streaming → dashboard**.

Serviços iniciais sugeridos:
- **Identity & Access:** identidade, sessões, RBAC e MFA.
- **Analytics Ingestion:** contratos, validação, limites, normalização, deduplicação e recebimento de eventos.
- **Analytics Processing:** filas, agregações, contadores, funis e retenção.
- **Analytics Query & Realtime:** consultas históricas, autorização, SSE/WebSocket, snapshots e deltas.
- **Observability & Incident:** métricas, logs, traces, incidentes e alertas.
- **Reporting & Notifications:** exportações, geração de relatórios e e-mails.
Serviços dos três sistemas de negócio integram-se via contratos versionados; não é necessário reescrever o legado para provar o pipeline.

Requisitos:
- Eventos de navegação e produto transmitidos assim que recebidos e validados, sem prometer latência zero.
- Indicadores técnicos coletados por intervalo configurável; valores iniciais indicativos: APIs 1–5 s onde viável; CPU/RAM/banco/filas 5–15 s; ajustar por custo e capacidade.
- Presença baseada em heartbeat + TTL, distinguindo sessão aberta de usuário efetivamente ativo.
- Atualizações incrementais e snapshots iniciais; reconexão com cursor/offset quando suportado, fallback por nova consulta, deduplicação e ordem por tempo de evento/recebimento.
- Backpressure, batching, rate limiting, limites por origem, retries com backoff, dead-letter queue, idempotência e monitoração do atraso de ingestão.
- Carimbo de data UTC, sincronização de relógios, fuso configurável na UI (America/Fortaleza como opção), horário da última atualização e aviso de dados obsoletos.
- Não executar varredura completa do PostgreSQL a cada segundo; usar agregações, índices, cache e consultas paginadas.
- Testar perda de conexão, reinício de serviço, falhas parciais, eventos atrasados, duplicados e alto volume.

## 7. Catálogo inicial de eventos
Envelope mínimo: `event_id`, `event_name`, `schema_version`, `occurred_at`, `received_at`, `system`, `service`, `environment`, `session_id` pseudônimo, `user_id` quando autorizado, `company_id` quando pertinente, `page_id`/rota normalizada, `trace_id`, `properties` em lista permitida.

Famílias:
- `page_view`, `page_exit`, `session_start`, `session_heartbeat`, `session_end`, `user_login`, `user_logout`.
- `navigation_click`, `button_click`, `filter_apply`, `dashboard_open`, `feature_use`, `scroll_depth`, `ui_error`.
- `form_view`, `form_start`, `form_step_enter`, `form_step_complete`, `form_abandon_estimated`, `form_submit`, `maturity_calculation_complete`, `maturity_calculation_failed`.
- `api_request_summary`, `http_error`, `js_exception`, `service_health_change`, `worker_job_state`, `integration_failure`, `incident_created`, `incident_acknowledged`.
- `admin_action`, `permission_change`, `export_requested`, `export_completed`, `service_restart_requested`, `service_restart_result`.

**Privacidade:** não capturar valores digitados, senhas, tokens, respostas sensíveis, conteúdo de documentos, corpos completos de requisições, URLs com segredos ou dados pessoais desnecessários. Sanitizar propriedades por esquema allowlist; considerar consentimento/base legal, transparência, retenção e direitos LGPD. Heatmaps somente agregados e quando juridicamente cabíveis.

## 8. Dashboard 01 — Visão Global
Indicadores: usuários online, visitantes únicos estimados, visualizações de página, sessões, eventos/minuto, formulários iniciados/concluídos, erros críticos, disponibilidade dos serviços, requisições/minuto e incidentes abertos. Gráfico principal de tráfego temporal, mapa de acessos, origens, principais páginas, mini-funil, saúde por serviço, sessões recentes e linha do tempo. Filtros globais por período, sistema, ambiente, tipo de usuário, dispositivo e localização aproximada. Drill-down para telas especializadas.

## 9. Dashboard 02 — Tráfego e visitantes (PRIORIDADE 1)
- Pageviews totais e por rota; páginas únicas; visitantes únicos **estimados**, novos/recorrentes, autenticados/anônimos.
- Sessões iniciadas, ativas, encerradas; usuários ativos; tempo de sessão, tempo de engajamento, páginas/sessão.
- Páginas de entrada/saída, taxa de saída por página, abandono e horários de pico; períodos minuto/hora/dia/semana/mês.
- Aquisição: direto, busca orgânica, referência, campanhas/UTM, origem interna/externa quando mensurável.
- Dispositivos: desktop/mobile/tablet, SO, navegador, versão, viewport; comparação por segmento.
- Rankings de páginas mais e menos acessadas, tendências, variações absolutas/percentuais e comparações históricas.
- Séries temporais ao vivo, tabelas com ordenação, filtros e exportação.
- Definir fórmulas documentadas para cada métrica; respeitar bloqueadores de rastreamento e limitações de identidade.

## 10. Dashboard 03 — Sessões ao vivo
Lista de sessões ativas com identificador pseudônimo, sistema, rota atual, duração aproximada, última atividade, páginas anteriores, origem, dispositivo e localização aproximada. Mostrar usuário autenticado somente quando permitido. Timeline clicável de navegação e interações **sem gravar conteúdo sensível**. Filtros, busca, pausa/retomada, ordenação e aviso de atraso. Não oferecer vigilância invasiva nem gravação indiscriminada de tela.

## 11. Dashboard 04 — Geolocalização
Mapa mundial e mapa do Brasil por estado/cidade quando houver confiança suficiente; heatmap geográfico, densidade, sessões online, volume histórico e comparações por região. IP geolocation é aproximada, pode estar incorreta e não deve ser apresentada como GPS. Agregar ou suprimir células pequenas para reduzir risco de reidentificação.

## 12. Dashboard 05 — Analytics de produto (PRIORIDADE 2)
- Dashboards mais acessados; frequência de uso de funcionalidades, menus, botões e filtros.
- Ações por perfil, sistema, página, versão, dispositivo e período.
- Recursos pouco utilizados; descoberta versus uso; tendências de adoção.
- Fluxos e caminhos de navegação, transições, telas de saída e eventos em sequência.
- Cliques repetidos, falhas de interação e sinais heurísticos de elementos não responsivos; não afirmar defeito sem evidência.
- Métricas de usuários ativos diários/semanais/mensais, frequência e retorno.
- Comparações entre grupos e versões de interface.

## 13. Dashboard 06 — Funis, jornadas e retenção
Funis configuráveis: visita → abertura → início → avanço → conclusão → resultado calculado → perfil empresarial criado/vinculado → acesso ao portal. Distinguir caminhos manuais de onboarding e empresas únicas versus sessões. Mostrar conversão por etapa, tempo mediano, abandono estimado, coortes e retenção D1/D7/D30, conforme instrumentação. Permitir segmentação por sistema, perfil, dispositivo, período e origem. Documentar denominadores, janelas e eventos faltantes.

## 14. Dashboard 07 — Experiência do usuário
Heatmaps agregados de clique e rolagem, mapas de atenção por página/dispositivo, desempenho percebido, erros JS, navegação interrompida, cliques repetidos, erros de formulário e fricções. Medir Web Vitals quando viável (LCP, INP, CLS) e tempos de carregamento de dashboards. Não registrar texto digitado ou reproduzir sessões com conteúdo sensível; exigir revisão LGPD antes de ativar funcionalidades de rastreamento intensivo.

## 15. Dashboard 08 — Saúde de APIs e serviços (PRIORIDADE 3)
Status por microsserviço, uptime e histórico de incidentes; latências p50/p95/p99; taxa de requisições, HTTP 2xx/3xx/4xx/5xx, erros, timeouts, dependências, traces e degradação. Tabelas de endpoints mais lentos e mais falhos. Alertas por limiares e anomalias determinísticas, sem IA. Mostrar estado de monitoramento e métricas ausentes.

## 16. Dashboard 09 — Infraestrutura e dados
CPU, RAM, disco, I/O, rede, contêineres e recursos por serviço. PostgreSQL: conexões, saturação, consultas lentas, locks, armazenamento, crescimento e indicadores de saúde; não expor SQL com dados sensíveis. Redis: memória, evictions, latência e conexões. BullMQ/workers: tamanho das filas, jobs pendentes/ativos/concluídos/falhos, retries, DLQ, atraso e throughput. Integrações externas: disponibilidade, latência e falhas. Custos de provedores apenas se dados confiáveis estiverem disponíveis.

## 17. Dashboard 10 — Erros e incidentes
Falhas JavaScript, erros HTTP, formulários que falham, erros de cálculo, indisponibilidade e incidentes por severidade, sistema, versão e período. Agrupamento por assinatura de erro, primeira/última ocorrência, usuários/sessões afetados quando permitido, tendência e links para traces/logs. Estado de incidente: novo, reconhecido, investigando, resolvido; responsáveis e histórico de decisões.

## 18. Dashboard 11 — Central Global de Logs e Auditoria
Timeline ao vivo unificada dos três sistemas, com horário, sistema, serviço, ambiente, gravidade, evento, usuário quando permitido, resultado, `trace_id` e detalhes sanitizados. Busca por período, usuário, empresa, tipo, serviço e correlação. Pausar interface sem interromper ingestão, retomar e investigar eventos. Exportações controladas e auditadas. Logs de autenticação, administração, segurança, APIs, workers, infraestrutura e formulários. Retenção diferenciada, proteção contra adulteração e acesso mínimo necessário.

## 19. Dashboard 12 — Segurança
Tentativas de login malsucedidas, acessos negados, mudanças de papéis, exportações sensíveis, alterações administrativas, padrões suspeitos, incidentes de segurança e sessões revogadas. Notificações e correlação com auditoria. Evitar exposição de IPs completos e dados pessoais quando não necessários.

## 20. Dashboard 13 — Central de Operações
Consultar saúde, logs e diagnósticos; reconhecer incidentes; acionar testes de conectividade; reiniciar microsserviços **somente** via operações pré-definidas e suportadas, com autorização, confirmação adicional, trilha de auditoria e controles contra execução concorrente. Sem shell arbitrário no navegador, sem remediação automática nesta fase. Alertas por e-mail com gravidade, deduplicação, silenciamento controlado e anti-spam.

## 21. Dashboard 14 — Relatórios e histórico
Relatórios completos e filtrados em **PDF, XLSX e CSV**: tráfego, produto, sessões, saúde, incidentes, logs e auditoria. PDF visual com gráficos; XLSX estruturado; CSV tabular. Comparação de períodos, evolução absoluta e percentual, relatórios agendados e envio por e-mail após configuração. Registrar autor, escopo, horário, filtros e destinatários de exportações. Limites de tamanho, paginação e processamento assíncrono para relatórios grandes.

## 22. Dashboard 15 — Personalização e configurações
Construtor visual de dashboards com grid arrastável, widgets redimensionáveis, visões salvas, favoritos, filtros persistidos e restauração do padrão. Configurar eventos instrumentados, períodos, alertas, retenção, limiares, taxas de amostragem e atualização. Configurações técnicas críticas separadas da visualização e protegidas por auditoria. A edição de **código-fonte** permanece no repositório/fluxo de desenvolvimento, não em um editor de código em produção.

## 23. Dashboard 16 — Inteligência empresarial (DEPOIS)
Reservar navegação e contratos para evolução das empresas, DISEC, distribuição por trilhas, progresso TRL, conclusão de planos, oportunidades geradas, documentos pendentes e resultados institucionais. **Não implementar agora**; priorizar as três frentes acima. Resultados DISEC só podem ser mostrados no Portal Empresa após cálculo e liberação administrativa, conforme regra de negócio.

## 24. Definições de métricas e qualidade dos dados
Documentar fórmula, fonte, granularidade, janela, atraso, exclusões e nível de confiança para cada KPI. Exemplos: visitantes únicos não equivalem a pessoas reais; sessões ativas dependem de heartbeat; abandono é inferido após janela de inatividade; taxas usam denominadores explícitos. Separar dados ao vivo, consolidados e estimados. Permitir auditoria de divergências, eventos duplicados e perda de coleta. Não ocultar indisponibilidade da telemetria.

## 25. Modelo de dados inicial
Entidades sugeridas: `analytics_event`, `analytics_session`, `analytics_pageview`, `analytics_aggregate_minute`, `analytics_aggregate_day`, `feature_usage_aggregate`, `funnel_definition`, `funnel_step`, `incident`, `incident_event`, `audit_log`, `dashboard_layout`, `dashboard_widget`, `alert_rule`, `alert_delivery`, `report_job`, `report_export_audit`, `service_registry`, `telemetry_source_status`. Definir chaves, índices, particionamento, TTL/retenção e relacionamentos antes das migrações. Considerar armazenamento de séries temporais e logs em sistemas apropriados, sem duplicação desnecessária no PostgreSQL.

## 26. Contratos e APIs
- `POST /analytics/events` para eventos validados, com autenticação de origem e proteção antiabuso.
- `GET /analytics/overview`, `/traffic`, `/sessions`, `/product`, `/funnels`, `/geo`, `/health` para consultas autorizadas e paginadas.
- `GET /analytics/stream` (SSE) ou gateway WebSocket autenticado, com snapshot, deltas, heartbeat e reconexão.
- `GET /analytics/logs`, `/incidents`, `/services` e rotas administrativas separadas.
- `POST /analytics/reports` cria trabalho assíncrono; `GET /analytics/reports/:id` consulta status; download com autorização.
- APIs de operação crítica separadas, com reautenticação quando necessário e auditoria.
Esses caminhos são **propostas**, não contratos definitivos.

## 27. Observabilidade do próprio Analytics
Monitorar atraso ponta a ponta do evento, volume de ingestão, taxa de rejeição, fila, DLQ, uso de Redis, tempo de agregação, custo por evento, latência de streaming, conexões ativas, reconexões, consultas lentas, uso de armazenamento e taxa de falhas de exportação. Ter healthchecks, readiness e métricas independentes para não depender apenas do dashboard quando ele estiver indisponível.

## 28. Requisitos não funcionais
Segurança por padrão; LGPD e minimização; criptografia em trânsito; segredo em gerenciador apropriado; isolamento por ambiente; disponibilidade com degradação controlada; acessibilidade; testes automatizados; paginação; rate limiting; custo monitorado; backups e restauração testada; políticas de retenção. Definir metas mensuráveis de latência, disponibilidade e carga após benchmarking, sem prometer tempo real absoluto.

## 29. Etapas de execução e aprovação
**Etapa A — Especificação:** diagrama de arquitetura, contratos versionados, inventário de eventos, matriz RBAC, política LGPD, wireframes e estimativa de custo. **Aguardar aprovação.**

**Etapa B — Fundação:** novo repositório, monorepo ou repositórios coordenados (justificar escolha), infraestrutura local, identidade, serviços mínimos, testes e CI.

**Etapa C — Tráfego ao vivo:** SDK, ingestão, sessões, presença, mapas aproximados, aquisição, gráficos e validação de métricas.

**Etapa D — Produto:** instrumentação de interações, funis, retenção, jornadas e UX.

**Etapa E — Saúde técnica:** métricas, traces, logs, banco, filas, incidentes, alertas e operações controladas.

**Etapa F — Personalização e relatórios:** construtor de layouts, comparação histórica, exportações e agendamentos.

**Etapa G — Homologação:** testes de carga, segurança, LGPD, acessibilidade, falhas de rede, reconexão, dados duplicados/atrasados, auditoria, backup/restore e custo. Produção apenas com autorização.

**Etapa posterior — Inteligência empresarial:** DISEC/TRL, trilhas, planos, oportunidades, documentos e resultados.

## 30. Critérios de aceite
1. Super Admin autenticado é o único perfil que consegue acessar APIs e streams globais; testes comprovam negação aos demais.
2. Evento válido de cada um dos três sistemas aparece no fluxo ao vivo e no histórico conforme a política de retenção.
3. Dashboards apresentam valores reais, fórmula/fonte e estado de atualização; dados ausentes não são preenchidos artificialmente.
4. Desconexão/reconexão não causa duplicação visível indevida; eventos atrasados são tratados.
5. Métricas de APIs, PostgreSQL, filas e workers são verificadas com fontes de telemetria.
6. Logs têm correlação, filtros e sanitização de segredos; operações críticas são auditadas.
7. Exportações PDF/XLSX/CSV correspondem aos filtros e respeitam permissões.
8. Layouts personalizados são persistidos e restauráveis.
9. Alertas por e-mail são testados com deduplicação e registro de entrega.
10. Testes de carga e segurança produzem evidências; nenhuma implantação ocorre sem autorização.

## 31. Instrução final ao agente de desenvolvimento
**Não comece a codificar imediatamente.** Primeiro produza: (1) arquitetura dos microsserviços; (2) estrutura do novo repositório; (3) contratos de eventos; (4) modelo de dados; (5) APIs e streaming; (6) protótipos das telas prioritárias; (7) matriz de permissões e plano LGPD; (8) plano de testes e capacidade; (9) estimativa de custo e infraestrutura; (10) riscos, dependências e decisões em aberto. Indique claramente o que está aprovado, proposto ou pendente. Solicite aprovação antes de implementar cada fase. Preserve integralmente o ADTIS V3.
