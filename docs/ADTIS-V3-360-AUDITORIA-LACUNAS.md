# ADTIS V3 · Subfase 360.1 — Auditoria Funcional e Mapeamento de Lacunas (Acompanhamento Empresarial 360°)

**Branch:** `ADTIS-V3`  
**Referência visual oficial:** `npm run frontend:review` (`http://localhost:4173/pages/acompanhamento-360.html`)

---

## 1. Inventário do Frontend Legado

1. **Estrutura visual oficial:**
   - [acompanhamento-360.html](file:///home/lsnredhat/AnaliseEmpresa/frontend/pages/acompanhamento-360.html) carrega `css-00.css`, `css-01.css`, `02-layout-fluido.css` e `portfolio-cycle.css`.
   - [acompanhamento.js](file:///home/lsnredhat/AnaliseEmpresa/frontend/src/panels/acompanhamento-360/scripts/acompanhamento.js) renderiza `generalView` (Hero banner, faixa executiva, faixa de estágios, filtros, tabela/cartões, gráficos de classificação/movimentação/verticais, central de gestão/prioridades e panorama operacional) e `detailView` (cabeçalho 360°, perfil cadastral, próximo encaminhamento, 18 abas agrupadas e modais).
   - Em modo não autenticado (`404` em `/api/session`), usa `SEED` (`EMP-001` a `EMP-012`) com persistência local de demonstração.
2. **Adaptador autenticado atual (`live.js`):**
   - `applyPortfolio`, `loadCompanyRelationship`, `projectWorkflow`, `projectPublishedHistory` e `portfolioWorkflowAction` substituem `SEED` pelos registros reais de `/api/startups` e hidratam o contexto individual por empresa.
   - A maior parte dos modais de inteligência estratégica (necessidades, potencialidades, parcerias institucionais, diretório de parceiros, TRL 1–9, insights/compatibilidades e vínculos de oportunidades) existia apenas dentro do diálogo arquivado `openIntelligenceCenter` (oculto atrás de `session.testLegacyNavigation === true`) e fora da interface principal do Acompanhamento 360°.

---

## 2. Mapa de APIs Reais Existentes (PostgreSQL + RLS)

| Domínio | Endpoints Reais | Módulo Backend |
|---|---|---|
| Sessão e Reautenticação | `GET /api/session`, `POST /api/auth/reauthenticate` | `server/auth.mjs` |
| Carteira e Cadastro | `GET /api/startups`, `GET/POST /api/enterprise/startups/:id/profile`, `GET /api/workflow/startups/:id/people`, `POST /api/identity/startups/:id/portfolio` | `server/v2.mjs`, `server/enterprise-api.mjs`, `server/journey-api.mjs` |
| DISEC e Ranking | `GET /api/disec/analyses/:analysisId`, `GET /api/v2/ranking/history?startupId=:id`, `GET/POST /api/workflow/startups/:id/revisions` | `server/disec.mjs`, `server/ranking-api.mjs`, `server/operations-api.mjs` |
| Inteligência, TRL, Necessidades, Potencialidades e Parcerias | `GET /api/workflow/intelligence`, `GET /api/workflow/intelligence-export`, `GET/POST /api/workflow/startups/:id/intelligence(/:recordId)`, `GET /api/workflow/startups/:id/intelligence-owners`, `GET /api/workflow/startups/:id/insights`, `GET/POST /api/workflow/partners(/:partnerId)`, `POST /api/workflow/startups/:id/intelligence/:recordId/partner` | `server/company-relationship-api.mjs` |
| Oportunidades e Vínculos | `GET/POST /api/workflow/startups/:id/opportunities`, `POST /api/workflow/startups/:id/opportunities/:oppId/state`, `POST /api/workflow/startups/:id/opportunities/:oppId/details`, `GET/POST /api/workflow/startups/:id/opportunities/:oppId/references` | `server/company-relationship-api.mjs` |
| Planos, Metas e Atividades | `GET/POST /api/workflow/startups/:id/plans`, `POST /api/development/plans/:planId/details`, `POST /api/workflow/plans/:planId/transition`, `POST /api/development/plans/:planId/goals`, `POST /api/development/goals/:goalId/update`, `POST /api/workflow/plans/:planId/tasks`, `POST /api/workflow/tasks/:taskId/transition` | `server/operations-api.mjs`, `server/journey-api.mjs`, `server/v2.mjs` |
| Documentos, Arquivos e Reuniões | `GET/POST /api/workflow/startups/:id/documents`, `POST /api/workflow/documents/:docId/transition`, `POST /api/workflow/documents/:docId/renew`, `POST /api/files`, `GET /api/files/:fileId`, `GET /api/development/mentors`, `POST /api/development/plans/:planId/meetings`, `POST /api/development/meetings/:meetingId/update` | `server/operations-api.mjs`, `server/files-api.mjs`, `server/journey-api.mjs` |
| Timeline, Mensagens, Engajamento e Notificações | `GET /api/workflow/startups/:id/timeline`, `GET/POST /api/workflow/startups/:id/messages`, `POST /api/workflow/plans/:planId/interactions`, `GET /api/workflow/startups/:id/engagement`, `GET /api/notifications`, `POST /api/notifications/:id/read` | `server/operations-api.mjs`, `server/company-relationship-api.mjs`, `server/v2.mjs` |

---

## 3. Lacunas Identificadas e Escopo de Implementação V3 (360.2–360.12)

1. **Ausência de módulo React + TypeScript estrito para o 360°:** `frontend/src/features/portfolio/` possuía apenas o placeholder `index.ts`.
2. **Necessidades, Potencialidades e TRL fora do fluxo principal 360°:** `/intelligence` e `/insights` não estavam integrados nas abas do Acompanhamento 360°; não havia gestão de TRL (1–9) com histórico, evidências e compatibilidades dentro do perfil empresarial.
3. **Oportunidades incompletas na UI 360°:** edição detalhada (`/opportunities/:id/details`), paginação por cursor e vínculos/referências (`INSTITUTION`, `DOCUMENT`, `REFERRAL`) bem como vinculação com `/partners` e diretório institucional precisavam de interface própria.
4. **Ciclo de documentos e reuniões parciais:** faltava suporte unificado na UI TSX para aprovação com `validUntil`, renovação documental (`/documents/:id/renew`), upload/download `/api/files` com slot de conta, e seleção de mentores (`/development/mentors`) em reuniões.
5. **Notificações, engajamento e separação de visibilidade:** necessidade de exibir notificações reais do servidor (`/api/notifications`) junto às pendências, polling seguro de mensagens (`/messages`, 8s) e separação clara entre comunicação compartilhada (`ENTERPRISE`) e anotações/interações internas (`INTERNAL`).
6. **Preservação do legado:** toda a implementação V3 será entregue em `frontend/src/features/portfolio/**` e `frontend/v3-acompanhamento-360.html` preservando intactos `frontend/pages/acompanhamento-360.html` e `frontend/src/panels/acompanhamento-360/**`.
