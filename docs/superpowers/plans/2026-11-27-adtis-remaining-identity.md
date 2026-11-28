# Pendências de identidade e comunicação Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans or subagent-driven-development for the independent scoped tasks. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Implementar continuidade de identidade, solicitação operacional de caixas e comunicações governadas.
**Architecture:**076 desafios segregados,077 pedidos sem principal,078 outbox/catalog/preferences; integração central de rotas/grants/builds e validação isolada.
**Tech Stack:** Node22, PostgreSQL16/18, JavaScript e Playwright.
**Spec:** docs/superpowers/specs/2026-11-27-adtis-communications-design.md e designs específicos076/077.

## Global Constraints

Branch feat/adtis-v2-functional-completion-superpowers. Preservar .env.local, chaves, lsnADMIN e bancos/volumes. Somente coordenador executa builds/runners. Sem e-mail real, DNS, Actions, PR/merge/deploy. Dependências externas não recebem aprovação fictícia.

## Review Focus

Desafios antigos/decoy/revogados não renovam autoridade. Troca legada mantém user_id e revoga sessões. Caixa operacional nunca equivale a provisionamento. Preferência não silencia segurança. Fila revalida escopo e não repete transporte com aceite incerto fora da idempotência.

- [x] Continuidade: testes RED;076/módulos próprios; integrar rotas/UI; GREEN e negativos.
- [x] Caixas: testes RED;077/módulos próprios; integrar entrada/admin/RLS; GREEN e negativos.
- [x] Comunicação: testes RED; catálogo/templates/envelope/outbox/preferências/worker/recibos; GREEN e negativos.
- [x] Integração: catálogos/grants/instaladores, navegação, API/OpenAPI, testes desktop/celular e regressões serializadas.
- [x] Revisão independente; backup/restore/ensaio; migração local controlada; documentação, commit e push confirmado na branch autorizada.


## Registro de integração

- RED076 e077: rotas públicas retornaram401 onde o contrato exige202; unidades criptográficas ausentes. GREEN das três frentes em `run-2026-11-27T21-53-27.037Z-582812cc`, com descarte confirmado, HTTP/SQL e Chromium1440/390.
- Revisão independente: OTP omitido nos três transportes, escopo ANALISTA sem carteira e ausência do aviso no início do bloqueio de login. TemplatesResend/Brevo e SMTP foram reproduzidos e corrigidos; helper explícito de carteira/revisão e teste de revogação passaram; bloqueio de login RED0vs1 e GREEN confirmados.
- Inspeção visual encontrou erro na consulta interna de notificações. Teste HTTP específico acrescentado antes da correção da políticaRLS; esta verificação integra o fechamento.
- Ruling: um serviço alterna as duas filas pelo mesmo transporte, preservando o contratoINVITE/RECOVERY e evitando starvation. Não há remetentes por módulo.
- Ruling: ativação é aviso críticoSECURITY, inclusive para convite administrativo sem autoinscrição. Não depende de registroSELF nem de preferênciaREGISTRATION.
- Ruling: testes antigos com contagens globais de fixtures executam em contêiner próprio. Misturá-los com jornadas que deixam registros válidos altera a base esperada; não reduzimos suas asserções.
- Banco075: backup privado de101tabelas em `local-db-upgrade-2026-11-27T21-51-27.758Z`, restauração e ensaio078 preservaram colunas/linhas originais e hashes de senhas técnicas. Aplicação local aguarda validação final; nenhum worker/envio real iniciado.
- Resend via plugin: adtis.com.br continua not_started; recebimento desabilitado. GitHub remoto confirmou a8e03ad como base. Context7 confirmou janela de idempotênciaResend24h; o worker limita retentativas a23h.


## Checkpoint solicitado pelo usuário

-076/077 e comunicação078 implementados e aprovados nas suítes específicas;339unidades principais passaram. RLS da caixa de notificações corrigida com RED/GREEN403→200.
-Instaladores finaisPG16/18 aprovados; banco local078 aplicado preservando101tabelas/215linhas originais e arquivos protegidos; servidor3000 ativo sem worker de envio.
-Regressão geral incompleta: `v2-functional-audit.mjs:25` ainda usaformulário antigo; `v2-http.mjs:468` ainda procura botão de navegação antigo. Corrigir e rerodar também as etapas não alcançadas, cadastro/complemento/MFA.
-O usuário pediu commit imediato e relatório do realizado/pendente. Registrar checkpoint sem marcar integração completa, semmerge/PR/deploy e sem certificar dependências externas. A seção mais recente do progresso é a autoridade para este estado.


## Fechamento local — 28/11/2026

339/339 unidades,11runners isolados aprovados e descartados, incluindo076–078, complemento, cadastro/MFA, e-mail, UI/restauração, filho e aceitação/instaladorPG18. Evidências e ressalvas noAvanço17 do progresso. O runner--focused permaneceu interrompido na expectativa de grants anterior à078; suas etapas de jornada/funcional/acesso passaram, e a aceitação corrigida e o instalador foram validados em instâncias próprias. Não declarar esse comando completo comoPASS. ClamAV com assinatura sintética permaneceLIMITED.

Código publicado em77110e9 (paiscd2742c/431ce36), com árvores dos checkpoints locais conferidas e originais preservados em bundle privado. Esta consolidação documental e os dois ajustes restantes de testes são o avanço final. Sem nova migração, DDL local, worker real, DNS, envio externo, Actions/PR/merge/deploy. Dependências externas permanecem bloqueadas por infraestrutura/autorizações/dados institucionais; não encerram a missão nem as35fases.
