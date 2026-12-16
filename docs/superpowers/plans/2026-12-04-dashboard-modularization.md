# ADTIS: modularização dos 23 dashboards

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Preserve existing local changes.

**Goal:** Implementar os 23 destinos independentes definidos na missão, preservando integralmente os seis painéis aprovados.

**Architecture:** Um registro declarativo define categorias, nomes, hashes, aliases, destino e capacidades. O shell continua responsável pela navegação; os 17 módulos reorganizados são carregados sob demanda em um único host React, com páginas separadas e autorização antes da importação. APIs, dados, workers e streams existentes permanecem as fontes oficiais.

**Tech Stack:** Node.js, JavaScript/TypeScript, React, Vite, PostgreSQL, Go, Playwright, node:test.

**Spec:** `docs/architecture/dashboard-modularization/request.md`

## Global Constraints

- Preservar bytes dos 140 arquivos em `protected-baseline.json`, suas rotas e permissões; alterações compartilhadas apenas de navegação/autenticação necessárias.
- Não rotacionar senha de administrador, não criar perfis, não enviar e-mails reais, não executar automações nem publicar configurações durante os testes.
- Não excluir dados nem editar migrações aplicadas; preservar Sistema Filho e permissões compartilhadas de captacao/questionnaire.
- Horário exibido America/Fortaleza; UTC na persistência. Não fabricar métricas.
- Nenhum deploy externo. Árvore inicial suja e branch de feature registradas; snapshot privado em `.local/modularization-baseline/source`.

## Review Focus

1. URL direta e link legado não podem importar página privilegiada antes da autorização.
2. Alternar módulos encerra SSE/WS/listeners; a entrada inicial não carrega todos os módulos.
3. Remover switcher não pode invalidar cookie legítimo de sessão existente nem recuperação/MFA.
4. Remover captação exclusiva não pode quebrar os links da Central de Análise ou a ingestão externa.
5. Desmembrar administração não pode perder uma ação, filtro, exportação ou confirmação existente.

## Tarefas

- [x] Auditoria inicial: branch/status, snapshot, manifesto de 140 arquivos e capturas dos seis painéis; npm test baseline (461 testes: 449 passaram, 4 falharam, 8 ignorados). Documentar causas existentes.
- [ ] Inventário: consolidar auditorias de identidade, administração, analytics/filho e dependências backend/Go/PostgreSQL.
- [ ] Registro de navegação: criar `frontend/src/shell/dashboard-registry.js` com exatamente 23 módulos, cinco categorias, aliases e capacidade por destino; testar unicidade, URLs, negação e preservação dos seis contratos.
- [ ] Shell: atualizar apenas nav de `frontend/index.html`, `frontend/src/shell/scripts/navegacao.js` e novo CSS da sidebar. Um frame dinâmico carrega apenas o módulo selecionado. Histórico, teclado, deep links e aliases consistentes.
- [ ] Identidade e remoções: remover switcher e controles exclusivos; substituir listagem de contas na continuidade por sessão atual; retirar captação legada exclusiva após auditoria, mantendo o viewer/dados compartilhados.
- [ ] Host e três módulos: dividir `web-analytics/src/App.tsx`, manter GlobalAnalytics com 16 áreas, unificar diagnóstico/analítica e manter Pessoas e Convites separado do protegido Pessoas. Corrigir filtros de período e telemetria fictícia identificados na auditoria.
- [ ] Administração: extrair 14 páginas para `web-analytics/src/modules/admin`, eliminar o contêiner operacional monolítico e preservar todos os loaders, handlers e controles. Componentes comuns apenas para transporte/estado e controles realmente compartilhados.
- [ ] Compatibilidade: backend reconhece URLs novas e redireciona aliases conhecidos; preservar distinção `/diagnostico` público e diagnóstico interno. Nenhuma resposta HTML para API ausente.
- [ ] Verificação: testes unitários, integração em banco descartável quando disponível, 23 rotas no Playwright, matriz de perfis/negação, fingerprint dos protegidos, screenshots antes/depois, build e Go. Medir apenas valores observados e registrar limitações.
- [ ] Entrega: relatório executivo, inventário final, matriz origem/destino, evidências, resultados e pendências; commits sem descartar nem incluir alterações alheias indiscriminadamente.
