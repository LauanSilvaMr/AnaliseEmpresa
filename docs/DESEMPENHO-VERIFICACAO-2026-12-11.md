# Verificação de desempenho — 11/12/2026

Executada aproximadamente 22h53–22h56 (America/Fortaleza). Código observado: HEAD `7cdf9e8`, com alterações locais preexistentes. Não houve alteração de código funcional, deploy, migração, reinício operacional ou carga sobre banco de produção.

## Conclusão

Existem oportunidades concretas de otimização na arquitetura atual. Não foi demonstrada necessidade de Rust. Priorizar redução de requisições na tela de empresas e compartilhamento do cálculo de Analytics antes de avaliar outra linguagem.

## Estado atualizado

`npm run server:check` retornou 3 OK, 1 AVISO e zero falhas. Node, Go e worker locais READY; PostgreSQL com TLS e catálogos conferidos. A migração pendente e os serviços locais indisponíveis da auditoria anterior já não aparecem como problemas nesta execução. Não foi esta auditoria que aplicou essa atualização.

O aviso permanece em e-mail; configuração não comprova entrega externa. O diagnóstico rápido não reexecuta os testes de navegador nem a suíte completa.

Railway: environment-status novamente informa Offline para ADTIS-Core, ADTIS-Filho, Postgres e Postgres-0upU em ADTIS-TESTES e ADTIS-Formulario em ADTIS-Captacao. Nenhum deploy ativo ou operação staged/applying. Não foi possível medir experiência autenticada hospedada com esses serviços operacionais.

Relatório atual: `.local/diagnostics/2026-12-12T01-54-06-161Z-df53a565/report.json`.

## Evidências e prioridades

### 1. Empresas: 36 chamadas na abertura com 30 encaminhadas

**Reproduzido em Chromium local com APIs interceptadas.** A sonda aproveita a montagem e fixtures de `tests/dash-geral-browser.test.mjs`, substitui a lista por 30 leads convertidos sintéticos e encerra após a tela indicar dados carregados.

Contagem observada:

- 1 chamada de sessão;
- 1 lista de empresas;
- 1 lista de cadastros;
- 2 chamadas de analítica do Filho;
- 1 conexão de eventos;
- 30 chamadas individuais de oportunidades;
- total: **36**, sem erros JavaScript capturados.

`web-analytics/src/modules/empresas/DashGeralPage.tsx:93` faz quatro leituras paralelas. Depois, linha 101, aguarda até 30 detalhes de oportunidades antes de atualizar o estado da tela. Portanto há duas ondas dependentes de rede; Promise.all não elimina a segunda espera.

**Adaptação prioritária:** devolver companyId/companyName na listagem já existente, respeitando as mesmas permissões, para dispensar os detalhes individuais. A meta de 36 para aproximadamente 6 chamadas nesse cenário é uma hipótese de implementação, ainda não executada. Renderizar as fontes já disponíveis sem esperar a vinculação complementar também pode diminuir a espera percebida.

Evidência: `.local/performance-audit/requests-probe.mjs` e `requests-probe.log`. O tempo total do runner não é latência da aplicação em produção. APIs interceptadas não homologam o backend.

### 2. Analytics: cálculo síncrono repetido por cliente SSE

**Observado no código:** `server/analytics/analyticsHandler.ts:276` percorre clientes SSE e calcula `buildSnapshotWithTransport` separadamente para cada cliente que precisa atualizar. Mesmo filtros iguais repetem o cálculo. O debounce existente de 600 ms agrupa eventos, mas não compartilha resultados entre clientes.

**Medição sintética local:** buildSnapshot com 4.000 eventos page_view, zero sessões no store, cinco aquecimentos e 30 amostras:

| Medida | Tempo |
| --- | ---: |
| Mediana | 71,19 ms |
| p95 | 83,16 ms |
| Máximo | 93,01 ms |

Os 4.000 eventos correspondem ao limite de retenção em memória observado em AnalyticsStore. O teste constrói dados diretamente em memória; não inclui ingestão, PostgreSQL, rede, serialização SSE ou usuários reais. Não representa p95 de uma API nem capacidade de produção.

**Adaptação prioritária:** compartilhar o snapshot por cursor e filtros equivalentes em uma rodada de broadcast; incluir fuso e todos os filtros na chave e preservar autorização e escopo. Em seguida perfilar as agregações e reduzir passagens repetidas sobre os eventos. Se ainda houver bloqueio relevante, comparar worker threads ou o motor Go existente com os mesmos resultados e carga.

Evidência: `.local/performance-audit/snapshot-result.json`; módulo compilado somente para a sonda em `snapshot-bench.mjs`.

### 3. Consulta de empresas sem paginação global

**Observado no código, custo ainda não medido:** `server/repository.mjs:217` lista empresas com múltiplos LATERAL/subconsultas de documentos, planos, tarefas, entrevistas, avaliações e históricos. O SELECT externo não possui LIMIT/paginação; LIMITs internos escolhem detalhes de cada empresa.

**Experimento necessário:** medir plano com EXPLAIN (ANALYZE, BUFFERS) em banco descartável com volumes representativos e permissões equivalentes; conferir payload e custo por quantidade de empresas. Não há evidência para afirmar índice ausente: o catálogo já contém vários índices relacionados.

Depois da medição, avaliar resposta resumida/paginada para a lista e detalhes sob demanda, preservando contagens globais, exportações, filtros, ordenação e isolamento de dados dos consumidores atuais.

### 4. Assets: tamanho e trabalho na primeira requisição

Tamanhos dos artefatos existentes, sem novo build:

| Arquivo | Bytes brutos | Bytes gzip calculados localmente |
| --- | ---: | ---: |
| vendor React | 218.254 | 67.411 |
| integrações live.js | 313.274 | 89.887 |
| CSS acompanhamento | 301.153 | 60.034 |
| CSS ranking | 285.409 | 56.444 |
| módulo DashGeralPage | 106.017 | 30.494 |

Gzip calculado não é medição de transferência HTTP. Nem todos esses arquivos são carregados juntos. O frontend React já usa lazy loading; o servidor já possui cache de assets, ETag e compressão Brotli/gzip. Não propor essas funções como se estivessem ausentes.

**Observado:** `server/frontend.mjs:165` faz Brotli e gzip síncronos no primeiro acesso a cada arquivo sem cache. Isso pode aumentar o custo de abertura após restart; ainda não foi medido. Avaliar pré-compressão no build e redução de CSS/JS por painel, verificando a imagem final e preservando os painéis aprovados.

Evidência: `.local/performance-audit/assets.json`.

### 5. Python e Rust

O simulador `server/disec-portfolio-impact.mjs` inicia Python e usa arquivos temporários por simulação. Já possui limite de concorrência (2), entrada e tempo. Seu custo não foi medido nesta rodada; não justifica reescrita por si só. Seria necessário separar tempo de startup, serialização, disco e cálculo.

Não foram executados benchmarks Rust. O benchmark Node/Go histórico do projeto é laboratório limitado e não serve como previsão do ganho dessas alterações. A decisão de linguagem deve vir depois da medição do caminho que continuar caro.

## Ordem prática

1. Reduzir as consultas individuais de oportunidades no Painel de Empresas.
2. Compartilhar o cálculo de snapshots entre clientes equivalentes, com escopo seguro.
3. Medir e otimizar SQL e payload das empresas em banco descartável representativo.
4. Medir abertura a frio/quente e reduzir o custo de assets quando comprovado.
5. Repetir os cenários com os mesmos dados e medir carregamento, p95 da API, CPU, memória e erros. Só então comparar trechos específicos em Go/Rust, se necessário.

Não existe orçamento de desempenho aprovado nem amostra de campo nesta rodada. As medições acima definem referências de laboratório; não são promessa de ganho para o usuário final.
