# Metodologia DISEC completa Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Aplicar o esboço de14/12/2026 mantendo versões anteriores e controles auditáveis.
**Architecture:** Motor puro compartilhado + extensão autenticada para catálogos/termos/pós-avaliação + integração às avaliações e à Central existentes. Nova política versionada, sem mudar fluxos antigos.
**Tech Stack:** Node ESM, PostgreSQL/RLS, React/TypeScript, Playwright.
**Spec:** docs/superpowers/specs/2026-12-14-metodologia-completa-design.md

## Global Constraints

Sem IA, sem respostas inventadas, sem assinatura gov.br simulada. Pesos40/40/20; cortes60; escala1–5; cobertura70%; confiança60/30%; uma reunião; prazo documental5dias úteis; contestação15dias configurável; validade12meses. Notas altas com evidência verificável. Não alterar configurações antigas em lugar.

## Review Focus

- Dados ausentes não viram notas baixas; evidência declarada não sustenta4/5.
- Payload adulterado não altera Maturidade sem ponto a confirmar/justificativa.
- Usuário não assina/aceita em nome de outro; assinatura trava retrato até reabertura auditada.
- Nova versão não quebra N1 por questionário nem N2b em métodos anteriores.
- Catálogos vazios/referência removida bloqueiam notas altas sem inventar persona/demanda.

## Tasks

- [ ] 1. Motor puro: `shared/disec-completo.mjs` e `.d.mts`, testes `tests/disec-completo.test.mjs`. Expor `metodoCompleto(base)`, `isMetodoCompleto(method)`, `calcularPesquisa(payload,method)`, `pendenciasReuniao(payload,method,{n1,catalogs,now})`, `validarMaturidadeN2(payload,n1,method)`, `proximosPassos(payload,method)`. N1 payload={scores,indicios,riscos}; scores têm consultas[{fonte,url,em}], forca,incerteza; indícios scoresB1/B2/B3/B5 e contexto vertical provável; retorno notas/preliminar/confiança/pontos/riscos. N2 payload inclui `reuniao`={catalogRefs,intention:{request,deadline,owner},schedule:{date,acceptanceId},decisionMaker:{present,name},alignmentReason,minutes,endedAt,pendingDocuments}. Test-first, legado preservado.
- [ ] 2. Persistência complementar: migração114, `server/disec-governance-api.mjs`, `shared/disec-governance.mjs` com testes. Rotas `/api/disec/catalogs`, `/api/analysis-flow/:id/terms` (+ PDF), `/api/analysis-flow/:id/terms/reopen`, `/api/startups/:id/disec-followup`. Exportar handler e helpers de termos/gates para root integrar. Catálogos administrados por admin, assinatura própria com hash de retrato, aceite da data por ator real da empresa, contestação e marcos persistidos com permissões. Nenhuma gravação fora das rotas auditadas/RLS. Não editar `server/app.mjs`, `server/disec.mjs`, `server/analysis-flow-api.mjs` nem catálogo de migrações; root integra.
- [ ] 3. UI: criar `N1PesquisaCompleta.tsx`, `ReuniaoCompleta.tsx`, `GovernancaCompleta.tsx` e tipos auxiliares. Usar APIs existentes de avaliações/fluxo; raiz integra seleção da UI e store. N1 recebe `{l}` e cria/lê rascunho apenas método novo; N2 complemento recebe `{payload,method,n1,onChange,readOnly}`; catálogos/termos por rotas doTask2. Campos indisponíveis sem bloqueios impossíveis na N1. Sem editar arquivos antigos partilhados por outros workers; devolver instruções precisas de integração.
- [ ] 4. Integração (root): validar nova configuração/fases, cálculo preliminar e final, API de avaliação e fluxo, ordenação, uma reunião/pendências, quatro olhos, confirmação/termos, Governança prepara nova versão e conserva histórico. Incorporar escolhas abertas na UI/docs, não fabricar decisão de ativação autenticada.
- [ ] 5. Verificar integração real em banco descartável, regressões, tipos, build, revisão independente, atualizar somente hashes autorizados, reload local. Manter registro do que depende de dados/catálogos reais/credenciais de ativação.
