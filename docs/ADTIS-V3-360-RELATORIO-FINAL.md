# ADTIS V3 — Acompanhamento Empresarial 360° (Subfases 360.1 a 360.12)

## 1. Visão executiva e governança de branch

- **Branch ativa:** `ADTIS-V3` (nenhuma alteração em `main`, `V2`, `db/` ou infraestrutura legada).
- **Arquivos legados preservados sem modificações desde `406ac26`:**
  - `frontend/index.html`
  - `frontend/pages/acompanhamento-360.html`
  - `frontend/src/panels/acompanhamento-360/**`
  - `frontend/src/shell/**`
  - `frontend/src/integrations/**`
  - Verificado via `git diff 406ac26 --stat` (saída vazia).
- **Referência visual oficial:** `npm run frontend:review` -> `http://localhost:4173/pages/acompanhamento-360.html` (verificado HTTP `200`).
- **Entrada V3 TSX construída em paralelo:** `dist/v3/v3-acompanhamento-360.html` a partir de `frontend/v3-acompanhamento-360.html` e `frontend/src/app/portfolio-360-main.tsx`.

---

## 2. Entrega detalhada por subfase (360.1 – 360.12)

### 360.1 — Auditoria funcional e mapeamento de lacunas (`dbf3015`)
- **Funcionalidades:** Levantamento completo da interface 4173, projeções em `frontend/src/integrations/live.js`, contratos reais em `server/*.mjs` e mapeamento de lacunas entre backend PostgreSQL e frontend legado.
- **Arquivos:** `docs/ADTIS-V3-360-AUDITORIA-LACUNAS.md`.
- **APIs mapeadas:** `/api/session`, `/api/startups`, `/api/enterprise/startups/:id/profile`, `/api/identity/startups/:id/portfolio`, `/api/disec/analyses/:id`, `/api/v2/ranking/history`, `/api/workflow/startups/:id/*`, `/api/workflow/partners`, `/api/development/*`, `/api/files`, `/api/notifications`.
- **Pendências reais da etapa:** Nenhuma.

### 360.2 — Carteira geral de empresas (`710ac20`)
- **Funcionalidades:** Tipagem estrita TypeScript para todos os domínios do 360°, cliente HTTP tipado com detecção de sessão/permissões, cálculos de carteira sem fabricação de notas, normalização de verticais e classificação DISEC, neutralização contra CSV formula injection (`=`, `+`, `-`, `@`), indicadores executivos, faixa de situação operacional, filtros combinados, ordenação, alternância Tabela/Cartões e exportação CSV.
- **Arquivos:**
  - `frontend/src/features/portfolio/types.ts`
  - `frontend/src/features/portfolio/portfolioPermissions.ts`
  - `frontend/src/features/portfolio/portfolioService.ts`
  - `frontend/src/features/portfolio/portfolioMetrics.ts`
  - `frontend/src/features/portfolio/components/PortfolioGeneralView.tsx`
- **APIs integradas:** `GET /api/startups`.
- **Validação:** `frontend:v3:typecheck` e `frontend:v3:lint` (exit 0).

### 360.3 — Contexto empresarial individual (`8ee26f9`)
- **Funcionalidades:** Cabeçalho institucional 360° da empresa selecionada com troca rápida de empresa, navegação agrupada em 5 áreas (`Visão 360°`, `Diagnóstico`, `Execução`, `Relacionamento`, `Governança`) e 17 sub-abas, editor de perfil respeitando permissões campo-a-campo (`read`/`write`) e revisão otimista (`409 STALE_REVISION`), além de transferência de responsável com reautenticação prévia de senha.
- **Arquivos:**
  - `frontend/src/features/portfolio/components/CompanyHeader360.tsx`
  - `frontend/src/features/portfolio/components/CompanyContextModals.tsx`
- **APIs integradas:** `GET/POST /api/enterprise/startups/:id/profile`, `POST /api/auth/reauthenticate`, `POST /api/identity/startups/:id/portfolio`, `GET /api/workflow/startups/:id/people`.
- **Validação:** `frontend:v3:typecheck` e `frontend:v3:lint` (exit 0).

### 360.4 — DISEC, TRL e histórico (`be81e7d`)
- **Funcionalidades:** Visualização dos pilares DISEC publicados, critérios detalhados em `<details>`, histórico de publicações sem misturar metodologias distintas, comparador histórico com alerta explícito de mudança de versão metodológica, histórico de posições no Ranking DISEC e gestão completa de maturidade tecnológica TRL 1–9 (criação, edição com justificativa auditada e exigência de documento aprovado para classificação `VALIDATED`, histórico e evolução visual).
- **Arquivos:** `frontend/src/features/portfolio/components/DisecTrlPanel.tsx`.
- **APIs integradas:** `GET /api/disec/analyses/:id`, `GET /api/v2/ranking/history?startupId=...`, `GET/POST /api/workflow/startups/:id/intelligence(/:recordId)`.
- **Validação:** `frontend:v3:typecheck` e `frontend:v3:lint` (exit 0).

### 360.5 — Necessidades e potencialidades (`900fbef`)
- **Funcionalidades:** Listagem filtrável e paginada por cursor de registros `NEED` e `POTENTIAL`, métricas reais do servidor + demanda declarada, criação/edição com responsável, oportunidade vinculada, evidência aprovada obrigatória para `VALIDATED`, histórico auditado expansível, recuperação de conflito `409`, além do painel de Insights, Aderências e Recomendações.
- **Arquivos:** `frontend/src/features/portfolio/components/NeedsPotentialsPanel.tsx`.
- **APIs integradas:** `GET/POST /api/workflow/startups/:id/intelligence(/:recordId)`, `GET /api/workflow/startups/:id/intelligence-owners`, `GET /api/workflow/startups/:id/insights`.
- **Validação:** `frontend:v3:typecheck` e `frontend:v3:lint` (exit 0).

### 360.6 — Oportunidades e parcerias (`869e7c4`)
- **Funcionalidades:** Funil de oportunidades em 5 estágios com contadores do servidor (`IDENTIFIED`, `CONTACT`, `NEGOTIATION`, `WON`, `LOST`), filtros + paginação por cursor, criação/edição detalhada, transições de estágio auditadas (`revision` + `reason >= 8`), gestão de vínculos/referências (`INSTITUTION`, `DOCUMENT`, `REFERRAL`), parcerias estratégicas da empresa vinculáveis e Diretório Institucional de Parceiros (`/api/workflow/partners`) com detecção de duplicidade/documento.
- **Arquivos:** `frontend/src/features/portfolio/components/OpportunitiesPartnersPanel.tsx`.
- **APIs integradas:** `GET/POST /api/workflow/startups/:id/opportunities`, `POST .../opportunities/:oppId/details`, `POST .../opportunities/:oppId/state`, `GET/POST .../opportunities/:oppId/references`, `POST .../intelligence/:recordId/partner`, `GET/POST /api/workflow/partners(/:id)`.
- **Validação:** `frontend:v3:typecheck` e `frontend:v3:lint` (exit 0).

### 360.7 — Planos, atividades e metas (`cae39c2`)
- **Funcionalidades:** Criação e edição de objetivos/riscos de planos de desenvolvimento vinculados à rota DISEC, conclusão/desvinculação auditada, criação e atualização de metas quantitativas com barra de progresso, e workspace unificado de tarefas em 3 visualizações (**Lista / Kanban / Prazos**) com filtros de plano/status/visibilidade (`INTERNAL`/`ENTERPRISE`), atribuição de responsáveis, transições auditadas e anexo direto de evidências em PDF/PNG/JPEG até 10 MB.
- **Arquivos:** `frontend/src/features/portfolio/components/PlansTasksGoalsPanel.tsx`.
- **APIs integradas:** `GET/POST /api/workflow/startups/:id/plans`, `POST /api/development/plans/:id/(details|goals)`, `POST /api/development/goals/:id/update`, `POST /api/workflow/plans/:id/(tasks|transition)`, `POST /api/workflow/tasks/:id/transition`, `POST /api/files`.
- **Validação:** `frontend:v3:typecheck` e `frontend:v3:lint` (exit 0).

### 360.8 — Documentos, evidências e reuniões (`b94f262`)
- **Funcionalidades:** Painel documental completo com KPIs de vigência, solicitação de documento à empresa, upload direto de arquivos, conferência/aprovação com validade opcional, rejeição/correção e renovação com rastreabilidade de sucessor; aba consolidada de Evidências (documentos + atividades) com download autenticado; e agenda de reuniões/mentorias com seleção de mentores, pauta/participantes e registro posterior de ata, recomendações e entregáveis.
- **Arquivos:** `frontend/src/features/portfolio/components/DocumentsMeetingsPanel.tsx`.
- **APIs integradas:** `GET/POST /api/workflow/startups/:id/documents`, `POST /api/workflow/documents/:id/(transition|renew)`, `POST /api/files`, `GET /api/files/:id`, `GET /api/development/mentors`, `POST /api/development/plans/:id/meetings`, `POST /api/development/meetings/:id/update`.
- **Validação:** `frontend:v3:typecheck` e `frontend:v3:lint` (exit 0).

### 360.9 — Linha do tempo, alertas, comunicação, resumo e relatórios (`990212f`)
- **Funcionalidades:** Linha do tempo unificada combinando workflow, publicações DISEC, planos/interações, registros estratégicos e histórico cadastral com filtros e CSV seguro; painel de pendências operacionais + notificações persistentes com paginação e marcação de leitura; chat direto com a empresa com polling a cada 8s (`AbortController`) estritamente separado das anotações internas (`visibility: 'INTERNAL'`); métricas de engajamento 30d; Resumo executivo 360° e Relatórios exportáveis em JSON/impressão.
- **Arquivos:**
  - `frontend/src/features/portfolio/components/TimelineAlertsCommunicationPanel.tsx`
  - `frontend/src/features/portfolio/components/Summary360View.tsx`
- **APIs integradas:** `GET /api/workflow/startups/:id/(timeline|engagement)`, `GET/POST /api/workflow/startups/:id/messages`, `POST /api/workflow/plans/:id/interactions`, `GET /api/notifications`, `POST /api/notifications/:id/read`.
- **Validação:** `frontend:v3:typecheck` e `frontend:v3:lint` (exit 0).

### 360.10 — Integração, permissões, segurança e entrada V3 (`34de57f`)
- **Funcionalidades:** Aplicação principal `Portfolio360App` com guarda de sessão `/api/session` (bloqueio explícito em `401`, `403`/contexto não-`INTERNAL`, erro honesto em `500` e aviso em `404` sem dados fictícios), sincronização de hash `#empresa/:id`, notificação ao shell `postMessage('adtis:records-changed')`, links transversais para Central de Análises, Ranking DISEC e Portal Empresa, e folha auxiliar `.adtis-p360-*` mantendo intactos os arquivos de estilo legados.
- **Arquivos:**
  - `frontend/src/styles/portfolio-360-v3.css`
  - `frontend/src/features/portfolio/Portfolio360App.tsx`
  - `frontend/src/features/portfolio/index.ts`
  - `frontend/src/app/portfolio-360-main.tsx`
  - `frontend/v3-acompanhamento-360.html`
  - `vite.config.ts`, `package.json`
- **Validação:** `frontend:v3:typecheck`, `frontend:v3:lint`, `frontend:verify` (`OK: 12 páginas, 75 scripts`), `npm run build` (exit 0).

### 360.11 — Homologação visual (`d10e10d`)
- **Funcionalidades & Evidências visuais:** Comparação automatizada via Playwright entre `/pages/acompanhamento-360.html` e `/v3/v3-acompanhamento-360.html` em `1366x768`, `1440x900`, `1024x768` e `390x844`, confirmando tipografia `Plus Jakarta Sans`, background e hero institucional `#0e3a34`, zero overflow horizontal tanto na Carteira Geral quanto na Visão Individual 360° e zero erros de runtime/console/HTTP.
- **Arquivos:** `tests/v3-portfolio-360-visual.test.mjs`, ajustes de contêineres `#generalView`/`#detailView` em `Portfolio360App.tsx` e `.kpi-label`/`.kpi-value` em `portfolio-360-v3.css`.
- **Resultado:** `1 passed / 0 failed` com inspeção direta das capturas de tela em `screenshots-360/`.

### 360.12 — Homologação funcional completa (commit final desta entrega)
- **Funcionalidades:** Suíte unitária de métricas/CSV/permissões (`tests/v3-portfolio-360-unit.test.mjs`) e suíte E2E stateful em Playwright (`tests/v3-portfolio-360-e2e.test.mjs`) validando `401`/`403`/`500`, filtros, edição cadastral com recuperação de `409 STALE_REVISION`, transferência com reautenticação, DISEC/comparativo, necessidades + insights, transição de oportunidade, plano + meta, aprovação documental, mensagens + anotações internas, leitura de notificações e persistência integral após `page.reload()`.
- **Arquivos:** `tests/v3-portfolio-360-unit.test.mjs`, `tests/v3-portfolio-360-e2e.test.mjs`, `docs/ADTIS-V3-360-RELATORIO-FINAL.md`.

---

## 3. Resultados consolidados da bateria final de validação

| Verificação | Comando | Resultado observado |
|---|---|---|
| TypeScript estrito | `npm run frontend:v3:typecheck` | Passou (exit 0, 0 erros) |
| ESLint TSX/TS | `npm run frontend:v3:lint` | Passou (exit 0, 0 erros, 0 warnings) |
| Integridade legada HTML/JS | `npm run frontend:verify` | Passou (`OK: 12 páginas, 75 scripts e referências locais conferidos.`) |
| Build legado | `npm run frontend:build` | Passou (exit 0) |
| Build integrado V2 + V3 | `npm run build` | Passou (`dist/v3/v3-acompanhamento-360.html` gerado) |
| Servidor de referência 4173 | `npm run frontend:review` | HTTP `200` em `/pages/acompanhamento-360.html` |
| Preservação dos legados | `git diff 406ac26 --stat -- ...` | 0 arquivos modificados no legado / `db/` |
| Testes unitários/integração do repo | `npm test` | **345 / 345** aprovados (`0` falhas, `0` skipped) |
| Testes DISEC Impacto/Portfólio | `npm run test:disec:portfolio` | **19 / 19** aprovados (`0` falhas, `0` skipped) |
| Testes Fase 1 V3 | `npm run test:v3` | **3 / 3** aprovados (`0` falhas, `0` skipped) |
| Testes Acompanhamento 360° V3 | `npm run test:v3:360` | **4 / 4** aprovados (`0` falhas, `0` skipped) |

---

## 4. Pendências reais registradas

1. **Integração em produção no shell principal (`frontend/index.html` / iframes):** Conforme regra estrita da missão, `frontend/index.html` e `frontend/pages/acompanhamento-360.html` não foram modificados nesta etapa; a entrega V3 reside isolada e homologada em `/v3/v3-acompanhamento-360.html` aguardando decisão de ativação/roteamento no shell.
2. **Smoke test com PostgreSQL ativo em ambiente externo:** A suíte E2E `tests/v3-portfolio-360-e2e.test.mjs` validou integralmente os contratos HTTP/JSON de todos os endpoints `server/*.mjs` contra servidor local stateful em memória; não há instância PostgreSQL ativa neste sandbox para execução end-to-end contra banco físico.
3. **Publicação no GitHub (`git push`):** Caso o ambiente siga sem credenciais GitHub configuradas, todos os commits incrementais permanecem preservados localmente em `ADTIS-V3`.
