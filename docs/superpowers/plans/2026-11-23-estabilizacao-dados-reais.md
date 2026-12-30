# Estabilização dos dados reais — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Eliminar inconsistências confirmadas na integração do ZIP oficial aos dados reais, preservando integralmente o layout.

**Architecture:** Correção incremental em `frontend/src/integrations/live.js` e no script do Ranking. Rotas PostgreSQL/autorização existentes continuam sendo a fonte única de dados.

**Tech Stack:** JavaScript Node 22, navegador/Playwright, API Node, PostgreSQL.

**Spec:** `docs/superpowers/specs/2026-11-23-conclusao-funcional-adtis2.md`

## Global Constraints

- Sem redesign de CSS, HTML ou componentes aprovados.
- Sem mudanças em Captação e Questionários.
- Sem dados fictícios na aplicação autenticada.
- Sem migrações destrutivas e sem tocar em banco real.
- Branch isolada; não alterar `main`, não fazer merge ou deploy.

## Review Focus

- Resposta opcional 403 versus 500: acesso limitado é esperado; falha interna não deve virar coleção vazia.
- Identificação de vertical desconhecida: não inventar `V6`, `V0` nem mostrar `undefined`.
- Atualização após aprovar usuário: listeners não podem duplicar, recarregamento deve preservar dados.
- Exportação CSV: dados reais, proteção contra fórmulas e autorização no servidor.
- Base vazia: interface não deve voltar a mostrar exemplos demonstrativos.

---

### Task 1: Tratamento de falhas de API

**Files:**
- Modify: `frontend/src/integrations/live.js`: função `optional(path)`
- Create: `tests/adtis-live-adapter.test.mjs`

**Interfaces:**
- Consumes: `request(path)`, objetos de erro `status`.
- Produces: `optional(path)` que retorna `null` somente para status 403/404; propaga erro 401/5xx.

- [ ] Testar em VM com fetch 403, 404, 401 e 500; confirmar resultado esperado.
- [ ] Rodar `node --test tests/adtis-live-adapter.test.mjs`, observar RED para erro 500 oculto.
- [ ] Corrigir a condição de `optional`, mantendo as permissões por dashboard.
- [ ] Rodar `node --test tests/adtis-live-adapter.test.mjs` e confirmar GREEN.
- [ ] Revisar `npm test` e testes do projeto quando o checkout estiver disponível.

### Task 2: Projeção fiel de verticais empresariais

**Files:**
- Modify: `frontend/src/integrations/live.js`: `applyRanking`, `applyPortfolio`.
- Modify: `frontend/src/panels/ranking-geral/scripts/ranking.js`: rótulos de vertical desconhecida.
- Test: `tests/adtis-live-adapter.test.mjs`.

**Interfaces:**
- Consumes: `s.vertical`, `r.vertical` quando canônicos; `s.sector` e `r.sector` apenas para reconhecer códigos existentes.
- Produces: vertical canônica V1...V6 ou vazia para dado desconhecido, sem valores fictícios.

- [ ] Adicionar testes de V4, rótulo explicitamente reconhecido, vertical ausente e nome empresarial.
- [ ] Executar teste RED; observar mapeamento `V6/V0` incorreto.
- [ ] Criar função normalizadora local, sem inferir vertical a partir de setores ambíguos.
- [ ] Tratar vertical não informada no Ranking sem `undefined`.
- [ ] Executar testes GREEN, verificações do frontend e revisão visual.

### Task 3: Unificar atualização e eventos da ponte

**Files:**
- Modify: `frontend/src/integrations/live.js`: `start`, `blockSyntheticWrites`, listener do portfólio, `emptyReal`.
- Test: `tests/adtis-live-adapter.test.mjs`.

**Interfaces:**
- Produces: listener de bloqueio e de portfólio registrado uma única vez, overlay vazio não duplicado/removível após atualização.

- [ ] Testar duas atualizações e retorno de dados após estado vazio.
- [ ] Executar RED e confirmar que atualizações duplicam ouvintes.
- [ ] Corrigir registration/remoção do empty state.
- [ ] Executar GREEN e testar ações não autorizadas.

### Task 4: Exportação oficial do Ranking

**Files:**
- Modify: `frontend/src/panels/ranking-geral/scripts/ranking.js`: `exportCSV`.
- Test: `tests/adtis-live-adapter.test.mjs` e/ou teste de integração de API em `tests/v2-approved-ui-integration.mjs`.

**Interfaces:**
- Consumes: `/api/v2/ranking/export` existente, sessão HttpOnly e autorização no PostgreSQL.
- Produces: download da exportação oficial quando `window.ADTIS_LIVE===true`; fallback de prévia preservado no review estático.

- [ ] Testar que o modo live usa o endpoint autorizado e não gera CSV fictício no browser.
- [ ] Executar RED.
- [ ] Conectar o modo live à exportação real; sem alterações visuais.
- [ ] Executar GREEN e verificar tratamento de erros 401/403/500.

### Task 5: Verificação da entrega

**Files:**
- Test: `tests/adtis-live-adapter.test.mjs`
- Validate: `npm test`, `npm run build`, `npm run test:ui:isolated` quando houver Docker e PostgreSQL de teste.

- [ ] Comparar código final com escopo.
- [ ] Rodar comandos e registrar resultados reais; não presumir êxito de testes indisponíveis.
- [ ] Inspecionar diff, manter `frontend/` visual intacto, confirmar Captação e Questionários intactos.
- [ ] Criar PR rascunho separado, sem merge nem deploy, com limitações documentadas.
