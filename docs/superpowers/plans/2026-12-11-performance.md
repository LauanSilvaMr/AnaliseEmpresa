# Otimizações de empresas e Analytics — Implementation Plan

> Execução nesta sessão: superpowers:executing-plans, com testes antes das mudanças.

**Goal:** Eliminar as consultas individuais de oportunidades na abertura de Empresas e calcular um snapshot por conjunto de filtros a cada broadcast SSE.

**Architecture:** A função SQL paginada existente recebe duas propriedades aditivas, com a mesma verificação workflow.read do detalhe. O frontend consome esses campos. O compartilhamento de snapshots fica restrito à rodada de broadcast, dentro da mesma instância do handler, sem cache entre usuários/requisições HTTP ou rodadas.

**Tech Stack:** PostgreSQL, Node.js/TypeScript, React, testes Node e Chromium, banco Docker descartável.

**Spec:** docs/DESEMPENHO-VERIFICACAO-2026-12-11.md; usuário autorizou executar as duas prioridades.

## Global Constraints

- Preservar alterações preexistentes, permissões, paginação, ordenação e filtros.
- Não publicar, reiniciar, aplicar migração operacional ou enviar e-mail real.
- Migração aditiva 104, sem alterar migrações anteriores; bundle Analytics regenerado a partir de TypeScript. A 103 foi ocupada por trabalho concorrente, preservado.

## Review Focus

- Leitor de captação sem workflow.read deve receber vínculo nulo.
- Diagnóstico sem vínculo deve continuar listado.
- Listas com mais de 30 encaminhadas devem manter os vínculos autorizados.
- Filtros diferentes, incluindo timezone, não devem compartilhar snapshots.
- Nova rodada deve refletir eventos novos; falha de um socket não deve impedir os demais.

## Tarefa 1 — Vínculo na listagem

- [x] Estender teste isolado do Filho para vínculo autorizado/nulo/negado e conferir falha antes da migração.
- [x] Criar db/104_child_company_projection.sql e registrar no catálogo.
- [x] Remover consultas individuais de DashGeralPage; verificar navegador com 30 e mais encaminhadas, sem chamadas de detalhes.
- [x] Rodar test:child:isolated e registrar resultado e descarte.

## Tarefa 2 — Broadcast compartilhado

- [x] Criar teste SSE com clientes equivalentes/diferentes, contagem real de cálculos e segunda rodada; observar falha.
- [x] Compartilhar snapshot por filtros serializados dentro da rodada, preservando cursores e tratamento individual de sockets.
- [x] Regenerar bundle; repetir regressões de Analytics.

## Validação final

- [x] npm test, tipagem dos dois frontends, build integrado e regressões direcionadas.
- [x] Revisar diff e registrar resultados/limites; sem commit de trabalho alheio e sem push.
