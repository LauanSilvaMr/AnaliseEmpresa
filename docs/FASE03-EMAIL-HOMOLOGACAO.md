# Fase 03 — homologação do sistema de e-mail

Estado: PARCIAL. Evidência de terminal do operador em 26/11/2026, revisão de referência `a6897027933ec0f05fdd574e9859bb8645e6ee6e`. Não houve execução direta do assistente nem envio externo.

| Verificação | Resultado |
|---|---|
| email:preflight | NOT_CONFIGURED; seleção DEFAULT smtp; SMTP_HOST, SMTP_FROM, APP_ORIGIN, ADTIS_DELIVERY_KEY, DB_HOST, DB_NAME e DB_WORKER_PASSWORD ausentes. pg AVAILABLE; TLS_REQUIRED, sem configuração PEM inválida detectada; banco/conectividade/entrega NOT_CHECKED. |
| test:email:preflight | 16/16, zero falhas, 150,543206 ms. |
| test:email | 14/14, zero falhas, 282,782384 ms; Resend/Brevo simulados, SMTP em transporte local de teste. |
| test:email:isolated | PostgreSQL 18 descartável, network none, mounts [], portas {}, tmpfs; bootstrap 001–065; build 8 páginas/61 scripts. PASS RESEND_RECEIPTS; PASS VERIFIED_REGISTRATION_HTTP_SQL. |

Evidência local: docs/testes-isolados/run-2026-11-26T03-16-13.238Z-de8fbb7d. Os recibos simulados comprovam aceite, adiamento, entrega confirmada por evento e idempotência. O cadastro testado comprova fila, código cifrado, rejeição incorreta, verificação e aprovação pendente. Não comprovam transporte externo nem recebimento real.

Próximos gates: test:registration:isolated (recuperação, ativação, reenvio e sessões conforme cenários executados); verificar configuração local sem revelar valores; preparar banco de homologação autorizado separado do banco legado, preservar credenciais/chaves/volumes; testar contrato TLS app_worker por consulta somente leitura; revisar convites, expiração, limites, tentativas, monitoramento administrativo e confirmar envio/recebimento externo apenas com provedor e caixa autorizados. Não iniciar worker contra fila existente sem autorização. Notificações por e-mail de todos os módulos não estão concluídas (ver docs/EMAIL-PROVEDORES.md); escopo de eventos adicionais será tratado também na fase 24. Não executar Actions, merge ou deploy.

## Segunda rodada — cadastro e isolamento local

Operador executou `test:registration:isolated` com PostgreSQL 18 descartável; migrações 001–065 e 13 cenários PASS, incluindo recuperação assistida de uso único, idempotência, proteção do administrador original, cadastro/revisão/aprovação em três larguras e isolamento de sessões. Evidência: `docs/testes-isolados/run-2026-11-26T12-21-32.541Z-ccc51ef4`. Não houve transporte externo. O checkout não possui .env.local; contêiner adtis-postgres ausente e volume adtis_pgdata existente. adtis-demo-db-1 permanece parado com falha anterior de TLS. Nenhum volume legado pode ser removido ou reaproveitado.

### Perfil explícito para homologação de e-mail (pendente de validação real)

Novo perfil permitido exclusivamente com `--email-homologacao`: contêiner adtis-email-homologacao-db, volume adtis_email_homologacao_pgdata, banco adtis_email_homologacao, porta 55433 publicada apenas em 127.0.0.1, certificados em .local/email-homologacao/certs. O perfil padrão permanece com nomes antigos e suas proteções. O perfil novo recusa configuração de outro perfil, variáveis de conexão/segredos herdados incompatíveis e volume órfão próprio. .env.local somente criado se ausente; o marcador ADTIS_LOCAL_PROFILE separa os perfis. Não executar bootstrap se provisionamento falhar. Não iniciar worker real nesta etapa.

Testes de seleção e incompatibilidade do perfil (4 casos): RED 4 falhas contra implementação vazia, GREEN 4/4 no ambiente Node 22.16.0 do assistente. Docker e PostgreSQL não disponíveis no ambiente do assistente; scripts integrados e novo provisionamento precisam passar no computador do operador antes da homologação. Nenhum banco ou serviço criado remotamente.
