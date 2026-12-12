# Prompt de reconstrução: módulos administrativos removidos do painel ADTIS

> Use este texto como prompt para recriar, um a um, os 15 módulos que foram retirados do painel em 06/12/2026
> (o 15º, SLA e Benchmarking, saiu logo depois dos outros 14).
> Cada seção diz o que o módulo fazia, quem podia abrir, o que a tela mostrava e quais APIs consumia.
> **As APIs, serviços e tabelas do servidor NÃO foram removidos**: só a interface (menu, rota e página React).
> Para recriar um módulo basta refazer a página e devolver a entrada no registro e no menu.

---

## Contexto para quem for reconstruir

Você vai recriar um módulo administrativo do ADTIS (plataforma de captação, avaliação DISEC e acompanhamento de startups).

- **Frontend:** React 18 + TypeScript em `web-analytics/src/modules/admin/<Nome>Page.tsx`, carregado sob demanda por `ADMIN_PAGE_LOADERS` (`web-analytics/src/modules/admin/index.ts`) e exibido pelo `App.tsx` dentro de um iframe do shell.
- **Componentes comuns:** `modules/admin/shared.tsx` (`AdminPage`, `Panel`, `useAdminFetch`, `reauthenticate`, `canAdminAction`).
- **Registro de rotas e permissões:** `frontend/src/shell/dashboard-registry.js`, no formato `[id, título, slug, grupo, null, anyOf[], allOf[]]`.
- **Menu lateral:** `frontend/index.html`, um `<a class="adtis-nav-item" data-adtis-view="<id>" data-dashboard-new="" href="#<slug>">` por módulo, agrupado em `<details data-nav-group>`.
- **Regras gerais:**
  - Dados sempre reais vindos da API, nunca fictícios.
  - Toda ação que altera algo exige confirmação de senha (`reauthenticate`) e justificativa quando o servidor pedir.
  - O servidor e o PostgreSQL (RLS) continuam sendo a autoridade de permissão; a tela só esconde o que a sessão não pode.
  - Visual: cartões brancos, borda `#e1eae6`, texto `#0d2925`, verde institucional `#14574B`.

---

## 1. Inspeção Técnica — API (`inspect`, slug `inspecao-tecnica`, grupo Infraestrutura)

**Permissão:** exige `superadmin.manage`, `startup.read` e `methodology.read`.

**O que era:** um console técnico de leitura para o superadministrador conferir, num só lugar, o estado bruto das APIs.

**A tela mostrava:**
- **Metodologias DISEC** (`GET /api/disec/methods`), com o editor técnico de metodologia legado (classes `.method-editor*`).
- **Simulação DISEC**: de uma empresa (`POST /api/disec/simulate`) e de carteira (`POST /api/disec/simulate-portfolio`).
- **Banco PostgreSQL + TLS + RLS** (`GET /api/environment/database`).
- **Saúde operacional** (`GET /api/environment/operations`).
- **APIs e integrações oficiais** (`GET /api/environment/integrations`).
- **Indicadores de cadastro e ativação** (`GET /api/identity/registration-metrics`, componente `RegistrationMetrics.tsx`).
- Cada bloco exibia o JSON formatado, ou "Sem dados disponíveis.".

---

## 2. Webhooks — HMAC (`webhooks`, slug `webhooks`, grupo Infraestrutura)

**Permissão:** `superadmin.manage`.

**O que era:** cadastro de webhooks de saída assinados com HMAC-SHA256, para integrar o ADTIS a CRMs e automações (n8n etc.).

**A tela mostrava:**
- **Formulário "Novo Webhook de Saída (HMAC-SHA256)"**:
  - nome (ex.: "Integração CRM n8n");
  - URL de destino (HTTPS obrigatório em produção);
  - eventos assinados, separados por vírgula.
- **Lista de webhooks**, com ações ativar/pausar, excluir e **"Testar disparo"** (`POST /api/analytics/webhooks/{id}/test`).
- **Últimas 25 entregas** (`GET /api/analytics/webhooks/deliveries?limit=25`): status HTTP, tentativas, latência e erro.

**APIs:** `GET/POST /api/analytics/webhooks`, `PATCH/DELETE /api/analytics/webhooks/{id}`.

---

## 3. Automação (`scheduler`, slug `automacao`, grupo Infraestrutura)

**Permissão:** `superadmin.manage`.

**O que era:** painel do agendador de rotinas (`HourlySchedulerService`) e do motor Go de analytics.

**A tela mostrava:**
- **KPIs:**
  - Rotinas configuradas;
  - Rotinas ativas (auto);
  - Falhas na última execução;
  - Próximo disparo automático.
- **"Agenda Operacional Contínua (Hora a Hora / Diária)"**:
  - colunas Rotina, Frequência, Status e Último resumo;
  - frequência editável: 15 min, 30 min, 60 min, 6 h ou 24 h;
  - ativar/desativar e "Executar agora" (`POST /api/analytics/jobs/{key}/run`);
  - "Executar todas" (`POST /api/analytics/jobs/run-all`).
- **Rotinas do servidor:** `hourly_sla_scan`, `hourly_rollup_refresh`, `hourly_abandonment_check`, `hourly_webhook_health`, `daily_health_digest`.
- **Histórico de execuções:** Início, Origem, Duração e Resumo.
- **"Motor Go de Alto Desempenho & Observabilidade"** (`GET /api/analytics/go-runtime`):
  - RPS (10 s);
  - latência p50/p95/p99;
  - eventos, dedupe e drop;
  - fila (profundidade e capacidade);
  - goroutines e heap;
  - taxa de erro e conexões SSE.

**APIs:** `GET /api/analytics/jobs`, `PATCH /api/analytics/jobs/{key}`.

---

## 4. APIs e Integrações (`integrations`, slug `apis-integracoes`, grupo Infraestrutura)

**Permissão:** `environment.read`; alterar exige senha.

**O que era:** inventário das integrações externas oficiais e de sua situação.

**A tela mostrava:**
- **Lista de integrações** (`GET /api/environment/integrations`), com estado Ativa/Pausada e botões **Ativar / Pausar**. A mudança pede "Senha para alterar integrações".
- **"Configuração do provedor"** de e-mail e **"Fila e worker de e-mail"**: só leitura, indicando se o worker está ativo e o tamanho da fila.
- **Consulta de registro empresarial** (`/api/registry/…`): nome empresarial a partir do documento.

---

## 5. Caixas Institucionais (`mailboxes`, slug `caixas-institucionais`, grupo Operações institucionais)

**Permissão:** exige `account.read` e `superadmin.manage`.

**O que era:** atendimento dos **pedidos de caixa postal institucional** feitos pela página pública `/pages/caixa-institucional.html`, que continua no sistema.

**Princípio declarado na tela:** "Atendimento operacional separado do cadastro. Nenhuma ação cria caixa postal nem concede acesso ao ADTIS."

**A tela mostrava:**
- **Lista paginada** (`GET /api/identity/mailbox-requests?…`):
  - filtros por situação e período;
  - aviso "Possível repetição declarada" quando o solicitante indicava pedido repetido.
- **"Examinar pedido"**: detalhe com histórico e mudança de situação (`/api/identity/mailbox-requests/{id}`), exigindo "Confirme sua senha para esta ação".
- **Link direto** a um pedido via `?mailboxRequest=<uuid>`.

---

## 6. Painéis de Clientes (`client_portals`, slug `paineis-clientes`, grupo Operações institucionais)

**Permissão:** `superadmin.manage`.

**O que era:** construtor de **portais executivos para clientes**, publicados em `/cliente/<slug>`. A página pública `painel-cliente.html` continua no sistema.

**Formulário do portal:**
- nome do cliente ou organização;
- slug da URL;
- título exibido;
- cor de destaque;
- startup vinculada (opcional, a partir de `/api/analytics/evaluation/workbench`);
- e-mail de atendimento;
- WhatsApp de suporte.
- **Modo de proteção:**
  - Público (link direto, LGPD);
  - Protegido por PIN (4 a 24 caracteres);
  - Exige login no Portal Empresa.
- Mensagem de boas-vindas.
- **Blocos e dados disponibilizados**: catálogo de módulos, com controle granular e LGPD.
- **KPIs customizados**: nome, valor e meta; "+ KPI" adiciona.

**Lista de portais:** "Painel publicado e acessível para o cliente", com Abrir painel, Copiar link, Editar e Excluir.

**APIs:** `GET/POST /api/analytics/client-portals`, `PATCH/DELETE /api/analytics/client-portals/{id}`.

---

## 7. E-mails e Entregas (`email_center`, slug `emails-entregas`, grupo Operações institucionais)

**Permissão:** `superadmin.manage`.

**O que era:** central dos e-mails transacionais (cadastro, convites, recuperação).

**A tela mostrava:**
- **Visão geral** (`GET /api/analytics/email/overview`):
  - provedor selecionado e modo do banco;
  - status de configuração;
  - worker de entrega;
  - Resend: aceites, entregas e webhooks;
  - **"Diagnóstico de falhas na fila PostgreSQL (30 dias)"**, com "Reprocessar falhas" (`POST /api/analytics/email/retry-failed`).
- **"Identidade & Política de E-mail"** (`/api/analytics/email/settings`):
  - nome da marca, e-mail de suporte, Reply-To e rodapé;
  - modo de entrega de teste: Automático, Caixa de homologação local, SMTP institucional, Resend HTTPS ou Brevo HTTPS.
- **"Checklist Preflight (.env)"**.
- **"Editor de Templates & Envio de Teste"** (`/api/analytics/email/templates/{key}`):
  - assunto, título do cabeçalho, texto principal e rótulo do botão;
  - pré-visualização HTML em iframe;
  - "Enviar teste" (`POST /api/analytics/email/test-send`).
- **Log de envios de teste:** destinatário, template, provedor, status e detalhe.

---

## 8. Importação em Lote (`bulk_import`, slug `importacao-lote`, grupo Operações institucionais)

**Permissão:** exige `superadmin.manage` e `startup.analysis.create`.

**O que era:** importação de startups por CSV direto para a triagem.

**A tela mostrava:**
- **Entrada:** arquivo CSV UTF-8 (até 1 MiB) ou texto colado, com **até 50 linhas**.
- **Colunas:** `Nome;Setor;Cidade;TipoDoc;Documento;Responsavel;Email;Estagio`.
- **"Pré-validar linhas"** (`POST /api/startups/bulk-validate`): tabela com o erro de cada linha (documento inválido, duplicidade etc.).
- **"Importar válidas para Triagem"** (`POST /api/startups/bulk-import`): resumo de criadas e rejeitadas.

---

## 9. Auditoria e Segurança (`audit`, slug `auditoria-seguranca`, grupo Governança)

**Permissão:** `audit.read`.

**O que era:** consulta ao histórico de auditoria imutável.

**A tela mostrava:**
- **Filtros:** usuário ou identificador, evento, origem (Operacional/Segurança) e "Desde".
- **Lista de eventos** (`GET /api/audit-events`), em lotes, com "Examinar evento" mostrando o detalhe e o JSON.
- **Exportação CSV** (`csv.ts`).
- A lógica de filtro e classificação ficava em `audit-model.ts`.

---

## 10. Diagnóstico e Saúde (`health`, slug `diagnostico-saude`, grupo Governança)

**Permissão:** exige `environment.read` e `superadmin.manage`.

**O que era:** painel de saúde operacional da plataforma, em cinco blocos:
- **API e autenticação** (`GET /api/health`);
- **Saúde operacional** (`GET /api/environment/operations`);
- **Segurança e PostgreSQL** (`GET /api/environment/database`: TLS, RLS e migrações);
- **Motor Go** (`GET /api/analytics/go-runtime`);
- **Comunicações institucionais** (`GET /api/communication/operations`: fila e worker de e-mail).

Cada bloco tinha um indicador ok/atenção/falha e o detalhe.

---

## 11. Gestão Institucional (`institution`, slug `gestao-institucional`, grupo Governança)

**Permissão:** `environment.read`; salvar exige senha.

**O que era:** configuração institucional usada em e-mails e no Portal Empresa.

**A tela mostrava:**
- **Campos:** "Nome da instituição" e "E-mail de atendimento no Portal".
- **Salvar:** "Salvar configuração", pedindo "Confirme sua senha".

**API:** `GET/PUT /api/v2/institution`.

---

## 12. Aprovações — Maker-Checker (`approvals`, slug `aprovacoes`, grupo Governança)

**Permissão:** `superadmin.manage`.

**O que era:** dupla aprovação para ações críticas. Quem pede não pode decidir: outro Superadmin/Admin aprova ou rejeita.

**A tela mostrava:**
- **"Nova Solicitação Maker-Checker"**:
  - tipo de ação: troca de credencial de integração (`INTEGRATION_SECRET_ROTATION`), concessão de perfil administrativo (`ADMIN_ROLE_ESCALATION`) ou exportação em massa de dados (`MASS_LGPD_EXPORT`);
  - recurso alvo;
  - justificativa.
- **Lista** (`GET/POST /api/analytics/approvals`):
  - status PENDING, APPROVED ou REJECTED;
  - **Aprovar / Rejeitar** (`POST /api/analytics/approvals/{id}/decide`);
  - "Decisão bloqueada." quando o decisor era o próprio solicitante.

---

## 13. Relatórios Oficiais (`reports`, slug `relatorios-oficiais`, grupo Governança)

**Permissão:** `reports.read`.

**O que era:** relatórios DISEC das empresas avaliadas.

**A tela mostrava:**
- **Filtros:**
  - empresa, setor ou município;
  - situação (NOT_EVALUATED, INCOMPLETE, IN_REVIEW, PUBLISHED);
  - publicação (Oficial, Preliminar, Não publicada);
  - trilha e versão metodológica;
  - criadas a partir de / até.
- **Tabela:** Empresa, Município, Avaliação, Maturidade, Alinhamento, Prontidão, Trilha, Versão, Variação e Publicação.
  - Mostrava "Não comparável" quando as versões metodológicas eram diferentes.
- **Aviso:** "Resultados de versões metodológicas diferentes não são diretamente comparáveis. Publicações oficiais são preservadas."
- **Exportações:** CSV (`/api/v2/reports/export`), Excel (`/api/v2/reports/xlsx`) e "Imprimir / salvar PDF".
- **Relatório individual:** aberto pelo Ranking via `#administracao?empresa=<uuid>` ("Relatório individual: empresa selecionada no Ranking", com "Mostrar todas as empresas").

**API:** `GET /api/v2/reports`.

---

## 14. Gestão de Pessoas e Convites (`people_governance`, slug `pessoas-convites`, grupo Monitoramento)

**Permissão:** `account.read`.

**Atenção:** este módulo é diferente do painel protegido "Gestão de Pessoas" (`pessoas`), que continua no sistema.

**O que era:** central de identidade e acesso, componente `PeopleGovernanceHub.tsx` com cerca de 1.400 linhas.

**A tela mostrava:**
- **Diretório Oficial de Contas** (`/api/identity/accounts`):
  - busca por nome ou ID, estado e atribuições;
  - ações: ver sessões, recuperação, reset de MFA e revogar sessões.
- **Emitir Convite Oficial** (`/api/identity/invitations`):
  - e-mail institucional (@adtis.org.br), nome completo;
  - perfil e contexto, equipe interna;
  - empresa associada, obrigatória para Usuário Empresa (`/api/startups`);
  - vigência;
  - política de ativação: autoativação, aprovação prévia ou verificação adicional;
  - justificativa e resumo pré-envio;
  - lista de convites com Reenviar e Revogar.
- **Solicitações de cadastro** (`/api/identity/registrations`):
  - organização, telefone, origem e finalidade;
  - Aprovar, Rejeitar ou Pedir complementação.
- **Equipes** (`/api/identity/teams`) e **grupos de permissão** (`/api/identity/permission-groups`).
- **Identidade conectada** (`/api/identity/me`): usuário, login, contexto ativo e MFA da sessão.
- **Autenticador TOTP** (`/api/auth/mfa/setup`, `/api/auth/mfa/verify`).
- **Sessões** (`/api/identity/me/sessions`, `…/revoke-others`).
- **Alterar minha senha** (`/api/identity/me/password`):
  - mínimo de 12 caracteres;
  - opção de encerrar as outras sessões.

---

## 15. SLA e Benchmarking (`sla_benchmark`, slug `sla-benchmarking`, grupo Infraestrutura)

**Permissão:** `superadmin.manage` com escopo global.

**O que era:** painel de gargalos de prazo e comparação por setor, lido de uma única API (`GET /api/analytics/sla-summary`).

**A tela mostrava:**
- **"Gargalos Operacionais (SLA ≥ 7 dias)"**:
  - tabela Startup, Etapa, Responsável e Dias parados na etapa;
  - limitada a 30 registros por consulta;
  - vazia: "Nenhum gargalo retornado no lote consultado, limitado a 30 registros".
- **"Benchmarking Agregado por Setor (DISEC + Filho)"**, em duas colunas:
  - **Carteira DISEC**: indicadores agregados das startups avaliadas, por setor;
  - **Diagnósticos Públicos (Sistema Filho)**: médias dos diagnósticos do formulário público, por setor;
  - vazia: "Sem dados de diagnósticos agregados disponíveis nesta resposta.".

**Rotina ligada:** o agendador tem a rotina `hourly_sla_scan`, que continua no servidor e alimenta esse resumo.

Era a última página de `web-analytics/src/modules/admin/`. Para devolvê-la, recrie também `modules/admin/index.ts` (`ADMIN_PAGE_LOADERS`) e o import dele no `App.tsx`.

---

## Como devolver um módulo

1. Recrie a página em `web-analytics/src/modules/admin/` (ou `modules/people/` no caso do 14) e a entrada em `ADMIN_PAGE_LOADERS` (ou em `PAGE_LOADERS` do `App.tsx`).
2. Volte a linha do módulo em `entries` de `frontend/src/shell/dashboard-registry.js`.
   - Cuidado: `protected: i<6` e a regra `global` dependem da posição.
   - As associações antigas de `legacyAreas`/`legacyTabs` também precisam voltar.
3. Volte o `<a class="adtis-nav-item">` no grupo certo do `frontend/index.html`.
4. Rode `npm run build`, `npm test` e os testes de navegador do admin.

O código original de cada página está no histórico do git, no commit anterior à remoção. Para encontrá-lo: `git log -- web-analytics/src/modules/admin/<Arquivo>.tsx`.
