# Otimizações implementadas — 11/12/2026

## Resultado

- Painel de Empresas usa os vínculos empresaId/empresaNome da própria listagem de diagnósticos. As consultas individuais por lead foram removidas.
- A migração aditiva `104_child_company_projection` amplia a função paginada existente, mantendo filtros, ordenação, limite e cursores. ID e nome da empresa só são expostos com `workflow.read`, conforme o contrato do detalhe de oportunidade.
- Analytics calcula um snapshot por conjunto de filtros em cada broadcast SSE. O mapa existe somente durante a rodada: não compartilha cache entre requisições HTTP, instâncias ou rodadas. Inclui timezone e todos os filtros normalizados na chave.
- Bundle Analytics regenerado a partir do TypeScript. Alterações preexistentes e a migração 103 de outro trabalho foram preservadas.

## Evidências

| Verificação | Resultado |
| --- | --- |
| Navegador, 35 encaminhadas | 6 chamadas no carregamento, zero detalhes individuais; vínculo do registro 35 exibido |
| SSE, quatro clientes/dois filtros | Duas construções por rodada em vez de quatro; segunda rodada atualizada; socket com falha não interrompe demais clientes |
| Suíte padrão npm test | 598 aprovados, 8 ignorados, zero falhas |
| Regressões direcionadas Analytics | 13 aprovados, 1 ignorado, zero falhas |
| Tipagem Web Analytics e frontend | Aprovadas |
| Build integrado | Aprovado pelo runner isolado |
| test:child:isolated | Aprovado em PostgreSQL 18 descartável: vínculo autorizado, vínculo nulo, ocultação sem workflow.read, versões, conversão e restauração populada |
| Revisão de código | Sem problemas impeditivos nas mudanças de desempenho |
| git diff --check | Aprovado |

Os testes foram observados falhando antes das mudanças: listagem sem os campos, 30 chamadas individuais no navegador e quatro cálculos SSE para dois conjuntos de filtros. Passaram depois da implementação.

Logs red/green, tipagem e regressões: `.local/performance-audit/`. Manifesto isolado: `docs/testes-isolados/run-2026-12-12T02-01-59.880Z-a6236bdc/EXECUCAO.json`, com descarte confirmado.

A contagem de chamadas foi medida em Chromium com APIs interceptadas; não é homologação de backend. A validação SQL/HTTP separada foi executada no PostgreSQL descartável. O ganho de latência de produção não foi medido; as evidências comprovam redução de trabalho e de chamadas nos cenários executados.

## Atualização operacional pendente

Não houve commit, push, deploy, reinício operacional, envio de e-mail real ou migração do banco operacional. Antes de ativar esta versão, revisar o destino e backup e aplicar o catálogo incluindo a migração 104 por meio do procedimento operacional existente. Não aplicar manualmente apenas a 104 se houver migrações anteriores pendentes.

O catálogo também contém a 103 produzida por trabalho concorrente. Ela não faz parte desta otimização; seu conteúdo deve ser revisado como parte da atualização operacional. O frontend desta versão depende da projeção introduzida pela 104.

Continuam fora deste escopo: paginação/reescrita da consulta geral de empresas, otimização de assets, migração de linguagem, benchmark de carga sustentada e correção das falhas históricas de outros testes de navegador.
