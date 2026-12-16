# ADTIS V3 · Fase 1 — Fundação Arquitetural React + TypeScript (TSX)

**Branch:** `ADTIS-V3`  
**Escopo:** Fase 1 (Fundação React + TypeScript estrito, contratos tipados, primeiro componente TSX em área de homologação isolada e suíte de equivalência visual).  
**Regra absoluta preservada:** Nenhuma alteração visual ou estrutural no layout oficial (`npm run frontend:review` / `http://localhost:4173`).

---

## 1. Arquitetura encontrada na auditoria (Etapa 1)

1. **Inicialização da demonstração e produção:**
   - `npm run frontend:review` inicia `frontend/tools/dev-server.mjs` na porta `4173`, servindo arquivos estáticos de `frontend/` e respondendo `404` para `/api/*`.
   - `frontend/index.html` carrega `Plus Jakarta Sans` e os estilos de `frontend/src/shell/styles/` (`01-visao-geral.css` a `17-administracao.css`, além de `metodologia.css` e `lab.css`).
   - `frontend/src/shell/bootstrap.js` lê `frontend/src/shell/overview-controller.js`, injeta-o em `<script id="adtis-controller" type="text/x-dc">` e carrega `frontend/vendor/dc-runtime.js`.
2. **Uso real de React no sistema legado:**
   - O sistema já utiliza React em runtime (`frontend/vendor/react.production.min.js` e `frontend/vendor/react-dom.production.min.js`) por meio do interpretador `dc-runtime.js`, que transforma o template `<x-dc>` (`<sc-if>`, `<sc-for>`, `{{ ... }}`) e vincula a classe `Component extends DCLogic` definida em `overview-controller.js`.
3. **Comunicação com APIs e controle de estado/permissões:**
   - `frontend/src/integrations/live.js` consulta `/api/session`:
     - Em `404` (servidor estático `frontend:review`), define `window.ADTIS_BRIDGE_STATUS = 'preview'` e mantém os dados demonstrativos (`AMOSTRA`).
     - Em `200`, define `window.ADTIS_LIVE = true`, consulta as APIs autorizadas (`/api/startups`, `/api/metrics?months=12`, `/api/v2/ranking`, etc.) e atualiza a Visão Geral via `window.DISEC.setDados(...)`.
   - A visibilidade de navegação no cliente usa `frontend/src/access/session-ui.js` (`canOpenPage`, `accountRoleLabel`) e `frontend/src/admin/navigation.js` (`adminTabs`), mantendo o backend como autoridade de autorização e regras DISEC.
4. **Painéis em `<iframe>` e build integrado:**
   - Os painéis `Central de Análise`, `Gestão de Pessoas`, `Ranking Geral`, `Acompanhamento 360°` e `Administração Avançada` residem em `frontend/pages/*.html` carregados via `<iframe>` e coordenados por `navegacao.js`, `sincronizar-paineis.js` e `administracao.js`.
   - `frontend/tools/verify.mjs` valida referências locais (`/src/...`, `/pages/...`, `/vendor/...`) em arquivos `.html` de `frontend/` e executa `node --check` em scripts `.js`/`.mjs`.
   - `scripts/build.mjs` executa `frontend/tools/verify.mjs`, `frontend/tools/build.mjs` e publica `dist/` com `.adtis-build.json` (`mode: "integrated"`).

---

## 2. Problemas e riscos identificados

1. **Template `<x-dc>` pré-montagem gera erros SVG no console:** Antes de `dc-runtime.js` substituir os placeholders (`{{ ev.band }}`, `{{ dm.r25 }}`), o navegador tenta analisar os atributos SVG literais e registra erros no console (`Error: <path> attribute d: ...` / `<polygon> attribute points: ...`).
2. **Dependências globais implícitas:** Estado e comunicação entre módulos dependem de propriedades em `window` (`DISEC`, `DISEC_DADOS`, `ADTIS_LIVE`, `ADTIS_BRIDGE_STATUS`, `adtisApiReal`, `adtisMostrarPainel`, `adtisRevalidateNavigation`, `adtisInvalidatePanels`) e eventos `postMessage` / `CustomEvent`.
3. **Ausência de verificação estática de tipos:** Os controladores JS e o adaptador `live.js` (~2.959 linhas) não possuíam contratos TypeScript nem ESLint.
4. **Botão `.adtis-sidebar-toggle` estático no HTML legado:** O HTML e o CSS da Visão Geral possuem `.adtis-sidebar-toggle` e `.adtis-workspace.adtis-is-collapsed`, mas não há listener JS associado no bundle legado extraído (preservado sem alterações nesta fase).
5. **Conflito potencial de portas e build:** Era necessário manter `4173` exclusiva para `npm run frontend:review` e garantir que `npm run build` continuasse gerando `dist/index.html` intacto enquanto publica os novos artefatos TSX em `dist/v3/`.

---

## 3. Organização modular proposta e implantada

Estrutura criada em `frontend/src/` em coexistência com os módulos legados (nenhum arquivo legado foi movido ou alterado):

```text
frontend/
  v3-homologacao.html            # Ponto de entrada isolado da homologação TSX
  src/
    vite-env.d.ts                # Tipos de cliente Vite (imports CSS)
    app/
      HomologationApp.tsx        # Shell isolado para homologação de componentes TSX
      homologation-main.tsx      # Montagem React 19 (StrictMode)
    components/
      data-display/
        OverviewKpiCard.tsx      # Primeiro componente TSX (OverviewKpiCard + OverviewKpiGrid)
        OverviewKpiSparkline.tsx # Sparklines SVG da demonstração com IDs isolados (useId)
        index.ts
      layout/index.ts            # Reservado para Fase 2+
      navigation/index.ts        # Reservado para Fase 2+
      forms/index.ts             # Reservado para Fase 2+
      feedback/index.ts          # Reservado para Fase 2+
    features/
      overview/
        overviewKpiPresets.ts    # Mapeamento puro OverviewIndicators -> OverviewKpiCardModel[]
        index.ts
      analyses/index.ts          # Reservado para fases futuras
      ranking/index.ts           # Reservado para fases futuras
      portfolio/index.ts         # Reservado para fases futuras
      people/index.ts            # Reservado para fases futuras
      administration/index.ts    # Reservado para fases futuras
      enterprise/index.ts        # Reservado para fases futuras
    hooks/
      useAsyncState.ts           # Hook tipado para ciclos idle/loading/success/error com AbortController
      index.ts
    services/
      apiClient.ts               # Cliente HTTP same-origin tipado (delega a window.adtisApiReal quando presente)
      sessionService.ts          # Utilitários tipados de apresentação (espelho de access/session-ui.js)
      index.ts
    types/
      async.ts
      company.ts
      indicators.ts
      navigation.ts
      service.ts
      session.ts
      index.ts
    styles/
      homologation.css           # Estilos prefixados (.adtis-v3-homolog-*) apenas da barra técnica
```

---

## 4. Arquivos criados e modificados

### Criados
- Configuração raiz: `tsconfig.json`, `vite.config.ts`, `eslint.config.mjs`
- Entrada e estilos V3: `frontend/v3-homologacao.html`, `frontend/src/vite-env.d.ts`, `frontend/src/styles/homologation.css`
- Aplicação de homologação: `frontend/src/app/HomologationApp.tsx`, `frontend/src/app/homologation-main.tsx`
- Primeiro componente TSX e presets: `frontend/src/components/data-display/OverviewKpiCard.tsx`, `frontend/src/components/data-display/OverviewKpiSparkline.tsx`, `frontend/src/components/data-display/index.ts`, `frontend/src/features/overview/overviewKpiPresets.ts`, `frontend/src/features/overview/index.ts`
- Contratos, serviços e hooks: `frontend/src/types/{async,company,indicators,navigation,service,session,index}.ts`, `frontend/src/services/{apiClient,sessionService,index}.ts`, `frontend/src/hooks/{useAsyncState,index}.ts`
- Barrels reservados: `frontend/src/components/{layout,navigation,forms,feedback}/index.ts`, `frontend/src/features/{analyses,ranking,portfolio,people,administration,enterprise}/index.ts`
- Testes V3: `tests/v3-foundation.test.mjs`, `tests/v3-visual-equivalence.test.mjs`
- Documentação: `docs/ADTIS-V3-FASE1-FUNDACAO-REACT-TSX.md`

### Modificados
- `package.json` e `package-lock.json`: adição das `devDependencies` de tipagem/lint/plugin React e scripts `frontend:v3:dev`, `frontend:v3:build`, `frontend:v3:typecheck`, `frontend:v3:lint` e `test:v3`.
- `scripts/build.mjs`: execução adicional de `vite build` após o build legado de `frontend/`, gerando `dist/v3/` sem alterar `dist/index.html` nem `frontend/tools/`.

### Intocados (verificado via `git diff cbb6083`)
- `frontend/index.html`, `frontend/src/shell/**`, `frontend/src/integrations/**`, `frontend/src/panels/**`, `frontend/pages/**`, `frontend/vendor/**`, `server/**`, `shared/**`, `db/**`.

---

## 5. Dependências utilizadas

- **Reutilizadas do projeto:** `react` (`^19.0.0`, instalado `19.3.1`), `react-dom` (`^19.0.0`, instalado `19.3.1`), `vite` (`^6.1.0`, instalado `6.4.5` com `esbuild`), `lucide-react` (`^0.468.0`), `playwright` (`^1.64.1`).
- **Adicionadas em `devDependencies`:**
  - `typescript` (`^6.0.3`)
  - `@types/react` (`^19.3.3`) e `@types/react-dom` (`^19.3.0`)
  - `@types/node` (para tipagem de `vite.config.ts`)
  - `@vitejs/plugin-react` (`^4.7.0`, compatível com `vite@^6.0.0`)
  - `eslint` (`^9.39.5`), `@eslint/js` (`^9.39.5`), `typescript-eslint` (`^8.74.0`), `eslint-plugin-react-hooks` (`^7.1.1`)

---

## 6. Testes executados e resultados

Todos os comandos abaixo foram executados após a conclusão da implementação e dos testes:

| Verificação | Comando | Resultado observado |
|---|---|---|
| TypeScript estrito | `npm run frontend:v3:typecheck` | Passou (`tsc --noEmit`, 0 erros) |
| ESLint V3 | `npm run frontend:v3:lint` | Passou (0 erros/avisos) |
| Verificação estática legada | `npm run frontend:verify` | Passou (`OK: 11 páginas, 75 scripts e referências locais conferidos.`) |
| Build estático legado | `npm run frontend:build` | Passou (`frontend/dist` gerado) |
| Build integrado + Vite V3 | `npm run build` | Passou (`dist/` + `dist/v3/v3-homologacao.html`, CSS 47,83 kB, JS 229,69 kB) |
| Servidor oficial de revisão | `npm run frontend:review` (`http://localhost:4173`) | HTTP 200 em `/` (`Visão Geral DISEC`) e `/src/shell/overview-controller.js` |
| Suíte existente do repositório | `npm test` | Passou (**345/345** testes, 0 falhas) |
| Suíte V3 (unidade + equivalência visual Playwright) | `npm run test:v3` | Passou (**3/3** testes, 0 falhas) |

### Evidências de equivalência visual (`tests/v3-visual-equivalence.test.mjs`)
- Comparação automatizada em Chromium headless nos viewports `1366×768`, `1440×900`, `1024×768` e `390×844` entre `/` (legado em modo `preview`) e `/v3/v3-homologacao.html` (TSX).
- Verificados para os 4 cartões KPI: largura e altura (`<= 1,5 px`), `padding`, `gap`, `borderRadius`, `backgroundColor`, `borderTopColor`, `boxShadow`, tipografia e cores de `.lbl`, `.pill` e `.kpi`, altura do `svg` sparkline no modo `demo` e altura de `40px` com nota `"Histórico ainda indisponível"` no modo `real`.
- Navegação legada (`visao` → `analises` → `ranking` → `visao`) validada sem erros de execução; homologação V3 validada com zero erros de console/página e alternância `demo`/`real` e recolhimento da barra lateral.

---

## 7. Limitações da Fase 1

- `OverviewKpiCard` / `OverviewKpiGrid` operam atualmente na superfície isolada `/v3/v3-homologacao.html` (e `vite dev` na porta `4174`), sem substituir ainda os cartões renderizados por `dc-runtime.js` em `frontend/index.html`.
- Os módulos em `frontend/src/components/{layout,navigation,forms,feedback}` e `frontend/src/features/{analyses,ranking,portfolio,people,administration,enterprise}` são pontos de ancoragem estruturais (`export {}`) preparados para as próximas fases.
- Em ambiente offline sem acesso externo, a fonte `Plus Jakarta Sans` do Google Fonts recai no fallback local (`system-ui, sans-serif`) tanto no legado quanto na homologação.

---

## 8. Componentes que permanecem no sistema legado

- Todo o shell de `frontend/index.html`, `frontend/src/shell/overview-controller.js`, `frontend/src/shell/bootstrap.js`, `frontend/src/shell/scripts/*`, `frontend/vendor/dc-runtime.js` e folhas `frontend/src/shell/styles/*`.
- Toda a camada de integração autenticada (`frontend/src/integrations/live.js`) e páginas auxiliares (`frontend/src/access/*`, `frontend/src/admin/*`, `frontend/src/innovation/*`, `frontend/src/portal/*`).
- Todos os demais painéis em `iframe`: Central de Análises (`analises.html`), Gestão de Pessoas (`gestao-pessoas.html`), Ranking Geral (`ranking-geral.html`), Acompanhamento 360° (`acompanhamento-360.html`), Administração Avançada (`administracao-avancada.html`) e Portal Empresa (`portal-empresa.html`).

---

## 9. Próxima fase recomendada (Fase 2)

1. Introduzir um ponto de montagem/ponte incremental opcional na Visão Geral (atrás de flag ou substituição controlada de slot) mantendo `window.DISEC_DADOS` / `window.ADTIS_LIVE` compatíveis, validando paridade visual completa da seção de KPIs dentro do shell principal.
2. Migrar progressivamente os próximos blocos de baixo acoplamento da Visão Geral em TSX (`HeroSummary`, `RankingHighlightsCard`, `RecentActivityCard`) com testes de equivalência visual por seção antes de desativar qualquer trecho do template `<x-dc>`.
