# Extração administrativa: implementação e evidências

Data: 2026-12-04. Referência funcional: `audit-admin.md` e cópia anterior em `.local/modularization-baseline/source`. Esta evidência descreve o código e testes locais com APIs interceptadas; não homologa provedores, banco ou operações de produção.

## Destinos e contratos preservados

As páginas ficam em `web-analytics/src/modules/admin`. `index.ts` publica exatamente 14 loaders dinâmicos; cada página mantém seus estados e operações. O host verifica a autorização antes da importação conforme o registro central. APIs e permissões no servidor continuam sendo a autoridade final; nenhum serviço de negócio, worker ou tabela foi duplicado.

| Destino / página | Rota hash | Fonte anterior | Recursos e operações transferidas |
|---|---|---|---|
| Auditoria / AuditSecurityPage | `#auditoria-seguranca` | Native AuditArea | GET `/api/audit-events`; eventos operacionais e de segurança, campos originais, usuário, origem, alvo, código e data. Filtros locais por usuário/evento/origem/período, detalhes sanitizados; lote limitado explicitamente a até 100+100 registros. Sem edição/exclusão arbitrária. |
| Saúde / OperationalHealthPage | `#diagnostico-saude` | Native HealthArea + standalone health | GET `/api/health`, `/api/environment/operations`, `/api/environment/database`, `/api/analytics/go-runtime`, `/api/communication/operations`; cada recurso distingue loading/erro/dados e aborta ao sair. |
| Instituição / InstitutionPage | `#gestao-institucional` | Native InstitutionArea | GET/POST `/api/v2/institution`; nome, e-mail, revisão; reautenticação/MFA, Idempotency-Key, senha limpa antes do await, recarga após salvar. UI de alteração exige `superadmin.manage`. |
| Aprovações / ApprovalsPage | `#aprovacoes` | Hub approvals | GET/POST `/api/analytics/approvals`, POST `/:requestId/decide`; três tipos de ação, recurso, justificativa; APPROVED/REJECTED apenas em PENDING. Segregação permanece no servidor. |
| Relatórios / OfficialReportsPage | `#relatorios-oficiais` | Native ReportsArea | GET `/api/v2/reports`, `/export`, `/xlsx`; filtros q/method/status/route/mode/since/until, histórico, três pilares, impressão/PDF. Empresa do Ranking preservada como `ids` em consulta/CSV/XLSX; mostrar todas mantém formulário. |
| Caixas / InstitutionalMailboxPage | `#caixas-institucionais` | Native MailboxArea + standalone mailbox | Lista com state/limit/cursor, detalhe, próxima página/início; START_REVIEW, REQUEST_COMPLEMENT, CANCEL_COMPLEMENT, FORWARD, RECORD_EXTERNAL_REPORT e CLOSE. Preserva responsáveis, histórico, campos públicos/internos, datas ISO UTC, revisão, reautenticação/MFA, idempotência. UI exige `account.review` para ações. Link `mailboxRequestId` seleciona detalhe validado por UUID. |
| Clientes / ClientPortalsPage | `#paineis-clientes` | Hub client_portals | GET/POST `/api/analytics/client-portals`, PUT/DELETE `/:id`; workbench para startups. Criar, editar/cancelar, publicar/pausar, excluir, abrir/copiar link; nove módulos, campos institucionais, acesso PUBLIC/PIN/AUTHENTICATED, PIN opcional, KPIs e avisos configuráveis. |
| E-mails / EmailDeliveryPage | `#emails-entregas` | Hub email_center | GET `/api/analytics/email/overview`; PUT `/settings`, `/templates/:key`; POST `/test-send` com previewOnly e `/retry-failed`. Seleção/draft de template, política, prévia em iframe sandbox, envio de teste, retry, logs, provedor/worker/recibos/diagnósticos preservados. |
| Lote / BulkImportPage | `#importacao-lote` | Hub bulk_import | POST `/api/startups/bulk-validate` e `/bulk-import`, `{rows}`, Idempotency-Key; pré-validação/importação e relatório por linha. CSV colado e arquivo UTF-8 até 1 MiB, até 50 registros, campos entre aspas; limite excedido falha sem truncar. Formulário inicia vazio para evitar importar o exemplo anterior por acidente. |
| Integrações / IntegrationsPage | `#apis-integracoes` | Native IntegrationsArea + standalone integrations | GET/POST `/api/environment/integrations`, POST `/api/registry/cnpj`, `/cep`, `/search`; ativar/pausar com revisão, reautenticação/MFA e idempotência; consulta por documento/CEP/query. Diagnóstico de entrega/provedor e período 7/30/90 de `/api/identity/registration-metrics?days=` preservados. Ações usam `superadmin.manage` e `registry.lookup`; cadastro exige também account.read. |
| Automação / AutomationPage | `#automacao` | Hub scheduler | GET `/api/analytics/jobs`, `/api/analytics/go-runtime`; POST `/jobs/run-all`, `/:key/run`; PATCH `/:key` enabled/interval_minutes. Frequências, executar um/todos, busy, histórico e métricas Go preservados. Único polling administrativo: 15s + contador 1s com limpeza. Ausência de Go não afirma saúde de outros serviços. |
| SLA / SlaBenchmarkPage | `#sla-benchmarking` | Hub sla_benchmark | GET `/api/analytics/sla-summary`; gargalos, dias/responsável, agregado setorial DISEC e Sistema Filho. Total é o lote limitado, sem alegar universo completo. Fonte e cálculos no servidor preservados. |
| Webhooks / WebhooksPage | `#webhooks` | Hub webhooks | GET/POST `/api/analytics/webhooks`, GET `/deliveries?limit=25`, POST `/:id/test`, PUT `/:id` active. Cadastro nome/URL/eventos, pausa/ativação, teste e entregas. Credencial integral retirada da mensagem de sucesso; somente a máscara fornecida pelo servidor aparece. |
| Inspeção / ApiInspectionPage | `#inspecao-tecnica` | Hub inspect | GET `/api/disec/methods`, `/api/environment/database`, `/api/environment/operations`, `/api/environment/integrations`, `/api/identity/registration-metrics`; loading/erro por recurso, atualização manual e JSON filtrado para credenciais. |

## Retirada dos agrupadores e compatibilidade

- `AdminGovernanceHub.tsx` e `NativeAdminAreas.tsx` foram removidos após transferir os 14 módulos. Nenhuma página nova importa os contêineres, ChildDiagnosticHub ou UnifiedDashboard16.
- `frontend/pages/administracao-avancada.html` contém apenas o redirecionamento de compatibilidade para o registro central. Não mantém navegação própria, renderer ou consultas.
- `frontend/src/admin/admin.js` mantém apenas `hasGlobal`, `reportCompany` e reexport de `prepareMethod`, sem acesso ao DOM/rede. `integrations.js`, `mailbox-requests.js` e `preview.js`, exclusivos da entrada antiga, foram retirados. `child-analytics.js`, editor/modelo de metodologia e seus helpers compartilhados permanecem.
- Datas visuais administrativas usam America/Fortaleza; payloads e persistência continuam ISO UTC.
- `useAdminFetch` preserva um AbortController por vida da página. O sinal também cobre leitura posterior de body e rejeita refresh iniciado por callback de mutação depois do unmount. `useResource` mantém cancelamento independente por recurso.

## Correções encontradas na extração parcial

A primeira execução falhou em SSR com `handleSaveClientPortal is not defined`. Faltavam cinco handlers de clientes (resetar, editar, salvar, publicar, excluir) e o estado de retry de e-mails. Eles foram restaurados a partir do código anterior antes de remover o hub. A primeira comparação com o standalone também recuperou o filtro de período de cadastro, `/api/health`, indicação de possível duplicidade de pedido e o máximo de 1000 caracteres da nota do retorno externo.

A comparação literal dos endpoints dos dois contêineres identificou como exceções `/api/disec/simulate` e `/api/disec/simulate-portfolio`: pertencem à MethodsArea, fora dos 14 destinos. O standalone também oferecia ativação por POST `/api/disec/methods`. A tela protegida de Metodologia é uma referência, portanto seu redirecionamento isolado não comprova preservação dessas operações. A decisão e implementação desta compatibilidade devem constar da entrega principal; não alterar a página protegida para resolver isso.

## Evidências executadas

- `node --test tests/admin-modules.test.mjs`: 5 testes passaram (14 imports/SSR e chunks separados; filtros de auditoria/Fortaleza; CSV; sanitização/gates; redirect/retirada dos contêineres).
- `node --test tests/admin-modules-browser.test.mjs`: Chromium passou. Verificou os recursos exatos das 14 páginas e submits de relatórios/ids/export, clientes edição/publicação/exclusão, política/template/prévia/retry de e-mails, caixa/reautenticação/revisão/idempotência, cadastro/período, aprovação, execução de rotina, teste de webhook e pré-validação CSV. Todas as APIs foram interceptadas e responderam fixtures, sem operação no banco ou envio externo.
- `node --test tests/admin-modules-transport.test.mjs`: passou com HTTP local real, headers antecipados/body atrasado; unmount abortou `.json()` e bloqueou refresh tardio de mutação antes de novo request ao servidor.
- `npm run web-analytics:typecheck`: passou após correções de extração.
- Suíte relacionada (`admin-ui`, `admin-deep-link`, `email-and-identity-center`, `hourly-scheduler-and-commands`, `client-portals`, `institutional-identity`, `mailbox-ui`, `email-preflight-ui`): execução inicial teve 32 pass, 3 testes PostgreSQL ignorados e 1 expectativa antiga do shell Cmd+K falhando; a navegação e esse teste são de responsabilidade da integração principal e foram encaminhados.

## Limites da homologação

Implementado e verificado localmente com APIs de teste. Não foram realizadas gravações em banco, envio real, execução de rotina de produção ou chamadas de teste a webhooks reais. A concorrência Maker-Checker, RLS/RBAC PostgreSQL, MFA completo e disponibilidade dos provedores exigem homologação isolada específica. O backend de cadastro de webhook ainda pode retornar a credencial na resposta; a UI nova não a imprime. Nenhum arquivo protegido foi editado nesta subtarefa.
