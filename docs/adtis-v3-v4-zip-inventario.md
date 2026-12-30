# Inventário e Matriz de Incorporação — `adtis-sistema.zip` × ADTIS V3/V4

## 1. Matriz de Funcionalidades (ZIP → Estado Atual → Destino Unificado)

| # | Funcionalidade do ZIP (`adtis-filho` / `adtis-pai`) | Implementação já existente no repositório | Implementação / Integração adicionada | Estado final |
|---|---|---|---|---|
| 1 | Formulário de diagnóstico público (5 etapas + telefone/WhatsApp) | `server/child-api.mjs`, `server/child-payload.mjs`, `db/063_child_integration.sql` | Preservado contrato `/v1/` autenticado por HMAC + anti-replay | **Integrado** |
| 2 | Catálogo de perguntas versionado | `captacao.child_form` (`PUT /v1/` -> `handleChild` / `receive_child_packet`) | Exibido no detalhe do diagnóstico (`ChildDiagnosticHub.tsx`) | **Integrado** |
| 3 | Cálculo de pontuação e resultado externo | `captacao.child_diagnostic.resultado` e `captacao.seed_child_opportunity` (`db/065`) | Exibido e separado dos cálculos DISEC oficiais | **Integrado** |
| 4 | Salvamento de progresso por etapa e rascunho local | `revision` crescente + `captacao.child_diagnostic_revision` | Preservado no protocolo Pai–Filho V2 | **Preservado** |
| 5 | Link de retomada entre aparelhos | Token protegido no repositório (sem `?r=TOKEN` exposto no servidor) | Não regredido para padrão inseguro do ZIP | **Preservado (seguro)** |
| 6 | Eventos de interação, presença e sessão | `captacao.child_visitor`, `captacao.child_session`, `captacao.child_signal` | Sincronizado também com `analytics.events` + SSE/WS | **Integrado** |
| 7 | Fila e retentativas de entrega | Outbox do Filho (`child_delivery` / `child_attempt` em `db/063`) | Preservado | **Preservado** |
| 8 | Exportação e exclusão LGPD | `captacao.export_child_subject` (`db/079`) + `child_deleted_person`/`visitor` | Preservado via `server/app.mjs` | **Preservado** |
| 9 | Dashboard próprio do Pai (`/api/dash/resumo`) | `GET /api/filho/analitica` + `captacao.child_analytics` (`db/064`) | Incorporado como aba horizontal em `ChildDiagnosticHub.tsx` (sem sistema Pai paralelo) | **Integrado** |
| 10 | Sessões recentes e Ao Vivo (online últimos 15s) | `GET /api/filho/analitica?formato=ao-vivo` + `captacao.child_live` | Aba **Ao Vivo** em `ChildDiagnosticHub.tsx` com atualização a cada 10s | **Integrado** |
| 11 | Funil de preenchimento e abandono por etapa | `captacao.child_analytics.funil` e `taxa_desistencia` | Exibido na aba **Resumo & Funil** em `ChildDiagnosticHub.tsx` | **Integrado** |
| 12 | Tempo médio/mediano por etapa e perguntas com trava | `captacao.child_analytics.perguntas` (`trava`, `em_branco_pct`, `media`) | Tabela de perguntas com gargalo em `ChildDiagnosticHub.tsx` | **Integrado** |
| 13 | Picos de acesso, origens e dispositivos | `captacao.child_analytics` (`picos`, `origens`) + `web-analytics` | Exibido em `ChildDiagnosticHub.tsx` + `UnifiedDashboard16` | **Integrado** |
| 14 | Linha do tempo de pessoas e detalhe do diagnóstico | `GET /api/filho/diagnosticos/:instance/:person` (`captacao.child_diagnostic_detail`) | Drawer/painel de detalhe com catálogo, sessões e contatos | **Integrado** |
| 15 | Triagem de oportunidades e vínculo com empresa | `GET/POST /api/filho/oportunidades/:instance/:person` (`db/065`, `Idempotency-Key`) | Formulário real de triagem com justificativa, etapa e revisão em `ChildDiagnosticHub.tsx` | **Integrado** |
| 16 | Alertas de diagnóstico concluído | `alerta_conclusao` em `adtis-pai/server.py` (ausente como fila gerenciável) | `analytics.child_alerts` (`DIAGNOSTICO_CONCLUIDO`), `ChildAlertsService` + UI | **Implementado e testado** |
| 17 | Alertas de solicitação de contato | `alerta_contato` em `adtis-pai/server.py` (apenas contador em `db/064`) | `analytics.child_alerts` (`SOLICITACAO_CONTATO`), leitura, responsável e resolução | **Implementado e testado** |
| 18 | Alertas de desistência/abandono | `abandono` detectado no dash do Pai | `analytics.child_alerts` (`ABANDONO_DETECTADO`) com deduplicação | **Implementado e testado** |
| 19 | Gestão de alertas (lido, responsável, histórico, sem duplicidade) | Inexistente no Pai V3 | `GET/POST /api/analytics/child-alerts`, `/:id/read`, `/:id/status`, auditoria + WS push | **Implementado e testado** |
| 20 | Exportação CSV analítica | `GET /api/filho/analitica?formato=csv` | Botão de download CSV autenticado em `ChildDiagnosticHub.tsx` | **Integrado** |

## 2. Controles de Segurança do ZIP Explicitamente Rejeitados
Em observância estrita à Seção 64.3:
- **Não adotada** identificação automática apenas por e-mail/telefone sem verificação de posse.
- **Não adotados** tokens de retomada (`?r=TOKEN`) ou chaves de dashboard (`?token=...`) em parâmetros de URL.
- **Não adotado** CORS aberto (`Access-Control-Allow-Origin: *`).
- **Não adotado** HMAC antigo apenas com timestamp + corpo sem proteção contra replay e idempotência.
- **Não mantido** o banco SQLite independente do Pai do ZIP; toda persistência permanece em PostgreSQL com `FORCE ROW LEVEL SECURITY` e papéis com privilégio mínimo (`app_api` / `app_migrator`).
