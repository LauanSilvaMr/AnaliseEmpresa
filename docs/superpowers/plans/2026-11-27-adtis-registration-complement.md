# Complemento cadastral Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pedir e responder complementos sem conceder acesso antes da aprovação.
**Architecture:** Migração075 com histórico e autoridade privada baseada na074; rotas públicas limitadas e rota administrativa governada; interfaces existentes.
**Tech Stack:** Node.js22, PostgreSQL16/18, JavaScript, Playwright.
**Spec:** docs/superpowers/specs/2026-11-27-adtis-registration-complement-design.md

## Global Constraints

Somente branch feat/adtis-v2-functional-completion-superpowers. Preservar .env.local, credenciais, lsnADMIN e dados do banco local. Aplicar075 localmente somente após backup restaurado, ensaio e comparação de preservação. Testes destrutivos só no runner descartável. Não ampliar48h ou afrouxar MFA/autorização. Sem envio real, DNS, Actions, PR, merge ou deploy.

## Review Focus

Prova histórica consumida não equivale a OTP atualmente válido; link precisa estar vigente. Resposta não pode ativar conta. Justificativa interna não pode vazar no histórico público. Concorrência/replay não pode duplicar notificação/rodada. Resposta atrasada após pagehide não pode reconstruir conteúdo privado.

### Task1: Contrato persistente/API

Files: db/075_registration_complement.sql, catálogos e grants/instaladores; server/access-api.mjs, operations-api.mjs, authorization.mjs; tests/v2-registration-complement.mjs; scripts/test-v2-disposable.mjs.

- [x] Escrever teste de pedido/resposta/decisão e negativos, executar e observar falha por rota ausente.
- [x] Implementar funções privadas de autoridade, histórico, pedido, resposta, proteção da reativação; notificação/auditoria atômicas; rotas e allowlists.
- [x] Executar integração focada e corrigir somente falhas comprovadas.

### Task2: Interface e publicação

Files: frontend/src/access/access.js, integrations/live.js, panels/gestao-pessoas/scripts/script-15.js e script-16.js, API/OpenAPI/matriz/progresso.

- [x] Acrescentar cenário real de navegador que falha sem formulário/ação administrativa.
- [x] Implementar histórico, pedido administrativo e resposta pública nas superfícies existentes com descarte de callbacks antigos.
- [x] Executar navegador desktop/celular, acompanhamento/cadastro e instaladores16/18 sem builders concorrentes.
- [ ] Revisar mudança, registrar evidências/limites, commit e push com confirmação remota na branch autorizada.

Ruling: encerramento justificado adicionado após builder-check para impedir fila sem saída se o link expirar com complemento aberto. Não renova autoridade nem aprova cadastro. Atualizar cached_response, filtro fechado histórico066 e contagem de pendências.

RED HTTP401 na rota de histórico ausente; RED navegador sem Solicitar complemento. Primeira validação de detalhes encontrou teste clicando enquanto a atualização ainda reconstruía a lista; sincronizado com resposta real de listagem e readiness existente. O teste final completo passou. Evidência final focada run-2026-11-27T19-03-10.223Z-c683e4c7; instaladores16/18 aprovados e descartados;326testes principais aprovados. Atualização local074→075 com backup/restore/ensaio e100tabelas preservadas, diagnóstico completo aprovado. Sem envio externo ou deploy.

Regressões finais PASS e disposed=true: tracking:run-2026-11-27T19-04-11.856Z-157b20b6; accounts:run-2026-11-27T19-04-49.634Z-c36af257; metrics:run-2026-11-27T19-06-27.360Z-fb067358; capture:run-2026-11-27T19-07-00.888Z-d8710370. Revisão final de código/documentação sem bloqueadores.
