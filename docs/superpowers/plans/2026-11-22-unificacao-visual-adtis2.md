# ADTIS 2.0 — Implementation Plan: integração visual inicial

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (- [ ]) syntax for tracking.

**Goal:** Modernizar a interface e conectar Acompanhamento 360° ao backend existente.
**Architecture:** Desenvolvimento aditivo em branch isolada, aproveitando API, React e PostgreSQL de feat/adtis-v2.
**Tech Stack:** React 19, Node 22, CSS, PostgreSQL.
**Spec:** docs/superpowers/specs/2026-11-22-unificacao-visual-adtis2.md

## Global Constraints
Não tocar em banco real ou credenciais, não forjar dados DISEC, não alterar permissões da API, não mesclar automaticamente branches divergentes.

## Review Focus
Empresa sem aprovação não tem nota; conta sem startup.read não abre carteira; troca de empresa preserva seleção; erro de API não gera dados fictícios; mobile e contraste precisam de inspeção.

### Task 1: Adapter de carteira
**Files:** shared/portfolio-360.mjs, tests/portfolio-360.test.mjs.
**Interfaces:** buildPortfolio(items), filterPortfolio(rows,term), selectPortfolioCompany(rows,id).
- [x] RED: importação do modelo inexistente falhou.
- [x] GREEN: quatro testes locais passaram.
- [x] Commit incremental.

### Task 2: Política de acesso e navegação
**Files:** shared/access-experience.mjs, tests/portfolio-access.test.mjs, src/main.jsx.
- [x] RED: a rota nova não era autorizada.
- [x] GREEN: permissão startup.read interna testada.
- [x] Novo item no menu e renderização React.

### Task 3: Acompanhamento funcional
**Files:** src/Portfolio360.jsx, src/StaffOperations.jsx.
- [x] Consultar somente /startups autenticado, selecionar e pesquisar empresa.
- [x] Reusar perfil, planos, documentos e reavaliações operacionais.
- [x] Preservar ID selecionado durante carregamento.
- [ ] Homologação no navegador e integração com API real.

### Task 4: Visual institucional
**Files:** src/adtis-2-premium.css, src/main.jsx.
- [x] Padrão verde, componentes legíveis e responsivos.
- [x] Importação incremental após CSS legado.
- [ ] Teste de regressão visual em múltiplas resoluções.

### Task 5: Verificação e continuidade
- [ ] Executar testes completos e build em ambiente com todas as dependências.
- [ ] Inspecionar diferenças e reconciliar feat/railway-test-auth.
- [ ] Expandir as 17 abas e demais dashboards somente com dados e contratos reais.
- [ ] Homologar antes de integrar à branch principal ou implantar.
