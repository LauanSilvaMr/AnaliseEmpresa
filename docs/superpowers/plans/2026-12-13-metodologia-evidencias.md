# Fortalecimento da metodologia — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** aplicar requisitos verificáveis, revisão das âncoras e TRL complementar sem mudar avaliações anteriores.

**Architecture:** módulo puro de política versionada, composição da proposta 2026.12.3 e formulário compartilhado N1/N2. Servidor e navegador calculam com a mesma política; ativação exige calibração registrada.

**Tech Stack:** JavaScript ESM, React/TypeScript, PostgreSQL e testes node:test.

**Spec:** docs/superpowers/specs/2026-12-13-metodologia-evidencias-design.md

## Global Constraints

- Manter 13 critérios, pesos 40/40/20, escala 1–5 e corte 60.
- Preservar mudanças anteriores do usuário e histórico imutável.
- Não inventar calibração; não ativar proposta pendente de casos reais.

## Review Focus

- Rascunho incompleto continua salvável.
- Versões antigas conservam cálculo e contrato.
- Patente não atende requisito regulatório.
- Não aplicabilidade exige evidência e não elimina tecnologia essencial.
- Dados complementares sobrevivem ao salvar N1/N2 e reabrir.

### Task 1: política e proposta

**Files:** shared/disec-decision-policy.mjs, shared/disec-metodo-2026-12-3.mjs, shared/disec-method.mjs, tests/disec-decision-policy.test.mjs.

**Interfaces:** `metodoVersao2026123(base)`, `validateDecisionDetails(payload, method)`, `decisionRequirements(payload, method)`, `calibrationError(method)`.

- [x] Escrever e executar testes com falhas dos cenários críticos e legados.
- [x] Implementar política, âncoras e cálculo condicional na versão nova.
- [x] Executar testes novos e regressões relacionadas.

### Task 2: API e interface

**Files:** server/disec.mjs, shared/disec-method.d.mts, frontend/src/features/analyses/components/VerificacaoDecisao.tsx, ModalN1.tsx, ModalN2.tsx, ModalRevisao.tsx, frontend/src/admin/methodology-editor.js, methodology-model.js.

- [x] Persistir e validar detalhes; impedir ativação sem calibração.
- [x] Exibir e editar finalidade, requisitos, regulação/PI, recursos e TRL; preservar payload nas duas fases.
- [x] Oferecer proposta na governança com situação da calibração e diferenças completas.
- [x] Verificar tipos, regressões e API em ambiente isolado.

### Task 3: entrega local

- [x] Documentar aplicação, pendências de calibração e referências NASA.
- [x] Executar build e recarregar servidor local.
- [x] Revisar diferença final e registrar evidências; não ativar uma versão sem calibração real.

## Ledger

- Início: configuração local v2; árvore possui alterações anteriores, inclusive parecer curto e protocolos. Execução na branch existente, preservando essas alterações. Sem commits ou troca de checkout para não misturar trabalho em andamento.
- Task 1: 12 testes novos da política e regressões passaram; testes reproduzem compensação de tecnologia/regulação e ausência de A1. Casos sintéticos não são calibração.
- Ruling: o editor administrativo legado não monta a Governança atual. A preparação/calibração foi integrada a `features/methodology/main.tsx` por `MethodologyProposal.tsx`; alterações exploratórias no editor legado foram removidas.
- Ruling: ausência de calibração real impede ativação da nova régua, como aprovado na conversa. Campos complementares ficam disponíveis em N1/N2 com aviso explícito para versões anteriores.
- Revisão independente: corrigidas dependências de decisão/TRL na prévia N1, exigência de nível TRL declarado e fontes de A4/A5. Nenhuma avaliação local foi recalculada.
- Verificação final: `npm test` — 764 casos, 756 aprovados, 8 ignorados, zero falhas; `frontend:typecheck`, `web-analytics:typecheck` e `npm run build` aprovados. Treze testes novos da política.
- API/navegador/PostgreSQL 18: `node scripts/test-v2-disposable.mjs --methodology-policy-only` aprovado, com ativação sem calibração recusada, proposta na Governança, persistência da N1, validação de campos e conclusão somente com comprovação. Evidências: `docs/testes-isolados/run-2026-12-14T01-41-56.311Z-06532307/EXECUCAO.json`; banco sintético destruído.
- Situação metodológica: calibração de campo não executada; nova régua permanece proposta. A configuração local v2 é preservada. Campos complementares e preparação da proposta disponíveis após build/reload.
