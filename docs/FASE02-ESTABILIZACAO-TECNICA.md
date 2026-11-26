# Fase 02 — evidências parciais de estabilização

## Revisão testada pelo operador

`6525ff16d4cbd2d0f301889fb01d3dc6a9d22f4c`. Resultados fornecidos em terminal pelo responsável, não execução direta pelo assistente.

- Host: Debian, Git 2.47.3, Node 22.23.5/npm 10.9.9 e Node 24.22.3/npm 11.19.1 via NVM 0.41.0, Python 3.13.5, Docker 29.10.1, Compose 5.8.0, cliente psql 17.12, OpenSSL 3.5.9.
- npm ci: 36 pacotes instalados, 37 auditados, zero vulnerabilidades conhecidas detectadas; npm audit: zero. Node 24 apresentou aviso allowScripts de esbuild@0.25.12; build passou. Não aprovar scripts indiscriminadamente.
- Frontend/build: 8 páginas, 61 scripts; dist gerado. Node 22: 251/251 suíte principal, 17/17 DISEC portfolio, 5/5 Python DISEC, 7/7 Python Filho. Node 24: 251/251 suíte principal, 17/17 portfolio, build aprovado. Retorno ao Node 22 e git status limpo.
- Docker adtis:phase02-6525ff1: build real, 6/6 testes DISEC com rede desabilitada; Node 22.23.5, Python 3.11.2, ClamAV 1.4.6, uid/gid 1000, armazenamento privado 700 node:node gravável, mktemp OK. Manifest list sha256:5522cb795cb14e984afd9940ab574d17deaac910eabdd94cc323e5fd11ecd1c7. Total 554 execuções aprovadas (inclui repetições), não 554 testes distintos. Sem certificação das assinaturas do ClamAV ou auditoria de CVEs do sistema operacional.
- Banco legado adtis-demo-db-1 (PostgreSQL 17) falhava por certificado TLS ausente, 331 reinicializações. Operador interrompeu o contêiner; volume adtis-demo_postgres_data preservado, integridade e recuperação não verificadas. Diretório de certificados antigo vazio. Não reutilizar ou excluir esse volume para a homologação isolada.

## Revisão documental na branch

HEAD inspecionado: fb2fc887754e05b7b4fd9c81d0bdff53fa34233a. O commit de observabilidade posterior à revisão testada altera código, suíte principal e OpenAPI. Não transferir automaticamente a aprovação de testes ao novo HEAD. Catálogo Node e sequência psql correspondem exatamente aos 65 arquivos SQL numerados; alvo padrão 65. README, guia de banco e instruções do Filho passaram a distinguir migrações de introdução de funcionalidades do alvo completo. Guias de hospedagem, e-mail e instalador self-hosted já informam 065. Nenhuma migração modificada. OpenAPI e scripts de instalação/recuperação consultados quanto a alvos antigos, não equivalendo à homologação integral dos contratos e restauração.

## Gates pendentes

Fase 02 permanece PARCIAL: revisar dependências não utilizadas, imports, scripts e testes legados/arquivos órfãos; confirmar compatibilidade e construção no HEAD atualizado; validar operação isolada sem banco legado, e documentar decisão. Não iniciar fase 03 nem utilizar Actions/deploy. A homologação funcional completa permanece em fases próprias.

## Revalidação e triagem de manutenção

- Revisão 1b00b666dd5fd177d67379bc4d7949e20fb1e7b5: npm ci sem vulnerabilidades detectadas, npm ls --all sem erro obrigatório reportado (opcionais de plataformas e integrações ausentes são esperados), node --check dos JS rastreados sem erro reportado, npm test 252/252 em 2,434 s, build 8 páginas/61 scripts.
- Revisão 2fbaa13c117ad26aa50b755cdaa9ff494f2a2eed: npm ci zero vulnerabilidades detectadas; 12 arquivos complementares executados pelo operador, 32/32 em 0,308 s; motor DISEC Python 8/8 em 0,802 s, portfolio Node/Python 19/19 em 0,827 s. Total acumulado 865 execuções, não casos únicos nem aprovação automática de revisão posterior.
- Build integrado usa scripts/build.mjs e frontend/tools/build.mjs (cópia de arquivos estáticos, inclusive vendor), não Vite. pg é importado por código de acesso ao banco; Playwright é usado nos testes de navegador e Prettier no comando format. Busca por imports exatos de react, react-dom, lucide-react e vite fora de vendor não retornou ocorrências. React/React DOM/lucide-react via npm são candidatos a remoção, não dependências comprovadamente órfãs. Vite ainda é chamado por scripts/test-browser.mjs e declarado em vercel.json. Preservar todas as dependências e vendor nesta alteração; remover somente após prova em build/teste isolado e revisão dos contratos de hospedagem e legado (fase 30). Nenhuma mudança de lockfile.
- Arquivos vazios rastreados na raiz: node e adtis-maturidade@0.1.0. Não apagar sem confirmar ausência de referências; não são evidência de falha do runtime.
- Auditoria de scripts: scripts/test-browser.mjs é executor legado que acessa o banco configurado e inicia Vite; não executar contra banco operacional. scripts/dev.mjs inicia apenas backend, enquanto npm start serve frontend integrado e API autenticada. Não confundir esses comandos.
- 12 arquivos sem referência direta no package.json passam e passam a integrar a lista explícita de npm test: `tests/analysis-queue.test.mjs`, `tests/criteria.test.mjs`, `tests/dashboard-navigation.test.mjs`, `tests/evaluation-metrics.test.mjs`, `tests/input-preflight.test.mjs`, `tests/overview-projection.test.mjs`, `tests/portfolio-360.test.mjs`, `tests/portfolio-access.test.mjs`, `tests/portfolio-tabs.test.mjs`, `tests/ranking-panorama.test.mjs`, `tests/sectors.test.mjs`, `tests/workbench.test.mjs`. A suíte principal esperada contém 284 casos/entradas, sujeito a reexecução na revisão publicada.

### Testes históricos fora da suíte principal

| Grupo | Arquivos | Decisão |
|---|---|---|
| PostgreSQL configurado pelo ambiente | admin-archive, criteria-integration, disec-integration, integration, retention-purge, retention-upgrade | Preservar; não executar genericamente. Importam server/config.mjs e criam bancos via conexão administrativa. Adaptar/reconciliar com executor descartável nas fases 32–33; cobertura legada não homologada. |
| Frontend removido | preview, session-client, workspace | Preservar como referência histórica; imports src/api.js, src/data.js e src/workspace.js não existem; preview também depende de dist/demo-data.json. Reconciliar casos com frontend vigente nas fases 29–33; não contar como aprovados. |
| Complementares ativos | 12 arquivos listados acima | Incluídos no npm test após evidência 32/32. |

Não utilizar `node --test` sem lista explícita nem glob genérico dos testes. Usar scripts npm oficiais e executor descartável para integração. Não houve exclusão de cobertura nem alteração de implementação funcional.

### Fechamento ainda pendente

Reexecutar suíte expandida, testes Python/portfolio e build na revisão final; verificar Node 24 na mesma revisão, reconstruir imagem Docker (agora motor histórico alterado), executar validação real isolada do PostgreSQL/API e registrar evidências. A fase permanece PARCIAL; não iniciar fase 03.
