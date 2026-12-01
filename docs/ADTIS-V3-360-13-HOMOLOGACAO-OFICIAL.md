# ADTIS V3 — Missão 360.13: Homologação Oficial, Correções Definitivas e Integração Progressiva React + TypeScript

**Repositório:** `https://github.com/LauanSilvaMr/AnaliseEmpresa`  
**Branch exclusiva:** `ADTIS-V3`  
**Base inicial da missão:** `3575ac7` (`test(v3-360): add full functional E2E suite and final 360 homologation report (360.12)`)  
**Referência visual oficial:** `http://localhost:4173/pages/acompanhamento-360.html` (`npm run frontend:review`)  
**Aplicação V3 compilada:** `/v3/v3-acompanhamento-360.html`  

---

## 1. Resumo Executivo

A Missão **360.13** concluiu tecnicamente a modernização do módulo **Acompanhamento Empresarial 360°** em React + TypeScript no ADTIS V3, corrigindo falhas reais de contrato com o servidor Node.js, validando todas as **27 jornadas de negócio** contra **PostgreSQL 18 real descartável** (`migrations 001..080`), expandindo a paridade visual para **17 abas/modais × 8 resoluções (`320px` a `2560px`)**, reduzindo o volume de requisições iniciais em mais de 50%, integrando o módulo de forma reversível no shell principal (`/`) via `?v3_portfolio=1` e estruturando a próxima migração (**Visão Geral**).

Todas as restrições institucionais foram integralmente preservadas: nenhum dado real de produção foi tocado, nenhuma migração histórica em `db/` foi alterada, nenhuma regra de negócio ou aparência da demonstração `4173` foi modificada e a `main`/`V2` permaneceram intactas.

---

## 2. Auditoria de Engenharia Realizada

Principais lacunas identificadas sobre a entrega `3575ac7` e resolvidas na Missão 360.13:
1. **Payload inválido em upload documental (`360.13.1`):** o frontend enviava `documentRequestId`, rejeitado com HTTP `422 INVALID_FILE` pela whitelist estrita de `server/files-api.mjs` (`["supplementId", "taskId", "submissionId", "documentId", "questionId", "name", "mime", "data"]`).
2. **Navegação quebrada ao Portal Empresa e Deep-Link de `?tab=` (`360.13.1` e `360.13.2`):** links apontavam para `/pages/empresa.html` (inexistente) em vez de `/pages/portal-empresa.html`, e `?tab=` após `#empresa/<id>` não era lido quando passado dentro de `window.location.hash`.
3. **Permissões agregadas vs. capacidades granulares (`360.13.1`):** UI exigia chaves genéricas/legadas em vez de `role.grant`, `document.request`, `document.review` e `enterprise.document.write`.
4. **Concorrência e exposição em `401` (`360.13.5–360.7`):** ausência de guarda geracional + `AbortController` em trocas rápidas de empresa e falta de limpeza imediata em memória quando uma sessão é revogada no banco (`401`).
5. **Excesso de requisições iniciais (`360.13.5–360.7`):** abertura de empresa disparava 13 requisições simultâneas (e envio de mensagem disparava 14 requisições com refresh global).
6. **Ausência de ponte reversível no shell principal (`360.13.4`):** `/` apontava apenas estaticamente para o painel legado `/pages/acompanhamento-360.html`.
7. **Overflow horizontal em `320px` na aba `Avaliações DISEC` (`360.13.3`):** `.panel-body.scroll-x` e filhos de grid não tinham `.scroll-x` nem `min-width: 0` em `portfolio-360-v3.css`, expandindo a largura de `320px` para `724px`.

---

## 3. Correções Críticas Implementadas (Subfase 360.13.1 + 360.13.2)

- **Upload de evidência documental (`frontend/src/features/portfolio/portfolioService.ts` e `DocumentsMeetingsPanel.tsx`):** `uploadEvidenceFile` passou a exigir exatamente um destino válido (`taskId` ou `documentId`) e enviar `{ documentId }` compatível com `server/files-api.mjs` e `captacao.register_attachment`.
- **Navegação entre módulos (`Portfolio360App.tsx`):** corrigida rota `/pages/portal-empresa.html` condicionada a vínculo `ENTERPRISE` na sessão; preservadas rotas do shell `/#central-analise`, `/#ranking-geral` e suporte a `adtisMostrarPainel`.
- **Deep-link com `#empresa/<id>?tab=<aba>` (`Portfolio360App.tsx`):** `parseInitialTabFromLocation()` passou a extrair `?tab=` tanto de `window.location.search` quanto do query fragment dentro de `window.location.hash`.
- **Segurança granular em capacidades (`Portfolio360App.tsx` / `DocumentsMeetingsPanel.tsx`):** separação explícita de `canTransferOwner` (`role.grant`), `canRequestDocs` (`document.request`), `canReviewDocs` (`document.review`) e `canUploadDocumentEvidence` (`enterprise.document.write`), mantendo `workflow.manage` para registros estratégicos, planos, metas, tarefas, oportunidades e reuniões.

---

## 4. Homologação Real com PostgreSQL 18 Descartável (Subfase 360.13.2)

Executado via comando `npm run test:v3:360:pg` (`scripts/test-v2-disposable.mjs --v3-portfolio-only`), utilizando container isolado **`postgres:18-bookworm`** com `--network none`, `--tmpfs`, migrações completas `001` a `080` executadas como `app_migrator`, API rodando isolada como `app_api`, armazenamento privado real (`createPrivateStorage`) e navegador Chromium via Playwright:

- **J01 — Carteira geral e filtros reais:** carregamento de `/v3/v3-acompanhamento-360.html` com `analistaA`, exibição restrita à empresa autorizada e alternância `Tabela ↔ Cartões`.
- **J02 — Exportação CSV da carteira:** disparo de download `.csv` real pela interface.
- **J03 — Isolamento empresarial (RLS + API):** `analistaB` enxerga apenas Startup B em `/api/startups` e recebe bloqueio HTTP `403/404` ao tentar acessar `profile`, `plans`, `intelligence`, `documents` e `messages` da Startup A.
- **J04 — Abertura de contexto 360° real:** navegação pela tabela até `#empresa/<id>`, renderização do perfil e links institucionais.
- **J05 — Edição de cadastro e conflito otimista `409`:** edição persistida de cidade (`Campina Grande`) via modal `Editar cadastro empresarial` + confirmação de rejeição HTTP `409` em revisão desatualizada.
- **J06 — Transferência de responsável com reautenticação:** reautenticação real (`/api/auth/reauthenticate`) e transferência formal (`/api/identity/startups/:id/portfolio`).
- **J07 — Avaliações DISEC e Comparativo:** exibição de avaliação DISEC oficialmente publicada e histórico comparativo.
- **J08 — Histórico de posições no Ranking:** consulta real `/api/v2/ranking/history?startupId=...` com posição publicada no PostgreSQL.
- **J09 — Necessidade estratégica e TRL:** registro via UI (`+ Nova necessidade`) persistido no PostgreSQL.
- **J10 — Atualização de necessidade estratégica:** alteração de prioridade, estado `RESOLVED` e resultado persistido com trilha de auditoria.
- **J11 — Potencialidades, TRL e Insights:** gravação de `POTENTIAL`, `TRL` (`trlLevel: 6`) e leitura de `/insights`.
- **J12 — Diretório de parceiros e vínculo:** criação em `/workflow/partners` e vinculação a registro `PARTNER` via `/intelligence/:id/partner`.
- **J13 — Criação de oportunidade estratégica:** criação de oportunidade vinculada ao responsável.
- **J14 — Detalhamento e mudança de estágio:** atualização de escopo e transição pela UI (`Alterar estágio` -> `NEGOTIATION`).
- **J15 — Vínculo de referência na oportunidade:** associação `INSTITUTION` via `/opportunities/:id/references`.
- **J16 — Plano individual de desenvolvimento:** abertura e atualização de objetivos, riscos e próxima avaliação.
- **J17 — Criação e atualização de meta:** inclusão via modal `+ Nova meta` e atualização numérica persistida.
- **J18 — Tarefa com evidência em PDF e conclusão:** upload binário `%PDF-1.4` em `{ taskId }`, download autenticado verificando assinatura PDF e conclusão (`DOING -> DONE`).
- **J19 — Solicitação de documento e bloqueio interno:** criação por `analistaA` e bloqueio (`403/404`) de upload `documentId` em contexto `INTERNAL`.
- **J20 — Upload PDF `{ documentId }` via Portal Empresa (`ENTERPRISE`) e download:** acesso de `gestorA` a `/pages/portal-empresa.html`, upload de `cnd-tecnoverde.pdf` aceito por `server/files-api.mjs` + `captacao.register_attachment` e download HTTP `200` com bytes `%PDF-1.4`.
- **J21 — Revisão documental, conflito `409` e renovação:** fluxo completo `REQUESTED -> SENT -> REVIEWING`, rejeição `409` com revisão obsoleta, aprovação pela UI (`Analisar / transicionar` -> `APPROVED`) e renovação `/renew` (`201`).
- **J22 — Agendamento e ata de reunião/mentoria:** agendamento vinculado a mentor e conclusão com ata, recomendações e entregáveis.
- **J23 — Envio e persistência de mensagem à empresa:** postagem via UI na aba `Mensagens`.
- **J24 — Anotação interna confidencial:** registro na aba `Anotações internas`.
- **J25 — Linha do tempo, engajamento e notificações:** leitura de `/timeline`, `/engagement` e leitura/baixa em `/notifications`.
- **J26 — Persistência após reinício real do backend:** encerramento completo do servidor Node (`ctx.close()`) e subida de nova instância contra o mesmo PostgreSQL 18 + armazenamento em disco, validando em navegador novo a permanência do cadastro editado, mensagens, documentos e download binário dos PDFs de tarefa e documento, com zero erros de console ou página.
- **J27 — Integração oficial no shell (`/?v3_portfolio=1`) e revogação de sessão (`401`):** abertura da aplicação V3 montada no `#adtis-acompanhamento-frame` dentro do shell `/`, revogação real das sessões de `analistaA` no PostgreSQL (`/identity/accounts/:id/sessions`) e confirmação de HTTP `401` com limpeza imediata dos dados na tela.

Registro da última execução em `docs/testes-isolados/run-2026-12-01T02-15-24.140Z-ce475c8d/EXECUCAO.json`: `ALL_27_POSTGRES_18_JOURNEYS_PASSED=27`, `disposed: true`.

---

## 5. Paridade Visual Estendida e Responsividade (Subfase 360.13.3)

A suíte `tests/v3-portfolio-360-visual.test.mjs` foi expandida para validar:
- **8 resoluções:** `320x640`, `390x844`, `768x1024`, `1024x768`, `1366x768`, `1440x900`, `1920x1080` e `2560x1440`.
- **Tokens institucionais idênticos à referência 4173:** fonte `Plus Jakarta Sans`, fundo `#F1F5F3` (`rgb(241, 245, 243)`), herói `#0E3A34` / `#14574B` e mesmo gradiente/cor computados da página `/pages/acompanhamento-360.html`.
- **17 abas e visões + Cartões + 5 modais em `1440x900` e `320x640`:** zero overflow horizontal (`scrollWidth <= innerWidth + 2`), zero erros de console, página ou HTTP `>= 400`.
- **Correção pontual de responsividade em `frontend/src/styles/portfolio-360-v3.css`:** adição de `.scroll-x` e `min-width: 0; max-width: 100%` em contêineres de grid/painéis para eliminar o vazamento de `724px` em `320x640` na aba `Avaliações DISEC`, sem alterar nenhum arquivo ou token do layout legado.

---

## 6. Integração Reversível no Shell Principal e Rollback (Subfase 360.13.4)

- Criado `frontend/src/shell/scripts/v3-portfolio-bridge.js` e incluído em `frontend/index.html` (1 tag `<script>`).
- **Mecanismo de ativação:** `?v3_portfolio=1` (ou `window.adtisPortfolioV3.setEnabled(true)`) direciona o iframe `#adtis-acompanhamento-frame` para `/v3/v3-acompanhamento-360.html`.
- **Fallback e rollback imediato:** por padrão (sem flag, ou com `?v3_portfolio=0`), o shell mantém integralmente o legado `/pages/acompanhamento-360.html`.
- **Proteção contra reconciliação de DOM (`dc-runtime.js`):** uso de `MutationObserver` sobre `document.body` garantindo que re-renderizações do shell preservem o `src` ativo quando em modo V3, somado a `ADTIS_LIVE`, `ADTIS_BRIDGE_STATUS`, `adtisApiReal.refresh` e evento `postMessage({ tipo: 'adtis:records-changed', startupId })`.

---

## 7. Endurecimento de Permissões, Concorrência e Segurança (Subfase 360.13.5)

- **Alinhamento rigoroso de capacidades:** remoção de fallback permissivo em `role.grant`, `document.request`, `document.review` e `enterprise.document.write`.
- **Guarda contra respostas obsoletas (`stale-async`):** contador geracional `detailGenRef` + `AbortController` cancelando e descartando respostas atrasadas ao trocar rapidamente de empresa.
- **Revogação e expiração imediata (`401`):** `handleExpireSessionOn401` limpa em memória empresa selecionada, detalhes, cache e estado autenticado no primeiro `401` retornado pelo servidor.
- **Polling consciente de visibilidade:** `TimelineAlertsCommunicationPanel.tsx` ignora ciclos de polling de 8 segundos enquanto `document.hidden === true`.

---

## 8. Otimização de Desempenho e Carregamento Sob Demanda (Subfase 360.13.6)

Medições reais coletadas em Playwright na suíte `tests/v3-portfolio-360-e2e.test.mjs`:
- **Abertura da visão 360° da empresa (`PERF_OPEN_COMPANY`):** reduzido de **13** para **6 requisições iniciais** (`elapsed_ms=252` na execução final; domínios secundários `people`, `owners`, `evaluations`, `rankingHistory`, `timeline`, `messages`, `engagement` carregados sob demanda conforme a aba acessada).
- **Envio de mensagem (`PERF_SEND_MESSAGE`):** reduzido de **14** para **2 requisições** (POST da mensagem + atualização escopada ao domínio de relacionamento/mensagens).

---

## 9. Consolidação de Serviços e Infraestrutura HTTP (Subfase 360.13.7)

Concentrados em `frontend/src/services/apiClient.ts` os utilitários compartilhados (`getSelectedAccountSlot`, `buildAuthenticatedFileUrl`, `isAbortError`, `isApiAuthError`, `isApiForbiddenError`, `isApiConflictError`, `formatApiError`, `optionalRequest`), eliminando duplicações em `portfolioService.ts` e padronizando o comportamento entre módulos React + TypeScript.

---

## 10. Resumo Consolidado da Bateria Final de Verificações

Todas as verificações abaixo foram executadas **após a última edição de código/CSS**:

| Comando | Resultado | Escopo / Evidência |
|---|---|---|
| `npm run frontend:v3:typecheck` | **PASS (exit 0)** | `tsc --noEmit` sem erros |
| `npm run frontend:v3:lint` | **PASS (exit 0)** | ESLint em `frontend/src/**/*.{ts,tsx}` e `vite.config.ts` |
| `npm run frontend:verify` | **PASS (exit 0)** | `OK: 12 páginas, 76 scripts e referências locais conferidos.` |
| `npm run build` | **PASS (exit 0)** | `dist/v3/v3-acompanhamento-360.html` e shell ADTIS compilados |
| `npm run test:disec:portfolio` | **PASS (19/19)** | Impacto, API, UI e escopo semântico DISEC |
| `npm run test:v3` | **PASS (3/3)** | Fundação TSX, sessão e equivalência visual |
| `npm run test:v3:360` | **PASS (7/7)** | Unitários (3), E2E + Bridge (2), Visual 17 abas × 8 resoluções (2) |
| `npm run test:v3:360:pg` | **PASS (27/27)** | Container PostgreSQL 18 descartável (`disposed: true`) |
| `npm test` | **PASS (345/345)** | Suíte principal completa da plataforma |
| Servidor referência `:4173` | **HTTP 200** | `http://localhost:4173/pages/acompanhamento-360.html` validado |

---

## 11. Verificação de Preservação do Legado e Migrações

Comando executado: `git diff 3575ac7 --stat -- frontend/pages/acompanhamento-360.html frontend/src/panels/acompanhamento-360 db`  
**Resultado:** saída vazia (`0` alterações no HTML/painel legado do 360° e `0` alterações nas migrações históricas `db/`).

---

## 12. Inventário de Arquivos Alterados/Criados na Missão 360.13

- `frontend/index.html` (inclusão única do script de ponte `v3-portfolio-bridge.js`)
- `frontend/src/shell/scripts/v3-portfolio-bridge.js` *(novo)*
- `frontend/src/services/apiClient.ts`
- `frontend/src/features/portfolio/Portfolio360App.tsx`
- `frontend/src/features/portfolio/portfolioService.ts`
- `frontend/src/features/portfolio/components/DocumentsMeetingsPanel.tsx`
- `frontend/src/features/portfolio/components/TimelineAlertsCommunicationPanel.tsx`
- `frontend/src/styles/portfolio-360-v3.css`
- `package.json`
- `scripts/test-v2-disposable.mjs`
- `tests/v3-portfolio-360-unit.test.mjs`
- `tests/v3-portfolio-360-visual.test.mjs`
- `tests/v3-portfolio-360-e2e.test.mjs`
- `tests/v3-portfolio-360-postgres.mjs` *(novo)*
- `docs/ADTIS-V3-360-13-HOMOLOGACAO-OFICIAL.md` *(este relatório)*

---

## 13. Histórico de Commits na Branch `ADTIS-V3`

- `66c26c7` — `fix(v3-360): correct document upload API contract and enterprise portal navigation (360.13.1)`
- `b6a22b9` — `perf(v3-360): harden capabilities, stale-async guards, service consolidation, and lazy loading (360.13.5-7)`
- `5b183eb` — `feat(v3-360): add reversible V3 portfolio shell integration and sync bridge (360.13.4)`
- `b57cb05` — `test(v3-360): validate all 27 journeys with real disposable PostgreSQL 18 (360.13.2)`
- `6070cdc` — `test(v3-360): extend visual parity across 17 views and 8 resolutions (360.13.3)`
- Commit de documentação consolidada (`360.13` report): registrado na sequência imediata desta emissão.

---

## 14. Limitações Conhecidas e Riscos Residuais

- **Modo visual com mocks controlados:** `tests/v3-portfolio-360-visual.test.mjs` utiliza dados simulados em rota HTTP interceptada apenas no teste estático visual para isolar as 17 visões; no runtime autenticado real e em `tests/v3-portfolio-360-postgres.mjs`, zero dados fictícios são utilizados.
- **Ativação gradual em `/`:** a rota principal `/` mantém o legado `/pages/acompanhamento-360.html` como fallback padrão até decisão de virada padrão via `window.adtisPortfolioV3` ou `?v3_portfolio=1`.

---

## 15. Recomendações de Operação e Virada Controlada

1. Realizar pilotagem interna acessando `/?v3_portfolio=1#acompanhamento-empresarial`.
2. Após período de validação com analistas e gestores sem ocorrências, inverter o default da flag em `v3-portfolio-bridge.js` mantendo `?v3_portfolio=0` disponível como rollback instantâneo.
3. Remover o painel legado de `acompanhamento-360` somente após ciclo completo de operação com o V3 como padrão.

---

## 16. Roadmap Proposto para a Próxima Fase — Migração da **Visão Geral** para React + TypeScript

*(Planejamento proposto para execução posterior; nenhuma implementação da Visão Geral foi iniciada nesta missão.)*

### Objetivo
Migrar gradualmente o dashboard **Visão Geral** de JavaScript legado para React + TypeScript reutilizando a infraestrutura consolidada do V3 (`apiClient.ts`, `OverviewKpiGrid`, tokens CSS `#14574B`/`#0E3A34`/`#F1F5F3`, Plus Jakarta Sans e ponte reversível no shell), com zero alteração visual frente à referência da porta `4173`.

### Subfases Recomendadas
1. **VG.1 — Auditoria funcional e mapeamento de contratos:** inventariar todos os blocos, KPIs, gráficos, filtros e ações da Visão Geral atual em `frontend/index.html`, `overview-controller.js` e endpoints (`/api/v2/dashboard`, `/api/startups`, `/api/analyses`, `/api/v2/ranking`, `/api/workflow/intelligence`).
2. **VG.2 — Tipagem e serviço de dados (`overviewService.ts`):** definir interfaces estritas e consultas sob demanda reutilizando `requestJson`, `optionalRequest` e tratadores de `401`/`403` de `apiClient.ts`.
3. **VG.3 — Componentização modular em TSX:** reaproveitar `OverviewKpiGrid` / `OverviewKpiCard` / `OverviewKpiSparkline` existentes e extrair cartões analíticos, distribuição por vertical/trilha, agenda/pendências e acessos rápidos preservando dimensões, bordas e cores exatas.
4. **VG.4 — Navegação cruzada e capacidades:** integrar ações de drill-down para `#central-analise`, `#ranking-geral` e `#acompanhamento-empresarial` respeitando estritamente o escopo da sessão autenticada (sem dados demo).
5. **VG.5 — Integração reversível no shell (`?v3_overview=1|0`):** seguir o mesmo padrão de `v3-portfolio-bridge.js` com fallback imediato para a implementação atual.
6. **VG.6 — Homologação visual (`1366x768`, `1440x900`, `390x844`, `320x640`, `2560x1440`) + E2E em PostgreSQL 18 descartável:** garantir paridade com a porta `4173` e ausência de regressões na suíte principal antes de avançar para Central de Análises ou Ranking DISEC.
