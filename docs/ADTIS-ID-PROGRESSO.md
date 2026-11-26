# ADTIS ID — progresso da missão de 26/11/2026

Base: `a0afd4edfb606d93e0817035be6ab33d2878c3a6`, branch `feat/adtis-v2-functional-completion-superpowers`. Checkout e GitHub confirmados iguais; sem alterações locais iniciais. Continuidade da matriz oficial de 35 fases, sem renumeração.

| ID | Fase | Problema | Causa | Solução | Teste | Estado | Commit |
|---|---|---|---|---|---|---|---|
| ID-01 | Auditoria / 01,33 | Evidências históricas não certificam HEAD | Revisão atual a0afd4e | Reexecutar instalação e suítes | npm ci: 0 vulnerabilidades; npm test: 304/304; preflight: 16/16; DB: TLS 1.3, cinco contratos worker aprovados | Aprovado no escopo descrito | Este commit |
| ID-02 | Identidade / 05,28 | Cadastro e convites aceitam domínios arbitrários | Validação genérica em access-api e funções SQL | Política exata e migração aditiva, preservar legados | A implementar | Em investigação | — |
| ID-03 | Cadastro / 05,29 | Formulário termina antes da verificação | Resposta queued e continuação somente por link | Jornada integrada com OTP e análise independente | A implementar | Pendente | — |
| ID-04 | Resend / 03 | Remetente institucional não autorizado | Domínio adtis.com.br com status not_started | Administrador deve validar DNS informados pelo Resend | Plugin Resend: leitura do domínio e registros | Bloqueado | — |
| ID-05 | Webhook / 03,25 | Segredo HTTP ausente localmente | RESEND_WEBHOOK_SECRET não configurado | Teste isolado; endpoint HTTPS institucional depende de infraestrutura | Preflight: NOT_CONFIGURED | Bloqueado operacionalmente | — |
| ID-06 | Fila / 03,27 | Categoria do worker não persiste no banco | settle_delivery grava DELIVERY_FAILED | Migração aditiva de diagnóstico/retries e monitoramento | A implementar | Pendente | — |
| ID-07 | MFA / 05,28 | TOTP não identificado na arquitetura | Ausência de subsistema MFA confirmado | Evolução do controle atual e recuperação privilegiada | A implementar | Pendente | — |
| ID-08 | Homologação / 33,35 | Demais jornadas precisam nova execução | Evidência histórica | Regressão descartável e navegador | Em execução incremental | Em teste | — |

## Auditoria operacional

`npm ci` instalou 36 pacotes e auditou 37, sem vulnerabilidades informadas. Suíte principal: 304 testes, sem falhas. Preflight: 16 testes aprovados. Os comandos de preflight apenas consultam contratos; `db:check` é leitura e salva diagnóstico sanitizado em `.local`. Banco selecionado: perfil email-homologacao, porta 55434; contêiner existente preservado. Não executado bootstrap nem migração nele.

`db:check` verifica o núcleo inicial (13 migrações obrigatórias), não comprova as 65 migrações funcionais nem segurança integral; não ampliar essa conclusão.

GitHub Actions tem apenas gatilho `workflow_dispatch`, portanto o push da branch não solicita execução do workflow. Sem PR/merge/deploy.

## Dependências externas verificadas

Consulta somente leitura ao Resend: `adtis.com.br`, região sa-east-1, status `not_started`, envio configurado mas domínio não verificado, recebimento desabilitado. DKIM TXT em `resend._domainkey` e CNAMEs SPF em `rsend` e `send`, todos `not_started`. Valores exatos devem ser obtidos no domínio cadastrado; nenhum DNS foi alterado. O cadastro no provedor não comprova propriedade nem entrega.

Não há evidência de caixas `adtis.org.br` provisionadas. Provisionamento é dependência administrativa; Resend de envio não equivale a caixa postal. Nenhum envio externo novo realizado nesta auditoria.

Documentação atual de Resend consultada por Context7: assinatura exige corpo bruto; entregas webhook podem duplicar e devem usar svix-id; idempotency key de envio expira após 24 horas. Referências: https://resend.com/docs/webhooks/verify-webhooks-requests e https://resend.com/docs/webhooks/create-webhook.

## Próximos passos

Executar tarefas do plano `docs/superpowers/plans/2026-11-26-adtis-id.md`. Preservar lsnADMIN, identidades existentes, dados comerciais e dashboards aprovados. Domínio, MFA e homologação integral permanecem pendentes até evidências específicas.
